import {
  afterNextRender,
  afterRenderEffect,
  Component,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  viewChildren,
} from '@angular/core';
import { RELEASE_CHANNEL } from '../../version';
import { RouteService } from '../../routing/route.service';
import { BrandMotionService } from './brand-motion.service';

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
  template: `<a [href]="routes.path('home')" (click)="goHome($event)" aria-label="Typica">
    @for (letter of letters; track $index) {
      <span #glyph aria-hidden="true">{{ letter }}</span>
    }
    <span class="dot" aria-hidden="true">.</span>
    @if (channel !== 'stable') {
      <span class="release-channel" aria-hidden="true">{{ channel }}</span>
    }
  </a>`,
  styleUrl: './brand.scss',
})
export class Brand {
  protected readonly routes = inject(RouteService);
  protected readonly channel = RELEASE_CHANNEL;
  protected readonly letters = [...'typica'];
  private readonly letterElements = viewChildren<ElementRef<HTMLSpanElement>>('glyph');
  private readonly document = inject(DOCUMENT);
  private readonly motion = inject(BrandMotionService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly media = this.document.defaultView?.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  private timer: ReturnType<typeof setTimeout> | undefined;
  private animations: Animation[] = [];
  private clickWaveActive = false;
  private cycle = 0;
  private replayId = 0;

  constructor() {
    const onVisibility = () => this.reschedule();
    afterNextRender(() => {
      this.document.addEventListener('visibilitychange', onVisibility);
      this.media?.addEventListener('change', onVisibility);
      this.schedule();
    });
    afterRenderEffect(() => this.replayClick());
    inject(DestroyRef).onDestroy(() => {
      this.stop();
      this.document.removeEventListener('visibilitychange', onVisibility);
      this.media?.removeEventListener('change', onVisibility);
    });
  }

  protected goHome(event: MouseEvent): void {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)
      return;
    this.motion.requestReplay();
    this.replayClick();
    this.routes.follow(event, 'home');
  }

  private replayClick(): void {
    const enabled = this.motion.enabled();
    const replay = this.motion.replay();
    if (!enabled) {
      if (this.clickWaveActive) this.cancelAnimations();
      if (replay) this.replayId = replay.id;
      return;
    }
    if (!replay || !this.letterElements().length || replay.id === this.replayId) return;
    this.replayId = replay.id;
    const elapsed = Math.max(0, this.motion.now() - replay.startedAt);
    const timings = brandWaveTimings(1).map((motion, index) => ({
      ...motion,
      delay: index * 88,
      duration: 715,
    }));
    if (elapsed >= Math.max(...timings.map(({ delay, duration }) => delay + duration))) return;
    this.play(timings, elapsed, true);
  }

  private schedule(): void {
    if (this.document.hidden || this.media?.matches) return;
    this.timer = setTimeout(() => {
      this.timer = undefined;
      this.play(brandWaveTimings(++this.cycle));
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
    this.cancelAnimations();
  }

  private cancelAnimations(): void {
    this.animations.forEach((animation) => animation.cancel());
    this.animations = [];
    this.clickWaveActive = false;
  }

  private play(timings: LetterMotion[], elapsed = 0, clickTriggered = false): void {
    if (this.document.hidden || this.media?.matches) return;
    this.cancelAnimations();
    this.clickWaveActive = clickTriggered;
    const styles = this.document.defaultView?.getComputedStyle(this.host);
    const ink = styles?.getPropertyValue('--ink').trim() || '#191919';
    const green = styles?.getPropertyValue('--success').trim() || '#53aa80';
    const red = styles?.getPropertyValue('--error').trim() || '#e2486c';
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
      const animation = nativeElement.animate(keyframes, { delay, duration, fill: 'none' });
      animation.currentTime = elapsed;
      return animation;
    });
  }
}
