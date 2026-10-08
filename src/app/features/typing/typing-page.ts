import { afterRenderEffect, Component, computed, DOCUMENT, inject, viewChild } from '@angular/core';
import { TypingSessionStore } from './typing-session.store';
import { TypingText } from './typing-text/typing-text';
import { TranslatePipe } from '@ngx-translate/core';
import { AppSettingsStore } from '../../state/app-settings.store';
import { speedInUnit } from './domain/typing-metrics';
import { ResultsDialog } from './results-dialog/results-dialog';
import { SettingsPanel } from './settings-panel/settings-panel';
import { CustomTextDialog } from './custom-text-dialog/custom-text-dialog';
import { Brand } from '../../shared/brand/brand';
import { AnimatedTime } from '../../shared/animated-time/animated-time';
import { Tooltip } from '../../shared/tooltip/tooltip';
import { RestartMotion } from '../../shared/restart-motion/restart-motion';

@Component({
  selector: 'app-typing-page',
  imports: [
    TypingText,
    TranslatePipe,
    ResultsDialog,
    SettingsPanel,
    CustomTextDialog,
    Brand,
    AnimatedTime,
    Tooltip,
    RestartMotion,
  ],
  providers: [TypingSessionStore],
  templateUrl: './typing-page.html',
  styleUrl: './typing-page.scss',
  host: { '(document:keydown)': 'handleShortcut($event)' },
})
export class TypingPage {
  protected readonly trainer = inject(TypingSessionStore);
  protected readonly locale = inject(AppSettingsStore);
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
  private readonly results = viewChild.required(ResultsDialog);
  private readonly settings = viewChild.required(SettingsPanel);
  private readonly editor = viewChild.required(CustomTextDialog);

  constructor() {
    afterRenderEffect(() => {
      if (this.trainer.session().status === 'finished') this.results().open();
    });
  }

  protected openSettings(): void {
    this.trainer.pause();
    this.settings().open();
  }
  protected showResults(): void {
    this.results().open();
  }
  protected focusTyping(): void {
    this.typingText().focus();
  }

  protected nextText(): void {
    this.trainer.nextText();
    this.typingText().focus();
  }

  protected changeLanguage(): void {
    this.trainer.changeLanguage(this.locale.language() === 'ru' ? 'en' : 'ru');
  }

  protected openEditor(): void {
    this.trainer.pause();
    this.editor().open();
  }

  protected restart(): void {
    this.trainer.restart();
    this.typingText().focus();
  }

  protected togglePause(): void {
    this.trainer.togglePause();
    this.typingText().focus();
  }

  protected handleShortcut(event: KeyboardEvent): void {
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
