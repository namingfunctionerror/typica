import { DestroyRef, Directive, DOCUMENT, ElementRef, inject, NgZone } from '@angular/core';

/** A light pointer press, with tilt and shadow directed away from the cursor. */
@Directive({ selector: '[appResultSurface]' })
export class ResultSurface {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly reducedMotion = this.window?.matchMedia?.('(prefers-reduced-motion: reduce)');
  private readonly hoverPointer = this.window?.matchMedia?.(
    '(any-hover: hover) and (any-pointer: fine)',
  );
  private frame: number | undefined;
  private pointer: { x: number; y: number } | undefined;
  private bounds: DOMRect | undefined;

  constructor() {
    const onPointer = (event: PointerEvent) => {
      if (
        event.pointerType === 'touch' ||
        event.isPrimary === false ||
        this.reducedMotion?.matches ||
        this.hoverPointer?.matches === false
      ) {
        this.reset();
        return;
      }

      this.pointer = { x: event.clientX, y: event.clientY };
      if (this.frame === undefined && this.window) {
        this.frame = this.window.requestAnimationFrame(() => this.update());
      }
    };
    const reset = () => this.reset();
    const onPointerLeave = (event: PointerEvent) => {
      // Keep a stable hit area when the tilted edge moves away from a still cursor.
      if (!this.contains(event.clientX, event.clientY)) this.reset();
    };
    const onWindowPointer = (event: PointerEvent) => {
      if (this.bounds) onPointer(event);
    };
    inject(NgZone).runOutsideAngular(() => {
      this.element.addEventListener('pointerenter', onPointer, { passive: true });
      this.element.addEventListener('pointermove', onPointer, { passive: true });
      this.element.addEventListener('pointerleave', onPointerLeave);
      this.element.addEventListener('pointercancel', reset);
      this.element.addEventListener('close', reset);
      this.window?.addEventListener('pointermove', onWindowPointer, { passive: true });
      this.window?.addEventListener('pointercancel', reset);
      this.window?.addEventListener('resize', reset);
      this.window?.addEventListener('scroll', reset, { passive: true, capture: true });
      this.window?.addEventListener('blur', reset);
      this.reducedMotion?.addEventListener('change', reset);
      this.hoverPointer?.addEventListener('change', reset);
    });

    inject(DestroyRef).onDestroy(() => {
      this.reset();
      this.element.removeEventListener('pointerenter', onPointer);
      this.element.removeEventListener('pointermove', onPointer);
      this.element.removeEventListener('pointerleave', onPointerLeave);
      this.element.removeEventListener('pointercancel', reset);
      this.element.removeEventListener('close', reset);
      this.window?.removeEventListener('pointermove', onWindowPointer);
      this.window?.removeEventListener('pointercancel', reset);
      this.window?.removeEventListener('resize', reset);
      this.window?.removeEventListener('scroll', reset, true);
      this.window?.removeEventListener('blur', reset);
      this.reducedMotion?.removeEventListener('change', reset);
      this.hoverPointer?.removeEventListener('change', reset);
    });
  }

  private update(): void {
    this.frame = undefined;
    if (!this.pointer) return;
    const rect = (this.bounds ??= this.measureNeutralBounds());
    const x = (this.pointer.x - rect.left) / rect.width;
    const y = (this.pointer.y - rect.top) / rect.height;
    // Native dialog backdrop events also target the dialog element.
    if (!rect.width || !rect.height || x < 0 || x > 1 || y < 0 || y > 1) {
      this.reset();
      return;
    }
    this.element.style.setProperty('--result-pointer-x', `${(x * 100).toFixed(2)}%`);
    this.element.style.setProperty('--result-pointer-y', `${(y * 100).toFixed(2)}%`);
    // One scale for both axes keeps the shadow exactly opposite the physical cursor vector.
    const shadowScale = 36 / Math.max(rect.width, rect.height);
    this.element.style.setProperty(
      '--result-shadow-x',
      `${((0.5 - x) * rect.width * shadowScale).toFixed(2)}px`,
    );
    this.element.style.setProperty(
      '--result-shadow-y',
      `${((0.5 - y) * rect.height * shadowScale).toFixed(2)}px`,
    );
    this.element.style.setProperty('--result-rotate-x', `${((0.5 - y) * 4).toFixed(2)}deg`);
    this.element.style.setProperty('--result-rotate-y', `${((x - 0.5) * 4).toFixed(2)}deg`);
    this.element.classList.add('result-surface-active');
  }

  private measureNeutralBounds(): DOMRect {
    const style = this.element.style;
    const transform = style.transform;
    const transition = style.transition;
    // A quick re-entry may interrupt the return transition. Read its untransformed bounds
    // only once per hover, and restore styles before the browser can paint.
    style.transition = 'none';
    style.transform = 'none';
    const bounds = this.element.getBoundingClientRect();
    style.transform = transform;
    style.transition = transition;
    return bounds;
  }

  private contains(x: number, y: number): boolean {
    const rect = this.bounds;
    return !!rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  }

  private reset(): void {
    if (this.frame !== undefined) this.window?.cancelAnimationFrame(this.frame);
    this.frame = undefined;
    this.pointer = undefined;
    this.bounds = undefined;
    this.element.classList.remove('result-surface-active');
    for (const name of ['pointer-x', 'pointer-y', 'shadow-x', 'shadow-y', 'rotate-x', 'rotate-y']) {
      this.element.style.removeProperty(`--result-${name}`);
    }
  }
}
