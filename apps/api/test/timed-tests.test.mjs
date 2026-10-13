import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import pg from 'pg';
import {
  createTimedSession,
  eraseTimedText,
  getTimedMetrics,
  MAX_TIMED_INPUT_UNITS,
  refreshTimedSession,
  typeTimedText,
} from '@typica/typing-core';
import { TimedPreviewTokens } from '../dist/timed-preview.js';
import { createApp } from '../dist/app.js';
import { migrate } from '../dist/cli/migrate.js';

const origin = 'http://127.0.0.1:4200';
const schema = `timed_test_${randomUUID().replaceAll('-', '')}`;
const databaseUrl =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgres://typica:typica@127.0.0.1:54329/typica';
const admin = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 5_000 });
let pool;
let app;
let base;
const options = { language: 'en', numbers: false, punctuation: false };
const typed = (value) => ({ type: 'type', value });
const erase = { type: 'erase' };

async function request(path, { cookie, method = 'GET', body, origin: from = origin } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(cookie ? { Cookie: cookie } : {}),
      ...(method === 'GET' ? {} : { Origin: from, 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json() };
}

async function guest() {
  const response = await fetch(`${base}/guest`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(response.status, 201);
  return response.headers.get('set-cookie').split(';')[0];
}

async function prepare(settings = options, cookie) {
  cookie ??= await guest();
  const result = await request('/timed-tests/preview', { cookie, method: 'POST', body: settings });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  return { cookie, preview: result.body };
}

async function create(settings = options, cookie) {
  const prepared = await prepare(settings, cookie);
  cookie = prepared.cookie;
  const result = await request('/timed-tests', {
    cookie,
    method: 'POST',
    body: { previewToken: prepared.preview.previewToken },
  });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  return {
    cookie,
    preview: prepared.preview,
    snapshot: result.body,
    path: `/timed-tests/${result.body.id}`,
  };
}

function action(attempt, name, body = {}) {
  return request(`${attempt.path}/${name}`, { cookie: attempt.cookie, method: 'POST', body });
}
function finish(attempt, events = []) {
  return action(attempt, 'finish', { events });
}
async function elapse(attempt, ageMs = 30_001) {
  const { rows } = await pool.query('SELECT session FROM timed_attempts WHERE id=$1', [
    attempt.snapshot.id,
  ]);
  const now = (
    await pool.query(
      'SELECT floor(extract(epoch FROM clock_timestamp()) * 1000)::double precision AS now',
    )
  ).rows[0].now;
  const session = { ...rows[0].session, startedAt: now - ageMs };
  await pool.query('UPDATE timed_attempts SET session=$2, deadline_at_ms=$3 WHERE id=$1', [
    attempt.snapshot.id,
    session,
    session.startedAt + 30_000,
  ]);
}

before(async () => {
  await admin.query(`CREATE SCHEMA ${schema}`);
  const url = new URL(databaseUrl);
  url.searchParams.set('options', `-c search_path=${schema}`);
  process.env.DATABASE_URL = url.href;
  process.env.WEB_ORIGIN = origin;
  process.env.NODE_ENV = 'test';
  process.env.COOKIE_SECURE = 'false';
  pool = new pg.Pool({ connectionString: url.href });
  await migrate(pool);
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

test('previews are stateless, leave an active attempt untouched, and do not consume its rate budget', async () => {
  const active = await create();
  await action(active, 'start');
  const before = (await pool.query('SELECT count(*)::integer AS total FROM timed_attempts')).rows[0]
    .total;
  for (let index = 0; index < 25; index++) {
    const prepared = await prepare(
      { ...options, numbers: index % 2 === 0, punctuation: index % 3 === 0 },
      active.cookie,
    );
    assert.notEqual(prepared.preview.id, active.snapshot.id);
    assert.equal('status' in prepared.preview, false);
    assert.equal(
      (await request(`/timed-tests/${prepared.preview.id}`, { cookie: active.cookie })).status,
      404,
    );
  }
  assert.equal(
    (await pool.query('SELECT count(*)::integer AS total FROM timed_attempts')).rows[0].total,
    before,
  );
  assert.equal((await request(active.path, { cookie: active.cookie })).body.status, 'running');
  assert.equal((await request('/history', { cookie: active.cookie })).body.total, 0);
  assert.equal((await create(options, active.cookie)).snapshot.status, 'ready');
});

test('redemption preserves the signed preview and concurrent retries create exactly one attempt', async () => {
  const { cookie, preview } = await prepare({ ...options, numbers: true, punctuation: true });
  const responses = await Promise.all(
    Array.from({ length: 5 }, () =>
      request('/timed-tests', {
        cookie,
        method: 'POST',
        body: { previewToken: preview.previewToken },
      }),
    ),
  );
  for (const response of responses) {
    assert.equal(response.status, 201);
    assert.equal(response.body.id, preview.id);
    assert.equal(response.body.text, preview.text);
    assert.deepEqual(response.body.options, preview.options);
    assert.equal(response.body.status, 'ready');
  }
  const attempt = { cookie, snapshot: responses[0].body, path: `/timed-tests/${preview.id}` };
  const started = await action(attempt, 'start');
  const retried = await request('/timed-tests', {
    cookie,
    method: 'POST',
    body: { previewToken: preview.previewToken },
  });
  assert.equal(retried.body.status, 'running');
  assert.equal(retried.body.deadlineAt, started.body.deadlineAt);
  assert.equal(
    (
      await pool.query('SELECT count(*)::integer AS total FROM timed_attempts WHERE id=$1', [
        preview.id,
      ])
    ).rows[0].total,
    1,
  );
});

test('preview redemption rejects another owner, altered targets/options/signatures and expired authorization', async () => {
  const prepared = await prepare();
  const { preview } = prepared;
  const other = await guest();
  const redeem = (token, cookie = prepared.cookie) =>
    request('/timed-tests', { cookie, method: 'POST', body: { previewToken: token } });
  assert.equal((await redeem(preview.previewToken, other)).status, 400);
  const [encoded, signature] = preview.previewToken.split('.');
  const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  for (const changed of [
    { text: 'easy easy easy' },
    { options: { ...options, language: 'ru' } },
    { owner: other },
  ]) {
    const token = `${Buffer.from(JSON.stringify({ ...payload, ...changed })).toString('base64url')}.${signature}`;
    assert.equal((await redeem(token)).status, 400);
  }
  for (const token of [preview.previewToken + '.extra', encoded + '.x', 'invalid'])
    assert.equal((await redeem(token)).status, 400);
  const signer = new TimedPreviewTokens(pool);
  const expired = await signer.issue({ ...payload, expiresAt: Date.now() - 1 });
  assert.equal((await redeem(expired)).status, 400);
  assert.equal(
    (
      await pool.query('SELECT count(*)::integer AS total FROM timed_attempts WHERE id=$1', [
        preview.id,
      ])
    ).rows[0].total,
    0,
  );
});

test('a preview survives API restarts and independent workers use the same persistent signing key', async () => {
  const prepared = await prepare();
  const secondApp = await createApp({ logger: false });
  try {
    await secondApp.listen(0, '127.0.0.1');
    const response = await fetch(`${await secondApp.getUrl()}/api/timed-tests`, {
      method: 'POST',
      headers: { Cookie: prepared.cookie, Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ previewToken: prepared.preview.previewToken }),
    });
    assert.equal(response.status, 201);
    assert.equal((await response.json()).text, prepared.preview.text);
  } finally {
    await secondApp.close();
  }
  const next = await prepare();
  await app.close();
  app = await createApp({ logger: false });
  await app.listen(0, '127.0.0.1');
  base = `${await app.getUrl()}/api`;
  const response = await request('/timed-tests', {
    cookie: next.cookie,
    method: 'POST',
    body: { previewToken: next.preview.previewToken },
  });
  assert.equal(response.status, 201);
  assert.equal(response.body.text, next.preview.text);
  assert.equal(
    (await pool.query('SELECT count(*)::integer AS total FROM timed_preview_key')).rows[0].total,
    1,
  );
});

test('a guest preview follows its verified profile merge and cannot be redeemed by an unrelated profile', async () => {
  const prepared = await prepare();
  const target = await prepare();
  const signer = new TimedPreviewTokens(pool);
  const from = await signer.read(prepared.preview.previewToken);
  const to = await signer.read(target.preview.previewToken);
  await pool.query('UPDATE profiles SET merged_into_profile_id=$2 WHERE id=$1', [
    from.owner,
    to.owner,
  ]);
  const result = await request('/timed-tests', {
    cookie: target.cookie,
    method: 'POST',
    body: { previewToken: prepared.preview.previewToken },
  });
  assert.equal(result.status, 201);
  assert.equal(result.body.text, prepared.preview.text);
  assert.equal(
    (await pool.query('SELECT profile_id FROM timed_attempts WHERE id=$1', [from.id])).rows[0]
      .profile_id,
    to.owner,
  );
  assert.equal((await request(`/timed-tests/${from.id}`, { cookie: await guest() })).status, 404);
});

test('prepares one bounded random target without starting the clock or exposing duplicate state', async () => {
  const first = await create({ ...options, numbers: true, punctuation: true });
  const second = await create();
  assert.match(first.snapshot.id, /^[a-f0-9-]{36}$/);
  assert.notEqual(first.snapshot.id, second.snapshot.id);
  assert.notEqual(first.snapshot.text, second.snapshot.text);
  assert.match(first.snapshot.text, /[0-9]/);
  assert.match(first.snapshot.text, /[,.!?:;"()[\]]/);
  assert.equal(first.snapshot.text.split(' ').length, 800);
  assert.equal(first.snapshot.durationMs, 30_000);
  assert.equal(first.snapshot.maxInputUnits, MAX_TIMED_INPUT_UNITS);
  assert.equal(first.snapshot.status, 'ready');
  assert.equal(first.snapshot.startedAt, null);
  assert.equal(first.snapshot.deadlineAt, null);
  assert.equal(first.snapshot.submitDeadlineAt, null);
  assert.equal(first.snapshot.metrics, null);
  for (const key of ['session', 'input', 'extraInput', 'nextSequence'])
    assert.equal(key in first.snapshot, false);
  assert.equal(
    (
      await request('/timed-tests', {
        method: 'POST',
        body: { previewToken: first.preview.previewToken },
      })
    ).status,
    401,
  );
  assert.equal(
    (
      await request('/timed-tests', {
        cookie: first.cookie,
        method: 'POST',
        body: options,
        origin: 'https://evil.example',
      })
    ).status,
    403,
  );
});

test('strict protocol rejects forged targets, clocks, metrics, options and malformed transcripts', async () => {
  const attempt = await create();
  for (const extra of [
    { id: randomUUID() },
    { text: 'x' },
    { startedAt: 0 },
    { metrics: {} },
    { durationMs: 1 },
  ]) {
    assert.equal(
      (
        await request('/timed-tests', {
          cookie: attempt.cookie,
          method: 'POST',
          body: { previewToken: attempt.preview.previewToken, ...extra },
        })
      ).status,
      400,
    );
    assert.equal((await action(attempt, 'start', extra)).status, 400);
    assert.equal((await action(attempt, 'finish', { events: [], ...extra })).status, 400);
  }
  assert.equal(
    (
      await request('/timed-tests/preview', {
        cookie: attempt.cookie,
        method: 'POST',
        body: { ...options, language: 'zz' },
      })
    ).status,
    400,
  );
  for (const body of [
    {},
    { events: [], options },
    { sequence: 0, events: [] },
    { events: [{ ...typed('a'), at: 0 }] },
    { events: [{ ...erase, value: 'a' }] },
    { events: [typed('a'.repeat(9))] },
    { events: [typed('\n')] },
    { events: [typed('\u200b')] },
    { events: [typed('')] },
    { events: Array.from({ length: MAX_TIMED_INPUT_UNITS + 1 }, () => erase) },
    { events: Array.from({ length: 190 }, () => typed('abcdefgh')) },
  ]) {
    assert.equal((await action(attempt, 'finish', body)).status, 400);
  }
  const unchanged = await request(attempt.path, { cookie: attempt.cookie });
  assert.equal(unchanged.body.status, 'ready');
  assert.equal(unchanged.body.metrics, null);
});

test('every route checks ownership and unknown ids, and the streaming endpoint is removed', async () => {
  const attempt = await create();
  const other = await guest();
  for (const path of [attempt.path, `/timed-tests/${randomUUID()}`]) {
    assert.equal((await request(path, { cookie: other })).status, 404);
    for (const name of ['start', 'finish', 'abandon']) {
      const body = name === 'finish' ? { events: [] } : {};
      assert.equal(
        (await request(`${path}/${name}`, { cookie: other, method: 'POST', body })).status,
        404,
      );
    }
  }
  assert.equal((await request(attempt.path)).status, 401);
  assert.equal((await action(attempt, 'input', { sequence: 0, events: [typed('a')] })).status, 404);
  assert.equal((await request('/timed-tests/invalid', { cookie: attempt.cookie })).status, 400);
});

test('start fixes a server deadline once, including concurrent retries', async () => {
  const attempt = await create();
  const responses = await Promise.all(Array.from({ length: 5 }, () => action(attempt, 'start')));
  for (const response of responses) {
    assert.equal(response.status, 201);
    assert.equal(response.body.status, 'running');
    assert.equal(response.body.startedAt, responses[0].body.startedAt);
    assert.equal(response.body.deadlineAt - response.body.startedAt, 30_000);
    assert.equal(response.body.submitDeadlineAt - response.body.deadlineAt, 120_000);
    assert.equal(response.body.metrics, null);
    assert.equal('text' in response.body, false);
  }
  const repeat = await action(attempt, 'start');
  assert.equal(repeat.body.deadlineAt, responses[0].body.deadlineAt);
});

test('finish rejects unstarted and premature attempts, and GET never fabricates a result', async () => {
  const attempt = await create();
  assert.equal((await finish(attempt, [typed('a')])).status, 409);
  await action(attempt, 'start');
  assert.equal((await finish(attempt, [typed('a')])).status, 409);
  await elapse(attempt);
  const waiting = await request(attempt.path, { cookie: attempt.cookie });
  assert.equal(waiting.body.status, 'running');
  assert.equal(waiting.body.metrics, null);
  const result = await finish(attempt, [typed(attempt.snapshot.text[0])]);
  assert.equal(result.status, 201);
  assert.equal(result.body.status, 'finished');
  assert.equal(result.body.metrics.elapsedMs, 30_000);
  assert.equal(result.body.metrics.charactersPerMinute, 2);
  assert.equal(result.body.metrics.accuracy, 100);
  assert.equal('text' in result.body, false);
  assert.equal((await request('/history', { cookie: attempt.cookie })).body.total, 1);
});

test('ordered replay derives corrected and remaining errors while preserving cumulative accuracy', async () => {
  const attempt = await create();
  await action(attempt, 'start');
  await elapse(attempt);
  const correct = attempt.snapshot.text[0];
  const result = await finish(attempt, [typed('#'), erase, typed(correct)]);
  assert.equal(result.status, 201);
  assert.equal(result.body.metrics.correctCharacters, 1);
  assert.equal(result.body.metrics.typedCharacters, 2);
  assert.equal(result.body.metrics.accuracy, 50);
  assert.equal(result.body.metrics.errors, 1);
  assert.equal(result.body.metrics.correctedErrors, 1);
  assert.equal(result.body.metrics.remainingErrors, 0);
  assert.equal(result.body.metrics.rawCharactersPerMinute, 4);
  const stored = (
    await pool.query('SELECT session,result_metrics FROM timed_attempts WHERE id=$1', [
      attempt.snapshot.id,
    ])
  ).rows[0];
  assert.equal('characters' in stored.session, false);
  assert.equal(stored.session.text, attempt.snapshot.text);
  assert.deepEqual(stored.session.input, [correct]);
  assert.deepEqual(stored.result_metrics, result.body.metrics);
});

test('new attempts omit derived character arrays and old completed rows still derive their result', async () => {
  const attempt = await create();
  const ready = (
    await pool.query('SELECT session FROM timed_attempts WHERE id=$1', [attempt.snapshot.id])
  ).rows[0].session;
  assert.equal('characters' in ready, false);
  await action(attempt, 'start');
  await elapse(attempt);
  const completed = await finish(attempt, [typed('#'), erase, typed(attempt.snapshot.text[0])]);
  // A legacy completed row has no cached result and may still carry its derived array.
  await pool.query(
    "UPDATE timed_attempts SET result_metrics=NULL,session=session || jsonb_build_object('characters',to_jsonb(string_to_array(session->>'text',NULL))) WHERE id=$1",
    [attempt.snapshot.id],
  );
  const legacy = await request(attempt.path, { cookie: attempt.cookie });
  assert.equal(legacy.body.status, 'finished');
  assert.deepEqual(legacy.body.metrics, completed.body.metrics);
  await pool.query("UPDATE timed_attempts SET session=session-'characters' WHERE id=$1", [
    attempt.snapshot.id,
  ]);
  assert.deepEqual(
    (await request(attempt.path, { cookie: attempt.cookie })).body.metrics,
    completed.body.metrics,
  );
});

test('finish retries are idempotent under row locks and a different transcript cannot alter a result', async () => {
  const attempt = await create();
  await action(attempt, 'start');
  await elapse(attempt);
  const events = [typed(attempt.snapshot.text[0])];
  const results = await Promise.all(Array.from({ length: 4 }, () => finish(attempt, events)));
  for (const result of results) {
    assert.equal(result.status, 201);
    assert.deepEqual(result.body.metrics, results[0].body.metrics);
  }
  assert.equal((await finish(attempt, [typed('#')])).status, 409);
  assert.equal((await finish(attempt, [...events, erase])).status, 409);
  assert.equal((await action(attempt, 'abandon')).body.status, 'finished');
  assert.deepEqual(
    (await request(attempt.path, { cookie: attempt.cookie })).body.metrics,
    results[0].body.metrics,
  );
});

test('word ratios match the client replay and cannot accumulate repeated correction credit', async () => {
  const attempt = await create();
  await pool.query('UPDATE timed_attempts SET session=$2 WHERE id=$1', [
    attempt.snapshot.id,
    createTimedSession(options, 'cat dog now'),
  ]);
  await action(attempt, 'start');
  await elapse(attempt);
  const events = [
    typed('x'),
    erase,
    typed('c'),
    erase,
    typed('x'),
    erase,
    typed('cat '),
    typed('d '),
    typed('n'),
  ];
  const result = await finish(attempt, events);
  assert.equal(result.status, 201);
  let client = createTimedSession(options, 'cat dog now');
  for (const event of events)
    client =
      event.type === 'erase'
        ? eraseTimedText(client, 0)
        : typeTimedText(client, event.value, 0, { extend: false });
  client = refreshTimedSession(client, 30_000);
  assert.deepEqual(result.body.metrics, getTimedMetrics(client, 30_000));
  assert.equal(result.body.metrics.correctedWords, 1);
  assert.equal(result.body.metrics.errorWords, 2);
  assert.equal(result.body.metrics.correctWords, 1);
  assert.equal(result.body.metrics.totalWords, 3);
  assert.equal(result.body.metrics.correctCharacters, 7);
  assert.equal(result.body.metrics.totalCharacters, 9);
});

test('old cached metrics gain final denominators and do not invent missing word history', async () => {
  const attempt = await create();
  await pool.query('UPDATE timed_attempts SET session=$2 WHERE id=$1', [
    attempt.snapshot.id,
    createTimedSession(options, 'cat dog'),
  ]);
  await action(attempt, 'start');
  await elapse(attempt);
  const result = await finish(attempt, [typed('x'), erase, typed('cat ')]);
  await pool.query(
    "UPDATE timed_attempts SET result_metrics=result_metrics-'totalCharacters'-'totalWords'-'correctedWords'-'errorWords' WHERE id=$1",
    [attempt.snapshot.id],
  );
  const oldCache = await request(attempt.path, { cookie: attempt.cookie });
  assert.deepEqual(oldCache.body.metrics, result.body.metrics);
  await pool.query(
    "UPDATE timed_attempts SET session=session-'errorPositions'-'extraErrorCounts'-'correctionHistoryComplete' WHERE id=$1",
    [attempt.snapshot.id],
  );
  const missingHistory = await request(attempt.path, { cookie: attempt.cookie });
  assert.equal(missingHistory.body.metrics.correctedWords, null);
  assert.equal(missingHistory.body.metrics.errorWords, null);
  assert.equal(missingHistory.body.metrics.correctCharacters, 4);
  assert.equal(missingHistory.body.metrics.totalCharacters, 4);
  assert.equal(missingHistory.body.metrics.correctWords, 1);
  assert.equal(missingHistory.body.metrics.totalWords, 1);
  assert.equal(missingHistory.body.metrics.errors, 1);
});

test('the input budget counts graphemes and deletions, accepting its boundary but no more', async () => {
  const attempt = await create();
  await action(attempt, 'start');
  await elapse(attempt);
  const events = Array.from({ length: MAX_TIMED_INPUT_UNITS - 2 }, () => erase);
  events.push(typed('e\u0301'), erase);
  const accepted = await finish(attempt, events);
  assert.equal(accepted.status, 201);
  assert.equal(accepted.body.metrics.typedCharacters, 1);
  assert.equal(accepted.body.metrics.correctCharacters, 0);
  const rejected = await create();
  assert.equal((await finish(rejected, [...events, erase])).status, 400);
});

test('the grace window permits delayed delivery, but expiration never accepts or scores a late transcript', async () => {
  const delayed = await create();
  await action(delayed, 'start');
  await elapse(delayed, 145_000);
  assert.equal((await finish(delayed, [typed('a')])).body.status, 'finished');
  const late = await create();
  await action(late, 'start');
  await elapse(late, 150_100);
  const rejected = await finish(late, [typed('a')]);
  assert.equal(rejected.body.status, 'abandoned');
  assert.equal(rejected.body.metrics, null);
  assert.equal((await action(late, 'start')).body.status, 'abandoned');
  assert.equal((await request(late.path, { cookie: late.cookie })).body.status, 'abandoned');
});

test('only one active attempt exists per owner and idle attempts expire without starting', async () => {
  const first = await create();
  const second = await create(options, first.cookie);
  assert.equal((await request(first.path, { cookie: first.cookie })).body.status, 'abandoned');
  const lateRetry = await request('/timed-tests', {
    cookie: first.cookie,
    method: 'POST',
    body: { previewToken: first.preview.previewToken },
  });
  assert.equal(lateRetry.body.status, 'abandoned');
  assert.equal((await request(second.path, { cookie: first.cookie })).body.status, 'ready');
  const count = await pool.query(
    "SELECT count(*)::integer AS n FROM timed_attempts WHERE profile_id=(SELECT profile_id FROM timed_attempts WHERE id=$1) AND status IN ('ready','running')",
    [second.snapshot.id],
  );
  assert.equal(count.rows[0].n, 1);
  await pool.query('UPDATE timed_attempts SET ready_expires_at_ms=0 WHERE id=$1', [
    second.snapshot.id,
  ]);
  const expired = await action(second, 'start');
  assert.equal(expired.body.status, 'abandoned');
  assert.equal(expired.body.startedAt, null);
  assert.equal(expired.body.metrics, null);
});

test('creation rate limit remains effective across concurrent requests', async () => {
  const cookie = await guest();
  const previews = await Promise.all(Array.from({ length: 22 }, () => prepare(options, cookie)));
  const results = await Promise.all(
    previews.map(({ preview }) =>
      request('/timed-tests', {
        cookie,
        method: 'POST',
        body: { previewToken: preview.previewToken },
      }),
    ),
  );
  assert.equal(results.filter(({ status }) => status === 201).length, 20);
  assert.equal(results.filter(({ status }) => status === 429).length, 2);
});

test('a finite target covers the maximum skipping transcript without generating extra words', async () => {
  const attempt = await create();
  let session = createTimedSession(options, attempt.snapshot.text);
  let units = 0;
  while (units < MAX_TIMED_INPUT_UNITS) {
    const character = session.characters[session.input.length];
    assert.ok(character);
    const value = units % 2 === 0 ? character : ' ';
    session = typeTimedText(session, value, 100, {
      extend: false,
      random: () => {
        throw new Error('Unexpected generation');
      },
    });
    units++;
  }
  assert.equal(session.text, attempt.snapshot.text);
  assert.ok(session.characters.length > session.input.length);
});

test('deadline, target and finalized corrections persist across API restarts', async () => {
  const attempt = await create();
  const started = await action(attempt, 'start');
  await app.close();
  app = await createApp({ logger: false });
  await app.listen(0, '127.0.0.1');
  base = `${await app.getUrl()}/api`;
  const restored = await request(attempt.path, { cookie: attempt.cookie });
  assert.equal(restored.body.startedAt, started.body.startedAt);
  assert.equal(restored.body.deadlineAt, started.body.deadlineAt);
  assert.equal(restored.body.text, attempt.snapshot.text);
  await elapse(attempt);
  const events = [typed('#'), erase, typed(attempt.snapshot.text[0])];
  const completed = await finish(attempt, events);
  await app.close();
  app = await createApp({ logger: false });
  await app.listen(0, '127.0.0.1');
  base = `${await app.getUrl()}/api`;
  const retried = await finish(attempt, events);
  assert.equal(retried.status, 201);
  assert.deepEqual(retried.body.metrics, completed.body.metrics);
  assert.equal(retried.body.metrics.correctedErrors, 1);
});

test('the protocol migration abandons legacy active attempts and preserves completed results', async () => {
  const isolated = `timed_migration_${randomUUID().replaceAll('-', '')}`;
  const client = await admin.connect();
  try {
    await client.query('BEGIN');
    await client.query(`CREATE SCHEMA ${isolated}`);
    await client.query(`SET LOCAL search_path TO ${isolated}`);
    for (const file of ['001_initial.sql', '002_timed_tests.sql']) {
      await client.query(await readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8'));
    }
    const ids = [];
    for (const status of ['ready', 'running', 'finished']) {
      const owner = randomUUID();
      const id = randomUUID();
      ids.push(id);
      await client.query(
        "INSERT INTO profiles(id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 day')",
        [owner, owner],
      );
      await client.query(
        'INSERT INTO timed_attempts(id,profile_id,status,created_at_ms,updated_at_ms,ready_expires_at_ms,deadline_at_ms,session,rate_updated_at_ms) VALUES($1,$2,$3,0,0,1000,30000,$4,0)',
        [id, owner, status, createTimedSession(options, 'cat dog')],
      );
    }
    await client.query(
      await readFile(new URL('../migrations/003_timed_transcripts.sql', import.meta.url), 'utf8'),
    );
    for (let index = 0; index < ids.length; index++) {
      const row = (
        await client.query('SELECT status,session FROM timed_attempts WHERE id=$1', [ids[index]])
      ).rows[0];
      assert.equal(row.status, index === 2 ? 'finished' : 'abandoned');
      assert.equal(row.session.text, 'cat dog');
    }
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
});
