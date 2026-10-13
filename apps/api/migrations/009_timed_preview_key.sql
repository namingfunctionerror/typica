-- One server-owned key signs stateless previews across workers and API restarts.
-- Preview generation never inserts or updates a timed attempt.
CREATE TABLE timed_preview_key (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  secret bytea NOT NULL CHECK (octet_length(secret) = 32)
);
