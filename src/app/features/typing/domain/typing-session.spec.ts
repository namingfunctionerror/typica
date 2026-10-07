import { describe, expect, it } from 'vitest';
import { MAX_CUSTOM_TEXT_LENGTH } from './text';
import { getMetrics } from './typing-metrics';
import { backspace, createSession, restartSession, typeText } from './typing-session';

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
      errors: 1,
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
    session = typeText(session, 'ат', 1_600);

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
    const finished = typeText(active, '\t\n👩🏽‍💻', 1_000);

    expect(restartSession(active)).toEqual(createSession(originalText));
    expect(restartSession(finished)).toEqual(createSession(originalText));
    expect(finished.status).toBe('finished');
  });

  it('does not apply the custom text limit to session creation', () => {
    const session = createSession('а'.repeat(MAX_CUSTOM_TEXT_LENGTH + 1));

    expect(session.characters).toHaveLength(MAX_CUSTOM_TEXT_LENGTH + 1);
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
