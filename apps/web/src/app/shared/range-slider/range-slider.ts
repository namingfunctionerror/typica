import { Component, computed, input, output } from '@angular/core';

/** A native range control: the browser owns dragging, focus and keyboard behavior. */
@Component({
  selector: 'app-range-slider',
  template: `
    <input
      type="range"
      [id]="inputId()"
      [min]="min()"
      [max]="max()"
      [step]="step()"
      [value]="value()"
      [disabled]="disabled()"
      [attr.aria-label]="label()"
      [attr.aria-labelledby]="labelledBy()"
      [attr.aria-describedby]="describedBy()"
      [attr.aria-valuetext]="valueText()"
      [style.--range-fill]="fraction() * 100 + '%'"
      (input)="change($event)"
    />
  `,
  styleUrl: './range-slider.scss',
})
export class RangeSlider {
  readonly inputId = input.required<string>();
  readonly value = input.required<number>();
  readonly min = input(0);
  readonly max = input(100);
  readonly step = input(1);
  readonly disabled = input(false);
  readonly label = input<string | null>(null);
  readonly labelledBy = input<string | null>(null);
  readonly describedBy = input<string | null>(null);
  readonly valueText = input<string | null>(null);
  readonly valueChange = output<number>();

  protected readonly fraction = computed(() => {
    const length = this.max() - this.min();
    if (!Number.isFinite(length) || length <= 0 || !Number.isFinite(this.value())) return 0;
    return Math.min(1, Math.max(0, (this.value() - this.min()) / length));
  });

  protected change(event: Event): void {
    const value = (event.target as HTMLInputElement).valueAsNumber;
    if (!this.disabled() && Number.isFinite(value)) this.valueChange.emit(value);
  }
}
