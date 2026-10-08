import { computed, effect, inject, untracked } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withHooks,
  withMethods,
  withState,
} from '@ngrx/signals';
import { TextSourceService } from './data/text-source.service';
import {
  backspace,
  createSession,
  pauseSession,
  restartSession,
  resumeSession,
  typeText,
} from './domain/typing-session';
import { getMetrics } from './domain/typing-metrics';
import { charactersMatch, prepareCustomText, segmentText } from './domain/text';
import { AppSettingsStore, type Language } from '../../state/app-settings.store';
import type { PracticeText } from './data/practice-text.model';
import { preparePracticeText } from './data/prepare-practice-text';

const SPEED_REFRESH_MS = 500;
const IDLE_PAUSE_MS = 5_000;

// Provided by the page: each screen owns its session and clock.
export const TypingSessionStore = signalStore(
  withState(() => {
    const settings = inject(AppSettingsStore);
    const passage = inject(TextSourceService).getRandomText(settings.textLanguage());
    return {
      session: createSession(preparePracticeText(passage.text)),
      passage: passage as PracticeText | null,
      originalText: passage.text,
      custom: false,
      displayedSpeed: 0,
      _now: 0,
    };
  }),
  withComputed((store) => ({
    metrics: computed(() => getMetrics(store.session(), store._now())),
    canTogglePause: computed(
      () => store.session().startedAt !== null && store.session().status !== 'finished',
    ),
  })),
  withMethods((store, source = inject(TextSourceService), settings = inject(AppSettingsStore)) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastSpeedUpdate = 0;
    let lastActivityAt = 0;
    let currentLanguage = settings.language();

    function stopClock(): void {
      clearTimeout(timer);
      timer = undefined;
    }

    function reset(session: ReturnType<typeof createSession>, custom: boolean): void {
      stopClock();
      lastActivityAt = 0;
      lastSpeedUpdate = 0;
      patchState(store, { session, custom, _now: 0, displayedSpeed: 0 });
    }

    function usePassage(passage: PracticeText): void {
      patchState(store, { passage, originalText: passage.text });
      reset(createSession(preparePracticeText(passage.text)), false);
    }

    function syncLanguage(language: Language): void {
      if (language === currentLanguage) return;
      currentLanguage = language;
      usePassage(source.getRandomText(language));
    }

    function options() {
      return { stopOnError: settings.stopOnError(), mergeErrors: settings.mergeErrors() };
    }

    function pauseIfIdle(now: number): void {
      if (store.session().status !== 'running' || now - lastActivityAt < IDLE_PAUSE_MS) return;
      const pausedAt = lastActivityAt + IDLE_PAUSE_MS;
      patchState(store, {
        _now: pausedAt,
        session: pauseSession(store.session(), pausedAt, 'idle'),
      });
      patchState(store, { displayedSpeed: store.metrics().charactersPerMinute });
      stopClock();
    }

    function startClock(): void {
      if (timer !== undefined || store.session().status !== 'running') return;
      const delay = Math.min(100, Math.max(0, lastActivityAt + IDLE_PAUSE_MS - performance.now()));
      timer = setTimeout(() => {
        timer = undefined;
        const now = performance.now();
        pauseIfIdle(now);
        if (store.session().status !== 'running') return;
        patchState(store, { _now: now });
        // Sample during continuous input; a debounce would wait for a pause.
        if (now - lastSpeedUpdate >= SPEED_REFRESH_MS) {
          patchState(store, { displayedSpeed: store.metrics().charactersPerMinute });
          lastSpeedUpdate = now;
        }
        startClock();
      }, delay);
    }

    function resume(): void {
      const now = performance.now();
      const session = resumeSession(store.session(), now);
      if (session === store.session()) return;
      lastActivityAt = now;
      lastSpeedUpdate = now;
      patchState(store, { _now: now, session });
      startClock();
    }

    function pause(): void {
      const now = performance.now();
      pauseIfIdle(now);
      if (store.session().status !== 'running') return;
      patchState(store, { _now: now, session: pauseSession(store.session(), now) });
      patchState(store, { displayedSpeed: store.metrics().charactersPerMinute });
      stopClock();
    }

    return {
      type(value: string): void {
        if (!value || store.session().characters.length === 0) return;
        const now = performance.now();
        pauseIfIdle(now);
        const previous = store.session();
        const expected = previous.characters[previous.input.length];
        if (previous.status === 'finished') return;
        if (
          (previous.status === 'ready' || previous.status === 'paused') &&
          (!expected || !charactersMatch(segmentText(value)[0], expected))
        )
          return;
        const session = typeText(resumeSession(previous, now), value, now, options());
        // A pending mistake can block even a matching next character until it is erased.
        if (previous.status === 'paused' && session.input.length === previous.input.length) return;
        lastActivityAt = now;
        patchState(store, { _now: now, session });
        if (store.session().status === 'running' && timer === undefined) {
          lastSpeedUpdate = now;
          startClock();
        } else if (store.session().status === 'finished') {
          patchState(store, { displayedSpeed: store.metrics().charactersPerMinute });
          stopClock();
        }
      },
      erase(): void {
        if (store.session().status === 'finished') return;
        const now = performance.now();
        pauseIfIdle(now);
        const session = backspace(store.session(), options());
        if (session.status === 'paused') {
          patchState(store, { session });
          patchState(store, { displayedSpeed: store.metrics().charactersPerMinute });
          return;
        }
        lastActivityAt = now;
        patchState(store, { _now: now, session });
        startClock();
      },
      pause,
      resume,
      togglePause(): void {
        if (store.session().status === 'running') pause();
        else resume();
      },
      restart(): void {
        reset(restartSession(store.session()), store.custom());
      },
      useCustomText(raw: string): boolean {
        const { text } = prepareCustomText(raw);
        if (!text.trim()) return false;
        patchState(store, { passage: null, originalText: text });
        reset(createSession(preparePracticeText(text)), true);
        return true;
      },
      useDefaultText(): void {
        usePassage(source.getRandomText(settings.textLanguage()));
      },
      selectText(id: string): void {
        const passage = source.getTexts(settings.textLanguage()).find((text) => text.id === id);
        if (passage) usePassage(passage);
      },
      nextText(): void {
        usePassage(source.getRandomText(settings.textLanguage(), store.passage()?.id));
      },
      changeLanguage(language: string): void {
        if (language !== 'ru' && language !== 'en') return;
        settings.setLanguage(language);
        syncLanguage(language);
      },
      _syncLanguage: syncLanguage,
      _stopClock: stopClock,
    };
  }),
  withHooks((store) => {
    const settings = inject(AppSettingsStore);
    return {
      onInit(): void {
        effect(() => {
          const language = settings.language();
          untracked(() => store._syncLanguage(language));
        });
      },
      onDestroy: () => store._stopClock(),
    };
  }),
);
