import { DOCUMENT, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSettingsStore } from '../../state/app-settings.store';
import { NavigationMotion } from './navigation-motion.service';

describe('NavigationMotion across route renders', () => {
  const enabled = signal(true);
  let now = 0;
  let preferenceChanged: () => void;
  const media = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  beforeEach(() => {
    now = 0;
    enabled.set(true);
    media.matches = false;
    media.addEventListener.mockImplementation((_event, callback) => {
      preferenceChanged = callback;
    });
    TestBed.configureTestingModule({
      providers: [
        { provide: AppSettingsStore, useValue: { pageTransitions: enabled } },
        {
          provide: DOCUMENT,
          useValue: { defaultView: { performance: { now: () => now }, matchMedia: () => media } },
        },
      ],
    });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.clearAllMocks();
  });

  function rail() {
    const host = document.createElement('nav');
    for (const part of [
      'practice',
      'stopwatch-cap',
      'stopwatch-hand',
      'history-ring',
      'gear',
      'theme-moon',
      'theme-sun',
    ]) {
      const element = document.createElement('span');
      element.dataset['navMotion'] = part;
      element.animate = vi.fn(
        () => ({ id: '', currentTime: null, cancel: vi.fn() }) as unknown as Animation,
      );
      host.append(element);
    }
    return host;
  }

  it('holds the cap until release and starts only the hand on activation across remounts', () => {
    const motion = TestBed.inject(NavigationMotion);
    motion.pressStopwatch();
    now = 1000;
    const heldHost = rail();
    const held = motion.attach(heldHost);
    expect(held.map((animation) => animation.id)).toEqual(['nav-stopwatch-cap']);
    expect(
      heldHost.querySelector('[data-nav-motion="stopwatch-cap"]')!.animate,
    ).toHaveBeenCalledWith(
      [{ transform: 'translateY(0px)' }, { transform: 'translateY(2.2px)' }],
      expect.objectContaining({ duration: 170, fill: 'forwards' }),
    );
    motion.releaseStopwatch();
    motion.play('timed');
    expect(motion.attach(rail()).map((animation) => animation.id)).toEqual([
      'nav-stopwatch-cap',
      'nav-stopwatch-hand',
    ]);
    now = 1260;
    const replacement = rail();
    const resumed = motion.attach(replacement);
    expect(resumed).toHaveLength(1);
    expect(resumed[0]).toMatchObject({ id: 'nav-stopwatch-hand', currentTime: 260 });
    expect(
      replacement.querySelector('[data-nav-motion="stopwatch-hand"]')!.animate,
    ).toHaveBeenCalledWith(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
      expect.objectContaining({ duration: 575, delay: 0 }),
    );
    now = 1576;
    expect(motion.attach(rail())).toEqual([]);
  });

  it('canceling a press releases the cap without starting the hand', () => {
    const motion = TestBed.inject(NavigationMotion);
    motion.pressStopwatch();
    now = 40;
    motion.releaseStopwatch();
    expect(motion.attach(rail()).map((animation) => animation.id)).toEqual(['nav-stopwatch-cap']);
    now = 231;
    expect(motion.attach(rail())).toEqual([]);
    motion.releaseStopwatch();
    expect(motion.attach(rail())).toEqual([]);
  });

  it('reverses a quick release and re-press from the interpolated pose without snapping', () => {
    const motion = TestBed.inject(NavigationMotion);
    const capFrames = () => {
      const host = rail();
      motion.attach(host);
      const animation = vi.mocked(host.querySelector('[data-nav-motion="stopwatch-cap"]')!.animate);
      return animation.mock.calls[0];
    };
    const y = (frame: Keyframe) =>
      Number(String(frame['transform']).match(/translateY\(([-.\d]+)px\)/)![1]);
    motion.pressStopwatch();
    now = 85; // Halfway through the down motion: cubic ease-out has travelled 87.5%.
    motion.releaseStopwatch();
    const release = capFrames();
    expect(y((release[0] as Keyframe[])[0])).toBeCloseTo(1.925, 6);
    expect(y((release[0] as Keyframe[])[1])).toBe(0);
    expect(release[1]).toMatchObject({ duration: 190, fill: 'none' });
    now = 180; // Halfway back up, before the cap has returned to its resting pose.
    motion.pressStopwatch();
    const pressedAgain = capFrames();
    expect(y((pressedAgain[0] as Keyframe[])[0])).toBeCloseTo(0.240625, 6);
    expect(y((pressedAgain[0] as Keyframe[])[1])).toBe(2.2);
    expect(pressedAgain[1]).toMatchObject({ duration: 170, fill: 'forwards' });
  });

  it('repeated clicks restart the requested icon while other recent gestures continue', () => {
    const motion = TestBed.inject(NavigationMotion);
    motion.play('history');
    now = 150;
    motion.play('settings');
    now = 180;
    motion.play('history');
    const host = rail();
    expect(motion.attach(host).map((animation) => [animation.id, animation.currentTime])).toEqual([
      ['nav-history-ring', 0],
      ['nav-gear', 30],
    ]);
    expect(host.querySelector('[data-nav-motion="gear"]')!.animate).toHaveBeenCalledWith(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(45deg)' }],
      expect.objectContaining({ duration: 370 }),
    );
    now = 200;
    motion.closeSettings();
    const closing = rail();
    motion.attach(closing);
    expect(closing.querySelector('[data-nav-motion="gear"]')!.animate).toHaveBeenCalledWith(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-45deg)' }],
      expect.objectContaining({ duration: 370 }),
    );
  });

  it('disabling navigation motion clears runs so re-enabling cannot replay them', () => {
    const motion = TestBed.inject(NavigationMotion);
    motion.pressStopwatch();
    enabled.set(false);
    TestBed.tick();
    expect(motion.attach(rail())).toEqual([]);
    enabled.set(true);
    TestBed.tick();
    expect(motion.attach(rail())).toEqual([]);
    motion.play('theme', 'dark');
    expect(motion.attach(rail())).toHaveLength(2);
    media.matches = true;
    preferenceChanged();
    TestBed.tick();
    expect(motion.attach(rail())).toEqual([]);
    motion.play('timed');
    media.matches = false;
    preferenceChanged();
    TestBed.tick();
    expect(motion.attach(rail())).toEqual([]);
  });
});
