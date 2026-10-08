import {
  ApplicationRef,
  Component,
  ComponentRef,
  createComponent,
  DestroyRef,
  Directive,
  DOCUMENT,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  input,
} from '@angular/core';

@Component({
  selector: 'app-tooltip-overlay',
  host: { role: 'tooltip', popover: 'manual' },
  template: '{{ text() }}',
  styleUrl: './tooltip.scss',
})
class TooltipOverlay {
  readonly text = input('');
}

let nextTooltipId = 0;

@Directive({
  selector: '[appTooltip]',
  host: {
    '(pointerenter)': 'onPointerEnter($event)',
    '(pointerleave)': 'onPointerLeave()',
    '(focus)': 'onFocus()',
    '(blur)': 'onBlur()',
    '(pointerdown)': 'dismiss()',
  },
})
export class Tooltip {
  readonly appTooltip = input('');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly appRef = inject(ApplicationRef);
  private readonly injector = inject(EnvironmentInjector);
  private readonly tooltipId = `typica-tooltip-${++nextTooltipId}`;
  private overlay: ComponentRef<TooltipOverlay> | undefined;
  private showTimer: ReturnType<typeof setTimeout> | undefined;
  private hideTimer: ReturnType<typeof setTimeout> | undefined;
  private cleanupOverlay: (() => void) | undefined;
  private hovered = false;
  private focused = false;

  constructor() {
    effect(() => {
      const text = this.appTooltip();
      if (!text.trim()) this.dismiss();
      else if (this.overlay) {
        this.overlay.setInput('text', text);
        this.overlay.changeDetectorRef.detectChanges();
        this.position();
      }
    });
    inject(DestroyRef).onDestroy(() => this.dismiss());
  }

  protected onPointerEnter(event: PointerEvent): void {
    if (event.pointerType === 'touch') return;
    this.hovered = true;
    this.clearHideTimer();
    if (!this.overlay && this.showTimer === undefined) {
      this.showTimer = setTimeout(() => {
        this.showTimer = undefined;
        if (this.hovered) this.show();
      }, 450);
    }
  }

  protected onPointerLeave(): void {
    this.hovered = false;
    this.clearShowTimer();
    this.scheduleHide();
  }

  protected onFocus(): void {
    if (!this.host.matches(':focus-visible')) return;
    this.focused = true;
    this.clearHideTimer();
    this.show();
  }

  protected onBlur(): void {
    this.focused = false;
    this.scheduleHide();
  }

  protected dismiss(): void {
    this.clearShowTimer();
    this.clearHideTimer();
    this.cleanupOverlay?.();
    this.cleanupOverlay = undefined;
    if (!this.overlay) return;
    const element = this.overlay.location.nativeElement as HTMLElement;
    element.hidePopover();
    this.appRef.detachView(this.overlay.hostView);
    this.overlay.destroy();
    element.remove();
    this.overlay = undefined;
    const descriptions = (this.host.getAttribute('aria-describedby') ?? '')
      .split(/\s+/)
      .filter((id) => id && id !== this.tooltipId);
    if (descriptions.length) this.host.setAttribute('aria-describedby', descriptions.join(' '));
    else this.host.removeAttribute('aria-describedby');
  }

  private show(): void {
    if (this.overlay || !this.appTooltip().trim()) return;
    this.clearShowTimer();
    const element = this.document.createElement('app-tooltip-overlay');
    element.id = this.tooltipId;
    // Keep the overlay within a modal's non-inert subtree; the popover still enters the top layer.
    (this.host.closest('dialog[open]') ?? this.document.body).append(element);
    this.overlay = createComponent(TooltipOverlay, {
      environmentInjector: this.injector,
      hostElement: element,
    });
    this.overlay.setInput('text', this.appTooltip());
    this.appRef.attachView(this.overlay.hostView);
    this.overlay.changeDetectorRef.detectChanges();
    const descriptions = new Set((this.host.getAttribute('aria-describedby') ?? '').split(/\s+/));
    descriptions.delete('');
    descriptions.add(this.tooltipId);
    this.host.setAttribute('aria-describedby', [...descriptions].join(' '));
    element.showPopover();
    this.position();

    const onEnter = () => {
      this.hovered = true;
      this.clearHideTimer();
    };
    const onLeave = () => {
      this.hovered = false;
      this.scheduleHide();
    };
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        this.dismiss();
      }
    };
    const onPointerDown = () => this.dismiss();
    const onPosition = () => this.position();
    element.addEventListener('pointerenter', onEnter);
    element.addEventListener('pointerleave', onLeave);
    this.document.addEventListener('keydown', onKeydown, true);
    this.document.addEventListener('pointerdown', onPointerDown, true);
    this.document.addEventListener('scroll', onPosition, true);
    this.document.defaultView?.addEventListener('resize', onPosition);
    this.cleanupOverlay = () => {
      element.removeEventListener('pointerenter', onEnter);
      element.removeEventListener('pointerleave', onLeave);
      this.document.removeEventListener('keydown', onKeydown, true);
      this.document.removeEventListener('pointerdown', onPointerDown, true);
      this.document.removeEventListener('scroll', onPosition, true);
      this.document.defaultView?.removeEventListener('resize', onPosition);
    };
  }

  private position(): void {
    if (!this.overlay) return;
    const viewport = this.document.defaultView;
    if (!viewport) return;
    const element = this.overlay.location.nativeElement as HTMLElement;
    const trigger = this.host.getBoundingClientRect();
    const margin = 8;
    const gap = 8;
    element.style.maxWidth = `${Math.max(0, Math.min(280, viewport.innerWidth - margin * 2))}px`;
    const bounds = element.getBoundingClientRect();
    const fitsAbove = trigger.top - gap - bounds.height >= margin;
    const preferredTop = fitsAbove ? trigger.top - gap - bounds.height : trigger.bottom + gap;
    element.style.left = `${Math.max(margin, Math.min(trigger.left + (trigger.width - bounds.width) / 2, viewport.innerWidth - bounds.width - margin))}px`;
    element.style.top = `${Math.max(margin, Math.min(preferredTop, viewport.innerHeight - bounds.height - margin))}px`;
  }

  private scheduleHide(): void {
    this.clearHideTimer();
    this.hideTimer = setTimeout(() => {
      this.hideTimer = undefined;
      if (!this.hovered && !this.focused) this.dismiss();
    }, 100);
  }

  private clearShowTimer(): void {
    if (this.showTimer !== undefined) clearTimeout(this.showTimer);
    this.showTimer = undefined;
  }

  private clearHideTimer(): void {
    if (this.hideTimer !== undefined) clearTimeout(this.hideTimer);
    this.hideTimer = undefined;
  }
}
