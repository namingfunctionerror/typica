import { Directive, ElementRef, inject, input, output } from '@angular/core';

/** Opt-in light dismissal for native dialogs, without interrupting text-selection drags. */
@Directive({
  selector: 'dialog[appDialogBackdrop]',
  host: {
    '(pointerdown)': 'pointerDown($event)',
    '(pointerup)': 'pointerUp($event)',
    '(click)': 'click($event)',
    '(pointercancel)': 'reset()',
    '(keydown)': 'reset()',
    '(close)': 'reset()',
    '(window:blur)': 'reset()',
  },
})
export class DialogBackdrop {
  readonly appDialogBackdrop = input(true);
  readonly backdropDismiss = output<void>();
  private readonly element = inject<ElementRef<HTMLDialogElement>>(ElementRef);
  private pointerId: number | null = null;
  private releasedOutside = false;

  protected pointerDown(event: PointerEvent): void {
    this.reset();
    if (event.button === 0 && this.onBackdrop(event)) this.pointerId = event.pointerId;
  }

  protected pointerUp(event: PointerEvent): void {
    this.releasedOutside =
      this.pointerId !== null &&
      this.pointerId === event.pointerId &&
      event.button === 0 &&
      this.onBackdrop(event);
    this.pointerId = null;
  }

  protected click(event: MouseEvent): void {
    const shouldDismiss = this.releasedOutside && event.button === 0 && this.onBackdrop(event);
    this.reset();
    if (shouldDismiss) this.backdropDismiss.emit();
  }

  protected reset(): void {
    this.pointerId = null;
    this.releasedOutside = false;
  }

  private onBackdrop(event: MouseEvent): boolean {
    const dialog = this.element.nativeElement;
    if (!this.appDialogBackdrop() || !dialog.open || event.target !== dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      event.clientX < rect.left ||
      event.clientX > rect.right ||
      event.clientY < rect.top ||
      event.clientY > rect.bottom
    );
  }
}
