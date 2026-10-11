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
import { isLanguage } from '../../i18n/languages';

const SPEED_REFRESH_MS = 500;
const IDLE_PAUSE_MS = 5_000;

function characterLanguage(character: string, preferred: Language): Language | null {
  // Latin letters alone cannot identify a particular Latin keyboard layout.
  if (/\p{Script=Latin}/u.test(character)) return preferred === 'ru' ? 'en' : preferred;
  if (/\p{Script=Cyrillic}/u.test(character)) return 'ru';
  return null;
}

// Provided by the page: each screen owns its session and clock.
export const TypingSessionStore = signalStore(
  withState(() => {
    const settings = inject(AppSettingsStore);
    const source = inject(TextSourceService);
    const language = source.resolveLanguage(settings.textLanguage());
    if (language !== settings.textLanguage()) settings.setTextLanguage(language);
    const passage = source.getRandomText(language);
    return {
      session: createSession(preparePracticeText(passage.text)),
      passage: passage as PracticeText | null,
      originalText: passage.text,
      custom: false,
      displayedSpeed: 0,
      layoutMismatch: null as Language | null,
      timeRecoveryRevision: 0,
      _now: 0,
    };
  }),
  withComputed((store) => ({
    errorIndex: computed(() => {
      const { input, characters } = store.session();
      return input.findIndex((character, index) => !charactersMatch(character, characters[index]));
    }),
    metrics: computed(() => getMetrics(store.session(), store._now())),
    averageKeyIntervalMs: computed(() => store.session().averageKeyIntervalMs),
    keyIntervalSamples: computed(() => store.session().keyIntervalSamples),
    canTogglePause: computed(
      () => store.session().startedAt !== null && store.session().status !== 'finished',
    ),
  })),
  withComputed((store, settings = inject(AppSettingsStore)) => ({
    requiresCorrection: computed(() => settings.stopOnError() && store.errorIndex() !== -1),
  })),
  withComputed((store) => ({
    cursorIndex: computed(() =>
      store.requiresCorrection() ? store.errorIndex() : store.session().input.length,
    ),
  })),
  withComputed((store) => ({
    expectedCharacter: computed(() =>
      store.session().status === 'finished'
        ? null
        : (store.session().characters[store.cursorIndex()] ?? null),
    ),
  })),
  withMethods((store, source = inject(TextSourceService), settings = inject(AppSettingsStore)) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastSpeedUpdate = 0;
    let lastActivityAt = 0;
    let currentLanguage = settings.textLanguage();

    function stopClock(): void {
      clearTimeout(timer);
      timer = undefined;
    }

    function reset(session: ReturnType<typeof createSession>, custom: boolean): void {
      stopClock();
      lastActivityAt = 0;
      lastSpeedUpdate = 0;
      patchState(store, { session, custom, _now: 0, displayedSpeed: 0, layoutMismatch: null });
    }

    function usePassage(passage: PracticeText): void {
      patchState(store, { passage, originalText: passage.text });
      reset(createSession(preparePracticeText(passage.text)), false);
    }

    function syncLanguage(language: Language): void {
      if (language === currentLanguage) return;
      const available = source.resolveLanguage(language, currentLanguage);
      if (available !== language) settings.setTextLanguage(available);
      if (available === currentLanguage) return;
      currentLanguage = available;
      usePassage(source.getRandomText(available));
    }

    function randomPassage(excludeId?: string): void {
      const language = source.resolveLanguage(settings.textLanguage(), currentLanguage);
      currentLanguage = language;
      if (language !== settings.textLanguage()) settings.setTextLanguage(language);
      usePassage(source.getRandomText(language, excludeId));
    }

    function options() {
      return {
        stopOnError: settings.stopOnError(),
        mergeErrors: settings.mergeErrors(),
        recoverPauseTime: settings.recoverPauseTime(),
      };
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
      if (store.layoutMismatch()) return;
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

    function expectedLanguage(index: number): Language {
      const characters = store.session().characters;
      // Follow the passage at the current position, including mixed-language custom text.
      for (let cursor = index; cursor < characters.length; cursor += 1) {
        const language = characterLanguage(characters[cursor], settings.textLanguage());
        if (language) return language;
      }
      for (let cursor = index - 1; cursor >= 0; cursor -= 1) {
        const language = characterLanguage(characters[cursor], settings.textLanguage());
        if (language) return language;
      }
      return settings.textLanguage();
    }

    function isWrongLayout(value: string): boolean {
      const language = characterLanguage(segmentText(value)[0] ?? '', settings.textLanguage());
      return language !== null && language !== expectedLanguage(store.cursorIndex());
    }

    function pauseForLayout(language: Language, now: number): void {
      const session = store.session();
      patchState(store, {
        layoutMismatch: language,
        session: pauseSession(session, now, 'layout'),
        _now: session.status === 'paused' ? store._now() : now,
      });
      patchState(store, { displayedSpeed: store.metrics().charactersPerMinute });
      stopClock();
    }

    return {
      isWrongLayout,
      type(value: string): void {
        if (!value || store.session().characters.length === 0) return;
        const now = performance.now();
        pauseIfIdle(now);
        const previous = store.session();
        const expected = store.expectedCharacter();
        if (previous.status === 'finished') return;
        if (isWrongLayout(value)) {
          pauseForLayout(expectedLanguage(store.cursorIndex()), now);
          return;
        }
        // A compatible key reveals the exercise even if it is not the next character.
        // The paused session remains untouched until input is actually accepted.
        if (store.layoutMismatch()) patchState(store, { layoutMismatch: null });
        if (
          (previous.status === 'ready' || previous.status === 'paused') &&
          (!expected || !charactersMatch(segmentText(value)[0], expected))
        )
          return;
        // Validate a whole composition before committing it, preserving one cadence sample
        // while accepting any valid prefix before a layout mismatch.
        const accepted: string[] = [];
        let mismatch: Language | null = null;
        if (!store.requiresCorrection()) {
          for (const character of segmentText(value)) {
            const index = previous.input.length + accepted.length;
            if (index >= previous.characters.length) break;
            const language = characterLanguage(character, settings.textLanguage());
            const required = expectedLanguage(index);
            if (language && language !== required) {
              mismatch = required;
              break;
            }
            accepted.push(character);
            if (settings.stopOnError() && !charactersMatch(character, previous.characters[index]))
              break;
          }
        }
        const resumed = resumeSession(previous, now);
        const session = typeText(resumed, accepted.join(''), now, options());
        // A pending mistake can block even a matching next character until it is erased.
        if (previous.status === 'paused' && session.input.length === previous.input.length) return;
        lastActivityAt = now;
        patchState(store, { _now: now, session, layoutMismatch: null });
        if (session.recoveredDurationMs > resumed.recoveredDurationMs) {
          patchState(store, {
            displayedSpeed: store.metrics().charactersPerMinute,
            timeRecoveryRevision: store.timeRecoveryRevision() + 1,
          });
          lastSpeedUpdate = now;
        }
        if (store.session().status === 'running' && timer === undefined) {
          lastSpeedUpdate = now;
          startClock();
        } else if (store.session().status === 'finished') {
          patchState(store, { displayedSpeed: store.metrics().charactersPerMinute });
          stopClock();
        }
        if (mismatch) pauseForLayout(mismatch, now);
      },
      erase(): void {
        if (store.session().status === 'finished') return;
        const now = performance.now();
        pauseIfIdle(now);
        const session = backspace(store.session(), options());
        if (session.status === 'paused') {
          patchState(store, {
            session,
            layoutMismatch:
              session.input.length < store.session().input.length ? null : store.layoutMismatch(),
          });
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
        randomPassage();
      },
      selectText(id: string): void {
        const passage = source.getTexts(settings.textLanguage()).find((text) => text.id === id);
        if (passage) usePassage(passage);
      },
      selectPassage(passage: PracticeText): void {
        currentLanguage = passage.language;
        settings.setTextLanguage(passage.language);
        usePassage(passage);
      },
      nextText(): void {
        randomPassage(store.passage()?.id);
      },
      changeLanguage(language: string): void {
        if (!isLanguage(language)) return;
        const available = source.resolveLanguage(language, currentLanguage);
        settings.setTextLanguage(available);
        syncLanguage(available);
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
          const language = settings.textLanguage();
          untracked(() => store._syncLanguage(language));
        });
      },
      onDestroy: () => store._stopClock(),
    };
  }),
);
