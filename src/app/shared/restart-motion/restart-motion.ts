import { DestroyRef, Directive, DOCUMENT, ElementRef, inject } from '@angular/core';

@Directive({
  selector: 'button[appRestartMotion]',
  host: {
    '(pointerdown)': 'onPointerDown($event)',
    '(pointerleave)': 'cancelPointer()',
    '(keydown)': 'onKeydown($event)',
    '(keyup)': 'onKeyup($event)',
    '(blur)': 'cancel()',
    '(dragstart)': 'onDragStart($event)',
  },
})
export class RestartMotion {
  private readonly button = inject<ElementRef<HTMLButtonElement>>(ElementRef).nativeElement;
  private readonly document = inject(DOCUMENT);
  private readonly media = this.document.defaultView?.matchMedia?.(
    '(prefers-reduced-motion: reduce)',
  );
  private heldPointer: number | undefined;
  private heldKey: string | undefined;
  private completedAngle = 0;
  private blockedPointerClick = false;
  private releaseAwaitingClick: 'pointer' | 'keyboard' | undefined;
  private releaseTimer: ReturnType<typeof setTimeout> | undefined;
  private icon: HTMLImageElement | undefined;
  private originalStyles: { rotate: string; transition: string } | undefined;

  constructor() {
    const onPointerUp = (event: PointerEvent) => {
      if (event.pointerId !== this.heldPointer) return;
      if (this.button.contains(event.target as Node)) this.release();
      else this.cancel();
    };
    const onPointerCancel = (event: PointerEvent) => {
      if (event.pointerId === this.heldPointer) this.cancel();
    };
    const onClick = (event: MouseEvent) => {
      if (event.detail > 0 && this.blockedPointerClick) {
        event.preventDefault();
        event.stopImmediatePropagation();
        this.blockedPointerClick = false;
        return;
      }
      if (this.button.disabled) return;
      if (
        (this.releaseAwaitingClick === 'pointer' && event.detail > 0) ||
        (this.releaseAwaitingClick === 'keyboard' && event.detail === 0)
      )
        this.clearRelease();
      else {
        // Assistive technology and programmatic activation have no preceding press.
        this.clearRelease();
        this.completedAngle -= 360;
        this.rotate(this.completedAngle);
      }
    };
    const onBlur = () => this.cancel();
    const onMotionChange = () => {
      if (this.media?.matches) this.rotate(this.completedAngle, true);
    };
    this.button.addEventListener('click', onClick, true);
    this.document.addEventListener('pointerup', onPointerUp);
    this.document.addEventListener('pointercancel', onPointerCancel);
    this.document.defaultView?.addEventListener('blur', onBlur);
    this.media?.addEventListener('change', onMotionChange);
    inject(DestroyRef).onDestroy(() => {
      this.clearRelease();
      this.button.classList.remove('is-pressed');
      this.button.removeEventListener('click', onClick, true);
      this.document.removeEventListener('pointerup', onPointerUp);
      this.document.removeEventListener('pointercancel', onPointerCancel);
      this.document.defaultView?.removeEventListener('blur', onBlur);
      this.media?.removeEventListener('change', onMotionChange);
      if (this.icon && this.originalStyles) Object.assign(this.icon.style, this.originalStyles);
    });
  }

  protected onPointerDown(event: PointerEvent): void {
    if (this.button.disabled || event.button !== 0 || event.isPrimary === false) return;
    this.cancel();
    this.blockedPointerClick = false;
    this.heldPointer = event.pointerId;
    this.button.classList.add('is-pressed');
    this.rotate(this.completedAngle - 180);
  }

  protected cancelPointer(): void {
    if (this.heldPointer !== undefined) this.cancel();
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (
      this.button.disabled ||
      ![' ', 'Enter'].includes(event.key) ||
      event.ctrlKey ||
      event.metaKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    if (event.repeat || this.heldKey) return;
    this.cancel();
    this.blockedPointerClick = false;
    this.heldKey = event.key;
    this.button.classList.add('is-pressed');
    this.rotate(this.completedAngle - 180);
  }

  protected onKeyup(event: KeyboardEvent): void {
    if (![' ', 'Enter'].includes(event.key)) return;
    event.preventDefault();
    if (event.key !== this.heldKey || this.button.disabled) return;
    this.release();
    this.button.click();
  }

  protected onDragStart(event: DragEvent): void {
    event.preventDefault();
    this.cancel();
  }

  protected cancel(): void {
    this.clearRelease();
    this.button.classList.remove('is-pressed');
    if (this.heldPointer === undefined && this.heldKey === undefined) return;
    this.blockedPointerClick = this.heldPointer !== undefined;
    this.heldPointer = undefined;
    this.heldKey = undefined;
    this.rotate(this.completedAngle);
  }

  private release(): void {
    if (this.button.disabled) {
      this.cancel();
      return;
    }
    const activation = this.heldPointer !== undefined ? 'pointer' : 'keyboard';
    this.heldPointer = undefined;
    this.heldKey = undefined;
    this.button.classList.remove('is-pressed');
    this.completedAngle -= 360;
    this.rotate(this.completedAngle);
    this.releaseAwaitingClick = activation;
    this.releaseTimer = setTimeout(() => this.clearRelease(), 1000);
  }

  private clearRelease(): void {
    if (this.releaseTimer !== undefined) clearTimeout(this.releaseTimer);
    this.releaseTimer = undefined;
    this.releaseAwaitingClick = undefined;
  }

  private rotate(angle: number, instant = false): void {
    if (!this.icon) {
      this.icon = this.button.querySelector('img') ?? undefined;
      if (!this.icon) return;
      this.originalStyles = {
        rotate: this.icon.style.rotate,
        transition: this.icon.style.transition,
      };
    }
    this.icon.style.transition =
      instant || this.media?.matches ? 'none' : 'rotate 170ms cubic-bezier(0.22, 1, 0.36, 1)';
    this.icon.style.rotate = `${angle}deg`;
  }
}
