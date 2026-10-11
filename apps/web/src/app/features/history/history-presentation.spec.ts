import { describe, expect, it } from 'vitest';
import type { SavedAttempt } from '@typica/contracts';
import { getResultAppearance } from '../typing/domain/result-appearance';
import { presentSavedAttempt } from './history-presentation';

const saved: SavedAttempt = {
  id: 'attempt-1',
  origin: 'catalog',
  textVersionId: 'version-1',
  textId: 'text-1',
  title: 'A saved passage',
  language: 'en',
  totalCharacters: 600,
  startedAt: '2026-10-09T12:00:00Z',
  finishedAt: '2026-10-09T12:02:30Z',
  rules: { stopOnError: false, mergeErrors: true, recoverPauseTime: true },
  keyboardPlatform: 'windows',
  activeDurationMs: 120_500,
  typedCharacters: 600,
  correctCharacters: 590,
  scoringErrors: 20,
  displayErrors: 2,
  countedInputs: 620,
  averageKeyIntervalMs: 200.5,
  keyIntervalSamples: 610,
  pausedDurationMs: 29_500,
  recoveredDurationMs: 4_000,
  rulesChanges: [],
  assessment: null,
  status: 'completed',
  cpm: 293.7759336099585,
  score: 275.128866023,
  errorRatio: 20 / 600,
  scoreVersion: 'saved-score-version',
  receivedAt: '2026-10-09T12:02:31Z',
};

describe('saved result presentation', () => {
  it('preserves saved score and scoring errors while changing the display speed unit', () => {
    const result = presentSavedAttempt(saved, 'wpm', 'words/min');
    expect(result.score).toBe(saved.score);
    expect(result.speed).toBe(saved.cpm / 5);
    expect(result.errors).toBe(20);
    expect(result.errorPercentage).toBeCloseTo(100 / 30);
    expect(result.time).toBe('02:00');
    expect(result.averageKeyIntervalMs).toBe(200.5);
    expect(result.shortSample).toBe(false);
  });

  it('keeps custom and short catalog results neutral even with a high saved score', () => {
    const custom = presentSavedAttempt(
      { ...saved, origin: 'custom', score: 800 },
      'cpm',
      'chars/min',
    );
    const short = presentSavedAttempt(
      { ...saved, typedCharacters: 299, totalCharacters: 299, score: 800 },
      'cpm',
      'chars/min',
    );
    expect(getResultAppearance(custom)).toBe('common');
    expect(getResultAppearance(short)).toBe('common');
    expect(short.shortSample).toBe(true);
    expect(custom.score).toBe(800);
  });

  it('does not invent a difficulty when an old saved attempt has no assessment', () => {
    const result = presentSavedAttempt(saved, 'cpm', 'chars/min');
    expect(result.assessment.characterCount).toBe(600);
    expect(result.assessment.difficulty).toBeNull();
    expect(result.assessment.difficultyBand).toBeNull();
    expect(result.assessment.features).toBeNull();
  });
});
