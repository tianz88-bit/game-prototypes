# Tidebound: handover

Verified live from the repo on 13 Dec 2026. Repo state wins over chat memory.
New since the 8 Dec pack.

## What it is

A mobile turn-based tactics experiment on two 3x3 boards (crew and enemy).
Enemies commit first and show locked hits and possible areas. Each standing
hero (Reef, Gale, Ember, each with its own reach and strength) gets one
order: attack a tile in range, move on the crew board, or guard. Three
targets in a row, column or diagonal in one plan form a **chain**
(tic-tac-toe line); a guard on that line cancels it. Three-wave expedition
with multi-tile enemies, armor, hollow spaces, supplies, consumables,
relics, revivals and party XP. Run saved locally.

Out of scope (BRIEF): story, final art and audio, multiplayer, accounts,
full inventory economy.

## Repo + key paths

- Repo: `tianz88-bit/game-prototypes`, folder `prototypes/tidebound/`
  (`BRIEF.md`, `BUILD_STATUS.md`, `tune.json`, `src/`, `chain.test.mjs`,
  `combat.test.mjs`).
- Live on the Pages hub: `prototypes/tidebound/`. No itch deploy.
- Tests: `node --test prototypes/tidebound/*.test.mjs` from the repo root
  (Node 24). Debug tuning with `?debug=1`.

## Current status (13 Dec 2026)

- Built 12 Dec (#797 combat, #798 party orders across two boards):
  enemy forecasts, move and guard orders, line attacks for both teams,
  per-hit damage, interrupted chains, multi-tile enemies, supplies, four
  consumables, relics, wave recovery, help and replay.
- Save is `v2`; the old `v1` record is left untouched.
- Encounter layouts, names, balance and equipment are provisional.

## Open items / decisions pending Tian

- Should encounters show more about enemy movement? (Now: intent flagged,
  destination hidden.)
- Playtest the supply limit, attack masks, and whether guards are worth
  sacrificing a chain.

## Source of truth: read first

1. `prototypes/tidebound/BRIEF.md`
2. `prototypes/tidebound/BUILD_STATUS.md`
