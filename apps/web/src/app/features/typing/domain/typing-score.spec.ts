import { describe, expect, it } from 'vitest';
import { calculateTypingScore, getResultRarity, SCORE_VERSION } from './typing-score';

describe('typing score', () => {
  it('versions the CPM score and preserves speed for an error-free result', () => {
    expect(SCORE_VERSION).toBe('score-v1');
    expect(calculateTypingScore(320, 0, 600)).toBe(320);
    expect(calculateTypingScore(300, 30, 300)).toBeCloseTo(300 / 1.1 ** 2);
  });

  it('gives equal scores for equal speed and error rate regardless of text length', () => {
    expect(calculateTypingScore(300, 3, 300)).toBe(calculateTypingScore(300, 10, 1_000));
    expect(calculateTypingScore(300, 1, 300)).toBeGreaterThan(calculateTypingScore(300, 2, 300));
  });

  it('keeps repeated errors above the exercise length meaningful', () => {
    expect(calculateTypingScore(300, 600, 300)).toBeCloseTo(300 / 9);
  });

  it.each([
    [0, 0, 300],
    [-1, 0, 300],
    [Number.NaN, 0, 300],
    [Number.POSITIVE_INFINITY, 0, 300],
    [300, -1, 300],
    [300, Number.NaN, 300],
    [300, Number.POSITIVE_INFINITY, 300],
    [300, 0, 0],
    [300, 0, -1],
    [300, 0, Number.NaN],
    [300, 0, Number.POSITIVE_INFINITY],
  ])(
    'returns zero for unusable inputs (%s CPM, %s errors, %s characters)',
    (cpm, errors, total) => {
      expect(calculateTypingScore(cpm, errors, total)).toBe(0);
    },
  );

  it('keeps extreme finite inputs finite', () => {
    expect(calculateTypingScore(Number.MAX_VALUE, 0, 1)).toBe(Number.MAX_VALUE);
    expect(calculateTypingScore(300, Number.MAX_VALUE, Number.MIN_VALUE)).toBe(0);
  });

  it.each([
    [0, 'common'],
    [149.99, 'common'],
    [150, 'uncommon'],
    [249.99, 'uncommon'],
    [250, 'rare'],
    [399.99, 'rare'],
    [400, 'epic'],
    [599.99, 'epic'],
    [600, 'legendary'],
    [1_000, 'legendary'],
    [-1, 'common'],
    [Number.NaN, 'common'],
    [Number.POSITIVE_INFINITY, 'common'],
  ] as const)('assigns %s to %s without rounding across a threshold', (score, rarity) => {
    expect(getResultRarity(score)).toBe(rarity);
  });
});
