import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, readdir, readFile, rm, stat, symlink } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { assertMailConfigured, sendAuthMail } from '../dist/auth-mail.js';

const production = {
  NODE_ENV: 'production',
  AUTH_MAIL_PROVIDER: 'resend',
  AUTH_MAIL_FROM: 'Typica <noreply@typica.run>',
  RESEND_API_KEY: 'fake-test-key',
};
const mail = {
  to: 'person@example.invalid',
  action: 'reset',
  url: 'https://typica.run/en/account/?action=reset#token=private-test-token',
};
function environment(t, values) {
  const original = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  Object.assign(process.env, values);
  t.after(() => {
    for (const [key, value] of Object.entries(original)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

test('production mail requires an explicit provider, sender and key', () => {
  assert.doesNotThrow(() => assertMailConfigured({ NODE_ENV: 'test' }));
  assert.doesNotThrow(() => assertMailConfigured(production));
  assert.doesNotThrow(() =>
    assertMailConfigured({ ...production, AUTH_MAIL_FROM: 'noreply@typica.run' }),
  );
  for (const change of [
    { AUTH_MAIL_PROVIDER: undefined },
    { AUTH_MAIL_PROVIDER: 'file' },
    { RESEND_API_KEY: '' },
    { AUTH_MAIL_FROM: 'invalid' },
    { AUTH_MAIL_FROM: 'Typica <noreply@typica.run' },
    { AUTH_MAIL_FROM: 'noreply@typica.run>' },
    { AUTH_MAIL_FROM: 'Typica <noreply@typica.run>\r\nBcc: someone@example.invalid' },
  ])
    assert.throws(() => assertMailConfigured({ ...production, ...change }), /not configured/);
});

test('development uses private local files even when production secrets are present', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'typica-mail-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  environment(t, { ...production, NODE_ENV: 'development', AUTH_MAIL_DIR: directory });
  const fetch = t.mock.method(globalThis, 'fetch', () =>
    assert.fail('No external mail in development'),
  );
  await sendAuthMail({ ...mail, locale: 'ru' });
  const names = await readdir(directory);
  assert.equal(names.length, 1);
  const path = join(directory, names[0]);
  assert.equal((await stat(directory)).mode & 0o777, 0o700);
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  const result = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(result.to, mail.to);
  assert.equal(result.url, mail.url);
  assert.match(result.subject, /Смена пароля/);
  assert.match(result.text, /одноразовой/);
  assert.equal(fetch.mock.callCount(), 0);
});

test('production sends plain text to Resend without leaking its credentials into the message', async (t) => {
  environment(t, production);
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    calls.push({ url, init });
    return new Response(JSON.stringify({ id: 'test-message-id' }), { status: 200 });
  });
  await sendAuthMail(mail);
  assert.equal(calls.length, 1);
  const { url, init } = calls[0];
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(init.method, 'POST');
  assert.equal(init.redirect, 'error');
  assert.ok(init.signal instanceof AbortSignal);
  assert.equal(init.headers.Authorization, 'Bearer fake-test-key');
  const payload = JSON.parse(init.body);
  assert.deepEqual(payload.to, [mail.to]);
  assert.equal(payload.from, production.AUTH_MAIL_FROM);
  assert.match(payload.text, /one-time link/);
  assert.ok(!Object.hasOwn(payload, 'html'));
  assert.ok(!init.body.includes(production.RESEND_API_KEY));
});

test('provider errors expose neither response bodies nor addresses', async (t) => {
  environment(t, production);
  t.mock.method(
    globalThis,
    'fetch',
    async () =>
      new Response(JSON.stringify({ error: `${mail.to} ${mail.url} secret` }), { status: 422 }),
  );
  await assert.rejects(sendAuthMail(mail), (error) => {
    assert.equal(error.getStatus(), 503);
    assert.equal(error.message, 'Email delivery is temporarily unavailable');
    assert.ok(!JSON.stringify(error).includes(mail.to));
    assert.ok(!JSON.stringify(error).includes('private-test-token'));
    return true;
  });
});

test('development refuses a symlinked outbox', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'typica-mail-link-test-'));
  const target = await mkdtemp(join(tmpdir(), 'typica-mail-target-test-'));
  t.after(() =>
    Promise.all([directory, target].map((path) => rm(path, { recursive: true, force: true }))),
  );
  const link = join(directory, 'outbox');
  await symlink(target, link);
  environment(t, { NODE_ENV: 'test', AUTH_MAIL_DIR: link });
  await assert.rejects(sendAuthMail(mail), /Invalid development mail directory/);
  assert.deepEqual(await readdir(target), []);
});
