import assert from 'node:assert/strict';
import { generateKeyPairSync, sign } from 'node:crypto';
import { test } from 'node:test';
import { checkPassword, hashPassword, verifyIdentityToken } from '../dist/auth-crypto.js';
import { configuredProviders, providerConfig } from '../dist/auth-config.js';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const config = {
  clientId: 'test-client',
  issuers: ['https://accounts.google.com'],
  keysUrl: 'https://example.test/keys',
};
function jwt(overrides = {}, header = {}) {
  const now = Math.floor(Date.now() / 1000);
  const parts = [
    { alg: 'RS256', kid: 'key-1', ...header },
    {
      iss: config.issuers[0],
      aud: config.clientId,
      sub: 'subject-1',
      exp: now + 300,
      iat: now,
      nonce: 'browser-nonce',
      email: 'Tester@example.test',
      email_verified: true,
      ...overrides,
    },
  ].map((value) => Buffer.from(JSON.stringify(value)).toString('base64url'));
  const input = parts.join('.');
  return `${input}.${sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')}`;
}
const keys = async () =>
  new Response(
    JSON.stringify({
      keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'key-1', alg: 'RS256' }],
    }),
  );

test('password hashes are salted, slow, and verified without storing plaintext', async () => {
  const password = 'a long private passphrase';
  const first = await hashPassword(password),
    second = await hashPassword(password);
  assert.notEqual(first, second);
  assert.ok(!first.includes(password));
  assert.equal(await checkPassword(password, first), true);
  assert.equal(await checkPassword('incorrect password', first), false);
  assert.equal(await checkPassword(password, null), false);
});
test('OIDC validates signature and browser nonce before accepting identity claims', async () => {
  assert.deepEqual(await verifyIdentityToken(jwt(), config, 'browser-nonce', keys), {
    sub: 'subject-1',
    email: 'tester@example.test',
    name: undefined,
  });
  for (const override of [
    { iss: 'https://attacker.test' },
    { aud: 'other-client' },
    { exp: 1 },
    { nonce: 'different' },
    { email_verified: false },
    { sub: '' },
    { iat: Date.now() / 1000 + 300 },
    { aud: ['test-client', 'other-client'] },
    { azp: 'other-client' },
  ])
    await assert.rejects(verifyIdentityToken(jwt(override), config, 'browser-nonce', keys));
  await assert.rejects(
    verifyIdentityToken(jwt({}, { alg: 'none' }), config, 'browser-nonce', keys),
  );
  const token = jwt();
  await assert.rejects(
    verifyIdentityToken(token.slice(0, -8) + 'AAAAAAAA', config, 'browser-nonce', keys),
  );
});
test('providers are unavailable until configured; Apple requires HTTPS and signs short-lived secrets', () => {
  const env = {
    DATABASE_URL: 'postgres://localhost/test',
    WEB_ORIGIN: 'https://typica.run',
    COOKIE_SECURE: 'true',
  };
  assert.deepEqual(configuredProviders(env), []);
  assert.deepEqual(
    configuredProviders({ ...env, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' }),
    ['google'],
  );
  const appleKey = generateKeyPairSync('ec', { namedCurve: 'P-256' }).privateKey.export({
    type: 'pkcs8',
    format: 'pem',
  });
  const apple = {
    ...env,
    APPLE_CLIENT_ID: 'app.typica',
    APPLE_TEAM_ID: 'team',
    APPLE_KEY_ID: 'key',
    APPLE_PRIVATE_KEY: appleKey,
  };
  assert.deepEqual(configuredProviders(apple), ['apple']);
  assert.deepEqual(configuredProviders({ ...apple, COOKIE_SECURE: 'false' }), []);
  const provider = providerConfig('apple', apple);
  const claims = JSON.parse(Buffer.from(provider.clientSecret.split('.')[1], 'base64url'));
  assert.equal(provider.redirectUri, 'https://typica.run/api/auth/apple/callback');
  assert.equal(claims.exp - claims.iat, 300);
  assert.equal(claims.sub, 'app.typica');
});
