import { charactersMatch, segmentText } from './text';

export type TypingStatus = 'ready' | 'running' | 'paused' | 'finished';
export type PauseReason = 'manual' | 'idle';

export interface TypingOptions {
  readonly stopOnError: boolean;
  readonly mergeErrors: boolean;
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
  readonly pausedDurationMs: number;
  readonly pauseReason: PauseReason | null;
  readonly errors: number;
  /** Cumulative accepted input units; a pending merged error span contributes one unit. */
  readonly countedInputs: number;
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
    pauseReason: null,
    errors: 0,
    countedInputs: 0,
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
  let countedInputs = session.countedInputs;
  for (const character of segmentText(value)) {
    if (input.length === session.characters.length || (options.stopOnError && hasError)) break;
    if (options.stopOnError || !options.mergeErrors || !hasError) countedInputs += 1;
    if (!charactersMatch(character, session.characters[input.length])) {
      if (options.stopOnError || !options.mergeErrors || !hasError) errors += 1;
      hasError = true;
    }
    input.push(character);
  }
  if (input.length === session.input.length) return session;
  const finished = input.length === session.characters.length && !(options.stopOnError && hasError);

  return {
    ...session,
    input,
    errors,
    countedInputs,
    status: finished ? 'finished' : 'running',
    startedAt: session.startedAt ?? nowMs,
    finishedAt: finished ? nowMs : null,
  };
}

export function backspace(
  session: TypingSession,
  options: TypingOptions = DEFAULT_OPTIONS,
): TypingSession {
  if (session.status === 'finished' || session.status === 'paused' || session.input.length === 0) {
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
  if (session.status !== 'running') return session;
  return { ...session, status: 'paused', pausedAt: nowMs, pauseReason: reason };
}

export function resumeSession(session: TypingSession, nowMs: number): TypingSession {
  if (session.status !== 'paused' || session.pausedAt === null) return session;
  return {
    ...session,
    status: 'running',
    pausedAt: null,
    pauseReason: null,
    pausedDurationMs: session.pausedDurationMs + Math.max(0, nowMs - session.pausedAt),
  };
}

export function restartSession(session: TypingSession): TypingSession {
  return createSession(session.text);
}
