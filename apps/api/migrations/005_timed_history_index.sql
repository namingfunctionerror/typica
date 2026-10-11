-- Completed timed tests participate in the same ordered history as practice.
CREATE INDEX timed_attempts_history_idx
  ON timed_attempts(profile_id, deadline_at_ms DESC, id DESC)
  WHERE status = 'finished';
CREATE INDEX timed_attempts_history_language_idx
  ON timed_attempts(profile_id, (session->'options'->>'language'), deadline_at_ms DESC, id DESC)
  WHERE status = 'finished';
