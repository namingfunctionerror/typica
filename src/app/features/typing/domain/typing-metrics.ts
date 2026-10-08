import { charactersMatch } from './text';
import type { TypingSession } from './typing-session';

export interface TypingMetrics {
  readonly elapsedMs: number;
  readonly correctCharacters: number;
  readonly typedCharacters: number;
  readonly totalCharacters: number;
  /** Non-whitespace runs whose final character has been entered. */
  readonly typedWords: number;
  readonly totalWords: number;
  readonly errors: number;
  /** Cumulative error units / cumulative accepted input units, from 0 to 100. */
  readonly errorPercentage: number;
  readonly charactersPerMinute: number;
  /** Fraction of the exercise currently entered, between 0 and 1. */
  readonly progress: number;
}

/** A standardized typing word is five characters, including spaces and punctuation. */
export function speedInUnit(cpm: number, unit: 'cpm' | 'wpm'): number {
  return unit === 'wpm' ? cpm / 5 : cpm;
}

export function getMetrics(session: TypingSession, nowMs: number): TypingMetrics {
  const duration =
    session.startedAt === null
      ? 0
      : (session.finishedAt ?? session.pausedAt ?? nowMs) -
        session.startedAt -
        session.pausedDurationMs;
  const elapsedMs = Number.isFinite(duration) ? Math.max(0, duration) : 0;
  const correctCharacters = session.input.reduce(
    (count, character, index) =>
      count + Number(charactersMatch(character, session.characters[index])),
    0,
  );
  const typedCharacters = session.input.length;
  const totalCharacters = session.characters.length;
  let totalWords = 0;
  let typedWords = 0;

  session.characters.forEach((character, index, characters) => {
    if (
      !/\s/u.test(character) &&
      (index === characters.length - 1 || /\s/u.test(characters[index + 1]))
    ) {
      totalWords += 1;
      if (index < typedCharacters) typedWords += 1;
    }
  });

  return {
    elapsedMs,
    correctCharacters,
    typedCharacters,
    totalCharacters,
    typedWords,
    totalWords,
    errors: session.errors,
    errorPercentage:
      session.countedInputs > 0 ? Math.min(100, (session.errors / session.countedInputs) * 100) : 0,
    charactersPerMinute: elapsedMs > 0 ? (correctCharacters * 60_000) / elapsedMs : 0,
    progress: totalCharacters > 0 ? typedCharacters / totalCharacters : 0,
  };
}
