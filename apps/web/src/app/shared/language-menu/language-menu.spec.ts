import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, describe, expect, it } from 'vitest';
import { LanguageMenu } from './language-menu';
import { LANGUAGES } from '../../i18n/languages';

describe('practice language menu', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('omits unavailable catalog choices while retaining keyboard navigation', () => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    const fixture = TestBed.createComponent(LanguageMenu);
    fixture.componentRef.setInput('value', 'pt');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[role="menuitemradio"]')).toHaveLength(
      LANGUAGES.length,
    );

    fixture.componentRef.setInput('availableLanguages', ['en', 'pt']);
    fixture.detectChanges();
    const buttons = [
      ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
        '[role="menuitemradio"]',
      ),
    ];
    expect(buttons).toHaveLength(2);
    expect(buttons.map((button) => button.textContent.trim())).toEqual([
      'English',
      'Português (Brasil)',
    ]);
    buttons[1].focus();
    buttons[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    expect(document.activeElement).toBe(buttons[0]);
  });
});
