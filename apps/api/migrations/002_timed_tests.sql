CREATE TABLE timed_attempts (
  id uuid PRIMARY KEY,
  profile_id uuid NOT NULL REFERENCES profiles(id),
  status text NOT NULL CHECK (status IN ('ready', 'running', 'finished', 'abandoned')),
  created_at_ms double precision NOT NULL,
  updated_at_ms double precision NOT NULL,
  ready_expires_at_ms double precision NOT NULL,
  deadline_at_ms double precision,
  session jsonb NOT NULL,
  next_sequence integer NOT NULL DEFAULT 0 CHECK (next_sequence >= 0),
  last_sequence integer,
  last_events_hash text,
  rate_tokens double precision NOT NULL DEFAULT 16 CHECK (rate_tokens >= 0 AND rate_tokens <= 16),
  rate_updated_at_ms double precision NOT NULL,
  CHECK ((last_sequence IS NULL) = (last_events_hash IS NULL)),
  CHECK (status NOT IN ('running', 'finished') OR deadline_at_ms IS NOT NULL)
);

-- Creation locks the profile row and closes its previous active attempt before inserting.
CREATE UNIQUE INDEX timed_attempts_one_active_owner_idx ON timed_attempts(profile_id)
  WHERE status IN ('ready', 'running');
CREATE INDEX timed_attempts_creation_idx ON timed_attempts(profile_id, created_at_ms DESC);
