import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AttemptFinish } from '@typica/contracts';
import { HistoryService } from './history.service';

const finished = (): AttemptFinish => ({
  id: 'aa08c7da-01c2-4a20-aad5-691253470c62',
  origin: 'custom',
  textVersionId: null,
  language: 'en',
  totalCharacters: 4,
  startedAt: '2026-10-09T12:00:00.000Z',
  finishedAt: '2026-10-09T12:00:02.000Z',
  activeDurationMs: 2000,
  rules: { stopOnError: true, mergeErrors: true, recoverPauseTime: false },
  keyboardPlatform: 'mac',
  typedCharacters: 4,
  correctCharacters: 4,
  scoringErrors: 1,
  displayErrors: 1,
  countedInputs: 5,
  averageKeyIntervalMs: 500,
  keyIntervalSamples: 3,
  pausedDurationMs: 0,
  recoveredDurationMs: 0,
  rulesChanges: [],
  assessment: null,
});
const response = (body: unknown = {}, status = 200) =>
  Promise.resolve(
    new Response(
      JSON.stringify(
        body && typeof body === 'object' && Object.keys(body).length === 0
          ? { id: 'guest-profile' }
          : body,
      ),
      { status },
    ),
  );
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};

const storedWrites = () =>
  Object.keys(localStorage)
    .filter((key) => key.startsWith('typica.attempt-outbox.v2:'))
    .map((key) => JSON.parse(localStorage.getItem(key)!));

describe('HistoryService durable delivery', () => {
  let locksDescriptor: PropertyDescriptor | undefined;
  beforeEach(() => {
    locksDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'locks');
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    if (locksDescriptor) Object.defineProperty(window.navigator, 'locks', locksDescriptor);
    else Reflect.deleteProperty(window.navigator, 'locks');
  });
  it('serializes guest bootstrap across tabs so both requests resume the same cookie owner', async () => {
    let tail = Promise.resolve<unknown>(undefined);
    const request = vi.fn((_name: string, _options: unknown, action: () => Promise<void>) => {
      const result = tail.then(action);
      tail = result.catch(() => undefined);
      return result;
    });
    Object.defineProperty(window.navigator, 'locks', { configurable: true, value: { request } });
    let releaseFirst!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let cookie: string | null = null;
    let created = 0;
    const owners: string[] = [];
    const fetcher = vi.fn(async (url: string) => {
      if (url.endsWith('/guest')) {
        const incoming = cookie;
        if (owners.length === 0) await gate;
        cookie = incoming ?? `guest-${++created}`;
        owners.push(cookie);
        return new Response(JSON.stringify({ id: cookie }));
      }
      if (url.includes('/history'))
        return new Response(JSON.stringify({ items: [], total: 0, page: 1, pageSize: 20 }));
      return new Response(JSON.stringify({ completedTextIds: [], lastStartedTextId: null }));
    });
    vi.stubGlobal('fetch', fetcher);
    const first = TestBed.inject(HistoryService);
    const second = TestBed.runInInjectionContext(() => new HistoryService());
    first.initialize();
    second.initialize();
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/guest'))).toHaveLength(1);
    releaseFirst();
    await Promise.all([first.load(), second.load()]);
    expect(owners).toEqual(['guest-1', 'guest-1']);
    expect(created).toBe(1);
    expect(request.mock.calls.every(([name]) => name === 'typica.guest')).toBe(true);
  });
  it('falls back when the browser cannot acquire a guest lock', async () => {
    const request = vi.fn(() =>
      Promise.reject(new DOMException('Locks unavailable', 'SecurityError')),
    );
    Object.defineProperty(window.navigator, 'locks', { configurable: true, value: { request } });
    const fetcher = vi.fn((url: string) =>
      response(url.endsWith('/progress') ? { completedTextIds: [], lastStartedTextId: null } : {}),
    );
    vi.stubGlobal('fetch', fetcher);
    const service = TestBed.inject(HistoryService);
    service.initialize();
    await settle();
    expect(request).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/guest'))).toHaveLength(1);
  });
  it('does not repeat a failed guest HTTP request through the unavailable-lock fallback', async () => {
    const request = vi.fn((_name: string, _options: unknown, action: () => Promise<void>) =>
      action(),
    );
    Object.defineProperty(window.navigator, 'locks', { configurable: true, value: { request } });
    const fetcher = vi.fn(() => Promise.reject(new TypeError('offline')));
    vi.stubGlobal('fetch', fetcher);
    const service = TestBed.inject(HistoryService);
    service.initialize();
    await settle();
    expect(request).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it('reacquires the shared guest lock after an expired cookie rejects a queued write', async () => {
    const request = vi.fn((_name: string, _options: unknown, action: () => Promise<void>) =>
      action(),
    );
    Object.defineProperty(window.navigator, 'locks', { configurable: true, value: { request } });
    let writes = 0;
    const fetcher = vi.fn((url: string) => {
      if (url.endsWith('/finish') && writes++ === 0) return response({}, 401);
      return response(
        url.endsWith('/progress') ? { completedTextIds: [], lastStartedTextId: null } : {},
      );
    });
    vi.stubGlobal('fetch', fetcher);
    const service = TestBed.inject(HistoryService);
    service.finish(finished());
    await settle();
    expect(service.pendingCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(request).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/guest'))).toHaveLength(2);
    expect(service.pendingCount()).toBe(0);
  });
  it('retains a finished snapshot offline and sends it once with the same ID after reload', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('offline'))),
    );
    let service = TestBed.inject(HistoryService);
    const attempt = finished();
    service.start(attempt);
    service.finish(attempt);
    await settle();
    expect(service.pendingCount()).toBe(1);
    const saved = storedWrites();
    expect(saved).toHaveLength(1);
    expect(saved[0].path).toBe(`/attempts/${attempt.id}/finish`);
    TestBed.resetTestingModule();
    const fetcher = vi.fn((url: string) =>
      response(url.endsWith('/progress') ? { completedTextIds: [], lastStartedTextId: null } : {}),
    );
    vi.stubGlobal('fetch', fetcher);
    service = TestBed.inject(HistoryService);
    service.initialize();
    await settle();
    expect(service.pendingCount()).toBe(0);
    const finishCalls = fetcher.mock.calls.filter(([url]) => url.endsWith('/finish'));
    expect(finishCalls).toHaveLength(1);
    expect(storedWrites()).toEqual([]);
  });
  it('does not remove queued results on server failure', async () => {
    const fetcher = vi.fn((url: string) => response({}, url.endsWith('/finish') ? 503 : 200));
    vi.stubGlobal('fetch', fetcher);
    const service = TestBed.inject(HistoryService);
    service.finish(finished());
    await settle();
    expect(service.pendingCount()).toBe(1);
    expect(service.syncError()).toBe(true);
    expect(storedWrites()[0].body.scoringErrors).toBe(1);
    await vi.advanceTimersByTimeAsync(14_999);
    expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/finish'))).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/finish'))).toHaveLength(2);
  });
  it('drains a new result that arrives during the previous progress refresh', async () => {
    let finishProgress!: (value: Response) => void;
    let progressCalls = 0;
    const fetcher = vi.fn((url: string) => {
      if (url.endsWith('/progress') && progressCalls++ === 1) {
        return new Promise<Response>((resolve) => {
          finishProgress = resolve;
        });
      }
      return response(
        url.endsWith('/progress') ? { completedTextIds: [], lastStartedTextId: null } : {},
      );
    });
    vi.stubGlobal('fetch', fetcher);
    const service = TestBed.inject(HistoryService);
    service.initialize();
    await settle();
    service.finish(finished());
    await settle();
    expect(finishProgress).toBeDefined();
    const second = { ...finished(), id: 'a2fe1685-8e88-49ea-96a1-f79a97b31208' };
    service.finish(second);
    await settle();
    expect(service.pendingCount()).toBe(1);
    finishProgress(new Response(JSON.stringify({ completedTextIds: [], lastStartedTextId: null })));
    await settle();
    expect(service.pendingCount()).toBe(0);
    expect(fetcher.mock.calls.filter(([url]) => url.endsWith('/finish'))).toHaveLength(2);
  });
  it('keeps a rejected old-owner result while later attempts sync and retries it only explicitly', async () => {
    const oldAttempt = finished();
    let rejected = true;
    const fetcher = vi.fn((url: string) => {
      if (url === `/api/attempts/${oldAttempt.id}/finish` && rejected) return response({}, 409);
      if (url.endsWith('/progress'))
        return response({ completedTextIds: [], lastStartedTextId: null });
      if (url.startsWith('/api/history?'))
        return response({ items: [], total: 0, page: 1, pageSize: 20 });
      return response({});
    });
    vi.stubGlobal('fetch', fetcher);
    const service = TestBed.inject(HistoryService);
    service.initialize();
    service.finish(oldAttempt);
    await settle();
    service.finish({ ...finished(), id: 'a2fe1685-8e88-49ea-96a1-f79a97b31208' });
    await settle();
    expect(service.pendingCount()).toBe(1);
    expect(service.syncError()).toBe(true);
    expect(storedWrites()).toEqual([
      expect.objectContaining({ body: oldAttempt, failedStatus: 409 }),
    ]);
    await vi.advanceTimersByTimeAsync(30_000);
    window.dispatchEvent(new Event('online'));
    await settle();
    expect(
      fetcher.mock.calls.filter(([url]) => url === `/api/attempts/${oldAttempt.id}/finish`),
    ).toHaveLength(1);
    rejected = false;
    await service.retry();
    const oldCalls = fetcher.mock.calls.filter(
      ([url]) => url === `/api/attempts/${oldAttempt.id}/finish`,
    );
    expect(oldCalls).toHaveLength(2);
    expect(service.pendingCount()).toBe(0);
    expect(service.syncError()).toBe(false);
  });
  it('restores existing unsent attempts before enqueueing without explicit initialization', async () => {
    const saved = finished();
    localStorage.setItem(
      'typica.attempt-outbox.v1',
      JSON.stringify([
        {
          key: `${saved.id}:finish`,
          path: `/attempts/${saved.id}/finish`,
          method: 'PUT',
          body: saved,
        },
      ]),
    );
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('offline'))),
    );
    const service = TestBed.inject(HistoryService);
    service.finish({ ...finished(), id: 'a2fe1685-8e88-49ea-96a1-f79a97b31208' });
    await settle();
    expect(service.pendingCount()).toBe(2);
    expect(storedWrites()).toHaveLength(2);
    expect(localStorage.getItem('typica.attempt-outbox.v1')).toBeNull();
  });
  it('keeps offline operations from two independent tabs and merges them on focus', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('offline'))),
    );
    const first = TestBed.inject(HistoryService);
    const second = TestBed.runInInjectionContext(() => new HistoryService());
    first.initialize();
    second.initialize();
    await settle();
    const one = finished();
    const two = { ...finished(), id: 'a2fe1685-8e88-49ea-96a1-f79a97b31208' };
    first.finish(one);
    second.finish(two);
    await settle();
    expect(
      storedWrites()
        .map((write) => write.body.id)
        .sort(),
    ).toEqual([one.id, two.id].sort());
    window.dispatchEvent(new Event('focus'));
    expect(first.pendingCount()).toBe(2);
    expect(second.pendingCount()).toBe(2);
  });
  it('removes an acknowledged operation without erasing another tab’s pending result', async () => {
    const one = finished();
    const two = { ...finished(), id: 'a2fe1685-8e88-49ea-96a1-f79a97b31208' };
    const acknowledgements: Array<(value: Response) => void> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        if (url === `/api/attempts/${one.id}/finish`) {
          return new Promise<Response>((resolve) => acknowledgements.push(resolve));
        }
        if (url === `/api/attempts/${two.id}/finish`) return response({}, 503);
        return response(
          url.endsWith('/progress') ? { completedTextIds: [], lastStartedTextId: null } : {},
        );
      }),
    );
    const first = TestBed.inject(HistoryService);
    const second = TestBed.runInInjectionContext(() => new HistoryService());
    first.initialize();
    second.initialize();
    await settle();
    first.finish(one);
    await settle();
    second.finish(two);
    await settle();
    expect(storedWrites()).toHaveLength(2);
    for (const acknowledge of acknowledgements) acknowledge(new Response('{}'));
    await settle();
    expect(storedWrites()).toEqual([expect.objectContaining({ body: two })]);
    window.dispatchEvent(
      new StorageEvent('storage', { key: `typica.attempt-outbox.v2:${one.id}:finish` }),
    );
    expect(first.pendingCount()).toBe(1);
    expect(second.pendingCount()).toBe(1);
  });
  it('binds outgoing writes to their profile and includes an expected-owner header', async () => {
    const fetcher = vi.fn((url: string) =>
      response(
        url.endsWith('/guest')
          ? { id: 'profile-current' }
          : url.endsWith('/progress')
            ? { completedTextIds: [], lastStartedTextId: null }
            : {},
      ),
    );
    vi.stubGlobal('fetch', fetcher);
    const service = TestBed.inject(HistoryService);
    service.finish(finished());
    await service.prepareForIdentityChange();
    const write = fetcher.mock.calls.find(([url]) => url.endsWith('/finish')) as unknown as [
      string,
      RequestInit,
    ];
    expect(write[1].headers).toEqual(
      expect.objectContaining({ 'X-Typica-Profile': 'profile-current' }),
    );
  });
  it('keeps another account’s unsent writes durable without replaying them under a new session', async () => {
    const attempt = finished();
    const key = `typica.attempt-outbox.v2:${attempt.id}:finish`;
    localStorage.setItem(
      key,
      JSON.stringify({
        key: `${attempt.id}:finish`,
        path: `/attempts/${attempt.id}/finish`,
        method: 'PUT',
        body: attempt,
        profileId: 'profile-previous',
      }),
    );
    const fetcher = vi.fn((url: string) =>
      response(
        url.endsWith('/guest')
          ? { id: 'profile-current' }
          : url.endsWith('/progress')
            ? { completedTextIds: [], lastStartedTextId: null }
            : {},
      ),
    );
    vi.stubGlobal('fetch', fetcher);
    const service = TestBed.inject(HistoryService);
    service.initialize();
    await service.prepareForIdentityChange();
    expect(fetcher.mock.calls.some(([url]) => url.endsWith('/finish'))).toBe(false);
    expect(JSON.parse(localStorage.getItem(key)!).profileId).toBe('profile-previous');
    expect(service.pendingCount()).toBe(0);
  });

  it('delivers a second tab’s late guest finish after account verification and reload', async () => {
    let verified = false;
    let offlineFinish = true;
    const fetcher = vi.fn((url: string, _init?: RequestInit) => {
      if (url.endsWith('/guest'))
        return response(
          verified
            ? { id: 'account-profile', mergedProfileIds: ['original-guest'] }
            : { id: 'original-guest' },
        );
      if (url.endsWith('/finish') && offlineFinish)
        return Promise.reject(new TypeError('Offline tab'));
      return response(
        url.endsWith('/progress') ? { completedTextIds: [], lastStartedTextId: null } : {},
      );
    });
    vi.stubGlobal('fetch', fetcher);
    const accountTab = TestBed.inject(HistoryService);
    const typingTab = TestBed.runInInjectionContext(() => new HistoryService());
    accountTab.initialize();
    typingTab.initialize();
    await Promise.all([accountTab.ensureGuest(), typingTab.ensureGuest()]);
    await accountTab.prepareForIdentityChange();
    // The other tab finishes after the pre-verification drain, while the
    // verification request is still pending. Its write retains its guest owner.
    const attempt = finished();
    typingTab.finish(attempt);
    await settle();
    expect(storedWrites()).toEqual([
      expect.objectContaining({ profileId: 'original-guest', body: attempt }),
    ]);
    verified = true;
    offlineFinish = false;
    TestBed.resetTestingModule();
    fetcher.mockClear();
    const reloaded = TestBed.inject(HistoryService);
    reloaded.initialize();
    await reloaded.prepareForIdentityChange();
    const writes = fetcher.mock.calls.filter(([url]) => url.endsWith('/finish'));
    expect(writes).toHaveLength(1);
    expect(writes[0][1]).toEqual(
      expect.objectContaining({
        body: JSON.stringify(attempt),
        headers: expect.objectContaining({ 'X-Typica-Profile': 'original-guest' }),
      }),
    );
    expect(storedWrites()).toEqual([]);
    expect(reloaded.pendingCount()).toBe(0);
    expect(localStorage.getItem('typica.history-owner.v1')).toBe('account-profile');
  });

  it('accepts late storage events only for server-confirmed guest aliases and never rewrites owners', async () => {
    const fetcher = vi.fn((url: string, _init?: RequestInit) =>
      response(
        url.endsWith('/guest')
          ? { id: 'account-profile', mergedProfileIds: ['merged-guest'] }
          : url.endsWith('/progress')
            ? { completedTextIds: [], lastStartedTextId: null }
            : {},
      ),
    );
    vi.stubGlobal('fetch', fetcher);
    const service = TestBed.inject(HistoryService);
    service.initialize();
    await service.ensureGuest();
    const attempt = finished();
    const foreign = { ...finished(), id: 'a2fe1685-8e88-49ea-96a1-f79a97b31208' };
    for (const [body, profileId] of [
      [attempt, 'merged-guest'],
      [foreign, 'foreign-account'],
    ] as const) {
      const key = `typica.attempt-outbox.v2:${body.id}:finish`;
      localStorage.setItem(
        key,
        JSON.stringify({
          key: `${body.id}:finish`,
          path: `/attempts/${body.id}/finish`,
          method: 'PUT',
          profileId,
          body,
        }),
      );
    }
    window.dispatchEvent(
      new StorageEvent('storage', { key: `typica.attempt-outbox.v2:${attempt.id}:finish` }),
    );
    await service.prepareForIdentityChange();
    const writes = fetcher.mock.calls.filter(([url]) => url.endsWith('/finish'));
    expect(writes).toHaveLength(1);
    expect(writes[0][1]?.headers).toEqual(
      expect.objectContaining({ 'X-Typica-Profile': 'merged-guest' }),
    );
    expect(storedWrites()).toEqual([
      expect.objectContaining({ profileId: 'foreign-account', body: foreign }),
    ]);
  });

  it('keeps an earlier rejected merged-guest write visible for explicit retry', async () => {
    const attempt = finished();
    localStorage.setItem(
      `typica.attempt-outbox.v2:${attempt.id}:finish`,
      JSON.stringify({
        key: `${attempt.id}:finish`,
        path: `/attempts/${attempt.id}/finish`,
        method: 'PUT',
        profileId: 'merged-guest',
        failedStatus: 409,
        body: attempt,
      }),
    );
    const fetcher = vi.fn((url: string, _init?: RequestInit) =>
      response(
        url.endsWith('/guest')
          ? { id: 'account-profile', mergedProfileIds: ['merged-guest'] }
          : url.endsWith('/progress')
            ? { completedTextIds: [], lastStartedTextId: null }
            : url.includes('/history?')
              ? { items: [], total: 0, page: 1, pageSize: 20 }
              : {},
      ),
    );
    vi.stubGlobal('fetch', fetcher);
    const service = TestBed.inject(HistoryService);
    service.initialize();
    await service.ensureGuest();
    expect(service.pendingCount()).toBe(1);
    expect(service.syncError()).toBe(true);
    expect(fetcher.mock.calls.some(([url]) => url.endsWith('/finish'))).toBe(false);
    await service.retry();
    expect(service.pendingCount()).toBe(0);
    expect(storedWrites()).toEqual([]);
    expect(fetcher.mock.calls.find(([url]) => url.endsWith('/finish'))?.[1]?.headers).toEqual(
      expect.objectContaining({ 'X-Typica-Profile': 'merged-guest' }),
    );
  });

  it('drops former merge aliases when another session bootstraps and retains its queued data', async () => {
    let secondAccount = false;
    const fetcher = vi.fn((url: string, _init?: RequestInit) => {
      if (url.endsWith('/guest'))
        return response(
          secondAccount
            ? { id: 'different-account' }
            : { id: 'first-account', mergedProfileIds: ['merged-guest'] },
        );
      return response(
        url.endsWith('/progress') ? { completedTextIds: [], lastStartedTextId: null } : {},
      );
    });
    vi.stubGlobal('fetch', fetcher);
    const service = TestBed.inject(HistoryService);
    await service.ensureGuest();
    secondAccount = true;
    service.invalidateGuest();
    await service.ensureGuest();
    const attempt = finished();
    localStorage.setItem(
      `typica.attempt-outbox.v2:${attempt.id}:finish`,
      JSON.stringify({
        key: `${attempt.id}:finish`,
        path: `/attempts/${attempt.id}/finish`,
        method: 'PUT',
        profileId: 'merged-guest',
        body: attempt,
      }),
    );
    await service.prepareForIdentityChange();
    expect(fetcher.mock.calls.some(([url]) => url.endsWith('/finish'))).toBe(false);
    expect(storedWrites()).toHaveLength(1);
    expect(service.pendingCount()).toBe(0);
  });
});
