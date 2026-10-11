import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { By } from '@angular/platform-browser';
import { Brand, brandWaveTimings } from './brand';
import { AppSettingsStore } from '../../state/app-settings.store';
import { RouteService } from '../../routing/route.service';

describe('Brand wave', () => {
  let fixture: ComponentFixture<Brand>;
  const animate = vi.fn(() => ({ cancel: vi.fn(), currentTime: 0 }));
  const pageTransitions = signal(true);
  const follow = vi.fn((event: MouseEvent) => event.preventDefault());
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
    follow.mockClear();
    pageTransitions.set(true);
    TestBed.configureTestingModule({
      providers: [
        { provide: AppSettingsStore, useValue: { pageTransitions } },
        { provide: RouteService, useValue: { path: () => '/en/', follow } },
      ],
    });
  });

  function click(options: MouseEventInit = {}): void {
    fixture.debugElement
      .query(By.css('a'))
      .triggerEventHandler('click', new MouseEvent('click', { cancelable: true, ...options }));
  }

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
    click();
    vi.advanceTimersByTime(150_000);
    expect(animate).not.toHaveBeenCalled();
    expect(follow).toHaveBeenCalledTimes(1);
  });

  it('animates only six letters every 30 seconds and restarts the delay after visibility returns', () => {
    fixture = TestBed.createComponent(Brand);
    fixture.detectChanges();
    vi.advanceTimersByTime(29_999);
    expect(animate).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(animate).toHaveBeenCalledTimes(6);
    const periodicTimings = animate.mock.calls as unknown as [
      Keyframe[],
      KeyframeAnimationOptions,
    ][];
    expect(periodicTimings[1][1]).toMatchObject({ delay: 76, duration: 620 });
    expect(fixture.nativeElement.textContent.replace(/\s/g, '')).toBe('typica.alpha');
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

  it('restarts the ordinary wave on every home click, including repeated clicks', () => {
    vi.spyOn(window.performance, 'now').mockReturnValue(100);
    fixture = TestBed.createComponent(Brand);
    fixture.detectChanges();
    click();
    expect(animate).toHaveBeenCalledTimes(6);
    const clickTimings = animate.mock.calls as unknown as [Keyframe[], KeyframeAnimationOptions][];
    expect(clickTimings.map(([, timing]) => [timing.delay, timing.duration])).toEqual([
      [0, 715],
      [88, 715],
      [176, 715],
      [264, 715],
      [352, 715],
      [440, 715],
    ]);
    const firstWave = animate.mock.results.map(({ value }) => value);
    click();
    expect(animate).toHaveBeenCalledTimes(12);
    expect(firstWave.every((animation) => animation.cancel.mock.calls.length === 1)).toBe(true);
    expect(animate.mock.results.slice(6).map(({ value }) => value.currentTime)).toEqual([
      0, 0, 0, 0, 0, 0,
    ]);
    expect(follow).toHaveBeenCalledTimes(2);
    expect(follow.mock.calls.every(([event]) => event.defaultPrevented)).toBe(true);
    expect(fixture.nativeElement.querySelector('a').getAttribute('href')).toBe('/en/');
  });

  it('resumes the same wave after a page remount and ignores expired replays', () => {
    const now = vi.spyOn(window.performance, 'now').mockReturnValue(100);
    fixture = TestBed.createComponent(Brand);
    fixture.detectChanges();
    click();
    fixture.destroy();
    now.mockReturnValue(350);
    fixture = TestBed.createComponent(Brand);
    fixture.detectChanges();
    expect(animate).toHaveBeenCalledTimes(12);
    expect(animate.mock.results.slice(6).map(({ value }) => value.currentTime)).toEqual([
      250, 250, 250, 250, 250, 250,
    ]);
    fixture.destroy();
    now.mockReturnValue(1200);
    fixture = TestBed.createComponent(Brand);
    fixture.detectChanges();
    expect(animate).toHaveBeenCalledTimes(18);
    expect(animate.mock.results.slice(12).map(({ value }) => value.currentTime)).toEqual([
      1100, 1100, 1100, 1100, 1100, 1100,
    ]);
    fixture.destroy();
    now.mockReturnValue(1300);
    fixture = TestBed.createComponent(Brand);
    fixture.detectChanges();
    expect(animate).toHaveBeenCalledTimes(18);
  });

  it('keeps native modified clicks and middle clicks untouched', () => {
    fixture = TestBed.createComponent(Brand);
    fixture.detectChanges();
    for (const options of [
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true },
      { altKey: true },
      { button: 1 },
    ])
      click(options);
    expect(animate).not.toHaveBeenCalled();
    expect(follow).not.toHaveBeenCalled();
  });

  it('disables click motion with page transitions while retaining the periodic wave', () => {
    pageTransitions.set(false);
    fixture = TestBed.createComponent(Brand);
    fixture.detectChanges();
    click();
    expect(animate).not.toHaveBeenCalled();
    expect(follow).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30_000);
    expect(animate).toHaveBeenCalledTimes(6);
  });

  it('does not advance the periodic mistake cycle when the logo is clicked', () => {
    fixture = TestBed.createComponent(Brand);
    fixture.detectChanges();
    vi.advanceTimersByTime(120_000);
    click();
    expect(animate).toHaveBeenCalledTimes(30);
    vi.advanceTimersByTime(30_000);
    const mistakeWave = animate.mock.calls.slice(30) as unknown as [
      Keyframe[],
      KeyframeAnimationOptions,
    ][];
    expect(mistakeWave).toHaveLength(6);
    expect(mistakeWave[3][1].duration).toBe(1400);
    expect(mistakeWave[3][0].some(({ color }) => color === '#e2486c')).toBe(true);
  });

  it('cancels an active click wave when page transitions are switched off', () => {
    fixture = TestBed.createComponent(Brand);
    fixture.detectChanges();
    click();
    fixture.detectChanges();
    const clickWave = animate.mock.results.map(({ value }) => value);
    pageTransitions.set(false);
    fixture.detectChanges();
    expect(clickWave.every((animation) => animation.cancel.mock.calls.length === 1)).toBe(true);
    pageTransitions.set(true);
    fixture.detectChanges();
    expect(animate).toHaveBeenCalledTimes(6);
    vi.advanceTimersByTime(30_000);
    const periodicWave = animate.mock.results.slice(6).map(({ value }) => value);
    expect(periodicWave).toHaveLength(6);
    pageTransitions.set(false);
    fixture.detectChanges();
    expect(periodicWave.every((animation) => animation.cancel.mock.calls.length === 0)).toBe(true);
  });
});
