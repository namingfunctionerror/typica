import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppSettingsStore } from '../../state/app-settings.store';
import { CaretToggle } from './caret-toggle';

describe('CaretToggle', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    TestBed.inject(AppSettingsStore).initialize();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
  });

  it('cycles through all caret styles and persists the selected style', () => {
    const settings = TestBed.inject(AppSettingsStore);
    settings.setCaretStyle('line');
    const fixture = TestBed.createComponent(CaretToggle);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.textContent?.trim()).toBe('ty');
    expect(button.getAttribute('aria-label')).toBe('Caret style: Line → Underline');
    for (const style of ['underline', 'block', 'line']) {
      button.click();
      fixture.detectChanges();
      expect(settings.caretStyle()).toBe(style);
      expect(JSON.parse(localStorage.getItem('typica.settings')!).caretStyle).toBe(style);
    }
    fixture.destroy();
  });

  it('localizes its label and preserves pointer focus while emitting the activation event', () => {
    const settings = TestBed.inject(AppSettingsStore);
    settings.setLanguage('ru');
    settings.setCaretStyle('line');
    const fixture = TestBed.createComponent(CaretToggle);
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('button') as HTMLButtonElement;
    expect(button.getAttribute('aria-label')).toContain('Вид каретки');
    const down = new MouseEvent('mousedown', { cancelable: true, button: 0 });
    button.dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    let detail: number | undefined;
    fixture.componentInstance.changed.subscribe((event) => {
      detail = event.detail;
    });
    button.dispatchEvent(new MouseEvent('click', { detail: 1 }));
    expect(detail).toBe(1);
    fixture.destroy();
  });
});
