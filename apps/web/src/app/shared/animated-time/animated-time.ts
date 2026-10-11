import {
  afterRenderEffect,
  Component,
  computed,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  signal,
  viewChildren,
} from '@angular/core';

@Component({
  selector: 'app-animated-time',
  host: {
    role: 'timer',
    '[attr.aria-label]': 'value()',
    '[class.recovering]': 'recovering()',
  },
  template: `@for (character of characters(); track $index) {
    <span #digit [class.separator]="character === ':'" aria-hidden="true">{{ character }}</span>
  }`,
  styleUrl: './animated-time.scss',
})
export class AnimatedTime {
  readonly value = input.required<string>();
  readonly animate = input(true);
  readonly recoveryRevision = input(0);
  protected readonly characters = computed(() => [...this.value()]);
  protected readonly recovering = signal(false);
  private readonly digits = viewChildren<ElementRef<HTMLSpanElement>>('digit');
  private readonly document = inject(DOCUMENT);
  private previousValue: string | undefined;
  private previousRecoveryRevision: number | undefined;
  private previousAnimatedRecoveryRevision: number | undefined;

  constructor() {
    afterRenderEffect((onCleanup) => {
      const revision = this.recoveryRevision();
      const previous = this.previousRecoveryRevision;
      this.previousRecoveryRevision = revision;
      if (previous === undefined || revision <= previous) return;

      this.recovering.set(true);
      const timer = setTimeout(() => this.recovering.set(false), 420);
      onCleanup(() => {
        clearTimeout(timer);
        this.recovering.set(false);
      });
    });

    afterRenderEffect((onCleanup) => {
      const value = this.value();
      const animate = this.animate();
      const revision = this.recoveryRevision();
      const recovered =
        this.previousAnimatedRecoveryRevision !== undefined &&
        revision > this.previousAnimatedRecoveryRevision;
      this.previousAnimatedRecoveryRevision = revision;
      const previous = this.previousValue;
      this.previousValue = value;
      if (
        (!animate && !recovered) ||
        previous === undefined ||
        previous === value ||
        this.document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches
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
