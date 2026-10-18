import { DOCUMENT, Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import {
  localeFor,
  pagePath,
  PUBLIC_PAGES,
  SITE_LOCALES,
  type SitePage,
  type SiteRoute,
} from './site-routes';
import type { Language } from '../i18n/languages';

@Injectable({ providedIn: 'root' })
export class PageMetadataService {
  private readonly document = inject(DOCUMENT);
  private readonly meta = inject(Meta);
  private readonly title = inject(Title);
  private readonly origin = this.document.querySelector<HTMLMetaElement>(
    'meta[name="typica:origin"]',
  )?.content;
  private readonly indexingEnabled =
    this.document.querySelector<HTMLMetaElement>('meta[name="typica:indexing"]')?.content ===
    'true';

  update(route: SiteRoute): void {
    const locale = localeFor(route.language);
    const page = locale.pages[route.page];
    const description = 'metaDescription' in page ? page.metaDescription : page.description;
    const isPublic = PUBLIC_PAGES.includes(route.page);
    this.document.documentElement.lang = locale.lang;
    this.title.setTitle(page.title);
    this.meta.updateTag({ name: 'description', content: description });
    this.meta.updateTag({
      name: 'robots',
      content: isPublic && this.indexingEnabled ? 'index, follow' : 'noindex, follow',
    });
    this.meta.updateTag({ property: 'og:type', content: 'website' });
    this.meta.updateTag({ property: 'og:title', content: page.title });
    this.meta.updateTag({ property: 'og:description', content: description });
    this.meta.updateTag({ property: 'og:locale', content: locale.ogLocale });
    this.meta.updateTag({ name: 'twitter:card', content: 'summary_large_image' });
    this.meta.updateTag({ name: 'twitter:title', content: page.title });
    this.meta.updateTag({ name: 'twitter:description', content: description });
    this.document.head
      .querySelectorAll('link[rel="canonical"], link[rel="alternate"][hreflang]')
      .forEach((node) => node.remove());
    this.meta.removeTag('property="og:url"');
    if (!this.origin || !isPublic) return;
    const url = this.origin + pagePath(route.page as SitePage, route.language);
    this.link('canonical', url);
    for (const alternate of SITE_LOCALES) {
      this.link(
        'alternate',
        this.origin + pagePath(route.page as SitePage, alternate.code as Language),
        alternate.lang,
      );
    }
    this.link('alternate', this.origin + pagePath(route.page as SitePage, 'en'), 'x-default');
    this.meta.updateTag({ property: 'og:url', content: url });
    this.meta.updateTag({ property: 'og:image', content: `${this.origin}/social-card.png` });
    this.meta.updateTag({ property: 'og:image:alt', content: 'Typica — type with care' });
    this.meta.updateTag({ name: 'twitter:image', content: `${this.origin}/social-card.png` });
    this.meta.updateTag({ name: 'twitter:image:alt', content: 'Typica — type with care' });
  }

  private link(rel: string, href: string, hreflang?: string): void {
    const link = this.document.createElement('link');
    link.rel = rel;
    link.href = href;
    if (hreflang) link.hreflang = hreflang;
    this.document.head.append(link);
  }
}
