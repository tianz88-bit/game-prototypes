## Current milestone
Playtest fixes (2 December 2026, from Muse's Playgama report): Menu works over the Stage Clear and Out of moves screens, the "· N left" moves warning no longer shows on result screens, level select opened from the Daily starts on the current campaign level's page, and the Undo/Hint/Restart row sits lower on tall phones. Built on Codex's live source 8181b4bf (music, stingers, BGM streaming and the stage-clear celebration are Codex's work, recorded in its own commits). Level order (30 November 2026, live since PR #663 pinned 767efa30): levels ranked by complexity, 8 bridge levels after the tutorial, sawtooth sets of 10, Kyoto Crossing moved from level 7 to 76 (110 levels). Counter art (30 November 2026): Codex's counter pack from R2 wired (result panel, stars, star burst, sushi confetti, frame corner and edge, sushi decor corners, customer faces with happy and concerned reactions, noren on the title, drifting sushi pattern and studio footer on the title). Feel and frame pass (30 November 2026): framed board with corner sushi, cheaper rendering (no full-screen hidden layers, no stencil masks, baked board), press-down buttons, train lift on touch, snappier blocked jolt, shared motion values and a smaller effects budget. UI and UX pass after Food Fitter (30 November 2026): drag preview of every swipe, tutorial and hint path highlight, 3 free undos per level, labelled top icons with a Sound toggle, Undo/Hint/Restart action row, a daily puzzle with streak, and customer order framing with plate delivery. Readability and chain feel pass (30 November 2026), on top of Codex's live long-deck Shinkansen art (70d334ea, merged): east/west trains centred and raised so their bottom sits 2 px above the belt's bottom edge (owner choice over a rails-plus-contact-shadow option; no false gap), blocked jolt with No gap sign, early honk with smooth departure and a cute toot, stronger chain zoom that follows the action with a fixed HUD camera. Feel and tutorial fixes on branch ccr-1e26354f-01jcy9: no screen shake, a chain zoom that steps in with each train joining a chain and eases out after, a stars meter that drains instead of fills, and a new tutorial level 5 "Back It Up" that teaches reversing (102 levels now). Live after the pin update. Earlier: juice pass, Kenney sounds and Codex's belt, sparkle, steam, dust and backdrop art are live; Codex's redrawn icons (bold white silhouettes, gold ad badge, new blocked-signal icon), stronger tunnel glow and slatted belt (R2 zip of 24 November, SHA-256 8c65bf6f..., sounds kept) are merged from Codex's branch (ad632522) and switched back on.

## What was implemented
- Menu over a result screen (2 December 2026): the Menu button used to do nothing on Stage Clear or Out of moves. It now hides the result screen, opens level select, and Close brings the result screen back. The customer card, raised above the result for the thank-you, drops under the menu meanwhile.
- "· N left" in the Moves card counts moves left before the limit, not trains. It now shows only during play; win and fail refresh the HUD so it clears.
- Level select from the Daily opens on the page of the saved campaign level instead of the last page (the Daily's index sits past the last level).
- Portrait action row: midway between the board frame and the screen bottom (never closer to the board than before, never past HEIGHT - 30). Wide-screen side layout unchanged.
- Checked against Muse's report, not changed: both the 1 and 2 December dailies solve in 4/4 with real swipes on the live build, and every refused swipe showed No gap!. Muse stopped at 2/4 with 8 trains left, exactly the 1 December daily after its first two optimal moves, so the refused third move happened only in the Playgama build. Level 5's hint (back the blue train up toward the teapot) is the intended lesson; following it gives 2/2.
- Live deploy (30 November 2026): PR #663 pinned .github/kaiten-express-ref to 767efa30. Verified on the live hub URL at 390x844: 110 levels, level 1 win shows the counter result panel, stars and sushi confetti, level 7 is Edamame Local, hearts read Free on levels 1 and 7 and not on 11, no console errors.
- Free hearts stay on levels 1 to 10 (owner, 30 November 2026); the hearts pill reads "Free" there instead of the count. Checked on levels 10 and 11.
- Level order: scripts/build-densha-bridge.mjs (bridge.ts, 8 boards, par 2 to 3, scores 6.0 to 8.2) and scripts/order-densha-levels.mjs (order.ts with scores; rewrites puzzle-contracts.ts numbering). levels.ts builds the list from the tutorial plus order.ts; FIXED_LEVELS replaced by TUTORIAL_LEVELS = 6. The daily pool is now PACK.slice(10) directly, which gives the same boards per date as before (check-densha-daily: 680 symmetries keep par). check-densha-quality: 110 levels pass, plus the sawtooth shape and Kyoto as a late set peak. Browser: levels 7, 14, 76 render; level 7 won at par 2; Kyoto (76), daily, preview and undo tests pass; no console errors.
- Counter art wiring: panel_result, star_full/empty, star_burst, confetti_sushi (6 frames), frame_corner/edge, sushi_decor (8 frames), noren, customer_0..3 and customer_reactions (row 0 happy, row 1 concerned) as optional art keys; each falls back to the drawn version. Verified at 390x844 with art and with ?art=0: title, level 2 win (3 stars, burst, confetti, happy Neko, thank-you heart), level 12 board and out-of-moves panel; no console errors.
- Undo fix (owner report, 29 November): trains restored by an undo slid back with some carriages missing. Cars hide while off screen and only re-check while the view is dirty; the rewind now keeps the view dirty while it slides (TrainView.touch), as do the intro, fold/rotate resume and the first-input skip. Verified by pixel diff of the same board before and after an undo.
- Screen shake removed; the hit-stop on the last exit of a big chain stays.
- Chain zoom: +1.2% per train joining a chain, capped at 5%, 160 ms in, 420 ms back out when the move ends; reset on level change. Off with reduced motion.
- Stars meter: starts full and drains; stars at the par, par + 1 and limit points stay lit while the bar reaches them.
- Level 5 "Back It Up": coach "Back it up", then "Now bump!"; a forward swipe on B shows "No room!" and uses no move. Found by the new scripts/find-densha-lesson.mjs (only optimal first move is a reverse park, forward swipe does nothing, three-train finish).
- check-densha-quality.mjs now matches Kyoto Crossing by name, applies the two-chain rule from Kyoto onward, and checks that Back It Up opens with a reverse. All 102 pass.
- Fixed the random generator in build-densha-cascade-levels.mjs (it cycled after about 10,000 to 19,000 draws).

## Key technical decisions
- HUD camera: objects at depth 229+ render on a second, never-zoomed camera unless marked data 'world' (popLabels, exit counters, No gap cross). Camera zoomTo/pan need ease functions, not names (a name throws and freezes the loop).
- Early honk time comes from the Cubic.Out run curve: the last cell starts at t = 1 - (1/dist)^(1/3) of the run.
- Inserted the lesson as a new level instead of replacing Mind the Gap, so the existing lessons stay intact.
- Zoom uses the main camera around the screen centre, so the HUD zooms slightly too (5% at most).
- Removed the unused tune keys for shake and the old chain swell; added chainZoomStep, chainZoomMax, chainZoomInMs, chainZoomOutMs.

## Open questions
- Daily swipe refused on Playgama only (not reproduced here). The pushed Playgama branch (proto/densha-domino/playgama-bridge, Codex) predates the Daily, so the tested build is Codex's local one. Suspect something Playgama adds near the top of the board catching the swipe. Codex to rebuild Playgama from the new pin and test the 1 December daily's third move.
- The moves warning reads "· 2 left"; Muse read it as trains. Rename to "2 moves left"? Owner to decide.
- Level 5 hint reads as "toward a wall" to a new player. Leave it, or make the backing-up lesson clearer?
- The sawtooth is shallow in the middle: levels 17 to 86 score within about 9 to 11, so breathers are small (0.3 to 0.7 below the peak). A stronger rhythm needs more variety in the pack (easier and harder boards), not just reordering. Owner to say if that is wanted.
- The complexity weights are a guess with no player data yet. Owner notes on levels that feel out of place would let me tune them.
- BRIEF.md did not cover level ordering or a bridge between the tutorial and the pack; added from this request.
- Real-phone frame rate unknown: owner to report render fps from ?debug=1 on a mid-range phone.
- Noren placed on the title screen instead of the top of the board (it hid behind the top-row buttons there). Owner to confirm, or say where on the board it should hang.
- Codex's own code patch for this pack was not pushed; the features were implemented here from its notes.
- Free undos (3 per level) relax the earlier every-undo-is-an-ad rule; owner to confirm the number.
- Daily: one board per local date with unlimited retries (hearts apply). One try a day, or a daily leaderboard, would need a backend.
- Train head redesign (pointier Shinkansen nose, head coloured to contrast with the track) briefed to Codex; art and R2 upload wait on the owner's approval.
- BRIEF.md did not cover reversing in the tutorial; the new level 5 is my design from the owner's note. Owner to confirm the lesson and its place (before Double Departure).
- Setup chains: the evidence that stopped them came partly from the cascade designer, whose generator was broken. Rerun it before treating the idea as closed?
- 3D trains: tried as a study (Three.js cab with a Shinkansen nose, rendered in the board view) and dropped by the owner on 29 November 2026; trains stay 2D and Codex owns the art. No 3D code or dependency was added to the repo.
- itch.io demo length (levels 1 to 20 proposed) not built. BRIEF.md may need it.

## Known issues
- This session's container renders about 5 fps in headless Chromium, and Phaser caps each frame's game time at 16.7 ms, so local tests run in slow motion; logic checks use the slow() test hook to compensate. Feel (timings) must be judged on a real phone.
- Stars saved by level number shift by one for testers from level 5 on.
- Store and native app icons have no target yet (no iOS or Android project).
- ?art=0 runs at 4 to 5 fps headless while trains move, so no-art motion was checked by state only.
- Generated levels have par 4 to 6 only.

## Next proposed step
Owner merges the pin to this build. Codex rebuilds the Playgama package from it and rechecks the 1 December daily's third move, Menu on Stage Clear and the tall-phone layout in the Playgama sandbox before submission.
