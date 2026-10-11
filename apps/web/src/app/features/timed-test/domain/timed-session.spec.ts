import { describe, expect, it } from 'vitest';
import {
  createTimedSession,
  eraseTimedText,
  getTimedMetrics,
  refreshTimedSession,
  TEST_DURATION_MS,
  typeTimedText,
  type TimedSession,
} from './timed-session';
import { segmentText } from '../../typing/domain/text';

function fixture(text = 'hello world again'): TimedSession {
  return {
    ...createTimedSession({ language: 'en', numbers: false, punctuation: false }),
    text,
    characters: segmentText(text),
    lastGeneratedWord: text.split(' ').at(-1)!,
  };
}

describe('timed typing session', () => {
  it('starts on a wrong printable character and keeps running after entering the current buffer', () => {
    const initial = fixture();
    const wrong = typeTimedText(initial, 'x', 200);
    expect(wrong).toMatchObject({ status: 'running', startedAt: 200, errors: 1 });
    const completed = typeTimedText(initial, initial.text, 200);
    expect(completed.status).toBe('running');
    expect(completed.text.startsWith(initial.text)).toBe(true);
    expect(completed.characters.length).toBeGreaterThan(completed.input.length);
  });

  it('records skipped characters as errors and only the physical space as raw input', () => {
    const initial = fixture();
    expect(typeTimedText(initial, ' ', 50).status).toBe('ready');
    const skipped = typeTimedText(initial, 'h ', 100);
    expect(skipped.input).toEqual(['h', '', '', '', '', ' ']);
    expect(getTimedMetrics(skipped, 30_100)).toMatchObject({
      correctCharacters: 2,
      typedCharacters: 2,
      errors: 4,
      correctWords: 0,
      charactersPerMinute: 4,
      rawCharactersPerMinute: 4,
    });
    expect(getTimedMetrics(skipped, 30_100).accuracy).toBeCloseTo(100 / 3);
    expect(typeTimedText(skipped, ' ', 200).input).toEqual(skipped.input);
    expect(eraseTimedText(skipped, 200).input).toEqual(['h']);
  });

  it('retains cumulative errors and accuracy after correcting a mistake', () => {
    let session = typeTimedText(fixture(), 'x', 0);
    session = eraseTimedText(session, 100);
    session = typeTimedText(session, 'hello', 200);
    expect(getTimedMetrics(session, TEST_DURATION_MS)).toMatchObject({
      correctCharacters: 5,
      typedCharacters: 6,
      errors: 1,
      correctedErrors: 1,
      remainingErrors: 0,
      correctWords: 1,
      charactersPerMinute: 10,
      rawCharactersPerMinute: 12,
    });
    expect(getTimedMetrics(session, TEST_DURATION_MS).accuracy).toBeCloseTo((5 / 6) * 100);
  });

  it('keeps overflow on the current word until a space is entered', () => {
    const initial = fixture('cat dog');
    const overflow = typeTimedText(initial, 'catss', 0);
    expect(overflow.input).toEqual(['c', 'a', 't']);
    expect(overflow.extraInput).toEqual({ 3: ['s', 's'] });
    expect(overflow.characters[overflow.input.length]).toBe(' ');
    const nextWord = typeTimedText(overflow, ' ', 100);
    expect(nextWord.input).toEqual(['c', 'a', 't', ' ']);
    expect(nextWord.extraInput).toEqual({ 3: ['s', 's'] });
    expect(nextWord.characters[nextWord.input.length]).toBe('d');
    expect(getTimedMetrics(nextWord, 30_000)).toMatchObject({
      correctCharacters: 4,
      typedCharacters: 6,
      errors: 2,
      correctWords: 0,
      charactersPerMinute: 8,
      rawCharactersPerMinute: 12,
    });
    expect(getTimedMetrics(nextWord, 30_000).accuracy).toBeCloseTo((4 / 6) * 100);
    expect(typeTimedText(initial, 'catss ', 0).input).toEqual(nextWord.input);
    expect(typeTimedText(initial, 'catss ', 0).extraInput).toEqual(nextWord.extraInput);
    const complete = typeTimedText(nextWord, 'dog', 200);
    expect(getTimedMetrics(complete, 30_000).correctWords).toBe(1);
  });

  it('counts a correction only after a wrong character is replaced with the correct one', () => {
    let session = typeTimedText(fixture('cat dog'), 'x', 0);
    expect(getTimedMetrics(session, 100)).toMatchObject({ correctedErrors: 0, remainingErrors: 1 });
    session = eraseTimedText(session, 100);
    expect(getTimedMetrics(session, 200)).toMatchObject({ correctedErrors: 0, remainingErrors: 0 });
    session = typeTimedText(session, 'z', 200);
    expect(getTimedMetrics(session, 300)).toMatchObject({ correctedErrors: 0, remainingErrors: 1 });
    session = typeTimedText(eraseTimedText(session, 300), 'c', 400);
    expect(getTimedMetrics(session, 500)).toMatchObject({
      errors: 2,
      correctedErrors: 1,
      remainingErrors: 0,
      correctCharacters: 1,
    });
  });

  it('does not award repeated correction credit for the same target position', () => {
    let session = typeTimedText(fixture('cat dog'), 'x', 0);
    for (let index = 0; index < 4; index++) {
      session = typeTimedText(eraseTimedText(session, 100), 'c', 200);
      expect(getTimedMetrics(session, 300).correctedErrors).toBe(1);
      session = typeTimedText(eraseTimedText(session, 400), 'x', 500);
      expect(getTimedMetrics(session, 600)).toMatchObject({
        correctedErrors: 0,
        remainingErrors: 1,
      });
    }
    session = typeTimedText(eraseTimedText(session, 700), 'c', 800);
    expect(getTimedMetrics(session, TEST_DURATION_MS)).toMatchObject({
      errors: 5,
      correctedErrors: 1,
      charactersPerMinute: 2,
      accuracy: 50,
    });
  });

  it('counts retyped skipped positions individually while retaining cumulative accuracy', () => {
    let session = typeTimedText(fixture('cat dog'), 'c ', 0);
    expect(getTimedMetrics(session, 100)).toMatchObject({ correctedErrors: 0, remainingErrors: 2 });
    session = eraseTimedText(session, 100);
    expect(getTimedMetrics(session, 200).correctedErrors).toBe(0);
    session = typeTimedText(session, 'a', 200);
    expect(getTimedMetrics(session, 300).correctedErrors).toBe(1);
    session = typeTimedText(session, 't ', 300);
    expect(getTimedMetrics(session, TEST_DURATION_MS)).toMatchObject({
      errors: 2,
      correctedErrors: 2,
      remainingErrors: 0,
      correctCharacters: 4,
    });
    expect(getTimedMetrics(session, TEST_DURATION_MS).accuracy).toBeCloseTo((5 / 7) * 100);
  });

  it('confirms removed overflow with a correct separator and never counts the same slots twice', () => {
    let session = typeTimedText(fixture('cat dog'), 'catss', 0);
    session = eraseTimedText(session, 100);
    expect(getTimedMetrics(session, 200)).toMatchObject({ correctedErrors: 0, remainingErrors: 1 });
    session = typeTimedText(session, ' ', 200);
    expect(getTimedMetrics(session, 300)).toMatchObject({ correctedErrors: 1, remainingErrors: 1 });
    session = eraseTimedText(eraseTimedText(session, 300), 400);
    expect(getTimedMetrics(session, 500)).toMatchObject({ correctedErrors: 0, remainingErrors: 0 });
    session = typeTimedText(session, ' ', 500);
    expect(getTimedMetrics(session, 600)).toMatchObject({ correctedErrors: 2, remainingErrors: 0 });
    session = typeTimedText(eraseTimedText(session, 600), 's', 700);
    session = typeTimedText(eraseTimedText(session, 800), ' ', 900);
    expect(getTimedMetrics(session, 1_000)).toMatchObject({
      errors: 3,
      correctedErrors: 2,
      remainingErrors: 0,
    });
  });

  it('counts only actual errors left in the text separately from historical mistakes', () => {
    let session = typeTimedText(fixture('cat dog now'), 'x', 0);
    session = typeTimedText(eraseTimedText(session, 100), 'ca dzgs n', 200);
    expect(getTimedMetrics(session, 300)).toMatchObject({
      errors: 4,
      correctedErrors: 1,
      remainingErrors: 3,
    });
  });

  it('can correct remaining mistakes in saved sessions that predate correction history', () => {
    const current = typeTimedText(fixture('cat dog'), 'x', 0);
    const { errorPositions: _positions, extraErrorCounts: _extras, ...legacy } = current;
    expect(getTimedMetrics(legacy, 100)).toMatchObject({ correctedErrors: 0, remainingErrors: 1 });
    const repaired = typeTimedText(eraseTimedText(legacy, 100), 'c', 200);
    expect(getTimedMetrics(repaired, 300)).toMatchObject({
      correctedErrors: 1,
      remainingErrors: 0,
    });

    const extra = typeTimedText(fixture('cat dog'), 'cats', 0);
    const {
      errorPositions: _extraPositions,
      extraErrorCounts: _extraCounts,
      ...legacyExtra
    } = extra;
    const repairedExtra = typeTimedText(eraseTimedText(legacyExtra, 100), ' ', 200);
    expect(getTimedMetrics(repairedExtra, 300)).toMatchObject({
      correctedErrors: 1,
      remainingErrors: 0,
    });
  });

  it('does not count a correction entered at or after the deadline', () => {
    let session = typeTimedText(fixture('cat dog'), 'x', 0);
    session = eraseTimedText(session, TEST_DURATION_MS - 1);
    session = typeTimedText(session, 'c', TEST_DURATION_MS);
    expect(getTimedMetrics(session, TEST_DURATION_MS)).toMatchObject({
      errors: 1,
      correctedErrors: 0,
      remainingErrors: 0,
      correctCharacters: 0,
    });
  });

  it('erases overflow before target characters and restores word credit without erasing accuracy history', () => {
    let session = typeTimedText(fixture('cat dog'), 'catss ', 0);
    session = eraseTimedText(session, 100);
    expect(session.input).toEqual(['c', 'a', 't']);
    expect(session.extraInput).toEqual({ 3: ['s', 's'] });
    session = eraseTimedText(session, 200);
    expect(session.input).toEqual(['c', 'a', 't']);
    expect(session.extraInput).toEqual({ 3: ['s'] });
    expect(getTimedMetrics(session, 30_000).correctWords).toBe(0);
    session = eraseTimedText(session, 300);
    expect(session.extraInput).toEqual({});
    expect(getTimedMetrics(session, 30_000)).toMatchObject({
      correctWords: 1,
      correctCharacters: 3,
      typedCharacters: 6,
      errors: 2,
    });
    expect(getTimedMetrics(session, 30_000).accuracy).toBeCloseTo((4 / 6) * 100);
    session = eraseTimedText(session, 400);
    expect(session.input).toEqual(['c', 'a']);
    expect(getTimedMetrics(session, 30_000).correctWords).toBe(0);
  });

  it('preserves overflow and forbids its correction after the deadline', () => {
    const running = typeTimedText(fixture('cat dog'), 'cats', 100);
    const finished = eraseTimedText(running, 30_100);
    expect(finished.status).toBe('finished');
    expect(finished.extraInput).toEqual({ 3: ['s'] });
    expect(typeTimedText(running, 's', 30_100).extraInput).toEqual({ 3: ['s'] });
  });

  it('finishes at the deadline and rejects late input and deletion before a clock refresh', () => {
    const running = typeTimedText(fixture(), 'hello', 120);
    const lateInput = typeTimedText(running, ' world', 30_121);
    expect(lateInput).toMatchObject({ status: 'finished', finishedAt: 30_120 });
    expect(lateInput.input).toEqual(running.input);
    expect(eraseTimedText(running, 30_120).input).toEqual(running.input);
    expect(refreshTimedSession(running, 90_000).finishedAt).toBe(30_120);
    expect(getTimedMetrics(lateInput, 90_000).elapsedMs).toBe(TEST_DURATION_MS);
  });

  it('accepts composed graphemes with the existing text comparison rules', () => {
    const session = typeTimedText(fixture('été ёлка'), 'e\u0301té елка', 10);
    expect(getTimedMetrics(session, 1_010)).toMatchObject({
      correctCharacters: 8,
      errors: 0,
      accuracy: 100,
      correctWords: 2,
    });
  });

  it('ignores non-printable characters and does not start on deletion', () => {
    const initial = createTimedSession({ language: 'en', numbers: false, punctuation: false });
    expect(typeTimedText(initial, '\n\t\u0000', 100)).toBe(initial);
    expect(eraseTimedText(initial, 200)).toBe(initial);
  });

  it('uses final input denominators, including skipped characters, overflow and an unfinished word', () => {
    const session = typeTimedText(fixture('cat dog now'), 'c dogx n', 0, { extend: false });
    expect(getTimedMetrics(session, TEST_DURATION_MS)).toMatchObject({
      correctCharacters: 7,
      totalCharacters: 10,
      correctWords: 0,
      totalWords: 3,
      correctedWords: 0,
      errorWords: 2,
    });
  });

  it('counts each mistaken word once and requires the whole correction to remain in final input', () => {
    let session = typeTimedText(fixture('cat dog now'), 'x', 0, { extend: false });
    for (let repetition = 0; repetition < 3; repetition++) {
      session = typeTimedText(eraseTimedText(session, 100), 'c', 200, { extend: false });
      expect(getTimedMetrics(session, 300)).toMatchObject({ correctedWords: 0, errorWords: 1 });
      session = typeTimedText(eraseTimedText(session, 400), 'x', 500, { extend: false });
    }
    session = typeTimedText(eraseTimedText(session, 600), 'cat', 700, { extend: false });
    expect(getTimedMetrics(session, 800)).toMatchObject({
      correctedWords: 1,
      errorWords: 1,
      correctWords: 1,
      totalWords: 1,
    });
    const clean = typeTimedText(fixture('cat dog now'), 'cat', 0, { extend: false });
    expect(getTimedMetrics(session, 800).charactersPerMinute).toBe(
      getTimedMetrics(clean, 800).charactersPerMinute,
    );
    expect(getTimedMetrics(session, 800).accuracy).toBeLessThan(
      getTimedMetrics(clean, 800).accuracy,
    );
    session = eraseTimedText(session, 900);
    expect(getTimedMetrics(session, 1000)).toMatchObject({
      correctedWords: 0,
      errorWords: 1,
      correctWords: 0,
      totalWords: 1,
    });
    session = eraseTimedText(eraseTimedText(session, 1100), 1200);
    expect(getTimedMetrics(session, TEST_DURATION_MS)).toMatchObject({
      correctedWords: 0,
      errorWords: 1,
      totalCharacters: 0,
      totalWords: 0,
      charactersPerMinute: 0,
    });
  });

  it('counts repaired skipped words and confirms repaired overflow only on Space', () => {
    let session = typeTimedText(fixture('cat dog'), 'c ', 0, { extend: false });
    session = typeTimedText(eraseTimedText(session, 100), 'atx', 200, { extend: false });
    expect(getTimedMetrics(session, 300)).toMatchObject({ correctedWords: 0, errorWords: 1 });
    session = eraseTimedText(session, 400);
    expect(getTimedMetrics(session, 500)).toMatchObject({
      correctedWords: 0,
      correctWords: 1,
      errorWords: 1,
    });
    session = typeTimedText(session, ' ', 600, { extend: false });
    expect(getTimedMetrics(session, 700)).toMatchObject({ correctedWords: 1, errorWords: 1 });
  });

  it('recognizes the complete last target word and Unicode graphemes', () => {
    const session = typeTimedText(fixture('été ёлка'), 'e\u0301té елка', 0, { extend: false });
    expect(getTimedMetrics(session, TEST_DURATION_MS)).toMatchObject({
      correctCharacters: 8,
      totalCharacters: 8,
      correctWords: 2,
      totalWords: 2,
      correctedWords: 0,
      errorWords: 0,
    });
  });

  it('does not invent word correction history for old sessions or after their edits', () => {
    const current = typeTimedText(fixture('cat dog'), 'x', 0, { extend: false });
    const {
      errorPositions: _positions,
      extraErrorCounts: _extras,
      correctionHistoryComplete: _complete,
      ...legacy
    } = current;
    expect(getTimedMetrics(legacy, 100)).toMatchObject({
      correctedWords: null,
      errorWords: null,
      totalWords: 1,
    });
    const repaired = typeTimedText(eraseTimedText(legacy, 200), 'cat', 300, { extend: false });
    expect(getTimedMetrics(repaired, 400)).toMatchObject({
      correctedWords: null,
      errorWords: null,
      correctWords: 1,
    });
  });
});
