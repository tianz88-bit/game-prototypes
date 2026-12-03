## Current milestone

Design discussion complete (3 Dec 2026); BRIEF.md v1 written. No code yet.

## What was implemented

- Folder renamed `prototypes/new-game/` → `prototypes/warfield/`; BRIEF.md v1 written from the design discussion.

## Key technical decisions

- Engine: Phaser 3 (2D top-down), TypeScript, Vite — per repo stack. Netcode: Cloudflare Workers, same pattern as Steroids-Alpha.
- 16v16 humans; infantry are MOBA-style creep bots; humans play in vehicles.
- Persistent campaign: macro territory map; round ends on ticket depletion; loser loses the map (TF2 Hydro reference).
- Full destruction (buildings collapse) in v1 — expensive version, try it.

## Open questions

- Vehicle roster for v1.
- Vehicle-destroyed respawn rule (fresh vehicle at base — to confirm).
- Hosting choice before first deploy.

## Known issues

- None.

## Next proposed step

- Confirm open questions, then Claude scaffolds milestone 1 from BRIEF.md.
