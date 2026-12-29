CREATE SCHEMA IF NOT EXISTS promoter_workspace;
REVOKE ALL ON SCHEMA promoter_workspace FROM PUBLIC;

CREATE TABLE IF NOT EXISTS promoter_workspace.users (
  id SERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'promoter')),
  permissions TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'deleted')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS promoter_workspace.sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES promoter_workspace.users(id),
  expires_at BIGINT NOT NULL,
  credential_hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON promoter_workspace.sessions(user_id);

CREATE OR REPLACE FUNCTION promoter_workspace.revoke_account_sessions() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
BEGIN
  IF NEW.password_hash <> OLD.password_hash OR NEW.status <> 'active' THEN
    DELETE FROM promoter_workspace.sessions WHERE user_id = NEW.id;
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS revoke_sessions_after_account_update ON promoter_workspace.users;
CREATE TRIGGER revoke_sessions_after_account_update
AFTER UPDATE OF password_hash, status ON promoter_workspace.users
FOR EACH ROW EXECUTE FUNCTION promoter_workspace.revoke_account_sessions();

CREATE TABLE IF NOT EXISTS promoter_workspace.ledger (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES promoter_workspace.users(id),
  official_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  source TEXT NOT NULL,
  category TEXT NOT NULL,
  account TEXT NOT NULL,
  status TEXT NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  happened_at TIMESTAMPTZ NOT NULL,
  UNIQUE (source, official_id)
);
CREATE INDEX IF NOT EXISTS ledger_user ON promoter_workspace.ledger(user_id, happened_at);
CREATE TABLE IF NOT EXISTS promoter_workspace.announcements (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  published_at TIMESTAMPTZ NOT NULL
);
CREATE TABLE IF NOT EXISTS promoter_workspace.knowledge_items (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('material', 'file', 'image', 'link')),
  published_at TIMESTAMPTZ NOT NULL,
  href TEXT,
  attachment_count INTEGER NOT NULL DEFAULT 0
);
