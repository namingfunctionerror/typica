import { describe, expect, it } from 'vitest';
import { canShowScoreLevel, getResultAppearance } from './result-appearance';

describe('result appearance eligibility', () => {
  it('starts catalogue score levels at exactly 300 entered characters', () => {
    expect(canShowScoreLevel({ origin: 'catalog', typedCharacters: 299 })).toBe(false);
    expect(canShowScoreLevel({ origin: 'catalog', typedCharacters: 300 })).toBe(true);
    expect(canShowScoreLevel({ origin: 'catalog', typedCharacters: 1_500 })).toBe(true);
  });

  it.each([0, 299, 300, 1_500, 10_000])(
    'keeps custom text ineligible at %s characters',
    (typedCharacters) => {
      expect(canShowScoreLevel({ origin: 'custom', typedCharacters })).toBe(false);
      expect(getResultAppearance({ origin: 'custom', typedCharacters, score: 1_000 })).toBe(
        'common',
      );
    },
  );

  it.each([150, 250, 400, 600, 1_000])(
    'keeps a short catalogue result gray even with score %s',
    (score) => {
      expect(getResultAppearance({ origin: 'catalog', typedCharacters: 299, score })).toBe(
        'common',
      );
    },
  );

  it.each([
    [149.99, 'common'],
    [150, 'uncommon'],
    [249.99, 'uncommon'],
    [250, 'rare'],
    [399.99, 'rare'],
    [400, 'epic'],
    [599.99, 'epic'],
    [600, 'legendary'],
  ] as const)(
    'preserves score level boundaries for an eligible result at %s',
    (score, appearance) => {
      expect(getResultAppearance({ origin: 'catalog', typedCharacters: 300, score })).toBe(
        appearance,
      );
    },
  );

  it.each([-1, 300.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_VALUE])(
    'rejects unusable character count %s',
    (typedCharacters) => {
      expect(canShowScoreLevel({ origin: 'catalog', typedCharacters })).toBe(false);
      expect(getResultAppearance({ origin: 'catalog', typedCharacters, score: 600 })).toBe(
        'common',
      );
    },
  );

  it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'preserves the neutral appearance for unusable score %s',
    (score) => {
      expect(getResultAppearance({ origin: 'catalog', typedCharacters: 300, score })).toBe(
        'common',
      );
    },
  );
});
