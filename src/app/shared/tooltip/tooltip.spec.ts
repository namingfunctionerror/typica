import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Tooltip } from './tooltip';

@Component({
  imports: [Tooltip],
  template:
    '<dialog open><button [appTooltip]="text()" aria-describedby="existing">Help</button></dialog>',
})
class TestHost {
  readonly text = signal('Helpful text');
}

describe('Tooltip', () => {
  let fixture: ComponentFixture<TestHost>;
  let button: HTMLButtonElement;
  const showPopover = vi.fn();
  const hidePopover = vi.fn();
  let showDescriptor: PropertyDescriptor | undefined;
  let hideDescriptor: PropertyDescriptor | undefined;

  beforeEach(() => {
    vi.useFakeTimers();
    showDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'showPopover');
    hideDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'hidePopover');
    Object.defineProperties(HTMLElement.prototype, {
      showPopover: { value: showPopover, configurable: true },
      hidePopover: { value: hidePopover, configurable: true },
    });
    showPopover.mockClear();
    hidePopover.mockClear();
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
    button = fixture.nativeElement.querySelector('button');
  });

  afterEach(() => {
    fixture.destroy();
    if (showDescriptor) Object.defineProperty(HTMLElement.prototype, 'showPopover', showDescriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, 'showPopover');
    if (hideDescriptor) Object.defineProperty(HTMLElement.prototype, 'hidePopover', hideDescriptor);
    else Reflect.deleteProperty(HTMLElement.prototype, 'hidePopover');
    vi.restoreAllMocks();
    vi.useRealTimers();
    TestBed.resetTestingModule();
  });

  const enter = () => button.dispatchEvent(new Event('pointerenter'));
  const overlay = () =>
    fixture.nativeElement.querySelector('[role="tooltip"]') as HTMLElement | null;

  it('waits for hover, uses a modal-safe popover and preserves existing descriptions', () => {
    enter();
    vi.advanceTimersByTime(449);
    expect(overlay()).toBeNull();
    vi.advanceTimersByTime(1);
    expect(overlay()?.textContent).toBe('Helpful text');
    expect(overlay()?.parentElement?.tagName).toBe('DIALOG');
    expect(overlay()?.getAttribute('popover')).toBe('manual');
    expect(showPopover).toHaveBeenCalledOnce();
    expect(button.getAttribute('aria-describedby')).toBe(`existing ${overlay()?.id}`);
    const event = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    button.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(overlay()).toBeNull();
    expect(button.getAttribute('aria-describedby')).toBe('existing');
    expect(hidePopover).toHaveBeenCalledOnce();
  });

  it('shows on keyboard focus, updates translated text and cleans up on destruction', () => {
    vi.spyOn(button, 'matches').mockReturnValue(true);
    button.dispatchEvent(new FocusEvent('focus'));
    expect(overlay()?.textContent).toBe('Helpful text');
    fixture.componentInstance.text.set('Подсказка');
    fixture.detectChanges();
    expect(overlay()?.textContent).toBe('Подсказка');
    const element = overlay();
    fixture.destroy();
    expect(element?.isConnected).toBe(false);
    expect(button.getAttribute('aria-describedby')).toBe('existing');
    vi.advanceTimersByTime(1000);
    expect(showPopover).toHaveBeenCalledOnce();
  });

  it('lets the pointer enter the overlay without dismissing it', () => {
    enter();
    vi.advanceTimersByTime(450);
    button.dispatchEvent(new Event('pointerleave'));
    overlay()?.dispatchEvent(new Event('pointerenter'));
    vi.advanceTimersByTime(150);
    expect(overlay()).not.toBeNull();
    overlay()?.dispatchEvent(new Event('pointerleave'));
    vi.advanceTimersByTime(100);
    expect(overlay()).toBeNull();
  });

  it('flips below a trigger near the top and clamps to the viewport', () => {
    const bounds = (left: number, top: number, width: number, height: number): DOMRect => ({
      left,
      top,
      width,
      height,
      right: left + width,
      bottom: top + height,
      x: left,
      y: top,
      toJSON: () => ({}),
    });
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(320);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(480);
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(bounds(280, 8, 32, 32));
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(bounds(0, 0, 200, 36));
    enter();
    vi.advanceTimersByTime(450);
    expect(overlay()?.style.left).toBe('112px');
    expect(overlay()?.style.top).toBe('48px');
  });

  it('cancels pending hover before destruction or early pointer exit', () => {
    enter();
    vi.advanceTimersByTime(300);
    button.dispatchEvent(new Event('pointerleave'));
    vi.advanceTimersByTime(450);
    expect(overlay()).toBeNull();
    expect(showPopover).not.toHaveBeenCalled();
    enter();
    fixture.destroy();
    vi.advanceTimersByTime(450);
    expect(showPopover).not.toHaveBeenCalled();
  });
});
