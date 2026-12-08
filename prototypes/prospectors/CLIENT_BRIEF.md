# Prospectors — Frontend Client Brief (for Claude to build)

## Context
Prospectors is an incremental SLG. The backend is done: backend build 1 is live on
staging at `https://prospectors-server-staging.tianz-88.workers.dev` (see
`prototypes/prospectors/BUILD_STATUS.md` and `prototypes/prospectors/BRIEF.md` — read
both first). This brief is the game client that calls that backend. There is no
client yet; the human test target today is the staging console page, not a game.

Source of truth for game design: `prospectors-design-notes.pdf` (cleaned notes,
14 June scope). Core loop: Discover chest → Wait → Open → Receive → Plan & spend.
Two views: dig site (world-by-world dice boards) and guild base (tile map:
Excavate, Workshop, Market, Pedestal, Vault, Guardhouse; hidden RNG per tile).
Dice tools: Pickaxe, Hammer, C4. Faces: Miss / Strike / Critical / Wild / Lucky.
Treasures are tapped manually to collect. Gates: refresh tokens, pity score,
Vault caps, possible gold cap. Social: async raids. Monetisation: haste / instant /
dispel potions.

Reference for the dig view: `prototypes/dice-dig/` — mobile-first portrait,
one-thumb, tap to roll, 6x8x3 layered board, skins through a `Skin` interface
(pastel / bevel / flat / iso). It is the feel reference and the board-rules
reference only. It is vanilla TypeScript on `dig-kit`, computes everything
locally, and only has scope steps 1–2 of 8 (board + rolls; no collect, gems,
upgrades, tokens, pity, economy). Do NOT extend it. Build a new client below.

## Stack
Phaser 3 + TypeScript (strict) + Vite — the same stack as Steroids-Alpha
(`prototypes/steroids-alpha/`, read its BRIEF.md "Platform and stack" section
and `src/main.ts` before starting). All game UI drawn in the Phaser canvas.
No DOM UI overlay. Mobile-first portrait, one-thumb play, playable on a phone.
Three.js ONLY if a 3D element is wanted (Steroids-Alpha pattern: Three shares
Phaser's WebGL2 context, e.g. its 3D rocks). No 3D element is briefed for
phase 1, so no Three.js in phase 1. House rules from Steroids-Alpha apply:
intent layer for input (Phaser's own input off), `tune.json` + Tweakpane for
display constants, DPR handling per its `base.ts`, scenes per screen, `sim/`
for pure display helpers only — never for outcomes.

Deploy: static bundle on GitHub Pages (same as dice-dig), auto-deploy on every
push to main. Default API base is staging; prod base is a build-time config
value, never hardcoded in a scene. Web-first; mobile is the same web client
wrapped (e.g. Capacitor) or a PWA calling the same API — no platform-specific
client code in phase 1.

## Principles
1. The client never decides an outcome. Rolls, collects, claims, purchases,
   raid resolutions are all server-computed. The client sends an intent and
   animates what the server returned. No local RNG for rolls, no local
   earnings arithmetic, no local cost math.
2. Predict display only: dice animations, countdowns from the server's
   `ends_at`, optimistic tile states. On a 409 the client discards its
   prediction and re-renders from the fresh server state. No merge, no
   last-write-wins.
3. Every state-changing write carries a client-generated `request_id` and the
   current `expected_version`. A write with no response (network drop) is
   retried with the SAME `request_id`; the server returns the stored original
   result. Never re-roll on retry.
4. Tuning comes from the server. The client fetches `GET /config/public` on
   launch and on resume from background, and re-fetches when any response
   carries a newer `config_version`. Board size, tile HP, face weights, token
   costs, caps, cooldowns all arrive from config or `/player/state`. The
   local `tune.json` holds display constants only (sizes, timings, colours).
   A tuning change reaches a running client within one launch/resume cycle —
   no client rebuild.
5. Guest-first: a new player gets a guest account automatically (UUID in
   localStorage). No signup wall on first session. Upgrade to registered
   keeps the same account, inventory, and base.
6. Version gates and kill switches: every request carries `client_version`
   and `platform`. The server returns `min_supported_version` per platform;
   below it show a forced-update prompt, one version behind show a soft
   prompt. A system whose feature flag is off shows its `disabled_message`
   from config. Never hardcode a gate or a message.

## API client (what the client must implement)
Base: staging `https://prospectors-server-staging.tianz-88.workers.dev` by
default. Auth: Bearer JWT. Sessions: 24h access JWT + 30d rotating refresh
token; refresh silently before expiry; on 401 with a valid refresh token,
refresh once and replay the original request with the same `request_id`.
Endpoints (see backend BRIEF §8 for the full list):
- `POST /auth/guest`, `POST /auth/upgrade`, `POST /auth/refresh`,
  `POST /auth/logout`, `POST /auth/delete`, `GET /auth/export`.
- `GET /player/state` → full save (currencies, tiles, inventory, boards,
  timers, tokens, pity, `state_version`). `POST /player/state` with
  `expected_version` (409 on mismatch).
- `POST /dig/roll {board_id, tool, request_id}` → returns `{faces[],
  tile_deltas[], treasures_revealed[], pity}`. Animate exactly that.
  `POST /dig/collect {board_id, treasure_id, request_id}`.
  `GET /dig/boards {world_id}`.
- `POST /base/tile/unlock {x, y, type}`, `POST /base/tile/upgrade {tile_id}`,
  `POST /base/tile/guard {tile_id, guard_id}`.
- `POST /timers/claim {timer_id}`, `POST /potions/use {potion, timer_id}`.
- `GET /mail`, `POST /mail/read {mail_id}`. Every API response carries
  `has_unread` — badge the mail icon from that, no extra call.
- `POST /raids/start {defender_id}`, `POST /raids/resolve {raid_id, actions}`,
  `GET /raids/history`, `GET /raids/targets`.
- `GET /shop`, `POST /shop/buy {item_id}` (stub in phase 1).
- `GET /config/public`.
- Staging-only tools (never on prod): fast-forward a timer, grant any item,
  set tokens/pity, reset my test account, spawn a raid target, clear
  cooldowns. Behind a debug panel (Tweakpane), visible only when the API
  base is staging/dev.

Offline behaviour: no network → show an offline state, keep the last server
state on screen, retry pending writes with their original `request_id` on
reconnect. Never invent a result while offline. Never trust the client clock:
all countdowns derive from the server's `ends_at` plus the device clock only
for display ticking, and the server's `server_time` (from `/health` / response
meta) corrects for skew.

## Screens & systems (phase 1)
- Boot / login: auto-create guest on first launch, fetch public config and
  player state, version-gate check, show the idle summary the server returns
  ("while you were away" — the client displays it, never computes it).
- Dig view: board render (reuse the dice-dig skin idea: one render interface
  so the art style swaps without touching rules), tool picker
  (Pickaxe / Hammer / C4), roll button, dice-face animation from the server's
  `faces[]`, tile-damage animation from `tile_deltas[]`, treasure reveal +
  tap-to-collect, refresh-token count, pity meter, board clear → next
  board / world, XP and level. Feel (juice, sounds, shake on Critical /
  Wild / Lucky) matters: the dice-dig success test applies — one more tap.
- Base view: tile map with the six tile types, unlock with the rising cost
  the server returns, upgrade, per-tile timers counting down from `ends_at`,
  claim button (enabled only when the server says the timer is done —
  claim via `/timers/claim`, never local completion), potion use
  (haste / instant / dispel), Vault-cap display, idle-rate display from
  server state.
- Mail: inbox list, read, unread badge from `has_unread`. Raid reports are
  structured data (`attacker_handle`, loot lost, penalty tiles + `ends_at`,
  revenge target) — render them, do not re-prose them.
- Shop (stub): daily rotation from `GET /shop`, in-game prices deduct,
  cash items only behind `feature.monetisation` (off in phase 1).
- Raids (phase 1, behind `feature.raiding` — on in staging, off in prod):
  target list from matchmaking, start against the frozen snapshot, resolve,
  history, raid-report mail. This is in phase 1 because the backend
  acceptance criteria require the full loop on staging.
- Account: handle change (first free, then gems — cost from server), export
  save as JSON, logout, delete account (confirm screen).

## Build order (phases)
- Phase 1: boot/auth/config, dig view, base view + timers, mail, shop stub,
  raid UI (staging), account, staging debug panel, Pages deploy. A human
  with a seeded test account (`test_l1` / `test_l5` / `test_l10`) completes
  roll → collect → upgrade → raid → raid-report mail solo on staging.
- Phase 2: Markets UI (pricing + proximity rule — needs the design call
  first), Pedestals + relics UI, flooding-board UI, guard UI polish.
- Phase 3: player-to-player mail UI + moderation, guild chat UI, leaderboards,
  potion shop with a real payment provider, live events UI.
- Do not build phase 2/3 screens in phase 1. Do respect their feature flags
  so they slot in.

## Open decisions — follow the server, do not decide
- Tool dice interpretation and board layer model: the server has decided
  (see backend BUILD_STATUS "Key technical decisions"): tool `dice_min` /
  `dice_max` is the number of dice thrown; `hardness` stops a tool damaging
  harder rock; board layers are rows, Strike/Critical hit the top unbroken
  layer, Wild any cell, Lucky the cell above a hidden treasure. The client
  renders what the server sends. If Tian signs off a different
  interpretation, the server changes first and the client follows.
- World 1 tuning package (smaller board vs raise face damage): pending
  Tian's call. The client reads board size and HP from the server, so the
  call does not change client code.
- Ship or guild base (`meta_form` in config): same screens, label/art from
  config. Do not hardcode either.
- Gold cap (`gold_cap_enabled`, overflow enum): display from config.
- "Brand levels": column exists, no logic reads it. Show nothing for it.
- Market proximity: undefined. No UI until the metric is defined.
- All tuning values on the server are placeholders (the design PDF is not
  in the repo). The client must not hardcode tuning to compensate.

## Acceptance criteria
- Guest plays a full session with no signup; upgrades to registered without
  losing anything.
- A roll animates exactly the server's `faces[]` and `tile_deltas[]`; a roll
  with 0 refresh tokens is rejected and the server's message is shown.
- A replayed `request_id` returns the original result — no second roll, no
  double collect.
- Offline 12h → the idle summary shows the 8h cap, never more; Vault cap
  respected in the display.
- Two clients racing a save: one succeeds, one gets 409 and re-renders from
  fresh server state with no merge artefacts.
- Timers count down from `ends_at`; claim is a server round-trip, never a
  local clock check.
- Changing a dice face weight in server config changes the next roll's odds
  with no client rebuild; the client picks it up on launch/resume.
- Below `min_supported_version` the client shows the forced-update prompt.
- A system switched off server-side shows its `disabled_message`.
- Full loop on staging with a seeded test account, solo, no second human:
  roll → collect → upgrade → raid → raid-report mail.
- Phone playtest: portrait, one-thumb, correct DPR, no DOM overlay, no
  client-side outcome math anywhere in the bundle (no local RNG for rolls,
  no local earnings calc — grep must find none).
- Old save (schema v1) loads and migrates on login; the client never assumes
  a save shape newer than what the server sends.

## Non-goals (this build)
- No local RNG or outcome math of any kind. No DOM UI. No Three.js in
  phase 1. No native apps. No realtime PvP UI (raids are async). No payment
  provider UI. No player-to-player chat or mail UI in phase 1. No leaderboard
  in phase 1.
