ALTER TABLE users ADD COLUMN username text;
UPDATE users SET username='user_' || replace(id::text, '-', '');
ALTER TABLE users ALTER COLUMN username SET NOT NULL;
ALTER TABLE users ADD CONSTRAINT users_username_unique UNIQUE (username);
ALTER TABLE users ADD CONSTRAINT users_username_valid CHECK (username ~ '^[a-z0-9][a-z0-9_]{2,39}$');
ALTER TABLE users ADD COLUMN email_verified_at timestamptz;
-- Only existing provider identities have already proved email ownership. Password
-- registrations retain their data but must now verify their address explicitly.
UPDATE users u SET email_verified_at=now()
WHERE EXISTS (SELECT 1 FROM oauth_identities i WHERE i.user_id=u.id);

CREATE TABLE account_action_tokens (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify', 'reset')),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id,purpose)
);
CREATE INDEX account_action_tokens_expiry_idx ON account_action_tokens(expires_at);
