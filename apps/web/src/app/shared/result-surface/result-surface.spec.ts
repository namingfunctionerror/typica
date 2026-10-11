import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ResultSurface } from './result-surface';

@Component({ imports: [ResultSurface], template: '<section appResultSurface></section>' })
class TestHost {}

describe('ResultSurface', () => {
  let fixture: ComponentFixture<TestHost>;
  let element: HTMLElement;
  let frames: Map<number, FrameRequestCallback>;
  let nextFrame: number;
  let mediaDescriptor: PropertyDescriptor | undefined;
  let reducedMotion: EventTarget & { matches: boolean };
  let hoverPointer: EventTarget & { matches: boolean };

  beforeEach(() => {
    frames = new Map();
    nextFrame = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      frames.set(++nextFrame, callback);
      return nextFrame;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      frames.delete(id);
    });
    reducedMotion = Object.assign(new EventTarget(), { matches: false });
    hoverPointer = Object.assign(new EventTarget(), { matches: true });
    mediaDescriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(window, 'matchMedia', {
      value: (query: string) => (query.includes('reduced-motion') ? reducedMotion : hoverPointer),
      configurable: true,
    });
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
    element = fixture.nativeElement.querySelector('section');
    vi.spyOn(element, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 400, 200));
  });

  afterEach(() => {
    fixture.destroy();
    if (mediaDescriptor) Object.defineProperty(window, 'matchMedia', mediaDescriptor);
    else Reflect.deleteProperty(window, 'matchMedia');
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  function pointer(type = 'pointermove', x = 400, y = 150, pointerType = 'mouse'): void {
    const event = new MouseEvent(type, { clientX: x, clientY: y });
    Object.defineProperties(event, {
      pointerType: { value: pointerType },
      isPrimary: { value: true },
    });
    element.dispatchEvent(event);
  }

  function frame(): void {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((callback) => callback(0));
  }

  function expectStatic(): void {
    expect(element.classList.contains('result-surface-active')).toBe(false);
    expect(element.style.getPropertyValue('--result-pointer-x')).toBe('');
    expect(element.style.getPropertyValue('--result-shadow-x')).toBe('');
    expect(element.style.getPropertyValue('--result-rotate-x')).toBe('');
    expect(element.style.getPropertyValue('--result-rotate-y')).toBe('');
    expect(frames.size).toBe(0);
  }

  it('uses the latest pointer position once per frame and does no idle work', () => {
    pointer('pointerenter', 100, 100);
    pointer();
    expect(frames.size).toBe(1);
    frame();
    expect(element.classList.contains('result-surface-active')).toBe(true);
    expect(element.style.getPropertyValue('--result-pointer-x')).toBe('75.00%');
    expect(element.style.getPropertyValue('--result-pointer-y')).toBe('25.00%');
    expect(element.style.getPropertyValue('--result-shadow-x')).toBe('-9.00px');
    expect(element.style.getPropertyValue('--result-shadow-y')).toBe('4.50px');
    expect(element.style.getPropertyValue('--result-rotate-x')).toBe('1.00deg');
    expect(element.style.getPropertyValue('--result-rotate-y')).toBe('1.00deg');
    expect(frames.size).toBe(0);
  });

  it.each(['pointerleave', 'pointercancel', 'close', 'blur', 'scroll', 'resize'])(
    'clears the surface and pending work on %s',
    (event) => {
      pointer();
      frame();
      pointer();
      (['blur', 'scroll', 'resize'].includes(event) ? window : element).dispatchEvent(
        new Event(event),
      );
      expectStatic();
    },
  );

  it.each([
    { x: 200, y: 150, rotateX: 1, rotateY: -1, shadowX: 9, shadowY: 4.5 },
    { x: 400, y: 150, rotateX: 1, rotateY: 1, shadowX: -9, shadowY: 4.5 },
    { x: 200, y: 250, rotateX: -1, rotateY: -1, shadowX: 9, shadowY: -4.5 },
    { x: 400, y: 250, rotateX: -1, rotateY: 1, shadowX: -9, shadowY: -4.5 },
    { x: 300, y: 200, rotateX: 0, rotateY: 0, shadowX: 0, shadowY: 0 },
  ])('presses toward $x/$y and casts its shadow through the opposite side', (expected) => {
    pointer('pointermove', expected.x, expected.y);
    frame();
    expect(element.style.getPropertyValue('--result-rotate-x')).toBe(
      `${expected.rotateX.toFixed(2)}deg`,
    );
    expect(element.style.getPropertyValue('--result-rotate-y')).toBe(
      `${expected.rotateY.toFixed(2)}deg`,
    );
    expect(element.style.getPropertyValue('--result-shadow-x')).toBe(
      `${expected.shadowX.toFixed(2)}px`,
    );
    expect(element.style.getPropertyValue('--result-shadow-y')).toBe(
      `${expected.shadowY.toFixed(2)}px`,
    );
  });

  it('keeps neutral geometry while tilting and resets only after leaving the stable hit area', () => {
    pointer('pointerenter', 400, 150);
    frame();
    vi.mocked(element.getBoundingClientRect).mockReturnValue(new DOMRect(120, 110, 360, 180));
    pointer('pointermove', 400, 150);
    frame();
    expect(element.getBoundingClientRect).toHaveBeenCalledOnce();
    expect(element.style.getPropertyValue('--result-pointer-x')).toBe('75.00%');
    pointer('pointerleave', 490, 150);
    expect(element.classList.contains('result-surface-active')).toBe(true);
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 510, clientY: 150 }));
    frame();
    expectStatic();
  });

  it('ignores touch, coarse pointers, and reduced motion, including live preference changes', () => {
    pointer('pointermove', 400, 150, 'touch');
    expectStatic();
    hoverPointer.matches = false;
    pointer();
    expectStatic();
    hoverPointer.matches = true;
    pointer();
    frame();
    reducedMotion.matches = true;
    reducedMotion.dispatchEvent(new Event('change'));
    expectStatic();
    pointer();
    expectStatic();
  });

  it('ignores native dialog backdrop coordinates and cleans up on destruction', () => {
    pointer('pointermove', 50, 150);
    frame();
    expectStatic();
    pointer();
    fixture.destroy();
    expectStatic();
    pointer();
    expectStatic();
  });
});
