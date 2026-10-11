import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createApp } from '../apps/api/dist/app.js';
import { staticWeb } from '../apps/api/dist/static-web.js';

const directory = fileURLToPath(new URL('../apps/web/dist/typica/browser/', import.meta.url));
const manifest = JSON.parse(
  await readFile(
    new URL('../apps/web/dist/typica/browser/route-manifest.json', import.meta.url),
    'utf8',
  ),
);
assert.ok(manifest.origin, 'Build with an explicit PUBLIC_ORIGIN before release verification');
process.env.NODE_ENV = 'production';
process.env.WEB_ORIGIN = manifest.origin;
process.env.COOKIE_SECURE = 'true';
const app = await createApp({ logger: false });
try {
  app.use(await staticWeb(directory, manifest.origin, true));
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const health = await fetch(base + '/api/health');
  assert.equal(health.status, 200, 'Migrations and catalog must be ready');
  assert.deepEqual(await health.json(), { status: 'ok' });
  for (const route of manifest.routes) {
    const response = await fetch(base + route.path);
    assert.equal(response.status, 200, route.path);
    const html = await response.text();
    assert.ok(html.includes('<h1'), `${route.path} contains its public heading before JavaScript`);
    if (route.private || !manifest.indexingEnabled) {
      assert.match(response.headers.get('x-robots-tag'), /noindex/, route.path);
    } else {
      assert.ok(html.includes(`href="${manifest.origin}${route.path}"`), route.path);
    }
  }
  for (const redirect of manifest.redirects) {
    const response = await fetch(base + redirect.from, { redirect: 'manual' });
    assert.equal(response.status, 308, redirect.from);
    assert.equal(response.headers.get('location'), redirect.to, redirect.from);
    assert.equal((await fetch(base + redirect.to, { redirect: 'manual' })).status, 200);
  }
  for (const path of [
    '/missing',
    '/en/unknown/',
    '/__dev/results',
    '/prototypes/keyboard/',
    '/route-manifest.json',
    '/en/history/index.html',
    '/en/history/index%2ehtml',
    '/api/missing',
  ]) {
    assert.equal((await fetch(base + path)).status, 404, path);
  }
  for (const path of [
    '/favicon.svg',
    '/apple-touch-icon.png',
    '/social-card.png',
    '/patterns/seigaiha.svg',
    '/patterns/ichimatsu.svg',
    '/sitemap.xml',
    '/robots.txt',
  ]) {
    assert.equal((await fetch(base + path)).status, 200, path);
  }
  console.log(
    `Production HTTP checks passed: health, ${manifest.routes.length} routes, ${manifest.redirects.length} redirects, private noindex, assets and real 404s.`,
  );
} finally {
  await app.close();
}
