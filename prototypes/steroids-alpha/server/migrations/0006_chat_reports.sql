-- Chat reports (owner, 18 December 2026: text chat in the Space Tavern and on clan home planets).
-- A pilot reports a line from the room's recent history; the room copies the line it relayed, so the
-- text cannot be made up by the reporter. Read by the owner at /manage/chat (Cloudflare Access).
-- Names are in-game pilot names (already public); no account or address is stored.
CREATE TABLE chat_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  planet TEXT NOT NULL,
  said_at INTEGER NOT NULL,
  pilot TEXT NOT NULL,
  message TEXT NOT NULL,
  reporter TEXT NOT NULL,
  reason TEXT NOT NULL
);
CREATE INDEX chat_reports_at ON chat_reports (at);
