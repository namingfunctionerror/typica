import { describe, expect, it } from 'vitest';
import { getMetrics, speedInUnit } from './typing-metrics';
import { backspace, createSession, pauseSession, resumeSession, typeText } from './typing-session';

describe('typing metrics', () => {
  it('scores every accepted wrong grapheme equally with or without display grouping', () => {
    const results = [true, false].map((mergeErrors) => {
      const options = { stopOnError: false, mergeErrors };
      let session = typeText(createSession('abcdef'), 'a', 100, options);
      session = typeText(session, 'xcyez', 1_100, options);
      return getMetrics(session, 5_000);
    });

    expect(results.map((metrics) => metrics.errors)).toEqual([1, 3]);
    for (const metrics of results) {
      expect(metrics).toMatchObject({
        scoringErrors: 3,
        scoringErrorPercentage: 50,
        correctCharacters: 3,
        charactersPerMinute: 180,
        score: 80,
      });
      expect(speedInUnit(metrics.charactersPerMinute, 'wpm')).toBe(36);
      expect(metrics.score).toBe(80);
    }
  });

  it('retains repeated corrected mistakes in the score while ignoring blocked input', () => {
    let session = typeText(createSession('abc'), 'a', 100);
    session = typeText(session, 'x', 300);
    expect(typeText(session, 'ignored', 400)).toBe(session);
    session = typeText(backspace(session), 'x', 500);
    session = typeText(backspace(session), 'b', 700);
    session = typeText(session, 'c', 900);

    const metrics = getMetrics(session, 10_000);
    expect(metrics).toMatchObject({ scoringErrors: 2, errors: 2, charactersPerMinute: 225 });
    expect(metrics.scoringErrorPercentage).toBeCloseTo(200 / 3);
    expect(metrics.score).toBeCloseTo(81);
  });

  it('reports no average until an interval exists and excludes intervals crossing a pause', () => {
    let session = createSession('abcdef');
    expect(getMetrics(session, 0).averageKeyIntervalMs).toBeNull();
    session = typeText(session, 'a', 100);
    expect(getMetrics(session, 200).averageKeyIntervalMs).toBeNull();
    session = typeText(session, 'bc', 300);
    expect(getMetrics(session, 400).averageKeyIntervalMs).toBe(200);
    session = resumeSession(pauseSession(session, 500), 10_000);
    session = typeText(session, 'd', 11_000);
    expect(getMetrics(session, 11_000).averageKeyIntervalMs).toBe(200);
    session = typeText(session, 'e', 11_300);
    expect(getMetrics(session, 11_300).averageKeyIntervalMs).toBe(250);
  });

  it('keeps empty, instantaneous, and unrepresentable speed results finite', () => {
    expect(getMetrics(createSession(''), 0)).toMatchObject({
      scoringErrors: 0,
      scoringErrorPercentage: 0,
      score: 0,
      averageKeyIntervalMs: null,
    });
    const instant = typeText(createSession('a'), 'a', 0);
    expect(getMetrics(instant, 10_000)).toMatchObject({ charactersPerMinute: 0, score: 0 });
    const running = typeText(createSession('ab'), 'a', 0);
    expect(getMetrics(running, Number.MIN_VALUE)).toMatchObject({
      charactersPerMinute: 0,
      score: 0,
    });
  });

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
    expect(getMetrics(session, 300).scoringErrorPercentage).toBe(200);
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
