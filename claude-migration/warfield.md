# Warfield — handover

Verified live from the repo on 8 Dec 2026. Repo state wins over chat memory.

## What it is

A browser top-down Battlefield-like: persistent campaign across 8 districts, humans
play in vehicles, infantry are MOBA-style creep bots, full vehicle combat and full
building destruction. Jump in and out, no lobby, no install. Three.js, top-down
slightly angled. Rounds end at 0 tickets; the front moves across a macro territory
map. Built by Claude (Milestones 1–3 plus months of iteration); **not yet
playtested by a person**.

## Repo + key paths

- Repo: `tianz88-bit/game-prototypes`, folder `prototypes/warfield/`
- `BRIEF.md` — spec (v5/v6). **Stale on player count: still says 16v16; the live
  game is 4v4 (see below). Do not trust the BRIEF on headcount.**
- `BUILD_STATUS.md` — the running log; read the top ("Current milestone") first.
  1,016 lines; the newest entries are at the top.
- `tune.json` — all tuning.
- `server/` — Cloudflare Worker (Durable Objects). Currently switched OFF.
- `.github/warfield-server` — contains `off` (owner request, 3 Dec 2026). Write
  `on` to bring the live server back; workflow `warfield-server-switch.yml`.
- Live: itch.io `daily-daily-games.itch.io/warfield` (game ID 5506926, HTML, draft —
  public fetch returns 404, expected for an unpublished draft). GitHub Pages
  build also exists but a Pages deploy failed 6 Dec for commit `2fae483` while
  the itch deploy on the same commit succeeded — **use itch, not Pages, for
  playtests**. That Pages failure is not recorded in the repo.

## Update 13 Dec 2026 (final run, supersedes the 8 Dec section where they differ)

About 50 merged PRs since 8 Dec (#737 to #794). Now **protocol v15**
(client and Worker deploy together). **Live server switch is `on`**
(`.github/warfield-server`), so the 8 Dec line "live server OFF" is out of
date.

- **New modes and menus:** landing menu with Campaign, Career and How to
  play; basic tutorial; **Team Deathmatch** (tanks only with free
  alternates, combat commanders, 3v3 private rooms with a lobby, host map
  pick from arenas that passed a fairness soak, about 3 minute rounds,
  scoreboard, rematch to lobby, draw sting).
- **Netcode:** own-vehicle prediction with lag-compensated human shots;
  jitter buffer for other players' commands; rewound shots no longer hit
  through cover.
- **Combat:** shots hit the drawn hull box; javelin damage on impact with
  a top-down strike; infantry rifle/javelin poses; off-role chip damage,
  stronger mines, fluid handling.
- **Look:** every building from Codex's model kit, diagonal avenues, river
  banks, rail lines, roof atlas and Codex textures from R2 with flat
  fallbacks, Codex VFX batch, relight, top-down modelling rule (now in the
  repo CLAUDE.md). 2D convoy title intro on trial (3D intro behind
  `?intro=3d`).
- **Phone controls:** MOBA-arc action buttons, tap-to-shoot fire button
  with target outline and hit markers, more aiming room on the right.
- Open (BUILD_STATUS): no human playtest of TDM yet (bots only); BRIEF.md
  needs TDM, the private room lobby, fire button, off-role chip and
  infantry attacks written in; off-role chip and shorter vehicle life need
  a playtest; `tune.json` `aim.tapMs` is no longer read.

## Status as of 8 Dec 2026

- Latest work: landmark look pass (8 Dec, protocol v11) — Old Town citadel walls
  and towers, Airfield hangars, control tower, fuel tanks, all code-drawn and
  still destructible like any block.
- District archetype rollout complete: all 8 districts redesigned (Harbor,
  Industrial, Old Town, Downtown, Civic Plaza, Riverside, Suburbs, Airfield).
  Bot-pair balance 41–59% except Riverside at 38% (layout unchanged, 50% in the
  previous run).
- Scope step 3 built: destructible environment and level design on all 8
  districts, perks and alternate shapes, XP progression, 8 commanders, plus a
  polish pass.
- Player count history: 16v16 (original brief) → 8v8 (PR #688) → **4v4** (owner
  call, 5 Dec 2026). BRIEF.md was never updated.
- Home yards (6 Dec): each side has a 24 m safe yard behind its map edge; the
  enemy cannot drive, fly or shoot into it; inside you take no damage, cannot
  fire, and a changed loadout swaps your vehicle in place with full health/ammo.
- Sidegrade alternate weapons (levels 10–13): tank smoke screen, APC squad
  drop, heli AA missile, AA long-range SAM.
- Balance: every vehicle weapon kills in Battlefield-like hit counts with
  Battlefield-like reloads; regen 4x faster; weapon ranges x0.6; APC 30 mm
  autocannon +50% vs vehicles; mine cap 4 per player across lives.
- Art direction (4 Dec): "muted diorama" — quiet background, vehicles stand
  out. Code-only placeholder pass built; 3D models follow the concept board
  Codex delivered. **Tian still owes: upload `warfield_assets.zip` to R2
  (SHA-256 cd92078e…), then run the itch workflow for the HUD art.**
- Live server OFF since 3 Dec: the itch build plays the offline war with bots.
  Campaign state is kept across the switch.
- Protocol v11. Online play with protocol v5 was checked by wire-format tests
  only, not against `wrangler dev` this session.

## Key decisions already made (do not re-litigate)

- Transport cut entirely and permanently: no transport heli, no jeep, APC has
  no transport role. Players spawn straight into the fight.
- Sides: Cobalt Vanguard (west, blue) vs Crimson Sentinel (east, red).
- Roster: Tank, APC/IFV (autocannon fire support, no transport), Attack Heli,
  Mobile AA. Counter triangle: tank beats ground, heli beats tank, AA beats heli.
- 8 commanders, free pick, any vehicle, either side, one active + one passive
  each: Blitz, Wrench, Lifeline, Ghost, Flak, Breaker, Rush, Ace. 2D portraits;
  mechanics first with placeholders, designs later.
- Campaign: linear 8-district chain — Harbor, Industrial, Old Town, Downtown,
  Civic Plaza, Riverside, Suburbs, Airfield — 4 held each side at start. Each
  round maps the 2 front territories; winner takes the loser's. Ends 8–0,
  resets 4–4, wins tallied. V1 map is Downtown + Civic Plaza (5 points, urban).
- Tickets 150/side at start. Creeps in waves of 6 pushing points. Destroyed
  vehicle respawns fresh at nearest held point.
- Controls: WASD + mouse on PC, dual virtual sticks on mobile. Brawl Stars
  style controls; main + alternate weapon per vehicle with ammo pips; armour
  facing; out-of-combat regen; repair at held points.
- Hosting: itch.io client via Butler + Cloudflare Worker server.
- Bots fill empty vehicle seats; a human takes a bot's seat on joining.
- Art reuses the Chimera Reels 3D pipeline; muted diorama direction.

## Open items / decisions pending Tian

- **Human playtest is the next step.** Everything since 3 Dec is unplayed by a
  person: redesigned campaign maps, landmark pass, yards, sidegrades, squads,
  new balance. Playtest list is in BUILD_STATUS.md "Next proposed step".
- Turn the live server back on when online playtests resume (write `on` in
  `.github/warfield-server`).
- Check frame rate on a real phone with `?debug=1` (fps 23–50+ on Low on
  Android, dropping in dense tall areas; 60 fps unconfirmed).
- If Riverside feels weak in human play, probe its point positions.
- Own-vehicle prediction online (known gap: ~110 ms input lag, no client-side
  prediction).
- Swap in the owner's commander portraits once they exist.
- Next tactical layer if wanted: points with roles, or squad orders to bots.
- BRIEF.md needs updating: 16v16 → 4v4, plus the post-v6 changes (yards,
  sidegrades, archetype rollout).
- Invite-link question open: should it point at the itch.io page instead of
  the game's iframe address (itch does not pass the room code in by default)?

## Known issues (from BUILD_STATUS)

- No client-side prediction for your own vehicle online (~110 ms + round trip).
- Tall buildings can hide your vehicle.
- Durable Object restart loses the round in progress (campaign is kept).
- A 17th player falls back to the offline war.
- On landscape phones the ability button overlaps the minimap corner.
- Bots do not pick lanes on purpose; flank use comes only from point placement.
- Heli spawning/pushed against a tower slides along it; no crash damage.
- Debug panel edits change only the offline war.

## Source of truth — read first

1. `prototypes/warfield/BUILD_STATUS.md` (top first — newest entries on top)
2. `prototypes/warfield/BRIEF.md` (spec, but stale on player count)
3. `prototypes/warfield/tune.json`
