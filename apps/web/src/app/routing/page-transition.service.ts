import {
  DOCUMENT,
  DestroyRef,
  Injectable,
  Injector,
  afterNextRender,
  effect,
  inject,
} from '@angular/core';
import { AppSettingsStore } from '../state/app-settings.store';
import type { RouteTransition } from './route-transition';
import type { RoutePage, SiteRoute } from './site-routes';
import { LanguageWipe } from './language-wipe';

const PAGE_ORDER: Record<RoutePage, number> = {
  home: 0,
  practice: 1,
  test: 2,
  history: 3,
  account: 4,
  'not-found': 5,
};

@Injectable({ providedIn: 'root' })
export class PageTransitionService implements RouteTransition {
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly settings = inject(AppSettingsStore);
  private readonly reducedMotion = this.document.defaultView?.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  private active: ViewTransition | undefined;
  private languageWipe: LanguageWipe | undefined;
  private runVersion = 0;
  private trackRendering = false;
  private pendingRender: { page: RoutePage; version: number; resolve: () => void } | undefined;
  private renderedPage: RoutePage | undefined;
  private signInEntryPage: RoutePage | undefined;
  private signInEntryReady = false;
  private signInEntryTimer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    effect(() => {
      if (!this.settings.pageTransitions()) this.cancel(true);
    });
    const preferenceChanged = () => {
      if (this.reducedMotion?.matches) this.cancel(true);
    };
    this.reducedMotion?.addEventListener('change', preferenceChanged);
    inject(DestroyRef).onDestroy(() => {
      this.runVersion++;
      this.cancel();
      this.reducedMotion?.removeEventListener('change', preferenceChanged);
    });
  }

  trackPageRendering(): void {
    this.trackRendering = true;
  }

  pageRendered(page: RoutePage): void {
    this.renderedPage = page;
    if (this.signInEntryReady && this.signInEntryPage === page) this.startSignInEntry();
    const pending = this.pendingRender;
    if (!pending || pending.page !== page || pending.version !== this.runVersion) return;
    this.pendingRender = undefined;
    this.resetScroll();
    // Focus and other render effects must settle before the browser captures the destination.
    setTimeout(pending.resolve);
  }

  stageSignInEntry(page: RoutePage): void {
    if (!this.canAnimate()) return;
    this.signInEntryPage = page;
    this.signInEntryReady = false;
    this.document.documentElement.dataset['signInPending'] = '';
  }

  cancelSignInEntry(): void {
    this.signInEntryPage = undefined;
    this.signInEntryReady = false;
    if (this.signInEntryTimer !== undefined) clearTimeout(this.signInEntryTimer);
    this.signInEntryTimer = undefined;
    delete this.document.documentElement.dataset['signInTransition'];
    delete this.document.documentElement.dataset['signInPending'];
  }

  enterAfterSignIn(page: RoutePage): void {
    if (!this.canAnimate()) {
      this.cancelSignInEntry();
      return;
    }
    this.signInEntryPage = page;
    this.signInEntryReady = true;
    if (this.renderedPage === page) {
      afterNextRender({ read: () => this.startSignInEntry() }, { injector: this.injector });
    }
  }

  private startSignInEntry(): void {
    if (!this.signInEntryPage || !this.signInEntryReady) return;
    if (!this.canAnimate()) {
      this.cancelSignInEntry();
      return;
    }
    this.signInEntryPage = undefined;
    this.signInEntryReady = false;
    this.resetScroll();
    delete this.document.documentElement.dataset['signInPending'];
    this.document.documentElement.dataset['signInTransition'] = 'up';
    if (this.signInEntryTimer !== undefined) clearTimeout(this.signInEntryTimer);
    this.signInEntryTimer = setTimeout(() => {
      delete this.document.documentElement.dataset['signInTransition'];
      this.signInEntryTimer = undefined;
    }, 550);
  }

  private canAnimate(): boolean {
    return (
      this.settings.pageTransitions() &&
      !this.reducedMotion?.matches &&
      this.document.visibilityState !== 'hidden'
    );
  }

  run(from: SiteRoute, to: SiteRoute, update: () => void, animate = true): void {
    const version = ++this.runVersion;
    this.cancel();
    const changesPage = from.page !== to.page;
    const canAnimate = animate && this.canAnimate();
    if (!changesPage && from.language !== to.language && canAnimate) {
      const wipe = new LanguageWipe(
        this.document,
        () => {
          if (version === this.runVersion) update();
        },
        (read) => afterNextRender({ read }, { injector: this.injector }),
        () => {
          if (this.languageWipe === wipe) this.languageWipe = undefined;
        },
      );
      this.languageWipe = wipe;
      if (wipe.start()) return;
      this.languageWipe = undefined;
    }
    if (!canAnimate || !changesPage || typeof this.document.startViewTransition !== 'function') {
      update();
      if (changesPage) this.resetScroll();
      return;
    }

    this.document.documentElement.dataset['pageTransition'] =
      PAGE_ORDER[to.page] > PAGE_ORDER[from.page] ? 'down' : 'up';
    try {
      const transition = this.document.startViewTransition(() => {
        if (version !== this.runVersion) return;
        // The new snapshot must include the mounted destination and its settled navigation.
        return new Promise<void>((resolve) => {
          if (this.trackRendering) {
            this.pendingRender = { page: to.page, version, resolve };
            update();
            return;
          }
          update();
          afterNextRender(
            {
              read: () => {
                if (version === this.runVersion) this.resetScroll();
                setTimeout(resolve);
              },
            },
            { injector: this.injector },
          );
        });
      });
      this.active = transition;
      // Skipping a transition rejects ready, but still commits the navigation.
      void transition.ready.catch(() => {});
      void transition.finished.then(
        () => this.finish(transition),
        () => this.finish(transition),
      );
    } catch {
      // Unsupported snapshot conditions must never prevent navigation.
      delete this.document.documentElement.dataset['pageTransition'];
      update();
      this.resetScroll();
    }
  }

  private resetScroll(): void {
    this.document.defaultView?.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }

  private cancel(commitLocale = false): void {
    this.cancelSignInEntry();
    const pending = this.pendingRender;
    this.pendingRender = undefined;
    pending?.resolve();
    this.languageWipe?.cancel(commitLocale);
    this.languageWipe = undefined;
    this.active?.skipTransition();
    this.active = undefined;
    delete this.document.documentElement.dataset['pageTransition'];
  }

  private finish(transition: ViewTransition): void {
    if (this.active !== transition) return;
    const pending = this.pendingRender;
    if (pending?.version === this.runVersion) {
      this.pendingRender = undefined;
      pending.resolve();
    }
    this.active = undefined;
    delete this.document.documentElement.dataset['pageTransition'];
  }
}
