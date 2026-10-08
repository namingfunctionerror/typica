import {
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Select, type SelectOption } from '../../../shared/select/select';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { DeviceStore } from '../../../state/device.store';
import { TextSourceService } from '../data/text-source.service';
import { MAX_CUSTOM_TEXT_LENGTH, prepareCustomText, segmentText } from '../domain/text';
import { TypingSessionStore } from '../typing-session.store';

@Component({
  selector: 'app-custom-text-dialog',
  imports: [TranslatePipe, Select],
  templateUrl: './custom-text-dialog.html',
  styleUrl: './custom-text-dialog.scss',
})
export class CustomTextDialog {
  readonly applied = output<void>();
  readonly closed = output<void>();
  private readonly trainer = inject(TypingSessionStore);
  private readonly settings = inject(AppSettingsStore);
  private readonly source = inject(TextSourceService);
  private readonly document = inject(DOCUMENT);
  private readonly editor = viewChild.required<ElementRef<HTMLDialogElement>>('editor');
  private readonly draftField = viewChild.required<ElementRef<HTMLTextAreaElement>>('draftField');
  private clipboardRequest = 0;
  protected readonly device = inject(DeviceStore);
  protected readonly limit = MAX_CUSTOM_TEXT_LENGTH;
  protected readonly draft = signal('');
  protected readonly selectedId = signal('');
  protected readonly activeSource = signal<'catalog' | 'custom'>('catalog');
  protected readonly truncated = signal(false);
  protected readonly pasting = signal(false);
  protected readonly pasteError = signal(false);
  protected readonly length = computed(() => segmentText(this.draft()).length);
  protected readonly texts = computed(() => this.source.getTexts(this.settings.language()));
  protected readonly textOptions = computed<SelectOption[]>(() =>
    this.texts().map((text) => ({ value: text.id, label: text.title, lang: text.language })),
  );
  protected readonly canApply = computed(() =>
    this.activeSource() === 'custom'
      ? this.draft().trim().length > 0
      : this.texts().some((text) => text.id === this.selectedId()),
  );

  open(): void {
    const editor = this.editor().nativeElement;
    if (editor.open) return;
    this.clipboardRequest++;
    this.draft.set(this.trainer.custom() ? this.trainer.originalText() : '');
    this.selectedId.set(this.trainer.passage()?.id ?? this.texts()[0]?.id ?? '');
    this.activeSource.set(this.trainer.custom() ? 'custom' : 'catalog');
    this.truncated.set(false);
    this.pasteError.set(false);
    this.pasting.set(false);
    editor.showModal();
    if (this.activeSource() === 'custom') this.draftField().nativeElement.focus();
    else editor.querySelector<HTMLButtonElement>('[role="combobox"]')?.focus();
  }

  protected chooseCatalog(id = this.selectedId()): void {
    this.activeSource.set('catalog');
    this.selectedId.set(id);
    this.pasteError.set(false);
  }

  protected chooseCustom(): void {
    this.activeSource.set('custom');
    this.draftField().nativeElement.focus();
  }

  protected editDraft(event: Event): void {
    if ((event as InputEvent).isComposing) return;
    this.activeSource.set('custom');
    this.pasteError.set(false);
    const field = event.target as HTMLTextAreaElement;
    const prepared = prepareCustomText(field.value);
    this.truncated.set(
      prepared.wasTruncated || (this.truncated() && prepared.text === this.draft()),
    );
    this.draft.set(prepared.text);
    if (field.value !== prepared.text) field.value = prepared.text;
  }

  protected async pasteText(): Promise<void> {
    if (this.pasting()) return;
    const request = ++this.clipboardRequest;
    this.pasting.set(true);
    this.pasteError.set(false);
    try {
      const clipboard = this.document.defaultView?.navigator.clipboard;
      if (!clipboard?.readText) throw new Error('Clipboard reading is unavailable.');
      const text = await clipboard.readText();
      if (request !== this.clipboardRequest || !this.editor().nativeElement.open) return;
      const field = this.draftField().nativeElement;
      const start = field.selectionStart;
      const end = field.selectionEnd;
      const prepared = prepareCustomText(
        this.draft().slice(0, start) + text + this.draft().slice(end),
      );
      this.draft.set(prepared.text);
      this.truncated.set(prepared.wasTruncated);
      this.activeSource.set('custom');
      field.value = prepared.text;
      const caret = Math.min(start + text.replace(/\r\n?/g, '\n').length, prepared.text.length);
      field.setSelectionRange(caret, caret);
    } catch {
      if (request === this.clipboardRequest) this.pasteError.set(true);
    } finally {
      if (request === this.clipboardRequest) {
        this.pasting.set(false);
        if (this.editor().nativeElement.open) this.draftField().nativeElement.focus();
      }
    }
  }

  protected closeEditor(): void {
    this.editor().nativeElement.close();
  }

  protected editorClosed(): void {
    this.clipboardRequest++;
    this.pasting.set(false);
    this.closed.emit();
  }

  protected applyText(): void {
    if (!this.canApply()) return;
    if (this.activeSource() === 'custom') {
      if (!this.trainer.useCustomText(this.draft())) return;
    } else {
      this.trainer.selectText(this.selectedId());
    }
    this.closeEditor();
    this.applied.emit();
  }
}
