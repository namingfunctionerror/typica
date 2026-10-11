import {
  Component,
  DestroyRef,
  DOCUMENT,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

export type PopoverPlacement = 'top' | 'right' | 'bottom' | 'left';

const opposite: Record<PopoverPlacement, PopoverPlacement> = {
  top: 'bottom',
  right: 'left',
  bottom: 'top',
  left: 'right',
};
let nextPopoverId = 0;

@Component({
  selector: 'app-popover',
  exportAs: 'appPopover',
  templateUrl: './popover.html',
  styleUrl: './popover.scss',
})
export class Popover {
  readonly anchor = input.required<HTMLElement>();
  readonly placement = input<PopoverPlacement>('right');
  readonly label = input('');
  readonly opened = output<void>();
  readonly closed = output<void>();
  readonly panelId = `typica-popover-${++nextPopoverId}`;
  readonly isOpen = signal(false);
  private readonly document = inject(DOCUMENT);
  private readonly panel = viewChild.required<ElementRef<HTMLDivElement>>('panel');
  private readonly content = viewChild.required<ElementRef<HTMLDivElement>>('content');
  private cleanupListeners: (() => void) | undefined;

  constructor() {
    effect(() => {
      this.placement();
      this.anchor();
      if (this.isOpen()) this.positionPanel();
    });
    inject(DestroyRef).onDestroy(() => {
      this.cleanupListeners?.();
      if (this.isOpen()) this.panel().nativeElement.hidePopover();
    });
  }

  open(): void {
    if (this.isOpen() || !this.anchor().isConnected) return;
    const panel = this.panel().nativeElement;
    this.isOpen.set(true);
    panel.showPopover();
    this.positionPanel();
    this.listenWhileOpen();
    const focusable =
      panel.querySelector<HTMLElement>('[data-popover-autofocus]:not(:disabled)') ??
      panel.querySelector<HTMLElement>(
        'button:not(:disabled), a[href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      );
    (focusable ?? panel).focus({ preventScroll: true });
    this.opened.emit();
  }

  close(restoreFocus = true): void {
    if (!this.isOpen()) return;
    this.finishClose();
    this.panel().nativeElement.hidePopover();
    if (restoreFocus && this.anchor().isConnected) this.anchor().focus({ preventScroll: true });
  }

  toggle(): void {
    if (this.isOpen()) this.close();
    else this.open();
  }

  protected onToggle(event: Event): void {
    if ((event as ToggleEvent).newState === 'closed') this.finishClose();
  }

  private finishClose(): void {
    if (!this.isOpen()) return;
    this.isOpen.set(false);
    this.cleanupListeners?.();
    this.cleanupListeners = undefined;
    this.closed.emit();
  }

  private listenWhileOpen(): void {
    const panel = this.panel().nativeElement;
    const isInside = (event: Event) =>
      event.composedPath().includes(panel) || event.composedPath().includes(this.anchor());
    const onOutsideInteraction = (event: Event) => {
      if (!isInside(event)) this.close(false);
    };
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // A nested selector owns the first Escape. Closing this outer panel in
      // capture phase would swallow its handler and unexpectedly dismiss both.
      if (panel.querySelector('[popover]:popover-open')) return;
      event.preventDefault();
      event.stopPropagation();
      this.close();
    };
    const onPosition = () => this.positionPanel();
    const viewport = this.document.defaultView;
    const observer =
      typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(onPosition);
    observer?.observe(panel);
    observer?.observe(this.anchor());
    // ResizeObserver does not report translation of the anchor by an animated
    // drawer. Follow its rendered bounds while open, writing only after movement.
    let anchorBounds = this.anchor().getBoundingClientRect();
    let positionFrame = 0;
    const followAnchor = () => {
      if (!this.isOpen()) return;
      const next = this.anchor().getBoundingClientRect();
      if (
        next.left !== anchorBounds.left ||
        next.top !== anchorBounds.top ||
        next.right !== anchorBounds.right ||
        next.bottom !== anchorBounds.bottom
      ) {
        anchorBounds = next;
        onPosition();
      }
      if (this.isOpen()) positionFrame = viewport?.requestAnimationFrame(followAnchor) ?? 0;
    };
    positionFrame = viewport?.requestAnimationFrame(followAnchor) ?? 0;
    this.document.addEventListener('pointerdown', onOutsideInteraction, true);
    this.document.addEventListener('focusin', onOutsideInteraction, true);
    this.document.addEventListener('keydown', onKeydown, true);
    this.document.addEventListener('scroll', onPosition, true);
    viewport?.addEventListener('resize', onPosition);
    this.cleanupListeners = () => {
      observer?.disconnect();
      viewport?.cancelAnimationFrame(positionFrame);
      this.document.removeEventListener('pointerdown', onOutsideInteraction, true);
      this.document.removeEventListener('focusin', onOutsideInteraction, true);
      this.document.removeEventListener('keydown', onKeydown, true);
      this.document.removeEventListener('scroll', onPosition, true);
      viewport?.removeEventListener('resize', onPosition);
    };
  }

  private positionPanel(): void {
    if (!this.isOpen()) return;
    const viewport = this.document.defaultView;
    if (!viewport) return;
    const anchor = this.anchor();
    if (!anchor.isConnected) {
      this.close(false);
      return;
    }
    const trigger = anchor.getBoundingClientRect();
    const panel = this.panel().nativeElement;
    const content = this.content().nativeElement;
    const margin = 8;
    const gap = 10;
    const maxWidth = Math.max(0, viewport.innerWidth - margin * 2);
    const maxHeight = Math.max(0, viewport.innerHeight - margin * 2);
    panel.style.maxWidth = `${maxWidth}px`;
    content.style.maxHeight = `${Math.max(0, maxHeight - 2)}px`;
    let bounds = panel.getBoundingClientRect();
    const available: Record<PopoverPlacement, number> = {
      top: trigger.top - gap - margin,
      right: viewport.innerWidth - trigger.right - gap - margin,
      bottom: viewport.innerHeight - trigger.bottom - gap - margin,
      left: trigger.left - gap - margin,
    };
    let side = this.placement();
    const vertical = side === 'top' || side === 'bottom';
    const extent = vertical ? bounds.height : bounds.width;
    if (available[side] < extent && available[opposite[side]] > available[side]) {
      side = opposite[side];
    }
    if (vertical) content.style.maxHeight = `${Math.max(0, available[side] - 2)}px`;
    else panel.style.maxWidth = `${Math.max(0, Math.min(maxWidth, available[side]))}px`;
    bounds = panel.getBoundingClientRect();
    const centerX = trigger.left + trigger.width / 2;
    const centerY = trigger.top + trigger.height / 2;
    let left = centerX - bounds.width / 2;
    let top = centerY - bounds.height / 2;
    if (side === 'top') top = trigger.top - gap - bounds.height;
    if (side === 'bottom') top = trigger.bottom + gap;
    if (side === 'left') left = trigger.left - gap - bounds.width;
    if (side === 'right') left = trigger.right + gap;
    left = Math.max(margin, Math.min(left, viewport.innerWidth - bounds.width - margin));
    top = Math.max(margin, Math.min(top, viewport.innerHeight - bounds.height - margin));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panel.style.setProperty(
      '--arrow-x',
      `${Math.max(12, Math.min(centerX - left, bounds.width - 12))}px`,
    );
    panel.style.setProperty(
      '--arrow-y',
      `${Math.max(12, Math.min(centerY - top, bounds.height - 12))}px`,
    );
    panel.dataset['placement'] = side;
  }
}
