import { DOCUMENT, DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import { AppSettingsStore } from '../../state/app-settings.store';

type NavigationIcon = 'practice' | 'timed' | 'history' | 'theme' | 'settings';
type NavigationGesture = NavigationIcon | 'stopwatch-cap';
interface MotionRun {
  startedAt: number;
  theme?: 'light' | 'dark';
  reverse?: boolean;
  held?: boolean;
  capFrom?: number;
}
interface PartMotion {
  part: string;
  frames: Keyframe[];
  duration: number;
  delay?: number;
  easing?: string;
  hold?: boolean;
}

const CAP_DOWN_MS = 170;
const CAP_UP_MS = 190;
const CAP_TRAVEL = 2.2;
// These x control points make time linear; y follows 1 - (1 - time)^3.
const CAP_EASING = 'cubic-bezier(.3333333333, 1, .6666666667, 1)';

@Injectable({ providedIn: 'root' })
export class NavigationMotion {
  private readonly document = inject(DOCUMENT);
  private readonly settings = inject(AppSettingsStore);
  private readonly media = this.document.defaultView?.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  private readonly reduced = signal(this.media?.matches ?? false);
  private readonly runs = signal<Partial<Record<NavigationGesture, MotionRun>>>({});
  private readonly enabled = computed(() => this.settings.pageTransitions() && !this.reduced());

  constructor() {
    const changed = () => this.reduced.set(this.media?.matches ?? false);
    this.media?.addEventListener('change', changed);
    inject(DestroyRef).onDestroy(() => this.media?.removeEventListener('change', changed));
    effect(() => {
      if (!this.enabled()) this.runs.set({});
    });
  }

  play(icon: NavigationIcon, theme?: 'light' | 'dark'): void {
    this.start(icon, { theme });
  }

  pressStopwatch(): void {
    const now = this.now();
    this.start('stopwatch-cap', { held: true, capFrom: this.capPosition(now) }, now);
  }

  releaseStopwatch(): void {
    if (!this.runs()['stopwatch-cap']?.held) return;
    const now = this.now();
    this.start('stopwatch-cap', { held: false, capFrom: this.capPosition(now) }, now);
  }

  closeSettings(): void {
    this.start('settings', { reverse: true });
  }

  private start(
    icon: NavigationGesture,
    value: Omit<MotionRun, 'startedAt'>,
    startedAt = this.now(),
  ): void {
    if (!this.enabled()) return;
    this.runs.update((runs) => ({ ...runs, [icon]: { ...value, startedAt } }));
  }

  private capPosition(now: number): number {
    const run = this.runs()['stopwatch-cap'];
    if (!run) return 0;
    const duration = run.held ? CAP_DOWN_MS : CAP_UP_MS;
    const progress = Math.max(0, Math.min(1, (now - run.startedAt) / duration));
    const eased = 1 - (1 - progress) ** 3;
    const from = run.capFrom ?? 0;
    return from + ((run.held ? CAP_TRAVEL : 0) - from) * eased;
  }

  // Called after Angular renders. Shared timestamps survive replacement of the rail,
  // including the live destination image in a browser ViewTransition.
  attach(host: HTMLElement): Animation[] {
    const runs = this.runs();
    if (!this.enabled()) return [];
    const animations: Animation[] = [];
    for (const [icon, run] of Object.entries(runs) as [NavigationGesture, MotionRun][]) {
      const elapsed = Math.max(0, this.now() - run.startedAt);
      for (const motion of this.parts(icon, run)) {
        if (!motion.hold && elapsed >= motion.duration + (motion.delay ?? 0)) continue;
        const element = host.querySelector(`[data-nav-motion="${motion.part}"]`);
        if (!element || typeof element.animate !== 'function') continue;
        const animation = element.animate(motion.frames, {
          duration: motion.duration,
          delay: motion.delay ?? 0,
          easing: motion.easing ?? 'cubic-bezier(.22, 1, .36, 1)',
          fill: motion.hold ? 'forwards' : 'none',
        });
        animation.id = `nav-${motion.part}`;
        animation.currentTime = elapsed;
        animations.push(animation);
      }
    }
    return animations;
  }

  private now(): number {
    return this.document.defaultView?.performance.now() ?? performance.now();
  }
  private parts(icon: NavigationGesture, run: MotionRun): PartMotion[] {
    switch (icon) {
      case 'practice':
        return [
          {
            part: 'practice',
            frames: [{ opacity: 0 }, { opacity: 1, offset: 0.18 }, { opacity: 0 }],
            duration: 600,
          },
        ];
      case 'stopwatch-cap':
        return [
          {
            part: 'stopwatch-cap',
            frames: [
              { transform: `translateY(${run.capFrom ?? 0}px)` },
              { transform: `translateY(${run.held ? CAP_TRAVEL : 0}px)` },
            ],
            duration: run.held ? CAP_DOWN_MS : CAP_UP_MS,
            easing: CAP_EASING,
            hold: run.held,
          },
        ];
      case 'timed':
        return [
          {
            part: 'stopwatch-hand',
            frames: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
            duration: 575,
            easing: 'cubic-bezier(.45, 0, .2, 1)',
          },
        ];
      case 'history':
        return [
          {
            part: 'history-ring',
            frames: [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
            duration: 575,
            easing: 'cubic-bezier(.45, 0, .2, 1)',
          },
        ];
      case 'settings':
        return [
          {
            part: 'gear',
            frames: [
              { transform: 'rotate(0deg)' },
              { transform: `rotate(${run.reverse ? -45 : 45}deg)` },
            ],
            duration: 370,
          },
        ];
      case 'theme': {
        const toSun = run.theme === 'dark';
        return [
          {
            part: 'theme-moon',
            frames: toSun
              ? [
                  { opacity: 1, transform: 'rotate(0deg) scale(1)' },
                  { opacity: 0, transform: 'rotate(45deg) scale(.6)' },
                ]
              : [
                  { opacity: 0, transform: 'rotate(45deg) scale(.6)' },
                  { opacity: 1, transform: 'rotate(0deg) scale(1)' },
                ],
            duration: 485,
          },
          {
            part: 'theme-sun',
            frames: toSun
              ? [
                  { opacity: 0, transform: 'rotate(-60deg) scale(.55)' },
                  { opacity: 1, transform: 'rotate(0deg) scale(1)' },
                ]
              : [
                  { opacity: 1, transform: 'rotate(0deg) scale(1)' },
                  { opacity: 0, transform: 'rotate(-60deg) scale(.55)' },
                ],
            duration: 485,
          },
        ];
      }
    }
  }
}
