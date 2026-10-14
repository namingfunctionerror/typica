import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSettingsStore } from '../../state/app-settings.store';
import { DiceRoll, randomDiceRoll } from './dice-roll';

describe('dice roll choices', () => {
  it.each([
    { samples: [0, 0, 0, 0, 0], axis: [-1, -1, 0], turns: 2, duration: 900, face: 1 },
    { samples: [0.1, 0.9, 0.25, 0.25, 0.2], axis: [-1, 1, 0], turns: 2, duration: 950, face: 2 },
    { samples: [0.9, 0.1, 0.5, 0.5, 0.5], axis: [1, -1, 0], turns: 3, duration: 1000, face: 4 },
    {
      samples: [0.9999, 0.9999, 0.9999, 0.9999, 0.9999],
      axis: [1, 1, 0],
      turns: 4,
      duration: 1100,
      face: 6,
    },
  ])('supports a diagonal and $turns complete turns', ({ samples, ...expected }) => {
    const random = vi.fn();
    samples.forEach((sample) => random.mockReturnValueOnce(sample));
    expect(randomDiceRoll(random)).toEqual(expected);
  });

  it('assigns each face an equal sixth of the random range', () => {
    for (let face = 1; face <= 6; face++) {
      for (const fraction of [0.01, 0.5, 0.99]) {
        const random = vi.fn().mockReturnValue(0);
        [0, 0, 0, 0, (face - 1 + fraction) / 6].forEach((sample) =>
          random.mockReturnValueOnce(sample),
        );
        expect(randomDiceRoll(random).face).toBe(face);
      }
    }
  });
});

describe('DiceRoll motion lifecycle', () => {
  let fixture: ComponentFixture<DiceRoll>;
  let cube: HTMLElement;
  let spin: HTMLElement;
  let mediaDescriptor: PropertyDescriptor | undefined;
  const enabled = signal(true);
  const media = { matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() };
  let records: Array<{
    cancel: ReturnType<typeof vi.fn>;
    resolve: () => void;
    animation: Animation;
  }>;

  beforeEach(() => {
    enabled.set(true);
    media.matches = false;
    media.addEventListener.mockReset();
    media.removeEventListener.mockReset();
    mediaDescriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => media });
    TestBed.configureTestingModule({
      providers: [{ provide: AppSettingsStore, useValue: { pageTransitions: enabled } }],
    });
    fixture = TestBed.createComponent(DiceRoll);
    fixture.detectChanges();
    cube = fixture.nativeElement.querySelector('.cube');
    spin = fixture.nativeElement.querySelector('.spin');
    records = [];
    for (const element of [spin, cube]) {
      element.animate = vi.fn(() => {
        let resolve!: () => void;
        let reject!: () => void;
        const finished = new Promise<void>((done, failed) => {
          resolve = done;
          reject = failed;
        });
        const cancel = vi.fn(() => reject());
        const animation = { id: '', finished, cancel } as unknown as Animation;
        records.push({ resolve, cancel, animation });
        return animation;
      });
    }
  });
  afterEach(() => {
    fixture.destroy();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    if (mediaDescriptor) Object.defineProperty(window, 'matchMedia', mediaDescriptor);
    else Reflect.deleteProperty(window, 'matchMedia');
  });

  it('starts on five without startup motion and keeps complete spins separate from the final face pose', async () => {
    expect(spin.animate).not.toHaveBeenCalled();
    expect(cube.animate).not.toHaveBeenCalled();
    expect(cube.querySelectorAll('.face')).toHaveLength(6);
    expect(cube.querySelectorAll('[data-side="front"] circle')).toHaveLength(5);
    vi.spyOn(Math, 'random').mockReturnValue(0.25);
    fixture.componentInstance.roll();
    expect(spin.animate).toHaveBeenCalledOnce();
    expect(spin.animate).toHaveBeenCalledWith(
      [{ transform: 'rotate3d(-1, -1, 0, 0deg)' }, { transform: 'rotate3d(-1, -1, 0, 720deg)' }],
      { duration: 950, easing: 'cubic-bezier(0.16, 0.7, 0.24, 1)' },
    );
    expect(records.map((record) => record.animation.id)).toEqual(['dice-roll', 'dice-face']);
    expect(cube.style.transform).toBe('rotateX(0deg) rotateY(180deg)');
    records.forEach((record) => record.resolve());
    await Promise.resolve();
    await Promise.resolve();
    expect(records.every((record) => record.cancel.mock.calls.length === 1)).toBe(true);
    expect(cube.style.transform).toBe('rotateX(0deg) rotateY(180deg)');
    fixture.detectChanges();
    expect(fixture.nativeElement.getAttribute('data-face')).toBe('2');
  });

  it('cancels earlier rolls and ignores their delayed finish while a newer roll is active', async () => {
    fixture.componentInstance.roll();
    fixture.componentInstance.roll();
    expect(records).toHaveLength(4);
    expect(records.slice(0, 2).every((record) => record.cancel.mock.calls.length === 1)).toBe(true);
    await Promise.resolve();
    expect(records.slice(2).every((record) => record.cancel.mock.calls.length === 0)).toBe(true);
    records.slice(2).forEach((record) => record.resolve());
    await Promise.resolve();
    await Promise.resolve();
    expect(records.slice(2).every((record) => record.cancel.mock.calls.length === 1)).toBe(true);
    expect(cube.querySelectorAll('.face')).toHaveLength(6);
  });

  it('sets the final face instantly without motion and stops current motion on preference changes', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.9999);
    enabled.set(false);
    TestBed.tick();
    fixture.componentInstance.roll();
    expect(spin.animate).not.toHaveBeenCalled();
    expect(cube.style.transform).toBe('rotateX(90deg) rotateY(0deg)');
    enabled.set(true);
    TestBed.tick();
    fixture.componentInstance.roll();
    media.matches = true;
    media.addEventListener.mock.calls[0][1]();
    expect(records.every((record) => record.cancel.mock.calls.length === 1)).toBe(true);
    fixture.componentInstance.roll();
    expect(records).toHaveLength(2);
    media.matches = false;
    fixture.componentInstance.roll();
    enabled.set(false);
    TestBed.tick();
    expect(records.slice(2).every((record) => record.cancel.mock.calls.length === 1)).toBe(true);
  });

  it('cleans up running motion on destruction and works without browser animation support', () => {
    const animate = spin.animate;
    Reflect.deleteProperty(spin, 'animate');
    expect(() => fixture.componentInstance.roll()).not.toThrow();
    spin.animate = animate;
    fixture.componentInstance.roll();
    fixture.destroy();
    expect(records.every((record) => record.cancel.mock.calls.length === 1)).toBe(true);
    expect(media.removeEventListener).toHaveBeenCalledWith('change', expect.any(Function));
  });
});
