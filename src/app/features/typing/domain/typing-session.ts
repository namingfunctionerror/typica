import { charactersMatch, segmentText } from './text';

export type TypingStatus = 'ready' | 'running' | 'finished';

export interface TypingSession {
  readonly text: string;
  readonly characters: string[];
  readonly input: string[];
  readonly status: TypingStatus;
  readonly startedAt: number | null;
  readonly finishedAt: number | null;
  readonly errors: number;
}

export function createSession(text: string): TypingSession {
  return {
    text,
    characters: segmentText(text),
    input: [],
    status: 'ready',
    startedAt: null,
    finishedAt: null,
    errors: 0,
  };
}

export function typeText(session: TypingSession, value: string, nowMs: number): TypingSession {
  if (session.status === 'finished') {
    return session;
  }

  const remaining = session.characters.length - session.input.length;
  const accepted = segmentText(value).slice(0, remaining);

  if (accepted.length === 0) {
    return session;
  }

  const input = [...session.input, ...accepted];
  const errors = accepted.reduce(
    (count, character, index) =>
      count + Number(!charactersMatch(character, session.characters[session.input.length + index])),
    session.errors,
  );
  const finished = input.length === session.characters.length;

  return {
    ...session,
    input,
    errors,
    status: finished ? 'finished' : 'running',
    startedAt: session.startedAt ?? nowMs,
    finishedAt: finished ? nowMs : null,
  };
}

export function backspace(session: TypingSession): TypingSession {
  if (session.status === 'finished' || session.input.length === 0) {
    return session;
  }

  return {
    ...session,
    input: session.input.slice(0, -1),
  };
}

export function restartSession(session: TypingSession): TypingSession {
  return createSession(session.text);
}
