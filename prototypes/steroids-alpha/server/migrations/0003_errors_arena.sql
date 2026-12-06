-- Client error reports and Arena match results (owner, 6 December 2026).
-- client_errors: what broke in players' browsers. No name, account or address: the build version, the
-- scene, a coarse platform label, the message and a trimmed stack.
CREATE TABLE client_errors (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  version TEXT NOT NULL,
  scene TEXT NOT NULL,
  platform TEXT NOT NULL,
  message TEXT NOT NULL,
  stack TEXT NOT NULL
);
CREATE INDEX client_errors_at ON client_errors (at);
-- arena_matches: one row per finished Arena match, with every pilot's in-game name and stats (JSON).
CREATE TABLE arena_matches (
  match TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  seconds INTEGER NOT NULL,
  winner INTEGER NOT NULL,
  kills_crimson INTEGER NOT NULL,
  kills_azure INTEGER NOT NULL,
  mvp TEXT NOT NULL,
  pilots TEXT NOT NULL
);
CREATE INDEX arena_matches_at ON arena_matches (at);
