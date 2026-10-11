-- New completed attempts keep the derived result; existing results use shared-core fallback.
ALTER TABLE timed_attempts ADD COLUMN result_metrics jsonb;
