import { Component, computed, ElementRef, inject, output, signal, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { MAX_CUSTOM_TEXT_LENGTH, prepareCustomText, segmentText } from '../domain/text';
import { TypingSessionStore } from '../typing-session.store';

@Component({
  selector: 'app-custom-text-dialog',
  imports: [TranslatePipe],
  templateUrl: './custom-text-dialog.html',
  styleUrl: './custom-text-dialog.scss',
})
export class CustomTextDialog {
  readonly applied = output<void>();
  private readonly trainer = inject(TypingSessionStore);
  private readonly editor = viewChild.required<ElementRef<HTMLDialogElement>>('editor');
  private readonly draftField = viewChild.required<ElementRef<HTMLTextAreaElement>>('draftField');
  protected readonly limit = MAX_CUSTOM_TEXT_LENGTH;
  protected readonly draft = signal('');
  protected readonly truncated = signal(false);
  protected readonly length = computed(() => segmentText(this.draft()).length);
  protected readonly canApply = computed(() => this.draft().trim().length > 0);

  open(): void {
    const editor = this.editor().nativeElement;
    if (editor.open) return;
    this.draft.set(this.trainer.custom() ? this.trainer.originalText() : '');
    this.truncated.set(false);
    editor.showModal();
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
    if (!this.trainer.useCustomText(this.draft())) return;
    this.closeEditor();
    this.applied.emit();
  }
}
