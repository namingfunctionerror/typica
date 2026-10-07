import { charactersMatch } from './text';
import type { TypingSession } from './typing-session';

export interface TypingMetrics {
  readonly elapsedMs: number;
  readonly correctCharacters: number;
  readonly typedCharacters: number;
  readonly totalCharacters: number;
  readonly errors: number;
  readonly charactersPerMinute: number;
  /** Fraction of the exercise currently entered, between 0 and 1. */
  readonly progress: number;
}

export function getMetrics(session: TypingSession, nowMs: number): TypingMetrics {
  const duration =
    session.startedAt === null ? 0 : (session.finishedAt ?? nowMs) - session.startedAt;
  const elapsedMs = Number.isFinite(duration) ? Math.max(0, duration) : 0;
  const correctCharacters = session.input.reduce(
    (count, character, index) =>
      count + Number(charactersMatch(character, session.characters[index])),
    0,
  );
  const typedCharacters = session.input.length;
  const totalCharacters = session.characters.length;

  return {
    elapsedMs,
    correctCharacters,
    typedCharacters,
    totalCharacters,
    errors: session.errors,
    charactersPerMinute: elapsedMs > 0 ? (correctCharacters * 60_000) / elapsedMs : 0,
    progress: totalCharacters > 0 ? typedCharacters / totalCharacters : 0,
  };
}
