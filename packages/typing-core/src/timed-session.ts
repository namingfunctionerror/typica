import { charactersMatch, segmentText } from './text.js';
import { generateWords, type WordOptions } from './word-generator.js';

export const TEST_DURATION_MS = 30_000;
/** Generous ceiling: 50 input units/second for 30 seconds, plus the former burst allowance. */
export const MAX_TIMED_INPUT_UNITS = 1_516;
const BUFFER_AHEAD = 180;

export interface TimedSession {
  readonly options: WordOptions;
  readonly text: string;
  readonly characters: readonly string[];
  /** Empty strings mark target characters skipped by an early Space. */
  readonly input: readonly string[];
  /** Overflow stays attached to its word, keyed by that word's target separator index. */
  readonly extraInput: Readonly<Record<number, readonly string[]>>;
  readonly status: 'ready' | 'running' | 'finished';
  readonly startedAt: number | null;
  readonly finishedAt: number | null;
  readonly lastGeneratedWord: string;
  readonly acceptedKeys: number;
  readonly correctKeys: number;
  readonly skippedCharacters: number;
  readonly errors: number;
  /** Unique target positions that were mistyped or skipped; absent on older saved sessions. */
  readonly errorPositions?: readonly number[];
  /** Maximum overflow length at each separator, so repeating a correction cannot add credit. */
  readonly extraErrorCounts?: Readonly<Record<number, number>>;
  /** False when an older session did not preserve all historical mistakes. */
  readonly correctionHistoryComplete?: boolean;
}

export interface TimedMetrics {
  readonly elapsedMs: number;
  readonly charactersPerMinute: number;
  readonly rawCharactersPerMinute: number;
  readonly accuracy: number;
  readonly errors: number;
  /** Unique mistakes now replaced with correct input, including confirmed overflow removal. */
  readonly correctedErrors: number;
  /** Wrong, skipped and extra characters still present in the submitted text. */
  readonly remainingErrors: number;
  readonly correctCharacters: number;
  /** Final target positions, including skipped positions, plus retained overflow. */
  readonly totalCharacters: number;
  /** All accepted printable characters, including subsequent corrections. */
  readonly typedCharacters: number;
  readonly correctWords: number;
  /** Target words touched by the final input, including its unfinished last word. */
  readonly totalWords: number;
  /** Unique historically mistaken words that are now complete and correct; null for legacy history. */
  readonly correctedWords: number | null;
  /** Unique target words ever mistyped, skipped or overflowed; null for legacy history. */
  readonly errorWords: number | null;
}

export interface TimedGenerationPolicy {
  /** Clients replay server-issued text with extension disabled. */
  readonly extend?: boolean;
  readonly random?: () => number;
}

export function createTimedSession(
  options: WordOptions,
  text?: string,
  random?: () => number,
): TimedSession {
  const generated =
    text === undefined
      ? generateWords(options, 40, '', random)
      : { text, lastWord: text.split(' ').at(-1) ?? '' };
  return {
    options,
    text: generated.text,
    characters: segmentText(generated.text),
    input: [],
    extraInput: {},
    status: 'ready',
    startedAt: null,
    finishedAt: null,
    lastGeneratedWord: generated.lastWord,
    acceptedKeys: 0,
    correctKeys: 0,
    skippedCharacters: 0,
    errors: 0,
    errorPositions: [],
    extraErrorCounts: {},
    correctionHistoryComplete: true,
  };
}

function hasCorrectionHistory(session: TimedSession): boolean {
  return (
    session.correctionHistoryComplete ??
    (session.errorPositions !== undefined && session.extraErrorCounts !== undefined)
  );
}

function errorPositions(session: TimedSession): readonly number[] {
  // Old persisted attempts have no history; preserve the mistakes still visible when resumed.
  return (
    session.errorPositions ??
    session.input.flatMap((value, index) =>
      charactersMatch(value, session.characters[index]) ? [] : [index],
    )
  );
}

function extraErrorCounts(session: TimedSession): Readonly<Record<number, number>> {
  return (
    session.extraErrorCounts ??
    Object.fromEntries(
      Object.entries(session.extraInput).map(([index, value]) => [index, value.length]),
    )
  );
}

export function refreshTimedSession(session: TimedSession, now: number): TimedSession {
  if (session.status !== 'running' || session.startedAt === null) return session;
  const deadline = session.startedAt + TEST_DURATION_MS;
  return now >= deadline ? { ...session, status: 'finished', finishedAt: deadline } : session;
}

function extendBuffer(
  session: TimedSession,
  cursor: number,
  policy: TimedGenerationPolicy,
): TimedSession {
  if (policy.extend === false || session.characters.length - cursor >= BUFFER_AHEAD) return session;
  const generated = generateWords(session.options, 40, session.lastGeneratedWord, policy.random);
  const addition = ` ${generated.text}`;
  return {
    ...session,
    text: session.text + addition,
    characters: [...session.characters, ...segmentText(addition)],
    lastGeneratedWord: generated.lastWord,
  };
}

export function typeTimedText(
  session: TimedSession,
  value: string,
  now: number,
  policy: TimedGenerationPolicy = {},
): TimedSession {
  session = refreshTimedSession(session, now);
  if (session.status === 'finished') return session;
  const input = [...session.input];
  const extraInput = { ...session.extraInput };
  const mistakenPositions = new Set(errorPositions(session));
  const extraMistakes = { ...extraErrorCounts(session) };
  let acceptedKeys = session.acceptedKeys;
  let correctKeys = session.correctKeys;
  let skippedCharacters = session.skippedCharacters;
  let errors = session.errors;

  for (const character of segmentText(value)) {
    if (character !== ' ' && /[\p{Cc}\p{Cf}\s]/u.test(character)) continue;
    session = extendBuffer(session, input.length, policy);
    if (input.length >= session.characters.length) break;
    if (character !== ' ' && session.characters[input.length] === ' ') {
      extraInput[input.length] = [...(extraInput[input.length] ?? []), character];
      extraMistakes[input.length] = Math.max(
        extraMistakes[input.length] ?? 0,
        extraInput[input.length].length,
      );
      acceptedKeys += 1;
      errors += 1;
      continue;
    }
    if (character === ' ' && session.characters[input.length] !== ' ') {
      if (policy.extend === false && !session.characters.slice(input.length).includes(' ')) break;
      // Space can complete a partly entered word, but cannot skip an untouched word.
      if (input.length === 0 || session.characters[input.length - 1] === ' ') continue;
      while (input.length < session.characters.length && session.characters[input.length] !== ' ') {
        mistakenPositions.add(input.length);
        input.push('');
        skippedCharacters += 1;
        errors += 1;
      }
    }

    acceptedKeys += 1;
    if (charactersMatch(character, session.characters[input.length])) correctKeys += 1;
    else {
      mistakenPositions.add(input.length);
      errors += 1;
    }
    input.push(character);
  }

  if (acceptedKeys === session.acceptedKeys) return session;
  return extendBuffer(
    {
      ...session,
      input,
      extraInput,
      acceptedKeys,
      correctKeys,
      skippedCharacters,
      errors,
      errorPositions: [...mistakenPositions],
      extraErrorCounts: extraMistakes,
      correctionHistoryComplete: hasCorrectionHistory(session),
      status: 'running',
      startedAt: session.startedAt ?? now,
    },
    input.length,
    policy,
  );
}

export function eraseTimedText(session: TimedSession, now: number): TimedSession {
  session = refreshTimedSession(session, now);
  if (session.status === 'finished' || session.input.length === 0) return session;
  // Materialize legacy history before erasing it; deletion alone never awards a correction.
  session = {
    ...session,
    errorPositions: errorPositions(session),
    extraErrorCounts: extraErrorCounts(session),
    correctionHistoryComplete: hasCorrectionHistory(session),
  };
  const extras = session.extraInput[session.input.length];
  if (extras?.length) {
    const extraInput = { ...session.extraInput };
    if (extras.length === 1) delete extraInput[session.input.length];
    else extraInput[session.input.length] = extras.slice(0, -1);
    return { ...session, extraInput };
  }
  let end = session.input.length - 1;
  while (end > 0 && session.input[end - 1] === '') end -= 1;
  return { ...session, input: session.input.slice(0, end) };
}

export function getTimedMetrics(session: TimedSession, now: number): TimedMetrics {
  const elapsedMs =
    session.startedAt === null
      ? 0
      : Math.min(TEST_DURATION_MS, Math.max(0, (session.finishedAt ?? now) - session.startedAt));
  let correctCharacters = 0;
  const extraCharacters = Object.values(session.extraInput).reduce(
    (sum, value) => sum + value.length,
    0,
  );
  let remainingErrors = extraCharacters;
  for (let index = 0; index < session.input.length; index += 1) {
    const correct = charactersMatch(session.input[index], session.characters[index]);
    if (correct) correctCharacters += 1;
    else remainingErrors += 1;
  }
  const mistakenPositions = new Set(errorPositions(session));
  const extraMistakes = extraErrorCounts(session);
  let totalWords = 0;
  let correctWords = 0;
  let correctedWords = 0;
  let errorWords = 0;
  for (let start = 0; start < session.characters.length;) {
    let end = start;
    while (end < session.characters.length && session.characters[end] !== ' ') end += 1;
    const overflow = (session.extraInput[end]?.length ?? 0) > 0;
    const hadOverflow = (extraMistakes[end] ?? 0) > 0;
    let hadError = hadOverflow;
    let correct = end > start && session.input.length >= end && !overflow;
    for (let index = start; index < end; index += 1) {
      hadError ||= mistakenPositions.has(index);
      correct &&= charactersMatch(session.input[index], session.characters[index]);
    }
    if (session.input.length > start || overflow) totalWords += 1;
    if (correct) correctWords += 1;
    if (hadError) {
      errorWords += 1;
      // Removing overflow alone is not a completed repair: confirm it with Space.
      // Other corrections require the entire word, never just its corrected prefix.
      if (correct && (!hadOverflow || session.input[end] === ' ')) correctedWords += 1;
    }
    start = end + 1;
  }
  const scoredCharacters = session.acceptedKeys + session.skippedCharacters;
  const correctedTargets = errorPositions(session).filter(
    (index) =>
      index < session.input.length &&
      charactersMatch(session.input[index], session.characters[index]),
  ).length;
  const correctedExtras = Object.entries(extraErrorCounts(session)).reduce(
    (sum, [index, count]) => {
      const position = Number(index);
      // The correct separator confirms a repaired overflow. Stopping after Backspace is not enough.
      return session.input[position] === ' '
        ? sum + Math.max(0, count - (session.extraInput[position]?.length ?? 0))
        : sum;
    },
    0,
  );
  return {
    elapsedMs,
    charactersPerMinute: elapsedMs > 0 ? (correctCharacters * 60_000) / elapsedMs : 0,
    rawCharactersPerMinute: elapsedMs > 0 ? (session.acceptedKeys * 60_000) / elapsedMs : 0,
    accuracy: scoredCharacters > 0 ? (session.correctKeys / scoredCharacters) * 100 : 100,
    errors: session.errors,
    correctedErrors: correctedTargets + correctedExtras,
    remainingErrors,
    correctCharacters,
    totalCharacters: session.input.length + extraCharacters,
    typedCharacters: session.acceptedKeys,
    correctWords,
    totalWords,
    correctedWords: hasCorrectionHistory(session) ? correctedWords : null,
    errorWords: hasCorrectionHistory(session) ? errorWords : null,
  };
}
