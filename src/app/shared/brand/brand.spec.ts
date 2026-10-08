import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Brand, brandWaveTimings } from './brand';

describe('Brand wave', () => {
  let fixture: ComponentFixture<Brand>;
  const animate = vi.fn(() => ({ cancel: vi.fn() }));
  let animateDescriptor: PropertyDescriptor | undefined;
  let mediaDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    animateDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
    mediaDescriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      value: animate,
      configurable: true,
    });
    animate.mockClear();
  });

  afterEach(() => {
    fixture?.destroy();
    if (animateDescriptor)
      Object.defineProperty(HTMLElement.prototype, 'animate', animateDescriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
    if (mediaDescriptor) Object.defineProperty(window, 'matchMedia', mediaDescriptor);
    else Reflect.deleteProperty(window, 'matchMedia');
    vi.restoreAllMocks();
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  it('adds one extended red i and delays the remaining letters every fifth cycle', () => {
    for (const cycle of [1, 2, 3, 4, 6, 9]) {
      expect(brandWaveTimings(cycle).filter((letter) => letter.mistake)).toEqual([]);
    }
    for (const cycle of [5, 10]) {
      const letters = brandWaveTimings(cycle);
      expect(letters).toHaveLength(6);
      expect(letters.flatMap((letter, index) => (letter.mistake ? [index] : []))).toEqual([3]);
      expect(letters[3].duration).toBe(1400);
      expect(letters[4].delay).toBeGreaterThan(letters[3].delay + letters[3].duration);
    }
  });

  it('does not schedule decorative motion when reduced motion is preferred', () => {
    Object.defineProperty(window, 'matchMedia', {
      value: () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
      configurable: true,
    });
    fixture = TestBed.createComponent(Brand);
    fixture.detectChanges();
    vi.advanceTimersByTime(150_000);
    expect(animate).not.toHaveBeenCalled();
  });

  it('animates only six letters every 30 seconds and restarts the delay after visibility returns', () => {
    fixture = TestBed.createComponent(Brand);
    fixture.detectChanges();
    vi.advanceTimersByTime(29_999);
    expect(animate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(animate).toHaveBeenCalledTimes(6);
    expect(fixture.nativeElement.textContent.replace(/\s/g, '')).toBe('typica.');
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(90_000);
    expect(animate).toHaveBeenCalledTimes(6);
    vi.spyOn(document, 'hidden', 'get').mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(30_000);
    expect(animate).toHaveBeenCalledTimes(12);
    fixture.destroy();
    vi.advanceTimersByTime(30_000);
    expect(animate).toHaveBeenCalledTimes(12);
  });
});
