## Current milestone
Scope step 11 (slot-first fixes, owner and Muse brief of 2026-11-29)
done: banked rolls, tile readability, the two middle-row badges, floor 1
balance, defeat screen and title build label. Direction: slot-first,
real-time, two verbs (Execute, Pocket); pillars autoplay, educated
agency, spectacle resolution.

## What was implemented
- Core (unchanged from earlier steps): 3 reels (move, target, mutator),
  Execute fires the middle row with pocketed duplicates powering it up to
  a super; Pocket stores the 6 other tiles in type stacks of 3; Burn;
  shields that also protect parts; part breaks and knock-outs; Souls;
  rarity; parts viewer; random starter; title screen; saving; 3D attack
  effects; fullscreen; responsive layout; battle log.
- Banked rolls: the cooldown runs at full rate between spins, decisions
  included. Each completed cooldown spins at once if the machine is idle,
  otherwise it is banked (`bank.maxRolls` 3); past the cap the roll is
  lost ("ROLL LOST"). After Execute or Pocket the next banked roll slides
  in with a short spin (`bank.slideSpinSec` 0.35). `decideCooldownRate`
  removed. Quick past 100% now completes a cooldown, so it banks a roll.
  No line lock (the grid never changes under the player).
- Bank pips next to the player's spin meter.
- Tile readability: column tints on the reel backgrounds and coloured
  WHAT / WHERE / HOW headers (tiles keep their own colours); side rows
  dimmed at full size; duplicates of held pocket tiles glow with an
  "x2"/"x3" corner badge; the weak-spot target tile has a cracked red
  outline; broken-part tiles are grey with a crack.
- Middle-row badges (at most two): Execute on the right ("34 > Head",
  ", 22 shield" when the shield takes part, "SHIELDED", "LETHAL"), Pocket
  on the left only when it matters ("POCKET > SUPER" or "POCKET x2").
  The Pocket button pulses when the Pocket badge shows.
- Floor 1 balance (`run.floor1`, enemies only, floor 1 only): enemy
  attack x0.7, enemy HP x1.25, enemy speed pulled 20% towards the
  player's, enemy stacks capped at 2 (no enemy supers on floor 1).
  New `enemyScale()` shared by the run and both sims.
- Defeat and yield results say plainly what was lost (monster, entry
  bet) and what happens next (run ends, or retry the floor if gold
  covers the bet).
- Title screen build label "CHIMERAS! · real-time".
- Strategy sim: floor 1 feel metrics (biggest enemy hit as % of max HP,
  60%+ hits, enemy acting twice before the player's first action,
  cadence ratio, lost rolls), `DIAG=1` lists spike hits, mirror matches
  no longer pick up floor 1 enemy scaling.

## Key technical decisions
- `computeHit` is pure and drives previews, badges and resolution, so
  the shown damage always matches what lands.
- Cooldown pauses while reels spin (as before), so banking did not speed
  fights up.
- Floor 1 spikes came from stacked multipliers (tier x Power+ x weak
  spot) and, in longer fights, enemy supers. Lowering enemy attack alone
  could not remove them without making floor 1 trivial, so floor 1
  enemies cannot build supers instead of a hard damage cap.

## Open questions
- Full bank plays itself (oldest roll auto-plays instead of being lost):
  in BRIEF.md as (proposed), not built. Owner to confirm.
- Rush now loses its mirror matches (42-46% vs Charge and Utility, was
  about 52%): banking removed the tempo cost of thinking that was Rush's
  edge. Decide whether Rush needs a new edge.
- Enemy cadence still follows its own speed: Skyreave's soul tempo
  keeps its foes at about half its action rate (0.48), Bulwark's foes
  act 1.17x as often. The brief asks for "roughly equal"; a stronger
  speed pull made Bulwark fights trivial. Confirm this is close enough.
- Floor 1 values are Claude's picks from the sim, not owner-tuned.
- Prep variant (`chimera-reels-prep`) "stays as-is": is it frozen, with
  its open items parked? Its title has no build label yet.
- "1 blank per 2 parts destroyed" reading, 3v3 Swap placement and rare /
  epic part designs are still open from earlier steps.

## Known issues
- Floor 1 sim (Rush / Charge / Utility win %): Tuskrel 73/87/88,
  Skyreave 75/75/86, Bulwark 80/92/90, Random 76/72/86. Biggest enemy
  hit: Skyreave 88% of max HP (4% of fights see a 60%+ hit), others
  53-83%. The player always acts before the enemy's second attack.
- Floor 2 and up are unchanged and were not re-checked after banking.
- Not tested on a real phone; verified in headless Chromium at 390x844
  and 360x640.
- Rare and epic parts reuse common meshes at a larger size.

## Next proposed step
Owner plays the slot-first build. Decide on the auto-play proposal and
Rush's edge; then check floors 2 to 5 with the bots.
