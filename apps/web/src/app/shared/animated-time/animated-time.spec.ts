import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnimatedTime } from './animated-time';

describe('AnimatedTime', () => {
  let fixture: ComponentFixture<AnimatedTime>;
  const animate = vi.fn(() => ({ cancel: vi.fn() }));
  let animateDescriptor: PropertyDescriptor | undefined;
  let mediaDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    animateDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate');
    mediaDescriptor = Object.getOwnPropertyDescriptor(window, 'matchMedia');
    Object.defineProperty(HTMLElement.prototype, 'animate', {
      value: animate,
      configurable: true,
    });
    Object.defineProperty(window, 'matchMedia', {
      value: () => ({ matches: false }),
      configurable: true,
    });
    animate.mockClear();
    fixture = TestBed.createComponent(AnimatedTime);
    fixture.componentRef.setInput('value', '00:05');
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    if (animateDescriptor)
      Object.defineProperty(HTMLElement.prototype, 'animate', animateDescriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, 'animate');
    if (mediaDescriptor) Object.defineProperty(window, 'matchMedia', mediaDescriptor);
    else Reflect.deleteProperty(window, 'matchMedia');
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  function render(value: string, revision?: number): void {
    fixture.componentRef.setInput('value', value);
    if (revision !== undefined) fixture.componentRef.setInput('recoveryRevision', revision);
    fixture.detectChanges();
    fixture.detectChanges();
  }

  function recovering(): boolean {
    return fixture.nativeElement.classList.contains('recovering');
  }

  it('uses the same digit animation for a recovered second and a normal tick', () => {
    expect(animate).not.toHaveBeenCalled();
    render('00:06');
    expect(animate).toHaveBeenCalledTimes(1);
    expect(recovering()).toBe(false);
    const tick = animate.mock.calls[0];

    render('00:02', 1);
    expect(animate).toHaveBeenCalledTimes(2);
    expect(animate.mock.calls[1]).toEqual(tick);
    expect(recovering()).toBe(true);
    expect(fixture.nativeElement.getAttribute('aria-label')).toBe('00:02');
  });

  it('briefly highlights sub-second recoveries and keeps the feedback through normal ticks', () => {
    render('00:05', 1);
    expect(animate).not.toHaveBeenCalled();
    expect(recovering()).toBe(true);
    vi.advanceTimersByTime(200);
    render('00:06');
    expect(recovering()).toBe(true);
    vi.advanceTimersByTime(220);
    fixture.detectChanges();
    expect(recovering()).toBe(false);
  });

  it('restarts the feedback for another recovery and clears it on reset', () => {
    render('00:05', 1);
    vi.advanceTimersByTime(300);
    render('00:05', 2);
    vi.advanceTimersByTime(200);
    fixture.detectChanges();
    expect(recovering()).toBe(true);
    render('00:00', 0);
    expect(recovering()).toBe(false);
  });

  it('keeps recovery feedback without digit motion when reduced motion is preferred', () => {
    Object.defineProperty(window, 'matchMedia', {
      value: () => ({ matches: true }),
      configurable: true,
    });
    render('00:02', 1);
    expect(animate).not.toHaveBeenCalled();
    expect(recovering()).toBe(true);
  });

  it('animates final-character recovery while suppressing unrelated stopped clock changes', () => {
    render('00:06');
    const tick = animate.mock.calls[0];
    fixture.componentRef.setInput('animate', false);
    render('00:02', 1);
    expect(animate).toHaveBeenCalledTimes(2);
    expect(animate.mock.calls[1]).toEqual(tick);
    expect(recovering()).toBe(true);

    render('00:00');
    expect(animate).toHaveBeenCalledTimes(2);
  });
});
