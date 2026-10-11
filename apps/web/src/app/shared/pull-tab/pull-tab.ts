import {
  Component,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  input,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';

export interface TabDragEvent {
  /** Positive distances open the attached panel. */
  distance: number;
  moved: boolean;
  event: PointerEvent;
}

interface Drag {
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
}

@Component({
  selector: 'app-pull-tab',
  templateUrl: './pull-tab.html',
  styleUrl: './pull-tab.scss',
  host: {
    '[attr.data-side]': 'side()',
    '[style.--pull-tab-scale]': 'scale()',
    '(document:pointermove)': 'trackHover($event)',
    '(window:blur)': 'resetInteraction()',
  },
})
export class PullTab implements OnDestroy {
  readonly side = input<'top' | 'left' | 'right'>('top');
  readonly icon = input<'keyboard' | 'settings' | 'numpad'>('keyboard');
  readonly label = input.required<string>();
  readonly description = input('');
  readonly controls = input('');
  readonly expanded = input(false);
  readonly draggable = input(true);
  readonly peekEnabled = input(true);
  readonly direction = input<'up' | 'right'>('up');
  /** Match the attached SVG's displayed width / its native viewBox width. */
  readonly scale = input(1);

  readonly activated = output<MouseEvent>();
  readonly dragStarted = output<PointerEvent>();
  readonly dragMoved = output<TabDragEvent>();
  readonly dragEnded = output<TabDragEvent>();
  readonly dragCancelled = output<void>();
  readonly openRequested = output<boolean>();
  readonly peekChange = output<number>();

  protected readonly dragging = signal(false);
  private readonly button = viewChild.required<ElementRef<HTMLButtonElement>>('button');
  private readonly window = inject(DOCUMENT).defaultView;
  private drag: Drag | null = null;
  private suppressClick = false;
  private hoverBounds: DOMRect | null = null;
  private peekFrame: number | null = null;
  private peekValue = 0;

  constructor() {
    effect(() => {
      if (this.expanded() || !this.peekEnabled()) this.cancelPeek();
    });
  }

  ngOnDestroy(): void {
    this.resetInteraction();
  }

  buttonElement(): HTMLButtonElement {
    return this.button().nativeElement;
  }

  protected onClick(event: MouseEvent): void {
    this.cancelPeek();
    if (event.detail > 0 && this.suppressClick) {
      this.suppressClick = false;
      event.preventDefault();
      return;
    }
    this.suppressClick = false;
    this.activated.emit(event);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const openKey = this.direction() === 'up' ? 'ArrowUp' : 'ArrowRight';
    const closeKey = this.direction() === 'up' ? 'ArrowDown' : 'ArrowLeft';
    if (event.key !== openKey && event.key !== closeKey) return;
    event.preventDefault();
    this.cancelPeek();
    this.openRequested.emit(event.key === openKey);
  }

  protected startDrag(event: PointerEvent): void {
    this.cancelPeek();
    if (!event.isPrimary || event.button !== 0 || this.drag) return;
    this.suppressClick = false;
    if (!this.draggable()) return;
    this.drag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
    };
    this.dragging.set(true);
    this.buttonElement().setPointerCapture?.(event.pointerId);
    this.dragStarted.emit(event);
  }

  protected moveDrag(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const distance = this.distance(event, drag);
    if (!drag.moved && Math.abs(distance) < 5) return;
    drag.moved = true;
    event.preventDefault();
    this.dragMoved.emit({ distance, moved: true, event });
  }

  protected endDrag(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    this.suppressClick = drag.moved;
    this.finishDrag();
    this.dragEnded.emit({ distance: this.distance(event, drag), moved: drag.moved, event });
  }

  protected cancelDrag(event: PointerEvent): void {
    if (!this.drag || this.drag.pointerId !== event.pointerId) return;
    this.suppressClick = true;
    this.finishDrag();
    this.dragCancelled.emit();
    this.cancelPeek();
  }

  private distance(event: PointerEvent, drag: Drag): number {
    return this.direction() === 'up' ? drag.startY - event.clientY : event.clientX - drag.startX;
  }

  private finishDrag(): void {
    const pointerId = this.drag?.pointerId;
    this.drag = null;
    this.dragging.set(false);
    const button = this.buttonElement();
    if (pointerId !== undefined && button.hasPointerCapture?.(pointerId)) {
      button.releasePointerCapture(pointerId);
    }
  }

  protected onPointerEnter(event: PointerEvent): void {
    if (event.pointerType === 'touch' || this.hoverBounds || !this.peekEnabled()) return;
    // Keep the entry area until the pointer physically leaves. The revealed panel
    // may move its tab away and back underneath a completely stationary pointer.
    this.hoverBounds = this.buttonElement().getBoundingClientRect();
    if (
      this.expanded() ||
      this.drag ||
      this.window?.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    const window = this.window;
    if (!window) return;
    let startedAt: number | undefined;
    const animate = (time: number) => {
      startedAt ??= time;
      const progress = Math.min(1, (time - startedAt) / 220);
      // Settle into the revealed position, then hold until the physical hover ends.
      this.setPeek(1 - (1 - progress) ** 3);
      if (progress < 1) this.peekFrame = window.requestAnimationFrame(animate);
      else this.peekFrame = null;
    };
    this.peekFrame = window.requestAnimationFrame(animate);
  }

  protected onPointerLeave(event: PointerEvent): void {
    if (this.hoverBounds && this.contains(this.hoverBounds, event)) return;
    this.clearHover();
  }

  protected trackHover(event: PointerEvent): void {
    if (!this.hoverBounds || this.drag) return;
    if (
      !this.contains(this.hoverBounds, event) &&
      !this.contains(this.buttonElement().getBoundingClientRect(), event)
    ) {
      this.clearHover();
    }
  }

  private contains(bounds: DOMRect, event: PointerEvent): boolean {
    return (
      event.clientX >= bounds.left &&
      event.clientX <= bounds.right &&
      event.clientY >= bounds.top &&
      event.clientY <= bounds.bottom
    );
  }

  private setPeek(value: number): void {
    if (value === this.peekValue) return;
    this.peekValue = value;
    this.peekChange.emit(value);
  }

  private cancelPeek(): void {
    if (this.peekFrame !== null) this.window?.cancelAnimationFrame(this.peekFrame);
    this.peekFrame = null;
    this.setPeek(0);
  }

  private clearHover(): void {
    this.hoverBounds = null;
    this.cancelPeek();
  }

  protected resetInteraction(): void {
    this.clearHover();
    if (!this.drag) return;
    this.suppressClick = true;
    this.finishDrag();
    this.dragCancelled.emit();
  }
}
