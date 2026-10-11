import { DestroyRef, Directive, ElementRef, effect, inject, input } from '@angular/core';
import { AppSettingsStore } from '../../state/app-settings.store';

/** Owns the image source so accepted language changes can fade between flags. */
@Directive({ selector: 'img[appFlagFade]' })
export class FlagFade {
  readonly source = input.required<string>({ alias: 'appFlagFade' });

  private readonly image = inject<ElementRef<HTMLImageElement>>(ElementRef).nativeElement;
  private readonly settings = inject(AppSettingsStore);
  private readonly view = this.image.ownerDocument.defaultView;
  private readonly media = this.view?.matchMedia?.('(prefers-reduced-motion: reduce)');
  private requested: string | undefined;
  private animation: Animation | undefined;
  private version = 0;

  constructor() {
    effect(() => {
      const source = this.source();
      const enabled = this.settings.pageTransitions();
      const initial = this.requested === undefined;
      const changed = this.requested !== source;
      this.requested = source;
      if (
        initial ||
        !enabled ||
        this.media?.matches ||
        this.image.ownerDocument.hidden ||
        typeof this.image.animate !== 'function'
      )
        this.show(source);
      else if (changed) void this.fade(source);
    });
    const settle = () => {
      if (this.requested !== undefined && (this.media?.matches || this.image.ownerDocument.hidden))
        this.show(this.requested);
    };
    this.media?.addEventListener('change', settle);
    this.image.ownerDocument.addEventListener('visibilitychange', settle);
    inject(DestroyRef).onDestroy(() => {
      this.cancel();
      this.media?.removeEventListener('change', settle);
      this.image.ownerDocument.removeEventListener('visibilitychange', settle);
    });
  }

  private show(source: string): void {
    this.cancel();
    this.image.setAttribute('src', source);
  }

  private cancel(): number {
    this.version++;
    this.animation?.cancel();
    this.animation = undefined;
    return this.version;
  }

  private async fade(source: string): Promise<void> {
    if (this.image.getAttribute('src') === source) return this.show(source);
    const opacity = this.view?.getComputedStyle(this.image).opacity || '1';
    const version = this.cancel();
    const options = { easing: 'ease-in-out', fill: 'both' as const };
    try {
      this.animation = this.image.animate([{ opacity }, { opacity: 0 }], {
        ...options,
        duration: 160,
      });
      await this.animation.finished;
      if (version !== this.version) return;
      this.image.setAttribute('src', source);
      this.animation.cancel();
      this.animation = this.image.animate([{ opacity: 0 }, { opacity: 1 }], {
        ...options,
        duration: 180,
      });
      await this.animation.finished;
      if (version === this.version) this.cancel();
    } catch {
      if (version === this.version) this.show(source);
    }
  }
}
