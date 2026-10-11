import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readConfig } from '../dist/config.js';

const databaseUrl = 'postgres://typica:typica@127.0.0.1:54329/typica';

test('accounts remain enabled by default and require an explicit boolean to disable', () => {
  for (const nodeEnv of ['development', 'test', 'production']) {
    const env = {
      DATABASE_URL: databaseUrl,
      WEB_ORIGIN: 'https://typica.run',
      NODE_ENV: nodeEnv,
    };
    assert.equal(readConfig(env).accountsEnabled, true);
    assert.equal(readConfig({ ...env, ACCOUNTS_ENABLED: 'true' }).accountsEnabled, true);
    assert.equal(readConfig({ ...env, ACCOUNTS_ENABLED: 'false' }).accountsEnabled, false);
    for (const value of ['', 'FALSE', '0', 'off', ' true'])
      assert.throws(() => readConfig({ ...env, ACCOUNTS_ENABLED: value }), /ACCOUNTS_ENABLED/);
  }
});

test('local development accepts both loopback hostnames at the configured protocol and port', () => {
  const defaults = readConfig({ DATABASE_URL: databaseUrl });
  assert.equal(defaults.webOrigin, 'http://127.0.0.1:4200');
  assert.deepEqual(defaults.webOrigins, ['http://127.0.0.1:4200', 'http://localhost:4200']);

  for (const nodeEnv of ['development', 'test']) {
    const config = readConfig({
      DATABASE_URL: databaseUrl,
      WEB_ORIGIN: 'https://localhost:4300',
      NODE_ENV: nodeEnv,
    });
    assert.equal(config.webOrigin, 'https://localhost:4300');
    assert.deepEqual(config.webOrigins, ['https://localhost:4300', 'https://127.0.0.1:4300']);
  }
});

test('production requires one public HTTPS origin and secure cookies', () => {
  const config = readConfig({
    DATABASE_URL: databaseUrl,
    WEB_ORIGIN: 'https://typica.run',
    NODE_ENV: 'production',
  });
  assert.deepEqual(config.webOrigins, ['https://typica.run']);
  assert.equal(config.cookieSecure, true);
  assert.equal(config.host, '0.0.0.0');
  assert.equal(config.serveWeb, true);
  assert.throws(() => readConfig({ DATABASE_URL: databaseUrl, COOKIE_SECURE: 'TRUE' }));
  for (const origin of [
    undefined,
    'http://typica.run',
    'http://localhost:4200',
    'https://127.0.0.1',
  ]) {
    assert.throws(() =>
      readConfig({ DATABASE_URL: databaseUrl, WEB_ORIGIN: origin, NODE_ENV: 'production' }),
    );
  }
  assert.throws(() =>
    readConfig({
      DATABASE_URL: databaseUrl,
      WEB_ORIGIN: 'https://typica.run',
      NODE_ENV: 'production',
      COOKIE_SECURE: 'false',
    }),
  );
});

test('other hostnames never receive automatic local aliases in development', () => {
  for (const webOrigin of [
    'http://typica.local:4200',
    'http://localhost.evil.example:4200',
    'http://127.0.0.1.evil.example:4200',
    'http://192.168.1.10:4200',
    'http://[::1]:4200',
  ]) {
    const config = readConfig({
      DATABASE_URL: databaseUrl,
      WEB_ORIGIN: webOrigin,
      NODE_ENV: 'development',
    });
    assert.equal(config.webOrigin, webOrigin);
    assert.deepEqual(config.webOrigins, [webOrigin]);
  }
});
