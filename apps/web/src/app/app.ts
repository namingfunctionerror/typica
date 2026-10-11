import {
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  computed,
  effect,
  inject,
  isDevMode,
  signal,
  untracked,
  viewChild,
  type Type,
} from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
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
import { localeFor, SITE_LOCALES, type SitePage } from './routing/site-routes';
import { AppNavigation } from './shared/app-navigation/app-navigation';
import { SettingsPanel } from './features/typing/settings-panel/settings-panel';
import { AccountPage } from './features/auth/account-page';
import { AuthService } from './features/auth/auth.service';
import { loadResultsPreview } from './routing/preview-loader';

@Component({
  imports: [
    TypingPage,
    TimedTestPage,
    HistoryPage,
    TranslatePipe,
    NgComponentOutlet,
    AppNavigation,
    SettingsPanel,
    AccountPage,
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
  protected readonly routes = inject(RouteService);
  private readonly metadata = inject(PageMetadataService);
  protected readonly settings = inject(AppSettingsStore);
  protected readonly version = APP_VERSION;
  protected readonly internalPreview =
    isDevMode() && this.document.location?.pathname.replace(/\/$/, '') === '/__dev/results';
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
  private readonly trainer = viewChild(TypingPage);
  private readonly interfaceLanguages =
    viewChild<ElementRef<HTMLDetailsElement>>('interfaceLanguages');
  private catalogLoading = false;

  constructor() {
    if (this.internalPreview) {
      void loadResultsPreview().then((component) => this.previewComponent.set(component));
      return;
    } else {
      // The build-time public shell is generated without bootstrapping this browser application.
      this.history.initialize();
      void this.auth.initialize();
    }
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
      this.closeHistory();
      // The trainer may mount for the first time when repeating directly from history.
      setTimeout(() => this.trainer()?.repeatPassage(text as PracticeText));
    } catch {
      this.repeatError.set(true);
    }
  }
}
