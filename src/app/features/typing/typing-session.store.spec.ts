import { EnvironmentInjector, Injector, signal, type DestroyableInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TextSourceService } from './data/text-source.service';
import { TypingSessionStore } from './typing-session.store';
import { AppSettingsStore } from '../../state/app-settings.store';

function settingsMock() {
  const language = signal<'ru' | 'en'>('ru');
  const stopOnError = signal(true);
  const mergeErrors = signal(true);
  return {
    language,
    textLanguage: language,
    stopOnError,
    mergeErrors,
    setLanguage: (value: 'ru' | 'en') => language.set(value),
    resetToDefaults: () => {
      language.set('en');
      stopOnError.set(true);
      mergeErrors.set(true);
    },
    setStopOnError: (value: boolean) => stopOnError.set(value),
    setMergeErrors: (value: boolean) => mergeErrors.set(value),
  };
}

function sourceMock(text: string) {
  const getTexts = (language: 'ru' | 'en') => [
    {
      id: language + '-001',
      text: language === 'ru' ? text : 'hello',
      language,
      title: 'Test',
      category: 'nature',
      source: { kind: 'original' },
    },
  ];
  return {
    getTexts,
    getRandomText: vi.fn((language: 'ru' | 'en', excludeId?: string) =>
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

  it.each(['ru', 'en'] as const)(
    'starts with a random passage from the full %s catalog',
    (language) => {
      const settings = settingsMock();
      settings.setLanguage(language);
      const source = new TextSourceService();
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
        expect(other.passage()).toEqual(source.getTexts(language).at(-1));
        expect(random).toHaveBeenCalledTimes(1);
      } finally {
        otherInjector.destroy();
        random.mockRestore();
      }
    },
  );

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
    service.type('x');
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
      service.type('x');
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
      service.type('кx');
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
    service.type('кxxx');
    expect(service.session().input).toEqual(['к', 'x']);
    service.type('xxx');
    expect(service.session().errors).toBe(1);
    const settings = injector.get(AppSettingsStore);
    settings.setStopOnError(false);
    service.type('yт');
    expect(service.session().input).toEqual(['к', 'x', 'y', 'т']);
    expect(service.session().errors).toBe(1);
    service.erase();
    expect(service.session().input).toEqual(['к']);
    settings.setMergeErrors(false);
    service.type('xy');
    expect(service.session().errors).toBe(3);
    service.erase();
    expect(service.session().input).toEqual(['к', 'x']);
  });

  it('can still pause after deleting every entered character', () => {
    service.type('к');
    service.erase();
    expect(service.session().input).toEqual([]);
    expect(service.canTogglePause()).toBe(true);
    service.togglePause();
    expect(service.session().status).toBe('paused');
  });

  it('synchronizes a defaults reset to English without resetting twice', () => {
    service.type('к');
    injector.get(AppSettingsStore).resetToDefaults();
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
});
