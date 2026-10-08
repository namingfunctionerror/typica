import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RestartMotion } from './restart-motion';

@Component({
  imports: [RestartMotion],
  template: '<button appRestartMotion (click)="count = count + 1"><img alt="" /></button>',
})
class TestHost {
  count = 0;
}

describe('RestartMotion', () => {
  let fixture: ComponentFixture<TestHost>;
  let button: HTMLButtonElement;
  let icon: HTMLImageElement;

  beforeEach(() => {
    fixture = TestBed.createComponent(TestHost);
    fixture.detectChanges();
    button = fixture.nativeElement.querySelector('button');
    icon = button.querySelector('img')!;
  });

  afterEach(() => {
    fixture.destroy();
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  const pointer = (type: string) => {
    const event = new MouseEvent(type, { button: 0, bubbles: true, cancelable: true });
    Object.defineProperty(event, 'pointerId', { value: 1 });
    button.dispatchEvent(event);
  };
  const key = (type: string, value: string) => {
    button.dispatchEvent(new KeyboardEvent(type, { key: value, bubbles: true, cancelable: true }));
  };

  it('splits pointer rotation between hold and release without duplicating the click rotation', () => {
    pointer('pointerdown');
    expect(icon.style.rotate).toBe('-180deg');
    expect(button.classList.contains('is-pressed')).toBe(true);
    expect(fixture.componentInstance.count).toBe(0);
    pointer('pointerup');
    expect(icon.style.rotate).toBe('-360deg');
    expect(button.classList.contains('is-pressed')).toBe(false);
    button.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
    expect(icon.style.rotate).toBe('-360deg');
    expect(button.classList.contains('is-pressed')).toBe(false);
    expect(fixture.componentInstance.count).toBe(1);
  });

  it.each([' ', 'Enter'])('activates %s once on release and supports assistive clicks', (value) => {
    key('keydown', value);
    expect(icon.style.rotate).toBe('-180deg');
    expect(button.classList.contains('is-pressed')).toBe(true);
    expect(fixture.componentInstance.count).toBe(0);
    key('keyup', value);
    expect(icon.style.rotate).toBe('-360deg');
    expect(button.classList.contains('is-pressed')).toBe(false);
    expect(fixture.componentInstance.count).toBe(1);
    button.click();
    expect(icon.style.rotate).toBe('-720deg');
    expect(fixture.componentInstance.count).toBe(2);
  });

  it.each(['pointerleave', 'pointercancel'])('cancels %s without accidental activation', (type) => {
    pointer('pointerdown');
    pointer(type);
    expect(icon.style.rotate).toBe('0deg');
    expect(button.classList.contains('is-pressed')).toBe(false);
    pointer('pointerup');
    button.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true, cancelable: true }));
    expect(fixture.componentInstance.count).toBe(0);
    pointer('pointerdown');
    pointer('pointerup');
    button.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
    expect(fixture.componentInstance.count).toBe(1);
  });

  it('cancels a held keyboard activation when focus leaves', () => {
    key('keydown', ' ');
    button.dispatchEvent(new FocusEvent('blur'));
    key('keyup', ' ');
    expect(icon.style.rotate).toBe('0deg');
    expect(button.classList.contains('is-pressed')).toBe(false);
    expect(fixture.componentInstance.count).toBe(0);
  });
});
