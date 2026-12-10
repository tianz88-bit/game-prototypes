# Warfield

Browser top-down Battlefield-like. 16v16, persistent campaign, full vehicle combat, full destruction. Jump in and out: no install, the war is already happening behind a short landing menu (see Menus). Private rooms have a lobby; the persistent war does not.

## Engine and art direction

- Three.js (3D), TypeScript, Vite. Top-down camera over a 3D world, slightly angled so depth reads.
- Art direction: the charming 3D pipeline Claude built for Chimera Reels (`prototypes/chimera-reels/`) — low-poly, readable, characterful. Warfield reuses that pipeline and look; it is not a new art style.
- Placeholder-first: coloured boxes / primitive shapes until the loop is confirmed, then the Chimera Reels style on top.

## The hook (what a 5-second video shows)

A tank shell collapses a building onto a street while vehicles and creep infantry pour through the gap. Top-down, chaotic, and the cause and effect reads instantly.

## Core loop

1. Join a live round mid-battle. Spawn at base or a held point, in a vehicle.
2. Fight for territory: capture points with creep infantry support, destroy cover and buildings to open lanes.
3. Tickets bleed on deaths and lost points. When one side runs out, the round ends and the win is recorded.
4. The macro map shifts: the losing side loses that territory; the next round is fought on the new clashing border.
5. Leave whenever; the war continues without you.

## Sides

- Cobalt Vanguard (west, blue) — starts with Harbor, Industrial, Old Town, Downtown.
- Crimson Sentinel (east, red) — starts with Civic Plaza, Riverside, Suburbs, Airfield.

## Campaign (macro map)

- A linear chain of 8 territories, Hydro-style (TF2 Territorial Control). Even number so the chain splits evenly with no unowned middle territory.
- Each side starts with 4; the front starts between territories 4 and 5.
- Each round is fought on one map made of the 2 territories at the front — one from each side.
- Winner takes the loser's territory in the pair; the front moves one step toward the loser.
- Campaign ends when one side owns all 8. It resets to 4-4 and the win is recorded on the tally.
- The 8 territories are distinct districts, in chain order:
  1. Harbor — docks, containers, cranes, water edge
  2. Industrial — factories, warehouses, wide streets
  3. Old Town — dense alleys, low buildings, rubble cover
  4. Downtown — tall buildings, the destruction showcase
  5. Civic Plaza — wide open square, government buildings
  6. Riverside — river and bridges, natural chokepoints
  7. Suburbs — low houses, gardens, open streets
  8. Airfield — runways, hangars, wide open, heli-friendly
- First round fights Downtown + Civic Plaza, the city center.

## Players and creeps

- 16v16 humans, conservative for now.
- Infantry are bots/creeps, MOBA-style: they advance, fight, and capture points.
- Humans play in vehicles. No on-foot human play in v1.
- Bots fill empty vehicle seats so the war is never empty; a joining human takes a bot's seat.
- Creeps spawn in waves of 6 at base and push toward the capture points.
- Destroyed vehicle: player respawns in a fresh vehicle at the nearest held point.

## Vehicles

- Full vehicle combat is the core, not a side feature. Infantry-only play is out.
- V1 roster (locked): Tank (MBT), APC/IFV (autocannon fire support), Attack helicopter, Mobile AA.
- Counter triangle: tank beats ground, heli beats tank, AA beats heli. Every piece answers another piece; nothing dominates for free.
- Transport is cut entirely: no transport helicopter, no jeep, and the APC has no transport role — in v1 and in later steps. Fast-paced game — players spawn straight into the fight.
- Vehicles respawn at base / held points.

## Commanders

- Named commanders/pilots, Delta Force operators style: 8 to start, free pick — choose any
  commander, drive any vehicle, their abilities come with you. Available to both sides.
- Each commander has one active ability and one passive:
  1. Blitz (Assault) — active: overdrive, brief speed + damage boost. Passive: +damage.
  2. Wrench (Engineer) — active: field repair, restore vehicle HP. Passive: slow self-repair.
  3. Lifeline (Support) — active: resupply, instant reload. Passive: nearby creeps capture faster.
  4. Ghost (Recon) — active: spotting pulse, reveal enemies briefly. Passive: longer vision range.
  5. Flak (Anti-air) — active: lock-on burst, fast AA missiles. Passive: +damage vs air.
  6. Breaker (Demolition) — active: breaching charge, heavy building damage. Passive: +damage to buildings.
  7. Rush (Vanguard) — active: ram shield, brief invulnerability + ram damage. Passive: +speed.
  8. Ace (Pilot) — active: flares, break missile locks. Passive: better air handling.
- Art: 2D portraits (select screen, HUD). Mechanics first with placeholder portraits; the
  portrait designs are chosen later.

## Destruction

- Full version: buildings collapse, not just walls and cover. Expensive — try it.
- Destruction changes the map: collapsed buildings become rubble (new cover, blocked lanes).
- Collapse model: a destroyed building sends a server event; the client plays the collapse animation and the rubble is seeded (deterministic), so all clients see the same rubble.
- Destruction state resets each round; maps are per-round.

## Map (v1)

- One map for milestone 1: the Downtown + Civic Plaza pair (territories 4 and 5), 5 capture points, urban. Urban shows off the destruction.
- Remaining districts are built over time (milestone 2+); each round's map is the pair of districts at the front.
- Map layout (streets, building placement, point positions) is Claude's design within those constraints.

## Tickets and rounds

- Each side starts with 150 tickets (starting value, tune.json). Deaths and lost capture points bleed tickets.
- Bleed rates are tuning values in tune.json, set after the playtest.
- Round ends when one side hits zero. Win recorded on the macro map.
- Next round: a map at the new border.

## Menus

Owner decision, 10 Dec 2026: a full landing menu instead of dropping straight into the war.

- Landing entries: Join the War (the persistent war; shown but disabled for now), Campaign
  (territory war screen), Career (level, unlocks, career stats), How to play, Tutorial, and
  private rooms. The battle stays visible behind the menu.
- Tutorial: a short guided practice ground (drive, tap-fire, aim, alternate weapon, commander
  ability, capture a point). Skippable at any time; never blocks play.

## Private rooms and game modes

Owner decisions, 10 Dec 2026.

- A private room opens as a lobby: players listed by team, anyone can switch team while it has a
  free seat, the host (first in, passed on if they leave) picks the mode, the bots box and, in
  TDM, the map, then presses Start. Players who join after the start go straight into the war.
- Modes: Conquest (the campaign rules above) and Team Deathmatch (TDM).
- TDM:
  - 3v3, tanks only (no heli, APC or AA: the game is built on hard counters, which a free-for-all
    mix would break). No capture points or infantry waves; every tank lost costs its side one
    ticket. The district war does not move.
  - Loadout: perks and shapes as unlocked in Career; the alternate weapon is one of AT missile, AT
    mines or smoke, all free. Commanders limited to the combat ones: Blitz, Wrench, Rush, Ghost.
  - Map: one district from the campaign between the two yards (a single sector, not the
    two-district Conquest map). Only districts that pass a fairness bot soak (each side within
    60/40 on wins and kills) are offered; Harbor and Suburbs fail it and stay Conquest-only.
  - Tickets and time limit are tune.json values, tuned by bot tests toward rounds of about 3
    minutes.

## Input

- PC: WASD move, mouse aim, click fire.
- Mobile: dual virtual sticks (left move, right aim/fire).
- Intent layer per repo rules; phone play required (crude touch bindings acceptable, absent ones are not).

## Hosting

- Client: itch.io via Butler (same as Steroids-Alpha) — daily-daily-games.itch.io/warfield.
- Server: Cloudflare Workers (same pattern as Steroids-Alpha).
- Hub: the repo hub (index.html) links to the itch page.

## Look and feel

- Top-down 3D, readable at a glance: clear unit silhouettes, tracers, explosions.
- Charming low-poly style from the Chimera Reels pipeline — not realistic, not flat 2D.
- Commanders are 2D portrait art (select screen, HUD), not 3D models.

## Scope order

1. One map (Downtown + Civic Plaza, 5 points), tickets (150/side), creeps (waves of 6), 4 vehicles, destruction, 16v16 netcode (Cloudflare Workers, same pattern as Steroids-Alpha). Playtest.
2. Macro map + round-to-round territory shift (remaining districts built over time).
3. More maps (new districts), commanders (8, free pick, one active + one passive each, 2D portraits — mechanics first with placeholders, designs later), progression: vehicle perks and alt skins. Transport stays cut.

## Out of scope for now

Real-money purchases, accounts, backend beyond the game server, ranked matchmaking, voice chat, single-player campaign, console builds, transport vehicles (cut entirely).

## Success test

A player goes from load to fighting within 10 seconds (one tap past the landing menu), and a 5-second clip of a building collapsing makes someone want to try it.

## Open questions

- Creep tuning: strength, capture speed, wave interval (tune.json values — set during milestone 1).
- Vehicle stats (speed, health, damage) — tune.json values, set during milestone 1.
- Commander ability tuning (cooldowns, magnitudes) — tune.json values, set when commanders are built.
