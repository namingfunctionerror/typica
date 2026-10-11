import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PullTab } from './pull-tab';

describe('PullTab', () => {
  let fixture: ComponentFixture<PullTab>;
  let button: HTMLButtonElement;
  let animationFrames: Map<number, FrameRequestCallback>;
  let nextFrame: number;

  beforeEach(() => {
    animationFrames = new Map();
    nextFrame = 0;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      animationFrames.set(++nextFrame, callback);
      return nextFrame;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation((id) => {
      animationFrames.delete(id);
    });
    fixture = TestBed.createComponent(PullTab);
    fixture.componentRef.setInput('label', 'Open keyboard');
    fixture.detectChanges();
    button = fixture.componentInstance.buttonElement();
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100, 76, 35));
    button.setPointerCapture = vi.fn();
    button.hasPointerCapture = vi.fn().mockReturnValue(true);
    button.releasePointerCapture = vi.fn();
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  function pointer(type: string, x = 130, y = 115, pointerId = 1): void {
    const event = new MouseEvent(type, {
      clientX: x,
      clientY: y,
      button: 0,
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperties(event, {
      pointerId: { value: pointerId },
      pointerType: { value: 'mouse' },
      isPrimary: { value: true },
    });
    button.dispatchEvent(event);
  }

  function click(detail = 1): void {
    button.dispatchEvent(new MouseEvent('click', { detail, bubbles: true, cancelable: true }));
  }

  function frame(time: number): void {
    const pending = [...animationFrames.values()];
    animationFrames.clear();
    pending.forEach((callback) => callback(time));
  }

  it('preserves native clicks and arrow control, exposing the attached panel accessibly', () => {
    const activate = vi.fn();
    const open = vi.fn();
    const end = vi.fn();
    fixture.componentInstance.activated.subscribe(activate);
    fixture.componentInstance.openRequested.subscribe(open);
    fixture.componentInstance.dragEnded.subscribe(end);
    fixture.componentRef.setInput('controls', 'keyboard-panel');
    fixture.componentRef.setInput('description', 'Drag upwards');
    fixture.detectChanges();

    pointer('pointerdown');
    pointer('pointerup');
    click();
    click(0);
    expect(activate).toHaveBeenCalledTimes(2);
    expect(end).toHaveBeenCalledWith(expect.objectContaining({ moved: false, distance: 0 }));
    expect(button.getAttribute('aria-controls')).toBe('keyboard-panel');
    expect(button.getAttribute('aria-description')).toBe('Drag upwards');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(open.mock.calls).toEqual([[true], [false]]);
  });

  it('captures a directional drag and suppresses only its compatibility click', () => {
    const move = vi.fn();
    const end = vi.fn();
    const activate = vi.fn();
    fixture.componentInstance.dragMoved.subscribe(move);
    fixture.componentInstance.dragEnded.subscribe(end);
    fixture.componentInstance.activated.subscribe(activate);

    pointer('pointerdown');
    pointer('pointermove', 130, 112);
    expect(move).not.toHaveBeenCalled();
    pointer('pointermove', 130, 75, 2);
    expect(move).not.toHaveBeenCalled();
    pointer('pointermove', 130, 75);
    expect(move).toHaveBeenCalledWith(expect.objectContaining({ moved: true, distance: 40 }));
    pointer('pointerup', 130, 75);
    expect(end).toHaveBeenCalledWith(expect.objectContaining({ moved: true, distance: 40 }));
    expect(button.setPointerCapture).toHaveBeenCalledWith(1);
    expect(button.releasePointerCapture).toHaveBeenCalledWith(1);
    click();
    expect(activate).not.toHaveBeenCalled();
    pointer('pointerdown');
    pointer('pointerup');
    click();
    expect(activate).toHaveBeenCalledOnce();
  });

  it('uses horizontal distance for rightward tabs and cancels an interrupted drag', () => {
    const end = vi.fn();
    const cancel = vi.fn();
    const activate = vi.fn();
    fixture.componentRef.setInput('direction', 'right');
    fixture.componentInstance.dragEnded.subscribe(end);
    fixture.componentInstance.dragCancelled.subscribe(cancel);
    fixture.componentInstance.activated.subscribe(activate);
    pointer('pointerdown');
    pointer('pointermove', 190, 115);
    pointer('pointerup', 190, 115);
    expect(end).toHaveBeenCalledWith(expect.objectContaining({ distance: 60 }));
    pointer('pointerdown');
    window.dispatchEvent(new Event('blur'));
    pointer('pointerup');
    click();
    expect(cancel).toHaveBeenCalledOnce();
    expect(end).toHaveBeenCalledOnce();
    expect(activate).not.toHaveBeenCalled();
  });

  it('holds its peek until physical hover ends, even when the tab moves away from the pointer', () => {
    const peek = vi.fn();
    fixture.componentInstance.peekChange.subscribe(peek);
    pointer('pointerenter');
    frame(0);
    frame(280);
    expect(peek).toHaveBeenLastCalledWith(1);
    vi.mocked(button.getBoundingClientRect).mockReturnValue(new DOMRect(100, 80, 76, 35));
    pointer('pointerleave');
    frame(1000);
    expect(peek).toHaveBeenLastCalledWith(1);
    const calls = peek.mock.calls.length;
    vi.mocked(button.getBoundingClientRect).mockReturnValue(new DOMRect(100, 100, 76, 35));
    pointer('pointerenter');
    frame(1200);
    expect(peek).toHaveBeenCalledTimes(calls);
    expect(animationFrames.size).toBe(0);

    pointer('pointerleave', 200, 150);
    expect(peek).toHaveBeenLastCalledWith(0);
    pointer('pointerenter');
    frame(1400);
    frame(1680);
    expect(peek).toHaveBeenLastCalledWith(1);
    expect(peek).toHaveBeenCalledTimes(calls + 2);
  });

  it('returns a peek to zero when the pointer leaves or the panel opens', () => {
    const peek = vi.fn();
    fixture.componentInstance.peekChange.subscribe(peek);
    pointer('pointerenter');
    frame(0);
    frame(280);
    pointer('pointerleave', 200, 200);
    expect(peek).toHaveBeenLastCalledWith(0);
    expect(animationFrames.size).toBe(0);
    pointer('pointerenter');
    frame(1000);
    frame(1280);
    fixture.componentRef.setInput('expanded', true);
    fixture.detectChanges();
    expect(peek).toHaveBeenLastCalledWith(0);
    expect(animationFrames.size).toBe(0);
  });

  it('never peeks when disabled and cancels a held peek on click or drag', () => {
    const peek = vi.fn();
    fixture.componentInstance.peekChange.subscribe(peek);
    fixture.componentRef.setInput('peekEnabled', false);
    fixture.detectChanges();
    pointer('pointerenter');
    frame(0);
    frame(280);
    expect(peek).not.toHaveBeenCalled();
    expect(animationFrames.size).toBe(0);

    fixture.componentRef.setInput('peekEnabled', true);
    fixture.detectChanges();
    pointer('pointerenter');
    frame(300);
    frame(580);
    expect(peek).toHaveBeenLastCalledWith(1);
    click();
    expect(peek).toHaveBeenLastCalledWith(0);

    pointer('pointerleave', 200, 200);
    pointer('pointerenter');
    frame(600);
    frame(880);
    expect(peek).toHaveBeenLastCalledWith(1);
    pointer('pointerdown');
    expect(peek).toHaveBeenLastCalledWith(0);
    expect(animationFrames.size).toBe(0);
  });
});
