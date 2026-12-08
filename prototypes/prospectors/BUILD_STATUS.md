## Current milestone

Backend build 1 (BRIEF.md phase 1 plus the raid path the acceptance criteria and staging test paths need).
Live on staging: https://prospectors-server-staging.tianz-88.workers.dev (console at `/`, first deploy
081226r0001, merged in #732). Production not deployed yet (manual: Run workflow, target = production).

## What was implemented

All in `prototypes/prospectors/server/` (Cloudflare Worker + D1, REST + JSON, Bearer JWT):

- **Schema** (`migrations/0001_init.sql`): every BRIEF 3 table, plus `tools`, `player_tools`, `guards`,
  `requests` (idempotency), `purchases`, `auth_links`, `rate_limits`, `errors`, `server_secrets`.
  Phase 2/3 columns exist unused (`brand_level`, `mail.sender_id`, board `flood`).
- **Accounts** (BRIEF 1): guest-first, upgrade keeps the same `account_id` (dev provider on non-prod,
  email link, Google/Apple ID-token verification), 24h access JWT + rotating 30d refresh tokens stored
  hashed, one session per device, cap 5, logout / logout-all, ban revokes, soft delete with 30-day
  purge, export, handle rules (first change free, then gems).
- **Authority + reconciliation** (BRIEF 2): every write is an intent with `request_id` +
  `expected_version`; replays return the stored original result; stale versions get 409 with fresh
  state; each action is one atomic D1 batch guarded by a CHECK on `state_version`. Audit log, sampled
  events, rate limit (60/min, burst 120) in D1.
- **Dig**: config-driven worlds and boards, server RNG with stored seeds, dice faces (miss / strike /
  critical / wild / lucky) with targeting rules, tool hardness, tap-to-collect, dig tokens with lazy
  daily grant, pity (force_lucky or grant), board clear -> next board / world, XP and level.
- **Base / idle / timers**: tile unlock (rising cost) and upgrade, hidden per-tile seed tendencies
  (never sent), excavate -> chest -> open timers, claim on server clock only, potions (haste, instant,
  dispel), idle earnings on login capped by the 8h window and Vault caps, gold cap + overflow enum.
- **Mail**: inbox, read, unread count, `has_unread` on every response, structured raid reports,
  announcements from config.
- **Raids** (behind `feature.raiding`, off by default, switched on in staging by the seed): band
  matchmaking with level exposure, 72h protection, 24h same-defender rule, frozen snapshot, server
  simulation, loot + timer penalty, revenge, cooldowns and shields, 30-min expiry, guards with upkeep.
- **Shop stub**: daily rotation, in-game prices deduct, cash items only with `feature.monetisation`
  and recorded with provider `stub`.
- **Live ops**: config table seeded from `src/defaults.ts` on first run, 60s cache, `rollout_pct`
  with stable bucket, kill switches with `disabled_message`, `config_version` and per-platform client
  version gate on every response, public config endpoint.
- **Admin + staging**: allow-listed admin endpoints (players, grant, ban, events, config, flagged,
  tools), status page, seed (`test_l1/5/10`, `test_def_l1/5/10`, `test_admin`, refuses prod),
  staging-only tools (fast-forward, grant, tokens/pity, away 12h, make save v1, reset, clear
  cooldowns, spawn target, get raided now), and a staging console page at `/` (dev/staging only).
- **Cron** (every 15 min): guard upkeep, raid expiry, mail expiry, retention purges.
- **Deploy**: `.github/workflows/deploy-prospectors-worker.yml` + `server/deploy.sh`: tests, then
  staging on every push to main (creates D1 if missing, migrates, deploys, seeds when test accounts
  are missing); production only via Run workflow (target = production), after staging in the same run.
- **Tests**: `scripts/test-prospectors-server.mjs`, 23 tests over the whole HTTP surface against the
  real migrations on SQLite, covering every BRIEF 11 criterion. `scripts/serve-prospectors-local.mjs`
  runs the Worker locally on Node without wrangler.

## Key technical decisions

- Backend only: the brief specifies no game client, so the human test target is the staging console
  page, not a Phaser client. CLAUDE.md's client rules (tune.json + Tweakpane, intent layer, phone
  play, DPR) have nothing to apply to yet; tuning lives in the D1 `config` table as the brief requires.
- Version stamp: `version.json` counter, bumped by the deploy workflow; the stamp is passed to the
  Worker as `DEPLOY_VERSION` and shown top-left on the console and in `/health` and `/status`.
- All numbers in `src/defaults.ts` are placeholders (the design PDF is not in the repo). They are only
  seed values; the live values are in D1 and are retuned there.
- Interpretations of the brief, all parameterised: tool `dice_min`/`dice_max` is the number of dice
  thrown; `hardness` stops a tool damaging harder rock; board layers are rows, Strike/Critical hit the
  top unbroken layer, Wild any cell, Lucky the cell above a hidden treasure.
- JWT signing key: `JWT_SECRET` Worker secret if set, otherwise generated once and kept in D1.
- Optimistic concurrency via `UPDATE ... CASE WHEN state_version = ? ... ELSE -1` + CHECK, so a stale
  write aborts its whole batch. Writes to another player (raid defender, admin, cron) bump that
  player's version so their in-flight prediction gets a 409.

## Open questions

- BRIEF.md may need updating: the request was "start building flby"; "flby" was not found anywhere and
  was not clarified. Read as "build the brief".
- BRIEF.md may need updating: it is backend-only but asks for "a playable, human-testable build".
  Should a Phaser client be briefed separately?
- BRIEF.md may need updating: `prospectors-design-notes.pdf` is referenced but not in the repo; all
  tuning values are placeholders until it (or the numbers) arrive.
- BRIEF.md may need updating: raiding is phase 2 but section 11 and 13 require an end-to-end raid on
  staging. Built behind `feature.raiding` (off in prod, on in staging). Confirm.
- Dice tool interpretation (dice count vs damage range) and the board layer model need design sign-off.

## Known issues

- Smoke-tested on real staging D1 (roll, replay, 409 race, 0-token rejection, raid start/resolve,
  raid report mail, v1 save migration, 12h offline capped at 8h): all as expected, no server errors.
  Production D1 is created on the first production run.
- Staging raid targets accumulate `test_tgt_` / `test_atk_` accounts from the spawn tools; reseed
  (Run workflow with reseed) clears only the fixed test accounts.
- Email sign-in has no sender: on staging the link token is returned in the response; on prod it
  answers 501. Google/Apple need `GOOGLE_CLIENT_ID` / `APPLE_CLIENT_ID` set on the Worker (501 until then).
- `/staging/seed` is open to anyone who knows the staging URL (staging only, refuses prod).
- Markets, relics/pedestals, flooding, guild chat, leaderboards, payments: hooks and flags only.

## Next proposed step

Owner runs the BRIEF 13 manual test paths on the staging console and retunes the placeholder config.
In parallel, brief the game client (Phaser) that will call this API.
