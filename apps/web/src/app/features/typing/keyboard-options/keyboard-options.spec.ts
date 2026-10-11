import { DOCUMENT } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppSettingsStore } from '../../../state/app-settings.store';
import { KeyboardOptions } from './keyboard-options';
import { Select } from '../../../shared/select/select';

describe('KeyboardOptions', () => {
  let fixture: ComponentFixture<KeyboardOptions>;
  let settings: InstanceType<typeof AppSettingsStore>;
  let storage: Storage;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    storage = TestBed.inject(DOCUMENT).defaultView!.localStorage;
    storage.clear();
    settings = TestBed.inject(AppSettingsStore);
    settings.initialize();
    fixture = TestBed.createComponent(KeyboardOptions);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    storage.clear();
    TestBed.resetTestingModule();
  });

  function control(name: string): HTMLInputElement {
    return fixture.nativeElement.querySelector(`#keyboard-options-${name}`);
  }

  function toggle(name: string, checked: boolean): void {
    const input = control(name);
    input.checked = checked;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    fixture.detectChanges();
  }

  it('updates and persists the same preferences used by the main settings panel', () => {
    toggle('colors', true);
    toggle('numpad', true);
    toggle('function-row', true);
    toggle('guidance', false);

    expect(settings.keyboardColorMode()).toBe('fingers');
    expect(settings.keyboardNumpad()).toBe(true);
    expect(settings.keyboardFunctionRow()).toBe(true);
    expect(settings.keyboardGuidance()).toBe(false);
    expect(JSON.parse(storage.getItem('typica.settings')!)).toMatchObject({
      keyboardColorMode: 'fingers',
      keyboardNumpad: true,
      keyboardFunctionRow: true,
      keyboardGuidance: false,
    });

    toggle('colors', false);
    expect(settings.keyboardColorMode()).toBe('plain');
  });

  it('reflects preference changes and reset from outside the panel without local state', () => {
    settings.setKeyboardColorMode('fingers');
    settings.setKeyboardNumpad(true);
    settings.setKeyboardFunctionRow(true);
    settings.setKeyboardGuidance(false);
    settings.setLanguage('ru');
    fixture.detectChanges();

    expect(control('colors').checked).toBe(true);
    expect(control('numpad').checked).toBe(true);
    expect(control('function-row').checked).toBe(true);
    expect(control('guidance').checked).toBe(false);
    expect(fixture.nativeElement.querySelector('h3').textContent).toBe('Настройки клавиатуры');

    settings.resetToDefaults();
    fixture.detectChanges();
    expect(control('colors').checked).toBe(false);
    expect(control('numpad').checked).toBe(false);
    expect(control('function-row').checked).toBe(false);
    expect(control('guidance').checked).toBe(true);
  });

  it('shares layout selectors and compact summary without changing the practice language', () => {
    settings.setTextLanguage('ru');
    fixture.detectChanges();
    const [language, layout] = fixture.debugElement
      .queryAll(By.directive(Select))
      .map((element) => element.componentInstance as Select);
    language.valueChange.emit('en');
    fixture.detectChanges();
    layout.valueChange.emit('dvorak');
    fixture.detectChanges();
    expect(settings.textLanguage()).toBe('ru');
    expect(settings.keyboardLanguage()).toBe('en');
    expect(settings.keyboardLayout()).toBe('dvorak');
    expect(
      fixture.nativeElement.querySelector('[data-testid="keyboard-layout-summary"]').textContent,
    ).toContain('EN · Dvorak');
    settings.setKeyboardLanguage('fr');
    fixture.detectChanges();
    expect(layout.options().map((option) => option.value)).toEqual(['auto', 'azerty']);
    expect(layout.value()).toBe('auto');
    expect(
      fixture.nativeElement.querySelector('[data-testid="keyboard-layout-summary"]').textContent,
    ).toContain('FR · AZERTY');
  });
});
