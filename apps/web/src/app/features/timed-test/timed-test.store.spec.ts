import { EnvironmentInjector, Injector, signal, type DestroyableInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type { TimedTestSnapshot, TimedTestEvent, TimedTestPreview } from '@typica/contracts';
import {
  createTimedSession,
  eraseTimedText,
  getTimedMetrics,
  MAX_TIMED_INPUT_UNITS,
  refreshTimedSession,
  typeTimedText,
} from '@typica/typing-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppSettingsStore, type Language } from '../../state/app-settings.store';
import { HistoryService } from '../history/history.service';
import { TimedTestStore } from './timed-test.store';
import { AnalyticsService } from '../../analytics/analytics.service';

const EPOCH = 1_800_000_000_000;
const OPTIONS = { language: 'en' as const, numbers: false, punctuation: false };
const TEXT = 'cat dog mouse bird '.repeat(200).trim();
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const reply = (body: unknown, status = 200): Response =>
  ({ ok: status >= 200 && status < 300, status, json: async () => body }) as Response;
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
};

function snapshot(overrides: Partial<TimedTestSnapshot> = {}): TimedTestSnapshot {
  return {
    id: 'session-1',
    options: OPTIONS,
    status: 'ready',
    text: TEXT,
    metrics: null,
    durationMs: 30_000,
    serverNow: EPOCH + performance.now(),
    startedAt: null,
    deadlineAt: null,
    submitDeadlineAt: null,
    maxInputUnits: MAX_TIMED_INPUT_UNITS,
    ...overrides,
  };
}

function preview(options = OPTIONS): TimedTestPreview {
  return {
    id: 'session-1',
    options,
    text: TEXT,
    previewToken: JSON.stringify(options),
    expiresAt: EPOCH + 86_400_000,
  };
}

function started(startedAt = EPOCH, serverNow = EPOCH + performance.now()): TimedTestSnapshot {
  return snapshot({
    status: 'running',
    text: undefined,
    startedAt,
    deadlineAt: startedAt + 30_000,
    submitDeadlineAt: startedAt + 150_000,
    serverNow,
  });
}

describe('TimedTestStore preview and attempt protocol', () => {
  let injector: DestroyableInjector;
  let store: InstanceType<typeof TimedTestStore>;
  let destroyed: boolean;
  let serverStartedAt: number | null;
  let transport: ReturnType<typeof vi.fn>;
  let analytics: {
    practiceStarted: ReturnType<typeof vi.fn>;
    practiceCompleted: ReturnType<typeof vi.fn>;
  };
  let guest: { ensureGuest: ReturnType<typeof vi.fn>; invalidateGuest: ReturnType<typeof vi.fn> };
  const calls = (transport: ReturnType<typeof vi.fn>, suffix: string) =>
    transport.mock.calls.filter(([url]) => String(url).endsWith(suffix));

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
    serverStartedAt = null;
    guest = { ensureGuest: vi.fn().mockResolvedValue(undefined), invalidateGuest: vi.fn() };
    analytics = { practiceStarted: vi.fn(), practiceCompleted: vi.fn() };
    transport = vi.fn(async (url: string, init?: RequestInit): Promise<Response> => {
      expect(init?.method).toBe('POST');
      if (url.endsWith('/abandon')) return reply(undefined, 204);
      if (url === '/api/timed-tests/preview') return reply(preview(JSON.parse(String(init?.body))));
      if (url === '/api/timed-tests') {
        serverStartedAt = null;
        return reply(
          snapshot({ options: JSON.parse(JSON.parse(String(init?.body)).previewToken) }),
        );
      }
      if (url.endsWith('/start')) {
        expect(init?.body).toBe('{}');
        serverStartedAt ??= EPOCH + performance.now();
        return reply(started(serverStartedAt));
      }
      if (url.endsWith('/finish')) {
        expect(serverStartedAt).not.toBeNull();
        if (EPOCH + performance.now() < serverStartedAt! + 30_000) return reply({}, 409);
        const body = JSON.parse(String(init?.body)) as { events: TimedTestEvent[] };
        expect(Object.keys(body)).toEqual(['events']);
        let session = createTimedSession(OPTIONS, TEXT);
        for (const event of body.events) {
          session =
            event.type === 'erase'
              ? eraseTimedText(session, serverStartedAt!)
              : typeTimedText(session, event.value, serverStartedAt!, { extend: false });
        }
        session = refreshTimedSession(session, serverStartedAt! + 30_000);
        return reply(
          snapshot({
            ...started(serverStartedAt!),
            status: 'finished',
            text: undefined,
            metrics: getTimedMetrics(session, serverStartedAt! + 30_000),
          }),
        );
      }
      throw new Error(`Unexpected request ${url}`);
    });
    vi.stubGlobal('fetch', transport);
    TestBed.configureTestingModule({
      providers: [{ provide: AnalyticsService, useValue: analytics }],
    });
    injector = Injector.create({
      parent: TestBed.inject(EnvironmentInjector),
      providers: [
        TimedTestStore,
        { provide: AppSettingsStore, useValue: { textLanguage: signal<Language>('en') } },
        { provide: HistoryService, useValue: guest },
      ],
    });
    store = injector.get(TimedTestStore);
    store.initialize();
    destroyed = false;
    await settle();
  });

  it('prepares history replay options once after page inputs are bound', async () => {
    injector.destroy();
    await settle();
    transport.mockClear();
    injector = Injector.create({
      parent: TestBed.inject(EnvironmentInjector),
      providers: [
        TimedTestStore,
        { provide: AppSettingsStore, useValue: { textLanguage: signal<Language>('en') } },
        { provide: HistoryService, useValue: guest },
      ],
    });
    store = injector.get(TimedTestStore);
    await settle();
    expect(transport).not.toHaveBeenCalled();
    const options = { language: 'fr' as const, numbers: true, punctuation: true };
    store.initialize(options);
    store.initialize();
    await settle();
    expect(calls(transport, '/preview')).toHaveLength(1);
    expect(calls(transport, '/timed-tests')).toHaveLength(0);
    expect(JSON.parse(String(calls(transport, '/preview')[0][1].body))).toEqual(options);
    expect(store.session().options).toEqual(options);
  });

  afterEach(() => {
    if (!destroyed) injector.destroy();
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('shows stateless server text and creates only on accepted input without generating words', async () => {
    expect(guest.ensureGuest).toHaveBeenCalledOnce();
    expect(store.status()).toBe('ready');
    expect(store.text()).toBe(TEXT);
    store.type(' ');
    store.erase();
    expect(transport).toHaveBeenCalledTimes(1);
    expect(analytics.practiceStarted).not.toHaveBeenCalled();
    const random = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('No client generation');
    });
    store.type('cat');
    expect(store.input()).toEqual(['c', 'a', 't']);
    await settle();
    expect(store.status()).toBe('running');
    expect(calls(transport, '/start')).toHaveLength(1);
    expect(store.journalUnits()).toBe(3);
    expect(random).not.toHaveBeenCalled();
    expect(analytics.practiceStarted).toHaveBeenCalledExactlyOnceWith({
      mode: 'timed',
      language: 'en',
      source: 'generated',
    });
  });

  it('makes one preview and three attempt requests and submits the bounded action journal at the end', async () => {
    store.type('x');
    store.erase();
    store.type('cat dog');
    await settle();
    await vi.advanceTimersByTimeAsync(29_999);
    expect(transport).toHaveBeenCalledTimes(3);
    expect(store.status()).toBe('running');
    await vi.advanceTimersByTimeAsync(1);
    expect(store.status()).toBe('finalizing');
    expect(store.inputBlocked()).toBe(true);
    await vi.advanceTimersByTimeAsync(25);
    expect(store.status()).toBe('finished');
    expect(transport.mock.calls.map(([url]) => url)).toEqual([
      '/api/timed-tests/preview',
      '/api/timed-tests',
      '/api/timed-tests/session-1/start',
      '/api/timed-tests/session-1/finish',
    ]);
    expect(JSON.parse(String(calls(transport, '/finish')[0][1]?.body))).toEqual({
      events: [{ type: 'type', value: 'x' }, { type: 'erase' }, { type: 'type', value: 'cat dog' }],
    });
    expect(store.metrics()).toMatchObject({
      elapsedMs: 30_000,
      correctCharacters: 7,
      correctedErrors: 1,
      errors: 1,
      remainingErrors: 0,
    });
    expect(analytics.practiceStarted).toHaveBeenCalledTimes(1);
    expect(analytics.practiceCompleted).toHaveBeenCalledExactlyOnceWith({
      mode: 'timed',
      language: 'en',
      source: 'generated',
    });
  });

  it('never extends local typing for a slow start ACK and waits conservatively before finishing', async () => {
    const ack = deferred<Response>();
    transport
      .mockImplementationOnce(transport.getMockImplementation()!)
      .mockImplementationOnce(() => ack.promise);
    store.type('c');
    await vi.advanceTimersByTimeAsync(2_000);
    store.type('a');
    serverStartedAt = EPOCH;
    ack.resolve(reply(started(EPOCH, EPOCH)));
    await settle();
    expect(store.remainingMs()).toBe(28_000);
    expect(store.input()).toEqual(['c', 'a']);
    await vi.advanceTimersByTimeAsync(28_000);
    expect(store.status()).toBe('finalizing');
    store.type('t');
    expect(store.input()).toEqual(['c', 'a']);
    expect(calls(transport, '/finish')).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(2_025);
    expect(calls(transport, '/finish')).toHaveLength(1);
    expect(store.status()).toBe('finished');
  });

  it('retries the same start once after a lost acknowledgement without resetting local time', async () => {
    transport
      .mockImplementationOnce(transport.getMockImplementation()!)
      .mockRejectedValueOnce(new TypeError('Lost ACK'));
    store.type('c');
    await settle();
    expect(calls(transport, '/start')).toHaveLength(2);
    expect(calls(transport, '/start').map(([, init]) => init?.body)).toEqual(['{}', '{}']);
    await vi.advanceTimersByTimeAsync(30_025);
    expect(store.status()).toBe('finished');
    expect(store.metrics().typedCharacters).toBe(1);
  });

  it('retries an identical finish payload and accepts only the server metrics', async () => {
    store.type('cat');
    await settle();
    const metrics = {
      ...getTimedMetrics(createTimedSession(OPTIONS, TEXT), 0),
      elapsedMs: 30_000,
      charactersPerMinute: 123,
      correctedErrors: 7,
    };
    transport
      .mockRejectedValueOnce(new TypeError('Lost finish ACK'))
      .mockResolvedValueOnce(reply(snapshot({ ...started(EPOCH), status: 'finished', metrics })));
    await vi.advanceTimersByTimeAsync(30_025);
    const requests = calls(transport, '/finish');
    expect(requests).toHaveLength(2);
    expect(requests[0][1]?.body).toBe(requests[1][1]?.body);
    expect(store.status()).toBe('finished');
    expect(store.metrics()).toEqual(metrics);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls(transport, '/finish')).toHaveLength(2);
    expect(analytics.practiceCompleted).toHaveBeenCalledTimes(1);
  });

  it.each(['start', 'finish'])(
    'shows no confirmed result after a repeated %s failure',
    async (phase) => {
      if (phase === 'finish') {
        store.type('c');
        await settle();
      }
      if (phase === 'start') transport.mockImplementationOnce(transport.getMockImplementation()!);
      transport
        .mockRejectedValueOnce(new TypeError('Offline'))
        .mockRejectedValueOnce(new TypeError('Offline'));
      if (phase === 'start') {
        store.type('c');
        await settle();
      } else await vi.advanceTimersByTimeAsync(30_025);
      expect(store.status()).toBe('error');
      expect(store.statusMessage()).toBe('timed.connectionError');
      expect(store.inputBlocked()).toBe(true);
      expect(store.input()).toEqual(['c']);
      store.type('a');
      await vi.advanceTimersByTimeAsync(60_000);
      expect(store.status()).toBe('error');
      expect(store.input()).toEqual(['c']);
      expect(calls(transport, `/${phase}`)).toHaveLength(2);
      expect(analytics.practiceCompleted).not.toHaveBeenCalled();
    },
  );

  it.each([401, 409, 429])('does not retry a rejected start (%i)', async (status) => {
    transport
      .mockImplementationOnce(transport.getMockImplementation()!)
      .mockResolvedValueOnce(reply({}, status));
    store.type('c');
    await settle();
    expect(calls(transport, '/start')).toHaveLength(1);
    expect(store.status()).toBe('error');
    expect(guest.invalidateGuest).toHaveBeenCalledTimes(status === 401 ? 1 : 0);
  });

  it('bounds slow requests to two five-second attempts', async () => {
    const original = transport.getMockImplementation() as (
      url: string,
      init?: RequestInit,
    ) => Promise<Response>;
    transport
      .mockImplementation(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener(
              'abort',
              () => reject(new DOMException('Aborted', 'AbortError')),
              { once: true },
            );
          }),
      )
      .mockImplementationOnce(original);
    store.type('c');
    await vi.advanceTimersByTimeAsync(9_999);
    expect(store.status()).toBe('running');
    await vi.advanceTimersByTimeAsync(1);
    expect(store.status()).toBe('error');
    expect(calls(transport, '/start')).toHaveLength(2);
    expect(store.inputBlocked()).toBe(true);
  });

  it('counts erase and multigrapheme input against the journal ceiling', async () => {
    for (let i = 0; i < 758; i++) {
      store.type('x');
      store.erase();
    }
    expect(store.journalUnits()).toBe(MAX_TIMED_INPUT_UNITS);
    expect(store.inputBlocked()).toBe(true);
    store.type('cat');
    expect(store.input()).toEqual([]);
    await settle();
    await vi.advanceTimersByTimeAsync(30_025);
    expect(JSON.parse(String(calls(transport, '/finish')[0][1]?.body)).events).toHaveLength(1516);
    expect(store.status()).toBe('finished');
  });

  it('rejects oversized and control input while preserving supported grapheme composition', () => {
    store.type('abcdefghijk');
    store.type('\n');
    store.type('\u200b');
    store.type('e' + '\u0301'.repeat(128));
    expect(store.journalUnits()).toBe(0);
    store.type('é');
    expect(store.input()).toEqual(['é']);
    expect(store.journalUnits()).toBe(1);
  });

  it('freezes elapsed time and ignores late typing even when the tab clock refresh is delayed', async () => {
    store.type('c');
    await settle();
    vi.spyOn(performance, 'now').mockReturnValue(31_000);
    store.type('a');
    await settle();
    expect(store.input()).toEqual(['c']);
    expect(store.metrics().elapsedMs).toBe(30_000);
    expect(store.status()).toBe('finished');
  });

  it('does not replace a new session with an old start response', async () => {
    const ack = deferred<Response>();
    transport
      .mockImplementationOnce(transport.getMockImplementation()!)
      .mockImplementationOnce(() => ack.promise);
    store.type('c');
    await settle();
    store.restart();
    await settle();
    expect(store.status()).toBe('ready');
    ack.resolve(reply(started()));
    await settle();
    expect(store.status()).toBe('ready');
    expect(store.input()).toEqual([]);
    expect(analytics.practiceCompleted).not.toHaveBeenCalled();
    expect(store.journalUnits()).toBe(0);
    expect(calls(transport, '/abandon')).toHaveLength(1);
  });

  it('does not display a late finish after the user restarts', async () => {
    store.type('c');
    await settle();
    const result = deferred<Response>();
    transport.mockImplementationOnce(() => result.promise);
    await vi.advanceTimersByTimeAsync(30_025);
    expect(store.status()).toBe('finalizing');
    store.restart();
    await settle();
    result.resolve(
      reply(
        snapshot({
          status: 'finished',
          metrics: getTimedMetrics(createTimedSession(OPTIONS, TEXT), 0),
        }),
      ),
    );
    await settle();
    expect(store.status()).toBe('ready');
    expect(store.input()).toEqual([]);
  });

  it('keeps only the latest overlapping preview without creating or abandoning attempts', async () => {
    const preparation = deferred<Response>();
    const original = transport.getMockImplementation() as (
      url: string,
      init?: RequestInit,
    ) => Promise<Response>;
    let preparations = 0;
    transport.mockImplementation((url: string, init?: RequestInit) => {
      if (url === '/api/timed-tests/preview' && ++preparations === 1) return preparation.promise;
      return original(url, init);
    });
    store.configure({ numbers: true });
    await settle();
    store.configure({ punctuation: true });
    await settle();
    expect(store.status()).toBe('ready');
    preparation.resolve(reply(preview({ ...OPTIONS, numbers: true })));
    await settle();
    expect(store.numbers()).toBe(true);
    expect(store.punctuation()).toBe(true);
    expect(store.snapshot()).toBeNull();
    expect(calls(transport, '/timed-tests')).toHaveLength(0);
    expect(calls(transport, '/abandon')).toHaveLength(0);
  });

  it('creates no attempt across options, languages and restarts until a printable character is accepted', async () => {
    for (const options of [{ numbers: true }, { punctuation: true }, { language: 'ru' as const }]) {
      store.configure(options);
      await settle();
      store.erase();
      store.type(' ');
      store.type('\n');
    }
    store.restart();
    await settle();
    expect(calls(transport, '/timed-tests')).toHaveLength(0);
    expect(calls(transport, '/start')).toHaveLength(0);
    expect(calls(transport, '/abandon')).toHaveLength(0);
    expect(store.snapshot()).toBeNull();
    expect(store.remainingMs()).toBe(30_000);
    store.type('c');
    await settle();
    expect(calls(transport, '/timed-tests')).toHaveLength(1);
    expect(calls(transport, '/start')).toHaveLength(1);
    expect(store.language()).toBe('ru');
  });

  it('preserves the preview, first characters, corrections and timer while creation is pending', async () => {
    const creation = deferred<Response>();
    transport.mockImplementationOnce(() => creation.promise);
    store.type('c');
    await vi.advanceTimersByTimeAsync(2_000);
    store.type('x');
    store.erase();
    store.type('at');
    expect(store.snapshot()).toBeNull();
    expect(store.input()).toEqual(['c', 'a', 't']);
    expect(store.remainingMs()).toBe(28_000);
    expect(store.text()).toBe(TEXT);
    creation.resolve(reply(snapshot()));
    await settle();
    expect(store.status()).toBe('running');
    expect(store.input()).toEqual(['c', 'a', 't']);
    expect(store.remainingMs()).toBe(28_000);
    await vi.advanceTimersByTimeAsync(30_025);
    expect(store.status()).toBe('finished');
    expect(store.metrics().correctCharacters).toBe(3);
    expect(store.metrics().correctedErrors).toBe(1);
  });

  it('retries a lost creation acknowledgement with the same token and accepts reordered persisted options', async () => {
    transport
      .mockRejectedValueOnce(new TypeError('Lost create ACK'))
      .mockResolvedValueOnce(
        reply(snapshot({ options: { numbers: false, language: 'en', punctuation: false } })),
      );
    store.type('c');
    await settle();
    expect(calls(transport, '/timed-tests')).toHaveLength(2);
    expect(calls(transport, '/timed-tests').map(([, init]) => init?.body)).toEqual([
      JSON.stringify({ previewToken: preview().previewToken }),
      JSON.stringify({ previewToken: preview().previewToken }),
    ]);
    expect(calls(transport, '/start')).toHaveLength(1);
    expect(store.input()).toEqual(['c']);
    expect(store.status()).toBe('running');
    await vi.advanceTimersByTimeAsync(30_025);
    expect(store.status()).toBe('finished');
    expect(store.metrics().typedCharacters).toBe(1);
  });

  it.each([
    { ...OPTIONS, language: 'ru' as const },
    { ...OPTIONS, numbers: true },
    { ...OPTIONS, punctuation: true },
  ])('rejects a creation acknowledgement with different option values: %j', async (options) => {
    transport.mockResolvedValueOnce(reply(snapshot({ options })));
    store.type('c');
    await settle();
    expect(calls(transport, '/timed-tests')).toHaveLength(1);
    expect(calls(transport, '/start')).toHaveLength(0);
    expect(store.status()).toBe('error');
    expect(store.snapshot()).toBeNull();
    expect(store.input()).toEqual(['c']);
    expect(analytics.practiceCompleted).not.toHaveBeenCalled();
  });

  it('abandons an obsolete creation acknowledgement without changing the replacement preview', async () => {
    const creation = deferred<Response>();
    transport.mockImplementationOnce(() => creation.promise);
    store.type('c');
    store.restart();
    await settle();
    creation.resolve(reply(snapshot({ id: 'discarded' })));
    await settle();
    expect(store.status()).toBe('ready');
    expect(store.input()).toEqual([]);
    expect(store.snapshot()).toBeNull();
    expect(calls(transport, '/discarded/abandon')).toHaveLength(1);
    expect(calls(transport, '/start')).toHaveLength(0);
  });

  it('fails preparation without creating an attempt and supports explicit retry', async () => {
    const original = transport.getMockImplementation() as (
      url: string,
      init?: RequestInit,
    ) => Promise<Response>;
    transport.mockImplementation((url: string, init?: RequestInit) =>
      url === '/api/timed-tests/preview'
        ? Promise.reject(new TypeError('Offline'))
        : original(url, init),
    );
    store.restart();
    await settle();
    expect(store.status()).toBe('error');
    expect(store.inputBlocked()).toBe(true);
    transport.mockImplementation(original);
    store.restart();
    await settle();
    expect(store.status()).toBe('ready');
    expect(store.journalUnits()).toBe(0);
  });

  it('aborts pending start on destruction and never submits a later result', async () => {
    const ack = deferred<Response>();
    transport
      .mockImplementationOnce(transport.getMockImplementation()!)
      .mockImplementationOnce(() => ack.promise);
    store.type('c');
    await settle();
    const signal = calls(transport, '/start')[0][1]?.signal;
    injector.destroy();
    destroyed = true;
    expect(signal?.aborted).toBe(true);
    ack.resolve(reply(started()));
    await settle();
    await vi.advanceTimersByTimeAsync(40_000);
    expect(calls(transport, '/finish')).toHaveLength(0);
    expect(calls(transport, '/abandon')).toHaveLength(1);
  });
});
