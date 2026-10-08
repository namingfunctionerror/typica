import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSettingsStore } from './app-settings.store';

describe('AppSettingsStore', () => {
  let store: InstanceType<typeof AppSettingsStore>;
  let document: Document;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideTranslateService()] });
    store = TestBed.inject(AppSettingsStore);
    document = TestBed.inject(DOCUMENT);
    document.defaultView!.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.defaultView!.localStorage.clear();
    TestBed.resetTestingModule();
  });

  it.each(['ru', 'en', 'unsupported'])(
    'restores %s with local dictionaries and a supported language',
    (saved) => {
      document.defaultView!.localStorage.setItem('typica.language', saved);
      store.initialize();
      const language = saved === 'ru' ? 'ru' : 'en';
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

  it('persists practice preferences with text language following the interface', () => {
    store.initialize();
    store.setLanguage('en');
    store.setFontSize(24);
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

    const preferences = {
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
    expect(store.showTime()).toBe(false);
    expect(store.showSpeed()).toBe(false);
    expect(store.showErrors()).toBe(false);
    expect(store.showProgress()).toBe(false);
    expect(store.speedUnit()).toBe('wpm');
    expect(store.progressUnit()).toBe('words');
    expect(store.textLanguage()).toBe('en');
    expect(store.caretStyle()).toBe('block');
    expect(store.errorDisplay()).toBe('percentage');
    expect(store.stopOnError()).toBe(false);
    expect(store.mergeErrors()).toBe(false);
    expect(store.language()).toBe('en');
  });

  it('restores valid fields while defaulting invalid saved preferences', () => {
    document.defaultView!.localStorage.setItem(
      'typica.settings',
      JSON.stringify({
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
        language: 'en',
        session: { text: 'Never restore a session from preferences.' },
      }),
    );
    store.initialize();
    expect(store.fontSize()).toBe(16);
    expect(store.showTime()).toBe(false);
    expect(store.showSpeed()).toBe(true);
    expect(store.showErrors()).toBe(true);
    expect(store.showProgress()).toBe(true);
    expect(store.speedUnit()).toBe('cpm');
    expect(store.progressUnit()).toBe('characters');
    expect(store.textLanguage()).toBe('en');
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
  });

  it.each(['{broken', 'null', '[]', 'true', '"settings"'])(
    'uses defaults when saved preferences are malformed: %s',
    (saved) => {
      document.defaultView!.localStorage.setItem('typica.settings', saved);
      store.initialize();
      expect(store.fontSize()).toBe(16);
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
    },
  );

  it('rejects unsupported units, languages, and out-of-range font sizes', () => {
    store.initialize();
    store.setFontSize(14);
    expect(store.fontSize()).toBe(14);
    store.setFontSize(32);
    expect(store.fontSize()).toBe(32);
    for (const size of [0, 13, 33, 20.5, NaN, Infinity]) store.setFontSize(size);
    store.setSpeedUnit('wpm');
    store.setSpeedUnit('mph');
    store.setProgressUnit('words');
    store.setProgressUnit('paragraphs');
    store.setLanguage('en');
    store.setLanguage('unsupported');
    store.setCaretStyle('block');
    store.setCaretStyle('bar');
    store.setErrorDisplay('percentage');
    store.setErrorDisplay('ratio');
    expect(store.fontSize()).toBe(32);
    expect(store.speedUnit()).toBe('wpm');
    expect(store.progressUnit()).toBe('words');
    expect(store.textLanguage()).toBe('en');
  });

  it('defaults error handling for older preferences and discards the removed ё option', () => {
    document.defaultView!.localStorage.setItem(
      'typica.settings',
      JSON.stringify({ includeYo: false, mergeErrors: 'false' }),
    );
    store.initialize();
    expect(store.stopOnError()).toBe(true);
    expect(store.mergeErrors()).toBe(true);
    store.setStopOnError(false);
    const saved = JSON.parse(document.defaultView!.localStorage.getItem('typica.settings')!);
    expect(saved).not.toHaveProperty('includeYo');
    expect(saved).toMatchObject({ stopOnError: false, mergeErrors: true });
  });

  it('defaults to English and keeps text language coupled when switching', () => {
    store.initialize();
    expect(store.language()).toBe('en');
    expect(store.textLanguage()).toBe('en');
    store.setLanguage('ru');
    expect(store.textLanguage()).toBe('ru');
  });

  it('resets practice preferences while preserving the current language', () => {
    store.initialize();
    store.setLanguage('ru');
    store.setFontSize(28);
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
    store.resetToDefaults();
    expect(store.language()).toBe('ru');
    expect(store.textLanguage()).toBe('ru');
    expect(document.documentElement.lang).toBe('ru');
    expect(document.title).toBe('Typica — тренировка печати');
    expect(document.defaultView!.localStorage.getItem('typica.language')).toBe('ru');
    expect(JSON.parse(document.defaultView!.localStorage.getItem('typica.settings')!)).toEqual({
      fontSize: 16,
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
    });
  });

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
    store.setLanguage('en');
    store.setFontSize(22);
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
    expect(document.documentElement.lang).toBe('en');
    expect(document.title).toBe('Typica — typing practice');
    expect(store.fontSize()).toBe(22);
    expect(store.showTime()).toBe(false);
    expect(store.showSpeed()).toBe(false);
    expect(store.showErrors()).toBe(false);
    expect(store.showProgress()).toBe(false);
    expect(store.speedUnit()).toBe('wpm');
    expect(store.progressUnit()).toBe('words');
    expect(store.textLanguage()).toBe('en');
    expect(store.stopOnError()).toBe(false);
    expect(store.mergeErrors()).toBe(false);
  });
});
