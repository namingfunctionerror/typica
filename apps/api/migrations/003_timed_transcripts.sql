-- Streaming attempts cannot be resumed using a final-transcript protocol.
-- Completed results remain available; only unfinished attempts are invalidated.
UPDATE timed_attempts SET status = 'abandoned'
WHERE status IN ('ready', 'running');

ALTER TABLE timed_attempts ADD COLUMN finish_events_hash text;
