import { charactersMatch, segmentText } from './text';

export type TypingStatus = 'ready' | 'running' | 'paused' | 'finished';
export type PauseReason = 'manual' | 'idle' | 'layout';

export interface TypingOptions {
  readonly stopOnError: boolean;
  readonly mergeErrors: boolean;
  readonly recoverPauseTime?: boolean;
}

const DEFAULT_OPTIONS: TypingOptions = { stopOnError: true, mergeErrors: true };

export interface TypingSession {
  readonly text: string;
  readonly characters: string[];
  readonly input: string[];
  readonly status: TypingStatus;
  readonly startedAt: number | null;
  readonly finishedAt: number | null;
  readonly pausedAt: number | null;
  /** Total excluded time, including ordinary pauses and recovered distraction time. */
  readonly pausedDurationMs: number;
  /** Subset of pausedDurationMs removed by experimental pause-time recovery. */
  readonly recoveredDurationMs: number;
  readonly pauseReason: PauseReason | null;
  readonly errors: number;
  /** Every accepted mismatching grapheme, independent of display grouping and corrections. */
  readonly scoringErrors: number;
  /** Cumulative accepted input units; a pending merged error span contributes one unit. */
  readonly countedInputs: number;
  /** Mean interval between accepted input events within uninterrupted typing. */
  readonly averageKeyIntervalMs: number;
  readonly keyIntervalSamples: number;
  readonly lastInputAt: number | null;
  readonly lastInputElapsedMs: number | null;
  /** Remains pending after an explicit Resume until an input event is accepted. */
  readonly pendingPauseRecovery: boolean;
}

export function createSession(text: string): TypingSession {
  return {
    text,
    characters: segmentText(text),
    input: [],
    status: 'ready',
    startedAt: null,
    finishedAt: null,
    pausedAt: null,
    pausedDurationMs: 0,
    recoveredDurationMs: 0,
    pauseReason: null,
    errors: 0,
    scoringErrors: 0,
    countedInputs: 0,
    averageKeyIntervalMs: 0,
    keyIntervalSamples: 0,
    lastInputAt: null,
    lastInputElapsedMs: null,
    pendingPauseRecovery: false,
  };
}

function firstError(session: TypingSession): number {
  return session.input.findIndex(
    (character, index) => !charactersMatch(character, session.characters[index]),
  );
}

export function typeText(
  session: TypingSession,
  value: string,
  nowMs: number,
  options: TypingOptions = DEFAULT_OPTIONS,
): TypingSession {
  if (session.status === 'finished' || session.status === 'paused') {
    return session;
  }

  let hasError = firstError(session) !== -1;
  const input = [...session.input];
  let errors = session.errors;
  let scoringErrors = session.scoringErrors;
  let countedInputs = session.countedInputs;
  for (const character of segmentText(value)) {
    if (input.length === session.characters.length || (options.stopOnError && hasError)) break;
    if (options.stopOnError || !options.mergeErrors || !hasError) countedInputs += 1;
    if (!charactersMatch(character, session.characters[input.length])) {
      scoringErrors += 1;
      if (options.stopOnError || !options.mergeErrors || !hasError) errors += 1;
      hasError = true;
    }
    input.push(character);
  }
  if (input.length === session.input.length) return session;
  const finished = input.length === session.characters.length && !(options.stopOnError && hasError);
  const startedAt = session.startedAt ?? nowMs;
  let pausedDurationMs = session.pausedDurationMs;
  let recoveredDurationMs = session.recoveredDurationMs;
  let elapsedMs = nowMs - startedAt - pausedDurationMs;
  if (
    options.recoverPauseTime &&
    session.pendingPauseRecovery &&
    session.startedAt !== null &&
    session.keyIntervalSamples > 0 &&
    session.lastInputElapsedMs !== null &&
    Number.isFinite(elapsedMs)
  ) {
    const targetElapsedMs = session.lastInputElapsedMs + session.averageKeyIntervalMs;
    if (Number.isFinite(targetElapsedMs) && targetElapsedMs >= 0) {
      const recoveredMs = Math.max(0, elapsedMs - targetElapsedMs);
      pausedDurationMs += recoveredMs;
      recoveredDurationMs += recoveredMs;
      elapsedMs -= recoveredMs;
    }
  }

  let averageKeyIntervalMs = session.averageKeyIntervalMs;
  let keyIntervalSamples = session.keyIntervalSamples;
  const intervalMs = session.lastInputAt === null ? 0 : nowMs - session.lastInputAt;
  // A committed composition is one event; pauses and unusable clock samples add no intervals.
  if (Number.isFinite(intervalMs) && intervalMs > 0) {
    keyIntervalSamples += 1;
    averageKeyIntervalMs += (intervalMs - averageKeyIntervalMs) / keyIntervalSamples;
  }

  return {
    ...session,
    input,
    errors,
    scoringErrors,
    countedInputs,
    status: finished ? 'finished' : 'running',
    startedAt,
    finishedAt: finished ? nowMs : null,
    pausedDurationMs,
    recoveredDurationMs,
    averageKeyIntervalMs,
    keyIntervalSamples,
    lastInputAt: Number.isFinite(nowMs) ? nowMs : null,
    lastInputElapsedMs: Number.isFinite(elapsedMs) ? Math.max(0, elapsedMs) : null,
    pendingPauseRecovery: false,
  };
}

export function backspace(
  session: TypingSession,
  options: TypingOptions = DEFAULT_OPTIONS,
): TypingSession {
  if (session.status === 'finished' || session.input.length === 0) {
    return session;
  }

  const errorIndex = firstError(session);
  const end =
    !options.stopOnError && options.mergeErrors && errorIndex !== -1
      ? errorIndex
      : session.input.length - 1;
  return {
    ...session,
    input: session.input.slice(0, end),
  };
}

export function pauseSession(
  session: TypingSession,
  nowMs: number,
  reason: PauseReason = 'manual',
): TypingSession {
  if (session.status !== 'running' && !(session.status === 'ready' && reason === 'layout'))
    return session;
  return {
    ...session,
    status: 'paused',
    pausedAt: nowMs,
    pauseReason: reason,
    lastInputAt: null,
    pendingPauseRecovery: session.startedAt !== null,
  };
}

export function resumeSession(session: TypingSession, nowMs: number): TypingSession {
  if (session.status !== 'paused' || session.pausedAt === null) return session;
  if (session.startedAt === null) {
    return { ...session, status: 'ready', pausedAt: null, pauseReason: null };
  }
  const pausedMs = nowMs - session.pausedAt;
  return {
    ...session,
    status: 'running',
    pausedAt: null,
    pauseReason: null,
    pausedDurationMs:
      session.pausedDurationMs + (Number.isFinite(pausedMs) ? Math.max(0, pausedMs) : 0),
  };
}

export function restartSession(session: TypingSession): TypingSession {
  return createSession(session.text);
}
