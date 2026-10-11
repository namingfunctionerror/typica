import {
  getTimedMetrics,
  segmentText,
  type TimedMetrics,
  type TimedSession,
} from '@typica/typing-core';

export type StoredTimedSession = Omit<TimedSession, 'characters'> & {
  readonly characters?: readonly string[];
};

/** Reuse current caches and rebuild older metrics from the preserved server session. */
export function resolveTimedMetrics(
  session: StoredTimedSession,
  cachedMetrics: TimedMetrics | null,
  now: number,
): TimedMetrics {
  if (
    cachedMetrics &&
    typeof cachedMetrics.totalCharacters === 'number' &&
    typeof cachedMetrics.totalWords === 'number' &&
    'correctedWords' in cachedMetrics &&
    'errorWords' in cachedMetrics
  )
    return cachedMetrics;
  return getTimedMetrics(
    { ...session, characters: session.characters ?? segmentText(session.text) },
    now,
  );
}
