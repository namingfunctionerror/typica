import assert from 'node:assert/strict';
import { readFile, access, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'apps/web/dist/typica/browser');
const data = JSON.parse(
  await readFile(resolve(root, 'apps/web/src/app/routing/site-data.json'), 'utf8'),
);
const manifest = JSON.parse(await readFile(resolve(output, 'route-manifest.json'), 'utf8'));
assert.equal(manifest.routes.length, 40);
assert.equal(manifest.routes.filter(({ private: hidden }) => !hidden).length, 24);
const sitemap = new JSDOM(await readFile(resolve(output, 'sitemap.xml'), 'utf8'), {
  contentType: 'text/xml',
}).window.document;
const locations = [...sitemap.querySelectorAll('loc')].map((node) => node.textContent);
assert.equal(locations.length, manifest.origin ? 24 : 0);
assert.equal(new Set(locations).size, locations.length);
for (const route of manifest.routes) {
  const html = await readFile(resolve(output, route.file), 'utf8');
  const document = new JSDOM(html).window.document;
  const segments = route.path.split('/').filter(Boolean);
  const locale = data.locales.find(({ prefix }) => prefix === segments[0]);
  const page = segments[1] ?? 'home';
  const copy = locale.pages[page];
  assert.equal(document.documentElement.lang, locale.lang, route.path);
  assert.equal(document.querySelectorAll('title').length, 1);
  assert.equal(document.title, copy.title);
  assert.equal(document.querySelector('meta[property="og:locale"]').content, locale.ogLocale);
  assert.equal(document.querySelectorAll('meta[name="description"]').length, 1);
  assert.equal(
    document.querySelector('meta[name="description"]').content,
    copy.metaDescription ?? copy.description,
  );
  assert.equal(document.querySelectorAll('h1').length, 1);
  assert.equal(document.querySelector('h1').textContent, copy.heading);
  assert.ok(document.querySelector('app-root main'), 'Public content must exist before JavaScript');
  assert.equal(
    document.querySelector('meta[name="robots"]').content,
    !route.private && manifest.indexingEnabled ? 'index, follow' : 'noindex, follow',
  );
  assert.ok(
    !/typica\.guest|access_token|refresh_token|textVersionId|guestId|sessionId/i.test(html),
  );
  const canonicals = document.querySelectorAll('link[rel="canonical"]');
  const alternates = document.querySelectorAll('link[rel="alternate"]');
  if (manifest.origin && !route.private) {
    assert.equal(canonicals.length, 1, route.path);
    assert.equal(canonicals[0].getAttribute('href'), manifest.origin + route.path);
    assert.equal(alternates.length, 9);
    for (const alternate of data.locales) {
      const path = `/${alternate.prefix}/${page === 'home' ? '' : page + '/'}`;
      assert.equal(
        document.querySelector(`link[hreflang="${alternate.lang}"]`).getAttribute('href'),
        manifest.origin + path,
      );
    }
    assert.equal(
      document.querySelector('link[hreflang="x-default"]').getAttribute('href'),
      manifest.origin + `/en/${page === 'home' ? '' : page + '/'}`,
    );
    assert.ok(locations.includes(manifest.origin + route.path));
    assert.equal(
      document.querySelector('meta[property="og:url"]').content,
      manifest.origin + route.path,
    );
    assert.equal(
      document.querySelector('meta[property="og:image"]').content,
      manifest.origin + '/social-card.png',
    );
  } else {
    assert.equal(canonicals.length, 0);
    assert.equal(alternates.length, 0);
    assert.ok(!locations.includes(manifest.origin + route.path));
  }
}
const notFound = new JSDOM(await readFile(resolve(output, '404.html'), 'utf8')).window.document;
assert.equal(notFound.querySelector('meta[name="robots"]').content, 'noindex, follow');
assert.equal(notFound.querySelectorAll('link[rel="canonical"]').length, 0);
for (const file of [
  'favicon.svg',
  'apple-touch-icon.png',
  'social-card.png',
  'patterns/seigaiha.svg',
  'patterns/ichimatsu.svg',
])
  await access(resolve(output, file));
await assert.rejects(access(resolve(output, 'prototypes')));
for (const file of (await readdir(output)).filter((name) => name.endsWith('.js'))) {
  assert.ok(
    !(await readFile(resolve(output, file), 'utf8')).includes('app-results-preview'),
    `Production preview code leaked into ${file}`,
  );
}
assert.ok(!manifest.routes.some(({ path }) => path.includes('__dev') || path.includes('preview')));
console.log(
  `Validated ${manifest.routes.length} initial HTML documents, ${locations.length} canonical sitemap URLs, reciprocal hreflang, private-page noindex and public assets.`,
);
