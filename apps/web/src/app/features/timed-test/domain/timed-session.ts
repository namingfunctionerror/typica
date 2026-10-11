// Shared transitions are authoritative on the server and reused for immediate input rendering.
export {
  createTimedSession,
  eraseTimedText,
  getTimedMetrics,
  refreshTimedSession,
  TEST_DURATION_MS,
  typeTimedText,
  type TimedMetrics,
  type TimedSession,
} from '@typica/typing-core';
