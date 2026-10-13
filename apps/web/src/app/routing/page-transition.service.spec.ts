import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSettingsStore } from '../state/app-settings.store';
import { PageTransitionService } from './page-transition.service';
import type { RoutePage, SiteRoute } from './site-routes';
import { LanguageWipe } from './language-wipe';

function deferred() {
  let resolve!: () => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<void>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

const route = (page: RoutePage): SiteRoute => ({ language: 'en', page });

@Component({ template: '<main>Current page</main>' })
class RenderHost {}

describe('PageTransitionService', () => {
  const enabled = signal(true);
  let reducedMotion: boolean;
  let preferenceListeners: Set<() => void>;
  let originalStart: PropertyDescriptor | undefined;
  let originalMatchMedia: PropertyDescriptor | undefined;
  let service: PageTransitionService;
  let transitions: Array<{
    callback: () => void | Promise<void>;
    transition: ViewTransition;
    ready: ReturnType<typeof deferred>;
    finished: ReturnType<typeof deferred>;
    skip: ReturnType<typeof vi.fn>;
  }>;
  let start: ReturnType<typeof vi.fn>;
  let scroll: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    enabled.set(true);
    reducedMotion = false;
    preferenceListeners = new Set();
    transitions = [];
    originalStart = Object.getOwnPropertyDescriptor(document, 'startViewTransition');
    originalMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: () => ({
        get matches() {
          return reducedMotion;
        },
        addEventListener: (_: string, callback: () => void) => preferenceListeners.add(callback),
        removeEventListener: (_: string, callback: () => void) =>
          preferenceListeners.delete(callback),
      }),
    });
    start = vi.fn((callback: () => void | Promise<void>) => {
      const ready = deferred();
      const finished = deferred();
      const skip = vi.fn();
      const transition = {
        ready: ready.promise,
        finished: finished.promise,
        updateCallbackDone: Promise.resolve(),
        skipTransition: skip,
      } as unknown as ViewTransition;
      transitions.push({ callback, transition, ready, finished, skip });
      return transition;
    });
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      writable: true,
      value: start,
    });
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    TestBed.configureTestingModule({
      providers: [{ provide: AppSettingsStore, useValue: { pageTransitions: enabled } }],
    });
    service = TestBed.inject(PageTransitionService);
    TestBed.tick();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    if (originalStart) Object.defineProperty(document, 'startViewTransition', originalStart);
    else Reflect.deleteProperty(document, 'startViewTransition');
    if (originalMatchMedia) Object.defineProperty(window, 'matchMedia', originalMatchMedia);
    else Reflect.deleteProperty(window, 'matchMedia');
    delete document.documentElement.dataset['pageTransition'];
    delete document.documentElement.dataset['signInTransition'];
    delete document.documentElement.dataset['signInPending'];
  });

  it('holds a staged destination until the signed-in session is confirmed', () => {
    service.stageSignInEntry('practice');
    service.pageRendered('practice');
    expect(document.documentElement.hasAttribute('data-sign-in-pending')).toBe(true);
    expect(document.documentElement.dataset['signInTransition']).toBeUndefined();
    service.cancelSignInEntry();
    expect(document.documentElement.hasAttribute('data-sign-in-pending')).toBe(false);
  });

  it('waits for the signed-in destination to render before entering from above', () => {
    vi.useFakeTimers();
    try {
      service.trackPageRendering();
      service.enterAfterSignIn('practice');
      service.pageRendered('account');
      expect(document.documentElement.dataset['signInTransition']).toBeUndefined();
      service.pageRendered('practice');
      expect(document.documentElement.dataset['signInTransition']).toBe('up');
      expect(scroll).toHaveBeenCalled();
      vi.advanceTimersByTime(550);
      expect(document.documentElement.dataset['signInTransition']).toBeUndefined();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each(['reduced motion', 'transitions disabled'])(
    'keeps the signed-in entry static with %s',
    (preference) => {
      if (preference === 'reduced motion') reducedMotion = true;
      else enabled.set(false);
      service.enterAfterSignIn('home');
      service.pageRendered('home');
      expect(document.documentElement.dataset['signInTransition']).toBeUndefined();
    },
  );

  it('cancels a signed-in entry when the motion preference changes', () => {
    service.enterAfterSignIn('home');
    service.pageRendered('home');
    expect(document.documentElement.dataset['signInTransition']).toBe('up');
    reducedMotion = true;
    for (const listener of preferenceListeners) listener();
    expect(document.documentElement.dataset['signInTransition']).toBeUndefined();
  });

  it.each([
    ['home', 'practice', 'down'],
    ['home', 'account', 'down'],
    ['test', 'history', 'down'],
    ['account', 'home', 'up'],
    ['history', 'practice', 'up'],
    ['test', 'practice', 'up'],
  ] as const)('slides directly %s → %s in the %s direction', (from, to, direction) => {
    const update = vi.fn();
    service.run(route(from), route(to), update);
    expect(start).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset['pageTransition']).toBe(direction);
    expect(update).not.toHaveBeenCalled();
    void transitions[0].callback();
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('falls back to a synchronous locale change when text animation APIs are unavailable', () => {
    const update = vi.fn();
    service.run(route('practice'), { language: 'fr', page: 'practice' }, update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
    expect(scroll).not.toHaveBeenCalled();
    expect(document.documentElement.dataset['pageTransition']).toBeUndefined();
  });

  it('waits for the mounted destination before completing its native update', async () => {
    service.trackPageRendering();
    const update = vi.fn();
    service.run(route('home'), route('test'), update);
    const rendered = transitions[0].callback() as Promise<void>;
    const complete = vi.fn();
    void rendered.then(complete);
    expect(update).toHaveBeenCalledOnce();
    service.pageRendered('home');
    await Promise.resolve();
    expect(complete).not.toHaveBeenCalled();
    expect(scroll).not.toHaveBeenCalled();
    service.pageRendered('test');
    await rendered;
    expect(complete).toHaveBeenCalledOnce();
    expect(scroll).toHaveBeenCalledOnce();
  });

  it('registers rendering readiness before invoking the route update', async () => {
    service.trackPageRendering();
    const update = vi.fn(() => service.pageRendered('history'));
    service.run(route('home'), route('history'), update);
    await transitions[0].callback();
    expect(update).toHaveBeenCalledOnce();
    expect(scroll).toHaveBeenCalledOnce();
  });

  it('releases an obsolete render wait without completing the newer destination', async () => {
    service.trackPageRendering();
    service.run(route('home'), route('history'), vi.fn());
    const obsolete = transitions[0].callback() as Promise<void>;
    service.run(route('history'), route('account'), vi.fn());
    await obsolete;
    const current = transitions[1].callback() as Promise<void>;
    const complete = vi.fn();
    void current.then(complete);
    service.pageRendered('history');
    await Promise.resolve();
    expect(complete).not.toHaveBeenCalled();
    expect(scroll).not.toHaveBeenCalled();
    service.pageRendered('account');
    await current;
    expect(complete).toHaveBeenCalledOnce();
    expect(scroll).toHaveBeenCalledOnce();
  });

  it('releases a pending render wait when destroyed', async () => {
    service.trackPageRendering();
    service.run(route('home'), route('history'), vi.fn());
    const rendered = transitions[0].callback() as Promise<void>;
    TestBed.resetTestingModule();
    await rendered;
    expect(transitions[0].skip).toHaveBeenCalledOnce();
    expect(scroll).not.toHaveBeenCalled();
  });

  it('releases a render wait when the browser finishes the active transition early', async () => {
    service.trackPageRendering();
    service.run(route('home'), route('history'), vi.fn());
    const rendered = transitions[0].callback() as Promise<void>;
    transitions[0].finished.resolve();
    await rendered;
    service.pageRendered('history');
    expect(scroll).not.toHaveBeenCalled();
    expect(document.documentElement.dataset['pageTransition']).toBeUndefined();
  });

  it.each(['settings', 'system'] as const)(
    'releases a pending render wait when %s disables motion',
    async (source) => {
      service.trackPageRendering();
      service.run(route('home'), route('history'), vi.fn());
      const rendered = transitions[0].callback() as Promise<void>;
      if (source === 'settings') {
        enabled.set(false);
        TestBed.tick();
      } else {
        reducedMotion = true;
        preferenceListeners.forEach((listener) => listener());
      }
      await rendered;
      expect(transitions[0].skip).toHaveBeenCalledOnce();
      expect(scroll).not.toHaveBeenCalled();
      expect(document.documentElement.dataset['pageTransition']).toBeUndefined();
    },
  );

  it('wipes a locale change without invoking page snapshots or scrolling', () => {
    let wipe!: LanguageWipe;
    vi.spyOn(LanguageWipe.prototype, 'start').mockImplementation(function (this: LanguageWipe) {
      wipe = this;
      return true;
    });
    const update = vi.fn();
    service.run(route('practice'), { language: 'fr', page: 'practice' }, update);
    expect(update).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
    wipe.cancel(true);
    expect(update).toHaveBeenCalledOnce();
    expect(scroll).not.toHaveBeenCalled();
  });

  it('allows only the latest pending locale wipe to commit', () => {
    const wipes: LanguageWipe[] = [];
    vi.spyOn(LanguageWipe.prototype, 'start').mockImplementation(function (this: LanguageWipe) {
      wipes.push(this);
      return true;
    });
    const obsolete = vi.fn(),
      latest = vi.fn();
    service.run(route('home'), { language: 'fr', page: 'home' }, obsolete);
    service.run(route('home'), { language: 'de', page: 'home' }, latest);
    wipes[0].cancel(true);
    wipes[1].cancel(true);
    expect(obsolete).not.toHaveBeenCalled();
    expect(latest).toHaveBeenCalledOnce();
  });

  it('supersedes a pending locale wipe when navigating to another page', () => {
    let wipe!: LanguageWipe;
    vi.spyOn(LanguageWipe.prototype, 'start').mockImplementation(function (this: LanguageWipe) {
      wipe = this;
      return true;
    });
    const obsolete = vi.fn(),
      page = vi.fn();
    service.run(route('home'), { language: 'fr', page: 'home' }, obsolete);
    service.run(route('home'), route('account'), page);
    wipe.cancel(true);
    void transitions[0].callback();
    expect(obsolete).not.toHaveBeenCalled();
    expect(page).toHaveBeenCalledOnce();
    expect(document.documentElement.dataset['pageTransition']).toBe('down');
  });

  it.each(['settings', 'system'] as const)(
    'commits a pending locale when %s turns motion off',
    (source) => {
      vi.spyOn(LanguageWipe.prototype, 'start').mockReturnValue(true);
      const update = vi.fn();
      service.run(route('home'), { language: 'fr', page: 'home' }, update);
      if (source === 'settings') {
        enabled.set(false);
        TestBed.tick();
      } else {
        reducedMotion = true;
        preferenceListeners.forEach((listener) => listener());
      }
      expect(update).toHaveBeenCalledOnce();
      expect(start).not.toHaveBeenCalled();
    },
  );

  it.each(['settings', 'system', 'same-locale'] as const)('skips locale wipe with %s', (source) => {
    const wipe = vi.spyOn(LanguageWipe.prototype, 'start').mockReturnValue(true);
    if (source === 'settings') enabled.set(false);
    if (source === 'system') reducedMotion = true;
    const update = vi.fn();
    service.run(
      route('home'),
      { language: source === 'same-locale' ? 'en' : 'fr', page: 'home' },
      update,
    );
    expect(wipe).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledOnce();
  });

  it.each(['opt-out', 'reduced-motion', 'unsupported', 'hidden', 'browser-gesture'] as const)(
    'immediately navigates with %s instead of requiring animation support',
    (condition) => {
      if (condition === 'opt-out') enabled.set(false);
      if (condition === 'reduced-motion') reducedMotion = true;
      if (condition === 'unsupported')
        Object.defineProperty(document, 'startViewTransition', {
          configurable: true,
          value: undefined,
        });
      if (condition === 'hidden')
        vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
      const update = vi.fn();
      service.run(route('home'), route('history'), update, condition !== 'browser-gesture');
      expect(update).toHaveBeenCalledTimes(1);
      expect(start).not.toHaveBeenCalled();
      expect(scroll).toHaveBeenCalledTimes(1);
      expect(document.documentElement.dataset['pageTransition']).toBeUndefined();
    },
  );

  it('does not let a cancelled animation clear the newer direction', async () => {
    service.run(route('home'), route('account'), vi.fn());
    const obsolete = transitions[0];
    service.run(route('account'), route('practice'), vi.fn());
    const current = transitions[1];
    expect(obsolete.skip).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset['pageTransition']).toBe('up');
    obsolete.ready.reject(new DOMException('Skipped', 'AbortError'));
    obsolete.finished.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(document.documentElement.dataset['pageTransition']).toBe('up');
    current.finished.resolve();
    await Promise.resolve();
    expect(document.documentElement.dataset['pageTransition']).toBeUndefined();
  });

  it.each(['before-callback', 'before-render'] as const)(
    'does not reset scroll when a locale change supersedes a pending page transition %s',
    (phase) => {
      const fixture = TestBed.createComponent(RenderHost);
      fixture.detectChanges();
      const obsoleteUpdate = vi.fn();
      const localeUpdate = vi.fn();
      service.run(route('home'), route('history'), obsoleteUpdate);
      const obsolete = transitions[0];
      if (phase === 'before-render') void obsolete.callback();

      service.run(route('home'), { language: 'fr', page: 'home' }, localeUpdate);
      if (phase === 'before-callback') void obsolete.callback();
      TestBed.tick();

      expect(localeUpdate).toHaveBeenCalledTimes(1);
      expect(obsoleteUpdate).toHaveBeenCalledTimes(phase === 'before-render' ? 1 : 0);
      expect(scroll).not.toHaveBeenCalled();
      expect(document.documentElement.dataset['pageTransition']).toBeUndefined();
    },
  );

  it('cleans up a failed active animation without affecting the route callback', async () => {
    const update = vi.fn();
    service.run(route('home'), route('practice'), update);
    void transitions[0].callback();
    transitions[0].ready.reject(new Error('Snapshot unavailable'));
    transitions[0].finished.reject(new Error('Snapshot unavailable'));
    await Promise.resolve();
    await Promise.resolve();
    expect(update).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset['pageTransition']).toBeUndefined();
  });

  it('finishes navigation immediately when starting the browser transition throws', () => {
    start.mockImplementation(() => {
      throw new Error('Browser snapshot failure');
    });
    const update = vi.fn();
    service.run(route('home'), route('practice'), update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(document.documentElement.dataset['pageTransition']).toBeUndefined();
  });

  it.each(['settings', 'system'] as const)(
    'cancels an active animation when %s disables motion',
    (source) => {
      const update = vi.fn();
      service.run(route('home'), route('history'), update);
      if (source === 'settings') {
        enabled.set(false);
        TestBed.tick();
      } else {
        reducedMotion = true;
        preferenceListeners.forEach((listener) => listener());
      }
      expect(transitions[0].skip).toHaveBeenCalledTimes(1);
      expect(document.documentElement.dataset['pageTransition']).toBeUndefined();
      void transitions[0].callback();
      expect(update).toHaveBeenCalledTimes(1);
    },
  );

  it('cleans up the active transition and system preference listener on destruction', () => {
    service.run(route('home'), route('history'), vi.fn());
    TestBed.resetTestingModule();
    expect(transitions[0].skip).toHaveBeenCalledTimes(1);
    expect(preferenceListeners.size).toBe(0);
    expect(document.documentElement.dataset['pageTransition']).toBeUndefined();
  });
});
