import {
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  afterRenderEffect,
  computed,
  effect,
  inject,
  isDevMode,
  signal,
  untracked,
  viewChild,
  viewChildren,
  type Type,
} from '@angular/core';
import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
import type { SavedAttempt } from '@typica/contracts';
import { TypingPage } from './features/typing/typing-page';
import { HistoryPage } from './features/history/history-page';
import { CatalogService } from './features/history/catalog.service';
import { HistoryService } from './features/history/history.service';
import { TextSourceService } from './features/typing/data/text-source.service';
import type { PracticeText } from './features/typing/data/practice-text.model';
import { isLanguage, languageMetadata, type Language } from './i18n/languages';
import { TimedTestPage } from './features/timed-test/timed-test-page';
import { APP_VERSION } from './version';
import type { WordOptions } from '@typica/typing-core';
import { AppSettingsStore } from './state/app-settings.store';
import { RouteService } from './routing/route.service';
import { PageMetadataService } from './routing/page-metadata.service';
import { PageTransitionService } from './routing/page-transition.service';
import { localeFor, SITE_LOCALES, type SitePage } from './routing/site-routes';
import { AppNavigation } from './shared/app-navigation/app-navigation';
import { SettingsPanel } from './features/typing/settings-panel/settings-panel';
import { AccountPage } from './features/auth/account-page';
import { AuthService } from './features/auth/auth.service';
import { loadDesignPreview, loadResultsPreview } from './routing/preview-loader';
import { CookieNotice } from './shared/cookie-notice/cookie-notice';
import { ToastHost } from './shared/toast/toast-host';
import { HomeHeading } from './features/home/home-heading/home-heading';

@Component({
  imports: [
    TypingPage,
    TimedTestPage,
    HistoryPage,
    TranslatePipe,
    NgComponentOutlet,
    NgTemplateOutlet,
    AppNavigation,
    SettingsPanel,
    AccountPage,
    CookieNotice,
    ToastHost,
    HomeHeading,
  ],
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  private readonly document = inject(DOCUMENT);
  protected readonly catalog = inject(CatalogService);
  private readonly source = inject(TextSourceService);
  private readonly history = inject(HistoryService);
  private readonly auth = inject(AuthService);
  protected readonly homeUser = this.auth.user.asReadonly();
  protected readonly routes = inject(RouteService);
  private readonly metadata = inject(PageMetadataService);
  private readonly transitions = inject(PageTransitionService);
  protected readonly settings = inject(AppSettingsStore);
  protected readonly version = APP_VERSION;
  protected readonly internalPreview =
    isDevMode() && this.document.location?.pathname.replace(/\/$/, '') === '/__dev/results';
  protected readonly internalDesignPreview =
    isDevMode() && /^\/__dev\/designs(?:\/|$)/.test(this.document.location?.pathname ?? '');
  protected readonly previewComponent = signal<Type<unknown> | null>(null);
  protected readonly timedOptions = signal<WordOptions | undefined>(undefined);
  protected readonly screen = computed(() => this.routes.current().page);
  protected readonly locale = computed(() => localeFor(this.routes.current().language));
  protected readonly copy = computed(() => this.locale().pages[this.screen()]);
  protected readonly locales = SITE_LOCALES.map((locale) => ({
    ...locale,
    flag: languageMetadata(locale.code as Language).flag,
  }));
  protected readonly localeFlag = computed(
    () => languageMetadata(this.routes.current().language).flag,
  );
  protected readonly ready = signal(false);
  protected readonly repeatError = signal(false);
  protected readonly practiceVisited = signal(this.screen() === 'practice');
  protected readonly settingsRequested = signal(false);
  // A class-based query would keep the deferred practice page in the initial bundle.
  private readonly trainer = viewChild<TypingPage>('trainer');
  private readonly timedPage = viewChild('timedPage');
  private readonly historyPage = viewChild('historyPage');
  private readonly accountPage = viewChild('accountPage');
  private readonly shellNav = viewChild('shellNav');
  private readonly pageFailures = viewChildren<ElementRef<HTMLElement>>('pageFailure');
  private readonly homeSettings = viewChild<SettingsPanel>('homeSettings');
  private readonly pendingPassage = signal<PracticeText | null>(null);
  // Keep navigation available while the destination's JavaScript is being fetched.
  protected readonly shellNavigation = computed(() => {
    switch (this.screen()) {
      case 'practice':
        return !this.trainer();
      case 'test':
        return !this.timedPage();
      case 'history':
        return !this.historyPage();
      default:
        return true;
    }
  });
  protected readonly navigationSection = computed(() => {
    const screen = this.screen();
    return screen === 'test' ? 'timed' : screen === 'not-found' ? 'home' : screen;
  });
  private readonly interfaceLanguages =
    viewChild<ElementRef<HTMLDetailsElement>>('interfaceLanguages');
  private catalogLoading = false;

  constructor() {
    if (this.internalPreview || this.internalDesignPreview) {
      const load = this.internalDesignPreview ? loadDesignPreview : loadResultsPreview;
      void load().then((component) => this.previewComponent.set(component));
      return;
    } else {
      // The build-time public shell is generated without bootstrapping this browser application.
      this.history.initialize();
      void this.auth.initialize();
    }
    this.transitions.trackPageRendering();
    const dismissOutside = (event: MouseEvent) => {
      const menu = this.interfaceLanguages()?.nativeElement;
      if (menu?.open && !event.composedPath().includes(menu)) this.closeLocales();
    };
    const dismissEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !this.interfaceLanguages()?.nativeElement.open) return;
      event.preventDefault();
      event.stopPropagation();
      this.closeLocales(true);
    };
    this.document.addEventListener('click', dismissOutside);
    this.document.addEventListener('keydown', dismissEscape, true);
    inject(DestroyRef).onDestroy(() => {
      this.document.removeEventListener('click', dismissOutside);
      this.document.removeEventListener('keydown', dismissEscape, true);
    });
    effect(() => {
      const route = this.routes.current();
      untracked(() => {
        if (this.settings.language() !== route.language) this.settings.setLanguage(route.language);
        this.metadata.update(route);
        // Saved replay options belong to that one visit to the timed screen.
        if (route.page !== 'test') this.timedOptions.set(undefined);
        if (route.page === 'practice') {
          this.practiceVisited.set(true);
          if (!this.ready() && !this.catalogLoading) void this.loadCatalog();
        } else {
          if (route.page === 'history' && !this.ready() && !this.catalogLoading)
            void this.loadCatalog();
          this.trainer()?.pauseForHistory();
        }
      });
    });
    effect(() => {
      const language = this.settings.language();
      untracked(() => {
        const route = this.routes.current();
        if (route.page !== 'not-found' && route.language !== language)
          this.routes.navigate(route.page, language);
      });
    });
    afterRenderEffect(() => {
      const passage = this.pendingPassage();
      const trainer = this.trainer();
      if (!passage || !trainer || this.screen() !== 'practice') return;
      untracked(() => {
        this.pendingPassage.set(null);
        trainer.repeatPassage(passage);
      });
    });
    afterRenderEffect(() => {
      if (!this.shellNavigation()) {
        this.settingsRequested.set(false);
        return;
      }
      const panel = this.homeSettings();
      if (this.settingsRequested() && panel) {
        this.settingsRequested.set(false);
        untracked(() => panel.open());
      }
    });
    afterRenderEffect(() => {
      const page = this.screen();
      const failed = this.pageFailures().length > 0;
      const shell = this.shellNav();
      let rendered: boolean;
      switch (page) {
        case 'practice':
          rendered =
            (!!this.trainer() && !shell) || (!this.ready() && this.catalog.error()) || failed;
          break;
        case 'test':
          rendered = (!!this.timedPage() && !shell) || failed;
          break;
        case 'history':
          rendered = (!!this.historyPage() && !shell) || failed;
          break;
        case 'account':
          rendered = !!this.accountPage() || failed;
          break;
        default:
          rendered = true;
      }
      // Native snapshots must wait for both the page and its final navigation to render.
      if (rendered) untracked(() => this.transitions.pageRendered(page));
    });
  }

  protected async loadCatalog(): Promise<void> {
    this.catalogLoading = true;
    try {
      await this.catalog.load();
      if (!this.catalog.error()) {
        const data = this.catalog.data();
        this.source.setTexts(
          data.texts.filter((text) => isLanguage(text.language)) as PracticeText[],
        );
        this.history.languages.set(data.languages);
        this.ready.set(true);
      }
    } finally {
      this.catalogLoading = false;
    }
  }
  protected showHistory(): void {
    this.routes.navigate('history');
  }
  protected reloadPage(): void {
    this.document.location.reload();
  }
  protected closeHistory(): void {
    this.repeatError.set(false);
    this.routes.navigate('practice');
  }
  protected showTimedTest(options?: WordOptions): void {
    this.timedOptions.set(options);
    this.routes.navigate('test');
  }
  protected repeatTimedTest(options: WordOptions): void {
    this.settings.setTextLanguage(options.language);
    this.showTimedTest(options);
  }
  protected localePath(language: string): string {
    return this.routes.path(
      this.screen() === 'not-found' ? 'home' : (this.screen() as SitePage),
      language as Language,
    );
  }
  protected switchLocale(event: MouseEvent, language: string): void {
    this.routes.follow(
      event,
      this.screen() === 'not-found' ? 'home' : (this.screen() as SitePage),
      language as Language,
    );
    if (event.defaultPrevented) this.closeLocales();
  }
  private closeLocales(returnFocus = false): void {
    const menu = this.interfaceLanguages()?.nativeElement;
    if (!menu) return;
    menu.open = false;
    if (returnFocus) menu.querySelector('summary')?.focus({ preventScroll: true });
  }
  protected async repeatAttempt(attempt: SavedAttempt): Promise<void> {
    if (!attempt.textVersionId) return;
    this.repeatError.set(false);
    try {
      if (!this.ready()) await this.loadCatalog();
      if (!this.ready()) throw new Error('Catalog is not ready');
      const text = await this.catalog.version(attempt.textVersionId);
      if (!isLanguage(text.language)) throw new Error('Unsupported language');
      this.practiceVisited.set(true);
      this.pendingPassage.set(text as PracticeText);
      this.closeHistory();
    } catch {
      this.repeatError.set(true);
    }
  }
}
