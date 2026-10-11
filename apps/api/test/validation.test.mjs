import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { validateFinish, validateStart } from '../dist/validation.js';

function completed(overrides = {}) {
  return {
    id: randomUUID(),
    origin: 'custom',
    textVersionId: null,
    language: 'en',
    totalCharacters: 100,
    startedAt: '2026-01-01T10:00:00.000Z',
    finishedAt: '2026-01-01T10:00:30.000Z',
    rules: { stopOnError: true, mergeErrors: true, recoverPauseTime: false },
    keyboardPlatform: 'mac',
    activeDurationMs: 30_000,
    typedCharacters: 100,
    correctCharacters: 100,
    scoringErrors: 2,
    displayErrors: 1,
    countedInputs: 102,
    averageKeyIntervalMs: 200,
    keyIntervalSamples: 101,
    pausedDurationMs: 0,
    recoveredDurationMs: 0,
    rulesChanges: [],
    assessment: null,
    ...overrides,
  };
}

test('validates complete raw counters without taking a client score', () => {
  const value = completed();
  assert.deepEqual(validateFinish(value, value.id), value);
  assert.throws(() => validateFinish({ ...value, score: 10000 }, value.id));
  assert.throws(() => validateFinish({ ...value, owner: randomUUID() }, value.id));
});

test('rejects incomplete, inconsistent, excessive, and nonfinite results', () => {
  for (const override of [
    { typedCharacters: 99 },
    { correctCharacters: 101 },
    { scoringErrors: -1 },
    { displayErrors: 3 },
    { activeDurationMs: 60_000 },
    { recoveredDurationMs: 10_000 },
    { averageKeyIntervalMs: null, keyIntervalSamples: 2 },
    { averageKeyIntervalMs: 0 },
    { activeDurationMs: NaN },
    { activeDurationMs: Infinity },
    { activeDurationMs: 1 },
    { countedInputs: 0 },
    { correctCharacters: 99 },
    { finishedAt: '2025-12-31T10:00:00Z' },
    { totalCharacters: 2001, typedCharacters: 2001 },
    { origin: 'catalog', textVersionId: null },
    {
      rulesChanges: [
        {
          elapsedMs: 40_000,
          rules: { stopOnError: true, mergeErrors: true, recoverPauseTime: false },
        },
      ],
    },
  ]) {
    const value = completed(override);
    assert.throws(() => validateFinish(value, value.id), JSON.stringify(override));
  }
});

test('accepts instantaneous single-character completion and nullable cadence', () => {
  const value = completed({
    totalCharacters: 1,
    typedCharacters: 1,
    correctCharacters: 1,
    activeDurationMs: 0,
    scoringErrors: 0,
    displayErrors: 0,
    countedInputs: 1,
    averageKeyIntervalMs: null,
    keyIntervalSamples: 0,
    finishedAt: '2026-01-01T10:00:00.000Z',
  });
  assert.equal(validateFinish(value, value.id).activeDurationMs, 0);
});

test('rejects a mismatched route ID and unknown fields in a start payload', () => {
  const value = completed();
  assert.throws(() => validateStart(value, value.id));
  assert.throws(() => validateFinish(value, randomUUID()));
});
