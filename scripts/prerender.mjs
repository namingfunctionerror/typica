import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const output = resolve(root, 'apps/web/dist/typica/browser');
const data = JSON.parse(
  await readFile(resolve(root, 'apps/web/src/app/routing/site-data.json'), 'utf8'),
);
const privacyLabels = Object.fromEntries(
  await Promise.all(
    data.locales.map(async (locale) => [
      locale.code,
      JSON.parse(await readFile(resolve(root, `apps/web/src/app/i18n/${locale.code}.json`), 'utf8'))
        .app.privacy,
    ]),
  ),
);
const rawOrigin = process.env.PUBLIC_ORIGIN?.trim();
let origin = null;
if (rawOrigin) {
  const url = new URL(rawOrigin);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash ||
    url.hostname === 'localhost' ||
    url.hostname.endsWith('.localhost') ||
    /^(127\.|0\.|\[|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname) ||
    ['example.com', 'example.org', 'example.net'].includes(url.hostname) ||
    url.hostname.endsWith('.invalid')
  ) {
    throw new Error(
      'PUBLIC_ORIGIN must be the chosen public HTTPS origin, without path, credentials, query or fragment.',
    );
  }
  origin = url.origin;
} else if (process.env.NODE_ENV === 'production') {
  throw new Error('Set PUBLIC_ORIGIN explicitly for a production release.');
}
if (process.env.INDEXING_ENABLED && !['true', 'false'].includes(process.env.INDEXING_ENABLED)) {
  throw new Error('INDEXING_ENABLED must be true or false.');
}
const indexingEnabled = !!origin && process.env.INDEXING_ENABLED !== 'false';
const template = await readFile(resolve(output, 'index.html'), 'utf8');
const escape = (value) =>
  String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const pathFor = (locale, page) => `/${locale.prefix}/${page === 'home' ? '' : `${page}/`}`;
const pages = [...data.publicPages, ...data.privatePages];
const routes = [];
const redirects = [];
const style = `<style id="static-shell-style">
#static-app{min-height:100svh;padding:100px max(24px,calc((100vw - 780px)/2));display:grid;align-content:center;color:var(--ink,#191919)}
#static-app .static-brand{position:absolute;top:24px;left:32px;font-size:32px;font-weight:600;text-decoration:none;color:inherit}
#static-app h1{font-size:clamp(24px,3vw,38px);font-weight:500;letter-spacing:-.04em;margin:0}
#static-app p{color:var(--muted,#666461);line-height:1.6;margin:14px 0 36px}
#static-app .static-actions{display:grid;grid-template-columns:1fr 1fr;gap:18px}
#static-app .static-actions a{position:relative;isolation:isolate;overflow:hidden;display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:172px;padding:32px;border:1px solid var(--border,#d9d5cf);border-radius:24px;background:var(--surface,#f7f5f2);font-size:clamp(23px,3vw,34px);color:inherit;text-decoration:none}
#static-app .home-action-label,#static-app .home-action-arrow{position:relative;z-index:1}
#static-app .home-action-arrow{color:var(--muted,#666461);font-size:28px}
#static-app .home-pattern{position:absolute;z-index:0;right:0;bottom:0;width:200px;max-width:75%;height:150px;max-height:100%;pointer-events:none;color:var(--muted,#666461);mask-image:radial-gradient(ellipse at center,#000 12%,transparent 70%)}
#static-app .home-pattern::before{content:"";position:absolute;inset:0;background:currentColor;mask-size:cover;mask-position:center;mask-repeat:no-repeat}
#static-app .seigaiha::before{opacity:.19;mask-image:url('/patterns/seigaiha.svg')}
#static-app .ichimatsu::before{opacity:.10;mask-image:url('/patterns/ichimatsu.svg')}
#static-app .static-languages{display:flex;gap:16px;flex-wrap:wrap;margin-top:36px;font-size:12px}
#static-app .static-languages a{color:inherit}
#static-app .static-privacy{display:inline-block;margin-top:24px;font-size:12px;color:var(--muted,#666461);text-underline-offset:3px}
#static-app.not-found{place-items:center;text-align:center}
#static-app .not-found-code{font-size:clamp(112px,18vw,200px);font-weight:500;line-height:1;letter-spacing:-.06em;color:var(--muted,#666461);margin:0 0 20px}
#static-app .home-return{display:inline-flex;align-items:center;gap:24px;margin-top:32px;padding:16px 24px;min-height:56px;border:1px solid var(--border,#d9d5cf);border-radius:16px;background:var(--surface,#f7f5f2);color:var(--ink,#191919);text-decoration:none;transition:background 150ms ease,transform 150ms ease}
#static-app .home-return:hover{background:var(--button-hover,#eeebe6);transform:translateY(-2px)}
#static-app .home-return:focus-visible{outline:2px solid var(--success,#53aa80);outline-offset:4px}
@media(prefers-reduced-motion:reduce){#static-app .home-return{transition:none}}
@media(max-width:560px){#static-app .static-actions{grid-template-columns:1fr}#static-app .static-actions a{min-height:132px}}
</style>`;
function render(locale, page) {
  const copy = locale.pages[page];
  const description = copy.metaDescription ?? copy.description;
  const isPublic = data.publicPages.includes(page);
  const indexable = indexingEnabled && isPublic;
  const path = page === 'not-found' ? null : pathFor(locale, page);
  const meta = [
    `<title>${escape(copy.title)}</title>`,
    `<meta name="description" content="${escape(description)}">`,
    `<meta name="robots" content="${indexable ? 'index, follow' : 'noindex, follow'}">`,
    `<meta name="typica:indexing" content="${indexingEnabled}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:title" content="${escape(copy.title)}">`,
    `<meta property="og:description" content="${escape(description)}">`,
    `<meta property="og:locale" content="${locale.ogLocale}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
    `<meta name="twitter:title" content="${escape(copy.title)}">`,
    `<meta name="twitter:description" content="${escape(description)}">`,
  ];
  if (origin) meta.push(`<meta name="typica:origin" content="${escape(origin)}">`);
  if (origin && isPublic) {
    const url = origin + path;
    meta.push(
      `<link rel="canonical" href="${escape(url)}">`,
      `<meta property="og:url" content="${escape(url)}">`,
      `<meta property="og:image" content="${origin}/social-card.png">`,
      '<meta property="og:image:alt" content="Typica — type with care">',
      `<meta name="twitter:image" content="${origin}/social-card.png">`,
      '<meta name="twitter:image:alt" content="Typica — type with care">',
    );
    for (const alternate of data.locales)
      meta.push(
        `<link rel="alternate" hreflang="${alternate.lang}" href="${origin + pathFor(alternate, page)}">`,
      );
    meta.push(
      `<link rel="alternate" hreflang="x-default" href="${
        origin +
        pathFor(
          data.locales.find(({ code }) => code === 'en'),
          page,
        )
      }">`,
    );
  }
  const actions = `<div class="static-actions"><a class="home-action practice-action" href="${pathFor(locale, 'practice')}"><span class="home-action-label">Practice</span><span class="home-action-arrow" aria-hidden="true">↗</span><span class="home-pattern seigaiha" aria-hidden="true"></span></a><a class="home-action test-action" href="${pathFor(locale, 'test')}"><span class="home-action-label">Typing Test</span><span class="home-action-arrow" aria-hidden="true">↗</span><span class="home-pattern ichimatsu" aria-hidden="true"></span></a></div>`;
  const languages = data.locales
    .map(
      (alternate) =>
        `<a href="${pathFor(alternate, page === 'not-found' ? 'home' : page)}" lang="${alternate.lang}">${escape(alternate.name)}</a>`,
    )
    .join('');
  const privacyLink = `<a class="static-privacy" href="/privacy/">${escape(privacyLabels[locale.code])}</a>`;
  const content =
    page === 'not-found'
      ? `<main id="static-app" class="not-found"><div class="not-found-code" aria-hidden="true">404</div><h1>${escape(copy.heading)}</h1><a class="home-return" href="${pathFor(locale, 'home')}">${escape(locale.goHome)}<span aria-hidden="true">↗</span></a></main>`
      : `<main id="static-app"><a class="static-brand" href="${pathFor(locale, 'home')}">typica.</a><h1>${escape(copy.heading)}</h1><p>${escape(copy.description)}</p>${actions}<nav class="static-languages" aria-label="${escape(locale.interface)}">${languages}</nav>${privacyLink}</main>`;
  return template
    .replace(/<html\b([^>]*)lang="[^"]*"/, `<html$1lang="${locale.lang}"`)
    .replace(/<title>[\s\S]*?<\/title>/g, '')
    .replace(/<meta\s+name="(?:description|robots)"[^>]*>/g, '')
    .replace('</head>', `${meta.join('\n')}\n${style}\n</head>`)
    .replace(/<app-root>\s*<\/app-root>/, `<app-root>${content}</app-root>`);
}
for (const locale of data.locales) {
  for (const page of pages) {
    const path = pathFor(locale, page);
    const file = path.slice(1) + 'index.html';
    await mkdir(dirname(resolve(output, file)), { recursive: true });
    await writeFile(resolve(output, file), render(locale, page));
    routes.push({ path, file, private: data.privatePages.includes(page) });
    redirects.push({ from: path.slice(0, -1), to: path });
  }
}
for (const page of pages) {
  const from = page === 'home' ? '/' : `/${page}`;
  const to = pathFor(
    data.locales.find(({ code }) => code === 'en'),
    page,
  );
  redirects.push({ from, to });
  if (from !== '/') redirects.push({ from: from + '/', to });
}
await writeFile(resolve(output, '404.html'), render(data.locales[0], 'not-found'));
await writeFile(
  resolve(output, 'route-manifest.json'),
  JSON.stringify({ origin, indexingEnabled, routes, redirects }, null, 2) + '\n',
);
const publicRoutes = origin ? routes.filter((route) => !route.private) : [];
const urls = publicRoutes
  .map(({ path }) => `<url><loc>${escape(origin + path)}</loc></url>`)
  .join('\n');
await writeFile(
  resolve(output, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
);
await writeFile(
  resolve(output, 'robots.txt'),
  indexingEnabled
    ? `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`
    : 'User-agent: *\nDisallow: /\n',
);
console.log(
  `Prerendered ${routes.length} safe route shells (${publicRoutes.length} public pages); indexing ${indexingEnabled ? 'enabled' : 'disabled'}.`,
);
