CREATE TABLE IF NOT EXISTS game_rooms (
  code TEXT PRIMARY KEY,
  state JSONB NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '2 hours')
);

CREATE INDEX IF NOT EXISTS game_rooms_expires_at_idx ON game_rooms (expires_at);
