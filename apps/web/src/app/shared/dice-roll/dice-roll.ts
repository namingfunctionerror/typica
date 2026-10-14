import {
  Component,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { AppSettingsStore } from '../../state/app-settings.store';

export type DiceFace = 1 | 2 | 3 | 4 | 5 | 6;

export interface DiceRollMotion {
  readonly axis: readonly [number, number, 0];
  readonly turns: number;
  readonly duration: number;
  readonly face: DiceFace;
}

export function randomDiceRoll(random: () => number = Math.random): DiceRollMotion {
  return {
    axis: [random() < 0.5 ? -1 : 1, random() < 0.5 ? -1 : 1, 0],
    turns: 2 + Math.floor(random() * 3),
    duration: Math.round(900 + random() * 200),
    face: (1 + Math.floor(random() * 6)) as DiceFace,
  };
}

const ORIENTATIONS: Readonly<Record<DiceFace, string>> = {
  1: 'rotateX(-90deg) rotateY(0deg)',
  2: 'rotateX(0deg) rotateY(180deg)',
  3: 'rotateX(0deg) rotateY(-90deg)',
  4: 'rotateX(0deg) rotateY(90deg)',
  5: 'rotateX(0deg) rotateY(0deg)',
  6: 'rotateX(90deg) rotateY(0deg)',
};

const PIPS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  1: [[12, 12]],
  2: [
    [6, 6],
    [18, 18],
  ],
  3: [
    [6, 6],
    [12, 12],
    [18, 18],
  ],
  4: [
    [6, 6],
    [18, 6],
    [6, 18],
    [18, 18],
  ],
  5: [
    [6, 6],
    [18, 6],
    [12, 12],
    [6, 18],
    [18, 18],
  ],
  6: [
    [6, 6],
    [18, 6],
    [6, 12],
    [18, 12],
    [6, 18],
    [18, 18],
  ],
};

@Component({
  selector: 'app-dice-roll',
  template: `
    <span class="depth">
      <span #spin class="spin">
        <span #cube class="cube">
          @for (face of faces; track face.side) {
            <span class="face" [attr.data-side]="face.side" [style.transform]="face.transform">
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <rect
                  x="0.75"
                  y="0.75"
                  width="22.5"
                  height="22.5"
                  rx="3"
                  stroke="currentColor"
                  stroke-width="1.5"
                />
                @for (pip of face.pips; track $index) {
                  <circle [attr.cx]="pip[0]" [attr.cy]="pip[1]" r="1.75" fill="currentColor" />
                }
              </svg>
            </span>
          }
        </span>
      </span>
    </span>
  `,
  styleUrl: './dice-roll.scss',
  host: { 'aria-hidden': 'true', '[attr.data-face]': 'face()' },
})
export class DiceRoll {
  protected readonly face = signal<DiceFace>(5);
  protected readonly faces = [
    { side: 'front', transform: 'translateZ(6px)', pips: PIPS[5] },
    { side: 'back', transform: 'rotateY(180deg) translateZ(6px)', pips: PIPS[2] },
    { side: 'right', transform: 'rotateY(90deg) translateZ(6px)', pips: PIPS[3] },
    { side: 'left', transform: 'rotateY(-90deg) translateZ(6px)', pips: PIPS[4] },
    { side: 'top', transform: 'rotateX(90deg) translateZ(6px)', pips: PIPS[1] },
    { side: 'bottom', transform: 'rotateX(-90deg) translateZ(6px)', pips: PIPS[6] },
  ];
  private readonly settings = inject(AppSettingsStore);
  private readonly document = inject(DOCUMENT);
  private readonly media = this.document.defaultView?.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  private readonly cube = viewChild.required<ElementRef<HTMLElement>>('cube');
  private readonly spin = viewChild.required<ElementRef<HTMLElement>>('spin');
  private animations: Animation[] = [];

  constructor() {
    const motionChanged = () => {
      if (this.media?.matches) this.cancel();
    };
    this.media?.addEventListener('change', motionChanged);
    effect(() => {
      if (!this.settings.pageTransitions()) this.cancel();
    });
    inject(DestroyRef).onDestroy(() => {
      this.media?.removeEventListener('change', motionChanged);
      this.cancel();
    });
  }

  /** The caller starts motion only after its requested text change is accepted. */
  roll(): void {
    const start = this.currentPose();
    this.cancel();
    const cube = this.cube().nativeElement;
    const spin = this.spin().nativeElement;
    const { axis, turns, duration, face } = randomDiceRoll();
    const destination = ORIENTATIONS[face];
    this.face.set(face);
    // The resting style already matches the endpoint, so removing animations never resets to five.
    cube.style.transform = destination;
    if (
      !this.settings.pageTransitions() ||
      this.media?.matches ||
      typeof spin.animate !== 'function' ||
      typeof cube.animate !== 'function'
    )
      return;
    const timing = { duration, easing: 'cubic-bezier(0.16, 0.7, 0.24, 1)' };
    try {
      // Keep whole turns on their own matching rotate3d list: matrix interpolation would discard them.
      const rotation = spin.animate(
        [
          { transform: `rotate3d(${axis.join(', ')}, 0deg)` },
          { transform: `rotate3d(${axis.join(', ')}, ${turns * 360}deg)` },
        ],
        timing,
      );
      rotation.id = 'dice-roll';
      this.animations = [rotation];
      const orientation = cube.animate([{ transform: start }, { transform: destination }], timing);
      orientation.id = 'dice-face';
      this.animations.push(orientation);
      const animations = this.animations;
      const finish = () => {
        if (this.animations === animations) this.cancel();
      };
      void Promise.all(animations.map((animation) => animation.finished)).then(finish, finish);
    } catch {
      this.cancel();
    }
  }

  /** Move any interrupted outer rotation into the inner pose before beginning a new complete spin. */
  private currentPose(): string {
    const view = this.document.defaultView;
    const cube = this.cube().nativeElement;
    const pose = view?.getComputedStyle(cube).transform;
    const spin = view?.getComputedStyle(this.spin().nativeElement).transform;
    if (view?.DOMMatrix) {
      const rotation = new view.DOMMatrix(spin && spin !== 'none' ? spin : undefined);
      return rotation
        .multiply(new view.DOMMatrix(pose && pose !== 'none' ? pose : undefined))
        .toString();
    }
    return pose && pose !== 'none' ? pose : ORIENTATIONS[this.face()];
  }

  private cancel(): void {
    const animations = this.animations;
    this.animations = [];
    animations.forEach((animation) => animation.cancel());
  }
}
