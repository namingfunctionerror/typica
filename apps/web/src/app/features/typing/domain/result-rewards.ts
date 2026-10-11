import type { TextAssessment } from './text-assessment';

export interface ScoreGoal {
  readonly start: number;
  readonly target: number;
  readonly remaining: number;
  readonly progress: number;
}

export type ResultAwardId =
  'flawless' | 'precision' | 'precision2' | 'precision3' | 'distance' | 'challenge';

export interface ResultAwardInput {
  readonly errors: number;
  readonly errorPercentage: number;
  readonly typedCharacters: number;
  readonly assessment: Pick<TextAssessment, 'status' | 'difficultyBand'> | null;
}

const SCORE_GOALS = [150, 250, 400, 600] as const;

/** Follow the displayed whole score, keeping the final goal filled once reached. */
export function getScoreGoal(score: number): ScoreGoal {
  const current = Number.isFinite(score) && score >= 0 ? Math.floor(score) : 0;
  let start = 0;
  for (const target of SCORE_GOALS) {
    if (current < target) return scoreGoal(current, start, target);
    start = target;
  }

  return { start: 400, target: 600, remaining: 0, progress: 1 };
}

function scoreGoal(current: number, start: number, target: number): ScoreGoal {
  return {
    start,
    target,
    remaining: target - current,
    progress: (current - start) / (target - start),
  };
}

/** At most two earned highlights for a completed attempt, using scoring errors. */
export function getResultAwards({
  errors,
  errorPercentage,
  typedCharacters,
  assessment,
}: ResultAwardInput): readonly ResultAwardId[] {
  if (
    !Number.isSafeInteger(typedCharacters) ||
    typedCharacters < 300 ||
    !Number.isSafeInteger(errors) ||
    errors < 0 ||
    !Number.isFinite(errorPercentage) ||
    errorPercentage < 0
  ) {
    return [];
  }

  const awards: ResultAwardId[] = [];
  if (
    assessment?.status === 'rated' &&
    (assessment.difficultyBand === 'hard' ||
      assessment.difficultyBand === 'expert' ||
      assessment.difficultyBand === 'extreme') &&
    errorPercentage <= 2
  ) {
    awards.push('challenge');
  }
  if (errors === 0) {
    awards.push('flawless');
  } else if (errorPercentage <= 1) {
    awards.push('precision');
  } else if (errorPercentage <= 2) {
    awards.push('precision2');
  } else if (errorPercentage <= 3) {
    awards.push('precision3');
  }
  if (typedCharacters > 1_000) awards.push('distance');
  return awards.slice(0, 2);
}
