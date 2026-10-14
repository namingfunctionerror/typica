import {
  afterRenderEffect,
  Component,
  computed,
  DOCUMENT,
  inject,
  viewChild,
  effect,
  untracked,
  input,
  output,
} from '@angular/core';
import { TypingSessionStore } from './typing-session.store';
import { TypingText } from './typing-text/typing-text';
import { TranslatePipe } from '@ngx-translate/core';
import { AppSettingsStore, Language } from '../../state/app-settings.store';
import { speedInUnit } from './domain/typing-metrics';
import { ResultsDialog } from './results-dialog/results-dialog';
import { SettingsPanel } from './settings-panel/settings-panel';
import { CustomTextDialog } from './custom-text-dialog/custom-text-dialog';
import { ResetConfirmDialog } from './reset-confirm-dialog/reset-confirm-dialog';
import { AppNavigation, type AppSection } from '../../shared/app-navigation/app-navigation';
import { ProgressBar } from '../../shared/progress-bar/progress-bar';
import { AnimatedTime } from '../../shared/animated-time/animated-time';
import { Tooltip } from '../../shared/tooltip/tooltip';
import { RestartMotion } from '../../shared/restart-motion/restart-motion';
import { KeyboardDrawer } from './keyboard-drawer/keyboard-drawer';
import { AttemptRecorder } from '../history/attempt-recorder.service';
import { TextAssessmentService } from './data/text-assessment.service';
import { detectKeyboardPlatform } from '../../state/keyboard-platform';
import type { PracticeText } from './data/practice-text.model';
import { TextSourceService } from './data/text-source.service';
import { MetricToggle } from '../../shared/metric-toggle/metric-toggle';
import { TextLanguageSelect } from '../../shared/text-language-select/text-language-select';
import { CaretToggle } from '../../shared/caret-toggle/caret-toggle';
import { DiceRoll } from '../../shared/dice-roll/dice-roll';

@Component({
  selector: 'app-typing-page',
  imports: [
    TypingText,
    TranslatePipe,
    ResultsDialog,
    SettingsPanel,
    CustomTextDialog,
    ResetConfirmDialog,
    AppNavigation,
    ProgressBar,
    AnimatedTime,
    Tooltip,
    RestartMotion,
    KeyboardDrawer,
    MetricToggle,
    CaretToggle,
    TextLanguageSelect,
    DiceRoll,
  ],
  providers: [TypingSessionStore, AttemptRecorder],
  templateUrl: './typing-page.html',
  styleUrl: './typing-page.scss',
  host: {
    '(document:keydown)': 'handleShortcut($event)',
  },
})
export class TypingPage {
  readonly active = input(true);
  readonly historyRequested = output<void>();
  readonly timedRequested = output<void>();
  private readonly recorder = inject(AttemptRecorder);
  private readonly assessments = inject(TextAssessmentService);
  protected readonly trainer = inject(TypingSessionStore);
  protected readonly locale = inject(AppSettingsStore);
  protected readonly availableTextLanguages = inject(TextSourceService).languages;
  private readonly document = inject(DOCUMENT);
  protected readonly passageSource = computed(() => {
    const source = this.trainer.passage()?.source;
    return source?.kind === 'literature' ? source : null;
  });
  protected readonly time = computed(() => {
    const seconds = Math.floor(this.trainer.metrics().elapsedMs / 1000);
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  });
  protected readonly speed = computed(() =>
    Math.round(speedInUnit(this.trainer.displayedSpeed(), this.locale.speedUnit())),
  );
  protected readonly errorValue = computed(() =>
    this.locale.errorDisplay() === 'percentage'
      ? `${this.trainer.metrics().errorPercentage.toFixed(1)}%`
      : String(this.trainer.metrics().errors),
  );
  protected readonly progress = computed(() => {
    const metrics = this.trainer.metrics();
    return this.locale.progressUnit() === 'words'
      ? { typed: metrics.typedWords, total: metrics.totalWords }
      : { typed: metrics.typedCharacters, total: metrics.totalCharacters };
  });
  private readonly typingText = viewChild.required(TypingText);
  protected readonly keyboardDrawer = viewChild(KeyboardDrawer);
  private readonly results = viewChild.required(ResultsDialog);
  private readonly settings = viewChild.required(SettingsPanel);
  private readonly editor = viewChild.required(CustomTextDialog);
  private readonly resetConfirmation = viewChild.required(ResetConfirmDialog);
  private readonly navigation = viewChild.required(AppNavigation);
  private readonly dice = viewChild.required(DiceRoll);
  private pendingReset: (() => void) | null = null;

  constructor() {
    effect(() => {
      const session = this.trainer.session();
      const passage = this.trainer.passage();
      const metrics = this.trainer.metrics();
      const rules = {
        stopOnError: this.locale.stopOnError(),
        mergeErrors: this.locale.mergeErrors(),
        recoverPauseTime: this.locale.recoverPauseTime(),
      };
      const language = passage?.language ?? this.locale.textLanguage();
      const platform = this.locale.keyboardPlatform();
      const assessment =
        passage?.assessment ??
        (passage
          ? this.assessments.assessCatalog(this.trainer.originalText(), language)
          : this.assessments.assess(this.trainer.originalText(), language));
      untracked(() =>
        this.recorder.observe({
          session,
          metrics,
          rules,
          language,
          assessment,
          origin: passage ? 'catalog' : 'custom',
          textVersionId: passage?.versionId ?? null,
          keyboardPlatform:
            platform === 'auto'
              ? detectKeyboardPlatform(this.document.defaultView?.navigator)
              : platform,
        }),
      );
    });
    afterRenderEffect(() => {
      if (this.active() && this.trainer.session().status === 'finished') this.results().open();
    });
  }

  pauseForHistory(): void {
    this.trainer.pause();
    this.navigation().closeOverlays();
    this.document
      .querySelectorAll<HTMLElement>('app-typing-page [popover]:popover-open')
      .forEach((popover) => popover.hidePopover());
    this.document
      .querySelectorAll<HTMLDialogElement>('app-typing-page dialog[open]')
      .forEach((dialog) => dialog.close());
  }
  repeatPassage(passage: PracticeText): void {
    this.requestReset(() => this.trainer.selectPassage(passage));
  }
  protected navigate(section: AppSection): void {
    this.pauseForHistory();
    if (section === 'timed') this.timedRequested.emit();
    if (section === 'history') this.historyRequested.emit();
  }

  protected openSettings(): void {
    this.trainer.pause();
    this.settings().open();
  }
  protected cycleMetric(metric: 'speed' | 'errors' | 'progress', event: MouseEvent): void {
    if (metric === 'speed')
      this.locale.setSpeedUnit(this.locale.speedUnit() === 'cpm' ? 'wpm' : 'cpm');
    if (metric === 'errors')
      this.locale.setErrorDisplay(this.locale.errorDisplay() === 'count' ? 'percentage' : 'count');
    if (metric === 'progress')
      this.locale.setProgressUnit(
        this.locale.progressUnit() === 'characters' ? 'words' : 'characters',
      );
    // Pointer users continue typing immediately; keyboard activation retains button focus.
    if (event.detail > 0) this.focusTyping();
  }
  protected showResults(): void {
    this.results().open();
  }
  protected caretChanged(event: MouseEvent): void {
    if (event.detail > 0) this.focusTyping();
  }
  protected focusTyping(): void {
    if (this.document.querySelector('dialog[open]')) return;
    this.typingText().focus();
  }

  protected nextText(): void {
    this.requestReset(() => {
      this.trainer.nextText();
      this.dice().roll();
    });
  }

  protected changeLanguage(language: Language): void {
    if (language === this.locale.textLanguage()) return;
    this.requestReset(() => this.trainer.changeLanguage(language));
  }

  protected openEditor(): void {
    this.trainer.pause();
    this.editor().open();
  }

  protected restart(): void {
    this.requestReset(() => this.trainer.restart());
  }

  private requestReset(action: () => void): void {
    if (this.pendingReset) return;
    const session = this.trainer.session();
    if (session.status === 'finished' || session.input.length === 0) {
      action();
      this.focusTyping();
      return;
    }
    this.pendingReset = action;
    this.trainer.pause();
    this.resetConfirmation().open();
  }

  protected resolveReset(confirmed: boolean): void {
    const action = this.pendingReset;
    this.pendingReset = null;
    if (!action) return;
    if (confirmed) action();
    this.focusTyping();
  }

  protected togglePause(): void {
    this.trainer.togglePause();
    this.typingText().focus();
  }

  protected handleShortcut(event: KeyboardEvent): void {
    if (!this.active()) return;
    if (
      event.defaultPrevented ||
      event.key !== 'Escape' ||
      event.isComposing ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    if (this.document.querySelector('dialog[open], [popover]:popover-open')) return;
    if (!this.trainer.canTogglePause()) return;
    event.preventDefault();
    if (!event.repeat) this.togglePause();
  }
}
