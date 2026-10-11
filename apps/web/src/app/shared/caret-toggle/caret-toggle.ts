import { Component, computed, inject, output } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { AppSettingsStore, type CaretStyle } from '../../state/app-settings.store';
import { CaretPreview } from '../caret-preview/caret-preview';
import { Tooltip } from '../tooltip/tooltip';

const STYLES: readonly CaretStyle[] = ['line', 'underline', 'block'];
const LABELS: Record<CaretStyle, string> = {
  line: 'settings.caretLine',
  underline: 'settings.caretUnderline',
  block: 'settings.caretBlock',
};

@Component({
  selector: 'app-caret-toggle',
  imports: [CaretPreview, Tooltip],
  template: `
    <button
      type="button"
      class="caret-toggle"
      data-testid="caret-toggle"
      [attr.aria-label]="label()"
      [appTooltip]="label()"
      (mousedown)="$event.preventDefault()"
      (click)="cycle($event)"
    >
      <app-caret-preview [caretStyle]="settings.caretStyle()" suffix="" />
    </button>
  `,
  styleUrl: './caret-toggle.scss',
})
export class CaretToggle {
  readonly changed = output<MouseEvent>();
  protected readonly settings = inject(AppSettingsStore);
  private readonly translate = inject(TranslateService);
  protected readonly nextStyle = computed(
    () => STYLES[(STYLES.indexOf(this.settings.caretStyle()) + 1) % STYLES.length],
  );
  protected readonly label = computed(() => {
    this.settings.language();
    return `${this.translate.instant('settings.caretStyle')}: ${this.translate.instant(LABELS[this.settings.caretStyle()])} → ${this.translate.instant(LABELS[this.nextStyle()])}`;
  });

  protected cycle(event: MouseEvent): void {
    this.settings.setCaretStyle(this.nextStyle());
    this.changed.emit(event);
  }
}
