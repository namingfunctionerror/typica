import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { createApp } from '../dist/app.js';
import { migrate } from '../dist/cli/migrate.js';
import { freshToken, hashToken } from '../dist/auth-crypto.js';
import { Database } from '../dist/database.js';

const origin = 'https://typica-production.up.railway.app';
const schema = `guest_only_test_${randomUUID().replaceAll('-', '')}`;
const databaseUrl =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgres://typica:typica@127.0.0.1:54329/typica';
const admin = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 5000 });
const accountId = randomUUID();
const accountProfileId = randomUUID();
const accountToken = freshToken();
const formerGuestToken = freshToken();
const oauthToken = freshToken();
const actionToken = freshToken();
const accountCookie = `typica_session=${accountToken}`;
let app, pool, base;

function attempt() {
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
async function request(path, { method = 'GET', cookie, body, headers = {} } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    redirect: 'manual',
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(method !== 'GET' ? { Origin: origin, 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  return { response, body: response.status === 204 ? null : await response.json() };
}

before(async () => {
  await admin.query(`CREATE SCHEMA ${schema}`);
  const url = new URL(databaseUrl);
  url.searchParams.set('options', `-c search_path=${schema}`);
  process.env.DATABASE_URL = url.href;
  process.env.WEB_ORIGIN = origin;
  process.env.NODE_ENV = 'production';
  process.env.ACCOUNTS_ENABLED = 'false';
  delete process.env.COOKIE_SECURE;
  delete process.env.AUTH_MAIL_PROVIDER;
  delete process.env.AUTH_MAIL_FROM;
  delete process.env.RESEND_API_KEY;
  process.env.GOOGLE_CLIENT_ID = 'configured-provider';
  process.env.GOOGLE_CLIENT_SECRET = 'configured-provider-secret';
  pool = new pg.Pool({ connectionString: url.href });
  await migrate(pool);
  // A valid existing account session and a former guest cookie must grant no
  // ownership while accounts are disabled, even if the profile has not expired.
  await pool.query(
    "INSERT INTO profiles(id,token_hash,expires_at) VALUES ($1,$2,now()+interval '1 day')",
    [accountProfileId, hashToken(formerGuestToken)],
  );
  await pool.query(
    `INSERT INTO users(id,profile_id,email,display_name,password_hash,username,email_verified_at)
     VALUES ($1,$2,'existing@example.test','Existing Account','existing-hash','existing_user',now())`,
    [accountId, accountProfileId],
  );
  await pool.query(
    "INSERT INTO user_sessions(token_hash,user_id,expires_at) VALUES ($1,$2,now()+interval '1 day')",
    [hashToken(accountToken), accountId],
  );
  await pool.query(
    `INSERT INTO oauth_states(state_hash,browser_hash,provider,nonce,verifier,expires_at)
     VALUES ($1,$1,'google','existing-nonce','existing-verifier',now()+interval '1 day')`,
    [hashToken(oauthToken)],
  );
  await pool.query(
    `INSERT INTO account_action_tokens(token_hash,user_id,purpose,expires_at)
     VALUES ($1,$2,'verify',now()+interval '1 day')`,
    [hashToken(actionToken), accountId],
  );
  app = await createApp({ logger: false });
  await app.listen(0, '127.0.0.1');
  base = `${await app.getUrl()}/api`;
});

after(async () => {
  await app?.close();
  await pool?.end();
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await admin.end();
});

test('disabled accounts hide providers and ignore valid existing account cookies', async () => {
  const status = await request('/auth/session/', {
    cookie: `${accountCookie}; typica_guest=${formerGuestToken}`,
  });
  assert.equal(status.response.status, 200);
  assert.deepEqual(status.body, {
    accountsEnabled: false,
    user: null,
    profileId: null,
    providers: [],
  });
  assert.equal((await request('/history', { cookie: accountCookie })).response.status, 401);
});

test('all account operations and callbacks fail before cookies, mail or database side effects', async (t) => {
  const originalFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', (url, options) => {
    assert.ok(String(url).startsWith(base), 'Disabled accounts must not contact a provider');
    return originalFetch(url, options);
  });
  const cookie = `${accountCookie}; typica_oauth=${oauthToken}`;
  const paths = [
    '/auth/register',
    '/AUTH/LOGIN/',
    '/auth/logout',
    '/auth/email/resend',
    '/auth/email/verify',
    '/auth/password/request',
    '/auth/password/request-current',
    '/auth/password/reset',
    '/auth/profile',
    '/auth/sessions/revoke',
    '/auth/google/start',
    '/auth/apple/start',
  ];
  for (const path of paths) {
    const result = await request(path, { method: 'POST', cookie, body: {} });
    assert.equal(result.response.status, 503, path);
    assert.equal(result.body.message, 'Accounts are temporarily unavailable', path);
    assert.equal(result.response.headers.get('set-cookie'), null, path);
  }
  const google = await request(`/auth/google/callback?state=${oauthToken}&code=existing-code`, {
    cookie,
  });
  assert.equal(google.response.status, 503);
  assert.equal(google.response.headers.get('location'), null);
  assert.equal(google.response.headers.get('set-cookie'), null);
  const apple = await fetch(`${base}/auth/apple/callback`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      Origin: 'https://appleid.apple.com',
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: cookie,
    },
    body: new URLSearchParams({ state: oauthToken, code: 'existing-code' }),
  });
  assert.equal(apple.status, 503);
  assert.equal(apple.headers.get('location'), null);
  assert.equal(apple.headers.get('set-cookie'), null);
  for (const [table, expected] of [
    ['users', 1],
    ['user_sessions', 1],
    ['oauth_states', 1],
    ['account_action_tokens', 1],
    ['auth_rate_limits', 0],
  ])
    assert.equal(
      Number((await pool.query(`SELECT count(*) FROM ${table}`)).rows[0].count),
      expected,
    );
  assert.equal(
    (await pool.query('SELECT password_hash FROM users WHERE id=$1', [accountId])).rows[0]
      .password_hash,
    'existing-hash',
  );
});

test('guests can save and read practice while old account cookies cannot own or expose it', async () => {
  const guest = await request('/guest', {
    method: 'POST',
    cookie: `${accountCookie}; typica_guest=${formerGuestToken}`,
    body: {},
  });
  assert.equal(guest.response.status, 201);
  assert.notEqual(guest.body.id, accountProfileId);
  const guestCookie = guest.response.headers.get('set-cookie').split(';')[0];
  assert.match(guest.response.headers.get('set-cookie'), /Secure/);
  const cookie = `${accountCookie}; ${guestCookie}`;
  const value = attempt();
  const saved = await request(`/attempts/${value.id}/finish`, {
    method: 'PUT',
    cookie,
    body: value,
  });
  assert.equal(saved.response.status, 200);
  const status = await request('/auth/session', { cookie });
  assert.equal(status.body.accountsEnabled, false);
  assert.equal(status.body.user, null);
  assert.equal(status.body.profileId, guest.body.id);
  const history = await request('/history', { cookie });
  assert.equal(history.response.status, 200);
  assert.deepEqual(
    history.body.items.map((item) => item.id),
    [value.id],
  );
  const owner = await pool.query('SELECT profile_id FROM typing_attempts WHERE id=$1', [value.id]);
  assert.equal(owner.rows[0].profile_id, guest.body.id);
  assert.equal(
    (await request(`/attempts/${value.id}`, { cookie: accountCookie })).response.status,
    401,
  );
  assert.equal(
    (await request('/history', { cookie, headers: { 'X-Typica-Profile': accountProfileId } }))
      .response.status,
    409,
  );
});

test('a guest write racing an account merge cannot redirect into account history', async () => {
  const database = app.get(Database);
  const mergedGuestId = randomUUID();
  await pool.query(
    `INSERT INTO profiles(id,token_hash,expires_at,merged_into_profile_id)
     VALUES ($1,$2,now()+interval '1 day',$3)`,
    [mergedGuestId, hashToken(freshToken()), accountProfileId],
  );
  for (const profileId of [accountProfileId, mergedGuestId])
    await assert.rejects(
      database.transaction((client) => database.lockProfile(client, profileId)),
      (error) => error.getStatus() === 409,
    );
});
