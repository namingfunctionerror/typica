import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { TypingSessionService } from './typing-session.service';
import { TypingText } from './typing-text/typing-text';
import { MAX_CUSTOM_TEXT_LENGTH, prepareCustomText, segmentText } from './domain/text';
import { TextSourceService } from './data/text-source.service';
import { TranslatePipe } from '@ngx-translate/core';
import { LanguageService } from '../../i18n/language.service';

@Component({
  selector: 'app-typing-page',
  imports: [TypingText, TranslatePipe],
  providers: [TypingSessionService],
  templateUrl: './typing-page.html',
  styleUrl: './typing-page.scss',
})
export class TypingPage {
  protected readonly trainer = inject(TypingSessionService);
  protected readonly locale = inject(LanguageService);
  private readonly source = inject(TextSourceService);
  protected readonly limit = MAX_CUSTOM_TEXT_LENGTH;
  protected readonly draft = signal('');
  protected readonly truncated = signal(false);
  protected readonly custom = signal(false);
  protected readonly length = computed(() => segmentText(this.draft()).length);
  protected readonly canApply = computed(() => this.draft().trim().length > 0);
  protected readonly time = computed(() => {
    const seconds = Math.floor(this.trainer.metrics().elapsedMs / 1000);
    return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  });
  protected readonly speed = computed(() => Math.round(this.trainer.metrics().charactersPerMinute));
  private readonly typingText = viewChild.required(TypingText);
  private readonly editor = viewChild.required<ElementRef<HTMLDialogElement>>('editor');
  private readonly draftField = viewChild.required<ElementRef<HTMLTextAreaElement>>('draftField');

  protected changeLanguage(event: Event): void {
    this.locale.setLanguage((event.target as HTMLSelectElement).value);
  }

  protected openEditor(): void {
    this.draft.set(this.custom() ? this.trainer.session().text : '');
    this.truncated.set(false);
    this.editor().nativeElement.showModal();
    this.draftField().nativeElement.focus();
  }

  protected editDraft(event: Event): void {
    if ((event as InputEvent).isComposing) return;
    const field = event.target as HTMLTextAreaElement;
    const prepared = prepareCustomText(field.value);
    this.truncated.set(
      prepared.wasTruncated || (this.truncated() && prepared.text === this.draft()),
    );
    this.draft.set(prepared.text);
    if (field.value !== prepared.text) field.value = prepared.text;
  }

  protected closeEditor(): void {
    this.editor().nativeElement.close();
  }

  protected applyText(): void {
    if (!this.canApply()) return;
    this.trainer.useText(this.draft());
    this.custom.set(true);
    this.closeEditor();
    this.typingText().focus();
  }

  protected restart(): void {
    this.trainer.restart();
    this.typingText().focus();
  }

  protected useDefaultText(): void {
    this.trainer.useText(this.source.getDefaultText());
    this.custom.set(false);
    this.draft.set('');
    this.truncated.set(false);
    this.typingText().focus();
  }
}
