## Current milestone
Responsive mobile layout for the three-route game.

## What was implemented
Portrait thumb buttons, full-lane taps, landscape side panel and dynamic viewport sizing with safe-area padding. Orientation changes retain the active run.

## Key technical decisions
Keep the original jump physics and timing. Derive canvas resolution, lane geometry and pointer mapping from the available space. Typecheck and production build passed. Playwright tested touch at phone and tablet sizes from 320×568 to 768×1024 including mid-run rotation, pause and resume. Screenshots inspected and no game console errors observed.

## Open questions
None for this change.

## Known issues
Physical phone performance and device cutouts remain untested.

## Next proposed step
Check thumb reach and lane readability during play on a physical phone.
