import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RangeSlider } from './range-slider';

describe('RangeSlider', () => {
  let fixture: ComponentFixture<RangeSlider>;
  let control: HTMLInputElement;
  let emitted: number[];

  beforeEach(() => {
    fixture = TestBed.createComponent(RangeSlider);
    fixture.componentRef.setInput('inputId', 'practice-font-size');
    fixture.componentRef.setInput('min', 14);
    fixture.componentRef.setInput('max', 48);
    fixture.componentRef.setInput('step', 1);
    fixture.componentRef.setInput('value', 24);
    fixture.detectChanges();
    control = fixture.nativeElement.querySelector('input');
    emitted = [];
    fixture.componentInstance.valueChange.subscribe((value) => emitted.push(value));
  });

  afterEach(() => TestBed.resetTestingModule());

  it('keeps a native range with an external label and numeric input events', () => {
    const label = document.createElement('label');
    label.htmlFor = 'practice-font-size';
    label.textContent = 'Font size';
    fixture.nativeElement.prepend(label);
    expect(label.control).toBe(control);
    expect(control.type).toBe('range');
    expect([control.min, control.max, control.step, control.value]).toEqual([
      '14',
      '48',
      '1',
      '24',
    ]);
    control.value = '31';
    control.dispatchEvent(new Event('input', { bubbles: true }));
    expect(emitted).toEqual([31]);
    fixture.componentRef.setInput('value', 31);
    fixture.detectChanges();
    expect(control.style.getPropertyValue('--range-fill')).toBe('50%');
    fixture.componentRef.setInput('value', 48);
    fixture.detectChanges();
    expect(control.value).toBe('48');
    expect(control.style.getPropertyValue('--range-fill')).toBe('100%');
  });

  it('forwards accessible descriptions and blocks disabled input', () => {
    fixture.componentRef.setInput('labelledBy', 'font-size-label');
    fixture.componentRef.setInput('describedBy', 'font-size-note');
    fixture.componentRef.setInput('valueText', '24 pixels');
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(control.getAttribute('aria-labelledby')).toBe('font-size-label');
    expect(control.getAttribute('aria-describedby')).toBe('font-size-note');
    expect(control.getAttribute('aria-valuetext')).toBe('24 pixels');
    expect(control.disabled).toBe(true);
    control.value = '32';
    control.dispatchEvent(new Event('input', { bubbles: true }));
    expect(emitted).toEqual([]);
  });
});
