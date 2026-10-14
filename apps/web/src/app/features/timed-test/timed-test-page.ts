import {
  afterNextRender,
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  OnInit,
  output,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AppSettingsStore } from '../../state/app-settings.store';
import { Language } from '../../i18n/languages';
import { AppNavigation, type AppSection } from '../../shared/app-navigation/app-navigation';
import { AnimatedTime } from '../../shared/animated-time/animated-time';
import { Tooltip } from '../../shared/tooltip/tooltip';
import { RestartMotion } from '../../shared/restart-motion/restart-motion';
import { SettingsPanel } from '../typing/settings-panel/settings-panel';
import { speedInUnit } from '../typing/domain/typing-metrics';
import { TimedTestStore } from './timed-test.store';
import { TimedTypingText } from './timed-typing-text/timed-typing-text';
import { ProgressBar } from '../../shared/progress-bar/progress-bar';
import { TimedResultsContent } from './timed-results-content/timed-results-content';
import type { WordOptions } from '@typica/typing-core';
import { TextLanguageSelect } from '../../shared/text-language-select/text-language-select';
import { CaretToggle } from '../../shared/caret-toggle/caret-toggle';

@Component({
  selector: 'app-timed-test-page',
  imports: [
    TranslatePipe,
    AppNavigation,
    AnimatedTime,
    Tooltip,
    RestartMotion,
    SettingsPanel,
    TimedTypingText,
    ProgressBar,
    TimedResultsContent,
    CaretToggle,
    TextLanguageSelect,
  ],
  providers: [TimedTestStore],
  templateUrl: './timed-test-page.html',
  styleUrls: ['../typing/typing-page.scss', './timed-test-page.scss'],
})
export class TimedTestPage implements OnInit {
  readonly initialOptions = input<WordOptions>();
  readonly practiceRequested = output<void>();
  readonly historyRequested = output<void>();
  protected readonly trainer = inject(TimedTestStore);
  protected readonly settings = inject(AppSettingsStore);
  private readonly injector = inject(Injector);
  protected readonly time = computed(
    () => `00:${String(this.trainer.remainingSeconds()).padStart(2, '0')}`,
  );
  protected readonly speed = computed(() =>
    Math.round(speedInUnit(this.trainer.metrics().charactersPerMinute, this.settings.speedUnit())),
  );
  private readonly typingText = viewChild(TimedTypingText);
  private readonly preferences = viewChild.required(SettingsPanel);
  private readonly resultHeading = viewChild<ElementRef<HTMLElement>>('resultHeading');

  constructor() {
    afterRenderEffect(() => {
      if (this.trainer.status() === 'ready') this.typingText()?.focus();
      if (this.trainer.status() === 'finished')
        this.resultHeading()?.nativeElement.focus({ preventScroll: true });
    });
  }

  ngOnInit(): void {
    this.trainer.initialize(this.initialOptions());
  }

  protected navigate(section: AppSection): void {
    if (section === 'practice') this.practiceRequested.emit();
    if (section === 'history') this.historyRequested.emit();
  }

  protected restart(): void {
    this.trainer.restart();
    this.focusAfterRender();
  }

  protected toggleNumbers(): void {
    this.trainer.configure({ numbers: !this.trainer.numbers() });
    this.focusAfterRender();
  }

  protected togglePunctuation(): void {
    this.trainer.configure({ punctuation: !this.trainer.punctuation() });
    this.focusAfterRender();
  }

  protected changeLanguage(language: Language): void {
    this.trainer.configure({ language });
    this.focusAfterRender();
  }

  protected openSettings(): void {
    if (!this.trainer.settingsLocked()) this.preferences().open();
  }

  protected focusTyping(): void {
    this.typingText()?.focus();
  }
  protected caretChanged(event: MouseEvent): void {
    if (event.detail > 0) this.focusTyping();
  }

  private focusAfterRender(): void {
    // The field is recreated when an option change or restart leaves the result screen.
    afterNextRender(() => this.typingText()?.focus(), { injector: this.injector });
  }
}
