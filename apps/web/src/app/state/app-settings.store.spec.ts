import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSettingsStore } from './app-settings.store';
import { PRACTICE_FONTS } from './practice-fonts';
import { LANGUAGES } from '../i18n/languages';
import { pagePath } from '../routing/site-routes';

describe('AppSettingsStore', () => {
  let store: InstanceType<typeof AppSettingsStore>;
  let document: Document;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    store = TestBed.inject(AppSettingsStore);
    document = TestBed.inject(DOCUMENT);
    document.defaultView!.localStorage.clear();
    document.defaultView!.history.replaceState(null, '', '/en/');
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.defaultView!.localStorage.clear();
    delete document.documentElement.dataset['theme'];
    document.defaultView!.history.replaceState(null, '', '/');
    TestBed.resetTestingModule();
  });

  it.each(['ru', 'en', 'unsupported'])(
    'uses the URL language instead of saved %s with local dictionaries',
    (saved) => {
      document.defaultView!.localStorage.setItem('typica.language', saved);
      store.initialize();
      const language = 'en';
      expect(store.language()).toBe(language);
      expect(document.documentElement.lang).toBe(language);
      expect(document.title).toBe(
        language === 'en' ? 'Typica — typing practice' : 'Typica — тренировка печати',
      );
      const translate = TestBed.inject(TranslateService);
      expect(translate.instant('settings.title')).toBe(
        language === 'en' ? 'Settings' : 'Настройки',
      );
      expect(translate.instant('app.description')).toBe(
        document.querySelector('meta[name="description"]')?.getAttribute('content'),
      );
    },
  );

  it('persists supported changes and ignores invalid actions', () => {
    store.initialize();
    store.setLanguage('en');
    store.setLanguage('unsupported');
    expect(store.language()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.defaultView!.localStorage.getItem('typica.language')).toBe('en');
    expect(TestBed.inject(AppSettingsStore)).toBe(store);
  });

  it.each(LANGUAGES)(
    'persists and restores interface and text language $code independently',
    ({ code, locale }) => {
      store.initialize();
      store.setLanguage(code);
      expect(store.textLanguage()).toBe('en');
      expect(document.documentElement.lang).toBe(locale);
      expect(document.defaultView!.localStorage.getItem('typica.language')).toBe(code);
      store.setTextLanguage(code);
      store.setLanguage('en');
      expect(store.textLanguage()).toBe(code);

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [provideTranslateService()] });
      store = TestBed.inject(AppSettingsStore);
      store.initialize();
      expect(store.language()).toBe('en');
      expect(store.textLanguage()).toBe(code);

      store.setLanguage(code);
      document.defaultView!.history.replaceState(null, '', pagePath('home', code));
      store.initialize();
      expect(store.language()).toBe(code);
      expect(document.documentElement.lang).toBe(locale);
      const translate = TestBed.inject(TranslateService);
      expect(translate.getCurrentLang()).toBe(code);
      expect(translate.instant('settings.title')).not.toBe('settings.title');
      expect(document.title).toBe(translate.instant('app.title'));
      expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
        translate.instant('app.description'),
      );
    },
  );

  it.each([
    { language: 'pt', textLanguage: 'pt-PT', locale: 'pt-BR', settingsTitle: 'Configurações' },
    { language: 'pt-PT', textLanguage: 'pt', locale: 'pt-PT', settingsTitle: 'Definições' },
  ])(
    'keeps the Portuguese variants distinct with interface $language and text $textLanguage',
    ({ language, textLanguage, locale, settingsTitle }) => {
      document.defaultView!.history.replaceState(
        null,
        '',
        pagePath('home', language as 'pt' | 'pt-PT'),
      );
      document.defaultView!.localStorage.setItem('typica.language', language);
      document.defaultView!.localStorage.setItem('typica.textLanguage', textLanguage);
      store.initialize();
      expect(store.language()).toBe(language);
      expect(store.textLanguage()).toBe(textLanguage);
      expect(document.documentElement.lang).toBe(locale);
      expect(TestBed.inject(TranslateService).instant('settings.title')).toBe(settingsTitle);

      store.resetToDefaults();
      expect(store.language()).toBe(language);
      expect(store.textLanguage()).toBe(textLanguage);
      expect(document.defaultView!.localStorage.getItem('typica.language')).toBe(language);
      expect(document.defaultView!.localStorage.getItem('typica.textLanguage')).toBe(textLanguage);
    },
  );

  it.each(['light', 'dark', 'system', '', 'DARK'])('restores a saved theme: %s', (saved) => {
    document.defaultView!.localStorage.setItem('typica.theme', saved);
    store.initialize();
    const expected = saved === 'dark' ? 'dark' : 'light';
    expect(store.theme()).toBe(expected);
    expect(document.documentElement.dataset['theme']).toBe(expected);
    expect(document.defaultView!.localStorage.getItem('typica.theme')).toBe(expected);
  });

  it('toggles, persists, and restores the theme independently of practice preferences', () => {
    store.initialize();
    expect(store.theme()).toBe('light');
    expect(document.documentElement.dataset['theme']).toBe('light');
    store.toggleTheme();
    expect(store.theme()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.defaultView!.localStorage.getItem('typica.theme')).toBe('dark');
    expect(
      JSON.parse(document.defaultView!.localStorage.getItem('typica.settings')!),
    ).not.toHaveProperty('theme');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    store = TestBed.inject(AppSettingsStore);
    store.initialize();
    expect(store.theme()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');

    store.toggleTheme();
    expect(store.theme()).toBe('light');
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(document.defaultView!.localStorage.getItem('typica.theme')).toBe('light');
  });

  it('ignores unsupported theme actions', () => {
    store.initialize();
    store.setTheme('dark');
    store.setTheme('system');
    store.setTheme('DARK');
    expect(store.theme()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.defaultView!.localStorage.getItem('typica.theme')).toBe('dark');
  });

  it('persists practice preferences independently from both languages', () => {
    store.initialize();
    store.setLanguage('en');
    store.setTextLanguage('ru');
    store.setFontSize(24);
    store.setFontFamily('literata');
    store.setShowTime(false);
    store.setShowSpeed(false);
    store.setShowErrors(false);
    store.setShowProgress(false);
    store.setSpeedUnit('wpm');
    store.setProgressUnit('words');
    store.setCaretStyle('block');
    store.setErrorDisplay('percentage');
    store.setStopOnError(false);
    store.setMergeErrors(false);

    store.setShowKeyboard(false);
    store.setKeyboardColorMode('fingers');
    store.setKeyboardNumpad(true);
    store.setKeyboardFunctionRow(true);

    const preferences = {
      pageTransitions: true,
      fontFamily: 'literata',
      fontSize: 24,
      showTime: false,
      showSpeed: false,
      showErrors: false,
      showProgress: false,
      speedUnit: 'wpm',
      progressUnit: 'words',
      caretStyle: 'block',
      errorDisplay: 'percentage',
      stopOnError: false,
      mergeErrors: false,
      showKeyboard: false,
      keyboardColorMode: 'fingers',
      keyboardPlatform: 'auto',
      keyboardLanguage: 'auto',
      keyboardLayout: 'auto',
      keyboardNumpad: true,
      keyboardFunctionRow: true,
      keyboardGuidance: true,
      recoverPauseTime: false,
    };
    expect(JSON.parse(document.defaultView!.localStorage.getItem('typica.settings')!)).toEqual(
      preferences,
    );
    expect(document.defaultView!.localStorage.getItem('typica.language')).toBe('en');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    store = TestBed.inject(AppSettingsStore);
    store.initialize();
    expect(store.fontSize()).toBe(24);
    expect(store.fontFamily()).toBe('literata');
    expect(store.showTime()).toBe(false);
    expect(store.showSpeed()).toBe(false);
    expect(store.showErrors()).toBe(false);
    expect(store.showProgress()).toBe(false);
    expect(store.speedUnit()).toBe('wpm');
    expect(store.progressUnit()).toBe('words');
    expect(store.textLanguage()).toBe('ru');
    expect(store.caretStyle()).toBe('block');
    expect(store.errorDisplay()).toBe('percentage');
    expect(store.stopOnError()).toBe(false);
    expect(store.mergeErrors()).toBe(false);
    expect(store.language()).toBe('en');
    expect(store.showKeyboard()).toBe(false);
    expect(store.keyboardColorMode()).toBe('fingers');
    expect(store.keyboardNumpad()).toBe(true);
    expect(store.keyboardFunctionRow()).toBe(true);
  });

  it('restores valid fields while defaulting invalid saved preferences', () => {
    document.defaultView!.localStorage.setItem(
      'typica.settings',
      JSON.stringify({
        fontFamily: 'Comic Sans MS',
        fontSize: 99,
        showTime: false,
        showSpeed: 'false',
        showErrors: null,
        showProgress: 0,
        speedUnit: 'mph',
        progressUnit: 'paragraphs',
        textLanguage: 'ru',
        caretStyle: 'bar',
        errorDisplay: 'ratio',
        stopOnError: false,
        mergeErrors: false,
        showKeyboard: 'false',
        keyboardColorMode: 'rainbow',
        keyboardNumpad: 1,
        keyboardFunctionRow: 'false',
        language: 'en',
        session: { text: 'Never restore a session from preferences.' },
      }),
    );
    store.initialize();
    expect(store.fontSize()).toBe(28);
    expect(store.fontFamily()).toBe('system');
    expect(store.showTime()).toBe(false);
    expect(store.showSpeed()).toBe(true);
    expect(store.showErrors()).toBe(true);
    expect(store.showProgress()).toBe(true);
    expect(store.speedUnit()).toBe('cpm');
    expect(store.progressUnit()).toBe('characters');
    expect(store.textLanguage()).toBe('ru');
    expect(store.stopOnError()).toBe(false);
    expect(store.mergeErrors()).toBe(false);
    expect(store.language()).toBe('en');

    store.setFontSize(20);
    const saved = JSON.parse(document.defaultView!.localStorage.getItem('typica.settings')!);
    expect(saved).not.toHaveProperty('session');
    expect(saved).not.toHaveProperty('language');
    expect(saved).not.toHaveProperty('textLanguage');
    expect(store.caretStyle()).toBe('underline');
    expect(store.errorDisplay()).toBe('count');
    expect(store.showKeyboard()).toBe(true);
    expect(store.keyboardColorMode()).toBe('plain');
    expect(store.keyboardNumpad()).toBe(false);
    expect(store.keyboardFunctionRow()).toBe(false);
  });

  it.each(['{broken', 'null', '[]', 'true', '"settings"'])(
    'uses defaults when saved preferences are malformed: %s',
    (saved) => {
      document.defaultView!.localStorage.setItem('typica.settings', saved);
      store.initialize();
      expect(store.fontSize()).toBe(28);
      expect(store.fontFamily()).toBe('system');
      expect(store.showTime()).toBe(true);
      expect(store.showSpeed()).toBe(true);
      expect(store.showErrors()).toBe(true);
      expect(store.showProgress()).toBe(true);
      expect(store.speedUnit()).toBe('cpm');
      expect(store.progressUnit()).toBe('characters');
      expect(store.textLanguage()).toBe('en');
      expect(store.caretStyle()).toBe('underline');
      expect(store.errorDisplay()).toBe('count');
      expect(store.stopOnError()).toBe(true);
      expect(store.mergeErrors()).toBe(true);
      expect(store.showKeyboard()).toBe(true);
      expect(store.keyboardColorMode()).toBe('plain');
      expect(store.keyboardNumpad()).toBe(false);
      expect(store.keyboardFunctionRow()).toBe(false);
    },
  );

  it('rejects unsupported units, languages, and out-of-range font sizes', () => {
    store.initialize();
    store.setFontSize(14);
    expect(store.fontSize()).toBe(14);
    store.setFontSize(48);
    store.setFontFamily('ibm-plex-mono');
    store.setFontFamily('serif');
    store.setFontFamily("'Literata', serif");
    expect(store.fontSize()).toBe(48);
    expect(store.fontFamily()).toBe('ibm-plex-mono');
    for (const size of [0, 13, 49, 20.5, NaN, Infinity]) store.setFontSize(size);
    store.setSpeedUnit('wpm');
    store.setSpeedUnit('mph');
    store.setProgressUnit('words');
    store.setProgressUnit('paragraphs');
    store.setLanguage('en');
    store.setLanguage('unsupported');
    store.setTextLanguage('ru');
    store.setTextLanguage('unsupported');
    store.setCaretStyle('block');
    store.setCaretStyle('bar');
    store.setErrorDisplay('percentage');
    store.setErrorDisplay('ratio');
    expect(store.fontSize()).toBe(48);
    expect(store.speedUnit()).toBe('wpm');
    expect(store.progressUnit()).toBe('words');
    expect(store.textLanguage()).toBe('ru');
  });

  it.each(['line', 'underline', 'block'] as const)(
    'preserves the saved %s caret and smaller practice size',
    (caretStyle) => {
      document.defaultView!.localStorage.setItem(
        'typica.settings',
        JSON.stringify({ caretStyle, fontSize: 16 }),
      );
      store.initialize();
      expect(store.caretStyle()).toBe(caretStyle);
      expect(store.fontSize()).toBe(16);
    },
  );

  it('persists and restores the line caret and 48px practice text', () => {
    store.initialize();
    store.setCaretStyle('block');
    store.setCaretStyle('line');
    store.setFontSize(48);
    store.initialize();
    expect(store.caretStyle()).toBe('line');
    expect(store.fontSize()).toBe(48);
  });

  it('defaults error handling for older preferences and discards the removed ё option', () => {
    document.defaultView!.localStorage.setItem(
      'typica.settings',
      JSON.stringify({ includeYo: false, mergeErrors: 'false' }),
    );
    store.initialize();
    expect(store.stopOnError()).toBe(true);
    expect(store.mergeErrors()).toBe(true);
    expect(store.fontFamily()).toBe('system');
    store.setStopOnError(false);
    const saved = JSON.parse(document.defaultView!.localStorage.getItem('typica.settings')!);
    expect(saved).not.toHaveProperty('includeYo');
    expect(saved).toMatchObject({ stopOnError: false, mergeErrors: true });
  });

  it('changes the interface and practice language independently', () => {
    store.initialize();
    expect(store.language()).toBe('en');
    expect(store.textLanguage()).toBe('en');
    store.setTextLanguage('ru');
    expect(store.language()).toBe('en');
    expect(store.textLanguage()).toBe('ru');
    expect(document.documentElement.lang).toBe('en');
    expect(TestBed.inject(TranslateService).instant('settings.title')).toBe('Settings');
    expect(document.defaultView!.localStorage.getItem('typica.textLanguage')).toBe('ru');
    store.setLanguage('ru');
    store.setTextLanguage('en');
    expect(store.language()).toBe('ru');
    expect(store.textLanguage()).toBe('en');
    expect(document.documentElement.lang).toBe('ru');
  });

  it.each(['en', 'ru'] as const)('migrates the old shared language %s', (language) => {
    document.defaultView!.localStorage.setItem('typica.language', language);
    store.initialize();
    expect(store.language()).toBe('en');
    expect(store.textLanguage()).toBe(language);
    expect(document.defaultView!.localStorage.getItem('typica.textLanguage')).toBe(language);
  });

  it('restores a separate saved text language before the legacy preference', () => {
    document.defaultView!.localStorage.setItem('typica.language', 'ru');
    document.defaultView!.localStorage.setItem('typica.textLanguage', 'en');
    document.defaultView!.localStorage.setItem(
      'typica.settings',
      JSON.stringify({ textLanguage: 'ru' }),
    );
    store.initialize();
    expect(store.language()).toBe('en');
    expect(store.textLanguage()).toBe('en');
  });

  it('ignores an unsupported saved text language', () => {
    document.defaultView!.localStorage.setItem('typica.language', 'ru');
    document.defaultView!.localStorage.setItem('typica.textLanguage', 'unsupported');
    store.initialize();
    expect(store.textLanguage()).toBe('ru');
  });

  it('resets practice preferences while preserving both languages and theme', () => {
    store.initialize();
    store.setLanguage('ru');
    store.setTheme('dark');
    store.setFontSize(48);
    store.setFontFamily('jetbrains-mono');
    store.setShowTime(false);
    store.setShowSpeed(false);
    store.setShowErrors(false);
    store.setShowProgress(false);
    store.setSpeedUnit('wpm');
    store.setProgressUnit('words');
    store.setCaretStyle('block');
    store.setErrorDisplay('percentage');
    store.setStopOnError(false);
    store.setMergeErrors(false);
    store.setShowKeyboard(false);
    store.setKeyboardColorMode('fingers');
    store.setKeyboardNumpad(true);
    store.setKeyboardFunctionRow(true);
    store.resetToDefaults();
    expect(store.language()).toBe('ru');
    expect(store.textLanguage()).toBe('en');
    expect(document.documentElement.lang).toBe('ru');
    expect(document.title).toBe('Typica — тренировка печати');
    expect(document.defaultView!.localStorage.getItem('typica.language')).toBe('ru');
    expect(store.theme()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.defaultView!.localStorage.getItem('typica.theme')).toBe('dark');
    expect(JSON.parse(document.defaultView!.localStorage.getItem('typica.settings')!)).toEqual({
      pageTransitions: true,
      fontFamily: 'system',
      fontSize: 28,
      showTime: true,
      showSpeed: true,
      showErrors: true,
      showProgress: true,
      speedUnit: 'cpm',
      progressUnit: 'characters',
      caretStyle: 'underline',
      errorDisplay: 'count',
      stopOnError: true,
      mergeErrors: true,
      showKeyboard: true,
      keyboardColorMode: 'plain',
      keyboardPlatform: 'auto',
      keyboardLanguage: 'auto',
      keyboardLayout: 'auto',
      keyboardNumpad: false,
      keyboardFunctionRow: false,
      keyboardGuidance: true,
      recoverPauseTime: false,
    });
  });

  it('defaults page transitions on, restores an opt-out and resets it explicitly', () => {
    store.initialize();
    expect(store.pageTransitions()).toBe(true);
    store.setPageTransitions(false);
    expect(
      JSON.parse(document.defaultView!.localStorage.getItem('typica.settings')!).pageTransitions,
    ).toBe(false);
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    store = TestBed.inject(AppSettingsStore);
    store.initialize();
    expect(store.pageTransitions()).toBe(false);
    store.setPageTransitions('true' as unknown as boolean);
    expect(store.pageTransitions()).toBe(false);
    store.resetToDefaults();
    expect(store.pageTransitions()).toBe(true);
    expect(
      JSON.parse(document.defaultView!.localStorage.getItem('typica.settings')!).pageTransitions,
    ).toBe(true);
    document.defaultView!.localStorage.setItem(
      'typica.settings',
      JSON.stringify({ pageTransitions: 'false' }),
    );
    store.initialize();
    expect(store.pageTransitions()).toBe(true);
  });

  it('defaults, persists, restores and validates guidance and experimental timing preferences', () => {
    store.initialize();
    expect(store.keyboardGuidance()).toBe(true);
    expect(store.recoverPauseTime()).toBe(false);
    store.setKeyboardGuidance(false);
    store.setRecoverPauseTime(true);
    store.initialize();
    expect(store.keyboardGuidance()).toBe(false);
    expect(store.recoverPauseTime()).toBe(true);
    const saved = document.defaultView!.localStorage.getItem('typica.settings');
    store.setKeyboardGuidance('true' as unknown as boolean);
    store.setRecoverPauseTime(1 as unknown as boolean);
    expect(document.defaultView!.localStorage.getItem('typica.settings')).toBe(saved);
    document.defaultView!.localStorage.setItem(
      'typica.settings',
      JSON.stringify({ keyboardGuidance: 'false', recoverPauseTime: 'true' }),
    );
    store.initialize();
    expect(store.keyboardGuidance()).toBe(true);
    expect(store.recoverPauseTime()).toBe(false);
    store.setKeyboardGuidance(false);
    store.setRecoverPauseTime(true);
    store.resetToDefaults();
    expect(store.keyboardGuidance()).toBe(true);
    expect(store.recoverPauseTime()).toBe(false);
  });

  it('defaults to automatic keyboard detection and persists a validated override', () => {
    store.initialize();
    expect(store.keyboardPlatform()).toBe('auto');
    for (const platform of ['mac', 'windows', 'auto'] as const) {
      store.setKeyboardPlatform(platform);
      store.initialize();
      expect(store.keyboardPlatform()).toBe(platform);
      expect(
        JSON.parse(document.defaultView!.localStorage.getItem('typica.settings')!).keyboardPlatform,
      ).toBe(platform);
    }
    store.setKeyboardPlatform('mac');
    store.setKeyboardPlatform('linux');
    expect(store.keyboardPlatform()).toBe('mac');
    store.resetToDefaults();
    expect(store.keyboardPlatform()).toBe('auto');
    document.defaultView!.localStorage.setItem(
      'typica.settings',
      JSON.stringify({ keyboardPlatform: 'MAC' }),
    );
    store.initialize();
    expect(store.keyboardPlatform()).toBe('auto');
  });

  it('persists manual keyboard language and layout independently from both languages', () => {
    store.initialize();
    store.setTextLanguage('ru');
    store.setLanguage('de');
    store.setKeyboardLanguage('en');
    store.setKeyboardLayout('dvorak');
    document.defaultView!.history.replaceState(null, '', '/de/practice/');
    store.initialize();
    expect(store.keyboardLanguage()).toBe('en');
    expect(store.keyboardLayout()).toBe('dvorak');
    expect(store.textLanguage()).toBe('ru');
    expect(store.language()).toBe('de');
    store.setKeyboardLanguage('invalid');
    store.setKeyboardLayout('__proto__');
    expect(store.keyboardLanguage()).toBe('en');
    expect(store.keyboardLayout()).toBe('dvorak');
    store.resetToDefaults();
    expect(store.keyboardLanguage()).toBe('auto');
    expect(store.keyboardLayout()).toBe('auto');
  });

  it('defaults malformed keyboard language and layout preferences', () => {
    document.defaultView!.localStorage.setItem(
      'typica.settings',
      JSON.stringify({ keyboardLanguage: 'jp', keyboardLayout: 'unsupported' }),
    );
    store.initialize();
    expect(store.keyboardLanguage()).toBe('auto');
    expect(store.keyboardLayout()).toBe('auto');
  });

  it('rejects malformed keyboard preferences without changing or persisting them', () => {
    store.initialize();
    store.setShowKeyboard(false);
    store.setKeyboardColorMode('fingers');
    store.setKeyboardNumpad(true);
    store.setKeyboardFunctionRow(false);
    const saved = document.defaultView!.localStorage.getItem('typica.settings');

    store.setKeyboardColorMode('rainbow');
    store.setShowKeyboard('true' as unknown as boolean);
    store.setKeyboardNumpad(0 as unknown as boolean);
    store.setKeyboardFunctionRow('true' as unknown as boolean);

    expect(store.showKeyboard()).toBe(false);
    expect(store.keyboardColorMode()).toBe('fingers');
    expect(store.keyboardNumpad()).toBe(true);
    expect(store.keyboardFunctionRow()).toBe(false);
    expect(document.defaultView!.localStorage.getItem('typica.settings')).toBe(saved);
  });

  it.each(PRACTICE_FONTS)('restores the supported font $id', ({ id }) => {
    document.defaultView!.localStorage.setItem(
      'typica.settings',
      JSON.stringify({ fontFamily: id }),
    );
    store.initialize();
    expect(store.fontFamily()).toBe(id);
    expect(
      JSON.parse(document.defaultView!.localStorage.getItem('typica.settings')!),
    ).toMatchObject({
      fontFamily: id,
    });
  });

  it.each([null, 1, [], {}, 'Literata', '__proto__'])(
    'rejects an invalid saved font %s',
    (fontFamily) => {
      document.defaultView!.localStorage.setItem('typica.settings', JSON.stringify({ fontFamily }));
      store.initialize();
      expect(store.fontFamily()).toBe('system');
      expect(
        JSON.parse(document.defaultView!.localStorage.getItem('typica.settings')!),
      ).toMatchObject({
        fontFamily: 'system',
      });
    },
  );

  it('initializes and switches when reading and writing storage fail', () => {
    const storage = document.defaultView!.localStorage;
    vi.spyOn(Object.getPrototypeOf(storage), 'getItem').mockImplementation(() => {
      throw new Error('Storage unavailable');
    });
    vi.spyOn(Object.getPrototypeOf(storage), 'setItem').mockImplementation(() => {
      throw new Error('Storage unavailable');
    });
    store.initialize();
    expect(store.language()).toBe('en');
    expect(store.theme()).toBe('light');
    expect(document.documentElement.dataset['theme']).toBe('light');
    store.setLanguage('en');
    store.setTextLanguage('ru');
    store.toggleTheme();
    store.setFontSize(22);
    store.setFontFamily('golos-text');
    store.setShowTime(false);
    store.setShowSpeed(false);
    store.setShowErrors(false);
    store.setShowProgress(false);
    store.setSpeedUnit('wpm');
    store.setProgressUnit('words');
    store.setCaretStyle('block');
    store.setErrorDisplay('percentage');
    store.setStopOnError(false);
    store.setMergeErrors(false);
    expect(store.language()).toBe('en');
    expect(store.theme()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toBe('Typica — typing practice');
    expect(store.fontSize()).toBe(22);
    expect(store.fontFamily()).toBe('golos-text');
    expect(store.showTime()).toBe(false);
    expect(store.showSpeed()).toBe(false);
    expect(store.showErrors()).toBe(false);
    expect(store.showProgress()).toBe(false);
    expect(store.speedUnit()).toBe('wpm');
    expect(store.progressUnit()).toBe('words');
    expect(store.textLanguage()).toBe('ru');
    expect(store.stopOnError()).toBe(false);
    expect(store.mergeErrors()).toBe(false);
  });
});
