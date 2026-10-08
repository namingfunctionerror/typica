import { Component, ElementRef, inject, output, viewChild } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { CaretPreview } from '../../../shared/caret-preview/caret-preview';

@Component({
  selector: 'app-settings-panel',
  imports: [TranslatePipe, CaretPreview],
  templateUrl: './settings-panel.html',
  styleUrl: './settings-panel.scss',
})
export class SettingsPanel {
  readonly closed = output<void>();
  protected readonly settings = inject(AppSettingsStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  open(): void {
    const dialog = this.dialog().nativeElement;
    if (!dialog.open) dialog.showModal();
  }

  protected close(): void {
    this.dialog().nativeElement.close();
  }

  protected changeFontSize(event: Event): void {
    this.settings.setFontSize(Number((event.target as HTMLInputElement).value));
  }
}
