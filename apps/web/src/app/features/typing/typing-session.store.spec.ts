import { EnvironmentInjector, Injector, signal, type DestroyableInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { CatalogService } from '../history/catalog.service';
import type { PracticeText } from './data/practice-text.model';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TextSourceService } from './data/text-source.service';
import { PRACTICE_TEXTS } from './data/practice-texts';
import { TypingSessionStore } from './typing-session.store';
import { AppSettingsStore, type Language } from '../../state/app-settings.store';

function settingsMock() {
  const language = signal<Language>('ru');
  const textLanguage = signal<Language>('ru');
  const stopOnError = signal(true);
  const mergeErrors = signal(true);
  const recoverPauseTime = signal(false);
  return {
    language,
    textLanguage,
    stopOnError,
    mergeErrors,
    recoverPauseTime,
    setLanguage: (value: Language) => language.set(value),
    setTextLanguage: (value: Language) => textLanguage.set(value),
    resetToDefaults: () => {
      stopOnError.set(true);
      mergeErrors.set(true);
      recoverPauseTime.set(false);
    },
    setStopOnError: (value: boolean) => stopOnError.set(value),
    setMergeErrors: (value: boolean) => mergeErrors.set(value),
    setRecoverPauseTime: (value: boolean) => recoverPauseTime.set(value),
  };
}

function sourceMock(text: string) {
  const getTexts = (language: Language) => [
    {
      id: language + '-001',
      text: language === 'ru' ? text : 'hello',
      language,
      title: 'Test',
      category: 'classics',
      tags: ['nature'],
      source: { kind: 'literature', author: 'Author', work: 'Work', url: 'https://example.org' },
    },
  ];
  return {
    getTexts,
    resolveLanguage: (language: Language) => language,
    getRandomText: vi.fn((language: Language, excludeId?: string) =>
      excludeId
        ? {
            ...getTexts(language)[0],
            id: language + '-002',
            text: language === 'ru' ? 'ещё текст' : 'next text',
          }
        : getTexts(language)[0],
    ),
  };
}

describe('TypingSessionStore', () => {
  let injector: DestroyableInjector;
  let service: InstanceType<typeof TypingSessionStore>;
  let destroyed: boolean;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    TestBed.configureTestingModule({});
    injector = Injector.create({
      parent: TestBed.inject(EnvironmentInjector),
      providers: [
        TypingSessionStore,
        { provide: TextSourceService, useValue: sourceMock('котик') },
        { provide: AppSettingsStore, useValue: settingsMock() },
      ],
    });
    service = injector.get(TypingSessionStore);
    TestBed.tick();
    destroyed = false;
  });

  afterEach(() => {
    if (!destroyed) injector.destroy();
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it.each(['ru', 'en', 'es', 'pt', 'pt-PT', 'it', 'de', 'fr'] as const)(
    'starts with a random classic in %s',
    (language) => {
      const settings = settingsMock();
      settings.setTextLanguage(language);
      const source = new TextSourceService();
      source.setTexts(PRACTICE_TEXTS);
      const random = vi.spyOn(Math, 'random').mockReturnValue(0.999999);
      const otherInjector = Injector.create({
        parent: TestBed.inject(EnvironmentInjector),
        providers: [
          TypingSessionStore,
          { provide: TextSourceService, useValue: source },
          { provide: AppSettingsStore, useValue: settings },
        ],
      });
      try {
        const other = otherInjector.get(TypingSessionStore);
        TestBed.tick();
        expect(other.passage()).toEqual(
          source
            .getTexts(language)
            .filter(({ category }) => category === 'classics')
            .at(-1),
        );
        expect(random).toHaveBeenCalledTimes(1);
      } finally {
        otherInjector.destroy();
        random.mockRestore();
      }
    },
  );

  it.each([
    ['es', 'ñáéíóúü¿¡'],
    ['pt', 'ãõáâéêíóôúç'],
    ['pt-PT', 'ãõáàâéêíóôúç«»'],
    ['it', 'àèéìòù'],
    ['de', 'äöüÄÖÜß'],
    ['fr', 'àâæçéèêëîïôœùûüÿ'],
  ] as const)(
    'accepts %s diacritics and names the selected layout after a script mismatch',
    (language, text) => {
      service.changeLanguage(language);
      service.useCustomText(text);
      service.type('ф');
      expect(service.layoutMismatch()).toBe(language);
      expect(service.metrics().errors).toBe(0);
      service.type(text.normalize('NFD'));
      expect(service.layoutMismatch()).toBeNull();
      expect(service.session().status).toBe('finished');
      expect(service.metrics().errors).toBe(0);
      expect(service.metrics().typedCharacters).toBe([...text].length);
    },
  );

  it('keeps Latin-layout typos as errors instead of claiming another language', () => {
    service.changeLanguage('de');
    service.useCustomText('füße');
    service.type('fu');
    expect(service.layoutMismatch()).toBeNull();
    expect(service.metrics().errors).toBe(1);
    expect(service.requiresCorrection()).toBe(true);
    service.erase();
    service.type('üße');
    expect(service.session().status).toBe('finished');
  });

  it('waits for the first committed character before starting its clock', () => {
    vi.advanceTimersByTime(500);
    service.type('');

    expect(vi.getTimerCount()).toBe(0);
    expect(service.session().status).toBe('ready');
    expect(service.metrics().elapsedMs).toBe(0);

    service.type('а');
    expect(service.session()).toMatchObject({ startedAt: null, errors: 0, status: 'ready' });
    expect(vi.getTimerCount()).toBe(0);
    service.type('к');
    expect(vi.getTimerCount()).toBe(1);
    expect(service.session()).toMatchObject({ startedAt: 500, errors: 0, status: 'running' });

    vi.advanceTimersByTime(1_200);
    expect(service.metrics()).toMatchObject({ elapsedMs: 1_200, errors: 0, typedCharacters: 1 });
  });

  it('keeps one interval and the original start time across additional input and corrections', () => {
    service.type('к');
    vi.advanceTimersByTime(300);
    service.type('о');
    vi.advanceTimersByTime(300);
    service.type('т');
    service.erase();

    expect(vi.getTimerCount()).toBe(1);
    expect(service.session().startedAt).toBe(0);

    vi.advanceTimersByTime(400);
    expect(service.metrics()).toMatchObject({
      elapsedMs: 1_000,
      typedCharacters: 2,
      charactersPerMinute: 120,
    });
  });

  it('refreshes displayed speed every 500 ms during continuous input and corrections', () => {
    service.type('к');
    vi.advanceTimersByTime(200);
    service.type('о');
    expect(service.metrics().charactersPerMinute).toBe(600);
    expect(service.displayedSpeed()).toBe(0);

    vi.advanceTimersByTime(200);
    service.type('т');
    vi.advanceTimersByTime(99);
    expect(service.displayedSpeed()).toBe(0);

    vi.advanceTimersByTime(1);
    expect(service.displayedSpeed()).toBe(360);

    service.erase();
    expect(service.metrics().charactersPerMinute).toBe(240);
    vi.advanceTimersByTime(499);
    expect(service.displayedSpeed()).toBe(360);

    vi.advanceTimersByTime(1);
    expect(service.displayedSpeed()).toBe(120);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('immediately displays the exact final speed between scheduled refreshes', () => {
    service.type('к');
    vi.advanceTimersByTime(500);
    expect(service.displayedSpeed()).toBe(120);

    vi.advanceTimersByTime(250);
    service.type('отик');
    expect(service.displayedSpeed()).toBe(400);
    expect(service.displayedSpeed()).toBe(service.metrics().charactersPerMinute);
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(2_000);
    expect(service.displayedSpeed()).toBe(400);
  });

  it.each(['restart', 'custom text'] as const)(
    '%s clears the active interval and session state',
    (action) => {
      service.type('к');
      vi.advanceTimersByTime(1_000);
      expect(service.displayedSpeed()).toBe(60);

      if (action === 'restart') service.restart();
      else service.useCustomText('Новый\nтекст');

      expect(vi.getTimerCount()).toBe(0);
      expect(service.displayedSpeed()).toBe(0);
      expect(service.session()).toMatchObject({
        text: action === 'restart' ? 'котик' : 'Новый\nтекст',
        status: 'ready',
        input: [],
        errors: 0,
        startedAt: null,
        finishedAt: null,
      });

      vi.advanceTimersByTime(2_000);
      expect(service.displayedSpeed()).toBe(0);
      expect(service.metrics()).toMatchObject({
        elapsedMs: 0,
        typedCharacters: 0,
        correctCharacters: 0,
        errors: 0,
        charactersPerMinute: 0,
        progress: 0,
      });

      service.type(action === 'restart' ? 'к' : 'Н');
      expect(vi.getTimerCount()).toBe(1);
      expect(service.session().startedAt).toBe(3_000);
      vi.advanceTimersByTime(499);
      expect(service.displayedSpeed()).toBe(0);
      vi.advanceTimersByTime(1);
      expect(service.metrics().elapsedMs).toBe(500);
      expect(service.displayedSpeed()).toBe(120);
    },
  );

  it('stops its interval and freezes metrics when the exercise finishes', () => {
    service.type('к');
    vi.advanceTimersByTime(2_000);
    service.type('отик');

    expect(vi.getTimerCount()).toBe(0);
    expect(service.session().status).toBe('finished');
    const finishedMetrics = service.metrics();
    expect(finishedMetrics).toMatchObject({
      elapsedMs: 2_000,
      typedCharacters: 5,
      charactersPerMinute: 150,
      progress: 1,
    });

    vi.advanceTimersByTime(5_000);
    service.type('а');
    service.erase();
    expect(vi.getTimerCount()).toBe(0);
    expect(service.metrics()).toEqual(finishedMetrics);
  });

  it('releases the active interval when its injector is destroyed', () => {
    service.type('к');
    vi.advanceTimersByTime(500);
    const finalMetrics = service.metrics();

    injector.destroy();
    destroyed = true;
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(2_000);
    expect(service.metrics()).toEqual(finalMetrics);
  });

  it('keeps custom mode on restart and restores a fresh default exercise', () => {
    service.useCustomText('новый');
    service.type('а');
    vi.advanceTimersByTime(600);
    service.restart();
    expect(service.custom()).toBe(true);
    expect(service.session().text).toBe('новый');

    service.type('н');
    vi.advanceTimersByTime(600);
    service.useDefaultText();
    expect(service.custom()).toBe(false);
    expect(service.session()).toMatchObject({
      text: 'котик',
      input: [],
      errors: 0,
      status: 'ready',
    });
    expect(service.metrics().elapsedMs).toBe(0);
    expect(service.displayedSpeed()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('validates custom text at the action boundary without losing a running session', () => {
    service.type('к');
    vi.advanceTimersByTime(600);
    const session = service.session();
    const speed = service.displayedSpeed();
    expect(service.useCustomText(' \r\n\t')).toBe(false);
    expect(service.session()).toBe(session);
    expect(service.custom()).toBe(false);
    expect(service.displayedSpeed()).toBe(speed);
    expect(vi.getTimerCount()).toBe(1);

    const emoji = '👨‍👩‍👧‍👦';
    expect(service.useCustomText(`\r\n${emoji.repeat(2000)}`)).toBe(true);
    expect(service.session().characters).toHaveLength(2000);
    expect(service.session().text).toBe(`\n${emoji.repeat(1999)}`);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('isolates page instances and starts fresh after destruction', () => {
    service.useCustomText('первый');
    service.type('п');
    const otherInjector = Injector.create({
      parent: TestBed.inject(EnvironmentInjector),
      providers: [
        TypingSessionStore,
        { provide: TextSourceService, useValue: sourceMock('второй') },
        { provide: AppSettingsStore, useValue: settingsMock() },
      ],
    });
    try {
      const other = otherInjector.get(TypingSessionStore);
      TestBed.tick();
      expect(other.session()).toMatchObject({ text: 'второй', input: [], status: 'ready' });
      expect(other.custom()).toBe(false);
      other.type('в');
      expect(vi.getTimerCount()).toBe(2);
      injector.destroy();
      destroyed = true;
      expect(vi.getTimerCount()).toBe(1);
      vi.advanceTimersByTime(1000);
      expect(other.metrics().elapsedMs).toBe(1000);
      expect(service.metrics().elapsedMs).toBe(0);
    } finally {
      otherInjector.destroy();
    }
    expect(vi.getTimerCount()).toBe(0);
  });
  it('changes practice language and random text with a fresh clock and supported passage', () => {
    const source = injector.get(TextSourceService);
    expect(source.getRandomText).toHaveBeenCalledExactlyOnceWith('ru');
    service.type('к');
    vi.advanceTimersByTime(600);
    service.changeLanguage('en');
    TestBed.tick();
    expect(service.session()).toMatchObject({ text: 'hello', input: [], status: 'ready' });
    expect(service.passage()?.id).toBe('en-001');
    expect(service.custom()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(source.getRandomText).toHaveBeenNthCalledWith(2, 'en');
    expect(source.getRandomText).toHaveBeenCalledTimes(2);
    service.type('h');
    service.nextText();
    expect(service.session().text).toBe('next text');
    expect(service.passage()?.id).toBe('en-002');
    expect(source.getRandomText).toHaveBeenNthCalledWith(3, 'en', 'en-001');
    expect(service.displayedSpeed()).toBe(0);
    const session = service.session();
    service.changeLanguage('invalid');
    service.selectText('missing');
    expect(service.session()).toBe(session);
    service.selectText('en-001');
    expect(service.session().text).toBe('hello');
  });

  it('preserves ё in the exercise while accepting е as input, including custom text', () => {
    service.useCustomText('Ёж и ёлка');
    service.type('Еж и е');
    expect(service.session()).toMatchObject({ text: 'Ёж и ёлка', errors: 0 });
    expect(service.metrics().correctCharacters).toBe(6);
    expect(service.originalText()).toBe('Ёж и ёлка');
    service.restart();
    expect(service.session().text).toBe('Ёж и ёлка');
  });

  it('repeats the exact historical passage without random replacement after a language change', () => {
    const source = injector.get(TextSourceService);
    service.type('к');
    vi.advanceTimersByTime(600);
    const historical = {
      ...service.passage()!,
      id: 'en-001',
      versionId: 'fe4c6ae7-f68f-455d-94eb-ceeea6138ca9',
      language: 'en' as const,
      title: 'Earlier edition',
      text: 'historical passage',
    };
    service.selectPassage(historical);
    TestBed.tick();
    expect(injector.get(AppSettingsStore).textLanguage()).toBe('en');
    expect(service.passage()).toBe(historical);
    expect(service.originalText()).toBe('historical passage');
    expect(service.session()).toMatchObject({
      text: 'historical passage',
      input: [],
      status: 'ready',
      recoveredDurationMs: 0,
    });
    expect(service.custom()).toBe(false);
    expect(service.displayedSpeed()).toBe(0);
    expect(source.getRandomText).toHaveBeenCalledExactlyOnceWith('ru');
    expect(vi.getTimerCount()).toBe(0);
    service.type('h');
    service.restart();
    expect(service.passage()).toBe(historical);
    expect(service.session().text).toBe('historical passage');
  });

  it.each([
    { text: 'котик', correct: 'к', wrong: 'o', next: 'о', language: 'ru' },
    { text: 'hello', correct: 'h', wrong: 'у', next: 'e', language: 'en' },
  ] as const)(
    'pauses $language text on the opposite layout without counting a mistake',
    (example) => {
      service.useCustomText(example.text);
      service.type(example.correct);
      vi.advanceTimersByTime(750);
      service.type(example.wrong);
      expect(service.session()).toMatchObject({
        input: [example.correct],
        status: 'paused',
        pauseReason: 'layout',
        errors: 0,
        countedInputs: 1,
      });
      expect(service.layoutMismatch()).toBe(example.language);
      expect(service.metrics().elapsedMs).toBe(750);
      expect(vi.getTimerCount()).toBe(0);
      vi.advanceTimersByTime(10_000);
      service.resume();
      expect(service.session().status).toBe('paused');
      service.type(example.wrong);
      expect(service.metrics().elapsedMs).toBe(750);
      service.type(example.next);
      expect(service.layoutMismatch()).toBeNull();
      expect(service.session()).toMatchObject({ status: 'running', errors: 0, countedInputs: 2 });
      expect(service.metrics().elapsedMs).toBe(750);
    },
  );

  it('prompts before the first character without starting the clock', () => {
    service.type('r');
    expect(service.session()).toMatchObject({
      status: 'paused',
      pauseReason: 'layout',
      startedAt: null,
      input: [],
      errors: 0,
    });
    expect(service.layoutMismatch()).toBe('ru');
    vi.advanceTimersByTime(10_000);
    service.type('к');
    expect(service.session()).toMatchObject({
      status: 'running',
      startedAt: 10_000,
      pausedDurationMs: 0,
      input: ['к'],
      errors: 0,
    });
    expect(service.metrics().elapsedMs).toBe(0);
    expect(service.layoutMismatch()).toBeNull();
  });

  it.each([
    { text: 'котик', first: 'к', wrongLayout: 'o', reveal: 'а', next: 'о' },
    { text: 'hello', first: 'h', wrongLayout: 'у', reveal: 'x', next: 'e' },
  ])('reveals $text on a compatible key while preserving the pause and score', (example) => {
    service.useCustomText(example.text);
    service.type(example.first);
    vi.advanceTimersByTime(750);
    service.type(example.wrongLayout);
    const paused = service.session();
    const pausedSpeed = service.displayedSpeed();
    vi.advanceTimersByTime(10_000);

    service.type(example.reveal);

    expect(service.layoutMismatch()).toBeNull();
    expect(service.session()).toBe(paused);
    expect(service.expectedCharacter()).toBe(example.next);
    expect(service.displayedSpeed()).toBe(pausedSpeed);
    expect(service.metrics().elapsedMs).toBe(750);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(5_000);
    expect(service.metrics().elapsedMs).toBe(750);

    service.type(example.next);
    expect(service.session()).toMatchObject({
      input: [example.first, example.next],
      status: 'running',
      errors: 0,
      scoringErrors: 0,
      countedInputs: 2,
    });
    expect(service.metrics().elapsedMs).toBe(750);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('reveals an unstarted exercise without starting its clock or accepting the recovery key', () => {
    service.type('r');
    const paused = service.session();
    vi.advanceTimersByTime(10_000);
    service.type('а');

    expect(service.layoutMismatch()).toBeNull();
    expect(service.session()).toBe(paused);
    expect(service.metrics().elapsedMs).toBe(0);
    expect(vi.getTimerCount()).toBe(0);

    vi.advanceTimersByTime(2_000);
    service.type('к');
    expect(service.session()).toMatchObject({
      status: 'running',
      startedAt: 12_000,
      input: ['к'],
      errors: 0,
      scoringErrors: 0,
    });
    expect(service.metrics().elapsedMs).toBe(0);
  });

  it('reveals pending corrections without resuming or losing pause-time recovery', () => {
    injector.get(AppSettingsStore).setRecoverPauseTime(true);
    service.type('к');
    vi.advanceTimersByTime(200);
    service.type('х');
    vi.advanceTimersByTime(1_000);
    service.type('o');
    const paused = service.session();
    const recoveryRevision = service.timeRecoveryRevision();
    vi.advanceTimersByTime(5_000);

    service.type('о');

    expect(service.layoutMismatch()).toBeNull();
    expect(service.session()).toBe(paused);
    expect(service.requiresCorrection()).toBe(true);
    expect(service.timeRecoveryRevision()).toBe(recoveryRevision);
    expect(service.metrics().elapsedMs).toBe(1_200);
    expect(vi.getTimerCount()).toBe(0);

    service.erase();
    service.type('о');
    expect(service.session()).toMatchObject({ status: 'running', errors: 1 });
    expect(service.metrics().elapsedMs).toBe(400);
    expect(service.timeRecoveryRevision()).toBe(recoveryRevision + 1);
  });

  it('validates committed compositions by position, allowing mixed text and neutral symbols', () => {
    service.useCustomText('А b, В!');
    service.type('А b, D');
    expect(service.session()).toMatchObject({
      input: ['А', ' ', 'b', ',', ' '],
      status: 'paused',
      errors: 0,
    });
    expect(service.layoutMismatch()).toBe('ru');
    service.type('В!');
    expect(service.session()).toMatchObject({ status: 'finished', errors: 0 });
    expect(service.layoutMismatch()).toBeNull();
  });

  it('retains the error position and Backspace guidance through layout pauses and final errors', () => {
    service.useCustomText('кот');
    service.type('кох');
    expect(service.cursorIndex()).toBe(2);
    expect(service.expectedCharacter()).toBe('т');
    expect(service.requiresCorrection()).toBe(true);
    service.type('n');
    expect(service.layoutMismatch()).toBe('ru');
    expect(service.cursorIndex()).toBe(2);
    expect(service.session().errors).toBe(1);
    service.erase();
    expect(service.layoutMismatch()).toBeNull();
    expect(service.requiresCorrection()).toBe(false);
    expect(service.cursorIndex()).toBe(2);
    service.type('т');
    expect(service.session()).toMatchObject({ status: 'finished', errors: 1 });
    expect(service.expectedCharacter()).toBeNull();
  });

  it('keeps free typing cursor behavior while still pausing on a wrong layout', () => {
    injector.get(AppSettingsStore).setStopOnError(false);
    service.type('кх');
    expect(service.cursorIndex()).toBe(2);
    expect(service.expectedCharacter()).toBe('т');
    expect(service.requiresCorrection()).toBe(false);
    service.type('t');
    expect(service.session()).toMatchObject({ status: 'paused', errors: 1, input: ['к', 'х'] });
  });

  it('clears a layout warning when restarting or changing text language', () => {
    service.type('r');
    service.restart();
    expect(service.layoutMismatch()).toBeNull();
    expect(service.session().status).toBe('ready');
    service.type('r');
    service.changeLanguage('en');
    expect(service.layoutMismatch()).toBeNull();
    expect(service.session()).toMatchObject({ status: 'ready', text: 'hello' });
  });

  it('pauses exactly five seconds after the latest input and resumes without paused time', () => {
    service.type('к');
    vi.advanceTimersByTime(257);
    service.type('о');
    vi.advanceTimersByTime(4_999);
    expect(service.session().status).toBe('running');
    vi.advanceTimersByTime(1);
    expect(service.session()).toMatchObject({
      status: 'paused',
      pauseReason: 'idle',
      pausedAt: 5_257,
    });
    expect(service.metrics().elapsedMs).toBe(5_257);
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(20_000);
    expect(service.metrics().elapsedMs).toBe(5_257);
    service.type('т');
    expect(service.session()).toMatchObject({ status: 'running', pauseReason: null });
    expect(service.metrics().elapsedMs).toBe(5_257);
    vi.advanceTimersByTime(743);
    service.type('ик');
    expect(service.metrics().elapsedMs).toBe(6_000);
    expect(service.displayedSpeed()).toBe(50);
  });

  it('disables play before typing and still supports explicitly resuming a manual pause', () => {
    vi.advanceTimersByTime(200);
    service.togglePause();
    service.resume();
    expect(service.session()).toMatchObject({ status: 'ready', startedAt: null });
    expect(service.canTogglePause()).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    service.type('к');
    expect(service.canTogglePause()).toBe(true);
    vi.advanceTimersByTime(750);
    service.togglePause();
    expect(service.session()).toMatchObject({ status: 'paused', pauseReason: 'manual' });
    expect(service.metrics().elapsedMs).toBe(750);
    vi.advanceTimersByTime(10_000);
    service.type('х');
    expect(service.session().input).toEqual(['к']);
    expect(service.metrics().elapsedMs).toBe(750);
    expect(vi.getTimerCount()).toBe(0);
    service.togglePause();
    expect(service.session().status).toBe('running');
    vi.advanceTimersByTime(250);
    service.type('отик');
    expect(service.metrics().elapsedMs).toBe(1_000);
    expect(service.displayedSpeed()).toBe(300);
    service.togglePause();
    expect(service.session().status).toBe('finished');
  });

  it('treats running backspace as activity but keeps an idle pause while erasing', () => {
    service.type('ко');
    vi.advanceTimersByTime(4_500);
    service.erase();
    vi.advanceTimersByTime(4_999);
    expect(service.session().status).toBe('running');
    vi.advanceTimersByTime(1);
    expect(service.session().status).toBe('paused');
    vi.advanceTimersByTime(5_000);
    service.erase();
    expect(service.session().status).toBe('paused');
    expect(service.session().input).toEqual([]);
    expect(service.metrics().elapsedMs).toBe(9_500);
    expect(vi.getTimerCount()).toBe(0);
    service.type('к');
    expect(service.session().status).toBe('running');
    expect(service.metrics().elapsedMs).toBe(9_500);
  });

  it.each(['manual', 'idle'] as const)(
    'resumes a %s pause only on the next correct character, consuming it once',
    (reason) => {
      service.type('к');
      vi.advanceTimersByTime(reason === 'idle' ? 5_000 : 750);
      if (reason === 'manual') service.pause();
      const paused = service.session();
      const elapsed = service.metrics().elapsedMs;

      vi.advanceTimersByTime(10_000);
      service.type('х');
      expect(service.session()).toBe(paused);
      expect(vi.getTimerCount()).toBe(0);
      expect(service.metrics().elapsedMs).toBe(elapsed);

      service.type('о');
      expect(service.session()).toMatchObject({
        status: 'running',
        input: ['к', 'о'],
        pauseReason: null,
        errors: 0,
        countedInputs: 2,
        pausedDurationMs: 10_000,
      });
      expect(service.metrics().elapsedMs).toBe(elapsed);
      expect(vi.getTimerCount()).toBe(1);
    },
  );

  it.each(['manual', 'idle'] as const)(
    'lets a blocked error be erased during a %s pause before correct input resumes',
    (reason) => {
      service.type('кх');
      vi.advanceTimersByTime(reason === 'idle' ? 5_000 : 750);
      if (reason === 'manual') service.pause();
      const paused = service.session();
      const elapsed = service.metrics().elapsedMs;
      vi.advanceTimersByTime(10_000);

      service.type('т');
      expect(service.session()).toBe(paused);
      service.erase();
      expect(service.session()).toMatchObject({
        status: 'paused',
        pauseReason: reason,
        pausedAt: paused.pausedAt,
        input: ['к'],
        errors: 1,
      });
      expect(service.metrics().elapsedMs).toBe(elapsed);
      expect(vi.getTimerCount()).toBe(0);

      service.type('о');
      expect(service.session()).toMatchObject({ status: 'running', input: ['к', 'о'], errors: 1 });
      expect(service.metrics().elapsedMs).toBe(elapsed);
    },
  );

  it('keeps a paused mistake at the final position safe until correction', () => {
    service.useCustomText('ab');
    service.type('ax');
    service.pause();
    const paused = service.session();
    service.type('b');
    expect(service.session()).toBe(paused);
    service.erase();
    expect(service.session().status).toBe('paused');
    service.type('b');
    expect(service.session()).toMatchObject({ status: 'finished', input: ['a', 'b'], errors: 1 });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('uses the current error preferences and ignores typing beyond a blocked mistake', () => {
    service.type('кххх');
    expect(service.session().input).toEqual(['к', 'х']);
    service.type('ххх');
    expect(service.session().errors).toBe(1);
    const settings = injector.get(AppSettingsStore);
    settings.setStopOnError(false);
    service.type('ут');
    expect(service.session().input).toEqual(['к', 'х', 'у', 'т']);
    expect(service.session().errors).toBe(1);
    service.erase();
    expect(service.session().input).toEqual(['к']);
    settings.setMergeErrors(false);
    service.type('ху');
    expect(service.session().errors).toBe(3);
    service.erase();
    expect(service.session().input).toEqual(['к', 'х']);
  });

  it('can still pause after deleting every entered character', () => {
    service.type('к');
    service.erase();
    expect(service.session().input).toEqual([]);
    expect(service.canTogglePause()).toBe(true);
    service.togglePause();
    expect(service.session().status).toBe('paused');
  });

  it('preserves language on defaults reset and synchronizes text changes without resetting twice', () => {
    service.type('к');
    const initialSession = service.session();
    injector.get(AppSettingsStore).resetToDefaults();
    TestBed.tick();
    expect(service.session()).toBe(initialSession);
    injector.get(AppSettingsStore).setLanguage('en');
    TestBed.tick();
    expect(service.session()).toBe(initialSession);
    injector.get(AppSettingsStore).setTextLanguage('en');
    TestBed.tick();
    expect(service.session()).toMatchObject({ text: 'hello', input: [], status: 'ready' });
    expect(service.passage()?.language).toBe('en');
    service.type('h');
    const session = service.session();
    injector.get(AppSettingsStore).resetToDefaults();
    TestBed.tick();
    expect(service.session()).toBe(session);
    service.changeLanguage('ru');
    service.type('к');
    const russianSession = service.session();
    TestBed.tick();
    expect(service.session()).toBe(russianSession);
  });

  it('clears pause state and excluded time when restarting', () => {
    service.type('к');
    vi.advanceTimersByTime(1_000);
    service.pause();
    vi.advanceTimersByTime(10_000);
    service.resume();
    service.restart();
    expect(service.session()).toMatchObject({
      status: 'ready',
      pausedAt: null,
      pausedDurationMs: 0,
      pauseReason: null,
    });
    expect(service.metrics().elapsedMs).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(['manual', 'idle'] as const)(
    'recovers the wait before a %s pause using the mean accepted-input interval',
    (reason) => {
      injector.get(AppSettingsStore).setRecoverPauseTime(true);
      service.type('к');
      vi.advanceTimersByTime(200);
      service.type('о');
      vi.advanceTimersByTime(300);
      service.type('т');
      expect(service.averageKeyIntervalMs()).toBe(250);
      expect(service.keyIntervalSamples()).toBe(2);
      vi.advanceTimersByTime(reason === 'idle' ? 5_000 : 1_000);
      if (reason === 'manual') service.pause();
      const paused = service.session();
      expect(paused.pauseReason).toBe(reason);

      vi.advanceTimersByTime(10_000);
      service.type('х');
      expect(service.session()).toBe(paused);
      service.type('и');
      expect(service.session().status).toBe('running');
      expect(service.metrics().elapsedMs).toBe(750);
      expect(service.session().recoveredDurationMs).toBe(reason === 'idle' ? 4_750 : 750);
      expect(service.timeRecoveryRevision()).toBe(1);
      expect(service.displayedSpeed()).toBe(320);
      expect(service.averageKeyIntervalMs()).toBe(250);
      expect(service.keyIntervalSamples()).toBe(2);
      expect(vi.getTimerCount()).toBe(1);

      vi.advanceTimersByTime(250);
      service.type('к');
      expect(service.metrics().elapsedMs).toBe(1_000);
      expect(service.displayedSpeed()).toBe(300);
      expect(service.keyIntervalSamples()).toBe(3);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it('preserves ordinary elapsed time when recovery is disabled while still recording cadence', () => {
    service.type('к');
    vi.advanceTimersByTime(200);
    service.type('о');
    vi.advanceTimersByTime(300);
    service.type('т');
    vi.advanceTimersByTime(5_000);
    vi.advanceTimersByTime(10_000);
    service.type('и');

    expect(service.metrics().elapsedMs).toBe(5_500);
    expect(service.timeRecoveryRevision()).toBe(0);
    expect(service.averageKeyIntervalMs()).toBe(250);
    expect(service.keyIntervalSamples()).toBe(2);
    expect(service.session().pendingPauseRecovery).toBe(false);
    expect(service.session().recoveredDurationMs).toBe(0);
  });

  it('waits for accepted input after explicit Resume before applying recovery', () => {
    injector.get(AppSettingsStore).setRecoverPauseTime(true);
    service.type('к');
    vi.advanceTimersByTime(200);
    service.type('о');
    vi.advanceTimersByTime(300);
    service.type('т');
    vi.advanceTimersByTime(1_000);
    service.pause();
    vi.advanceTimersByTime(5_000);
    service.resume();
    expect(service.metrics().elapsedMs).toBe(1_500);
    expect(service.session().pendingPauseRecovery).toBe(true);

    vi.advanceTimersByTime(1_000);
    service.type('и');
    expect(service.metrics().elapsedMs).toBe(750);
    expect(service.displayedSpeed()).toBe(320);
    expect(service.session().pendingPauseRecovery).toBe(false);
    vi.advanceTimersByTime(250);
    service.type('к');
    expect(service.metrics().elapsedMs).toBe(1_000);
    expect(service.averageKeyIntervalMs()).toBe(250);
  });

  it('keeps ordinary pause timing until a usable cadence sample exists', () => {
    injector.get(AppSettingsStore).setRecoverPauseTime(true);
    service.type('к');
    vi.advanceTimersByTime(1_000);
    service.pause();
    vi.advanceTimersByTime(10_000);
    service.type('о');
    expect(service.metrics().elapsedMs).toBe(1_000);
    expect(service.keyIntervalSamples()).toBe(0);
    expect(service.averageKeyIntervalMs()).toBe(0);

    vi.advanceTimersByTime(200);
    service.type('т');
    expect(service.averageKeyIntervalMs()).toBe(200);
    expect(service.keyIntervalSamples()).toBe(1);
  });

  it('recovers repeated pauses from the newly recorded elapsed position without double discounts', () => {
    injector.get(AppSettingsStore).setRecoverPauseTime(true);
    service.useCustomText('abcdefg');
    service.type('a');
    vi.advanceTimersByTime(200);
    service.type('b');
    vi.advanceTimersByTime(1_000);
    service.pause();
    vi.advanceTimersByTime(2_000);
    service.type('c');
    expect(service.metrics().elapsedMs).toBe(400);
    expect(service.session().recoveredDurationMs).toBe(800);

    vi.advanceTimersByTime(200);
    service.type('d');
    expect(service.metrics().elapsedMs).toBe(600);
    vi.advanceTimersByTime(1_000);
    service.pause();
    vi.advanceTimersByTime(2_000);
    service.resume();
    vi.advanceTimersByTime(300);
    service.pause();
    vi.advanceTimersByTime(2_000);
    service.type('e');
    expect(service.metrics().elapsedMs).toBe(800);
    expect(service.session().recoveredDurationMs).toBe(1_900);
    expect(service.session().pausedDurationMs - service.session().recoveredDurationMs).toBe(6_000);
    expect(service.averageKeyIntervalMs()).toBe(200);
    expect(service.keyIntervalSamples()).toBe(2);
    vi.advanceTimersByTime(200);
    service.type('f');
    expect(service.metrics().elapsedMs).toBe(1_000);
    expect(service.session().recoveredDurationMs).toBe(1_900);
  });

  it('leaves paused corrections and blocked input alone until the next accepted character', () => {
    injector.get(AppSettingsStore).setRecoverPauseTime(true);
    service.useCustomText('abcdefg');
    service.type('a');
    vi.advanceTimersByTime(200);
    service.type('b');
    vi.advanceTimersByTime(200);
    service.type('x');
    vi.advanceTimersByTime(1_000);
    service.pause();
    vi.advanceTimersByTime(5_000);
    const paused = service.session();
    service.type('d');
    expect(service.session()).toBe(paused);
    service.erase();
    expect(service.session().status).toBe('paused');
    expect(service.metrics().elapsedMs).toBe(1_400);
    expect(service.keyIntervalSamples()).toBe(2);
    expect(vi.getTimerCount()).toBe(0);
    service.type('c');
    expect(service.metrics().elapsedMs).toBe(600);
    expect(service.averageKeyIntervalMs()).toBe(200);
    expect(service.keyIntervalSamples()).toBe(2);
  });

  it.each(['restart', 'custom text', 'default text', 'next text'] as const)(
    '%s clears learned cadence and pending recovery',
    (action) => {
      injector.get(AppSettingsStore).setRecoverPauseTime(true);
      service.type('к');
      vi.advanceTimersByTime(200);
      service.type('о');
      service.pause();
      expect(service.averageKeyIntervalMs()).toBe(200);

      if (action === 'restart') service.restart();
      else if (action === 'custom text') service.useCustomText('hello');
      else if (action === 'default text') service.useDefaultText();
      else service.nextText();
      expect(service.session()).toMatchObject({
        status: 'ready',
        lastInputAt: null,
        lastInputElapsedMs: null,
        pendingPauseRecovery: false,
      });
      expect(service.keyIntervalSamples()).toBe(0);
      expect(service.averageKeyIntervalMs()).toBe(0);
      expect(service.metrics().elapsedMs).toBe(0);
      expect(service.displayedSpeed()).toBe(0);
    },
  );
});

describe('practice language with an older offline catalog', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideTranslateService(), TypingSessionStore] });
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    localStorage.clear();
    window.history.replaceState(null, '', '/');
    vi.unstubAllGlobals();
  });

  it('opens a cached catalog without Portugal texts and persists a safe reload choice', async () => {
    window.history.replaceState(null, '', '/pt-pt/practice/');
    const texts = PRACTICE_TEXTS.filter((text) => text.language !== 'pt-PT');
    localStorage.setItem(
      'typica.catalog.v1',
      JSON.stringify({
        languages: [{ code: 'en', nativeName: 'English', direction: 'ltr' }],
        texts: texts.map((text) => ({ ...text, versionId: `cached-${text.id}` })),
      }),
    );
    localStorage.setItem('typica.language', 'pt-PT');
    localStorage.setItem('typica.textLanguage', 'pt-PT');
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('offline'))),
    );
    const catalog = TestBed.inject(CatalogService);
    await catalog.load();
    expect(catalog.cached()).toBe(true);
    TestBed.inject(TextSourceService).setTexts(catalog.data().texts as PracticeText[]);
    const settings = TestBed.inject(AppSettingsStore);
    settings.initialize();
    const trainer = TestBed.inject(TypingSessionStore);
    TestBed.tick();
    expect(trainer.passage()?.language).toBe('en');
    expect(settings.textLanguage()).toBe('en');
    expect(settings.language()).toBe('pt-PT');
    expect(localStorage.getItem('typica.textLanguage')).toBe('en');
    expect(localStorage.getItem('typica.language')).toBe('pt-PT');

    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [provideTranslateService(), TypingSessionStore] });
    TestBed.inject(TextSourceService).setTexts(texts);
    TestBed.inject(AppSettingsStore).initialize();
    expect(TestBed.inject(TypingSessionStore).passage()?.language).toBe('en');
  });

  it('retains the current Brazil exercise when an unavailable language is requested', () => {
    TestBed.inject(TextSourceService).setTexts(
      PRACTICE_TEXTS.filter((text) => text.language === 'pt'),
    );
    const settings = TestBed.inject(AppSettingsStore);
    settings.initialize();
    settings.setLanguage('pt-PT');
    settings.setTextLanguage('pt');
    const trainer = TestBed.inject(TypingSessionStore);
    TestBed.tick();
    trainer.type(trainer.expectedCharacter()!);
    const session = trainer.session();
    const passage = trainer.passage();

    trainer.changeLanguage('pt-PT');
    expect(settings.textLanguage()).toBe('pt');
    expect(trainer.session()).toBe(session);
    settings.setTextLanguage('pt-PT');
    TestBed.tick();
    expect(settings.textLanguage()).toBe('pt');
    expect(trainer.session()).toBe(session);
    expect(trainer.passage()).toBe(passage);
    expect(settings.language()).toBe('pt-PT');
    expect(localStorage.getItem('typica.textLanguage')).toBe('pt');
  });
});
