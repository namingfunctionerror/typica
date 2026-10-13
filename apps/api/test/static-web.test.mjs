import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import express from 'express';
import { staticWeb } from '../dist/static-web.js';

test('production routes, redirects, assets, private noindex and real 404 responses', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'typica-static-'));
  let server;
  try {
    await mkdir(join(directory, 'en/history'), { recursive: true });
    await mkdir(join(directory, 'privacy'), { recursive: true });
    await writeFile(join(directory, 'privacy/index.html'), '<h1>Privacy policy</h1>');
    await writeFile(join(directory, 'en/index.html'), '<h1>Practice and Typing Test</h1>');
    await writeFile(
      join(directory, 'en/history/index.html'),
      '<meta name="robots" content="noindex"><h1>History</h1>',
    );
    await writeFile(join(directory, '404.html'), '<h1>Not found</h1>');
    await writeFile(join(directory, 'main-ABCDEFGH.js'), '/* app */');
    await writeFile(
      join(directory, 'route-manifest.json'),
      JSON.stringify({
        origin: 'https://typica.run',
        indexingEnabled: true,
        routes: [
          { path: '/en/', file: 'en/index.html', private: false },
          { path: '/en/history/', file: 'en/history/index.html', private: true },
        ],
        redirects: [
          { from: '/', to: '/en/' },
          { from: '/history', to: '/en/history/' },
        ],
      }),
    );
    await assert.rejects(() => staticWeb(directory, 'https://different.run', true), /must match/);
    const app = express();
    app.use(await staticWeb(directory, 'https://typica.run', true));
    app.get('/api/health', (_request, response) => response.json({ status: 'ok' }));
    server = await new Promise((resolve) => {
      const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    });
    const base = `http://127.0.0.1:${server.address().port}`;
    const root = await fetch(base + '/?utm_source=test', { redirect: 'manual' });
    assert.equal(root.status, 308);
    assert.equal(root.headers.get('location'), '/en/?utm_source=test');
    const home = await fetch(base + '/en/');
    assert.equal(home.status, 200);
    assert.equal(home.headers.get('x-robots-tag'), null);
    const privacyRedirect = await fetch(base + '/privacy?source=account', { redirect: 'manual' });
    assert.equal(privacyRedirect.status, 308);
    assert.equal(privacyRedirect.headers.get('location'), '/privacy/?source=account');
    const privacy = await fetch(base + '/privacy/');
    assert.equal(privacy.status, 200);
    assert.match(privacy.headers.get('content-type'), /text\/html/);
    assert.equal(privacy.headers.get('cache-control'), 'no-cache');
    assert.equal(privacy.headers.get('x-robots-tag'), null);
    assert.equal(await privacy.text(), '<h1>Privacy policy</h1>');
    const history = await fetch(base + '/en/history/');
    assert.equal(history.status, 200);
    assert.match(history.headers.get('x-robots-tag'), /noindex/);
    assert.equal(history.headers.get('cache-control'), 'no-store');
    for (const path of [
      '/unknown',
      '/en/history/index.html',
      '/route-manifest.json',
      '/privacy/index.html',
      '/privacy/unknown/',
      '/prototypes/keyboard/',
    ]) {
      assert.equal((await fetch(base + path)).status, 404, path);
    }
    const asset = await fetch(base + '/main-ABCDEFGH.js');
    assert.equal(asset.status, 200);
    assert.match(asset.headers.get('cache-control'), /immutable/);
    assert.deepEqual(await (await fetch(base + '/api/health')).json(), { status: 'ok' });
    const privateHead = await fetch(base + '/en/history/', { method: 'HEAD' });
    assert.equal(privateHead.status, 200);
    assert.match(privateHead.headers.get('x-robots-tag'), /noindex/);
  } finally {
    if (server) await new Promise((resolve) => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
