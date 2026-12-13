# Prospectors — handover

Verified live from the repo on 8 Dec 2026. Repo state wins over chat memory.

## What it is

An incremental SLG revived from old notes: discover chest → wait → open →
receive → plan & spend, with a tile-based guild base (Excavate, Workshop,
Market, Pedestal, Vault, Guardhouse), relics and scraps, raiding and guards,
and monetisation around haste/instant/dispel potions. Digging is world-by-world
dice boards — Pickaxe / Hammer / C4, faces Miss / Strike / Critical / Wild /
Lucky. The backend is done and live on staging; the frontend client has only
just been briefed, not built.

## Repo + key paths

- Repo: `tianz88-bit/game-prototypes`, folder `prototypes/prospectors/`
- `BRIEF.md` — backend infrastructure brief (commit `0b791fb3`, 8 Dec 2026).
  Cloudflare Worker + D1; server authoritative for everything with value.
- `CLIENT_BRIEF.md` — frontend client brief (commit `e7c47412`, 8 Dec 2026).
  Phaser 3 + TypeScript strict + Vite, same stack as Steroids-Alpha.
- `BUILD_STATUS.md` — backend build 1 log; read first for what is actually live.
- `server/` — Worker + D1 (`migrations/0001_init.sql`, `src/`, `wrangler.jsonc`,
  `deploy.sh`).
- `version.json` — deploy counter, bumped by the deploy workflow.
- `.github/workflows/deploy-prospectors-worker.yml` — staging auto-deploys on
  every push to main; production only via manual Run workflow.
- The design doc PDF (`prospectors-design-notes.pdf`, 8 pages) is **not in the
  repo**. Local copy: `~/workspace/your_files/prospectors-design-notes/`.
  Tuning proposal v0.2 (local only):
  `~/workspace/goals/prospectors-incremental-game/files/dice-dig-tune-v02.md`.

## Update 13 Dec 2026 (final run, supersedes the 8 Dec section where they differ)

- **Client build 1 added** (8 Dec, #741/#742): a Phaser client for
  `CLIENT_BRIEF.md` phase 1 at `prototypes/prospectors/`, on the hub as
  "Prospectors", talking to the staging Worker. Staging tools sit behind a
  long press on the version stamp. Server gained cost previews and nominal
  idle rates in player state.
- No Prospectors commits since 8 Dec.
- **Production Worker still not deployed** (manual: Run workflow, target
  production).
- Open (BUILD_STATUS): phone playtest of the full loop against staging
  with `test_l5`; which API the public build uses once production opens
  (`VITE_PROSPECTORS_API`); hidden staging panel acceptable?; design PDF
  still not in the repo; dice tool and board layer model need sign-off.

## Status as of 8 Dec 2026

- **Backend build 1 DONE** (merged in #732, first deploy `081226r0001`).
  Live on staging: https://prospectors-server-staging.tianz-88.workers.dev
  (console at `/`; `/health` verified 200, deploy `081226r0002`).
- **Production not deployed yet** — manual step (Run workflow, target =
  production). Production D1 is created on the first production run.
- All calculations resolved server-side: dice rolls (server RNG, stored
  seeds), damage/targeting, pity, tokens, timers on the server clock, idle
  earnings capped at 8h + Vault caps, gold cap + overflow enum, raid
  simulation. 23 tests (`scripts/test-prospectors-server.mjs`) cover every
  BRIEF §11 criterion against the real migrations on SQLite.
- Accounts: guest-first, upgrade keeps the same `account_id`; 24h access JWT
  + rotating 30d refresh tokens; one session per device, cap 5.
- Authority: every write is an intent with `request_id` + `expected_version`;
  replays return the stored original result; stale versions get 409 with
  fresh state; atomic D1 batches guarded by a CHECK on `state_version`.
- Dig: config-driven worlds/boards, tool hardness, tap-to-collect, dig tokens
  with lazy daily grant, pity (force_lucky or grant), board clear → next
  board/world, XP and level.
- Base/idle/timers: tile unlock (rising cost) + upgrade, hidden per-tile seed
  tendencies (never sent to client), excavate → chest → open timers, claim on
  server clock only, potions (haste, instant, dispel).
- Mail: inbox, read, unread count, `has_unread` on every response, structured
  raid reports, announcements from config.
- Raids behind `feature.raiding` (off by default, on in staging): band
  matchmaking, 72h protection, 24h same-defender rule, frozen snapshot,
  server simulation, loot + timer penalty, revenge, cooldowns, guards.
- Shop stub: daily rotation, in-game prices deduct, cash items only behind
  `feature.monetisation`, provider `stub`.
- Live ops: config table seeded from `src/defaults.ts`, 60s cache,
  `rollout_pct` with stable bucket, kill switches with `disabled_message`,
  `config_version` + per-platform client version gate on every response.
- Admin + staging: allow-listed admin endpoints, status page, seed accounts
  (`test_l1/5/10`, `test_def_l1/5/10`, `test_admin`, refuses prod),
  staging-only tools (fast-forward, grant, tokens/pity, away 12h, make save
  v1, reset, clear cooldowns, spawn target, get raided now). Cron every
  15 min (guard upkeep, raid expiry, mail expiry, retention purges).
- **Frontend: nothing built yet.** CLIENT_BRIEF.md says: new Phaser client,
  not an extension of dice-dig (different stack). No Three.js in phase 1.
  Raid UI is in phase 1 because the backend acceptance criteria require the
  full loop on staging.
- Smoke-tested on real staging D1 (roll, replay, 409 race, 0-token rejection,
  raid start/resolve, raid report mail, v1 save migration, 12h offline
  capped at 8h): all as expected, no server errors.

## Key decisions already made (do not re-litigate)

- Stack: Cloudflare Worker + D1 (same as Steroids-Alpha / Warfield). Server
  authoritative for everything with value; client predicts display only and
  reconciles on a state version (409 on mismatch, server wins).
- Guest-first accounts with upgrade path; no signup wall on first session.
- Mail inbox is the messaging backbone (structured raid reports, no
  player-to-player mail in phase 1).
- Async raids against frozen defender snapshots (not realtime PvP).
- Remote-config table for all tuning; hot fixes and live updates via config
  and redeploys; staging as the human test target with seeded accounts.
- Open design questions are parameterised as config, not decided: ship vs
  guild base (`meta_form`), gold cap flag + overflow enum, tool upgrades vs
  dice tiers (one `tools` table), bomb vs C4 (C4 is a tier), "brand levels"
  (column exists, unused), Market proximity (parameter, metric undefined).
- Frontend stack: Phaser 3 + TS strict + Vite, same as Steroids-Alpha; all UI
  in the Phaser canvas, no DOM overlay; mobile-first portrait, one-thumb.
- Tian, 8 Dec: some Cloudflare (Worker + D1) work may need to go to Myuse
  instead of Claude — Claude has ethical friction on it. Do not assume
  Claude builds the backend; check with Tian who does which piece.

## Open items / decisions pending Tian

- **Two backend interpretations need his sign-off** (BUILD_STATUS, "Key
  technical decisions"): tool `dice_min`/`dice_max` is the number of dice
  thrown; board layers are rows, Strike/Critical hit the top unbroken layer,
  Wild any cell, Lucky the cell above a hidden treasure. The client renders
  what the server sends; if he signs off differently, the server changes
  first.
- All tuning values are placeholders — the design PDF is not in the repo.
  Retune the D1 config from the real numbers; do not hardcode tuning in the
  client to compensate.
- Raiding is phase 2 but BRIEF §11/§13 require an end-to-end raid on
  staging — built behind the flag. Confirm that arrangement.
- Owner runs the BRIEF §13 manual test paths on the staging console and
  retunes the placeholder config.
- Frontend build per CLIENT_BRIEF.md (phase 1: boot/auth/config, dig view,
  base view + timers, mail, shop stub, raid UI, account, staging debug panel,
  Pages deploy; solo full loop roll → collect → upgrade → raid →
  raid-report mail with a seeded test account).
- Production deploy decision (manual Run workflow) — after staging is
  verified.

## Known issues (from BUILD_STATUS)

- Email sign-in has no sender: on staging the link token is returned in the
  response; on prod it answers 501. Google/Apple need `GOOGLE_CLIENT_ID` /
  `APPLE_CLIENT_ID` set on the Worker (501 until then).
- `/staging/seed` is open to anyone who knows the staging URL (staging only,
  refuses prod).
- Staging raid targets accumulate `test_tgt_` / `test_atk_` accounts from the
  spawn tools; reseed clears only the fixed test accounts.
- Markets, relics/pedestals, flooding, guild chat, leaderboards, payments:
  hooks and flags only.

## Source of truth — read first

1. `prototypes/prospectors/BUILD_STATUS.md`
2. `prototypes/prospectors/BRIEF.md` (backend) and `CLIENT_BRIEF.md` (frontend)
3. Local design doc: `~/workspace/your_files/prospectors-design-notes/prospectors-design-notes.pdf`
   (not in the repo — if the incoming Claude needs it, Tian must supply it or
   it must be uploaded to the repo first)
4. Local tuning proposal:
   `~/workspace/goals/prospectors-incremental-game/files/dice-dig-tune-v02.md`
