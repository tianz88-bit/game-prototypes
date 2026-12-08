# Prospectors — Backend Infrastructure Brief (for Claude to build)

## Context
Prospectors is an incremental SLG. Source of truth for game design: `prospectors-design-notes.pdf` (cleaned notes, 14 June scope). Core loop: Discover chest → Wait → Open → Receive → Plan & spend. Two views: dig site (world-by-world dice boards) and guild base (tile map: Excavate, Workshop, Market, Pedestal, Vault, Guardhouse; hidden RNG per tile). Dice tools: Pickaxe 1–3, Hammer 4–9, C4 10–20. Faces: Miss / Strike 1 / Critical 3 / Wild 5 any layer / Lucky 5 above treasure. Treasures are tapped manually to collect. Gates: refresh tokens, pity score, Vault caps, possible gold cap. Social: async raids — attacker gains loot, defender loses a timer penalty; raid cooldowns, new-player protection, guards with upkeep. Monetisation: haste / instant / dispel potions, key ingredients for cash.
Prototype scope (14 June): harvest blocks, advance boards, collect gems, upgrade base. Raiding, Markets, Pedestals/relics, flooding boards, monetisation are designed but OUT of the first build — the backend must carry their hooks without building their full logic yet.

## Stack
Cloudflare Worker + D1 (SQLite). Same deploy pattern as Steroids-Alpha / Warfield: `wrangler`, one Worker, D1 database, no separate server to run. Durable Objects ONLY where the spec says realtime is required (guild chat, phase 3) — nowhere else. Client is web (itch.io / GitHub Pages). API is REST + JSON. All timestamps UTC, stored as epoch ms. Delivery is web or mobile from the same API: the backend is client-agnostic — web (static bundle on itch.io / GitHub Pages) and mobile (the same web client wrapped, e.g. Capacitor, or a PWA) call the same endpoints, and there are no platform-specific endpoints. The only mobile-specific backend concerns are push tokens and per-platform min versions, both phase 3.

## Principles
1. Server is authoritative for everything with value: dice RNG, pity, refresh tokens, timers, economy transactions, raid outcomes, offline progress. Client never decides an outcome, only displays one.
2. Client predicts for responsiveness (animations, countdowns) and the server corrects. Server state always wins on conflict.
3. No client-supplied amounts. Every request carries an intent (e.g. "roll with Pickaxe on board X"); the server computes costs, outcomes, and rewards.
4. Every state-changing write is idempotent where the client can retry (client-generated request ID, server dedupes).
5. Config over code for tuning: dice faces, token costs, caps, cooldowns, offline window, raid bands all live in a remote-config table, not in code. Tian retunes without a redeploy.
6. Do NOT decide the open design questions (see §10). Parameterise them.

## 1. Accounts & identity
- Guest-first: a new player gets a guest account automatically (random UUID, stored in localStorage). No signup wall on first session.
- Upgrade path: guest → registered via email link or Google/Apple OAuth. Upgrade keeps the same account ID, inventory, and base — never a fresh account.
- Accounts table: `account_id` (UUID, PK), `handle` (unique, player-chosen, changeable once free then costs gems), `auth_provider`, `auth_subject` (hashed), `created_at`, `last_seen_at`, `status` (active / banned / deleted).
- Sessions: short-lived JWT (24h) + refresh token (30d, rotating, stored hashed). Refresh tokens revoke on logout-all and on ban. One session per device; cap 5 active sessions per account.
- Deletion: account delete = soft delete (status=deleted, personal fields nulled, game data kept anonymised for 30 days then purged). Export endpoint returns the player's full save as JSON.
- Handle rules: 3–16 chars, no impersonation of system names, profanity filter list in config.

## 2. Client-side resolution (what runs where)
This is the section that decides what the client is allowed to resolve locally.
- Authority split: server owns RNG, economy, timers, pity, tokens, raid results, offline earnings. Client owns rendering, input, and local prediction of display values ONLY (e.g. showing a countdown, animating dice).
- Roll flow: client POSTs intent `{board_id, tool}`. Server validates: refresh tokens > 0, tool owned, board exists and is active, no duplicate request ID. Server rolls dice with server-side RNG (seed stored per roll for audit), applies damage to board tiles, reveals treasures, updates pity, deducts the token, and returns `{faces[], tile_deltas[], treasures_revealed[], pity}`. Client animates what the server returned. A roll is never computed client-side.
- Tap-to-collect: client POSTs `{board_id, treasure_id}`. Server validates the treasure is revealed and uncollected, grants the loot, marks collected. Double-tap / replay = deduped by request ID, second call returns the original result.
- Timers: server stores `ends_at` for every timer (excavate, open, raid penalty, guard upkeep). Client counts down locally from `ends_at` and its own clock only for display. Completion is claimed via POST `/timers/claim {timer_id}`; the server checks `now >= ends_at` and grants the output. Never trust the client clock.
- Offline / idle progress: computed ONLY on the server at login. Server takes `last_seen_at`, base output rates (Excavate / Workshop / Market tiles and levels), and returns an idle summary `{resources, capped_amounts, offline_seconds}`. Caps applied server-side: per-resource Vault cap and a max offline window (default 8h, in config). Client displays the "while you were away" summary it was given; it never computes earnings itself. Clock-skew guard: if `last_seen_at` is in the future, clamp to now.
- Reconciliation: every save carries `state_version` (integer, +1 per accepted write). Client sends `expected_version` with each write; mismatch → 409 with the fresh server state, client discards its prediction and re-renders from server state. No merge, no last-write-wins. Unconfirmed actions (sent but no response, e.g. network drop) are retried with the same request ID; the server returns the stored original result instead of applying twice.
- Anti-cheat: rate limit per account (60 req/min, burst 120); all costs enforced server-side; RNG server-side; board state transitions validated against the server's copy (a damage claim for a tile that is already broken is rejected); audit log of rolls and grants (append-only, 90-day retention).

## 3. Data model (D1)
- `accounts` — as §1.
- `sessions` — `token_hash`, `account_id`, `device_label`, `expires_at`, `revoked`.
- `players` — `account_id` (PK/FK), `handle`, `level`, `xp`, `brand_level` (nullable — design question §10, column exists, unused until decided), `created_at`.
- `currencies` — `account_id`, `currency` (gold / gems / scraps / resource types), `amount`. Caps enforced in code from config, not in schema.
- `base_tiles` — `tile_id`, `account_id`, `x`, `y`, `type` (excavate / workshop / market / pedestal / vault / guardhouse), `level`, `hidden_seed` (per-tile RNG seed — drives hidden chest/loot tendencies; never sent to the client), `timer_ends_at` (nullable), `created_at`.
- `inventory` — `account_id`, `item_type` (scrap / relic_piece / relic / potion_haste / potion_instant / potion_dispel / ingredient), `item_id`, `qty`, `rarity` (nullable).
- `boards` — `board_id`, `account_id`, `world_id`, `board_index`, `state` (JSON: tile HP grid, treasures, flood status), `hp_remaining`, `status` (active / cleared / flooded), `seed`, `created_at`, `cleared_at`.
- `timers` — `timer_id`, `account_id`, `kind` (excavate / open / raid_penalty / upkeep), `payload` (JSON), `ends_at`, `claimed_at`.
- `tokens` — `account_id`, `refresh_tokens`, `last_grant_at`, `pity_score`.
- `raids` — `raid_id`, `attacker_id`, `defender_id`, `defender_snapshot` (JSON: base tiles + guards frozen at raid start), `outcome` (JSON: loot taken, tiles penalised), `status` (pending / resolved), `cooldown_ends_at`, `created_at`.
- `mail` — `mail_id`, `recipient_id`, `kind` (raid_report / system / reward / announcement), `payload` (JSON), `read_at`, `expires_at` (30 days, then purged).
- `config` — `key`, `value` (JSON), `updated_at`. Remote tuning: dice faces, token costs, caps, cooldowns, offline window, raid bands, protection window.
- `events` — append-only analytics: `event_id`, `account_id`, `type` (roll / collect / raid / purchase / session), `payload` (JSON), `created_at`. Sampled, 90-day retention.
- `audit_log` — append-only: `account_id`, `action`, `request_id`, `result`, `created_at`. 90-day retention.
- Migrations: `schema_version` on the save; a `migrations/` folder with one numbered SQL file per version; the Worker runs pending migrations on deploy. Never break an old save — migrate it.

## 4. Player messaging
- Inbox (mail) is the messaging backbone. Every player has an inbox; the client polls it on login and every 15 min, plus a `has_unread` flag on every API response so the client can badge without an extra call.
- Mail kinds: `raid_report` (who raided you, loot lost, timer penalty, revenge button payload), `system` (welcome, token grants, event rewards), `announcement` (server-wide, from config, no per-player row — one row in `config`, client shows until dismissed).
- Player-to-player mail: NOT in phase 1. Spec the table for it (`mail.sender_id` nullable) but do not ship compose/send between players until moderation exists.
- Raid reports are structured data, not prose: `{attacker_handle, loot_lost:{}, penalty:{tile_ids, ends_at}, revenge_target_id}`. Client renders them.
- No push notifications in phase 1 (web). In-game inbox + badge only.
- Moderation hook: handles and any future player text go through the config profanity list; reported accounts flag to an admin queue (admin endpoints in §8).

## 5. Raiding & social (async)
- Raid matchmaking: server picks defenders in the attacker's level/power band (band widths in config). Never match a player under the new-player protection window (default 72h from account creation, in config) and never match the same defender twice within 24h.
- Raid flow: attacker POSTs `/raids/start {defender_id}` → server freezes a snapshot of the defender's base (tiles, guards, levels) into `raids.defender_snapshot` and returns it. Attacker acts against the snapshot; defender's live base is untouched during the raid. Attacker POSTs `/raids/resolve {raid_id, actions}` → server simulates the outcome against the snapshot (guard strength, tile levels), writes loot to the attacker, writes the timer penalty to the defender's tiles, creates a `raid_report` mail for the defender, starts both players' raid cooldowns. A raid left unresolved for 30 min expires with no loot and no penalty.
- Guards: `Guardhouse` tiles + deployed guards add defence strength to nearby tiles (radius in config). Guard upkeep is a recurring timer; unpaid upkeep = guards stand down. Upkeep tick runs on login and on the 15-min refresh.
- Exposure scales with level (design intent): higher-level players appear in more bands and lose more on a successful raid — parameterised in config, not hardcoded.

## 6. Economy, timers & idle engine
- Currencies: gold, gems, scraps, per-resource types. All balances server-side in `currencies`. No client-side arithmetic is ever trusted.
- Idle engine: base tiles produce on timers (Excavate finds chests, Workshop opens them, Market sells). Production rates derive from tile type + level + hidden seed tendencies; relic bonuses from Pedestals apply as multipliers. Idle output accrues only while timers run; claiming is via `/timers/claim`.
- Caps: Vault caps each valuables type; the gold-cap question (§10) is a config flag `gold_cap_enabled` (default off) with `gold_cap_value`. Overflow behaviour is a config enum (`discard` / `convert_to_scraps`) — decided by Tian later, code supports both.
- Refresh tokens: granted on a daily cadence (server cron / lazy grant on login from `last_grant_at`), max held in config. Spending one token per roll; pity increments on rolls with no treasure revealed and pays out at the threshold in config.
- Potions: inventory items. `haste` shortens a timer by a fixed amount, `instant` completes it, `dispel` removes a penalty. All applied server-side via `/potions/use {potion, timer_id}`. Purchase flow is a stub in phase 1: `/shop/buy` grants the item and records the transaction; the payment provider is NOT integrated in this build.

## 7. Live ops & config
- Remote config table (§3) is the only place tuning lives. The Worker reads it per request (cached 60s). Endpoints for the client to fetch public config on login.
- Daily cadence: token grant, shop refresh, and any event flags run as lazy grants on login plus a scheduled Worker cron (every 15 min, same cadence as the price refresh pattern) for upkeep ticks and mail expiry.
- Feature flags in config per system (raiding, markets, relics, monetisation) so phase-2 systems can be switched on without a deploy.

## 8. API surface (REST, JSON, auth = Bearer JWT)
- `POST /auth/guest` → create guest account + session. `POST /auth/upgrade` → link OAuth/email. `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/delete`, `GET /auth/export`.
- `GET /player/state` → full save (currencies, tiles, inventory, boards, timers, tokens, pity, `state_version`). `POST /player/state` → write with `expected_version` (409 on mismatch).
- `POST /dig/roll {board_id, tool, request_id}` → §2. `POST /dig/collect {board_id, treasure_id, request_id}`. `GET /dig/boards {world_id}`.
- `POST /base/tile/unlock {x, y, type}` (rising cost from config), `POST /base/tile/upgrade {tile_id}`, `POST /base/tile/guard {tile_id, guard_id}`.
- `POST /timers/claim {timer_id}`, `POST /potions/use {potion, timer_id}`.
- `GET /mail`, `POST /mail/read {mail_id}`, `GET /mail/unread_count`.
- `POST /raids/start {defender_id}`, `POST /raids/resolve {raid_id, actions}`, `GET /raids/history`, `GET /raids/targets` (matchmaking list).
- `GET /shop`, `POST /shop/buy {item_id}` (stub, §6).
- `GET /config/public`.
- Admin (separate auth, allow-listed accounts): `GET /admin/players`, `POST /admin/grant {account_id, item, qty}`, `POST /admin/ban {account_id}`, `GET /admin/events`.

## 9. Build order (phases)
- Phase 1 — the first build: accounts + sessions, player state + saves with versioning, dice-roll server endpoint + board state, timers + claim, refresh tokens + pity, idle earnings on login, mail inbox + raid-report shape (no live raids yet), remote config, events log. This is what the 14 June prototype needs. Staging environment + seed script + admin page ship with phase 1 — there is a playable, human-testable build from the first milestone.
- Phase 2: raiding + matchmaking + guard upkeep, Markets (pricing + proximity rule — needs the §10 call first), Pedestals + relics + relic pieces, flooding boards and per-world hazards.
- Phase 3: player-to-player mail + moderation, guild chat (Durable Object room), leaderboards, potion shop with a real payment provider, live events.
- Do not build phase 2/3 systems in phase 1. Do build their tables/columns and feature flags so they slot in.

## 10. Open decisions — DO NOT bake these in
- Ship or guild base: the 14 June notes mention "ship harvesting / ship upgrades" as the possible meta. Build the meta layer as `base` with a config `meta_form` (`guild_base` / `ship`) — same tables, different label/art. Do not hardcode either.
- Gold cap or Vault cap or both: `gold_cap_enabled` flag + `gold_cap_value` + overflow enum (§6). Default off until Tian decides.
- Tool upgrades vs dice tiers: 8 May upgrades a tool + bomb separately; 26 May gives Pickaxe/Hammer/C4 different dice counts. Model tools as one table (`tools`: tier, dice_min, dice_max, hardness) so either interpretation fits; do not create two parallel upgrade systems.
- Bomb vs C4: same table; C4 is a tier until told otherwise.
- "Brand levels": undefined in the notes. Column exists (`players.brand_level`), no logic reads it until defined.
- Market proximity: "better prices based on proximity" — proximity to what is undefined. Pricing function takes a `proximity_bonus` parameter; the distance metric is a config string, not code.
- "Visualise the game entities on affine": tool/board unspecified — no backend work until specified.

## 11. Acceptance criteria
- Guest plays a full session with no signup; upgrades to registered without losing anything.
- A roll with 0 refresh tokens is rejected; a replayed request ID returns the original result, not a second roll.
- Offline earnings after 12h away equal the 8h cap, never more; Vault cap respected.
- Two clients racing a save: one succeeds, one gets 409 with fresh state.
- A raid against a snapshot does not change the defender's live base mid-raid; the defender gets a structured raid-report mail.
- Changing a dice face weight in `config` changes the next roll's odds with no redeploy.
- A config change reaches a running client without a client rebuild — the client re-fetches config on launch and on resume.
- Staging: a human with a seeded test account can complete roll → collect → upgrade → raid → raid-report mail end-to-end without another human online.
- Old save (schema v1) loads and migrates to current version on login.
- No endpoint trusts a client-supplied amount, timestamp, or RNG result.

## 12. Hot fixes, live updates & delivery
- Live tuning without a redeploy: all tuning lives in the `config` table (§3, §7). The client fetches public config on launch and on resume from background, and re-fetches when the server returns a newer `config_version` on any response. A tuning change reaches running clients within one launch/resume cycle — no client rebuild, no store submission.
- Client versioning: every request carries `client_version` (and `platform`: web / ios / android). The server returns `min_supported_version` per platform from config; below it the client shows a forced-update prompt, within one version behind it shows a soft prompt. Version gates are per platform so web can move faster than mobile store builds.
- Server hotfix: Worker deploys in seconds via `wrangler deploy`; D1 migrations are additive-only in production (new columns/tables, never drop/rename on prod). A bad deploy rolls back by redeploying the previous version — no data migration on rollback.
- Client hotfix: web is a static bundle — a fix is a redeploy of the bundle with a new version string; clients fetch it on next load (cache-busted, versioned assets; no service-worker pinning of stale bundles). Mobile wrapped clients load the same remote bundle, so the same fix reaches them without a store update; only native-shell changes need a store release.
- Kill switches: every system has a feature flag in config (§7) plus a per-system `disabled_message` the client shows. A broken system is switched off server-side in under a minute; no client change needed.
- Live content without a deploy: announcements (§4), shop contents, event flags, and raid bands all come from config/mail. An event is launched by writing rows, not shipping code.
- Rollout: config values support a `rollout_pct` per key so a change can go to 10% of accounts first; account bucket is `hash(account_id + key) % 100`, stable per account.

## 13. Staging — the build target humans test on
- Three environments, same code, different bindings: `dev` (local `wrangler dev` + local D1), `staging` (deployed Worker + staging D1), `prod`. Nothing is tested only on prod.
- Staging is the human test target: a playable build at a stable URL, deployed automatically on every push to main. Prod deploys are manual only.
- Seeded test data: a seed script creates test accounts at levels 1 / 5 / 10 with pre-built bases (each tile type, mixed levels), stocked inventories (scraps, relic pieces, potions), and raid-ready defender bases, so a human can test raiding, matchmaking, and guards without another human online. Test handles are prefixed `test_` and are barred from prod by the seed script (it refuses to run against the prod binding).
- Staging-only tools (never on prod): admin "fast-forward" for timers (completes a timer immediately), grant-any-item, reset-my-test-account, set-my-tokens/pity, force-spawn a raid target. These ride on the §8 admin endpoints plus a minimal staging admin page.
- Human test paths: every §11 acceptance criterion has a manual path on staging (e.g. roll with 0 tokens → rejection; race two saves → 409; 12h offline → 8h-capped summary; full loop roll → collect → upgrade → raid → raid-report mail). The seed data makes each path runnable solo.
- Observability: a staging status page showing Worker health, D1 row counts per table, last deploy version, recent errors (last 50), and config version. Prod gets the same page behind admin auth.
- Migrations run on staging first; a migration that fails on staging never reaches prod.

## Non-goals (this build)
- Realtime PvP (raids are async by design). No payment provider integration. No native apps. No player-to-player chat or mail in phase 1. No leaderboard in phase 1.
