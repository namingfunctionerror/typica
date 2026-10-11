import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Select } from './select';

describe('Select', () => {
  let fixture: ComponentFixture<Select>;
  let trigger: HTMLButtonElement;
  let panel: HTMLDivElement;
  let emitted: string[];

  beforeEach(() => {
    fixture = TestBed.createComponent(Select);
    fixture.componentRef.setInput('inputId', 'practice-text');
    fixture.componentRef.setInput('label', 'Practice text');
    fixture.componentRef.setInput('value', 'a');
    fixture.componentRef.setInput('options', [
      { value: 'a', label: 'Autumn' },
      { value: 'disabled', label: 'Unavailable', disabled: true },
      { value: 'b', label: 'Brook' },
      { value: 'c', label: 'City' },
    ]);
    fixture.detectChanges();
    trigger = fixture.nativeElement.querySelector('[role="combobox"]');
    panel = fixture.nativeElement.querySelector('[role="listbox"]');
    Object.defineProperties(panel, {
      showPopover: { value: vi.fn(), configurable: true },
      hidePopover: { value: vi.fn(), configurable: true },
    });
    emitted = [];
    fixture.componentInstance.valueChange.subscribe((value) => emitted.push(value));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    TestBed.resetTestingModule();
  });

  const press = (key: string) => {
    trigger.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    fixture.detectChanges();
  };

  it('navigates enabled options without changing the value until committed', () => {
    press('ArrowDown');
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(trigger.getAttribute('aria-activedescendant')).toBe('practice-text-option-0');
    press('ArrowDown');
    expect(trigger.getAttribute('aria-activedescendant')).toBe('practice-text-option-2');
    expect(emitted).toEqual([]);
    press('Enter');
    expect(emitted).toEqual(['b']);
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(panel.hidePopover).toHaveBeenCalledOnce();
  });

  it('describes progress without changing option names or keyboard selection', () => {
    fixture.componentRef.setInput('options', [
      { value: 'a', label: 'Autumn', status: 'completed', statusLabel: 'Completed' },
      { value: 'b', label: 'Brook', status: 'started', statusLabel: 'Last started' },
    ]);
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-label')).toBe('Practice text');
    expect(trigger.getAttribute('aria-describedby')).toBe('practice-text-status');
    expect(trigger.querySelector('.status-dot')?.getAttribute('data-status')).toBe('completed');
    const option = panel.children[1];
    expect(option.getAttribute('aria-label')).toBe('Brook');
    expect(option.getAttribute('aria-describedby')).toBe('practice-text-option-status-1');
    expect(option.querySelector('.sr-only')?.textContent?.trim()).toBe('Last started');
    press('ArrowDown');
    press('ArrowDown');
    press('Enter');
    expect(emitted).toEqual(['b']);
  });

  it('supports typeahead, Home, End and cancellation without emitting changes', () => {
    press('c');
    expect(trigger.getAttribute('aria-activedescendant')).toBe('practice-text-option-3');
    press('Home');
    expect(trigger.getAttribute('aria-activedescendant')).toBe('practice-text-option-0');
    press('End');
    expect(trigger.getAttribute('aria-activedescendant')).toBe('practice-text-option-3');
    press('Escape');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(emitted).toEqual([]);
    press(' ');
    press('Tab');
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(emitted).toEqual([]);
  });

  it('renders decorative flag and font samples in the selection and options without affecting typeahead', () => {
    fixture.componentRef.setInput('options', [
      { value: 'a', label: 'Português (Brasil)', flag: 'br', lang: 'pt-BR' },
      { value: 'b', label: 'Literata', sampleFontFamily: "'Literata', serif" },
    ]);
    fixture.detectChanges();
    expect(trigger.querySelector('img')?.getAttribute('src')).toBe('icons/flags/br.svg');
    expect(trigger.querySelector('img')?.getAttribute('alt')).toBe('');
    expect(trigger.querySelector('.value')?.getAttribute('lang')).toBe('pt-BR');
    expect(panel.querySelector('.font-sample')?.textContent).toBe('Aa');
    press('l');
    press('Enter');
    expect(emitted).toEqual(['b']);
    fixture.componentRef.setInput('value', 'b');
    fixture.detectChanges();
    expect(trigger.querySelector('.font-sample')?.getAttribute('aria-hidden')).toBe('true');
    expect((trigger.querySelector('.font-sample') as HTMLElement).style.fontFamily).toContain(
      'Literata',
    );
    expect(trigger.querySelector('.value')?.textContent).toBe('Literata');
  });

  it('closes on outside interaction and when reselecting the current option', () => {
    trigger.click();
    fixture.detectChanges();
    (panel.children[0] as HTMLElement).click();
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(emitted).toEqual([]);
    trigger.click();
    fixture.detectChanges();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });

  it('flips the popup above the trigger and fits it inside the viewport', () => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(500);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(320);
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      top: 460,
      bottom: 496,
      left: 200,
      right: 400,
      width: 200,
      height: 36,
      x: 200,
      y: 460,
      toJSON: () => ({}),
    });
    Object.defineProperty(panel, 'scrollHeight', { value: 200, configurable: true });
    trigger.click();
    fixture.detectChanges();
    expect(panel.style.width).toBe('200px');
    expect(panel.style.left).toBe('112px');
    expect(panel.style.top).toBe('252px');
    expect(panel.style.maxHeight).toBe('280px');
  });
});
