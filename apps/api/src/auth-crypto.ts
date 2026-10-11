import {
  createHash,
  createPublicKey,
  randomBytes,
  scrypt,
  timingSafeEqual,
  verify,
} from 'node:crypto';
import type { Request } from 'express';
import type { ProviderConfig } from './auth-config.js';

export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
export const freshToken = () => randomBytes(32).toString('base64url');
export function cookieToken(request: Request, name: string): string | null {
  const values = (request.headers.cookie ?? '')
    .split(';')
    .map((value) => value.trim())
    .filter((value) => value.startsWith(`${name}=`));
  if (values.length !== 1) return null;
  const value = values[0].slice(name.length + 1);
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}

function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );
}
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  return `scrypt-v1$${salt}$${(await derive(password, salt)).toString('hex')}`;
}
export async function checkPassword(password: string, stored: string | null): Promise<boolean> {
  const parts = stored?.split('$');
  const valid =
    parts?.length === 3 &&
    parts[0] === 'scrypt-v1' &&
    /^[a-f0-9]{32}$/.test(parts[1]) &&
    /^[a-f0-9]{128}$/.test(parts[2]);
  // Unknown accounts still perform the same expensive derivation.
  const actual = await derive(password, valid ? parts[1] : '0'.repeat(32));
  return Boolean(valid && timingSafeEqual(actual, Buffer.from(parts![2], 'hex')));
}

interface IdentityClaims {
  sub: string;
  email: string;
  name?: string;
}
export async function verifyIdentityToken(
  token: string,
  config: ProviderConfig,
  nonce: string,
  fetcher: typeof fetch = fetch,
): Promise<IdentityClaims> {
  if (token.length > 20_000) throw new Error('Invalid identity token');
  const parts = token.split('.');
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part)))
    throw new Error('Invalid identity token');
  const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
  const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString());
  if (header.alg !== 'RS256' || typeof header.kid !== 'string')
    throw new Error('Invalid identity signature');
  const response = await fetcher(config.keysUrl, {
    signal: AbortSignal.timeout(10_000),
    redirect: 'error',
  });
  if (!response.ok) throw new Error('Identity provider unavailable');
  const keys = (await response.json()) as {
    keys: { kty: string; n?: string; e?: string; kid?: string; alg?: string; use?: string }[];
  };
  const key = keys.keys?.find(
    (key) =>
      key.kid === header.kid &&
      key.kty === 'RSA' &&
      (!key.alg || key.alg === 'RS256') &&
      (!key.use || key.use === 'sig'),
  );
  if (
    !key ||
    !verify(
      'RSA-SHA256',
      Buffer.from(`${parts[0]}.${parts[1]}`),
      createPublicKey({ key, format: 'jwk' }),
      Buffer.from(parts[2], 'base64url'),
    )
  )
    throw new Error('Invalid identity signature');
  const now = Date.now() / 1000;
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (
    !config.issuers.includes(claims.iss) ||
    !audiences.includes(config.clientId) ||
    (audiences.length > 1 && claims.azp !== config.clientId) ||
    (claims.azp !== undefined && claims.azp !== config.clientId) ||
    typeof claims.exp !== 'number' ||
    !Number.isFinite(claims.exp) ||
    claims.exp <= now ||
    typeof claims.iat !== 'number' ||
    !Number.isFinite(claims.iat) ||
    claims.iat > now + 60 ||
    claims.nonce !== nonce ||
    typeof claims.sub !== 'string' ||
    !claims.sub ||
    claims.sub.length > 255 ||
    typeof claims.email !== 'string' ||
    claims.email.length > 254 ||
    !claims.email.includes('@') ||
    ![true, 'true'].includes(claims.email_verified)
  )
    throw new Error('Invalid identity claims');
  return {
    sub: claims.sub,
    email: claims.email.toLowerCase(),
    name: typeof claims.name === 'string' ? claims.name.slice(0, 80) : undefined,
  };
}
