import { getResultRarity, type ResultRarity } from './typing-score';

export type ResultOrigin = 'catalog' | 'custom';

export interface ScoreLevelInput {
  readonly origin: ResultOrigin;
  readonly typedCharacters: number;
}

export interface ResultAppearanceInput extends ScoreLevelInput {
  readonly score: number;
}

/** Score levels are reserved for catalogue attempts with enough entered characters. */
export function canShowScoreLevel({ origin, typedCharacters }: ScoreLevelInput): boolean {
  return origin === 'catalog' && Number.isSafeInteger(typedCharacters) && typedCharacters >= 300;
}

/** Presentation eligibility does not change the attempt's numerical score. */
export function getResultAppearance(input: ResultAppearanceInput): ResultRarity {
  return canShowScoreLevel(input) ? getResultRarity(input.score) : 'common';
}
