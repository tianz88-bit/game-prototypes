# Warfield

Browser top-down Battlefield-like. 16v16, persistent campaign, full vehicle combat, full destruction. Jump in and out: no lobby, no install, the war is already happening.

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
4. The macro map shifts: the losing side loses that territory map; the next round is fought on the new clashing border.
5. Leave whenever; the war continues without you.

## Campaign (macro map)

- A macro map of territories; each territory is one playable map.
- Each round is fought on one map at the clashing border between the two sides.
- Loser loses that map; the front line moves. Wins are recorded on the macro map.
- Reference: TF2 Hydro (Territorial Control) — winning a round changes which map is fought next.

## Players and creeps

- 16v16 humans, conservative for now.
- Infantry are bots/creeps, MOBA-style: they advance, fight, and capture points.
- Humans play in vehicles. No on-foot human play in v1.
- Creeps spawn in waves of 6 at base and push toward the capture points.
- Destroyed vehicle: player respawns in a fresh vehicle at the nearest held point.

## Vehicles

- Full vehicle combat is the core, not a side feature. Infantry-only play is out.
- V1 roster (locked): Tank (MBT), APC/IFV (autocannon fire support), Attack helicopter, Mobile AA.
- Counter triangle: tank beats ground, heli beats tank, AA beats heli. Every piece answers another piece; nothing dominates for free.
- Transport is cut entirely for v1: no transport helicopter, no jeep, and the APC has no transport role. Fast-paced game — players spawn straight into the fight.
- Vehicles respawn at base / held points.

## Destruction

- Full version: buildings collapse, not just walls and cover. Expensive — try it.
- Destruction changes the map: collapsed buildings become rubble (new cover, blocked lanes).
- Destruction state resets each round; maps are per-round.

## Map (v1)

- One map for milestone 1: 5 capture points, urban. Urban shows off the destruction.
- Map layout (streets, building placement, point positions) is Claude's design within those constraints.

## Tickets and rounds

- Each side starts with 150 tickets (starting value, tune.json). Deaths and lost capture points bleed tickets.
- Round ends when one side hits zero. Win recorded on the macro map.
- Next round: a map at the new border.

## Input

- PC: WASD move, mouse aim, click fire.
- Mobile: dual virtual sticks (left move, right aim/fire).
- Intent layer per repo rules; phone play required (crude touch bindings acceptable, absent ones are not).

## Hosting

- Client: itch.io via Butler (same as Steroids-Alpha).
- Server: Cloudflare Workers (same pattern as Steroids-Alpha).

## Look and feel

- Top-down 3D, readable at a glance: clear unit silhouettes, tracers, explosions.
- Charming low-poly style from the Chimera Reels pipeline — not realistic, not flat 2D.

## Scope order

1. One map (5 points, urban), tickets (150/side), creeps (waves of 6), 4 vehicles, destruction, 16v16 netcode (Cloudflare Workers, same pattern as Steroids-Alpha). Playtest.
2. Macro map + round-to-round territory shift.
3. More maps, jeep / transport heli, progression.

## Out of scope for now

Real-money purchases, accounts, backend beyond the game server, ranked matchmaking, voice chat, single-player campaign, console builds, transport vehicles in v1.

## Success test

A player joins mid-battle, is fighting within 10 seconds of load, and a 5-second clip of a building collapsing makes someone want to try it.

## Open questions

- Creep tuning: strength, capture speed, wave interval (tune.json values — set during milestone 1).
- Vehicle stats (speed, health, damage) — tune.json values, set during milestone 1.
