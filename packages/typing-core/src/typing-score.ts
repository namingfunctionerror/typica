export const SCORE_VERSION = 'score-v1';

export type ResultRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

/** Score always uses CPM, regardless of the user's displayed speed unit. */
export function calculateTypingScore(cpm: number, errors: number, totalCharacters: number): number {
  if (
    !Number.isFinite(cpm) ||
    !Number.isFinite(errors) ||
    !Number.isFinite(totalCharacters) ||
    cpm <= 0 ||
    errors < 0 ||
    totalCharacters <= 0
  ) {
    return 0;
  }

  const score = cpm / (1 + errors / totalCharacters) ** 2;
  return Number.isFinite(score) ? score : 0;
}

export function getResultRarity(score: number): ResultRarity {
  if (!Number.isFinite(score) || score < 150) return 'common';
  if (score < 250) return 'uncommon';
  if (score < 400) return 'rare';
  if (score < 600) return 'epic';
  return 'legendary';
}
