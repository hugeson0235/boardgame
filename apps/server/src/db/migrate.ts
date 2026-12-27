import type { DatabaseSync } from 'node:sqlite';

const DDL = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT UNIQUE,
  username TEXT NOT NULL,
  display_name TEXT NOT NULL,
  password_hash TEXT,
  avatar_url TEXT,
  preferred_locale TEXT NOT NULL DEFAULT 'ko',
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS users_username_lower_uq ON users (lower(username));

CREATE TABLE IF NOT EXISTS oauth_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  provider_account_id TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS oauth_accounts_provider_uq
  ON oauth_accounts (provider, provider_account_id);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions (user_id);

CREATE TABLE IF NOT EXISTS rooms (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  game_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  variant TEXT NOT NULL,
  status TEXT NOT NULL,
  host_user_id TEXT NOT NULL,
  config_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS rooms_status_idx ON rooms (status);

CREATE TABLE IF NOT EXISTS room_seats (
  room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  seat_index INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  display_name TEXT NOT NULL,
  color TEXT NOT NULL,
  character_id TEXT,
  ready INTEGER NOT NULL DEFAULT 0,
  connected INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (room_id, seat_index)
);
CREATE UNIQUE INDEX IF NOT EXISTS room_seats_player_uq ON room_seats (room_id, player_id);
CREATE INDEX IF NOT EXISTS room_seats_player_idx ON room_seats (player_id);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL REFERENCES rooms(id),
  game_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  variant TEXT NOT NULL,
  seed TEXT NOT NULL,
  config_json TEXT NOT NULL,
  initial_snapshot_json TEXT,
  status TEXT NOT NULL,
  winner_user_ids_json TEXT,
  final_scores_json TEXT,
  started_at INTEGER NOT NULL,
  finished_at INTEGER
);
CREATE INDEX IF NOT EXISTS matches_room_idx ON matches (room_id);
CREATE INDEX IF NOT EXISTS matches_history_idx ON matches (status, game_id, started_at);

CREATE TABLE IF NOT EXISTS match_actions (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  action_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS match_actions_seq_uq ON match_actions (match_id, seq);

CREATE TABLE IF NOT EXISTS player_stats (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  game_id TEXT NOT NULL,
  ranked_played INTEGER NOT NULL DEFAULT 0,
  ranked_wins INTEGER NOT NULL DEFAULT 0,
  casual_played INTEGER NOT NULL DEFAULT 0,
  casual_wins INTEGER NOT NULL DEFAULT 0,
  elo_rating INTEGER NOT NULL DEFAULT 1200,
  best_score INTEGER,
  avg_score REAL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, game_id)
);
CREATE INDEX IF NOT EXISTS player_stats_leaderboard_idx ON player_stats (game_id, elo_rating);
`;

/** Idempotent; runs on every startup so no external migration step is needed. */
export function migrate(sqlite: DatabaseSync): void {
  sqlite.exec(DDL);
}
