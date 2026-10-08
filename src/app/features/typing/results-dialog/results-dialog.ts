import { Component, computed, ElementRef, inject, input, output, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { TypingSessionStore } from '../typing-session.store';
import { AppSettingsStore } from '../../../state/app-settings.store';

@Component({
  selector: 'app-results-dialog',
  imports: [TranslatePipe],
  templateUrl: './results-dialog.html',
  styleUrl: './results-dialog.scss',
})
export class ResultsDialog {
  protected readonly trainer = inject(TypingSessionStore);
  private readonly settings = inject(AppSettingsStore);
  protected readonly errorValue = computed(() =>
    this.settings.errorDisplay() === 'percentage'
      ? `${this.trainer.metrics().errorPercentage.toFixed(1)}%`
      : String(this.trainer.metrics().errors),
  );
  readonly time = input.required<string>();
  readonly speed = input.required<number>();
  readonly unit = input.required<string>();
  readonly repeat = output<void>();
  readonly next = output<void>();
  readonly closed = output<void>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  open(): void {
    if (!this.dialog().nativeElement.open) this.dialog().nativeElement.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected repeatText(): void {
    this.close();
    this.repeat.emit();
  }

  protected nextText(): void {
    this.close();
    this.next.emit();
  }
}
