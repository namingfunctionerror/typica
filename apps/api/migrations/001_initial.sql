CREATE TABLE languages (
  code text PRIMARY KEY,
  native_name text NOT NULL,
  direction text NOT NULL CHECK (direction IN ('ltr', 'rtl'))
);

CREATE TABLE text_sources (
  id uuid PRIMARY KEY,
  source_hash text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind = 'literature'),
  author text NOT NULL,
  work text NOT NULL,
  url text NOT NULL
);

CREATE TABLE texts (
  id text PRIMARY KEY,
  language_code text NOT NULL REFERENCES languages(code),
  title text NOT NULL,
  category text NOT NULL,
  tags text[] NOT NULL DEFAULT '{}',
  source_id uuid NOT NULL REFERENCES text_sources(id),
  published boolean NOT NULL DEFAULT true,
  current_version_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE text_versions (
  id uuid PRIMARY KEY,
  text_id text NOT NULL REFERENCES texts(id),
  version integer NOT NULL CHECK (version > 0),
  body text NOT NULL,
  content_hash text NOT NULL,
  assessment_version text NOT NULL,
  character_count integer NOT NULL CHECK (character_count > 0),
  language_code text NOT NULL REFERENCES languages(code),
  title text NOT NULL,
  assessment jsonb NOT NULL,
  catalog_metadata jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (text_id, version),
  UNIQUE (text_id, content_hash, assessment_version),
  UNIQUE (text_id, id)
);

ALTER TABLE texts ADD CONSTRAINT texts_current_version_fk
  FOREIGN KEY (id, current_version_id) REFERENCES text_versions(text_id, id);

CREATE FUNCTION preserve_text_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Text versions are immutable';
END;
$$;
CREATE TRIGGER text_versions_immutable BEFORE UPDATE OR DELETE ON text_versions
  FOR EACH ROW EXECUTE FUNCTION preserve_text_version();

CREATE TABLE profiles (
  id uuid PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);
CREATE INDEX profiles_expiration_idx ON profiles (expires_at);

CREATE TABLE typing_attempts (
  id uuid PRIMARY KEY,
  profile_id uuid NOT NULL REFERENCES profiles(id),
  origin text NOT NULL CHECK (origin IN ('catalog', 'custom')),
  text_version_id uuid REFERENCES text_versions(id),
  text_id text REFERENCES texts(id),
  language_code text NOT NULL,
  status text NOT NULL CHECK (status IN ('started', 'completed', 'abandoned')),
  started_at timestamptz NOT NULL,
  finished_at timestamptz,
  received_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  start_payload jsonb NOT NULL,
  finish_payload jsonb,
  result jsonb,
  CHECK ((origin = 'catalog' AND text_version_id IS NOT NULL AND text_id IS NOT NULL)
      OR (origin = 'custom' AND text_version_id IS NULL AND text_id IS NULL)),
  CHECK ((status = 'completed' AND finish_payload IS NOT NULL AND result IS NOT NULL AND finished_at IS NOT NULL)
      OR (status <> 'completed' AND finish_payload IS NULL AND result IS NULL AND finished_at IS NULL))
);
CREATE INDEX texts_language_idx ON texts(language_code) WHERE published;
CREATE INDEX attempts_history_idx ON typing_attempts(profile_id, finished_at DESC, id DESC)
  WHERE status = 'completed';
CREATE INDEX attempts_language_history_idx ON typing_attempts(profile_id, language_code, finished_at DESC, id DESC)
  WHERE status = 'completed';
CREATE INDEX attempts_progress_idx ON typing_attempts(profile_id, started_at DESC)
  WHERE origin = 'catalog';
