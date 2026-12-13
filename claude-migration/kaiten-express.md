# Kaiten Express — handover

Verified live from the repo on 8 Dec 2026. Repo state wins over chat memory.

## What it is

A cozy sushi-train puzzle ("densha-domino" in the repo): drag trains, bump
chains, get every train out. 110 levels + a daily puzzle, 1–3 stars by moves
vs target, portrait-first, drag-only. Live on GitHub Pages. Playgama
candidate: the Stage Clear modal is the interstitial slot (every 2nd–3rd
level); Hint/hearts hooks exist but are not fully wired; no fail state;
progress local-only, no cloud save.

## Repo + key paths

- Repo: `tianz88-bit/game-prototypes`, folder `prototypes/densha-domino/`
- `BRIEF.md` — spec. `BUILD_STATUS.md` — running log, newest first.
- `tune.json`, `src/`, `scripts/` (level builders + quality checks:
  `check-densha-quality.mjs`, `check-densha-daily`).
- Live: https://tianz88-bit.github.io/game-prototypes/prototypes/densha-domino/
  (verified 200).
- Playgama Sandbox: https://playgama.ai/play/rmzz4qf5pm6iir — **this URL and
  the whole Playgama submission are NOT in the repo** (no mention in BRIEF.md
  or BUILD_STATUS.md). The 2 Dec playtest and its fix list live only in chat
  / local notes (see Open items).

## Update 13 Dec 2026 (final run, supersedes the 8 Dec section where they differ)

- **Correction:** the 8 Dec section says "no December commits". Work did
  continue, on branch **`claude/friendly-pasteur-lhoowh`** (not on main,
  not on `codex/densha-domino-sushi`). That branch is now the active
  Kaiten Express source.
- **Live build:** `.github/kaiten-express-ref` on main pins `a0a5f5a4`
  (6 Dec) from that branch. Live therefore has: lower star gate (12 per 10
  levels), free hearts to level 20, title polish (no Menu button, swaying
  noren), level 5 guided wrong move, menu-over-result fix, play-tracking
  hook (`kaiten:analytics` events), boot milestones, and a free recovery
  hint after 3 restarts of the same level.
- **On the branch, not live yet (13 Dec):** title-first loading, the
  owner's improvement brief priority 1 (swipe input buffering during
  moves, "Stuck?" hint nudge after 40 s idle or 3 refused swipes), and
  `BRIEF.md` brought up to date with recent decisions. To ship: bump
  `.github/kaiten-express-ref` to the branch tip.
- Open (from branch BUILD_STATUS): Playgama-only Daily swipe refusal (Codex
  to rebuild its Playgama build from the current source; Codex's bridge
  must handle the new `boot` events); recovery hint off on the Daily
  (owner to confirm); 3 free undos per level (owner to confirm); noren and
  train-head redraws briefed to Codex; real-phone fps unknown; itch demo
  (levels 1 to 20) not built.
- Source of truth now: the branch's `prototypes/densha-domino/BRIEF.md`
  and `BUILD_STATUS.md`, read before the files on main.

## Status as of 8 Dec 2026

- Last real work 30 Nov 2026 (#664): level order + counter art live. No
  December commits.
- Level order (30 Nov): levels ranked by complexity, 8 bridge levels after
  the tutorial, sawtooth sets of 10, Kyoto Crossing moved from level 7 to 76
  (110 levels). Verified live at 390×844: 110 levels, level 1 win shows the
  counter result panel, stars and sushi confetti, level 7 is Edamame Local,
  hearts read Free on levels 1 and 7 and not on 11, no console errors.
- Counter art (30 Nov): Codex's counter pack from R2 wired (result panel,
  stars, star burst, sushi confetti, frame corner and edge, sushi decor
  corners, customer faces with happy/concerned reactions, noren on the
  title, drifting sushi pattern, studio footer).
- Feel/UX (30 Nov): framed board with corner sushi, cheaper rendering
  (baked board, no full-screen hidden layers, no stencil masks), press-down
  buttons, train lift on touch, snappier blocked jolt, drag preview of every
  swipe, tutorial + hint path highlight, 3 free undos per level, labelled
  top icons with Sound toggle, Undo/Hint/Restart row, daily puzzle with
  streak, customer order framing with plate delivery.
- Readability/chain feel (30 Nov): east/west trains centred and raised so
  their bottom sits 2 px above the belt's bottom edge (owner choice over a
  rails-plus-contact-shadow option), blocked jolt with No gap sign, early
  honk with smooth departure and a cute toot, stronger chain zoom that
  follows the action with a fixed HUD camera. No screen shake; chain zoom
  steps in with each train joining (+1.2% per train, capped 5%) and eases
  out after; stars meter drains instead of fills.
- Tutorial level 5 "Back It Up" (new): teaches reversing — coach "Back it
  up", then "Now bump!"; a forward swipe on B shows "No room!" and uses no
  move. (102 levels in the quality check pass after this insertion; 110
  levels live.)
- Free hearts on levels 1–10 (owner, 30 Nov); the hearts pill reads "Free"
  there instead of the count.
- Playgama Sandbox live 2 Dec, playtested the same day (levels 1–6 +
  Daily): cover uploaded, progress saves across reload, no forced ads,
  Hint produced a rewarded-ad prompt. **Fix list from that playtest is NOT
  in the repo — see Open items.**

## Key decisions already made (do not re-litigate)

- Drag-only, portrait-first. 110 levels + daily puzzle.
- Stage Clear modal is the intended interstitial slot, every 2nd–3rd level,
  not every level.
- Hint and hearts hooks exist but are not fully wired.
- 3D trains: tried as a study (Three.js cab with a Shinkansen nose) and
  **dropped by the owner on 29 Nov 2026**; trains stay 2D and Codex owns
  the art. No 3D code or dependency was added to the repo.
- Free hearts on levels 1–10; 3 free undos per level (this relaxes the
  earlier every-undo-is-an-ad rule — owner to confirm the number).
- Daily: one board per local date with unlimited retries (hearts apply).
- Level order by complexity with sawtooth sets; Kyoto Crossing is a late
  set peak (level 76).
- East/west trains sit 2 px above the belt bottom (owner choice, no false gap).

## Open items / decisions pending Tian

- **Playgama fix list from the 2 Dec playtest (not in the repo — confirm
  each against the live Sandbox before building):** Menu button dead while
  the Stage Clear modal is open; Daily chains refused with no feedback and
  a 4-move target that looked unreachable; dead space below the board on
  tall phones; stale "· N left" counter after Stage Clear; Level 5 hint
  points the wrong way; Daily→campaign return opens level select on page
  6/6; desktop landscape layout sparse.
- Open questions in BUILD_STATUS: the sawtooth is shallow in the middle
  (levels 17–86 score within ~9–11, breathers small) — a stronger rhythm
  needs more variety in the pack, not just reordering; owner to say if
  wanted. Complexity weights are a guess with no player data — owner notes
  on levels that feel out of place would let the builder tune them.
- Real-phone frame rate unknown: owner to report render fps from `?debug=1`
  on a mid-range phone.
- Noren placed on the title screen instead of the top of the board (it hid
  behind the top-row buttons there). Owner to confirm, or say where on the
  board it should hang.
- Codex's own code patch for this pack was not pushed; the features were
  implemented from its notes.
- Daily: one try a day, or a daily leaderboard, would need a backend.
- Train head redesign (pointier Shinkansen nose, head coloured to contrast
  with the track) briefed to Codex; art and R2 upload wait on the owner's
  approval.
- Reversing lesson (level 5) is the builder's design from the owner's note.
  Owner to confirm the lesson and its place (before Double Departure).
- Setup chains: the evidence that stopped them came partly from the cascade
  designer, whose generator was broken (fixed since). Rerun it before
  treating the idea as closed?
- itch.io demo length (levels 1–20 proposed) not built. BRIEF.md may need it.
- Next proposed step in BUILD_STATUS: owner plays levels 7–20 for the ramp;
  checks the rest of the counter art live (title, a lost level, customer
  faces concerned reaction); plays the live build for zoom feel, draining
  meter and level 5. Codex's v2 Shinkansen cab art (owner-picked) waits on
  the owner's R2 upload approval; after the upload, redeploy and verify
  levels 1, 5 and 12. Decide whether to rerun the fixed cascade designer.
- Telemetry events through Playgama's MCP guide, then a new build — open
  decision. Dashboard and retention review deliberately deferred until
  enough data accumulates.

## Known issues (from BUILD_STATUS)

- Headless Chromium renders ~5 fps in the test container and Phaser caps
  each frame's game time at 16.7 ms, so local tests run in slow motion;
  logic checks use the slow() test hook. Feel (timings) must be judged on a
  real phone.
- Stars saved by level number shift by one for testers from level 5 on.
- Store and native app icons have no target yet (no iOS or Android project).
- `?art=0` runs at 4–5 fps headless while trains move, so no-art motion was
  checked by state only.
- Generated levels have par 4–6 only.

## Source of truth — read first

1. `prototypes/densha-domino/BUILD_STATUS.md`
2. `prototypes/densha-domino/BRIEF.md`
3. Playgama Sandbox: https://playgama.ai/play/rmzz4qf5pm6iir (not in the repo)
