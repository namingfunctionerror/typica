import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { Popover } from '../../../shared/popover/popover';
import type { TextAssessment } from '../domain/text-assessment';
import {
  canShowScoreLevel,
  getResultAppearance,
  type ResultOrigin,
} from '../domain/result-appearance';
import { getResultAwards, getScoreGoal } from '../domain/result-rewards';

export interface ResultPresentation {
  readonly origin: ResultOrigin;
  readonly score: number;
  readonly speed: number;
  readonly unit: string;
  readonly time: string;
  readonly typedCharacters: number;
  readonly errors: number;
  readonly errorPercentage: number;
  readonly averageKeyIntervalMs: number | null;
  readonly assessment: TextAssessment;
  readonly shortSample: boolean;
  readonly passageTitle: string | null;
}

let nextResultId = 0;

/** Shared presentation for completed sessions and the independent result gallery. */
@Component({
  selector: 'app-results-content',
  imports: [TranslatePipe, Popover],
  templateUrl: './results-content.html',
  styleUrl: './results-content.scss',
  host: { '[attr.data-rarity]': 'rarity()', '[attr.data-revealing]': 'revealing()' },
})
export class ResultsContent {
  readonly result = input.required<ResultPresentation>();
  readonly idPrefix = input(`result-${++nextResultId}`);
  readonly showActions = input(true);
  readonly active = input(true);
  readonly revealRevision = input(0);
  readonly autoReveal = input(false);
  readonly repeat = output<void>();
  readonly next = output<void>();
  private readonly settings = inject(AppSettingsStore);
  private readonly document = inject(DOCUMENT);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly motion = this.document.defaultView?.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  private frame: number | null = null;
  private seenRevision = 0;
  private autoRevealed = false;
  protected readonly revealing = signal(false);
  private readonly revealProgress = signal<number | null>(null);
  protected readonly score = computed(() => Math.floor(this.result().score));
  protected readonly rarity = computed(() => getResultAppearance(this.result()));
  protected readonly showGoal = computed(
    () => canShowScoreLevel(this.result()) && !this.result().shortSample,
  );
  protected readonly displayedScore = computed(() =>
    Math.floor(this.score() * (this.revealProgress() ?? 1)),
  );
  protected readonly displayedSpeed = computed(() =>
    Math.round(this.result().speed * (this.revealProgress() ?? 1)),
  );
  protected readonly goal = computed(() => getScoreGoal(this.result().score));
  protected readonly maximumReached = computed(() => this.goal().remaining === 0);
  protected readonly goalProgress = computed(
    () => this.goal().progress * (this.revealProgress() ?? 1),
  );
  protected readonly awards = computed(() => getResultAwards(this.result()));
  protected readonly bursts = computed(() => {
    const origins = [
      { x: 50, y: 70, delay: 220 },
      { x: 12, y: 64, delay: 320 },
      { x: 88, y: 64, delay: 380 },
      { x: 30, y: 28, delay: 480 },
      { x: 70, y: 28, delay: 540 },
    ];
    const count = { common: 0, uncommon: 0, rare: 1, epic: 3, legendary: 5 }[this.rarity()];
    return origins.slice(0, count);
  });
  protected readonly particles = Array.from({ length: 16 }, (_, index) => {
    const angle = (index * 137.5 * Math.PI) / 180;
    const reach = 38 + (index % 5) * 16;
    return {
      x: Math.cos(angle) * reach,
      y: Math.sin(angle) * reach + 16,
      rotation: (index % 2 ? -1 : 1) * (80 + index * 37),
      delay: (index % 4) * 12,
      size: 3 + (index % 4),
    };
  });
  protected readonly interval = computed(() => {
    const value = this.result().averageKeyIntervalMs;
    return value === null ? null : Math.round(value);
  });
  protected readonly errorValue = computed(() =>
    this.settings.errorDisplay() === 'percentage'
      ? `${this.result().errorPercentage.toFixed(1)}%`
      : String(this.result().errors),
  );
  protected readonly secondaryErrorValue = computed(() =>
    this.settings.errorDisplay() === 'percentage'
      ? String(this.result().errors)
      : `${this.result().errorPercentage.toFixed(1)}%`,
  );

  constructor() {
    afterRenderEffect(() => {
      const active = this.active();
      const revision = this.revealRevision();
      untracked(() => {
        if (!active) this.settle();
        else if (revision > this.seenRevision) {
          this.seenRevision = revision;
          this.reveal();
        }
      });
    });
    afterRenderEffect((onCleanup) => {
      if (!this.autoReveal()) return;
      const view = this.document.defaultView;
      if (!view || typeof IntersectionObserver === 'undefined') return;
      const observer = new IntersectionObserver(
        (entries) => {
          if (!this.autoRevealed && entries.some((entry) => entry.isIntersecting)) {
            this.autoRevealed = true;
            this.reveal();
            observer.disconnect();
          }
        },
        { threshold: 0.25 },
      );
      observer.observe(this.element.nativeElement);
      onCleanup(() => observer.disconnect());
    });
    const finishIfReduced = () => {
      if (this.motion?.matches) this.settle();
    };
    const finishIfHidden = () => {
      if (this.document.hidden) this.settle();
    };
    this.motion?.addEventListener('change', finishIfReduced);
    this.document.addEventListener('visibilitychange', finishIfHidden);
    inject(DestroyRef).onDestroy(() => {
      this.settle();
      this.motion?.removeEventListener('change', finishIfReduced);
      this.document.removeEventListener('visibilitychange', finishIfHidden);
    });
  }

  /** Explicit replay is used by the gallery; real results request one reveal per session. */
  reveal(): void {
    this.settle();
    const view = this.document.defaultView;
    if (!view || !this.active() || this.motion?.matches || this.document.hidden) return;
    this.revealProgress.set(0);
    // One frame without the class lets a rapid explicit replay restart the CSS effects too.
    this.frame = view.requestAnimationFrame((start) => {
      this.revealing.set(true);
      const tick = (now: number): void => {
        const progress = Math.min(1, (now - start) / 1200);
        // Let the last few points settle gently; numbers and the goal share one curve.
        this.revealProgress.set(1 - (1 - progress) ** 4);
        if (now - start < 1350) this.frame = view.requestAnimationFrame(tick);
        else this.settle();
      };
      this.frame = view.requestAnimationFrame(tick);
    });
  }

  private settle(): void {
    if (this.frame !== null) this.document.defaultView?.cancelAnimationFrame(this.frame);
    this.frame = null;
    this.revealProgress.set(null);
    this.revealing.set(false);
  }
}
