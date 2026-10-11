import {
  afterNextRender,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import type { HistoryAttempt, SavedAttempt } from '@typica/contracts';
import type { WordOptions } from '@typica/typing-core';
import { AppSettingsStore } from '../../state/app-settings.store';
import { AppNavigation, type AppSection } from '../../shared/app-navigation/app-navigation';
import { SettingsPanel } from '../typing/settings-panel/settings-panel';
import { isLanguage } from '../../i18n/languages';
import { Select, type SelectOption } from '../../shared/select/select';
import { speedInUnit } from '../typing/domain/typing-metrics';
import { HistoryService } from './history.service';
import { HistoryAttemptRow } from './history-attempt-row';
import { HistoryResultDialog } from './history-result-dialog';
import { groupHistoryByDay } from './history-groups';

@Component({
  selector: 'app-history-page',
  imports: [
    TranslatePipe,
    AppNavigation,
    SettingsPanel,
    Select,
    HistoryAttemptRow,
    HistoryResultDialog,
  ],
  templateUrl: './history-page.html',
  styleUrl: './history-page.scss',
})
export class HistoryPage implements OnInit {
  readonly close = output<void>();
  readonly timedRequested = output<void>();
  readonly timedRepeatRequested = output<WordOptions>();
  readonly repeat = output<SavedAttempt>();
  protected readonly history = inject(HistoryService);
  protected readonly settings = inject(AppSettingsStore);
  private readonly translate = inject(TranslateService);
  private readonly heading = viewChild.required<ElementRef<HTMLHeadingElement>>('heading');
  private readonly details = viewChild.required(HistoryResultDialog);
  private readonly preferences = viewChild.required(SettingsPanel);
  protected readonly navigationLanguage = computed(() => {
    const language = this.language();
    return isLanguage(language) ? language : this.settings.textLanguage();
  });
  protected readonly availableLanguages = computed(() =>
    this.history
      .languages()
      .map(({ code }) => code)
      .filter(isLanguage),
  );
  protected readonly language = signal('');
  private readonly currentDate = signal(new Date());
  protected readonly groups = computed(() =>
    groupHistoryByDay(this.history.items(), this.settings.language(), this.currentDate()),
  );
  protected readonly retrying = signal(false);
  protected readonly actionFailed = signal(false);
  protected readonly pageCount = computed(() =>
    Math.max(1, Math.ceil(this.history.total() / this.history.pageSize)),
  );
  protected readonly languageOptions = computed<readonly SelectOption[]>(() => {
    this.settings.language();
    return [
      { value: '', label: this.translate.instant('history.allLanguages') },
      ...this.history.languages().map((language) => ({
        value: language.code,
        label: language.nativeName,
        lang: language.code,
      })),
    ];
  });
  private readonly dateFormatter = computed(
    () =>
      new Intl.DateTimeFormat(this.settings.language(), {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
  );
  private readonly percentageFormatter = computed(
    () =>
      new Intl.NumberFormat(this.settings.language(), {
        style: 'percent',
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }),
  );

  constructor() {
    afterNextRender(() => this.heading().nativeElement.focus({ preventScroll: true }));
    const clock = setInterval(() => this.currentDate.set(new Date()), 60_000);
    inject(DestroyRef).onDestroy(() => clearInterval(clock));
  }

  ngOnInit(): void {
    void this.loadPage(1);
  }

  protected navigate(section: AppSection): void {
    if (section === 'practice') this.close.emit();
    if (section === 'timed') this.timedRequested.emit();
  }

  protected openSettings(): void {
    this.preferences().open();
  }

  protected async loadPage(page: number): Promise<void> {
    this.actionFailed.set(false);
    try {
      await this.history.load(page, this.language());
    } catch {
      this.actionFailed.set(true);
    }
  }

  protected changeLanguage(language: string): void {
    this.language.set(language);
    void this.loadPage(1);
  }

  protected async retry(): Promise<void> {
    if (this.retrying()) return;
    this.retrying.set(true);
    this.actionFailed.set(false);
    try {
      await this.history.retry();
    } catch {
      this.actionFailed.set(true);
    } finally {
      this.retrying.set(false);
    }
  }

  protected openAttempt(attempt: HistoryAttempt): void {
    this.details().open(attempt);
  }

  protected date(value: string): string {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? '—' : this.dateFormatter().format(date);
  }

  protected languageName(code: string): string {
    return this.history.languages().find((language) => language.code === code)?.nativeName ?? code;
  }

  protected speed(attempt: HistoryAttempt): number {
    return Math.round(
      speedInUnit(
        attempt.kind === 'timed' ? attempt.metrics.charactersPerMinute : attempt.cpm,
        this.settings.speedUnit(),
      ),
    );
  }

  protected errorPercentage(attempt: HistoryAttempt): string {
    return this.percentageFormatter().format(
      attempt.kind === 'timed' ? 1 - attempt.metrics.accuracy / 100 : attempt.errorRatio,
    );
  }
}
