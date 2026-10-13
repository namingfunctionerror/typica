import express, { type RequestHandler } from 'express';
import { readFile, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

interface RouteManifest {
  origin: string | null;
  indexingEnabled: boolean;
  routes: { path: string; file: string; private: boolean }[];
  redirects: { from: string; to: string }[];
}

/** Serve only declared application routes; unknown URLs must remain real 404s. */
export async function staticWeb(
  directory: string,
  origin: string,
  production = false,
): Promise<RequestHandler> {
  const root = resolve(directory);
  const manifest: RouteManifest = JSON.parse(
    await readFile(resolve(root, 'route-manifest.json'), 'utf8'),
  );
  if (production && manifest.origin !== origin)
    throw new Error(
      'The frontend PUBLIC_ORIGIN must match the API WEB_ORIGIN; rebuild the frontend',
    );
  const routes = new Map(manifest.routes.map((route) => [route.path, route]));
  const redirects = new Map(manifest.redirects.map((redirect) => [redirect.from, redirect.to]));
  // The privacy notice is a standalone document, outside the localized app shell.
  routes.set('/privacy/', { path: '/privacy/', file: 'privacy/index.html', private: false });
  redirects.set('/privacy', '/privacy/');
  for (const route of routes.values()) {
    const file = resolve(root, route.file);
    if (!file.startsWith(root + sep)) throw new Error('Invalid frontend route manifest');
    await stat(file);
  }
  await stat(resolve(root, '404.html'));
  const assets = express.static(root, {
    index: false,
    redirect: false,
    dotfiles: 'deny',
    setHeaders(response, file) {
      response.setHeader(
        'Cache-Control',
        /[-.][A-Z0-9]{8,}\.(js|css)$/i.test(file)
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=3600',
      );
      response.setHeader('X-Content-Type-Options', 'nosniff');
    },
  });
  return (request, response, next) => {
    if (request.path === '/api' || request.path.startsWith('/api/')) return next();
    if (!['GET', 'HEAD'].includes(request.method)) return next();
    response.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    if (!manifest.indexingEnabled) response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    const destination = redirects.get(request.path);
    if (destination) {
      const query = request.url.includes('?') ? request.url.slice(request.url.indexOf('?')) : '';
      response.redirect(308, destination + query);
      return;
    }
    const route = routes.get(request.path);
    if (route) {
      response.setHeader('Cache-Control', 'no-cache');
      if (route.private) {
        response.setHeader('X-Robots-Tag', 'noindex, nofollow');
        response.setHeader('Cache-Control', 'no-store');
      }
      response.sendFile(resolve(root, route.file));
      return;
    }
    const notFound = () => {
      response.setHeader('X-Robots-Tag', 'noindex, nofollow');
      response.setHeader('Cache-Control', 'no-store');
      response.status(404).sendFile(resolve(root, '404.html'));
    };
    // Internal HTML and the routing manifest are not public asset endpoints.
    if (
      !/\.(?:js|css|svg|png|jpe?g|webp|ico|woff2?|ttf|txt|xml|webmanifest)$/i.test(request.path) ||
      request.path.startsWith('/prototypes/')
    ) {
      notFound();
      return;
    }
    assets(request, response, (error?: unknown) => (error ? next(error) : notFound()));
  };
}
