## Current milestone

Design discussion complete (3 Dec 2026); BRIEF.md v4 written with all decisions locked, including the full campaign design. No code yet. Claude scaffolds milestone 1 LATER — not now, at Tian's say-so.

## What was implemented

- BRIEF.md v4: campaign fully designed — linear chain of 8 distinct districts (Harbor, Industrial, Old Town, Downtown, Civic Plaza, Riverside, Suburbs, Airfield), 4 each side at start; each round's map is the 2 territories at the front; winner takes the loser's territory; campaign ends at 8-0, resets to 4-4, wins tallied. V1 map is the Downtown + Civic Plaza pair. Engine Three.js with the Chimera Reels 3D pipeline as art direction. Vehicle roster (Tank, APC/IFV, Attack heli, Mobile AA; transport cut), creeps (waves of 6), respawn (fresh vehicle at nearest held point), tickets (150/side), input (WASD + mouse PC, dual sticks mobile), hosting (itch.io via Butler client, Cloudflare Worker server).

## Key technical decisions

- Engine: Three.js (3D, top-down camera), TypeScript, Vite. Art direction reuses Claude's Chimera Reels pipeline (`prototypes/chimera-reels/`).
- Netcode: Cloudflare Workers, same pattern as Steroids-Alpha.
- 16v16 humans; infantry are MOBA-style creep bots; humans play in vehicles.
- Persistent campaign: linear 8-territory chain; round ends on ticket depletion; winner takes a territory (TF2 Hydro reference).
- Full destruction (buildings collapse) in v1 — expensive version, try it.

## Open questions

- None blocking. Creep tuning and vehicle stats are tune.json values to set during milestone 1.

## Known issues

- None.

## Next proposed step

- When Tian says go: Claude scaffolds milestone 1 from BRIEF.md v4: one map (Downtown + Civic Plaza), tickets, creeps, 4 vehicles, destruction, 16v16 netcode. Playtest.
