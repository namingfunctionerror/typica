import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { afterEach, describe, expect, it } from 'vitest';
import { LanguageMenu } from './language-menu';
import { LANGUAGES } from '../../i18n/languages';
import { AppSettingsStore } from '../../state/app-settings.store';

describe('practice language menu', () => {
  afterEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
  });

  it.each([
    ['en', 'Choose practice language'],
    ['ru', 'Выбрать язык упражнений'],
    ['es', 'Elegir el idioma de práctica'],
    ['pt', 'Escolher o idioma da prática'],
    ['pt-PT', 'Escolher a língua do treino'],
    ['it', 'Scegli la lingua degli esercizi'],
    ['de', 'Übungssprache auswählen'],
    ['fr', 'Choisir la langue d’entraînement'],
  ] as const)(
    'names the practice menu in %s independently of its selected language',
    (code, name) => {
      TestBed.configureTestingModule({ providers: [provideTranslateService()] });
      const settings = TestBed.inject(AppSettingsStore);
      settings.initialize();
      settings.setLanguage(code);
      const fixture = TestBed.createComponent(LanguageMenu);
      fixture.componentRef.setInput('value', 'ru');
      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.heading').textContent).toBe(name);
      expect(fixture.nativeElement.querySelector('[role="menu"]').getAttribute('aria-label')).toBe(
        name,
      );
      expect(
        fixture.nativeElement.querySelector('[aria-checked="true"]').getAttribute('lang'),
      ).toBe('ru');
      fixture.destroy();
    },
  );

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
