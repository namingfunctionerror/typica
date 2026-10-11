import {
  AfterViewInit,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { Keyboard } from '../../../../shared/keyboard/keyboard';
import { DialogBackdrop } from '../../../../shared/dialog-backdrop/dialog-backdrop';
import { AppSettingsStore } from '../../../../state/app-settings.store';
import { KeyboardLayoutStore } from '../../../../state/keyboard-layout.store';
import type { KeyboardPlatform } from '../../../../state/keyboard-platform';

@Component({
  selector: 'app-keyboard-preview-dialog',
  imports: [TranslatePipe, Keyboard, DialogBackdrop],
  template: `
    <dialog
      #dialog
      aria-labelledby="keyboard-preview-title"
      [appDialogBackdrop]="true"
      (backdropDismiss)="close()"
      (cancel)="cancel($event)"
      (keydown)="keepFocus($event)"
      (close)="closed.emit()"
    >
      <div #surface class="dialog-surface" aria-hidden="true"></div>
      <header #header>
        <div>
          <h2 id="keyboard-preview-title">
            {{ 'settings.keyboardPlatforms.' + platform() | translate }}
          </h2>
          <p>{{ layout.language().toUpperCase() }} · {{ layout.layoutName() }}</p>
        </div>
        <button
          type="button"
          (click)="close()"
          [attr.aria-label]="'settings.keyboardClose' | translate"
          autofocus
        >
          ×
        </button>
      </header>
      <div #preview class="expanded-preview">
        <app-keyboard
          [platform]="platform()"
          [language]="layout.language()"
          [layout]="layout.layout()"
          [colorMode]="settings.keyboardColorMode()"
          [showFunctionRow]="false"
          [enableGuidance]="false"
        />
      </div>
    </dialog>
  `,
  styleUrl: './keyboard-preview-dialog.scss',
})
export class KeyboardPreviewDialog implements AfterViewInit {
  readonly platform = input.required<KeyboardPlatform>();
  readonly source = input.required<HTMLElement>();
  readonly closed = output<void>();
  protected readonly settings = inject(AppSettingsStore);
  protected readonly layout = inject(KeyboardLayoutStore);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly preview = viewChild.required<ElementRef<HTMLElement>>('preview');
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly header = viewChild.required<ElementRef<HTMLElement>>('header');
  private readonly animations = new Set<Animation>();
  private closing = false;
  private destroyed = false;
  private opener?: HTMLElement;
  private sourceVisibility = '';

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.cancelAnimations();
      this.source().style.visibility = this.sourceVisibility;
      this.opener?.focus({ preventScroll: true });
    });
  }

  ngAfterViewInit(): void {
    const dialog = this.dialog().nativeElement;
    this.opener = dialog.ownerDocument.activeElement as HTMLElement;
    this.sourceVisibility = this.source().style.visibility;
    this.source().style.visibility = 'hidden';
    dialog.showModal();
    void this.openSequence();
  }

  protected cancel(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.close();
  }

  protected keepFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;
    event.preventDefault();
    event.stopPropagation();
    this.dialog().nativeElement.querySelector('button')?.focus();
  }

  protected close(): void {
    if (this.closing) return;
    this.closing = true;
    // Freeze an interrupted expansion/fade before reversing, without a jump to
    // the full-sized keyboard or a flash of the surrounding dialog.
    const window = this.dialog().nativeElement.ownerDocument.defaultView;
    for (const element of [
      this.preview().nativeElement,
      this.surface().nativeElement,
      this.header().nativeElement,
    ]) {
      const style = window?.getComputedStyle(element);
      if (element === this.preview().nativeElement)
        element.style.transform = style?.transform ?? 'none';
      else element.style.opacity = style?.opacity ?? '0';
    }
    this.cancelAnimations();
    void this.closeSequence();
  }

  private finishClose(): void {
    if (this.destroyed) return;
    this.dialog().nativeElement.close();
  }

  private reducedMotion(): boolean {
    return (
      this.dialog().nativeElement.ownerDocument.defaultView?.matchMedia?.(
        '(prefers-reduced-motion: reduce)',
      )?.matches ?? true
    );
  }

  private async openSequence(): Promise<void> {
    this.phase('expanding');
    await this.animateKeyboard(false);
    if (this.closing || this.destroyed) return;
    this.phase('framing');
    await this.animateChrome(true);
    if (!this.closing && !this.destroyed) this.phase('open');
  }

  private async closeSequence(): Promise<void> {
    this.phase('unframing');
    await this.animateChrome(false);
    if (this.destroyed) return;
    this.phase('collapsing');
    await this.animateKeyboard(true);
    this.finishClose();
  }

  private phase(value: string): void {
    this.dialog().nativeElement.dataset['phase'] = value;
  }

  private cancelAnimations(): void {
    for (const animation of this.animations) animation.cancel();
    this.animations.clear();
  }

  private async animate(
    element: HTMLElement,
    keyframes: Keyframe[],
    duration: number,
  ): Promise<void> {
    if (this.reducedMotion() || !element.animate) {
      Object.assign(element.style, keyframes.at(-1));
      return;
    }
    const animation = element.animate(keyframes, {
      duration,
      easing: 'cubic-bezier(.2,.8,.2,1)',
      fill: 'forwards',
    });
    this.animations.add(animation);
    try {
      await animation.finished;
      Object.assign(element.style, keyframes.at(-1));
    } catch {
      // A close or destruction cancelled the current sequence.
    } finally {
      animation.cancel();
      this.animations.delete(animation);
    }
  }

  private async animateChrome(visible: boolean): Promise<void> {
    const dialog = this.dialog().nativeElement;
    dialog.classList.toggle('framed', visible);
    const window = dialog.ownerDocument.defaultView;
    await Promise.all(
      [this.surface().nativeElement, this.header().nativeElement].map((element) => {
        const opacity = window?.getComputedStyle(element).opacity ?? '0';
        const target = visible ? '1' : '0';
        if (opacity === target) return Promise.resolve();
        return this.animate(element, [{ opacity }, { opacity: target }], 160);
      }),
    );
  }

  private async animateKeyboard(reverse: boolean): Promise<void> {
    const element = this.preview().nativeElement;
    const currentTransform = element.style.transform || 'none';
    // Measure the final box independently of a partially completed expansion.
    element.style.transform = 'none';
    const from = this.source().getBoundingClientRect();
    const to = element.getBoundingClientRect();
    element.style.transform = currentTransform;
    if (!from.width || !to.width) return;
    const thumbnail = {
      transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})`,
    };
    await this.animate(
      element,
      reverse ? [{ transform: currentTransform }, thumbnail] : [thumbnail, { transform: 'none' }],
      reverse ? 200 : 300,
    );
  }
}
