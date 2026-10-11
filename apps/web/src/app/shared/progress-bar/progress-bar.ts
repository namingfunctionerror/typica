import { Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-progress-bar',
  host: {
    role: 'progressbar',
    '[attr.aria-label]': 'label()',
    'aria-valuemin': '0',
    '[attr.aria-valuemax]': 'limit()',
    '[attr.aria-valuenow]': 'current()',
  },
  template: "<span [style.transform]=\"'scaleX(' + fraction() + ')'\"></span>",
  styleUrl: './progress-bar.scss',
})
export class ProgressBar {
  readonly value = input.required<number>();
  readonly max = input(100);
  readonly label = input.required<string>();
  protected readonly limit = computed(() =>
    Number.isFinite(this.max()) ? Math.max(0, this.max()) : 0,
  );
  protected readonly current = computed(() =>
    Number.isFinite(this.value()) ? Math.min(this.limit(), Math.max(0, this.value())) : 0,
  );
  protected readonly fraction = computed(() =>
    this.limit() > 0 ? this.current() / this.limit() : 0,
  );
}
