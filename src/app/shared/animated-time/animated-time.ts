import {
  afterRenderEffect,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  viewChildren,
} from '@angular/core';

@Component({
  selector: 'app-animated-time',
  host: { role: 'timer', '[attr.aria-label]': 'value()' },
  template: `@for (character of characters(); track $index) {
    <span #digit [class.separator]="character === ':'" aria-hidden="true">{{ character }}</span>
  }`,
  styleUrl: './animated-time.scss',
})
export class AnimatedTime {
  readonly value = input.required<string>();
  readonly animate = input(true);
  protected readonly characters = computed(() => [...this.value()]);
  private readonly digits = viewChildren<ElementRef<HTMLSpanElement>>('digit');
  private readonly document = inject(DOCUMENT);
  private previousValue: string | undefined;

  constructor() {
    afterRenderEffect((onCleanup) => {
      const value = this.value();
      const animate = this.animate();
      const previous = this.previousValue;
      this.previousValue = value;
      if (
        !animate ||
        previous === undefined ||
        previous === value ||
        this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches
      )
        return;

      const animations = this.digits().flatMap(({ nativeElement }, index) =>
        value[index] !== ':' && value[index] !== previous[index]
          ? [
              nativeElement.animate(
                [
                  { transform: 'translateY(3px)', opacity: 0.45 },
                  { transform: 'translateY(0)', opacity: 1 },
                ],
                { duration: 180, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
              ),
            ]
          : [],
      );
      onCleanup(() => animations.forEach((animation) => animation.cancel()));
    });
  }
}
