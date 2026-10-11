import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RouteService } from './route.service';
import { ROUTE_TRANSITION } from './route-transition';
import type { SitePage, SiteRoute } from './site-routes';

const RETURN_PAGE_KEY = 'typica.return-page.v1';

describe('RouteService', () => {
  beforeEach(() => {
    sessionStorage.removeItem(RETURN_PAGE_KEY);
    window.history.replaceState(null, '', '/pt-br/practice/');
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.removeItem(RETURN_PAGE_KEY);
    window.history.replaceState(null, '', '/');
  });
  it('follows ordinary links while keeping Portuguese route identity', () => {
    const routes = TestBed.inject(RouteService);
    const event = new MouseEvent('click', { button: 0, cancelable: true });
    routes.follow(event, 'history');
    expect(event.defaultPrevented).toBe(true);
    expect(window.location.pathname).toBe('/pt-br/history/');
    expect(routes.current()).toEqual({ language: 'pt', page: 'history' });
    routes.navigate('history', 'pt-PT');
    expect(window.location.pathname).toBe('/pt-pt/history/');
  });
  it.each([
    { ctrlKey: true },
    { metaKey: true },
    { shiftKey: true },
    { altKey: true },
    { button: 1 },
  ])('leaves browser modifier behavior intact for %j', (options) => {
    const routes = TestBed.inject(RouteService);
    const event = new MouseEvent('click', { cancelable: true, ...options });
    routes.follow(event, 'test');
    expect(event.defaultPrevented).toBe(false);
    expect(window.location.pathname).toBe('/pt-br/practice/');
  });
  it('synchronizes screen and locale from browser history events', () => {
    const routes = TestBed.inject(RouteService);
    window.history.replaceState(null, '', '/fr/test/');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(routes.current()).toEqual({ language: 'fr', page: 'test' });
    window.history.replaceState(null, '', '/fr/missing/');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(routes.current()).toEqual({ language: 'fr', page: 'not-found' });
    expect(routes.returnPage()).toBe('test');
  });

  it.each<SitePage>(['home', 'practice', 'test', 'history'])(
    'returns from account to the last committed %s page, including after reload',
    (page) => {
      let routes = TestBed.inject(RouteService);
      routes.navigate(page);
      routes.navigate('account');
      expect(routes.returnPage()).toBe(page);
      expect(sessionStorage.getItem(RETURN_PAGE_KEY)).toBe(page);
      TestBed.resetTestingModule();
      routes = TestBed.inject(RouteService);
      routes.navigate('account', 'pt-PT');
      expect(routes.returnPath()).toBe(routes.path(page, 'pt-PT'));
      const event = new MouseEvent('click', { cancelable: true });
      routes.returnToPrevious(event);
      expect(event.defaultPrevented).toBe(true);
      expect(routes.current()).toEqual({ language: 'pt-PT', page });
    },
  );

  it.each([null, 'account', 'not-found', '/en/test/', 'https://elsewhere.example/'])(
    'uses home for an initial account visit with invalid stored page %s',
    (page) => {
      if (page !== null) sessionStorage.setItem(RETURN_PAGE_KEY, page);
      window.history.replaceState(null, '', '/ru/account/?action=verify#token=example');
      const routes = TestBed.inject(RouteService);
      expect(routes.returnPage()).toBe('home');
      expect(routes.returnPath()).toBe('/ru/');
      routes.navigate('account', 'fr');
      expect(routes.returnPath()).toBe('/fr/');
    },
  );

  it('keeps the previous destination on a direct invalid route and replaces it on a valid visit', () => {
    sessionStorage.setItem(RETURN_PAGE_KEY, 'history');
    window.history.replaceState(null, '', '/fr/missing/');
    const routes = TestBed.inject(RouteService);
    expect(routes.returnPath()).toBe('/fr/history/');
    routes.navigate('home');
    routes.navigate('account');
    expect(routes.returnPage()).toBe('home');
  });

  it('preserves native modifier behavior on the guest return link', () => {
    const routes = TestBed.inject(RouteService);
    routes.navigate('account');
    const event = new MouseEvent('click', { metaKey: true, cancelable: true });
    routes.returnToPrevious(event);
    expect(event.defaultPrevented).toBe(false);
    expect(routes.current().page).toBe('account');
    expect(routes.returnPage()).toBe('practice');
  });

  it('continues to remember navigation when session storage is blocked', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      window.history.replaceState(null, '', '/en/account/');
      const routes = TestBed.inject(RouteService);
      expect(routes.returnPage()).toBe('home');
      routes.navigate('history');
      routes.navigate('account');
      expect(routes.returnPage()).toBe('history');
    } finally {
      get.mockRestore();
      set.mockRestore();
    }
  });
});

describe('RouteService with deferred transitions', () => {
  let callbacks: Array<() => void>;
  let transition: { run: ReturnType<typeof vi.fn> };
  beforeEach(() => {
    sessionStorage.removeItem(RETURN_PAGE_KEY);
    window.history.replaceState(null, '', '/en/');
    callbacks = [];
    transition = {
      run: vi.fn((_from: SiteRoute, _to: SiteRoute, update: () => void, _animate?: boolean) =>
        callbacks.push(update),
      ),
    };
    TestBed.configureTestingModule({
      providers: [{ provide: ROUTE_TRANSITION, useValue: transition }],
    });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    sessionStorage.removeItem(RETURN_PAGE_KEY);
    window.history.replaceState(null, '', '/');
  });

  it('never commits an obsolete callback after rapidly changing destination', () => {
    const routes = TestBed.inject(RouteService);
    routes.navigate('practice');
    routes.navigate('account');
    expect(routes.current()).toEqual({ language: 'en', page: 'home' });
    callbacks[1]();
    callbacks[0]();
    expect(routes.current()).toEqual({ language: 'en', page: 'account' });
    expect(window.location.pathname).toBe('/en/account/');
    expect(transition.run).toHaveBeenCalledTimes(2);
    expect(routes.returnPage()).toBe('home');
    expect(sessionStorage.getItem(RETURN_PAGE_KEY)).toBe('home');
  });

  it('ignores a pending callback even when it runs before the latest one', () => {
    const routes = TestBed.inject(RouteService);
    routes.navigate('practice');
    routes.navigate('history');
    callbacks[0]();
    expect(routes.current().page).toBe('home');
    expect(routes.returnPage()).toBe('home');
    callbacks[1]();
    expect(routes.current().page).toBe('history');
    expect(sessionStorage.getItem(RETURN_PAGE_KEY)).toBe('history');
  });

  it('routes a browser pop directly and invalidates the old click callback', () => {
    const routes = TestBed.inject(RouteService);
    routes.navigate('account');
    window.history.replaceState(null, '', '/fr/practice/');
    window.dispatchEvent(new PopStateEvent('popstate'));
    callbacks[1]();
    callbacks[0]();
    expect(routes.current()).toEqual({ language: 'fr', page: 'practice' });
    expect(window.location.pathname).toBe('/fr/practice/');
    expect(routes.returnPage()).toBe('practice');
  });

  it('does not add its animation to a browser-provided back gesture', () => {
    const routes = TestBed.inject(RouteService);
    window.history.replaceState(null, '', '/en/practice/');
    const event = new PopStateEvent('popstate');
    Object.defineProperty(event, 'hasUAVisualTransition', { value: true });
    window.dispatchEvent(event);
    expect(transition.run.mock.calls[0][3]).toBe(false);
    callbacks[0]();
    expect(routes.current().page).toBe('practice');
  });

  it('a locale-only change can supersede a queued page change without later reversal', () => {
    const routes = TestBed.inject(RouteService);
    routes.navigate('practice');
    routes.navigate('home', 'de');
    callbacks[1]();
    callbacks[0]();
    expect(routes.current()).toEqual({ language: 'de', page: 'home' });
    expect(window.location.pathname).toBe('/de/');
  });

  it('never persists an uncommitted page after service destruction', () => {
    const routes = TestBed.inject(RouteService);
    routes.navigate('test');
    TestBed.resetTestingModule();
    callbacks[0]();
    expect(sessionStorage.getItem(RETURN_PAGE_KEY)).toBe('home');
  });
});
