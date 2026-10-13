import { computed, DOCUMENT, inject } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withState,
} from '@ngrx/signals';
import type { TimedTestEvent, TimedTestPreview, TimedTestSnapshot } from '@typica/contracts';
import {
  createTimedSession,
  eraseTimedText,
  getTimedMetrics,
  MAX_TIMED_INPUT_UNITS,
  refreshTimedSession,
  segmentText,
  TEST_DURATION_MS,
  typeTimedText,
  type TimedSession,
  type WordOptions,
} from '@typica/typing-core';
import { AppSettingsStore } from '../../state/app-settings.store';
import { isLanguage } from '../../i18n/languages';
import { ApiError, apiRequest, HistoryService } from '../history/history.service';
import { AnalyticsService } from '../../analytics/analytics.service';

type Status = 'loading' | 'ready' | 'running' | 'finalizing' | 'finished' | 'error';
const REQUEST_TIMEOUT_MS = 5_000;
const FINISH_MARGIN_MS = 25;
const units = (event: TimedTestEvent) =>
  event.type === 'erase' ? 1 : segmentText(event.value).length;

// Preparation is a stateless preview. Only accepted typing creates an attempt;
// the browser keeps a bounded journal for the server's authoritative replay.
export const TimedTestStore = signalStore(
  withState(() => ({
    session: createTimedSession(
      {
        language: inject(AppSettingsStore).textLanguage(),
        numbers: false,
        punctuation: false,
      },
      '',
    ),
    status: 'loading' as Status,
    snapshot: null as TimedTestSnapshot | null,
    durationMs: TEST_DURATION_MS,
    journalUnits: 0,
    _now: 0,
  })),
  withComputed((store) => ({
    language: computed(() => store.session().options.language),
    numbers: computed(() => store.session().options.numbers),
    punctuation: computed(() => store.session().options.punctuation),
    text: computed(() => store.session().text),
    characters: computed(() => store.session().characters),
    input: computed(() => store.session().input),
    extraInput: computed(() => store.session().extraInput),
    cursorIndex: computed(() => store.session().input.length),
    metrics: computed(() =>
      store.status() === 'finished' && store.snapshot()?.metrics
        ? store.snapshot()!.metrics!
        : getTimedMetrics(store.session(), store._now()),
    ),
    settingsLocked: computed(() => ['running', 'finalizing'].includes(store.status())),
    inputBlocked: computed(
      () =>
        !['ready', 'running'].includes(store.status()) ||
        store.journalUnits() >= MAX_TIMED_INPUT_UNITS ||
        store.session().input.length >= store.session().characters.length,
    ),
  })),
  withComputed((store) => ({
    remainingMs: computed(() => Math.max(0, TEST_DURATION_MS - store.metrics().elapsedMs)),
    statusMessage: computed(() =>
      store.status() === 'error'
        ? 'timed.connectionError'
        : store.status() === 'loading'
          ? 'timed.connecting'
          : store.status() === 'finalizing'
            ? 'timed.finalizing'
            : store.status() === 'finished'
              ? 'timed.result'
              : `timed.${store.status()}`,
    ),
  })),
  withComputed((store) => ({
    remainingSeconds: computed(() => Math.ceil(store.remainingMs() / 1_000)),
  })),
  withMethods((store) => {
    const history = inject(HistoryService);
    const analytics = inject(AnalyticsService);
    let generation = 0;
    let controller = new AbortController();
    const lifetime = new AbortController();
    let creating: Promise<TimedTestSnapshot> | undefined;
    let preview: TimedTestPreview | undefined;
    let clock: ReturnType<typeof setTimeout> | undefined;
    let finalTimer: ReturnType<typeof setTimeout> | undefined;
    let journal: TimedTestEvent[] = [];
    let starting = false;
    let finishing = false;
    let anchorServer = 0;
    let anchorClient = 0;
    let initialized = false;

    function stopTimers(): void {
      clearTimeout(clock);
      clearTimeout(finalTimer);
      clock = finalTimer = undefined;
    }

    function apply(session: TimedSession, event: TimedTestEvent, now: number): TimedSession {
      return event.type === 'erase'
        ? eraseTimedText(session, now)
        : typeTimedText(session, event.value, now, { extend: false });
    }

    function fail(error: unknown): void {
      stopTimers();
      if (error instanceof ApiError && error.status === 401) history.invalidateGuest();
      patchState(store, { status: 'error' });
    }

    async function request<T = TimedTestSnapshot>(
      path: string,
      init: RequestInit,
      revision: number,
      sessionSignal = controller.signal,
    ): Promise<T> {
      if (revision !== generation || sessionSignal.aborted)
        throw new DOMException('Obsolete session', 'AbortError');
      const requestController = new AbortController();
      const abort = () => requestController.abort();
      sessionSignal.addEventListener('abort', abort, { once: true });
      const timeout = setTimeout(abort, REQUEST_TIMEOUT_MS);
      try {
        return await apiRequest<T>(path, {
          ...init,
          signal: requestController.signal,
        });
      } finally {
        clearTimeout(timeout);
        sessionSignal.removeEventListener('abort', abort);
      }
    }

    async function retryRequest(
      path: string,
      body: string,
      revision: number,
      sessionSignal = controller.signal,
    ): Promise<TimedTestSnapshot> {
      for (let attempt = 0; ; attempt++) {
        try {
          return await request(path, { method: 'POST', body }, revision, sessionSignal);
        } catch (error) {
          if (
            revision !== generation ||
            attempt === 1 ||
            (error instanceof ApiError && error.status < 500)
          )
            throw error;
          // The session ID and byte-identical body make ambiguous start/finish retries safe.
        }
      }
    }

    async function finish(): Promise<void> {
      finalTimer = undefined;
      if (finishing || starting || store.status() !== 'finalizing') return;
      const snapshot = store.snapshot();
      if (!snapshot || snapshot.status !== 'running' || snapshot.deadlineAt === null) return;
      const serverNow = anchorServer + Math.max(0, performance.now() - anchorClient);
      const wait = snapshot.deadlineAt - serverNow + FINISH_MARGIN_MS;
      if (wait > 0) {
        finalTimer = setTimeout(() => void finish(), wait);
        return;
      }
      const revision = generation;
      finishing = true;
      const body = JSON.stringify({ events: journal });
      try {
        const result = await retryRequest(
          `/timed-tests/${encodeURIComponent(snapshot.id)}/finish`,
          body,
          revision,
        );
        if (revision !== generation) return;
        if (result.id !== snapshot.id || result.status !== 'finished' || !result.metrics)
          throw new Error('Missing final result');
        stopTimers();
        patchState(store, { snapshot: result, status: 'finished' });
        analytics.practiceCompleted({
          mode: 'timed',
          language: result.options.language,
          source: 'generated',
        });
      } catch (error) {
        if (revision === generation) fail(error);
      } finally {
        if (revision === generation) finishing = false;
      }
    }

    function refreshClock(): void {
      if (store.status() !== 'running') return;
      const now = performance.now();
      const session = refreshTimedSession(store.session(), now);
      patchState(store, { session, _now: now });
      if (session.status === 'finished') {
        clearTimeout(clock);
        clock = undefined;
        patchState(store, { status: 'finalizing' });
        void finish();
        return;
      }
      if (clock === undefined) {
        clock = setTimeout(
          () => {
            clock = undefined;
            refreshClock();
          },
          Math.min(100, store.remainingMs()),
        );
      }
    }

    async function start(): Promise<void> {
      const target = preview;
      if (!target || starting || store.snapshot()) return;
      const revision = generation;
      starting = true;
      try {
        // Keep creations ordered: an obsolete response must be abandoned before
        // a replacement attempt can become the owner's latest active attempt.
        if (creating) await creating.catch(() => undefined);
        if (revision !== generation) return;
        const creation = retryRequest(
          '/timed-tests',
          JSON.stringify({ previewToken: target.previewToken }),
          revision,
          lifetime.signal,
        );
        creating = creation;
        let snapshot: TimedTestSnapshot;
        try {
          snapshot = await creation;
        } finally {
          if (creating === creation) creating = undefined;
        }
        if (revision !== generation) {
          if (['ready', 'running'].includes(snapshot.status)) abandon(snapshot.id);
          return;
        }
        if (
          snapshot.id !== target.id ||
          snapshot.status !== 'ready' ||
          snapshot.text !== target.text ||
          snapshot.options.language !== target.options.language ||
          snapshot.options.numbers !== target.options.numbers ||
          snapshot.options.punctuation !== target.options.punctuation
        )
          throw new Error('Invalid attempt acknowledgement');
        patchState(store, { snapshot });
        const result = await retryRequest(
          `/timed-tests/${encodeURIComponent(snapshot.id)}/start`,
          '{}',
          revision,
        );
        if (revision !== generation) return;
        if (result.id !== snapshot.id || result.status !== 'running' || result.deadlineAt === null)
          throw new Error('Invalid start acknowledgement');
        // Conservative server estimate: do not add RTT/2. The local typing window
        // started at the first key and is never lengthened by a slow acknowledgement.
        anchorServer = result.serverNow;
        anchorClient = performance.now();
        patchState(store, { snapshot: result });
      } catch (error) {
        if (revision === generation) fail(error);
      } finally {
        if (revision === generation) {
          starting = false;
          if (store.status() === 'finalizing') void finish();
        }
      }
    }

    function enqueue(event: TimedTestEvent): void {
      refreshClock();
      if (store.inputBlocked() || store.journalUnits() + units(event) > MAX_TIMED_INPUT_UNITS)
        return;
      const now = performance.now();
      const previous = store.session();
      const session = apply(previous, event, now);
      if (
        session === previous ||
        (session.acceptedKeys === previous.acceptedKeys &&
          session.input === previous.input &&
          session.extraInput === previous.extraInput)
      )
        return;
      journal.push(event);
      patchState(store, {
        session,
        _now: now,
        status: 'running',
        journalUnits: store.journalUnits() + units(event),
      });
      refreshClock();
      if (previous.status === 'ready') {
        analytics.practiceStarted({
          mode: 'timed',
          language: session.options.language,
          source: 'generated',
        });
        void start();
      }
    }

    function abandon(id: string): void {
      void apiRequest(`/timed-tests/${encodeURIComponent(id)}/abandon`, {
        method: 'POST',
        body: '{}',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        keepalive: true,
      }).catch(() => {
        /* The server expires sessions if this best-effort request cannot reach it. */
      });
    }

    async function prepare(options: WordOptions): Promise<void> {
      const previous = store.snapshot();
      const revision = ++generation;
      controller.abort();
      controller = new AbortController();
      stopTimers();
      journal = [];
      starting = finishing = false;
      patchState(store, {
        session: createTimedSession(options, ''),
        snapshot: null,
        status: 'loading',
        journalUnits: 0,
        _now: 0,
      });
      preview = undefined;
      if (previous && ['ready', 'running'].includes(previous.status)) abandon(previous.id);
      try {
        await history.ensureGuest();
        if (revision !== generation) return;
        const target = await request<TimedTestPreview>(
          '/timed-tests/preview',
          { method: 'POST', body: JSON.stringify(options) },
          revision,
        );
        if (revision !== generation) return;
        if (!target.text?.length || !target.previewToken) throw new Error('Missing server preview');
        preview = target;
        patchState(store, {
          session: createTimedSession(target.options, target.text),
          status: 'ready',
        });
      } catch (error) {
        if (revision === generation) fail(error);
      }
    }

    return {
      initialize(options?: WordOptions): void {
        if (initialized) return;
        initialized = true;
        void prepare(options ?? store.session().options);
      },
      type(value: string): void {
        const characters = segmentText(value);
        if (
          !characters.length ||
          value.length > 128 ||
          characters.length > 8 ||
          characters.some((character) => character !== ' ' && /[\p{Cc}\p{Cf}\s]/u.test(character))
        )
          return;
        enqueue({ type: 'type', value });
      },
      erase(): void {
        enqueue({ type: 'erase' });
      },
      restart(): void {
        void prepare(store.session().options);
      },
      configure(options: Partial<WordOptions>): void {
        if (store.settingsLocked()) return;
        const current = store.session().options;
        const updated = {
          language: isLanguage(options.language) ? options.language : current.language,
          numbers: options.numbers ?? current.numbers,
          punctuation: options.punctuation ?? current.punctuation,
        };
        if (JSON.stringify(updated) !== JSON.stringify(current)) void prepare(updated);
      },
      refreshClock,
      _destroy(): void {
        generation++;
        controller.abort();
        lifetime.abort();
        stopTimers();
        const snapshot = store.snapshot();
        if (snapshot && ['ready', 'running'].includes(snapshot.status)) abandon(snapshot.id);
      },
    };
  }),
  withHooks((store) => {
    const document = inject(DOCUMENT);
    const window = document.defaultView;
    const refresh = () => store.refreshClock();
    return {
      onInit(): void {
        document.addEventListener('visibilitychange', refresh);
        window?.addEventListener('focus', refresh);
      },
      onDestroy(): void {
        document.removeEventListener('visibilitychange', refresh);
        window?.removeEventListener('focus', refresh);
        store._destroy();
      },
    };
  }),
);
