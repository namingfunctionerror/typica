import {
  afterRenderEffect,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { TypingSessionStore } from './typing-session.store';
import { TypingText } from './typing-text/typing-text';
import { TranslatePipe } from '@ngx-translate/core';
import { AppSettingsStore } from '../../state/app-settings.store';
import { TextSourceService } from './data/text-source.service';
import { speedInUnit } from './domain/typing-metrics';
import { ResultsDialog } from './results-dialog/results-dialog';
import { SettingsPanel } from './settings-panel/settings-panel';
import { CustomTextDialog } from './custom-text-dialog/custom-text-dialog';
import { Select, type SelectOption } from '../../shared/select/select';
import { Brand } from '../../shared/brand/brand';
import { AnimatedTime } from '../../shared/animated-time/animated-time';

@Component({
  selector: 'app-typing-page',
  imports: [
    TypingText,
    TranslatePipe,
    ResultsDialog,
    SettingsPanel,
    CustomTextDialog,
    Select,
    Brand,
    AnimatedTime,
  ],
  providers: [TypingSessionStore],
  templateUrl: './typing-page.html',
  styleUrl: './typing-page.scss',
  host: { '(document:keydown)': 'handleShortcut($event)' },
})
export class TypingPage {
  protected readonly trainer = inject(TypingSessionStore);
  protected readonly locale = inject(AppSettingsStore);
  private readonly source = inject(TextSourceService);
  private readonly document = inject(DOCUMENT);
  protected readonly languages: SelectOption[] = [
    { value: 'ru', label: 'Русский', lang: 'ru' },
    { value: 'en', label: 'English', lang: 'en' },
  ];
  protected readonly pauseShortcut = /Mac|iPhone|iPad/.test(
    this.document.defaultView?.navigator.platform ?? '',
  )
    ? '⌘ Space'
    : 'Ctrl + Space';
  protected readonly texts = computed(() => this.source.getTexts(this.locale.textLanguage()));
  protected readonly textOptions = computed<SelectOption[]>(() => [
    ...(this.trainer.custom()
      ? [
          {
            value: '',
            label: this.locale.language() === 'ru' ? 'Свой текст' : 'Custom text',
            disabled: true,
          },
        ]
      : []),
    ...this.texts().map((text) => ({ value: text.id, label: text.title, lang: text.language })),
  ]);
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
  private readonly restartIcon = viewChild.required<ElementRef<HTMLImageElement>>('restartIcon');

  constructor() {
    afterRenderEffect(() => {
      if (this.trainer.session().status === 'finished') this.results().open();
    });
  }

  protected openSettings(): void {
    this.settings().open();
  }
  protected showResults(): void {
    this.results().open();
  }
  protected focusTyping(): void {
    this.typingText().focus();
  }

  protected changeTextLanguage(value: string): void {
    this.trainer.changeTextLanguage(value);
    this.typingText().focus();
  }

  protected selectText(value: string): void {
    this.trainer.selectText(value);
    this.typingText().focus();
  }

  protected nextText(): void {
    this.trainer.nextText();
    this.typingText().focus();
  }

  protected changeLanguage(): void {
    this.locale.setLanguage(this.locale.language() === 'ru' ? 'en' : 'ru');
  }

  protected openEditor(): void {
    this.editor().open();
  }

  protected restart(): void {
    this.trainer.restart();
    this.typingText().focus();
    const icon = this.restartIcon().nativeElement;
    icon.getAnimations().forEach((animation) => animation.cancel());
    if (!this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      icon.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(-360deg)' }], {
        duration: 380,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      });
    }
  }

  protected togglePause(): void {
    this.trainer.togglePause();
    this.typingText().focus();
  }

  protected handleShortcut(event: KeyboardEvent): void {
    if (
      event.code !== 'Space' ||
      !(event.metaKey || event.ctrlKey) ||
      event.altKey ||
      event.shiftKey ||
      event.isComposing
    )
      return;
    const target = event.target as HTMLElement | null;
    if (
      this.document.querySelector('dialog[open]') ||
      target?.closest('app-select') ||
      (target?.matches('input, textarea, [contenteditable="true"]') && !target.matches('.capture'))
    )
      return;
    event.preventDefault();
    if (!event.repeat) this.togglePause();
  }

  protected useDefaultText(): void {
    this.trainer.useDefaultText();
    this.typingText().focus();
  }
}
