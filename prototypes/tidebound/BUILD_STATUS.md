## Current milestone
First playable combat and progression loop.

## What was implemented
One chain per completed line. Three heroes, warning column, three encounters, potions, loot, XP, gold, local saves, defeat and replay. The debug panel opens with ?debug=1.

## Key technical decisions
Combat state and line checks are independent from Phaser rendering. Procedural portraits are isolated in src/art.ts. Checked all eight lines and a crossing case. Chrome touch emulation covered a complete three-wave run, reload, gear, potion purchase, restart and rotation.

## Open questions
Confirm the provisional rules in BRIEF.md, especially whether marks should persist across turns and which tiles should clear after a chain.

## Known issues
The first playable is silent. Device checks use browser emulation.

## Next proposed step
Review attack timing, enemy response and the board reset rule before commissioning art.
