import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSettingsStore } from '../../state/app-settings.store';
import { FlagFade } from './flag-fade';

@Component({ imports: [FlagFade], template: '<img [appFlagFade]="source()" alt="" />' })
class TestHost {
  readonly source = signal('icons/flags/us.svg');
}

describe('FlagFade', () => {
  let fixture: ComponentFixture<TestHost>;
  let image: HTMLImageElement;
  let media: EventTarget & { matches: boolean };
  let mediaDescriptor: PropertyDescriptor | undefined;
  let animateDescriptor: PropertyDescriptor | undefined;
  let animations: Array<{
    frames: Keyframe[];
    options: KeyframeAnimationOptions;
    resolve: () => void;
    cancel: ReturnType<typeof vi.fn>;
  }>;
  const enabled = signal(true);

  beforeEach(() => {
    enabled.set(true);
    animations = [];
    media = Object.assign(new EventTarget(), { matches: false });
    mediaDescriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    animateDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => media });
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      configurable: true,
      value: vi.fn((frames: Keyframe[], options: KeyframeAnimationOptions) => {
        let resolve!: () => void;
        let reject!: () => void;
        const finished = new Promise<void>((done, fail) => {
          resolve = done;
          reject = fail;
        });
        const cancel = vi.fn(reject);
        animations.push({ frames, options, resolve, cancel });
        return { finished, cancel };
      }),
    });
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    TestBed.configureTestingModule({
      providers: [{ provide: AppSettingsStore, useValue: { pageTransitions: enabled } }],
    });
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
    image = fixture.nativeElement.querySelector('img');
  });

  afterEach(() => {
    fixture.destroy();
    for (const [object, property, descriptor] of [
      [window, 'matchMedia', mediaDescriptor],
      [HTMLElement.prototype, 'animate', animateDescriptor],
    ] as const) {
      if (descriptor) Object.defineProperty(object, property, descriptor);
      else Reflect.deleteProperty(object, property);
    }
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  function change(source: string): void {
    fixture.componentInstance.source.set(source);
    fixture.detectChanges();
  }

  async function finish(index: number): Promise<void> {
    animations[index].resolve();
    await Promise.resolve();
  }

  it('renders the initial flag immediately and only swaps the source after fading the old flag out', async () => {
    expect(image.getAttribute('src')).toBe('icons/flags/us.svg');
    expect(animations).toHaveLength(0);
    change('icons/flags/de.svg');
    expect(image.getAttribute('src')).toBe('icons/flags/us.svg');
    expect(animations[0].frames.at(-1)).toEqual({ opacity: 0 });
    expect(animations[0].options.duration).toBe(160);
    await finish(0);
    expect(image.getAttribute('src')).toBe('icons/flags/de.svg');
    expect(animations[1].frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(animations[1].options.duration).toBe(180);
    await finish(1);
    expect(animations[1].cancel).toHaveBeenCalledOnce();
    expect(image.style.opacity).toBe('');
  });

  it('keeps the latest accepted flag when a cancelled fade finishes late', async () => {
    change('icons/flags/de.svg');
    change('icons/flags/fr.svg');
    expect(animations[0].cancel).toHaveBeenCalledOnce();
    await finish(0);
    expect(image.getAttribute('src')).toBe('icons/flags/us.svg');
    await finish(1);
    expect(image.getAttribute('src')).toBe('icons/flags/fr.svg');
    expect(animations).toHaveLength(3);
    await finish(2);
    expect(image.getAttribute('src')).toBe('icons/flags/fr.svg');
  });

  it('resumes a rapid change from its current opacity and restores a requested visible flag immediately', async () => {
    change('icons/flags/de.svg');
    await finish(0);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ opacity: '0.4' } as CSSStyleDeclaration);
    change('icons/flags/fr.svg');
    expect(animations[2].frames[0]).toEqual({ opacity: '0.4' });
    change('icons/flags/de.svg');
    expect(animations[2].cancel).toHaveBeenCalledOnce();
    expect(image.getAttribute('src')).toBe('icons/flags/de.svg');
    await finish(2);
    expect(image.getAttribute('src')).toBe('icons/flags/de.svg');
  });

  it.each(['setting', 'reduced-motion', 'hidden'])(
    'settles immediately when %s disables motion during a fade',
    async (preference) => {
      change('icons/flags/de.svg');
      if (preference === 'setting') {
        enabled.set(false);
        fixture.detectChanges();
      } else if (preference === 'reduced-motion') {
        media.matches = true;
        media.dispatchEvent(new Event('change'));
      } else {
        vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
        document.dispatchEvent(new Event('visibilitychange'));
      }
      expect(image.getAttribute('src')).toBe('icons/flags/de.svg');
      expect(animations[0].cancel).toHaveBeenCalledOnce();
      await finish(0);
      change('icons/flags/fr.svg');
      expect(image.getAttribute('src')).toBe('icons/flags/fr.svg');
      expect(animations).toHaveLength(1);
    },
  );

  it('falls back to the new flag when animation is unsupported or fails', async () => {
    vi.mocked(image.animate).mockImplementationOnce(() => {
      throw new Error('Animation unavailable');
    });
    change('icons/flags/de.svg');
    expect(image.getAttribute('src')).toBe('icons/flags/de.svg');
    Object.defineProperty(image, 'animate', { configurable: true, value: undefined });
    change('icons/flags/fr.svg');
    expect(image.getAttribute('src')).toBe('icons/flags/fr.svg');
    await Promise.resolve();
    expect(animations).toHaveLength(0);
  });

  it('cleans up on destruction without a late source change', async () => {
    change('icons/flags/de.svg');
    fixture.destroy();
    expect(animations[0].cancel).toHaveBeenCalledOnce();
    await finish(0);
    expect(image.getAttribute('src')).toBe('icons/flags/us.svg');
  });
});
