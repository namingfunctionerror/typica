import { charactersMatch } from './text';
import { calculateTypingScore } from './typing-score';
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
  /** Cumulative error units / total exercise characters; repeated mistakes can exceed 100%. */
  readonly errorPercentage: number;
  readonly scoringErrors: number;
  /** Accepted mismatching graphemes / total exercise characters, independent of grouping. */
  readonly scoringErrorPercentage: number;
  readonly charactersPerMinute: number;
  readonly score: number;
  /** Mean accepted-input event interval; excludes pause boundaries and has no Backspace samples. */
  readonly averageKeyIntervalMs: number | null;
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

  const rawCharactersPerMinute = elapsedMs > 0 ? (correctCharacters * 60_000) / elapsedMs : 0;
  const charactersPerMinute = Number.isFinite(rawCharactersPerMinute) ? rawCharactersPerMinute : 0;
  const averageKeyIntervalMs =
    session.keyIntervalSamples > 0 &&
    Number.isFinite(session.averageKeyIntervalMs) &&
    session.averageKeyIntervalMs > 0
      ? session.averageKeyIntervalMs
      : null;

  return {
    elapsedMs,
    correctCharacters,
    typedCharacters,
    totalCharacters,
    typedWords,
    totalWords,
    errors: session.errors,
    errorPercentage: totalCharacters > 0 ? (session.errors / totalCharacters) * 100 : 0,
    scoringErrors: session.scoringErrors,
    scoringErrorPercentage:
      totalCharacters > 0 ? (session.scoringErrors / totalCharacters) * 100 : 0,
    charactersPerMinute,
    score: calculateTypingScore(charactersPerMinute, session.scoringErrors, totalCharacters),
    averageKeyIntervalMs,
    progress: totalCharacters > 0 ? typedCharacters / totalCharacters : 0,
  };
}
