import type { SavedAttempt } from '@typica/contracts';
import { MIN_ASSESSMENT_LENGTH, type TextAssessment } from '../typing/domain/text-assessment';
import { speedInUnit } from '../typing/domain/typing-metrics';
import type { ResultPresentation } from '../typing/results-content/results-content';

export function formatAttemptDuration(durationMs: number): string {
  const seconds = Math.floor(Math.max(0, durationMs) / 1000);
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
}

/** Preserve saved scoring and assessment versions; only display units are preferences. */
export function presentSavedAttempt(
  attempt: SavedAttempt,
  speedUnit: 'cpm' | 'wpm',
  unitLabel: string,
): ResultPresentation {
  return {
    origin: attempt.origin,
    score: attempt.score,
    speed: speedInUnit(attempt.cpm, speedUnit),
    unit: unitLabel,
    time: formatAttemptDuration(attempt.activeDurationMs),
    typedCharacters: attempt.typedCharacters,
    errors: attempt.scoringErrors,
    errorPercentage: attempt.errorRatio * 100,
    averageKeyIntervalMs: attempt.averageKeyIntervalMs,
    assessment: attempt.assessment ?? unavailableAssessment(attempt.totalCharacters),
    shortSample:
      attempt.totalCharacters < MIN_ASSESSMENT_LENGTH || attempt.activeDurationMs < 60_000,
    passageTitle: attempt.title,
  };
}

function unavailableAssessment(characterCount: number): TextAssessment {
  return {
    version: 'unavailable',
    characterCount,
    lengthBand:
      characterCount < 500
        ? 'short'
        : characterCount < 800
          ? 'medium'
          : characterCount < 1_200
            ? 'long'
            : 'extended',
    language: 'unknown',
    profile: null,
    status: 'unsupported',
    reason: null,
    difficulty: null,
    difficultyBand: null,
    unsupportedCharacters: [],
    features: null,
  };
}
