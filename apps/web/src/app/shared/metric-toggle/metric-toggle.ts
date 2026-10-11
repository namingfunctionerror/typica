import { Component, computed, input, output, type AnimationCallbackEvent } from '@angular/core';

/** Changes presentation only; the selected unit stays in the shared settings store. */
@Component({
  selector: 'app-metric-toggle',
  template: `
    <button type="button" [attr.aria-label]="label()" (click)="toggled.emit($event)">
      @for (entry of entries(); track entry.key) {
        <span animate.enter="metric-enter" (animate.leave)="leave($event)"
          ><span [attr.data-testid]="testId()">{{ entry.text }}</span>
          @if (entry.suffix) {
            <small> {{ entry.suffix }}</small>
          }
        </span>
      }
    </button>
  `,
  styles: `
    :host {
      display: inline-flex;
      vertical-align: baseline;
    }
    button {
      position: relative;
      display: inline-grid;
      align-items: baseline;
      padding: 3px 2px;
      margin: -3px -2px;
      border: 0;
      border-radius: 4px;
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
    }
    button:focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 3px;
    }
    span {
      grid-area: 1 / 1;
    }
    small {
      font-size: inherit;
    }
    .metric-enter {
      animation: metric-in 180ms var(--motion-ease);
    }
    .metric-leave {
      position: absolute;
      pointer-events: none;
    }
    @keyframes metric-in {
      from {
        opacity: 0;
        transform: translateY(-100%);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .metric-enter,
      .metric-leave {
        animation: none;
      }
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
  protected readonly entries = computed(() => [
    { key: this.state(), text: this.text(), suffix: this.suffix() },
  ]);

  protected leave(event: AnimationCallbackEvent): void {
    const element = event.target as HTMLElement;
    // The departing label is decorative; expose only the current metric to AT and queries.
    element.setAttribute('aria-hidden', 'true');
    element
      .querySelectorAll('[data-testid]')
      .forEach((child) => child.removeAttribute('data-testid'));
    element.classList.add('metric-leave');
    if (
      element.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !element.animate
    ) {
      event.animationComplete();
      return;
    }
    const animation = element.animate(
      [
        { opacity: 1, transform: 'translateY(0)' },
        { opacity: 0, transform: 'translateY(100%)' },
      ],
      { duration: 150, easing: 'ease-in' },
    );
    void animation.finished.then(event.animationComplete, event.animationComplete);
  }
}
