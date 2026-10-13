import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';
import pg from 'pg';
import { assessText } from '@typica/typing-core';
import { createApp } from '../dist/app.js';
import { migrate } from '../dist/cli/migrate.js';
import { seedCatalog } from '../dist/cli/seed.js';

const origin = 'http://127.0.0.1:4200';
const schema = `api_test_${randomUUID().replaceAll('-', '')}`;
const databaseUrl =
  process.env.TEST_DATABASE_URL ??
  process.env.DATABASE_URL ??
  'postgres://typica:typica@127.0.0.1:54329/typica';
const admin = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 5_000 });
let pool;
let app;
let base;
let catalog;
let cookie;
let otherCookie;
const seed = {
  languages: [{ code: 'en', nativeName: 'English', direction: 'ltr' }],
  texts: [
    {
      id: 'en-test',
      language: 'en',
      title: 'Test passage',
      category: 'classics',
      tags: ['test'],
      text: 'A simple passage for a typing session. '.repeat(10),
      source: {
        kind: 'literature',
        author: 'An author',
        work: 'A book',
        url: 'https://example.org/book',
      },
    },
  ],
};

async function request(path, options = {}) {
  const { cookie: auth = cookie, body, method = 'GET', ...rest } = options;
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(auth ? { Cookie: auth } : {}),
      ...(method === 'GET' ? {} : { Origin: origin, 'Content-Type': 'application/json' }),
      ...rest.headers,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { response, body: await response.json() };
}
function start(overrides = {}) {
  const text = catalog.texts[0];
  return {
    id: randomUUID(),
    origin: 'catalog',
    textVersionId: text.versionId,
    language: 'en',
    totalCharacters: text.assessment.characterCount,
    startedAt: '2026-01-01T10:00:00.000Z',
    rules: { stopOnError: false, mergeErrors: true, recoverPauseTime: false },
    keyboardPlatform: 'windows',
    ...overrides,
  };
}
function finish(value = start(), overrides = {}) {
  return {
    ...value,
    finishedAt: '2026-01-01T10:01:00.000Z',
    activeDurationMs: 60_000,
    typedCharacters: value.totalCharacters,
    correctCharacters: value.totalCharacters,
    scoringErrors: 5,
    displayErrors: 2,
    countedInputs: value.totalCharacters + 5,
    averageKeyIntervalMs: 125,
    keyIntervalSamples: value.totalCharacters,
    pausedDurationMs: 0,
    recoveredDurationMs: 0,
    rulesChanges: [],
    assessment: null,
    ...overrides,
  };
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
  const migrations = (await readdir(new URL('../migrations/', import.meta.url)))
    .filter((name) => /^\d+_[a-z0-9_]+\.sql$/.test(name))
    .sort();
  assert.deepEqual(await migrate(pool), migrations);
  assert.deepEqual(await migrate(pool), []);
  assert.equal((await seedCatalog(pool, seed)).versionsCreated, 1);
  assert.equal((await seedCatalog(pool, seed)).versionsCreated, 0);
  app = await createApp({ logger: false });
  await app.listen(0, '127.0.0.1');
  base = `${await app.getUrl()}/api`;
  const guest = await request('/guest', { method: 'POST', cookie: null, body: {} });
  assert.equal(guest.response.status, 201);
  const setCookie = guest.response.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Lax/i);
  cookie = setCookie.split(';')[0];
  const other = await request('/guest', { method: 'POST', cookie: null, body: {} });
  otherCookie = other.response.headers.get('set-cookie').split(';')[0];
  catalog = (await request('/catalog', { cookie: null })).body;
});

after(async () => {
  await app?.close();
  await pool?.end();
  await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await admin.end();
});

test('persists guests using a hashed cookie and resumes the same identity', async () => {
  const first = await request('/guest', { method: 'POST', body: {} });
  const second = await request('/guest', { method: 'POST', body: {} });
  assert.equal(first.body.id, second.body.id);
  const { rows } = await pool.query('SELECT token_hash FROM profiles WHERE id=$1', [first.body.id]);
  assert.match(rows[0].token_hash, /^[a-f0-9]{64}$/);
  assert.notEqual(rows[0].token_hash, cookie.split('=')[1]);
  assert.equal((await request('/history', { cookie: null })).response.status, 401);
});

test('localhost development origin can establish a guest, save an attempt, and read its history', async () => {
  const headers = { Origin: 'http://localhost:4200' };
  const guest = await request('/guest', { method: 'POST', cookie: null, body: {}, headers });
  assert.equal(guest.response.status, 201);
  const localCookie = guest.response.headers.get('set-cookie').split(';')[0];
  const resumed = await request('/guest', {
    method: 'POST',
    cookie: localCookie,
    body: {},
    headers,
  });
  assert.equal(resumed.body.id, guest.body.id);

  const value = start();
  assert.equal(
    (
      await request(`/attempts/${value.id}/start`, {
        method: 'PUT',
        cookie: localCookie,
        body: value,
        headers,
      })
    ).response.status,
    200,
  );
  const completed = await request(`/attempts/${value.id}/finish`, {
    method: 'PUT',
    cookie: localCookie,
    body: finish(value),
    headers,
  });
  assert.equal(completed.response.status, 200);
  const detail = await request(`/attempts/${value.id}`, { cookie: localCookie, headers });
  assert.equal(detail.response.status, 200);
  assert.deepEqual(detail.body, completed.body);
  const history = await request('/history', { cookie: localCookie, headers });
  assert.equal(history.response.status, 200);
  assert.equal(history.body.total, 1);
  assert.deepEqual(
    history.body.items.map((item) => item.id),
    [value.id],
  );
});

test('development aliases reject unrelated, suffix, other-port, other-protocol, and missing origins', async () => {
  const value = start();
  for (const untrusted of [
    'https://evil.example',
    'http://localhost:4201',
    'http://127.0.0.1:4201',
    'https://localhost:4200',
    'http://localhost.evil.example:4200',
    'http://127.0.0.1.evil.example:4200',
    'null',
    undefined,
  ]) {
    for (const [path, method, payload] of [
      ['/guest', 'POST', {}],
      [`/attempts/${value.id}/start`, 'PUT', value],
    ]) {
      const result = await fetch(`${base}${path}`, {
        method,
        headers: {
          Cookie: cookie,
          'Content-Type': 'application/json',
          ...(untrusted === undefined ? {} : { Origin: untrusted }),
        },
        body: JSON.stringify(payload),
      });
      assert.equal(result.status, 403, `${method} ${path}: ${untrusted ?? '(missing)'}`);
      assert.equal(result.headers.get('set-cookie'), null);
    }
  }
  assert.equal(
    (await pool.query('SELECT id FROM typing_attempts WHERE id=$1', [value.id])).rowCount,
    0,
  );
});

test('rejects cross-origin writes, form content, malformed and oversized JSON', async () => {
  assert.equal(
    (
      await request('/guest', {
        method: 'POST',
        body: {},
        headers: { Origin: 'https://evil.example' },
      })
    ).response.status,
    403,
  );
  assert.equal(
    (
      await request('/guest', {
        method: 'POST',
        body: {},
        headers: { 'Content-Type': 'text/plain' },
      })
    ).response.status,
    415,
  );
  const malformed = await fetch(`${base}/guest`, {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: '{',
  });
  assert.equal(malformed.status, 400);
  const oversized = await request('/assess', {
    method: 'POST',
    body: { text: 'a'.repeat(150_000) },
  });
  assert.equal(oversized.response.status, 413);
});

test('catalog is public and custom assessment never persists its contents', async () => {
  assert.equal(catalog.texts.length, 1);
  assert.equal(catalog.texts[0].version, 1);
  const before = (await pool.query('SELECT count(*) AS n FROM text_versions')).rows[0].n;
  const assessed = await request('/assess', {
    method: 'POST',
    cookie: null,
    body: { text: 'Private custom words. '.repeat(20), language: 'en' },
  });
  assert.equal(assessed.response.status, 201);
  assert.equal(assessed.body.characterCount, 440);
  assert.equal((await pool.query('SELECT count(*) AS n FROM text_versions')).rows[0].n, before);
  assert.equal(
    (await request('/assess', { method: 'POST', body: { text: 'abc', language: 'zz' } })).response
      .status,
    400,
  );
});

test('start and finish retries are idempotent; the server computes score from counters', async () => {
  const value = start();
  const starts = await Promise.all(
    Array.from({ length: 4 }, () =>
      request(`/attempts/${value.id}/start`, { method: 'PUT', body: value }),
    ),
  );
  starts.forEach((result) => assert.equal(result.response.status, 200));
  assert.equal((await request('/progress')).body.lastStartedTextId, 'en-test');
  const payload = finish(value);
  const completed = await Promise.all(
    Array.from({ length: 4 }, () =>
      request(`/attempts/${value.id}/finish`, { method: 'PUT', body: payload }),
    ),
  );
  completed.forEach((result) => {
    assert.equal(result.response.status, 200);
    assert.deepEqual(result.body, completed[0].body);
  });
  const saved = completed[0].body;
  assert.equal(saved.cpm, value.totalCharacters);
  assert.equal(saved.score, value.totalCharacters / (1 + 5 / value.totalCharacters) ** 2);
  assert.equal(saved.assessment.version, catalog.texts[0].assessment.version);
  assert.equal(saved.scoreVersion, 'score-v1');
  assert.equal((await request(`/attempts/${value.id}`)).body.id, value.id);
  assert.equal(
    (
      await request(`/attempts/${value.id}/finish`, {
        method: 'PUT',
        body: { ...payload, scoringErrors: 6 },
      })
    ).response.status,
    409,
  );
  assert.equal(
    (
      await request(`/attempts/${value.id}/start`, {
        method: 'PUT',
        body: { ...value, keyboardPlatform: 'mac' },
      })
    ).response.status,
    409,
  );
  assert.equal(
    (await request(`/attempts/${value.id}/abandon`, { method: 'POST', body: {} })).body.status,
    'completed',
  );
  assert.deepEqual((await request('/progress')).body.completedTextIds, ['en-test']);
});

test('finish arriving first survives delayed start and abandon requests', async () => {
  const value = start();
  assert.equal(
    (await request(`/attempts/${value.id}/finish`, { method: 'PUT', body: finish(value) })).response
      .status,
    200,
  );
  assert.equal(
    (await request(`/attempts/${value.id}/start`, { method: 'PUT', body: value })).body.status,
    'completed',
  );
  assert.equal(
    (await request(`/attempts/${value.id}/abandon`, { method: 'POST', body: {} })).body.status,
    'completed',
  );
  const abandoned = start();
  await request(`/attempts/${abandoned.id}/start`, { method: 'PUT', body: abandoned });
  assert.equal(
    (await request(`/attempts/${abandoned.id}/abandon`, { method: 'POST', body: {} })).body.status,
    'abandoned',
  );
  assert.equal(
    (await request(`/attempts/${abandoned.id}/start`, { method: 'PUT', body: abandoned })).body
      .status,
    'abandoned',
  );
  assert.equal(
    (await request(`/attempts/${abandoned.id}/finish`, { method: 'PUT', body: finish(abandoned) }))
      .body.status,
    'completed',
  );
});

test('owners cannot read or overwrite another owner attempts', async () => {
  const value = start();
  await request(`/attempts/${value.id}/finish`, { method: 'PUT', body: finish(value) });
  assert.equal(
    (await request(`/attempts/${value.id}`, { cookie: otherCookie })).response.status,
    404,
  );
  assert.equal(
    (
      await request(`/attempts/${value.id}/start`, {
        method: 'PUT',
        cookie: otherCookie,
        body: value,
      })
    ).response.status,
    409,
  );
  assert.equal(
    (
      await request(`/attempts/${value.id}/finish`, {
        method: 'PUT',
        cookie: otherCookie,
        body: finish(value),
      })
    ).response.status,
    409,
  );
  assert.equal((await request('/history', { cookie: otherCookie })).body.total, 0);
});

test('validates catalog identity and does not retain raw custom text', async () => {
  const wrong = start({ totalCharacters: 1 });
  assert.equal(
    (await request(`/attempts/${wrong.id}/start`, { method: 'PUT', body: wrong })).response.status,
    400,
  );
  const custom = start({ origin: 'custom', textVersionId: null, totalCharacters: 3 });
  const body = finish(custom, {
    finishedAt: custom.startedAt,
    activeDurationMs: 0,
    typedCharacters: 3,
    correctCharacters: 3,
    scoringErrors: 0,
    displayErrors: 0,
    countedInputs: 3,
    averageKeyIntervalMs: null,
    keyIntervalSamples: 0,
  });
  assert.equal(
    (
      await request(`/attempts/${custom.id}/finish`, {
        method: 'PUT',
        body: { ...body, text: 'abc' },
      })
    ).response.status,
    400,
  );
  const saved = await request(`/attempts/${custom.id}/finish`, { method: 'PUT', body });
  assert.equal(saved.response.status, 200);
  assert.equal(saved.body.textId, null);
  assert.equal(saved.body.score, 0);
});

test('rejects finite durations that overflow the computed speed without persisting a result', async () => {
  const value = start({ origin: 'custom', textVersionId: null, totalCharacters: 1 });
  const payload = finish(value, {
    finishedAt: value.startedAt,
    activeDurationMs: Number.MIN_VALUE,
    scoringErrors: 0,
    displayErrors: 0,
    countedInputs: 1,
    averageKeyIntervalMs: null,
    keyIntervalSamples: 0,
  });
  const result = await request(`/attempts/${value.id}/finish`, { method: 'PUT', body: payload });
  assert.equal(result.response.status, 400);
  assert.match(result.body.message, /invalid speed/);
  const stored = await pool.query('SELECT id FROM typing_attempts WHERE id=$1', [value.id]);
  assert.equal(stored.rowCount, 0);
});

test('history paginates with an independent total and language filter', async () => {
  const history = await request('/history?page=1&pageSize=2&language=en');
  assert.equal(history.response.status, 200);
  assert.equal(history.body.items.length, 2);
  assert.ok(history.body.total > 2);
  const empty = await request('/history?page=999&pageSize=2');
  assert.equal(empty.body.items.length, 0);
  assert.equal(empty.body.total, history.body.total);
  assert.equal((await request('/history?language=fr')).body.total, 0);
  assert.equal((await request('/history?pageSize=101')).response.status, 400);
});

test('does not persist custom assessment character samples and normalizes retries consistently', async () => {
  const assessment = assessText('秘密', 'en');
  assert.deepEqual(assessment.unsupportedCharacters, ['秘', '密']);
  const value = start({ origin: 'custom', textVersionId: null, totalCharacters: 2 });
  const payload = finish(value, {
    assessment,
    scoringErrors: 0,
    displayErrors: 0,
    countedInputs: 2,
  });
  const saved = await request(`/attempts/${value.id}/finish`, { method: 'PUT', body: payload });
  assert.equal(saved.response.status, 200);
  assert.deepEqual(saved.body.assessment.unsupportedCharacters, []);
  const retry = await request(`/attempts/${value.id}/finish`, { method: 'PUT', body: payload });
  assert.deepEqual(retry.body, saved.body);
  const strippedRetry = await request(`/attempts/${value.id}/finish`, {
    method: 'PUT',
    body: { ...payload, assessment: { ...assessment, unsupportedCharacters: [] } },
  });
  assert.deepEqual(strippedRetry.body, saved.body);
  const stored = await pool.query(
    'SELECT start_payload,finish_payload,result FROM typing_attempts WHERE id=$1',
    [value.id],
  );
  assert.doesNotMatch(JSON.stringify(stored.rows[0]), /[秘密]/u);
});

test('seeding new text content creates a revision without altering saved history', async () => {
  const firstVersion = catalog.texts[0].versionId;
  const updated = structuredClone(seed);
  updated.texts[0].text += 'An additional sentence.';
  assert.equal((await seedCatalog(pool, updated)).versionsCreated, 1);
  const next = (await request('/catalog')).body.texts[0];
  assert.equal(next.version, 2);
  assert.notEqual(next.versionId, firstVersion);
  const historical = await request(`/texts/versions/${firstVersion}`, { cookie: null });
  assert.equal(historical.response.status, 200);
  assert.equal(historical.body.text, seed.texts[0].text);
  assert.equal(historical.body.version, 1);
  assert.deepEqual(historical.body.source, seed.texts[0].source);
  assert.equal(
    (await pool.query('SELECT character_count FROM text_versions WHERE id=$1', [firstVersion]))
      .rows[0].character_count,
    catalog.texts[0].assessment.characterCount,
  );
  await assert.rejects(
    pool.query("UPDATE text_versions SET body='changed' WHERE id=$1", [firstVersion]),
    /immutable/,
  );

  updated.texts[0].title = 'Corrected title';
  updated.texts[0].source.url = 'https://example.org/corrected-edition';
  assert.equal((await seedCatalog(pool, updated)).versionsCreated, 1);
  const corrected = (await request('/catalog')).body.texts[0];
  assert.equal(corrected.version, 3);
  assert.notEqual(corrected.versionId, next.versionId);
  const value = start({
    textVersionId: corrected.versionId,
    totalCharacters: corrected.assessment.characterCount,
  });
  assert.equal(
    (await request(`/attempts/${value.id}/finish`, { method: 'PUT', body: finish(value) })).body
      .title,
    'Corrected title',
  );
  assert.equal(
    (await request(`/texts/versions/${next.versionId}`)).body.title,
    seed.texts[0].title,
  );
});

test('expired guest tokens cannot access history and receive a new profile', async () => {
  const initial = await request('/guest', { method: 'POST', cookie: otherCookie, body: {} });
  await pool.query("UPDATE profiles SET expires_at=now()-interval '1 second' WHERE id=$1", [
    initial.body.id,
  ]);
  assert.equal((await request('/history', { cookie: otherCookie })).response.status, 401);
  const renewed = await request('/guest', { method: 'POST', cookie: otherCookie, body: {} });
  assert.notEqual(renewed.body.id, initial.body.id);
});

test('keeps European and Brazilian Portuguese catalogs, assessments and history distinct', async () => {
  const bundled = JSON.parse(
    await readFile(new URL('../../../data/catalog.json', import.meta.url), 'utf8'),
  );
  const regional = {
    languages: bundled.languages.filter(({ code }) => code === 'pt' || code === 'pt-PT'),
    texts: bundled.texts.filter(({ language }) => language === 'pt' || language === 'pt-PT'),
  };
  assert.equal(regional.languages.length, 2);
  assert.equal(regional.texts.length, 100);
  assert.equal((await seedCatalog(pool, regional)).versionsCreated, 100);
  assert.equal((await seedCatalog(pool, regional)).versionsCreated, 0);
  const result = (await request('/catalog', { cookie: null })).body;
  for (const [code, name, profile] of [
    ['pt', 'Português (Brasil)', 'pt-br-abnt2'],
    ['pt-PT', 'Português (Portugal)', 'pt-pt-qwerty'],
  ]) {
    assert.equal(result.languages.find((language) => language.code === code).nativeName, name);
    const texts = result.texts.filter((text) => text.language === code);
    assert.equal(texts.length, 50);
    assert.ok(
      texts.every(
        (text) => text.assessment.status === 'rated' && text.assessment.profile === profile,
      ),
    );
    const assessed = await request('/assess', {
      method: 'POST',
      body: { language: code, text: texts[0].text.repeat(2) },
    });
    assert.equal(assessed.response.status, 201);
    assert.equal(assessed.body.profile, profile);
  }
  const text = result.texts.find((text) => text.language === 'pt-PT');
  const attempt = start({
    language: 'pt-PT',
    textVersionId: text.versionId,
    totalCharacters: text.assessment.characterCount,
  });
  const saved = await request(`/attempts/${attempt.id}/finish`, {
    method: 'PUT',
    body: finish(attempt),
  });
  assert.equal(saved.response.status, 200);
  assert.equal(saved.body.language, 'pt-PT');
  assert.equal(saved.body.assessment.profile, 'pt-pt-qwerty');
  assert.equal((await request('/history?language=pt-PT')).body.total, 1);
  assert.equal((await request('/history?language=pt')).body.total, 0);
  assert.equal((await request(`/texts/versions/${text.versionId}`)).body.text, text.text);
});

test('unifies completed timed and practice history with stable pages, regional filters and ownership', async () => {
  const created = await request('/guest', { method: 'POST', cookie: null, body: {} });
  const auth = created.response.headers.get('set-cookie').split(';')[0];
  const practiceStart = Date.now() - 180_000;
  const practice = start({ startedAt: new Date(practiceStart).toISOString() });
  const savedPractice = await request(`/attempts/${practice.id}/finish`, {
    method: 'PUT',
    cookie: auth,
    body: finish(practice, { finishedAt: new Date(practiceStart + 60_000).toISOString() }),
  });
  assert.equal(savedPractice.response.status, 200);
  const finished = [];
  for (const language of ['en', 'pt', 'pt-PT']) {
    const prepared = await request('/timed-tests/preview', {
      method: 'POST',
      cookie: auth,
      body: { language, numbers: true, punctuation: true },
    });
    assert.equal(prepared.response.status, 201);
    const redeemed = await request('/timed-tests', {
      method: 'POST',
      cookie: auth,
      body: { previewToken: prepared.body.previewToken },
    });
    assert.equal(redeemed.response.status, 201);
    const id = prepared.body.id;
    assert.equal(
      (await request(`/timed-tests/${id}/start`, { method: 'POST', cookie: auth, body: {} }))
        .response.status,
      201,
    );
    const stored = (await pool.query('SELECT session FROM timed_attempts WHERE id=$1', [id]))
      .rows[0];
    const session = { ...stored.session, startedAt: Date.now() - 30_001 };
    await pool.query('UPDATE timed_attempts SET session=$2,deadline_at_ms=$3 WHERE id=$1', [
      id,
      session,
      session.startedAt + 30_000,
    ]);
    const result = await request(`/timed-tests/${id}/finish`, {
      method: 'POST',
      cookie: auth,
      body: { events: [{ type: 'type', value: prepared.body.text[0] }] },
    });
    assert.equal(result.response.status, 201, JSON.stringify(result.body));
    finished.push(result.body);
  }
  const pending = await request('/timed-tests/preview', {
    method: 'POST',
    cookie: auth,
    body: { language: 'en', numbers: false, punctuation: false },
  });
  const history = await request('/history', { cookie: auth });
  assert.equal(history.body.total, 4);
  assert.equal(history.body.items[3].kind, 'practice');
  assert.equal(history.body.items[3].id, practice.id);
  assert.deepEqual(
    history.body.items.slice(0, 3).map((item) => item.kind),
    ['timed', 'timed', 'timed'],
  );
  assert.equal(
    history.body.items.some((item) => item.id === pending.body.id),
    false,
  );
  for (const item of history.body.items.slice(0, 3)) {
    assert.equal(
      item.finishedAt,
      new Date(finished.find((result) => result.id === item.id).deadlineAt).toISOString(),
    );
    assert.deepEqual(item.metrics, finished.find((result) => result.id === item.id).metrics);
    for (const key of ['text', 'session', 'input', 'assessment', 'score', 'origin', 'textId'])
      assert.equal(key in item, false);
    const detail = await request(`/history/timed/${item.id}`, { cookie: auth });
    assert.deepEqual(detail.body, item);
    assert.equal((await request(`/history/timed/${item.id}`, { cookie })).response.status, 404);
  }
  assert.equal(
    (await request(`/history/timed/${pending.body.id}`, { cookie: auth })).response.status,
    404,
  );
  assert.equal(
    (await request(`/history/unknown/${practice.id}`, { cookie: auth })).response.status,
    400,
  );
  const practiceDetail = await request(`/history/practice/${practice.id}`, { cookie: auth });
  assert.deepEqual(practiceDetail.body, { ...savedPractice.body, kind: 'practice' });
  const ids = [];
  for (let page = 1; page <= 5; page++) {
    const result = await request(`/history?page=${page}&pageSize=1`, { cookie: auth });
    assert.equal(result.body.total, 4);
    ids.push(...result.body.items.map((item) => item.id));
  }
  assert.deepEqual(
    ids,
    history.body.items.map((item) => item.id),
  );
  for (const [language, count] of [
    ['en', 2],
    ['pt', 1],
    ['pt-PT', 1],
    ['ru', 0],
  ]) {
    const filtered = await request(`/history?language=${language}`, { cookie: auth });
    assert.equal(filtered.body.total, count);
    assert.ok(filtered.body.items.every((item) => item.language === language));
  }
  const legacy = finished[0];
  await pool.query(
    "UPDATE timed_attempts SET result_metrics=result_metrics-'totalCharacters'-'totalWords'-'correctedWords'-'errorWords' WHERE id=$1",
    [legacy.id],
  );
  const legacyDetail = await request(`/history/timed/${legacy.id}`, { cookie: auth });
  assert.deepEqual(legacyDetail.body.metrics, legacy.metrics);
  assert.deepEqual(
    (await request(`/timed-tests/${legacy.id}`, { cookie: auth })).body.metrics,
    legacyDetail.body.metrics,
  );
});
