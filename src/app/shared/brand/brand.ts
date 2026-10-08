import {
  afterNextRender,
  Component,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  viewChildren,
} from '@angular/core';

interface LetterMotion {
  delay: number;
  duration: number;
  mistake: boolean;
}

export function brandWaveTimings(cycle: number): LetterMotion[] {
  const mistakeCycle = cycle % 5 === 0;
  return [...'typica'].map((_, index) => ({
    delay: index * 76 + (mistakeCycle && index > 3 ? 1400 : 0),
    duration: mistakeCycle && index === 3 ? 1400 : 620,
    mistake: mistakeCycle && index === 3,
  }));
}

@Component({
  selector: 'app-brand',
  host: { 'aria-hidden': 'true' },
  template: `@for (letter of letters; track $index) {
      <span #glyph>{{ letter }}</span>
    }
    <span class="dot">.</span>`,
  styleUrl: './brand.scss',
})
export class Brand {
  protected readonly letters = [...'typica'];
  private readonly letterElements = viewChildren<ElementRef<HTMLSpanElement>>('glyph');
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly media = this.document.defaultView?.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  private timer: ReturnType<typeof setTimeout> | undefined;
  private animations: Animation[] = [];
  private cycle = 0;

  constructor() {
    const onVisibility = () => this.reschedule();
    afterNextRender(() => {
      this.document.addEventListener('visibilitychange', onVisibility);
      this.media?.addEventListener('change', onVisibility);
      this.schedule();
    });
    inject(DestroyRef).onDestroy(() => {
      this.stop();
      this.document.removeEventListener('visibilitychange', onVisibility);
      this.media?.removeEventListener('change', onVisibility);
    });
  }

  private schedule(): void {
    if (this.document.hidden || this.media?.matches) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.play();
      this.schedule();
    }, 30_000);
  }

  private reschedule(): void {
    this.stop();
    this.schedule();
  }

  private stop(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.animations.forEach((animation) => animation.cancel());
    this.animations = [];
  }

  private play(): void {
    if (this.document.hidden || this.media?.matches) return;
    this.animations.forEach((animation) => animation.cancel());
    const styles = this.document.defaultView?.getComputedStyle(this.host);
    const ink = styles?.getPropertyValue('--ink').trim() || '#191919';
    const green = styles?.getPropertyValue('--success').trim() || '#53aa80';
    const red = styles?.getPropertyValue('--error').trim() || '#e2486c';
    const timings = brandWaveTimings(++this.cycle);
    this.animations = this.letterElements().map(({ nativeElement }, index) => {
      const { delay, duration, mistake } = timings[index];
      const keyframes: Keyframe[] = mistake
        ? [
            {
              transform: 'translateY(0)',
              color: ink,
              offset: 0,
              easing: 'cubic-bezier(.16,1,.3,1)',
            },
            { transform: 'translateY(-3px)', color: red, offset: 0.12 },
            {
              transform: 'translateY(-3px)',
              color: red,
              offset: 0.8,
              easing: 'cubic-bezier(.4,0,.3,1)',
            },
            { transform: 'translateY(.4px)', color: red, offset: 0.89, easing: 'ease-out' },
            { transform: 'translateY(0)', color: ink, offset: 1 },
          ]
        : [
            {
              transform: 'translateY(0)',
              color: ink,
              offset: 0,
              easing: 'cubic-bezier(.16,1,.3,1)',
            },
            {
              transform: 'translateY(-3px)',
              color: green,
              offset: 0.24,
              easing: 'cubic-bezier(.45,0,.6,1)',
            },
            { transform: 'translateY(.35px)', color: green, offset: 0.5, easing: 'ease-out' },
            { transform: 'translateY(0)', color: green, offset: 0.64, easing: 'ease-out' },
            { transform: 'translateY(0)', color: ink, offset: 1 },
          ];
      return nativeElement.animate(keyframes, { delay, duration, fill: 'none' });
    });
  }
}
