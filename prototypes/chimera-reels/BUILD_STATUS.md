## Current milestone

Next build (2026-12-13): reliable combat promises (Pass 1) and visual
clarity (Pass 2). Combat should be fun to watch hands-free and rewarding
to interrupt with one thumb. Prep is unchanged.

## What was implemented

Pass 1, combat promises:
- One shared calculation, `actionPlan` (sim/combat.ts), drives the Execute
  and Pocket buttons, the pocket segments, Auto's choice and the tests.
  A Super is only ever three stored copies of the line move plus that move
  on the line. The old "SUPER CLAW READY" Pocket pitch (which promised a
  Super for a pocket that only charged one) and the middle-row badges are
  gone.
- Super states over the pocket: "Need 1 Claw", "Pocket to charge Claw"
  (gold incoming segment), "Claw armed · roll Claw" (solid gold segments,
  charge bolt), "Super Claw on the line!" (Execute turns gold, "SUPER CLAW
  · 73 DMG", stack linked to the button), "Claw lost · 2 needed" (red
  flash). A fired Super has one caption on its hit ("73 · SUPER CLAW") and
  one log entry.
- Auto: white "AUTO IN 0.8s" countdown tab on the button Auto will press,
  bound to the real timer. Charging / Spinning / deciding read
  differently. A manual press is that roll's action; tapping the reels or
  burning shows "YOUR CALL" and Auto resumes next roll; turning Auto off
  cancels the pending press (`setAuto`, `holdAuto`, `autoHeld`).
  First-fight hint, saved once dismissed.
- Damage: Execute's outcome line "43 HP · 8 blocked · Breaks Head" (Breaks
  only when certain), LETHAL, mutator tag. A cyan note explains a forecast
  change while deciding (foe shielded, tile lost, part broken).
- Saves: rewards (gold, streak, level, offers, drop) settle before Victory;
  the result screen is a save point and carries the outcome.

Pass 2, visuals:
- New portrait bands: enemy 0-96, arena 96-408, player status 408-512,
  reels 512-668, pocket 668-732, controls 732-844. Toggles are 48 px tall,
  Parts/log button 44 px. Wide screens no longer enlarge the player panel.
- Display face for hits, tabular numbers, 12-16 px labels, weak spot as a
  gold reticle with a WEAK tag (no cross-out), enemy pocket as a compact
  strip, one threat line.
- Popups above the creature inside the arena, number first with one
  caption; minor tags fade sooner; hit pauses only on Supers, big or
  weak-spot hits and breaks; weak-spot hits flash gold and snap back
  further; broken parts arc away from the body; Super tiles fly into the
  attacker and the camera frames it; finisher plays for
  `feel.finisherSec` with "Tap to continue"; result panel moved into the
  player panel.
- Stage: light pool, moving contact shadows that shrink for flyers, back
  rim light, backdrop glow that fills desktop side space.
- Reduced motion toggle on the title (defaults to the OS setting, saved).
- Loot: tap a card to preview (creature turns to the changed part with a
  gold highlight), wide button confirms; cards show plain-language changes
  and reel tiles gained and lost; accepting plays a hop and spin.

Files changed: src/sim/combat.ts, src/sim/run.ts, src/save.ts,
src/main.ts, src/input/intents.ts, src/render/hud.ts, src/render/arena.ts,
src/render/monsterView.ts, src/render/toon.ts, src/render/view.ts,
tune.json (new keys only: feel.finisherSec, showcaseSec, celebrateSec),
BRIEF.md, scripts/check-chimera-reels.ts/.mjs (new),
scripts/screenshot-chimera-reels.mjs.

Verified: typecheck, build, `node scripts/check-chimera-reels.mjs` (31
checks: near-match, completed stack, mismatched spin, lost tile, boosted
hit, true Super, Auto picks, deadline double-press, take-over, Auto off),
Playwright phone run with no console errors, reload tests (Victory, after
Collect, loot, loot while previewing Keep, level-up, next floor: same
state, nothing paid twice), captures at 360x640, 390x844 and 1440x900
(deciding, armed Super, Super impact, break caption, lost tile, finisher,
result, loot preview and keep).

## Key technical decisions

- Plan in the sim, not the HUD, so tests and HUD share one truth.
- Rewards settle in `finishFight`; `continueAfterResult` only routes.
  Old saves load unchanged (new fields are optional).
- Auto take-over is per roll (`autoHeld` clears on the next landing), so
  there is no mode switch.
- Existing tuned values untouched. Ordinary hits no longer trigger
  `feel.hitStopSec` (the brief asked for pauses only on major events); the
  value is still in tune.json.
- Original vs revised, same starter (Tuskrel) and seed, floor 1 (scripted
  in Playwright, real time so timing varies): hands-off won both (46 s vs
  55 s sim, 11 vs 12 executes), mixed (3 take-overs) won both at 44 s,
  manual won both (31 s vs 35 s). No Super fired in any of the six fights.

## Open questions

- Supers stay rare in natural play (0 in the six comparison fights). The
  promise is now honest, but how often a Super should happen is a balance
  question for the separate experiments (BRIEF.md may need a target rate).
- BRIEF.md did not say whether a tap on the reels should hand the roll
  over; built as yes (shows "YOUR CALL"). Confirm, and BRIEF.md may need
  updating if not.
- Should the first-fight hint come back for a new run? Currently shown
  once per browser.

## Known issues

- On 360x640 the enemy band is scaled to about 0.76, so its 12-14 px
  design text renders near 9-11 CSS px, under the 14 px target. The player
  panel stays near 13-15 px. Fixing this needs a separate top-band scale.
- Parts viewer rows are 38 px apart (34 px drawn), short of 44 px.
- Not tested on a real phone or with a real touch screen; the key question
  ("when you chose to interrupt Auto, what did you expect, and did it
  happen?") needs a human playtest.
- Lost-tile and break captions were checked with staged states; a natural
  lost-tile moment was not captured.

## Next proposed step

Phone playtest of a hands-off fight, a mixed fight and a manual fight on
the live build, asking the take-over question. Then the separate
experiments: Super frequency, long fights, distinct builds, exceptional
threats.
