import { describe, expect, it } from 'vitest';
import { getMetrics, speedInUnit } from './typing-metrics';
import { backspace, createSession, typeText } from './typing-session';

describe('typing metrics', () => {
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
