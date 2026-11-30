## Current milestone

The Playgama build is prepared on a review branch based on the long-deck Kaiten Express release. The 102-level pack includes the new reversing tutorial at Level 5 and the fix for invisible carriages after Undo.

## What was implemented

- The Playgama build starts Bridge 2.4.1 before Phaser and sends `game_ready` after the first playable render. It uses English with an English fallback and reads the platform device type.
- Bridge storage restores progress and sound. The migration inserts a slot for Back It Up and uses named results to recover misaligned stars. The same-origin legacy key remains readable through Bridge.
- Playgama shows interstitials at post-tutorial results transitions and offers opt-in Hint and Undo where supported. Effects, music and gameplay follow platform pause and audio state.
- Playgama uses packaged samples and a credited CC0 music loop while the original soundtrack is in development. It has one sound toggle and unrestricted retries.
- Window resizing carries the current board, Undo history and results to the new layout.

## Key technical decisions

- The standalone web build keeps its existing gameplay and sound behavior. The Playgama archive has its own build flag, script and configuration.
- The private QA build enables board inspection for automated tests. The submission build excludes those controls.
- The Playgama upload review uses Test Game and Save as Draft in the developer dashboard.

## Open questions

- The music work is ongoing in the Densha Domino chat. The Suno audition tracks are for personal use. A commercially cleared replacement can be supplied to the build independently.
- The prior design review still has open questions about Level 5 placement, generated setup chains, the itch.io demo length, and any future move to 3D art.

## Known issues

- Same-origin saves can migrate. Existing GitHub Pages progress cannot cross to a separate Playgama origin.
- Edition-2 saves immediately before and after Level 5 was inserted use the same marker. A named Back It Up result identifies modern indexing. Without a named result, migration defaults to the legacy order.
- Generated levels have par 4 to 6. Playgama's private QA, partner integrations and real iOS Safari still need verification.

## Next proposed step

Review the draft in Playgama's private QA tool with the signed-in developer account, then confirm the final music before requesting public moderation.
