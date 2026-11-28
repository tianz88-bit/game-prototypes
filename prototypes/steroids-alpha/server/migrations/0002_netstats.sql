-- Anonymous network health per run (owner, 28 November 2026). One row per run key (random per run,
-- overwritten by later partial reports). No account, name or address is stored; only the visitor's
-- country and the Cloudflare data centre they connected through.
CREATE TABLE netstats (
  run TEXT PRIMARY KEY,
  at INTEGER NOT NULL,
  planet TEXT NOT NULL,
  country TEXT NOT NULL,
  colo TEXT NOT NULL,
  touch INTEGER NOT NULL,
  seconds INTEGER NOT NULL,
  rtt_p50 INTEGER NOT NULL,
  rtt_p95 INTEGER NOT NULL,
  jitter INTEGER NOT NULL,
  gap_p95 INTEGER NOT NULL,
  gap_max INTEGER NOT NULL,
  corrections INTEGER NOT NULL,
  max_correction INTEGER NOT NULL,
  drops INTEGER NOT NULL,
  resumes INTEGER NOT NULL,
  kbps INTEGER NOT NULL,
  close INTEGER NOT NULL
);
CREATE INDEX netstats_at ON netstats (at);
