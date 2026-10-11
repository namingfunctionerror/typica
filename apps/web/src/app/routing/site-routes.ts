import data from './site-data.json';
import type { Language } from '../i18n/languages';

export type SitePage = 'home' | 'practice' | 'test' | 'history' | 'account';
export type RoutePage = SitePage | 'not-found';
export const SITE_LOCALES = data.locales;
export const PUBLIC_PAGES: readonly RoutePage[] = data.publicPages as SitePage[];
export interface SiteRoute {
  language: Language;
  page: RoutePage;
}
export function localeFor(language: Language) {
  return SITE_LOCALES.find((locale) => locale.code === language) ?? SITE_LOCALES[0];
}
export function pagePath(page: SitePage, language: Language): string {
  return `/${localeFor(language).prefix}/${page === 'home' ? '' : `${page}/`}`;
}
export function parseRoute(path: string): SiteRoute {
  const parts = path.split('/').filter(Boolean);
  if (!parts.length) return { language: 'en', page: 'home' };
  if (parts.length === 1 && ['practice', 'test', 'history', 'account'].includes(parts[0])) {
    return { language: 'en', page: parts[0] as SitePage };
  }
  const locale = SITE_LOCALES.find(({ prefix }) => prefix === parts[0]);
  if (!locale) return { language: 'en', page: 'not-found' };
  const page = parts.length === 1 ? 'home' : parts[1];
  return {
    language: locale.code as Language,
    page:
      parts.length <= 2 &&
      ['home', 'practice', 'test', 'history', 'account'].includes(page) &&
      !(parts.length === 2 && page === 'home')
        ? (page as SitePage)
        : 'not-found',
  };
}
