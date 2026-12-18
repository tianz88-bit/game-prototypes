-- In-game player feedback (owner, 18 December 2026: "feedback collection ... and the input is in the
-- game so I don't have to collect it manually"). Read by the owner at /manage/feedback (Cloudflare
-- Access). No account or address: the pilot's in-game name (already public), what kind of note it is,
-- the text, and where it was sent from (build, scene, planet, device, screen, frame rate). ip_day is a
-- daily-salted hash used only to limit how often one connection can send.
CREATE TABLE feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  at INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('bug', 'idea', 'other')),
  message TEXT NOT NULL,
  pilot TEXT NOT NULL,
  version TEXT NOT NULL,
  scene TEXT NOT NULL,
  planet TEXT NOT NULL,
  device TEXT NOT NULL,
  platform TEXT NOT NULL,
  screen TEXT NOT NULL,
  fps INTEGER NOT NULL,
  ip_day TEXT NOT NULL
);
CREATE INDEX feedback_at ON feedback (at);
CREATE INDEX feedback_ip_day ON feedback (ip_day, at);
