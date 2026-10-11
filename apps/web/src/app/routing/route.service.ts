import { DOCUMENT, DestroyRef, Injectable, inject, signal } from '@angular/core';
import type { Language } from '../i18n/languages';
import { pagePath, parseRoute, type SitePage, type SiteRoute } from './site-routes';
import { ROUTE_TRANSITION } from './route-transition';

const RETURN_PAGE_KEY = 'typica.return-page.v1';
type ReturnPage = Exclude<SitePage, 'account'>;

function isReturnPage(page: string | null): page is ReturnPage {
  return page === 'home' || page === 'practice' || page === 'test' || page === 'history';
}

@Injectable({ providedIn: 'root' })
export class RouteService {
  private readonly document = inject(DOCUMENT);
  private readonly transition = inject(ROUTE_TRANSITION, { optional: true });
  private readonly lastVisitedPage = signal(this.readReturnPage());
  private navigationVersion = 0;
  readonly current = signal(parseRoute(this.document.location?.pathname ?? '/'));

  constructor() {
    this.rememberPage(this.current());
    const pop = (event: PopStateEvent) =>
      this.changeRoute(parseRoute(this.document.location.pathname), !event.hasUAVisualTransition);
    this.document.defaultView?.addEventListener('popstate', pop);
    inject(DestroyRef).onDestroy(() => {
      ++this.navigationVersion;
      this.document.defaultView?.removeEventListener('popstate', pop);
    });
  }

  path(page: SitePage, language: Language = this.current().language): string {
    return pagePath(page, language);
  }

  returnPage(): SitePage {
    return this.lastVisitedPage();
  }

  returnPath(): string {
    return this.path(this.returnPage());
  }

  returnToPrevious(event: MouseEvent): void {
    this.follow(event, this.returnPage());
  }

  navigate(page: SitePage, language: Language = this.current().language, replace = false): void {
    const path = this.path(page, language);
    if (path !== this.document.location?.pathname) {
      this.document.defaultView?.history[replace ? 'replaceState' : 'pushState'](null, '', path);
    }
    this.changeRoute({ language, page });
  }

  private changeRoute(next: SiteRoute, animate = true): void {
    const version = ++this.navigationVersion;
    const update = () => {
      // A skipped browser transition can still run its callback after a newer navigation.
      if (version === this.navigationVersion) {
        this.current.set(next);
        this.rememberPage(next);
      }
    };
    if (this.transition) this.transition.run(this.current(), next, update, animate);
    else update();
  }

  follow(event: MouseEvent, page: SitePage, language?: Language): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    event.preventDefault();
    this.navigate(page, language);
  }

  private readReturnPage(): ReturnPage {
    try {
      const page = this.document.defaultView?.sessionStorage.getItem(RETURN_PAGE_KEY) ?? null;
      return isReturnPage(page) ? page : 'home';
    } catch {
      return 'home';
    }
  }

  private rememberPage(route: SiteRoute): void {
    if (!isReturnPage(route.page)) return;
    this.lastVisitedPage.set(route.page);
    try {
      this.document.defaultView?.sessionStorage.setItem(RETURN_PAGE_KEY, route.page);
    } catch {
      // The current tab still remembers the page when browser storage is unavailable.
    }
  }
}
