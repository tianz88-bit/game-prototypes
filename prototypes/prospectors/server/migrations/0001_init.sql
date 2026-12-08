-- Prospectors backend schema v1 (BRIEF.md section 3). Additive-only once applied to prod:
-- later changes go in new numbered files, never edits to this one.

CREATE TABLE accounts (
  account_id     TEXT PRIMARY KEY,
  handle         TEXT UNIQUE,
  auth_provider  TEXT NOT NULL DEFAULT 'guest',
  auth_subject   TEXT UNIQUE,            -- sha256(provider:subject), never the raw subject
  email_hash     TEXT,
  handle_changes INTEGER NOT NULL DEFAULT 0,
  created_at     INTEGER NOT NULL,
  last_seen_at   INTEGER NOT NULL,
  status         TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'banned', 'deleted')),
  deleted_at     INTEGER,
  flagged        INTEGER NOT NULL DEFAULT 0  -- moderation queue (reported accounts)
);

CREATE TABLE sessions (
  session_id   TEXT PRIMARY KEY,
  token_hash   TEXT NOT NULL UNIQUE,        -- sha256 of the current refresh token (rotates)
  account_id   TEXT NOT NULL REFERENCES accounts(account_id),
  device_label TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL,
  revoked      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX sessions_account ON sessions(account_id, revoked);

-- Email sign-in / upgrade links: only the hash of the link token is stored.
CREATE TABLE auth_links (
  token_hash  TEXT PRIMARY KEY,
  account_id  TEXT,                -- set for an upgrade link, null for a sign-in link
  email_hash  TEXT NOT NULL,
  purpose     TEXT NOT NULL CHECK (purpose IN ('upgrade', 'login')),
  expires_at  INTEGER NOT NULL,
  used_at     INTEGER
);

CREATE TABLE players (
  account_id            TEXT PRIMARY KEY REFERENCES accounts(account_id),
  handle                TEXT,
  level                 INTEGER NOT NULL DEFAULT 1,
  xp                    INTEGER NOT NULL DEFAULT 0,
  brand_level           INTEGER,         -- BRIEF 10: undefined, no logic reads it
  state_version         INTEGER NOT NULL DEFAULT 0 CHECK (state_version >= 0),
  schema_version        INTEGER NOT NULL DEFAULT 1,
  settings              TEXT NOT NULL DEFAULT '{}',
  idle_accrued_at       INTEGER NOT NULL,
  raid_cooldown_ends_at INTEGER NOT NULL DEFAULT 0,  -- attacker may not start another raid before this
  raid_shield_ends_at   INTEGER NOT NULL DEFAULT 0,  -- defender may not be raided before this
  created_at            INTEGER NOT NULL
);
CREATE INDEX players_level ON players(level);

CREATE TABLE currencies (
  account_id TEXT NOT NULL REFERENCES accounts(account_id),
  currency   TEXT NOT NULL,
  amount     INTEGER NOT NULL DEFAULT 0 CHECK (amount >= 0),
  PRIMARY KEY (account_id, currency)
);

CREATE TABLE base_tiles (
  tile_id       TEXT PRIMARY KEY,
  account_id    TEXT NOT NULL REFERENCES accounts(account_id),
  x             INTEGER NOT NULL,
  y             INTEGER NOT NULL,
  type          TEXT NOT NULL CHECK (type IN ('excavate', 'workshop', 'market', 'pedestal', 'vault', 'guardhouse')),
  level         INTEGER NOT NULL DEFAULT 1,
  hidden_seed   INTEGER NOT NULL,      -- never sent to the client
  timer_ends_at INTEGER,
  created_at    INTEGER NOT NULL,
  UNIQUE (account_id, x, y)
);

CREATE TABLE inventory (
  account_id TEXT NOT NULL REFERENCES accounts(account_id),
  item_type  TEXT NOT NULL CHECK (item_type IN ('scrap', 'relic_piece', 'relic', 'potion_haste', 'potion_instant', 'potion_dispel', 'ingredient')),
  item_id    TEXT NOT NULL,
  qty        INTEGER NOT NULL DEFAULT 0 CHECK (qty >= 0),
  rarity     TEXT,
  PRIMARY KEY (account_id, item_type, item_id)
);

-- BRIEF 10: one tool table so either "tool upgrades" or "dice tiers" fits. C4 is a tier.
CREATE TABLE tools (
  tool_id   TEXT PRIMARY KEY,
  name      TEXT NOT NULL,
  tier      INTEGER NOT NULL,
  dice_min  INTEGER NOT NULL,
  dice_max  INTEGER NOT NULL,
  hardness  INTEGER NOT NULL
);
INSERT INTO tools (tool_id, name, tier, dice_min, dice_max, hardness) VALUES
  ('pickaxe', 'Pickaxe', 1, 1, 3, 1),
  ('hammer', 'Hammer', 2, 4, 9, 2),
  ('c4', 'C4', 3, 10, 20, 3);

CREATE TABLE player_tools (
  account_id TEXT NOT NULL REFERENCES accounts(account_id),
  tool_id    TEXT NOT NULL REFERENCES tools(tool_id),
  level      INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (account_id, tool_id)
);

CREATE TABLE boards (
  board_id     TEXT PRIMARY KEY,
  account_id   TEXT NOT NULL REFERENCES accounts(account_id),
  world_id     INTEGER NOT NULL,
  board_index  INTEGER NOT NULL,
  state        TEXT NOT NULL,          -- JSON: cell HP grid, treasures, flood status
  hp_remaining INTEGER NOT NULL,
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cleared', 'flooded')),
  seed         INTEGER NOT NULL,
  created_at   INTEGER NOT NULL,
  cleared_at   INTEGER,
  UNIQUE (account_id, world_id, board_index)
);

CREATE TABLE timers (
  timer_id   TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(account_id),
  kind       TEXT NOT NULL CHECK (kind IN ('excavate', 'open', 'raid_penalty', 'upkeep')),
  payload    TEXT NOT NULL DEFAULT '{}',
  started_at INTEGER NOT NULL,
  ends_at    INTEGER NOT NULL,
  claimed_at INTEGER
);
CREATE INDEX timers_account ON timers(account_id, claimed_at);
CREATE INDEX timers_due ON timers(kind, claimed_at, ends_at);

-- Refresh tokens are dig energy here (BRIEF 6), unrelated to session refresh tokens.
CREATE TABLE tokens (
  account_id     TEXT PRIMARY KEY REFERENCES accounts(account_id),
  refresh_tokens INTEGER NOT NULL DEFAULT 0 CHECK (refresh_tokens >= 0),
  last_grant_at  INTEGER NOT NULL,
  pity_score     INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE guards (
  guard_id      TEXT PRIMARY KEY,
  account_id    TEXT NOT NULL REFERENCES accounts(account_id),
  tile_id       TEXT,                  -- the guardhouse it is deployed to, or null
  strength      INTEGER NOT NULL,
  upkeep_cost   INTEGER NOT NULL,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    INTEGER NOT NULL
);
CREATE INDEX guards_account ON guards(account_id);

CREATE TABLE raids (
  raid_id           TEXT PRIMARY KEY,
  attacker_id       TEXT NOT NULL,
  defender_id       TEXT NOT NULL,
  defender_snapshot TEXT NOT NULL,     -- JSON: base tiles + guards frozen at raid start
  outcome           TEXT,              -- JSON: loot taken, tiles penalised
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'resolved', 'expired')),
  cooldown_ends_at  INTEGER,
  expires_at        INTEGER NOT NULL,
  created_at        INTEGER NOT NULL
);
CREATE INDEX raids_attacker ON raids(attacker_id, created_at);
CREATE INDEX raids_defender ON raids(defender_id, created_at);
CREATE INDEX raids_pending ON raids(status, expires_at);

CREATE TABLE mail (
  mail_id      TEXT PRIMARY KEY,
  recipient_id TEXT NOT NULL,
  sender_id    TEXT,                   -- player-to-player mail is phase 3; always null for now
  kind         TEXT NOT NULL CHECK (kind IN ('raid_report', 'system', 'reward', 'announcement')),
  payload      TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  read_at      INTEGER,
  expires_at   INTEGER NOT NULL
);
CREATE INDEX mail_recipient ON mail(recipient_id, read_at);

CREATE TABLE config (
  key           TEXT PRIMARY KEY,
  value         TEXT NOT NULL,         -- JSON
  rollout_value TEXT,                  -- JSON served to accounts inside rollout_pct
  rollout_pct   INTEGER NOT NULL DEFAULT 0 CHECK (rollout_pct BETWEEN 0 AND 100),
  public        INTEGER NOT NULL DEFAULT 1,
  updated_at    INTEGER NOT NULL
);

CREATE TABLE events (
  event_id   TEXT PRIMARY KEY,
  account_id TEXT,
  type       TEXT NOT NULL,
  payload    TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX events_created ON events(created_at);

CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id TEXT,
  action     TEXT NOT NULL,
  request_id TEXT,
  result     TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX audit_created ON audit_log(created_at);
CREATE INDEX audit_account ON audit_log(account_id, created_at);

-- Idempotency: the stored response for every accepted (account, request_id).
CREATE TABLE requests (
  account_id TEXT NOT NULL,
  request_id TEXT NOT NULL,
  endpoint   TEXT NOT NULL,
  response   TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, request_id)
);
CREATE INDEX requests_created ON requests(created_at);

-- Shop purchases (stub: no payment provider in this build).
CREATE TABLE purchases (
  purchase_id TEXT PRIMARY KEY,
  account_id  TEXT NOT NULL,
  item_id     TEXT NOT NULL,
  price       TEXT NOT NULL,
  provider    TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);

CREATE TABLE rate_limits (
  bucket     TEXT PRIMARY KEY,
  tokens     REAL NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE errors (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  route      TEXT NOT NULL,
  message    TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

-- Server-held secrets (JWT signing key) generated on first use when no Worker secret is set.
CREATE TABLE server_secrets (
  name  TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
