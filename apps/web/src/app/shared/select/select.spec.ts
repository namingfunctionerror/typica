import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSettingsStore } from '../../state/app-settings.store';
import { Select } from './select';

describe('Select', () => {
  let fixture: ComponentFixture<Select>;
  let trigger: HTMLButtonElement;
  let panel: HTMLDivElement;
  let emitted: string[];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [{ provide: AppSettingsStore, useValue: { pageTransitions: () => false } }],
    });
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

  it('emits opening once and does not open a disabled control', () => {
    const opened = vi.fn();
    fixture.componentInstance.opened.subscribe(opened);
    trigger.click();
    fixture.detectChanges();
    expect(opened).toHaveBeenCalledOnce();
    trigger.click();
    fixture.detectChanges();
    expect(opened).toHaveBeenCalledOnce();
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    press('ArrowDown');
    expect(opened).toHaveBeenCalledOnce();
  });

  it('keeps compact flags and codes with full accessible names and a wider option list', () => {
    fixture.componentRef.setInput('compactFlag', true);
    fixture.componentRef.setInput('minPanelWidth', 240);
    fixture.componentRef.setInput('value', 'en');
    fixture.componentRef.setInput('options', [
      { value: 'en', label: 'English', flag: 'gb', lang: 'en' },
      { value: 'pt-PT', label: 'Português (Portugal)', flag: 'pt', lang: 'pt-PT' },
    ]);
    fixture.detectChanges();
    expect(trigger.classList.contains('language-button')).toBe(true);
    expect(trigger.getAttribute('aria-description')).toBe('English');
    expect(trigger.querySelector('.value')).toBeNull();
    expect(trigger.querySelector('.language-badge')?.textContent).toBe('en');
    expect(trigger.querySelector('.language-flag')?.getAttribute('src')).toBe('icons/flags/gb.svg');
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(390);
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      top: 50,
      bottom: 82,
      left: 340,
      width: 40,
    } as DOMRect);
    press('ArrowDown');
    expect(panel.style.width).toBe('240px');
    expect(panel.style.left).toBe('142px');
    expect(panel.querySelector('.option-label')?.textContent).toBe('English');
    press('End');
    press('Escape');
    expect(emitted).toEqual([]);
    expect(trigger.querySelector('.language-badge')?.textContent).toBe('en');
    fixture.componentRef.setInput('value', 'pt-PT');
    fixture.detectChanges();
    expect(trigger.getAttribute('aria-description')).toBe('Português (Portugal)');
    expect(trigger.querySelector('.language-badge')?.textContent).toBe('pt');
    expect(trigger.querySelector('.language-flag')?.getAttribute('src')).toBe('icons/flags/pt.svg');
  });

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
