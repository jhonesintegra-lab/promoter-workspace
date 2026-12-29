PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'promoter')),
  permissions TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'deleted')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL,
  credential_hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TRIGGER IF NOT EXISTS revoke_sessions_after_account_update
AFTER UPDATE OF password_hash, status ON users
WHEN NEW.password_hash <> OLD.password_hash OR NEW.status <> 'active'
BEGIN
  DELETE FROM sessions WHERE user_id = NEW.id;
END;
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  official_id TEXT NOT NULL,
  business_id TEXT NOT NULL,
  source TEXT NOT NULL,
  category TEXT NOT NULL,
  account TEXT NOT NULL,
  status TEXT NOT NULL,
  amount INTEGER NOT NULL,
  currency TEXT NOT NULL,
  happened_at TEXT NOT NULL,
  UNIQUE (source, official_id)
);
CREATE INDEX IF NOT EXISTS ledger_user ON ledger(user_id, happened_at);
CREATE TABLE IF NOT EXISTS announcements (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  published_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS knowledge_items (
  id INTEGER PRIMARY KEY,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  item_type TEXT NOT NULL CHECK (item_type IN ('material', 'file', 'image', 'link')),
  published_at TEXT NOT NULL,
  href TEXT,
  attachment_count INTEGER NOT NULL DEFAULT 0
);
