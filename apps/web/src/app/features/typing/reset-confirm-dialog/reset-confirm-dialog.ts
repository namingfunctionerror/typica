import { Component, ElementRef, input, output, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { DialogBackdrop } from '../../../shared/dialog-backdrop/dialog-backdrop';

@Component({
  selector: 'app-reset-confirm-dialog',
  imports: [TranslatePipe, DialogBackdrop],
  templateUrl: './reset-confirm-dialog.html',
  styleUrl: './reset-confirm-dialog.scss',
})
export class ResetConfirmDialog {
  readonly closeOnBackdrop = input(false);
  readonly resolved = output<boolean>();
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly cancelButton = viewChild.required<ElementRef<HTMLButtonElement>>('cancelButton');
  private pending = false;
  private confirmed = false;

  open(): void {
    const dialog = this.dialog().nativeElement;
    if (this.pending || dialog.open) return;
    this.pending = true;
    this.confirmed = false;
    dialog.showModal();
    this.cancelButton().nativeElement.focus();
  }

  protected choose(confirmed: boolean): void {
    const dialog = this.dialog().nativeElement;
    if (!this.pending || !dialog.open) return;
    this.confirmed = confirmed;
    dialog.close();
  }

  protected cancel(event: Event): void {
    event.preventDefault();
    this.choose(false);
  }

  protected closed(): void {
    if (!this.pending) return;
    const confirmed = this.confirmed;
    this.pending = false;
    this.confirmed = false;
    // Resolve after the native close event so an older event cannot affect a reopened dialog.
    this.resolved.emit(confirmed);
  }
}
