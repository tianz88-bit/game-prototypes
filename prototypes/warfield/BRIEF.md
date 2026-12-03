# Warfield

Browser top-down Battlefield-like. 16v16, persistent campaign, full vehicle combat, full destruction. Jump in and out: no lobby, no install, the war is already happening.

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
- Destroyed vehicle: player respawns in a fresh vehicle at base (or a held point). Confirm in open questions.

## Vehicles

- Full vehicle combat is the core, not a side feature. Infantry-only play is out.
- Roster TBD (open question). Working assumption: tank, transport/APC, attack helicopter. Decide before milestone 1.
- Vehicles respawn at base / held points.

## Destruction

- Full version: buildings collapse, not just walls and cover. Expensive — try it.
- Destruction changes the map: collapsed buildings become rubble (new cover, blocked lanes).
- Destruction state resets each round; maps are per-round.

## Tickets and rounds

- Each side has tickets. Deaths and lost capture points bleed tickets.
- Round ends when one side hits zero. Win recorded on the macro map.
- Next round: a map at the new border.

## Input

- Top-down shooter defaults: WASD move, mouse aim, click fire. (Assumption — confirm.)
- Intent layer per repo rules; phone play with touch joysticks (crude bindings acceptable, absent ones are not).

## Look and feel

- Top-down, readable at a glance: clear unit silhouettes, tracers, explosions.
- Placeholder-first: coloured rectangles / primitive shapes until the loop is confirmed.

## Scope order

1. One map, tickets, creeps, 2 vehicles, destruction, 16v16 netcode (Cloudflare Workers, same pattern as Steroids-Alpha). Playtest.
2. Macro map + round-to-round territory shift.
3. Third vehicle, more maps, progression.

## Out of scope for now

Real-money purchases, accounts, backend beyond the game server, ranked matchmaking, voice chat, single-player campaign, console builds.

## Success test

A player joins mid-battle, is fighting within 10 seconds of load, and a 5-second clip of a building collapsing makes someone want to try it.

## Open questions

- Vehicle roster for v1 (tank + ?).
- Vehicle destroyed: respawn in a fresh vehicle at base — confirm.
- Input defaults (WASD + mouse) — confirm.
- Creep tuning: count, strength, capture speed.
- Hosting for the client (itch.io, GitHub Pages, Cloudflare): the owner picks per prototype, decide before the first deploy.
