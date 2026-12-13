# Firestorm Arena: handover

Verified live from the repo on 8 Dec 2026. Repo state wins over chat memory.
Re-checked 13 Dec 2026 (final run): no repo changes since 8 Dec.

## What it is

A 16 vs 16 desktop-browser arena mode (originally specced as 20 vs 20).
Each player commands a few squads, marches them between capturable nodes
under fog of war; the team holding the most points when 30 minutes run out
wins. Portal Nexus teleports, speed boosters (200% / 400%), scouts banking
caches, bots filling empty slots. "Forged Steel" UI, "Molten Night" art.

## Repo + key paths

- Repo: `tianz88-bit/game-prototypes`
- Client: `prototypes/firestorm-arena/` (`BRIEF.md`, `README.md`,
  `BUILD_STATUS.md`)
- Rules engine: `packages/arena-sim` (pure TypeScript; runs in server,
  Node bot tests and client; ~120 tests)
- Match server: `packages/firestorm-net` (Cloudflare Durable Object over
  WebSockets, fog-filtered; ~70 tests)
- Deploys: client to itch via Butler (`deploy-firestorm-arena-itch.yml`,
  target `daily-daily-games/firestorm-arena:html5`), server to Cloudflare
  Workers (`deploy-firestorm-worker.yml`). Neither replaces the other.
- Also on the Pages hub: `prototypes/firestorm-arena/`.

## Special rules (repo CLAUDE.md)

- Strictly Phaser canvas: no React, Tailwind, `@vitejs/plugin-react` or
  DOM overlay, ever.
- The one prototype exempt from phone play (touch controls exist anyway).

## Current status (8 Dec 2026)

- **0.19.1 (gem boost trail, red gem booster UI, short-screen menu) is
  merged (#404, 23 Oct).** BUILD_STATUS still says "0.19.1 on the branch";
  that is stale. Later commits are version counter bumps from deploys.
- No gameplay work since 23 Oct.
- Next proposed step in BUILD_STATUS: better fire and explosion effects at
  the same draw-call budget.

## Open items / decisions pending Tian

From BUILD_STATUS (several want a BRIEF.md line):
- Should enemy boosted marches spill gems (needs a protocol change)?
- Portrait play on phones, or landscape only?
- Scouts and missiles sped up 80% with squads: keep or revert for scouts?
- Usage-cost constants assume 4,000 writes per match; measured ~1,000.
  Lower after a real-time measurement.
- Game log endpoint needs `wrangler secret put LOG_TOKEN` before it exists
  (Tian or Codex runs that; never put the token in the repo).
- Two unconfirmed tester reports (Accelerator seen on one side only;
  teleport to a captured node blocked). Need room code or screenshots.
- Never verified on a real phone; the deployed Worker was only exercised
  locally (wrangler dev).
- BUILD_STATUS notes the itch rename once broke other workflows; all
  current Butler targets now use `daily-daily-games`.

## Source of truth: read first

1. `CLAUDE.md` (Firestorm rules) and `STACK.md`
2. `prototypes/firestorm-arena/BRIEF.md`, `README.md`, `BUILD_STATUS.md`
3. `packages/arena-sim/README.md`, `packages/firestorm-net/README.md`
