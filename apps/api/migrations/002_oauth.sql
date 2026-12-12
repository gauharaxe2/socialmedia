ALTER TABLE users ADD COLUMN username_set boolean NOT NULL DEFAULT true;
ALTER TABLE users ADD COLUMN password_set boolean NOT NULL DEFAULT true;

CREATE TABLE oauth_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google', 'meta', 'x', 'microsoft')),
  provider_user_id text NOT NULL,
  email text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_user_id),
  UNIQUE (user_id, provider)
);
