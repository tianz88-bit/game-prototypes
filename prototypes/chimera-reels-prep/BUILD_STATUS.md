## Current milestone
Third pass of the "Spin, Plan, Clash" variant, from the owner's second
playtest (13 December 2026). Prep is active again. Focus: exact
predictions with a shared clash timeline, a clearer stash, honest
onboarding text, a gentler nudge economy, clash speed controls and
starter playstyle cards.

## What was implemented
- Exact predictions. The clash has no luck once both plans are locked,
  so `projectClash` plays it out on a copy of the fight (both sides lock,
  unqueued rows stash, breaks and fizzles happen as they will).
  `projection(c, extraRow?)` memoises it for the HUD. A 400-seed check
  with random nudges, burns and queues matched the real clash on every
  action (1298 clashes, 4777 actions, 848 breaks, 233 fizzles, 0
  mismatches). Root cause of the wrong numbers in the playtest: unqueued
  rows are stashed at Fight, so queued attacks consumed fresh duplicates
  the old preview did not count, and breaks moved the weak spot.
- Shared clash timeline replaces the enemy plan chips: every action of
  both sides in firing order (YOU/FOE, move, zone, exact damage, weak
  spot, BRK part, FIZZLES, KO), totals "you deal / take", a BREAK IT glow
  on enemy actions your stash can stop. Ticks off during the clash.
- Grid rows show exact damage and clash place. Unqueued rows show what
  they would deal if queued, or "stash" when slots are full. Rows that
  would fizzle get a FIZZLES overlay. BRK and KO tags on rows.
- Caption under the arena, one line, most urgent first: stash inspect,
  DANGER (enemy plan KOs you, with the burn that stops it if any),
  LETHAL, summary of the row just queued, an enemy attack the stash can
  break, first-round hints. Sits at the visible bottom of the arena band
  on short screens.
- Stash inspect then burn: first tap selects a stack (cyan frame, rows
  that use it light up, caption explains the burn), second tap burns.
  Keyboard digits still burn directly. Move burns read "discard to free
  space" in the caption and the battle log (was "no effect"). Stacks
  reaching the cap get sparks and "SUPER READY!" / "MAX STACK". The pop
  text says STASH instead of POCKET.
- The enemy's shield burn now happens in view at the end of its plan,
  not hidden at Fight, so the projection sees it.
- Nudge economy: 1 free nudge per round (`prep.freeNudges`), then 5, 10,
  15... gold (`prep.nudgeCost` 5, `prep.nudgeStep` 5), reset per round.
  Overflow slots still add free nudges (Skyreave gets 2). The Re-spin
  button shows free nudges left or the next price.
- Clash speed: speed button (1x, 2x, 4x, `feel.clashSpeeds`) beside the
  CLASH banner, saved in the save blob (`speed`), keyboard F. Tap
  anywhere (or Space/Enter) fires the next action now (`hurry`).
  Fizzles pass in 35% of the normal spacing (`clash.fizzleSpacing`).
  Breaks and finishing blows trigger 0.6 s of 0.3x slow motion
  (`feel.slowMoSec`, `feel.slowMoScale`).
- Starter cards lead with a playstyle (HOARDER, SPEEDSTER, TANK,
  WILDCARD) and a two-line pitch; parts and soul sit underneath.
- Select-screen text fixed (it described the real-time version's
  Execute/Pocket). Title build label "PREP · plan and clash".
- Screenshot script: select screen, clash speed tap, round 2 stash
  inspect then burn.
- BRIEF.md updated for all of the above.

## Key technical decisions
- Predictions come from simulating the real clash, not from a parallel
  formula, so they cannot drift from the rules. The clash keeps its
  projection from the moment Fight is pressed.
- New intents: `stash` (tap: inspect then burn), `speed`, `advance`.
  Keyboard `burn` stays a direct burn.
- Speed and slow motion scale the sim and 3D time only during the clash;
  prep timing and the HUD's own animations run in real time.
- New tune values (first guesses, not owner-tuned): `prep.freeNudges` 1,
  `prep.nudgeStep` 5, `clash.fizzleSpacing` 0.35, `feel.slowMoSec` 0.6,
  `feel.slowMoScale` 0.3, `feel.clashSpeeds` [1, 2, 4]. No existing tuned
  value was changed.

## Open questions
- BRIEF.md may need updating to cover: whether the clash should
  auto-advance even faster at 4x (popups overlap), and whether the
  timeline should hide enemy numbers on later floors to keep some
  uncertainty. Neither was asked; both are left as built.
- Skyreave now has 2 free nudges per round (1 base + 1 overflow). Is
  that the intended SPEEDSTER identity, or should overflow give
  initiative only?
- Interactive tutorial: deferred by the owner. The caption hints are the
  stopgap.
- Carried over: the passive "stashed target tiles reduce damage to your
  matching part" rule is still on; enemy AI still does not sabotage or
  nudge; PvP stays out of scope.

## Known issues
- At 4x, damage popups from consecutive actions can overlap.
- The Playwright script's taps are laid out for 390x844; the 360x640
  check was done with keyboard input.
- Balance untested by bots for this variant. Not tested on a real phone.

## Next proposed step
Owner replays with the timeline and speed controls and tunes the new
values with `?debug=1`. If predictions now feel trustworthy, decide on
enemy sabotage and port the strategy bots to measure win rates.
