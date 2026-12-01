CREATE TABLE site_state (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  visitors INTEGER NOT NULL DEFAULT 0,
  client_secret TEXT NOT NULL
);

INSERT INTO site_state (id, client_secret) VALUES (1, hex(randomblob(32)));

CREATE TABLE visitor_days (
  day INTEGER NOT NULL,
  client_key TEXT NOT NULL,
  PRIMARY KEY (day, client_key)
) WITHOUT ROWID;

CREATE TRIGGER count_visitor AFTER INSERT ON visitor_days
BEGIN
  UPDATE site_state SET visitors = visitors + 1 WHERE id = 1;
END;

CREATE TABLE signs (
  id TEXT PRIMARY KEY NOT NULL,
  author TEXT NOT NULL CHECK (length(author) BETWEEN 1 AND 24),
  message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 80),
  created_at INTEGER NOT NULL,
  client_key TEXT NOT NULL
);

CREATE INDEX signs_newest ON signs (created_at DESC, id DESC);
CREATE INDEX signs_rate ON signs (client_key, created_at);

CREATE TABLE contacts (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  email TEXT NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
  message TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 2000),
  created_at INTEGER NOT NULL,
  client_key TEXT NOT NULL
);

CREATE INDEX contacts_rate ON contacts (client_key, created_at);

CREATE TABLE github_cache (
  github_user TEXT PRIMARY KEY NOT NULL,
  repos_json TEXT,
  refreshed_at INTEGER,
  retry_after INTEGER NOT NULL
);
