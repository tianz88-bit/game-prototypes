# Steroids-Alpha — handover

Verified live from the repo on 8 Dec 2026. Repo state wins over chat memory.

## What it is

A real-time PvP extraction shooter: mine minerals, level up mid-run by picking
cards, fight, warp out with minerals to bank them as credits. Phaser 3 +
TypeScript (strict) + Vite, with Three.js 3D rocks sharing Phaser's WebGL2
context. Cloudflare Worker (Durable Objects + D1) server, protocol 37.
Landscape-only on phones. Live on itch.io; **Playtest Party Sat 19 Dec 2026,
14:00–18:00, Toa Payoh Public Library, Programme Zone L3** — the imminent
deadline for this project.

## Repo + key paths

- Repo: `tianz88-bit/game-prototypes`, folder `prototypes/steroids-alpha/`
- `BRIEF.md` — spec (936 lines). **Stale in several places** (see Open items):
  it does not describe the three-tab shop, bot threat scaling, tutorial v2,
  Arena, or the 3D rock look. Read BUILD_STATUS + HANDOFF first for what is
  actually live.
- `BUILD_STATUS.md` — running log, newest first.
- `HANDOFF.md` — newest-first work log, max 15 entries (format in
  `COLLAB.md`). `COLLAB.md` — Claude/Codex coordination rules.
- `CLAUDE.md` — "read COLLAB.md first, then the newest HANDOFF entries".
- `tune.json`, `client.tune.json`, `sim/` (pure rules), `src/` (client),
  `server/` (Worker + D1, `wrangler.jsonc`, `migrations/`).
- `GFX_BRIEF.md`, `DESIGN_LONGGAME.md`, `AGENTS.md`, `CLAUDE_BACKLOG.md`.
- Live: itch.io `daily-daily-games.itch.io/steroids-alpha` (game ID 5334911,
  verified 200). Client deploys to itch via Butler; server to Cloudflare
  Workers. Art lives in R2, not in the repo.
- Local only: itch page assets on disk at `~/workspace/steroids-alpha/itch/`;
  A4 stand PDF + PNG at
  `~/workspace/goals/steroids-alpha-itch-page-and-playtest-party/files/steroids-alpha-a4-stand.pdf`
  (+ `.png`) — **awaiting Tian's wording check before printing**.

## Update 13 Dec 2026 (final run, supersedes the 8 Dec section where they differ)

Very active: about 40 merged PRs since 8 Dec (#730 to #813), by Claude and
Codex. Realtime **protocol 38** (ship Worker and itch together). Version
counter 162; Codex's HANDOFF notes #808 went live as build 158.

- **Approved release (13 Dec):** slot-art pass with new HUD, menus, card
  art, slot VFX, zone lighting, fixed cruiser kits and per-device cruiser
  opt-outs in the Hangar (fighters swap weapons; both owned cruisers on by
  default; Missile Cruiser starts with 8 missiles).
- **New since 8 Dec (merged):** slot upgrades with four new weapons
  (spread shot, chain lightning, repair drones, gravity well; numbers are
  first guesses); results screen with records and credits roll; hangar
  launch sequence into hyperspace; ship outlines by side; mechanical
  engine/impact audio with hangar and flight scores; Prismatic exhaust and
  a separate crystal wallet (Epic Prismatic at 100 crystals); one run per
  browser (a new tab takes over); violent crash deaths; half cargo burns
  on death and looted minerals give half XP; HULL FULL repair pods; glowing
  pickups; gold bottom-centre level cards; quiet HUD with an XP bar;
  turrets lead targets and the Lawless gang hunts the top pilot; one gun
  hit downs a missile; hangar crane title is the default; shop in three
  tabs, first new ship 500 credits.
- **Phone fix (13 Dec, #813):** phones start on WebGL2 again (the itch
  iframe starts at 0x0 and had forced the Canvas fallback, losing 3D rocks
  and outlines).
- **Pending owner review (Codex, local only):** hangar shop credits and
  purchase confirmation (Worker change: deploy Worker before itch);
  spatial render batching. Codex asks for an owner review of the Canvas
  fallback rocks.
- Open: slot-weapon numbers need playtests; BRIEF.md does not yet describe
  slots, weapon swaps, the results-screen PLAY AGAIN flow or one run per
  account; physical handset feel and fps still unreported.
- `CLAUDE_BACKLOG.md` is unchanged since its last entry; the newest state
  is in `HANDOFF.md` (top entries dated 13 Dec).

## Status as of 8 Dec 2026

- Latest (8 Dec): Hangar is three tabs — SHIPS (FIGHTERS, EVOLUTIONS), STYLE
  (PALETTES, FLAMES, SHIELDS, KILL FX, BADGES, NAMES), EXTRAS (run log).
  First new ship costs 500 credits (was 1500). RIG REVIEW button removed
  from the Hangar (`?rigReview=1` still works). What's new card refreshed.
- 7 Dec: Lawless bot threat — bots sharpen as the strongest pilot levels up;
  once that pilot evolves, 3 of the 4 bots gang up on it from different
  sides; they ease back to ordinary over ~15 s when that pilot is gone.
  Hit feel — server judges your gun shots where you saw the target (lag
  compensation, at most 200 ms back); every landed shot shows an impact
  burst, a white flash on the ship, a lead-marker pop; punchier sounds.
  Netcode smoothing — other ships drawn at an adaptive delay (60–220 ms)
  with short extrapolation; snapshots at 30 Hz.
- 6 Dec: Tutorial v2 — "Learn to fly" opens a lesson list with five short
  replayable lessons (Turning, Fighting, Levelling, Threats, Banking),
  ticked when done, with Play all. Replaces the old 4-step tutorial
  including the dash-ram lesson. Playtest instrumentation — automatic error
  reports (POST /errors), saved Arena results with a 24-hour leaderboard in
  the lobby, once-per-update "What's new" card. Dogfight QoL — shorter
  bullet/missile range, missile counterplay (drones, mines), lead marker,
  hit/kill markers, off-screen enemy arrows, hit-direction arcs, kill
  confirmation, protection ring, camera look-ahead, phone FIRE modes
  (hold / toggle / auto).
- 4 Dec: placeholder synthesized sound effects (Web Audio, no files), saved
  mute (Settings SOUND, M), Arena Leave button, Arena kill feed.
- 1 Dec: handling epoch 8 — mines track from 400 (was 260); fighters turn
  slower; evolutions turn much slower.
- 29 Nov: Arena — 5v5 team deathmatch planet with lobby, side choice with
  auto-balance, host bots checkbox, fresh room per match, 5-minute rounds,
  team kill score, MVP, summary. 3D asteroids — cel-shaded Three.js rocks
  inside the Phaser scene on WebGL2, mineral rocks with geodes and
  shimmering gold, mineral hitbox 15% smaller. Painted rocks remain the
  fallback.
- 28 Nov: Warzone round flow; network step — planet rooms in Asia-Pacific
  for Singapore players, compact snapshots, anonymous telemetry
  (GET /netstats). Protocol 37.
- Economy: one currency, minerals. Run levels replace the mineral shop.
  Collected minerals are XP and are never spent. Level n needs
  6 + 3.5 × (n−1) more XP (785 for level 20). Each level offers 3 cards
  from 5 tracks (~+3% each). Deaths drop the whole wallet; hull hits spill
  0.5 minerals per hull point. Hot zone x2 minerals. Warp lockdown 90 s.
- Playtest Party: accepted 29 Nov (Thuya Oo). A4 stand built 30 Nov, wording
  check pending. itch page cover/screenshots/description upload is ~10 min
  in Tian's own itch account; **Muse cannot upload to itch** — do not offer
  to do it.
- Deploy history: 7 Dec itch deploy failed at the game-rules test, re-run
  succeeded; live Playtest Party build fine. (BUILD_STATUS still carries an
  older line "Live itch remains 201126r0113 from PR605, with Worker protocol
  35" under Previously — verify the live version before asserting it.)

## Key decisions already made (do not re-litigate)

- Landscape-only on phones; never block the player with a "turn your phone"
  screen — a phone held upright draws the landscape game turned a quarter.
- All game UI drawn in the Phaser canvas; no DOM UI overlay.
- Intent layer for input (Phaser's own input off); `tune.json` + Tweakpane;
  DPR handling per `base.ts`; scenes per screen; `sim/` for pure rules.
- Three.js 0.187.0 pinned, shares Phaser's WebGL2 context; main.ts creates
  the context and passes it to Phaser. Without WebGL2, painted rocks.
- Client deploys to itch via Butler; server to Cloudflare Workers (Durable
  Objects + D1). Net settings are deployment-owned (stored live records take
  bundled values on read).
- One currency (minerals); run levels; first-ship discount computed from
  the owned list (no new save field).
- Lag compensation trade-off accepted by the owner: a target can still be
  hit up to 0.2 s after it dodged on its own screen. Drones, turrets,
  missiles and mines are never rewound.
- Claude/Codex split: Codex owns presentation/art lanes (menu, HUD, rock
  look, lab); Claude owns sim/server. Coordinate via HANDOFF.md / COLLAB.md;
  check which files Codex is touching before editing shared ones
  (especially `flight.ts`).
- Sounds are synthesized placeholders until the owner picks recorded CC0
  sounds.

## Open items / decisions pending Tian

- **Playtest Party 19 Dec is the deadline.** A4 stand wording check still
  owed by Tian before printing. Playtest: whether new pilots reach the
  500-credit first ship in one or two runs; whether the Lawless gang feels
  fair once evolved; how hits feel on phones.
- BRIEF.md needs updating in several places: three-tab shop + 500-credit
  first ship; bot threat scaling + gang-up; tutorial v2; Arena section;
  3D rock look + smaller mineral hitbox; run economy and levels section.
- Gang strength needs a human playtest: in headless runs a scripted evolved
  pilot that never died with threat off died ~4.4 times a minute with it on.
  The script pilot is weaker than a person, so the true number is unknown.
- Replace synthesized sounds with recorded CC0 sounds (e.g. Kenney packs
  in R2)? Owner to decide.
- Arena keeps the normal mineral hot zone (contested ore); an earlier
  default said no hot zone. Owner to confirm.
- With 4 bots, long runs die often (~50% of all-in runs in headless sims).
  A bot-pressure pass may be needed after playtesting.
- Should pushing past 3:00 pay clearly more than bailing early (e.g. a
  visible haul bonus)? Undecided.
- Read GET /netstats after a few days of play before choosing the next
  network step (lag compensation, delta snapshots, or regional planets).
- Codex visual polish pass on the new Hangar tabs (flames/badges cards
  still small on desktop; lesson text "yellow lead marker" still pending
  Codex wording — the marker is now a white diamond).

## Known issues (from BUILD_STATUS)

- Shop pass, bot threat, hit feel, tutorial v2, dogfight aids: verified in
  headless Chromium only (desktop + phone sizes). Not tried on a real phone.
  Nobody has felt lag compensation on a real phone network or listened to
  the new sounds on speakers yet.
- 3D rocks checked in headless Chromium with software WebGL only.
  Real-phone frame rate with the shared WebGL2 context is not measured;
  the live switch `render.rocks3d` can turn them off without a deploy.
- `scripts/test-steroids-speed-grip.mjs` (lab) fails on main: "fast flight
  has substantially more drift than cruise". Pre-existing, not from epoch 8.
- Bots respawn fresh (level 0); humans keep their level and cards.
- Credit pacing comes from scripted pilots: a good 3–4 minute run banks
  about 200–450 credits.

## Source of truth — read first

1. `prototypes/steroids-alpha/CLAUDE.md`, then `COLLAB.md`, then the newest
   entries of `HANDOFF.md`
2. `prototypes/steroids-alpha/BUILD_STATUS.md`
3. `prototypes/steroids-alpha/BRIEF.md` (spec, but stale in the places listed
   above)
