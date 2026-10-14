import {
  afterRenderEffect,
  Component,
  DestroyRef,
  DOCUMENT,
  ElementRef,
  inject,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import { AppSettingsStore } from '../../state/app-settings.store';

/** Changes presentation only; the selected unit stays in the shared settings store. */
@Component({
  selector: 'app-metric-toggle',
  template: `
    <button type="button" [attr.aria-label]="label()" (click)="toggled.emit($event)">
      <span #value class="metric-value">
        <span [attr.data-testid]="testId()">{{ text() }}</span>
        @if (suffix()) {
          <small> {{ suffix() }}</small>
        }
      </span>
    </button>
  `,
  styles: `
    :host {
      display: inline-flex;
      vertical-align: baseline;
    }
    button {
      --button-hover-bg: transparent;
      --button-active-bg: transparent;
      --press-scale: 1;
      position: relative;
      display: inline-grid;
      align-items: baseline;
      padding: 0;
      margin: 0;
      border: 0;
      border-radius: 0;
      color: inherit;
      background: transparent;
      font: inherit;
      line-height: inherit;
      cursor: pointer;
      white-space: nowrap;
      overflow: clip;
      vertical-align: baseline;
    }
    button:hover {
      color: var(--accent-text);
      text-decoration: underline;
      text-underline-offset: 2px;
    }
    button:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 3px;
    }
    .metric-value {
      grid-area: 1 / 1;
    }
    small {
      font-size: inherit;
    }
    .metric-leave {
      position: absolute;
      inset: 0;
      pointer-events: none;
    }
  `,
})
export class MetricToggle {
  readonly state = input.required<string>();
  readonly text = input.required<string>();
  readonly label = input.required<string>();
  readonly suffix = input('');
  readonly testId = input<string | null>(null);
  readonly toggled = output<MouseEvent>();
  private readonly settings = inject(AppSettingsStore);
  private readonly document = inject(DOCUMENT);
  private readonly motion = this.document.defaultView?.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  private readonly value = viewChild.required<ElementRef<HTMLSpanElement>>('value');
  private previous?: { state: string; element: HTMLElement };
  private animations: Animation[] = [];
  private departing?: HTMLElement;

  constructor() {
    const reduceMotion = () => {
      if (this.motion?.matches) this.cancelMotion();
    };
    this.motion?.addEventListener?.('change', reduceMotion);
    inject(DestroyRef).onDestroy(() => {
      this.motion?.removeEventListener?.('change', reduceMotion);
      this.cancelMotion();
    });
    afterRenderEffect(() => {
      const state = this.state();
      this.text();
      this.suffix();
      const enabled = this.settings.pageTransitions();
      untracked(() => {
        const value = this.value().nativeElement;
        const previous = this.previous;
        // Keep the latest number for the outgoing unit without rolling ordinary typing updates.
        this.previous = { state, element: value.cloneNode(true) as HTMLElement };
        if (!enabled || this.motion?.matches) {
          this.cancelMotion();
          return;
        }
        if (!previous || previous.state === state || typeof value.animate !== 'function') return;
        this.cancelMotion();
        const departing = previous.element;
        departing.classList.add('metric-leave');
        departing.setAttribute('aria-hidden', 'true');
        departing.inert = true;
        departing
          .querySelectorAll('[data-testid]')
          .forEach((element) => element.removeAttribute('data-testid'));
        value.parentElement!.append(departing);
        this.departing = departing;
        const timing = { duration: 260, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' };
        this.animations = [
          value.animate(
            [
              { transform: 'translateY(-100%)', opacity: 0 },
              { transform: 'translateY(0)', opacity: 1 },
            ],
            timing,
          ),
          departing.animate(
            [
              { transform: 'translateY(0)', opacity: 1 },
              { transform: 'translateY(100%)', opacity: 0 },
            ],
            timing,
          ),
        ];
        const finish = () => {
          if (this.departing === departing) this.cancelMotion();
        };
        void Promise.all(this.animations.map((animation) => animation.finished)).then(
          finish,
          finish,
        );
      });
    });
  }

  private cancelMotion(): void {
    this.animations.forEach((animation) => animation.cancel());
    this.animations = [];
    this.departing?.remove();
    this.departing = undefined;
  }
}
