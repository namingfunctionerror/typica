import { createPrivateKey, sign } from 'node:crypto';
import { readConfig } from './config.js';
import type { AuthProvider } from '@typica/contracts';

export interface ProviderConfig {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  authorizationUrl: string;
  tokenUrl: string;
  keysUrl: string;
  issuers: string[];
}

export function configuredProviders(env: NodeJS.ProcessEnv = process.env): AuthProvider[] {
  const providers: AuthProvider[] = [];
  if (env['GOOGLE_CLIENT_ID'] && env['GOOGLE_CLIENT_SECRET']) providers.push('google');
  if (
    env['APPLE_CLIENT_ID'] &&
    env['APPLE_TEAM_ID'] &&
    env['APPLE_KEY_ID'] &&
    env['APPLE_PRIVATE_KEY'] &&
    readConfig(env).cookieSecure &&
    readConfig(env).webOrigin.startsWith('https://')
  ) {
    providers.push('apple');
  }
  return providers;
}

export function providerConfig(
  provider: AuthProvider,
  env: NodeJS.ProcessEnv = process.env,
): ProviderConfig {
  if (!configuredProviders(env).includes(provider)) throw new Error('Provider unavailable');
  const redirectUri = `${readConfig(env).webOrigin}/api/auth/${provider}/callback`;
  if (provider === 'google')
    return {
      clientId: env['GOOGLE_CLIENT_ID']!,
      clientSecret: env['GOOGLE_CLIENT_SECRET']!,
      redirectUri,
      authorizationUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
      tokenUrl: 'https://oauth2.googleapis.com/token',
      keysUrl: 'https://www.googleapis.com/oauth2/v3/certs',
      issuers: ['https://accounts.google.com', 'accounts.google.com'],
    };
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'ES256', kid: env['APPLE_KEY_ID'] })).toString(
    'base64url',
  );
  const claims = Buffer.from(
    JSON.stringify({
      iss: env['APPLE_TEAM_ID'],
      iat: now,
      exp: now + 300,
      aud: 'https://appleid.apple.com',
      sub: env['APPLE_CLIENT_ID'],
    }),
  ).toString('base64url');
  const unsigned = `${header}.${claims}`;
  const signature = sign('sha256', Buffer.from(unsigned), {
    key: createPrivateKey(env['APPLE_PRIVATE_KEY']!.replaceAll('\\n', '\n')),
    dsaEncoding: 'ieee-p1363',
  }).toString('base64url');
  return {
    clientId: env['APPLE_CLIENT_ID']!,
    clientSecret: `${unsigned}.${signature}`,
    redirectUri,
    authorizationUrl: 'https://appleid.apple.com/auth/authorize',
    tokenUrl: 'https://appleid.apple.com/auth/token',
    keysUrl: 'https://appleid.apple.com/auth/keys',
    issuers: ['https://appleid.apple.com'],
  };
}
