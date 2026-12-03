## Current milestone

Design discussion complete (3 Dec 2026); BRIEF.md v3 written with all decisions locked. No code yet. Claude scaffolds milestone 1 LATER — not now, at Tian's say-so.

## What was implemented

- BRIEF.md v3: engine changed from Phaser 3 to Three.js (3D, top-down camera) with the charming Chimera Reels 3D pipeline as the art direction. Vehicle roster (Tank, APC/IFV, Attack heli, Mobile AA; transport cut), map (5 points, urban), creeps (waves of 6), respawn (fresh vehicle at nearest held point), tickets (150/side), input (WASD + mouse PC, dual sticks mobile), hosting (itch.io via Butler client, Cloudflare Worker server).

## Key technical decisions

- Engine: Three.js (3D, top-down camera), TypeScript, Vite. Art direction reuses Claude's Chimera Reels pipeline (`prototypes/chimera-reels/`).
- Netcode: Cloudflare Workers, same pattern as Steroids-Alpha.
- 16v16 humans; infantry are MOBA-style creep bots; humans play in vehicles.
- Persistent campaign: macro territory map; round ends on ticket depletion; loser loses the map (TF2 Hydro reference).
- Full destruction (buildings collapse) in v1 — expensive version, try it.

## Open questions

- None blocking. Creep tuning and vehicle stats are tune.json values to set during milestone 1.

## Known issues

- None.

## Next proposed step

- When Tian says go: Claude scaffolds milestone 1 from BRIEF.md v3: one map, tickets, creeps, 4 vehicles, destruction, 16v16 netcode. Playtest.
