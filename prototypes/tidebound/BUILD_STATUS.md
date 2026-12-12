## Current milestone
Two-board combat with editable party orders.

## What was implemented
Enemy forecasts, move and guard orders, line attacks for both teams, per-hit damage, interrupted chains, multi-tile enemies, supplies, four consumables, relics, wave recovery, help and replay. The first turn can chain by targeting C1, B1, A1 in crew order.

## Key technical decisions
Combat resolves into saved state plus transient playback frames. Orders and enemy plans persist across reloads. The v2 save leaves the incompatible v1 record untouched. Debug tuning is available with ?debug=1. Run node --test prototypes/tidebound/*.test.mjs from the repository root with Node 24.

## Open questions
Should future encounters offer more advance information about enemy movement? The current version flags intent and hides the destination.

## Known issues
Placeholder art, silent combat and no physical device test. The full campaign browser test used fixed randomness for repeatability. The opening rounds were also checked with normal randomness.

## Next proposed step
Playtest the supply limit, attack masks and whether guards are worth sacrificing a chain.
