import { describe, expect, it } from 'vitest';
import { getMetrics, speedInUnit } from './typing-metrics';
import { backspace, createSession, typeText } from './typing-session';

describe('typing metrics', () => {
  it('measures cumulative mistakes against the whole exercise and retains history after correction', () => {
    let session = createSession('abc');
    expect(getMetrics(session, 0).errorPercentage).toBe(0);
    session = typeText(session, 'ax', 100);
    expect(session.countedInputs).toBe(2);
    expect(getMetrics(session, 100).errorPercentage).toBeCloseTo(100 / 3);
    session = typeText(session, 'ignored', 200);
    expect(session.countedInputs).toBe(2);
    expect(getMetrics(session, 200).errorPercentage).toBeCloseTo(100 / 3);
    session = backspace(session);
    expect(getMetrics(session, 200).errorPercentage).toBeCloseTo(100 / 3);
    session = typeText(session, 'b', 300);
    expect(session.countedInputs).toBe(3);
    expect(getMetrics(session, 300).errorPercentage).toBeCloseTo(100 / 3);
    session = backspace(backspace(session));
    expect(session.input).toEqual([]);
    expect(getMetrics(session, 300).errorPercentage).toBeCloseTo(100 / 3);
  });

  it('counts a merged error span once while keeping the whole exercise as the denominator', () => {
    const options = { stopOnError: false, mergeErrors: true };
    let session = typeText(createSession('abcdefg'), 'axcy', 100, options);
    session = typeText(session, 'ef', 200, options);
    expect(session).toMatchObject({ errors: 1, countedInputs: 2 });
    expect(getMetrics(session, 200).errorPercentage).toBeCloseTo(100 / 7);
    session = backspace(session, options);
    session = typeText(session, 'bxd', 300, options);
    expect(session).toMatchObject({ errors: 2, countedInputs: 4 });
    expect(getMetrics(session, 300).errorPercentage).toBeCloseTo(200 / 7);
  });

  it('counts every mistake when error grouping is disabled', () => {
    const options = { stopOnError: false, mergeErrors: false };
    let session = typeText(createSession('abcdefg'), 'axcy', 100, options);
    expect(session).toMatchObject({ errors: 2, countedInputs: 4 });
    expect(getMetrics(session, 100).errorPercentage).toBeCloseTo(200 / 7);
    session = backspace(session, options);
    session = typeText(session, 'x', 200, options);
    expect(session).toMatchObject({ errors: 3, countedInputs: 5 });
    expect(getMetrics(session, 200).errorPercentage).toBeCloseTo(300 / 7);
  });

  it('allows repeated mistakes to exceed the exercise length', () => {
    let session = typeText(createSession('a'), 'x', 100);
    expect(getMetrics(session, 100).errorPercentage).toBe(100);

    session = typeText(backspace(session), 'x', 200);
    expect(getMetrics(session, 200).errorPercentage).toBe(200);

    session = typeText(backspace(session), 'a', 300);
    expect(getMetrics(session, 300).errorPercentage).toBe(200);
  });

  it('uses all graphemes, including whitespace, for the error percentage', () => {
    const session = typeText(createSession('👩🏽‍💻 e\u0301'), 'x', 100);
    expect(getMetrics(session, 100).totalCharacters).toBe(3);
    expect(getMetrics(session, 100).errorPercentage).toBeCloseTo(100 / 3);
    expect(getMetrics(createSession(''), 100).errorPercentage).toBe(0);
  });

  it('converts speed with five characters per standardized word without rounding', () => {
    expect(speedInUnit(241.75, 'cpm')).toBe(241.75);
    expect(speedInUnit(241.75, 'wpm')).toBe(48.35);
    expect(speedInUnit(0, 'wpm')).toBe(0);
  });

  it('counts punctuation as part of a word and completes it before its following space', () => {
    let session = typeText(createSession('Hello, world!'), 'Hello', 100);
    expect(getMetrics(session, 200)).toMatchObject({ typedWords: 0, totalWords: 2 });

    session = typeText(session, ',', 200);
    expect(getMetrics(session, 300)).toMatchObject({ typedWords: 1, totalWords: 2 });

    session = typeText(session, ' ', 300);
    expect(getMetrics(session, 400).typedWords).toBe(1);
  });

  it('counts the final word without requiring trailing whitespace', () => {
    let session = typeText(createSession('one two'), 'one tw', 100);
    expect(getMetrics(session, 200)).toMatchObject({ typedWords: 1, totalWords: 2 });

    session = typeText(session, 'o', 200);
    expect(getMetrics(session, 300)).toMatchObject({ typedWords: 2, totalWords: 2 });
  });

  it('treats repeated spaces, tabs, newlines, and Unicode spaces as word separators', () => {
    const session = typeText(createSession('  one\t\n two\u00a0three  '), '  one\t\n two', 100);
    expect(getMetrics(session, 200)).toMatchObject({ typedWords: 2, totalWords: 3 });
    expect(getMetrics(createSession(' \t\n\u00a0'), 200)).toMatchObject({
      typedWords: 0,
      totalWords: 0,
    });
    expect(getMetrics(createSession(''), 200)).toMatchObject({ typedWords: 0, totalWords: 0 });
  });

  it('uses grapheme positions when counting completed Unicode words', () => {
    let session = typeText(createSession('👩🏽‍💻 e\u0301lan fin'), '👩🏽‍💻 e\u0301la', 100);
    expect(getMetrics(session, 200)).toMatchObject({ typedWords: 1, totalWords: 3 });

    session = typeText(session, 'n', 200);
    expect(getMetrics(session, 300)).toMatchObject({ typedWords: 2, totalWords: 3 });
  });

  it('updates completed words after backspace and correction while retaining errors', () => {
    let session = typeText(createSession('cat dog'), 'cax', 100);
    expect(getMetrics(session, 200)).toMatchObject({ typedWords: 1, errors: 1 });

    session = backspace(session);
    expect(getMetrics(session, 200)).toMatchObject({ typedWords: 0, errors: 1 });

    session = typeText(session, 't ', 300);
    expect(getMetrics(session, 400)).toMatchObject({ typedWords: 1, correctCharacters: 4 });

    session = backspace(session);
    expect(getMetrics(session, 400)).toMatchObject({ typedWords: 1, correctCharacters: 3 });
  });
});
