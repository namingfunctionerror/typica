import { describe, expect, it } from 'vitest';
import { MAX_CUSTOM_TEXT_LENGTH } from './text';
import { getMetrics } from './typing-metrics';
import {
  backspace,
  createSession,
  pauseSession,
  restartSession,
  resumeSession,
  typeText,
} from './typing-session';

describe('typing session', () => {
  it('starts only on a committed character, including an incorrect first character', () => {
    const ready = createSession('кот');

    expect(typeText(ready, '', 100)).toBe(ready);
    expect(backspace(ready)).toBe(ready);
    expect(getMetrics(ready, 60_000)).toMatchObject({
      elapsedMs: 0,
      typedCharacters: 0,
      errors: 0,
      charactersPerMinute: 0,
      progress: 0,
    });

    const started = typeText(ready, 'а', 500);

    expect(started).toMatchObject({ status: 'running', startedAt: 500, errors: 1, input: ['а'] });
    expect(ready).toMatchObject({ status: 'ready', startedAt: null, errors: 0, input: [] });
  });

  it('keeps cumulative errors through corrections and measures the corrected result', () => {
    let session = typeText(createSession('кот'), 'к', 1_000);
    session = typeText(session, 'а', 1_500);
    const beforeCorrection = session;
    session = backspace(session);

    expect(beforeCorrection.input).toEqual(['к', 'а']);
    expect(session.input).toEqual(['к']);
    expect(getMetrics(session, 2_000)).toMatchObject({
      typedCharacters: 1,
      correctCharacters: 1,
      errors: 1,
      progress: 1 / 3,
    });

    session = typeText(session, 'о', 2_000);
    session = typeText(session, 'т', 3_000);

    expect(getMetrics(session, 10_000)).toEqual({
      elapsedMs: 2_000,
      correctCharacters: 3,
      typedCharacters: 3,
      totalCharacters: 3,
      typedWords: 1,
      totalWords: 1,
      errors: 1,
      errorPercentage: (1 / 3) * 100,
      charactersPerMinute: 90,
      progress: 1,
    });
  });

  it('counts repeated mistakes again without restarting the clock after clearing the buffer', () => {
    let session = typeText(createSession('кот'), 'а', 1_000);
    session = backspace(session);

    expect(session.status).toBe('running');
    expect(session.startedAt).toBe(1_000);
    expect(getMetrics(session, 2_000)).toMatchObject({
      elapsedMs: 1_000,
      correctCharacters: 0,
      typedCharacters: 0,
      charactersPerMinute: 0,
      errors: 1,
    });

    session = typeText(session, 'а', 2_500);
    expect(session.errors).toBe(2);
    expect(session.startedAt).toBe(1_000);
  });

  it('reduces speed and progress when a correct character is removed', () => {
    const session = typeText(createSession('кот'), 'ко', 1_000);

    expect(getMetrics(session, 2_000).charactersPerMinute).toBe(120);
    expect(getMetrics(backspace(session), 2_000)).toMatchObject({
      correctCharacters: 1,
      typedCharacters: 1,
      charactersPerMinute: 60,
      progress: 1 / 3,
    });
  });

  it('finishes with errors and freezes time, input, and result until restart', () => {
    let session = typeText(createSession('кот'), 'к', 100);
    session = typeText(session, 'ат', 1_600, { stopOnError: false, mergeErrors: false });

    expect(session).toMatchObject({ status: 'finished', finishedAt: 1_600, errors: 1 });
    expect(typeText(session, 'о', 2_000)).toBe(session);
    expect(backspace(session)).toBe(session);
    expect(getMetrics(session, 60_000)).toEqual(getMetrics(session, 1_600));
    expect(getMetrics(session, 60_000)).toMatchObject({
      elapsedMs: 1_500,
      correctCharacters: 2,
      charactersPerMinute: 80,
      progress: 1,
    });
  });

  it('clips committed multi-grapheme composition at the remaining exercise length', () => {
    let session = typeText(createSession('а👩🏽‍💻б'), 'а', 100);
    session = typeText(session, '👩🏽‍💻блишнее', 1_100);

    expect(session.input).toEqual(['а', '👩🏽‍💻', 'б']);
    expect(session.errors).toBe(0);
    expect(session.status).toBe('finished');
    expect(getMetrics(session, 1_100).charactersPerMinute).toBe(180);
  });

  it('compares canonical Unicode equivalents without changing the displayed or entered text', () => {
    const session = typeText(createSession('é'), 'e\u0301', 100);

    expect(session.text).toBe('é');
    expect(session.input).toEqual(['e\u0301']);
    expect(session.errors).toBe(0);
    expect(getMetrics(session, 200).correctCharacters).toBe(1);
  });

  it('supports spaces, tabs, and newlines as explicit exercise positions', () => {
    const session = typeText(createSession('А  \t\nB!'), 'А  \t\nB!', 100);

    expect(session.input).toEqual(['А', ' ', ' ', '\t', '\n', 'B', '!']);
    expect(session.status).toBe('finished');
    expect(session.errors).toBe(0);
    expect(getMetrics(session, 200).totalCharacters).toBe(7);
  });

  it('resets all session state while retaining the exact exercise', () => {
    const originalText = 'А\t\n👩🏽‍💻';
    const active = typeText(createSession(originalText), 'x', 100);
    const finished = typeText(active, '\t\n👩🏽‍💻', 1_000, { stopOnError: false, mergeErrors: true });

    expect(restartSession(active)).toEqual(createSession(originalText));
    expect(restartSession(finished)).toEqual(createSession(originalText));
    expect(finished.status).toBe('finished');
  });

  it('does not apply the custom text limit to session creation', () => {
    const session = createSession('а'.repeat(MAX_CUSTOM_TEXT_LENGTH + 1));

    expect(session.characters).toHaveLength(MAX_CUSTOM_TEXT_LENGTH + 1);
  });

  it('stops a composition at its first wrong character and ignores further input until correction', () => {
    let session = typeText(createSession('hello'), 'hextra', 100);
    expect(session).toMatchObject({ input: ['h', 'e', 'x'], errors: 1, status: 'running' });
    expect(typeText(session, 'wrong', 200)).toBe(session);
    session = backspace(session);
    session = typeText(session, 'llo', 500);
    expect(session).toMatchObject({
      input: ['h', 'e', 'l', 'l', 'o'],
      errors: 1,
      status: 'finished',
    });
  });

  it('requires correcting an error at the last position before finishing in the default mode', () => {
    let session = typeText(createSession('a'), 'x', 100);
    expect(session).toMatchObject({ status: 'running', finishedAt: null, errors: 1 });
    expect(typeText(session, 'a', 200)).toBe(session);
    session = typeText(backspace(session), 'a', 300);
    expect(session).toMatchObject({ status: 'finished', finishedAt: 300, errors: 1 });
  });

  it('groups a pending error span as one mistake and erases it from the first wrong character', () => {
    const options = { stopOnError: false, mergeErrors: true };
    let session = typeText(createSession('abcdefg'), 'axcy', 100, options);
    session = typeText(session, 'ez', 200, options);
    expect(session).toMatchObject({ input: ['a', 'x', 'c', 'y', 'e', 'z'], errors: 1 });
    session = backspace(session, options);
    expect(session).toMatchObject({ input: ['a'], errors: 1 });
    session = typeText(session, 'bxd', 300, options);
    expect(session.errors).toBe(2);
    session = backspace(session, options);
    expect(session.input).toEqual(['a', 'b']);
    expect(backspace(session, options).input).toEqual(['a']);
  });

  it('counts each wrong character and erases one character when error grouping is disabled', () => {
    const options = { stopOnError: false, mergeErrors: false };
    let session = typeText(createSession('abcdefg'), 'axcy', 100, options);
    expect(session.errors).toBe(2);
    session = backspace(session, options);
    expect(session).toMatchObject({ input: ['a', 'x', 'c'], errors: 2 });
    session = backspace(session, options);
    expect(session.input).toEqual(['a', 'x']);
    session = typeText(session, 'x', 200, options);
    expect(session.errors).toBe(3);
  });

  it('excludes multiple pauses from elapsed time and rejects typed text while paused', () => {
    let session = typeText(createSession('abc'), 'a', 100);
    session = pauseSession(session, 500);
    expect(session).toMatchObject({ status: 'paused', pauseReason: 'manual', pausedAt: 500 });
    expect(typeText(session, 'b', 1_000)).toBe(session);
    expect(backspace(session)).toMatchObject({
      status: 'paused',
      pauseReason: 'manual',
      pausedAt: 500,
      input: [],
    });
    expect(getMetrics(session, 5_000).elapsedMs).toBe(400);
    session = resumeSession(session, 5_000);
    session = typeText(session, 'b', 5_100);
    session = pauseSession(session, 5_200, 'idle');
    expect(getMetrics(session, 8_000).elapsedMs).toBe(600);
    session = resumeSession(session, 8_000);
    session = typeText(session, 'c', 8_100);
    expect(getMetrics(session, 50_000).elapsedMs).toBe(700);
    expect(pauseSession(session, 50_000)).toBe(session);
    expect(resumeSession(session, 50_000)).toBe(session);
  });

  it('erases a merged mistake during a pause while preserving pause state and error history', () => {
    const options = { stopOnError: false, mergeErrors: true };
    let session = typeText(createSession('abcdef'), 'axcy', 100, options);
    session = pauseSession(session, 500, 'idle');

    const corrected = backspace(session, options);
    expect(corrected).toMatchObject({
      status: 'paused',
      pauseReason: 'idle',
      pausedAt: 500,
      input: ['a'],
      errors: 1,
      countedInputs: 2,
    });
    expect(getMetrics(corrected, 10_000).elapsedMs).toBe(400);
  });

  it('does not resume an exercise until typing has started it', () => {
    const ready = createSession('abc');
    expect(resumeSession(ready, 100)).toBe(ready);
    expect(pauseSession(ready, 100)).toBe(ready);
  });

  it('keeps empty exercises and zero or negative time intervals safe', () => {
    const empty = createSession('');

    expect(typeText(empty, 'а', 100)).toBe(empty);
    expect(getMetrics(empty, 100)).toMatchObject({
      progress: 0,
      elapsedMs: 0,
      charactersPerMinute: 0,
    });

    const running = typeText(createSession('кот'), 'к', 100);

    expect(getMetrics(running, 100)).toMatchObject({ elapsedMs: 0, charactersPerMinute: 0 });
    expect(getMetrics(running, 50)).toMatchObject({ elapsedMs: 0, charactersPerMinute: 0 });
    expect(getMetrics(running, Number.NaN)).toMatchObject({ elapsedMs: 0, charactersPerMinute: 0 });

    const instantFinish = typeText(createSession('кот'), 'кот', 100);
    expect(getMetrics(instantFinish, 200)).toMatchObject({ elapsedMs: 0, charactersPerMinute: 0 });
  });
});
