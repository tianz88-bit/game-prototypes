## Current milestone

Client build 1 (CLIENT_BRIEF.md phase 1) on top of the backend build 1. The Phaser client is at
`prototypes/prospectors/` (hub entry "Prospectors"), talking to the staging Worker
https://prospectors-server-staging.tianz-88.workers.dev. Production Worker not deployed yet (manual:
Run workflow, target = production).

## What was implemented

### Client (`prototypes/prospectors/src/`, Phaser 3, canvas only)

- **API client** (`net/store.ts`): guest account on first launch, silent access refresh (before expiry
  and once on 401, then replay), every write carries `request_id` + `expected_version`, unanswered writes
  stay queued in localStorage (`prospectors:save:v1`) and retry with the same `request_id`, 409 adopts the
  server's fresh state, `has_unread`, `config_version` (refetch public config) and the client version
  gate are read from every response's `meta`, server clock skew for countdowns.
- **Boot / login**: guest, public config, login tick, idle summary modal ("while you were away"), offline
  start shows the last saved server state and retries.
- **HUD**: version stamp, handle and level, currencies with caps, mail badge, offline / sending banner,
  soft-update banner, forced-update modal (Reload), toasts, modals, bottom navigation.
- **Dig**: board via a swappable skin interface (`render/board.ts`, dig-kit pillow skin), tool picker,
  roll, dice faces and tile damage animated in the server's order, shake and sound on Critical / Wild /
  Lucky, treasure tap-to-collect, tokens and next grant, pity meter, XP / level, board clear.
- **Base**: 8x8 map from config, unlock with the server's rising cost (types gated by `tile_features`
  flags), upgrade with the server's cost, per-tile timers counting down from `ends_at`, Claim enabled only
  after `ends_at` and done through `/timers/claim`, haste / instant / dispel potions, chest list, guard
  posting, idle rates and Vault caps from state, label from `meta_form`.
- **Mail**: inbox with paging, read, announcements, welcome template, raid reports rendered field by
  field with a Revenge button that opens the raid against the attacker.
- **Shop**: daily rotation and buy; cash items only when the server sends them (`feature.monetisation`).
- **Raid**: targets, cooldown and shield, snapshot map with guarded tiles, pick up to `max_actions`,
  resolve, server outcome, history. Shows `disabled_message` when `feature.raiding` is off.
- **Account**: change name (prompt), save guest with email link (staging completes the link with
  `dev_link_token`) or a staging test identity, sign in from another device, export save as JSON, log out
  and delete (confirm, then a new guest). Google / Apple shown as not in this build.
- **Kill switches**: every screen shows its feature's `disabled_message` when switched off.
- **Debug**: Tweakpane staging tools (seed, log in as `test_l1/5/10`, `test_def_*`, `test_admin`,
  fast-forward timers, grant, tokens / pity, offline hours, clear cooldowns, spawn target, get raided,
  reset). On a staging / dev API, long-press the version stamp to show them. `?debug=1` also shows
  `tune.json` values with Copy JSON.
- **Deploy**: built into the GitHub Pages site; `deploy.yml` bumps `prospectors/version.json` (shared
  with the Worker workflow) and records it after a successful deploy.

### Backend (`prototypes/prospectors/server/`, unchanged in this build apart from #741)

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

- No outcome math in the client: no RNG (grep for `Math.random` / `getRandomValues` in
  `src/` finds none), no costs, earnings or raid odds. Costs, rates and next-unlock price come from
  state fields added in #741.
- Input goes through `input/intents.ts` only (Phaser input off): tap = primary, long press = secondary,
  drag = move, Escape = pause. Controls register hit zones in logical coordinates.
- Logical 390x844 portrait, buffer = logical x PIXEL_RATIO (dig-kit), every camera zoomed and centred,
  text at that resolution. Landscape desktop shows the portrait canvas centred (Scale.FIT).
- Text entry (name, email, test identity) uses `window.prompt`, so no DOM UI overlay exists.
- `tune.json` holds display values only (layout, animation timings, polling, sound). Game tuning stays
  in the server config table.
- API base: `?api=` override, else `VITE_PROSPECTORS_API` at build time, else staging. Staging tools
  appear only for a staging / dev API.
- Backend decisions from build 1 stand (dice count interpretation, row layers, optimistic concurrency,
  placeholders in `src/defaults.ts`).

## Open questions

- CLIENT_BRIEF.md may need updating: it asks for the staging debug panel to be "visible" on staging. It
  is hidden behind a long press on the version stamp so it never covers the game on a phone. Confirm
  that is acceptable.
- CLIENT_BRIEF.md may need updating: the hub/Pages build points at staging. When production opens,
  which API should the public build use (set `VITE_PROSPECTORS_API` in the Pages build)?
- BRIEF.md may need updating: `prospectors-design-notes.pdf` is still not in the repo; all tuning values
  are placeholders.
- Dice tool interpretation and the board layer model still need design sign-off (server decides,
  client follows).

## Known issues

- Verified locally against the Worker on Node (`scripts/serve-prospectors-local.mjs`) with Playwright on
  an iPhone 13 profile and a 1280x800 desktop: every screen renders, and a seeded `test_l5` completes
  roll -> collect -> upgrade -> raid -> raid-report mail with no script errors. A 0-token roll shows the
  server's "No refresh tokens left" (the browser logs that 409 response as a network line).
- Not yet checked on a real phone or against the live staging Worker from the Pages build.
- A raid started and then abandoned by reloading cannot be resumed (there is no endpoint for the pending
  snapshot); the server expires it after 30 minutes and Raid shows "raid_in_progress" until then.
- Mail and raid lists page with buttons rather than drag scrolling.
- Placeholder art only (coloured shapes and the dig-kit pillow skin).

## Next proposed step

Playtest the full loop on a phone against staging with `test_l5` (long-press the version stamp for the
staging tools), then deploy the production Worker and decide which API the public build uses.
