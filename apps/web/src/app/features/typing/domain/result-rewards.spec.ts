import { describe, expect, it } from 'vitest';
import { getResultAwards, getScoreGoal, type ResultAwardInput } from './result-rewards';

describe('next score goal', () => {
  it.each([
    [0, 0, 150, 150, 0],
    [149.99, 0, 150, 1, 149 / 150],
    [150, 150, 250, 100, 0],
    [225.9, 150, 250, 25, 0.75],
    [249.99, 150, 250, 1, 0.99],
    [250, 250, 400, 150, 0],
    [399.99, 250, 400, 1, 149 / 150],
    [400, 400, 600, 200, 0],
    [500, 400, 600, 100, 0.5],
    [599.99, 400, 600, 1, 199 / 200],
  ])(
    'gives %s a future target consistent with its displayed score',
    (score, start, target, remaining, progress) => {
      expect(getScoreGoal(score)).toEqual({ start, target, remaining, progress });
    },
  );

  it.each([-1, Number.NaN, Number.NEGATIVE_INFINITY, Number.POSITIVE_INFINITY])(
    'keeps the goal usable for invalid score %s',
    (score) => {
      expect(getScoreGoal(score)).toEqual({ start: 0, target: 150, remaining: 150, progress: 0 });
    },
  );

  it.each([600, 600.01, 699.99, 700, 730, 1_250.8, Number.MAX_SAFE_INTEGER, Number.MAX_VALUE])(
    'keeps the final goal filled at %s without creating another target',
    (score) => {
      expect(getScoreGoal(score)).toEqual({ start: 400, target: 600, remaining: 0, progress: 1 });
    },
  );
});

const result: ResultAwardInput = {
  errors: 0,
  errorPercentage: 0,
  typedCharacters: 300,
  assessment: { status: 'rated', difficultyBand: 'easy' },
};

describe('earned result awards', () => {
  it('requires a meaningful attempt length, including for flawless difficult texts', () => {
    expect(
      getResultAwards({
        ...result,
        typedCharacters: 299,
        assessment: { status: 'rated', difficultyBand: 'extreme' },
      }),
    ).toEqual([]);
    expect(getResultAwards(result)).toEqual(['flawless']);
  });

  it('gives flawless attempts only the best accuracy award', () => {
    expect(getResultAwards(result)).toEqual(['flawless']);
  });

  it.each([
    [0.5, ['precision']],
    [1, ['precision']],
    [1.001, ['precision2']],
    [2, ['precision2']],
    [2.001, ['precision3']],
    [3, ['precision3']],
    [3.001, []],
  ] as const)(
    'awards only the best applicable accuracy tier at %s percent',
    (errorPercentage, awards) => {
      expect(getResultAwards({ ...result, errors: 1, errorPercentage })).toEqual(awards);
    },
  );

  it.each([1, 2, 3])(
    'requires 300 characters for the %s-percent accuracy award',
    (errorPercentage) => {
      const attempt = { ...result, errors: 1, errorPercentage };
      expect(getResultAwards({ ...attempt, typedCharacters: 299 })).toEqual([]);
      expect(getResultAwards({ ...attempt, typedCharacters: 300 })).toHaveLength(1);
    },
  );

  it.each(['hard', 'expert', 'extreme'] as const)(
    'recognizes rated %s texts only within the two-percent error limit',
    (difficultyBand) => {
      const attempt = {
        ...result,
        errors: 6,
        assessment: { status: 'rated' as const, difficultyBand },
      };
      expect(getResultAwards({ ...attempt, errorPercentage: 2 })).toEqual([
        'challenge',
        'precision2',
      ]);
      expect(getResultAwards({ ...attempt, errorPercentage: 2.001 })).toEqual(['precision3']);
    },
  );

  it.each([
    null,
    { status: 'rated', difficultyBand: 'easy' },
    { status: 'rated', difficultyBand: 'moderate' },
    { status: 'rated', difficultyBand: null },
    { status: 'too-short', difficultyBand: 'hard' },
    { status: 'unsupported', difficultyBand: 'extreme' },
  ] as const)('does not invent a challenge award without rated difficulty', (assessment) => {
    expect(getResultAwards({ ...result, assessment })).toEqual(['flawless']);
  });

  it('recognizes distance only above 1,000 characters even when accuracy earns no award', () => {
    const attempt = { ...result, errors: 40, errorPercentage: 4 };
    expect(getResultAwards({ ...attempt, typedCharacters: 999 })).toEqual([]);
    expect(getResultAwards({ ...attempt, typedCharacters: 1_000 })).toEqual([]);
    expect(getResultAwards({ ...attempt, typedCharacters: 1_001 })).toEqual(['distance']);
    expect(getResultAwards({ ...attempt, typedCharacters: 1_500 })).toEqual(['distance']);
  });

  it('keeps at most two highlights, preferring challenge and accuracy over distance', () => {
    const attempt = { ...result, typedCharacters: 1_001 };
    expect(getResultAwards(attempt)).toEqual(['flawless', 'distance']);
    expect(getResultAwards({ ...attempt, errors: 10, errorPercentage: 1 })).toEqual([
      'precision',
      'distance',
    ]);
    const hard = {
      ...attempt,
      assessment: { status: 'rated' as const, difficultyBand: 'hard' as const },
    };
    expect(getResultAwards(hard)).toEqual(['challenge', 'flawless']);
    expect(getResultAwards({ ...hard, errors: 10, errorPercentage: 1 })).toEqual([
      'challenge',
      'precision',
    ]);
    expect(getResultAwards({ ...hard, errors: 20, errorPercentage: 2 })).toEqual([
      'challenge',
      'precision2',
    ]);
    expect(getResultAwards({ ...hard, errors: 30, errorPercentage: 3 })).toEqual([
      'precision3',
      'distance',
    ]);
  });

  it.each([
    { typedCharacters: Number.NaN },
    { typedCharacters: Number.POSITIVE_INFINITY },
    { typedCharacters: -1 },
    { typedCharacters: 300.5 },
    { errors: Number.NaN },
    { errors: Number.POSITIVE_INFINITY },
    { errors: -1 },
    { errors: 0.5 },
    { errorPercentage: Number.NaN },
    { errorPercentage: Number.POSITIVE_INFINITY },
    { errorPercentage: -1 },
  ])('does not grant awards for unusable result data %j', (invalid) => {
    expect(getResultAwards({ ...result, ...invalid })).toEqual([]);
  });

  it('retains distance for repeated mistakes exceeding the exercise length', () => {
    expect(
      getResultAwards({ ...result, errors: 2_000, errorPercentage: 200, typedCharacters: 1_001 }),
    ).toEqual(['distance']);
  });
});
