import { describe, expect, it } from 'vitest';
import { localeFor, pagePath, parseRoute, SITE_LOCALES, type SitePage } from './site-routes';
import type { Language } from '../i18n/languages';

describe('localized site routes', () => {
  it.each(SITE_LOCALES)(
    'round-trips each page for $code without mixing Portuguese variants',
    ({ code, lang }) => {
      for (const page of ['home', 'practice', 'test', 'history', 'account'] as SitePage[]) {
        const language = code as Language;
        expect(parseRoute(pagePath(page, language))).toEqual({ language, page });
        expect(localeFor(language).lang).toBe(lang);
      }
    },
  );
  it.each([
    '/unknown/',
    '/en/no-such-page/',
    '/en/test/extra/',
    '/__dev/results',
    '/results-preview',
    '/en/home/',
  ])('rejects unknown route %s', (path) => {
    expect(parseRoute(path).page).toBe('not-found');
  });
  it('keeps old routes deterministic', () => {
    expect(parseRoute('/')).toEqual({ language: 'en', page: 'home' });
    expect(parseRoute('/practice')).toEqual({ language: 'en', page: 'practice' });
    expect(parseRoute('/history')).toEqual({ language: 'en', page: 'history' });
  });
});
