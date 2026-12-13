# Skyline Shift: handover

Verified live from the repo on 13 Dec 2026. Repo state wins over chat memory.
New since the 8 Dec pack.

## What it is

An original rooftop courier run adapted from the "three simultaneous jump
challenges" in Tian's video reference. Three little delivery robots race on
three city layers at once. Tap a route (or press A, S, D) to clear its
roadblocks; high drones can be passed underneath. Score per safe pass,
faster stages, a shared rush meter for temporary protection and double
points. Three shared hits end the run. Pause, replay, local best.

Out of scope (BRIEF): card collection, purchases, external artwork,
accounts.

## Repo + key paths

- Repo: `tianz88-bit/game-prototypes`, folder `prototypes/skyline-shift/`
  (`BRIEF.md`, `BUILD_STATUS.md`, `tune.json`, `src/`).
- Live on the Pages hub: `prototypes/skyline-shift/`. No itch deploy.

## Current status (13 Dec 2026)

- Built 12 Dec: three-lane runner (#795) and mobile layout (#796):
  portrait thumb buttons, full-lane taps, landscape side panel, dynamic
  viewport with safe-area padding; orientation change keeps the run.
- Verified by Playwright at 320x568 to 768x1024 including mid-run
  rotation. Not tried on a physical phone.

## Open items / decisions pending Tian

- Check thumb reach and lane readability on a physical phone.

## Source of truth: read first

1. `prototypes/skyline-shift/BRIEF.md`
2. `prototypes/skyline-shift/BUILD_STATUS.md`
