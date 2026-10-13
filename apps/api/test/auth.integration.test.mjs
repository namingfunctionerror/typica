import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { before, beforeEach, after, test } from 'node:test';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { createApp } from '../dist/app.js';
import { migrate } from '../dist/cli/migrate.js';
import { ApiService } from '../dist/api.service.js';

const origin = 'http://127.0.0.1:4200';
const schema = `auth_test_${randomUUID().replaceAll('-', '')}`;
const databaseUrl =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgres://typica:typica@127.0.0.1:54329/typica';
const admin = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 5000 });
const originalFetch = globalThis.fetch;
let app, pool, base, mailDirectory;
const cookies = (response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .filter((value) => !value.endsWith('='))
    .join('; ');
async function request(
  path,
  { cookie, method = 'GET', body, headers = {}, redirect = 'follow' } = {},
) {
  const response = await originalFetch(`${base}${path}`, {
    method,
    redirect,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(method !== 'GET' ? { Origin: origin, 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const result = response.status === 204 || response.status === 303 ? null : await response.json();
  return { response, body: result, cookie: cookies(response) };
}
const guest = () => request('/guest', { method: 'POST', body: {} });
const password = 'A long test password!1';
const username = () => `test_${randomUUID().replaceAll('-', '')}`;
const pendingRegistration = (cookie, email = `${randomUUID()}@example.test`, overrides = {}) =>
  request('/auth/register', {
    method: 'POST',
    cookie,
    body: { email, displayName: 'Test Person', password, ...overrides },
  });
async function actionMail(email, action) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const messages = await Promise.all(
      (await readdir(mailDirectory)).map(async (file) =>
        JSON.parse(await readFile(join(mailDirectory, file), 'utf8')),
      ),
    );
    const matches = messages
      .filter((message) => message.to === email && message.action === action)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    if (action === 'password-changed' && matches[0]) return matches[0];
    if (action !== 'password-changed') {
      const current = await pool.query(
        `SELECT token_hash FROM account_action_tokens a JOIN users u ON u.id=a.user_id
        WHERE u.email=$1 AND a.purpose=$2 AND a.expires_at>now()`,
        [email, action],
      );
      const found = matches.find(
        (mail) =>
          createHash('sha256')
            .update(new URLSearchParams(new URL(mail.url).hash.slice(1)).get('token'))
            .digest('hex') === current.rows[0]?.token_hash,
      );
      if (found) return found;
    }
    await delay(10);
  }
  return undefined;
}
async function actionToken(email, action) {
  const mail = await actionMail(email, action);
  assert.ok(mail, `Expected a private ${action} email`);
  return new URLSearchParams(new URL(mail.url).hash.slice(1)).get('token');
}
async function register(cookie, email = `${randomUUID()}@example.test`) {
  const pending = await pendingRegistration(cookie, email);
  assert.equal(pending.response.status, 201);
  const verified = await request('/auth/email/verify', {
    method: 'POST',
    cookie: [cookie, pending.cookie].filter(Boolean).join('; '),
    body: { token: await actionToken(email, 'verify') },
  });
  assert.equal(verified.response.status, 200);
  return { ...verified, response: pending.response };
}
function finish() {
  return {
    id: randomUUID(),
    origin: 'custom',
    textVersionId: null,
    language: 'en',
    totalCharacters: 4,
    startedAt: '2026-10-09T12:00:00.000Z',
    finishedAt: '2026-10-09T12:00:02.000Z',
    activeDurationMs: 2000,
    rules: { stopOnError: true, mergeErrors: true, recoverPauseTime: false },
    keyboardPlatform: 'mac',
    typedCharacters: 4,
    correctCharacters: 4,
    scoringErrors: 1,
    displayErrors: 1,
    countedInputs: 5,
    averageKeyIntervalMs: 500,
    keyIntervalSamples: 3,
    pausedDurationMs: 0,
    recoveredDurationMs: 0,
    rulesChanges: [],
    assessment: null,
  };
}
async function save(cookie) {
  const attempt = finish();
  assert.equal(
    (await request(`/attempts/${attempt.id}/finish`, { method: 'PUT', cookie, body: attempt }))
      .response.status,
    200,
  );
  return attempt;
}
before(async () => {
  await admin.query(`CREATE SCHEMA ${schema}`);
  const url = new URL(databaseUrl);
  url.searchParams.set('options', `-c search_path=${schema}`);
  process.env.DATABASE_URL = url.href;
  process.env.WEB_ORIGIN = origin;
  process.env.NODE_ENV = 'test';
  process.env.COOKIE_SECURE = 'false';
  mailDirectory = await mkdtemp(join(tmpdir(), 'typica-mail-test-'));
  process.env.AUTH_MAIL_DIR = mailDirectory;
  process.env.GOOGLE_CLIENT_ID = 'test-client';
  process.env.GOOGLE_CLIENT_SECRET = 'test-secret';
  pool = new pg.Pool({ connectionString: url.href });
  await migrate(pool);
  app = await createApp({ logger: false });
  await app.listen(0, '127.0.0.1');
  base = `${await app.getUrl()}/api`;
});
beforeEach(async () => {
  await pool.query('DELETE FROM auth_rate_limits');
});
after(async () => {
  globalThis.fetch = originalFetch;
  await app?.close();
  await pool?.end();
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await admin.end();
  if (mailDirectory) await rm(mailDirectory, { recursive: true, force: true });
});
test('registration upgrades guest history, rotates credentials and logout revokes the session', async () => {
  const initial = await guest();
  const attempt = await save(initial.cookie);
  const account = await register(initial.cookie);
  assert.equal(account.response.status, 201);
  assert.notEqual(account.body.profileId, initial.body.id);
  assert.equal(account.body.user.emailVerified, true);
  assert.match(account.cookie, /typica_session=/);
  assert.match(account.response.headers.get('set-cookie'), /HttpOnly/);
  assert.equal(
    (await request('/auth/session', { cookie: account.cookie })).body.user.id,
    account.body.user.id,
  );
  assert.equal(
    (await request('/history', { cookie: account.cookie })).body.items[0].id,
    attempt.id,
  );
  assert.equal((await request('/history', { cookie: initial.cookie })).response.status, 401);
  assert.equal(
    (await request('/guest', { method: 'POST', cookie: account.cookie, body: {} })).body.id,
    account.body.profileId,
  );
  const stored = (await pool.query('SELECT * FROM users WHERE id=$1', [account.body.user.id]))
    .rows[0];
  assert.match(stored.password_hash, /^scrypt-v1\$/);
  assert.equal(
    (await request('/auth/logout', { method: 'POST', cookie: account.cookie, body: {} })).response
      .status,
    204,
  );
  assert.equal((await request('/history', { cookie: account.cookie })).response.status, 401);
});
test('login merges guest records without exposing history to other profiles or old cookies', async () => {
  const first = await guest();
  const firstAttempt = await save(first.cookie);
  const email = `${randomUUID()}@example.test`;
  const account = await register(first.cookie, email);
  await request('/auth/logout', { method: 'POST', cookie: account.cookie, body: {} });
  const next = await guest();
  const secondAttempt = await save(next.cookie);
  const wrong = await request('/auth/login', {
    method: 'POST',
    cookie: next.cookie,
    body: { email, password: 'incorrect password' },
  });
  assert.equal(wrong.response.status, 401);
  assert.equal(wrong.cookie, '');
  const login = await request('/auth/login', {
    method: 'POST',
    cookie: next.cookie,
    body: { email: email.toUpperCase(), password },
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.body.user.id, account.body.user.id);
  const history = await request('/history', { cookie: login.cookie });
  assert.deepEqual(
    new Set(history.body.items.map((item) => item.id)),
    new Set([firstAttempt.id, secondAttempt.id]),
  );
  assert.equal((await request('/history', { cookie: next.cookie })).response.status, 401);
  assert.equal(
    (
      await request('/history', {
        cookie: login.cookie,
        headers: { 'X-Typica-Profile': next.body.id },
      })
    ).response.status,
    200,
  );
  const aliases = await request('/guest', { method: 'POST', cookie: login.cookie, body: {} });
  assert.ok(aliases.body.mergedProfileIds.includes(next.body.id));
  const unrelated = await guest();
  for (const invalidProfile of [unrelated.body.id, randomUUID(), 'malformed-profile']) {
    assert.equal(
      (
        await request('/history', {
          cookie: login.cookie,
          headers: { 'X-Typica-Profile': invalidProfile },
        })
      ).response.status,
      409,
    );
  }
  assert.equal(
    (
      await request('/history', {
        cookie: unrelated.cookie,
        headers: { 'X-Typica-Profile': next.body.id },
      })
    ).response.status,
    409,
  );
  const queued = finish();
  assert.equal(
    (
      await request(`/attempts/${queued.id}/finish`, {
        method: 'PUT',
        cookie: login.cookie,
        headers: { 'X-Typica-Profile': next.body.id },
        body: queued,
      })
    ).response.status,
    200,
  );
  const inFlight = finish();
  await app.get(ApiService).finish(next.body.id, inFlight);
  assert.equal(
    (await request(`/attempts/${inFlight.id}`, { cookie: login.cookie })).response.status,
    200,
  );
  const stranger = await guest();
  assert.equal(
    (await request(`/attempts/${secondAttempt.id}`, { cookie: stranger.cookie })).response.status,
    404,
  );
});
test('auth mutations reject hostile origins and rate-limit repeated password guessing', async () => {
  const email = `${randomUUID()}@example.test`;
  const payload = { email, password: 'incorrect password' };
  assert.equal(
    (
      await request('/auth/login', {
        method: 'POST',
        body: payload,
        headers: { Origin: 'https://attacker.test' },
      })
    ).response.status,
    403,
  );
  for (let index = 0; index < 10; index++)
    assert.equal(
      (await request('/auth/login', { method: 'POST', body: payload })).response.status,
      401,
    );
  assert.equal(
    (await request('/auth/login', { method: 'POST', body: payload })).response.status,
    429,
  );
  await pool.query('DELETE FROM auth_rate_limits');
});
test('Google OAuth binds state to the browser, verifies identity, and consumes callbacks once', async () => {
  const initial = await guest();
  const attempt = await save(initial.cookie);
  const start = await request('/auth/google/start', {
    method: 'POST',
    cookie: initial.cookie,
    body: {},
  });
  const url = new URL(start.body.url);
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('redirect_uri'), `${origin}/api/auth/google/callback`);
  const path = `/auth/google/callback?state=${url.searchParams.get('state')}&code=provider-code`;
  const missingBinding = await request(path, { cookie: initial.cookie, redirect: 'manual' });
  assert.equal(missingBinding.response.headers.get('location'), '/account?error=signin');
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const now = Math.floor(Date.now() / 1000);
  const unsigned = [
    { alg: 'RS256', kid: 'oauth-test' },
    {
      iss: 'https://accounts.google.com',
      aud: 'test-client',
      sub: 'provider-subject',
      email: 'oauth-user@example.test',
      email_verified: true,
      name: '🦊'.repeat(30),
      nonce: url.searchParams.get('nonce'),
      exp: now + 300,
      iat: now,
    },
  ]
    .map((value) => Buffer.from(JSON.stringify(value)).toString('base64url'))
    .join('.');
  const token = `${unsigned}.${sign('RSA-SHA256', Buffer.from(unsigned), privateKey).toString('base64url')}`;
  globalThis.fetch = async (input, options) => {
    if (input === 'https://oauth2.googleapis.com/token') {
      assert.equal(new URLSearchParams(options.body).get('code'), 'provider-code');
      assert.ok(new URLSearchParams(options.body).get('code_verifier'));
      return new Response(JSON.stringify({ id_token: token }));
    }
    if (input === 'https://www.googleapis.com/oauth2/v3/certs')
      return new Response(
        JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'oauth-test' }] }),
      );
    return originalFetch(input, options);
  };
  const complete = await request(path, {
    cookie: `${initial.cookie}; ${start.cookie}`,
    redirect: 'manual',
  });
  assert.equal(complete.response.headers.get('location'), '/account?welcome=1');
  assert.match(complete.cookie, /typica_session=/);
  assert.equal(
    (await request('/auth/session', { cookie: complete.cookie })).body.user.displayName,
    '🦊'.repeat(25),
  );
  assert.equal(
    (await request('/history', { cookie: complete.cookie })).body.items[0].id,
    attempt.id,
  );
  const replay = await request(path, {
    cookie: `${initial.cookie}; ${start.cookie}`,
    redirect: 'manual',
  });
  assert.equal(replay.response.headers.get('location'), '/account?error=signin');
  globalThis.fetch = originalFetch;
});
test('Apple callback alone permits a form POST and still requires its browser-bound state', async () => {
  const response = await originalFetch(`${base}/auth/apple/callback`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Origin: 'https://appleid.apple.com',
    },
    body: new URLSearchParams({ state: 'a'.repeat(43), code: 'fake-code' }),
  });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), '/account?error=signin');
  const hostile = await originalFetch(`${base}/auth/apple/callback`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Origin: 'https://attacker.test',
    },
    body: 'state=bad',
  });
  assert.equal(hostile.status, 403);
});

test('pending registrations retain guest ownership and require same-account email proof', async () => {
  const initial = await guest();
  const saved = await save(initial.cookie);
  const email = `${randomUUID()}@example.test`;
  const pending = await pendingRegistration(initial.cookie, email, { locale: 'ru' });
  assert.equal(pending.response.status, 201);
  assert.equal(pending.body.user.emailVerified, false);
  assert.equal(pending.body.user.hasPassword, true);
  assert.equal(pending.body.profileId, initial.body.id);
  assert.equal((await request('/history', { cookie: pending.cookie })).response.status, 401);
  assert.equal((await request('/history', { cookie: initial.cookie })).body.items[0].id, saved.id);
  const profile = await pool.query('SELECT profile_id FROM users WHERE id=$1', [
    pending.body.user.id,
  ]);
  assert.notEqual(profile.rows[0].profile_id, initial.body.id);
  assert.equal(
    (
      await request('/auth/profile', {
        method: 'POST',
        cookie: pending.cookie,
        body: { displayName: 'Changed' },
      })
    ).response.status,
    403,
  );
  const token = await actionToken(email, 'verify');
  const mail = await actionMail(email, 'verify');
  assert.match(mail.url, /\/ru\/account\/\?action=verify#token=/);
  assert.ok(!JSON.stringify(pending.body).includes(token));
  assert.equal(
    (await request('/auth/email/verify', { method: 'POST', body: { token } })).response.status,
    401,
  );
  const stranger = await pendingRegistration(undefined);
  assert.equal(
    (
      await request('/auth/email/verify', {
        method: 'POST',
        cookie: stranger.cookie,
        body: { token },
      })
    ).response.status,
    400,
  );
  const proof = await request('/auth/email/verify', {
    method: 'POST',
    cookie: `${initial.cookie}; ${pending.cookie}`,
    body: { token },
  });
  assert.equal(proof.response.status, 200);
  assert.equal(proof.body.user.emailVerified, true);
  assert.notEqual(proof.cookie, pending.cookie);
  assert.equal((await request('/auth/session', { cookie: pending.cookie })).body.user, null);
  assert.equal((await request('/history', { cookie: proof.cookie })).body.items[0].id, saved.id);
  assert.equal((await request('/history', { cookie: initial.cookie })).response.status, 401);
  assert.equal(
    (await request('/auth/email/verify', { method: 'POST', cookie: proof.cookie, body: { token } }))
      .response.status,
    400,
  );
});

test('verification links expire; resend throttles duplicates and invalidates the previous secret', async () => {
  const email = `${randomUUID()}@example.test`;
  const pending = await pendingRegistration(undefined, email);
  const first = await actionToken(email, 'verify');
  const stored = (
    await pool.query('SELECT token_hash FROM account_action_tokens WHERE user_id=$1', [
      pending.body.user.id,
    ])
  ).rows[0];
  assert.match(stored.token_hash, /^[a-f0-9]{64}$/);
  assert.notEqual(stored.token_hash, first);
  assert.equal(
    (await request('/auth/email/resend', { method: 'POST', cookie: pending.cookie, body: {} }))
      .response.status,
    200,
  );
  assert.equal(await actionToken(email, 'verify'), first);
  await pool.query(
    "UPDATE account_action_tokens SET expires_at=now()-interval '1 minute' WHERE user_id=$1",
    [pending.body.user.id],
  );
  assert.equal(
    (
      await request('/auth/email/verify', {
        method: 'POST',
        cookie: pending.cookie,
        body: { token: first },
      })
    ).response.status,
    400,
  );
  assert.equal(
    (await request('/auth/email/resend', { method: 'POST', cookie: pending.cookie, body: {} }))
      .response.status,
    200,
  );
  const second = await actionToken(email, 'verify');
  assert.notEqual(second, first);
  assert.equal(
    (
      await request('/auth/email/verify', {
        method: 'POST',
        cookie: pending.cookie,
        body: { token: second },
      })
    ).response.status,
    200,
  );
});

test('display names allow 3–25 Unicode characters without uniqueness; passwords retain their policy', async () => {
  for (const weak of [
    'short!1',
    'long password no digit!',
    'long password number123',
    'longletterswithspace1 ',
  ]) {
    const invalid = await pendingRegistration(undefined, `${randomUUID()}@example.test`, {
      password: weak,
    });
    assert.equal(invalid.response.status, 400);
  }
  for (const name of [
    'ab',
    ' '.repeat(3),
    'a'.repeat(26),
    '🦊'.repeat(26),
    'bad\nname',
    'bad\u0001name',
    'bad\u2028name',
  ]) {
    const invalid = await pendingRegistration(undefined, `${randomUUID()}@example.test`, {
      displayName: name,
    });
    assert.equal(invalid.response.status, 400);
  }
  const email = `${randomUUID()}@example.test`;
  const pending = await pendingRegistration(undefined, email, { displayName: '  Типист  ' });
  assert.equal(pending.response.status, 201);
  assert.equal(pending.body.user.displayName, 'Типист');
  assert.equal('username' in pending.body.user, false);
  for (const name of ['Типист', 'abc', 'a'.repeat(25), '🦊'.repeat(25)]) {
    const valid = await pendingRegistration(undefined, `${randomUUID()}@example.test`, {
      displayName: name,
    });
    assert.equal(valid.response.status, 201);
    assert.equal(valid.body.user.displayName, name);
  }
  const logged = await request('/auth/login', {
    method: 'POST',
    body: { identifier: email.toUpperCase(), password },
  });
  assert.equal(logged.response.status, 200);
  assert.equal(logged.body.user.id, pending.body.user.id);
  assert.equal(logged.body.user.emailVerified, false);
});

test('display-name migration normalizes previous names without changing legacy sign-in aliases', async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('CREATE TEMP TABLE users (username text, display_name text) ON COMMIT DROP');
    await client.query(`INSERT INTO users(username,display_name) VALUES
      ('legacy_one','  Existing Typist  '),('legacy_two','Jo'),
      ('user_generated','A'),('legacy_long',repeat('x',80)),
      ('legacy_unicode',repeat('🦊',30)),('legacy_control','Typist' || chr(10) || 'Name')`);
    await client.query(
      await readFile(new URL('../migrations/010_display_names.sql', import.meta.url), 'utf8'),
    );
    const migrated = await client.query(
      'SELECT username,display_name FROM users ORDER BY username',
    );
    assert.deepEqual(migrated.rows, [
      { username: 'legacy_control', display_name: 'Typist Name' },
      { username: 'legacy_long', display_name: 'x'.repeat(25) },
      { username: 'legacy_one', display_name: 'Existing Typist' },
      { username: 'legacy_two', display_name: 'legacy_two' },
      { username: 'legacy_unicode', display_name: '🦊'.repeat(25) },
      { username: 'user_generated', display_name: 'Typist' },
    ]);
    await assert.rejects(
      client.query("INSERT INTO users VALUES ('invalid','ab')"),
      /users_display_name_length/,
    );
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});

test('password reset proves mailbox ownership, revokes preregistration sessions and is single-use', async () => {
  const initial = await guest();
  const attackerHistory = await save(initial.cookie);
  const email = `${randomUUID()}@example.test`;
  const pending = await pendingRegistration(initial.cookie, email);
  const known = await request('/auth/password/request', {
    method: 'POST',
    body: { identifier: email, locale: 'fr' },
  });
  const unknown = await request('/auth/password/request', {
    method: 'POST',
    body: { identifier: `${randomUUID()}@example.test`, locale: 'fr' },
  });
  assert.equal(known.response.status, 200);
  assert.deepEqual(known.body, unknown.body);
  const token = await actionToken(email, 'reset');
  assert.ok(!JSON.stringify(known.body).includes(token));
  assert.match((await actionMail(email, 'reset')).url, /\/fr\/account\/\?action=reset#token=/);
  assert.equal(
    (
      await request('/auth/password/reset', {
        method: 'POST',
        body: { token, password: 'too weak password' },
      })
    ).response.status,
    400,
  );
  const newPassword = 'My recovered password!2';
  const resets = await Promise.all(
    Array.from({ length: 2 }, () =>
      request('/auth/password/reset', { method: 'POST', body: { token, password: newPassword } }),
    ),
  );
  assert.deepEqual(resets.map((result) => result.response.status).sort(), [200, 400]);
  assert.equal((await request('/auth/session', { cookie: pending.cookie })).body.user, null);
  assert.equal(
    (await request('/auth/login', { method: 'POST', body: { identifier: email, password } }))
      .response.status,
    401,
  );
  const login = await request('/auth/login', {
    method: 'POST',
    body: { identifier: email, password: newPassword },
  });
  assert.equal(login.response.status, 200);
  assert.equal(login.body.user.emailVerified, true);
  assert.equal(
    (await request(`/attempts/${attackerHistory.id}`, { cookie: login.cookie })).response.status,
    404,
  );
  assert.equal(
    (
      await pool.query('SELECT 1 FROM account_action_tokens WHERE user_id=$1', [
        pending.body.user.id,
      ])
    ).rowCount,
    0,
  );
  assert.ok(await actionMail(email, 'password-changed'));
});

test('expired reset links fail and reset does not sign out an unrelated account', async () => {
  const target = await register(undefined);
  const current = await register(undefined);
  await request('/auth/password/request', {
    method: 'POST',
    body: { identifier: target.body.user.email },
  });
  const expired = await actionToken(target.body.user.email, 'reset');
  await pool.query(
    "UPDATE account_action_tokens SET expires_at=now()-interval '1 minute' WHERE user_id=$1 AND purpose='reset'",
    [target.body.user.id],
  );
  assert.equal(
    (
      await request('/auth/password/reset', {
        method: 'POST',
        body: { token: expired, password: 'An updated password!3' },
      })
    ).response.status,
    400,
  );
  await request('/auth/password/request', {
    method: 'POST',
    body: { identifier: target.body.user.email },
  });
  const token = await actionToken(target.body.user.email, 'reset');
  const reset = await request('/auth/password/reset', {
    method: 'POST',
    cookie: current.cookie,
    body: { token, password: 'An updated password!3' },
  });
  assert.equal(reset.response.status, 200);
  assert.equal(reset.response.headers.get('set-cookie'), null);
  assert.equal(
    (await request('/auth/session', { cookie: current.cookie })).body.user.id,
    current.body.user.id,
  );
  assert.equal((await request('/auth/session', { cookie: target.cookie })).body.user, null);
});

test('profile reset derives its recipient from the current verified account and reports delivery', async () => {
  assert.equal(
    (await request('/auth/password/request-current', { method: 'POST', body: {} })).response.status,
    401,
  );
  const pending = await pendingRegistration(undefined);
  assert.equal(
    (
      await request('/auth/password/request-current', {
        method: 'POST',
        cookie: pending.cookie,
        body: {},
      })
    ).response.status,
    403,
  );
  const account = await register(undefined);
  const other = await register(undefined);
  assert.equal(
    (
      await request('/auth/password/request-current', {
        method: 'POST',
        cookie: account.cookie,
        body: { identifier: other.body.user.email },
      })
    ).response.status,
    400,
  );
  const sent = await request('/auth/password/request-current', {
    method: 'POST',
    cookie: account.cookie,
    body: { locale: 'ru' },
  });
  assert.equal(sent.response.status, 200);
  assert.deepEqual(sent.body, { status: 'sent' });
  const token = await actionToken(account.body.user.email, 'reset');
  assert.ok(!JSON.stringify(sent.body).includes(token));
  assert.match(
    (await actionMail(account.body.user.email, 'reset')).url,
    /\/ru\/account\/\?action=reset#token=/,
  );
  assert.equal(
    (
      await pool.query("SELECT 1 FROM account_action_tokens WHERE user_id=$1 AND purpose='reset'", [
        other.body.user.id,
      ])
    ).rowCount,
    0,
  );
  const duplicate = await request('/auth/password/request-current', {
    method: 'POST',
    cookie: account.cookie,
    body: {},
  });
  assert.equal(duplicate.response.status, 200);
  assert.equal(await actionToken(account.body.user.email, 'reset'), token);
  await request('/auth/logout', { method: 'POST', cookie: account.cookie, body: {} });
  assert.equal(
    (
      await request('/auth/password/request-current', {
        method: 'POST',
        cookie: account.cookie,
        body: {},
      })
    ).response.status,
    401,
  );
});

test('profile reset reports mail delivery failure and allows a retry', async () => {
  const account = await register(undefined);
  const { writeFile } = await import('node:fs/promises');
  const blocker = join(mailDirectory, 'reset-blocker');
  await writeFile(blocker, 'blocked', { mode: 0o600 });
  const previous = process.env.AUTH_MAIL_DIR;
  process.env.AUTH_MAIL_DIR = blocker;
  let failed;
  try {
    failed = await request('/auth/password/request-current', {
      method: 'POST',
      cookie: account.cookie,
      body: {},
    });
  } finally {
    process.env.AUTH_MAIL_DIR = previous;
    await rm(blocker);
  }
  assert.equal(failed.response.status, 503);
  assert.equal(
    (
      await pool.query("SELECT 1 FROM account_action_tokens WHERE user_id=$1 AND purpose='reset'", [
        account.body.user.id,
      ])
    ).rowCount,
    0,
  );
  const retry = await request('/auth/password/request-current', {
    method: 'POST',
    cookie: account.cookie,
    body: {},
  });
  assert.equal(retry.response.status, 200);
  assert.ok(await actionMail(account.body.user.email, 'reset'));
});

test('verified account settings update names and revoke only other sessions; old passwords still log in', async () => {
  const account = await register(undefined);
  const other = await request('/auth/login', {
    method: 'POST',
    body: { identifier: account.body.user.email, password },
  });
  const legacyAlias = username();
  await pool.query('UPDATE users SET username=$2 WHERE id=$1', [account.body.user.id, legacyAlias]);
  const updated = await request('/auth/profile', {
    method: 'POST',
    cookie: account.cookie,
    body: { displayName: 'New display name' },
  });
  assert.equal(updated.response.status, 200);
  assert.equal(updated.body.user.displayName, 'New display name');
  assert.equal('username' in updated.body.user, false);
  assert.equal(
    (await pool.query('SELECT username FROM users WHERE id=$1', [account.body.user.id])).rows[0]
      .username,
    legacyAlias,
  );
  for (const displayName of ['ab', 'a'.repeat(26)]) {
    assert.equal(
      (
        await request('/auth/profile', {
          method: 'POST',
          cookie: account.cookie,
          body: { displayName },
        })
      ).response.status,
      400,
    );
  }
  assert.equal(
    (
      await request('/auth/profile', {
        method: 'POST',
        cookie: account.cookie,
        body: { displayName: 'New display name', username: 'forbidden_alias' },
      })
    ).response.status,
    400,
  );
  const revoke = await request('/auth/sessions/revoke', {
    method: 'POST',
    cookie: account.cookie,
    body: {},
  });
  assert.equal(revoke.body.revoked, 1);
  assert.equal((await request('/auth/session', { cookie: other.cookie })).body.user, null);
  assert.equal(
    (await request('/auth/session', { cookie: account.cookie })).body.user.id,
    account.body.user.id,
  );
  const { hashPassword } = await import('../dist/auth-crypto.js');
  await pool.query('UPDATE users SET password_hash=$2 WHERE id=$1', [
    account.body.user.id,
    await hashPassword('legacy password'),
  ]);
  const legacy = await request('/auth/login', {
    method: 'POST',
    body: { identifier: legacyAlias.toUpperCase(), password: 'legacy password' },
  });
  assert.equal(legacy.response.status, 200);
});

test('signing out of an unverified registration preserves its independent guest history', async () => {
  const initial = await guest();
  const saved = await save(initial.cookie);
  const pending = await pendingRegistration(initial.cookie);
  const loggedOut = await request('/auth/logout', {
    method: 'POST',
    cookie: `${initial.cookie}; ${pending.cookie}`,
    body: {},
  });
  assert.equal(loggedOut.response.status, 204);
  assert.ok(
    !loggedOut.response.headers.getSetCookie().some((cookie) => cookie.startsWith('typica_guest=')),
  );
  assert.equal((await request('/auth/session', { cookie: pending.cookie })).body.user, null);
  assert.equal((await request('/history', { cookie: initial.cookie })).body.items[0].id, saved.id);
  const resumed = await request('/guest', { method: 'POST', cookie: initial.cookie, body: {} });
  assert.equal(resumed.body.id, initial.body.id);
});

test('registration reports initial mail failure with its committed pending session and supports retry', async () => {
  const directory = process.env.AUTH_MAIL_DIR;
  const blocker = join(mailDirectory, 'not-a-directory');
  const { writeFile } = await import('node:fs/promises');
  await writeFile(blocker, 'blocked', { mode: 0o600 });
  process.env.AUTH_MAIL_DIR = blocker;
  const originalError = console.error;
  console.error = () => {};
  let pending;
  try {
    pending = await pendingRegistration(undefined);
  } finally {
    process.env.AUTH_MAIL_DIR = directory;
    console.error = originalError;
    await rm(blocker);
  }
  assert.equal(pending.response.status, 201);
  assert.equal(pending.body.verificationDeliveryFailed, true);
  assert.equal(pending.body.user.emailVerified, false);
  assert.equal(
    (await request('/auth/session', { cookie: pending.cookie })).body.user.id,
    pending.body.user.id,
  );
  assert.equal(
    (await request('/auth/email/resend', { method: 'POST', cookie: pending.cookie, body: {} }))
      .response.status,
    200,
  );
  const token = await actionToken(pending.body.user.email, 'verify');
  assert.equal(
    (
      await request('/auth/email/verify', {
        method: 'POST',
        cookie: pending.cookie,
        body: { token },
      })
    ).response.status,
    200,
  );
});

test('verified Google identity recovers an unverified preregistration without its password or sessions', async () => {
  const email = `provider-recovery-${randomUUID()}@example.test`;
  const attacker = await guest();
  const attackerResult = await save(attacker.cookie);
  const pending = await pendingRegistration(attacker.cookie, email);
  const legitimate = await guest();
  const legitimateResult = await save(legitimate.cookie);
  const started = await request('/auth/google/start', {
    method: 'POST',
    cookie: legitimate.cookie,
    body: {},
  });
  const url = new URL(started.body.url);
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const now = Math.floor(Date.now() / 1000);
  const unsigned = [
    { alg: 'RS256', kid: 'recovery-key' },
    {
      iss: 'https://accounts.google.com',
      aud: 'test-client',
      sub: `recovered-${randomUUID()}`,
      email,
      email_verified: true,
      nonce: url.searchParams.get('nonce'),
      exp: now + 300,
      iat: now,
    },
  ]
    .map((value) => Buffer.from(JSON.stringify(value)).toString('base64url'))
    .join('.');
  const identity = `${unsigned}.${sign('RSA-SHA256', Buffer.from(unsigned), privateKey).toString('base64url')}`;
  globalThis.fetch = async (input, options) => {
    if (input === 'https://oauth2.googleapis.com/token')
      return new Response(JSON.stringify({ id_token: identity }));
    if (input === 'https://www.googleapis.com/oauth2/v3/certs')
      return new Response(
        JSON.stringify({ keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'recovery-key' }] }),
      );
    return originalFetch(input, options);
  };
  let loggedIn;
  try {
    loggedIn = await request(
      `/auth/google/callback?state=${url.searchParams.get('state')}&code=verified-code`,
      {
        cookie: `${legitimate.cookie}; ${started.cookie}`,
        redirect: 'manual',
      },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(loggedIn.response.headers.get('location'), '/account?welcome=1');
  const state = (await request('/auth/session', { cookie: loggedIn.cookie })).body;
  assert.equal(state.user.id, pending.body.user.id);
  assert.equal(state.user.emailVerified, true);
  assert.equal(state.user.hasPassword, false);
  assert.equal((await request('/auth/session', { cookie: pending.cookie })).body.user, null);
  assert.equal(
    (await request('/auth/login', { method: 'POST', body: { identifier: email, password } }))
      .response.status,
    401,
  );
  assert.equal(
    (await request(`/attempts/${attackerResult.id}`, { cookie: loggedIn.cookie })).response.status,
    404,
  );
  assert.equal(
    (await request(`/attempts/${legitimateResult.id}`, { cookie: loggedIn.cookie })).response
      .status,
    200,
  );
});

test('reset requests do not wait on delivery latency before returning the generic response', async () => {
  const pending = await pendingRegistration(undefined);
  const { AuthService } = await import('../dist/auth.service.js');
  const service = app.get(AuthService);
  const original = service.deliverAction;
  let release;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  service.deliverAction = async () => blocked;
  try {
    const result = await Promise.race([
      request('/auth/password/request', {
        method: 'POST',
        body: { identifier: pending.body.user.email },
      }),
      delay(500).then(() => null),
    ]);
    assert.ok(result, 'The generic response must not wait for provider delivery');
    assert.equal(result.response.status, 200);
    assert.deepEqual(result.body, { status: 'sent' });
  } finally {
    release();
    service.deliverAction = original;
    await delay(10);
  }
});
