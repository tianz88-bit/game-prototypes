# Wow! Reel Chimeras!

Folder and code name: `chimera-reels`.

A 3D monster battler. Players build chimeras from swappable body parts.
Combat is resolved by each monster's own slot reels: the parts a monster
carries decide which tiles are on its reels, and its speed decides how
often it spins. Single-player tower run first. PvP is the long-term goal.

Mobile-first, portrait, web. Built with Three.js (see Stack).

Items marked **(proposed)** are Claude's resolution of gaps in the
original notes. Confirm or change them before build starts.

## Direction (2026-11-29)

- Slot-first, real-time, low agency. This version is the slot game:
  the machine spins, the player reacts. No planning phase, no
  multi-action queue, no enemy-plan puzzle.
- The Prep variant (`chimera-reels-prep`) drifted into Slay-the-Spire
  territory (queue actions, read enemy plan, counter it, manage stash
  burns, spend gold on EV decisions). Too strategic for slot players.
  That variant stays as-is for comparison; this version is the one
  to fix.
- Agency stays exactly two verbs: Execute and Pocket. Every fix below
  serves those two, not a third system.
- Pillars (owner, 2026-11-29). Every new feature is tested against them:
  - **Autoplay:** the machine runs itself. Reels spin on their own
    cooldown and the enemy acts on its own; the player never has to
    drive the loop.
  - **Educated agency:** few decisions, each with the information to
    make it at a glance. The player can say why they won or lost.
  - **Spectacle resolution:** outcomes play out in the arena (3D hits,
    breaks, popups), not in numbers or the log.

## External review (Codex, 2026-12-13), adopted parts

- Live is the casual build: low decisions, but too much to watch at
  once. Fix attention, not depth: the roll plays itself if ignored
  (Auto-attack), Pocket promises an outcome, one incoming threat at a
  time, bigger peaks for bigger moments.
- Not adopted: a third "Auto" prototype (Auto-attack is a toggle here
  instead), a nudge in Live (would be a third verb), new part
  silhouettes and proportions (owner's design and art call).

## Next build (2026-12-13): reliable promises, readable combat

Goal: combat is fun to watch hands-free and rewarding to interrupt with
one thumb. Prep is the reference for readable consequences; Prep itself
is unchanged.

- **One calculation for every promise.** `actionPlan` in the sim feeds
  the Execute and Pocket buttons, the pocket segments, Auto's choice and
  the deterministic checks (`scripts/check-chimera-reels.mjs`), so the
  HUD always says what a press does right now. A Super is exactly three
  stored copies of the line move plus that move on the line; nothing else
  is ever called a Super. A fired Super gets one caption on its hit
  number and one log entry.
- **Super states in plain words** (over the pocket): "Need 1 Claw",
  "Pocket to charge Claw" (incoming segment in gold), "Claw armed · roll
  Claw" (solid gold segments and a charge bolt on the stack), "Super Claw
  on the line!" (Execute turns gold: "SUPER CLAW · 72 DMG", the stack is
  linked to the button), "Claw lost · 2 needed" (the stack flashes red).
- **Auto shows what it will do:** a white "AUTO IN 0.8s" tab on the
  button it will press, bound to the real timer. Charging (the bar under
  HP fills), spinning (reels move, buttons say "Spinning...") and
  deciding (the tab drains) look different. A manual Execute or Pocket
  acts once and is that roll's action; tapping the reels or burning
  takes the roll over ("YOUR CALL"); Auto resumes on the next roll.
  Turning Auto off cancels its pending press. A first-fight hint ("Auto
  plays each roll for you. Tap Execute or Pocket to take over.") shows
  until the first manual action or the end of the first fight, saved.
- **Damage at a glance:** Execute shows the action ("Claw+ > Head") and
  one outcome line, HP first: "43 HP · 8 blocked · Breaks Head" (Breaks
  only when certain at that moment), "LETHAL" when it ends the fight.
  When the forecast changes while deciding, a cyan note names why ("Foe
  shielded", "Tile lost", "Part broken"). Arithmetic stays in the log.
- **Interrupted sessions:** rewards (gold, streak, level, tile offers,
  part drop) are settled when the fight ends, before Victory shows, and
  the result screen is a save point. Reopening on Victory, loot or
  level-up shows the same choices; nothing pays twice.
- **Layout (portrait, design rows of 844):** enemy status 0-96 (name,
  HP, compact pocket strip, one threat line), arena 96-408, player
  status 408-512 (HP, charge bar, Bank pips, Auto and Yield toggles away
  from the thumb path), reels 512-668 (middle row framed), pocket
  668-732 (stacks with segments), controls 732-844. Tap targets are at
  least 44 px tall. Wide screens do not enlarge the player panel, so the
  arena keeps the height; the stage glow extends into the side space.
- **Feedback:** popups sit above the creature inside the arena, number
  first with one caption ("53 · HEAD BROKEN", "72 · SUPER CLAW");
  minor tags fade sooner; tile losses show on the pocket, not the arena.
  Hit pauses only on Supers, big or weak-spot hits and breaks. Weak-spot
  hits flash gold and snap back further; broken parts arc away from the
  body and bounce; a Super flies its saved tiles into the attacker and
  frames it before the impact. The finisher plays for
  `feel.finisherSec` (tap to skip) and the result panel sits in the
  player panel, off the arena.
- **Stage:** soft light pool, contact shadows that follow each creature
  and shrink when it is airborne, a coloured back rim light.
- **Reduced motion** (title screen toggle, defaults to the OS setting,
  saved): no screen shake, full-screen or light flashes, or camera
  punch-in.
- **Monster as reward:** the loot screen previews a choice first (tap a
  card; the creature turns to show the changed part with a one-time gold
  highlight), then confirms with the wide button. Each card states the
  change in plain words ("Lose flight · Slower · More HP") and the reel
  tiles gained and lost. Accepting plays a short hop and spin.
- Later experiments, tested separately and not built yet: long fights,
  distinct builds, exceptional threats.

## Core loop (first prototype)

1. Pick a starter chimera.
2. Pay an entry bet in gold to enter the next tower floor.
3. Fight one enemy monster. Three reels (move, target, mutator) spin on
   each monster's speed cooldown, the player chooses Execute or Pocket,
   parts break, one side falls or yields.
4. Win: collect the payout, gain a level, choose 1 of 3 new reel tiles.
5. Lose: the run ends.
6. Repeat until gold cannot cover the next floor's entry bet.

Goal: the longest win streak with one monster.

## Monster building

A monster is a body plus parts in slots. Every part adds stats (some
visible, some hidden), reel tiles, and sometimes a passive. Parts also
set the monster's colour and element.

| Slot | Role |
|---|---|
| Body | Base HP and which slots exist |
| Head | Mind, jaw and breath moves |
| Limbs | Melee moves (claws, fists, blades). Wings allow flight and add speed |
| Legs | Speed |
| Skin | Armour type: hide, exoskeleton, shell, scale, fur |
| Aux | Utility or extra weapon: spines, tail hammer, horn, ears |

Rules:

- A slotted part covers and protects the body behind it.
- Some parts are built-in weak points that balance out their power.
- Vestigial limbs give almost nothing and cost almost nothing.
- Weakspot: every part has a weakspot value. The part with the highest
  value is the monster's designated weakspot, and the sum of all values
  is its overall fragility (bonus damage taken).

Starter content: each slot has commons plus 1 rare and 1 epic
placeholder part (owner-approved placeholders, to be redesigned).
Three premade starters plus a 4th "Random" option that rolls random
common parts (tap it again to re-roll).

Soul (owner design): every species has a fixed 7th part, its Soul. It
cannot be swapped, dropped, broken or targeted, and it survives part
swaps. It adds species stats and one innate ability, and lets starters be
balanced without changing the shared parts enemies also roll.

| Soul | Species | Innate ability |
|---|---|---|
| Tailwind | Skyreave | Executing without spending pocket tiles cuts the next cooldown |
| Hoarder | Tuskrel | Pocket refunds more cooldown; supers on a weak spot hit harder |
| Stoneheart | Bulwark | Starts each fight shielded and can hold a bigger shield |
| Adaptive | Random roll | Small attack, defence and speed boost, no ability |
| Wild | Enemies | Nothing |

Numbers live in `tune.json` under `souls`. Shown in the parts viewer
(7th row), on starter cards and as a glowing gem on the model.

Rarity (Common, Rare, Epic) applies to parts and move tiles:

- Rare parts have better stats and more or stronger tiles; Epic parts
  bring a unique move (Gore, Inferno, Quake).
- Rarer parts and tiles never roll before their floor (Rare from floor
  3, Epic from floor 6, in `tune.json`). This gates enemy parts, drops
  and level-up offers.
- Shown as a coloured border (blue rare, gold epic).

Parts viewer: a "Parts" button on the starter, prefight, loot and
level-up screens opens a viewer: the monster turns slowly, tapping a
slot highlights that part in gold and shows its rarity, hit zone,
stats and the tiles it adds.

## Combat

### Format

- 1v1 first. 3v3 (1 forward, 2 reserve) comes later in scope order.
- The player's reels, both pockets and both shields are always on
  screen. The enemy's reels are not shown (owner decision: the player
  cannot act on them); its pocket gets that space instead.

### Strategies

Every monster should support 2 to 3 viable strategies (owner direction):

| Strategy | Play | Enablers |
|---|---|---|
| Rush | Execute every spin, stack Quick, chip and knock out enemy tiles | Speed, Quick tiles, varied moves |
| Charge | Pocket to build triples and supers, stack target tiles on the weakspot | Duplicate-heavy reels, pocket slots, shields |
| Utility (includes Fortress) | Keep a shield up, burn target tiles to strip enemy charge, outlast | Shield tiles, pocket slots |

- Intended counters: Rush beats Charge, Charge beats Utility, Utility
  beats Rush. Not achieved yet: the current balance makes all three
  roughly even; counters are expected to come from part design.
- Starter intent: Skyreave Rush + Utility, Tuskrel Charge + Rush,
  Bulwark Utility + Charge.
- Pocket refunds a little of the next cooldown (`pocket.cooldownRefund`)
  so saving tiles does not cost a whole turn of tempo.
- Floor 1 balance (playtest 2026-11-29): enemy cadence roughly equals
  the player's; no first-floor spike damage (no 100+ one-shot on a
  105 HP starter); the player gets a first turn before the enemy's
  second attack. Reached through floor 1 enemy values in `tune.json`,
  not a hard damage cap, and checked with the strategy bots after
  banking lands (banking removes most of the think-time cost the bots
  model).
- Verified with strategy bots in `scripts/sim-chimera-strategies.ts`.

### Speed and spinning

- Each monster has a speed cooldown set by its speed stat (legs and
  wings). When the cooldown finishes, its reels spin automatically.
- After a spin the player has two buttons: **Execute** or **Pocket**.
  The only other combat input is tapping pocketed tiles to Burn them.
- There is no decision timer and the fight does not pause. The
  cooldown keeps counting at full rate while the player decides.
  Each completed cooldown banks one roll (`bank.maxRolls` in
  `tune.json`, default 3); a banked roll beyond the cap is lost.
  Deciding consumes one banked roll at a time: after Execute or
  Pocket, the next banked roll slides in with a quick reel-stop
  animation. `decideCooldownRate` is removed.
- The enemy acts on its own cooldown in real time. Enemy damage
  does not wait. Banking fixes lost turns, not lost HP: dawdling
  still costs health, the player is never robbed of an action.
- Rejected: making a ready turn wait for the player. That is the
  Prep direction. No line lock is needed: with banking the grid only
  changes after the player decides, so a tap always lands on the row
  the player saw.
- **Auto-attack** (2026-12-13, replaces the proposed "full bank plays
  itself"): a landed roll the player leaves alone plays itself after
  `auto.decideSec` (1.6 s): Execute if the line attacks, otherwise
  Pocket. A countdown tab on the button it will press counts down.
  Burning, or tapping the reels, hands that roll to the player (Auto
  resumes next roll). An AUTO toggle beside Yield turns it off
  (keyboard O); the choice is saved, on by default. Passive play is
  roughly the Rush strategy; choosing Pocket and Burn at the right
  moment is the active edge.
- The bank is shown as three large pips with "N rolls ready".

### The three reels

3 reels, each showing 3 rows, so 9 tiles are visible per spin. Each reel
answers one question.

| Reel | Question | Tiles | Where its tiles come from |
|---|---|---|---|
| Move | What you do | Claw, Bite, Slam, Breath (attacks only) | Your own parts |
| Target | Where it lands | Head, Limbs, Legs, Aux, Body | The enemy's remaining parts |
| Mutator | How it is modified | Power+, Quick, Shield, blank | Your own parts |

- The middle row is the **line**: move + target + mutator is the action.
- Target reel: each unbroken enemy part adds tiles for its zone, plus a
  few Body tiles so the reel is never empty **(proposed)**. When an enemy
  part breaks, its tiles leave the target reel. A flying enemy has no
  Legs tiles. The enemy weakspot's tile is highlighted.
- Reel length and blanks:
  - Move reel never has filler blanks: if your parts give too few moves,
    your own moves repeat to fill it.
  - Target reel is padded with Body tiles.
  - Mutator reel is padded with blanks ("no modifier").
  - Intensity: your move reel gains 1 blank per 2 of your parts
    destroyed, and your target reel gains 1 blank per 2 enemy parts
    destroyed **(Claude's reading of the owner's rule)**.
  - Reels are rebuilt from the current parts at every spin.
- Tiles show an icon plus a small text label. Labels may be dropped
  later once the icon set is learned. Icons are placeholder shapes drawn
  in code until the owner supplies art.

### Tile readability (2026-11-29)

- The middle row is the hero: large, centred, high contrast. The
  other two rows are context: dimmed, but full size, because those six
  tiles are exactly what Pocket stores.
- Each row reads as a sentence, left to right: move icon, target
  icon, mutator icon. Icons first.
- Column colour is fixed: WHAT one colour, WHERE a second, HOW a
  third, as a tint on the column background and header. Tiles keep
  their own colours (move tiles by damage type), because damage type
  matters against armour.
- Duplicate tile (one already held in pocket): glow plus "x2" badge.
- Target tile on the enemy weakspot: cracked outline.
- Damage badge on the middle row itself (for example "34 > Head"),
  not only on the Execute button (see Decision info).
- Broken part tiles: grey with a crack overlay, unmistakable; the
  matching target tiles grey out too.
- Cooldown ring or bar per monster: time to its next spin. Banked
  roll count shown next to the player's spin meter.

### Execute

- Fires the line action.
- Pocketed tiles that duplicate a line tile are consumed to power it up,
  on all three reels:
  - **Move duplicates**: 1 boosted, 2 stronger, 3 super. Supers come
    from the move reel only.
  - **Target duplicates**: extra damage to that part (small, capped).
  - **Mutator duplicates**: stack the mutator (small, capped).
- Tiles only power up spins after the one they were pocketed on.
- Aim readout: once the player's reels land, the part the line target
  will hit is outlined cyan on the enemy model, and the enemy panel shows
  its name, part HP and the outcome ("BREAKS, drops N", "knocks out 1
  tile", "shield takes it"). Enemy pocket stacks holding tiles from that
  part are outlined, with a count of tiles at risk.
- Damage preview: when the line move deals damage, the Execute button
  shows the exact final damage and target before the player commits
  (for example "Bite > HEAD 34, weak spot").

### Pocket

- Stores the 6 tiles that are not on the line. The line action does not
  fire this spin.
- The pocket keeps itself sorted by type: moves, then targets, then
  mutators, with identical tiles side by side. Tiles slide to their new
  place when the order changes.
- Held target tiles reduce damage taken on your own matching part by a
  percentage per tile (capped). This is the only passive effect of held
  tiles.
- The pocket holds **tile types in stacks**: default 6 type slots, each
  stacking up to 3 identical tiles (`tune.json`). Parts can add type
  slots (Pouch and Ember heart +1). Some parts start the fight with
  tiles already pocketed.
- Overflow: tiles already held are never pushed out. New tiles join
  their stack if it has room, or take a free type slot; anything else is
  discarded. Duplicates of held tiles are stored first, then move,
  target and mutator tiles. The Pocket button shows "store N / lose N".

### Execute vs Pocket: decision info (2026-11-29)

Superseded in part by "Next build (2026-12-13)": the middle-row badges
and the "SUPER READY" Pocket pitch are gone (the Pocket wording promised
a Super that only Executing a matching roll later could deliver); one
damage summary now lives on Execute, and Super progress on the pocket.

Goal: the call is makeable in under a second, looking at one place:
the middle row with its damage badge and pocket badge. All of this
is visible on or next to the middle row.

The middle row carries at most two badges, to keep the screen calm
(owner feedback: too much on screen):

- **Execute badge:** damage that reaches HP and the target part
  ("34 > Head"), counting the enemy shield ("12 > Head, 22 shield";
  "SHIELDED" when nothing gets through), weak-spot hits highlighted,
  and LETHAL when it would knock the enemy out.
- **Pocket badge,** only when it matters: "POCKET: SUPER READY" when
  pocketing completes a move stack of 3, "POCKET: POWER x2" when it
  stores a duplicate of a held tile. A tile that completes a super
  must look exciting, not like passing.
- **Pocket button** states the outcome, not the inventory: "SUPER BITE
  READY", "1 MORE = SUPER BITE", "POWER UP x2", else "save N tiles"
  (plus "lose N" when tiles would be discarded).
- **One incoming threat** (from Prep's interruption idea, kept to one
  readable call): when the enemy pocket holds 2 or more of one move
  (a super in the making; never on floor 1, where enemies cannot build
  supers), the arena shows "DANGER! SUPER BITE CHARGING" and "Hit its
  Maw head to break it up". When the line hits that part, the hint
  becomes "EXECUTE NOW TO INTERRUPT!" and Execute turns gold. Knocking
  tiles out of that stack pops "INTERRUPTED!".
- Pocket cue: when a duplicate appears, the Pocket button pulses and
  the duplicate tile glows.
- Banked rolls count next to the spin meter: 3 banked means pocketing
  is cheap, 0 banked means the next grid is still spinning in.
- Cut (owner-approved): per-move super proximity (the pocket stack
  count already shows it) and own part HP (a different decision).

### Burn

- Between a spin landing and the Execute or Pocket choice, the player
  may tap a group of identical pocketed tiles to burn them (up to 3).
- Burned move tiles fire on their own at the **current line target**:
  1 tile weak, 2 normal, 3 strong, never the super. Each burnable move
  tile shows its exact damage.
- Burned target tiles deal 1, 2 or 3 flat damage (for 1, 2 or 3 tiles)
  to the enemy part named on the tile, to break up its charge. Shields
  soak it like any hit; if damage reaches HP it knocks out a tile from
  that part, and it counts towards breaking the part.
- Burned Shield tiles grant shield points at once. Burned Quick tiles cut
  the next cooldown. Burned Power+ tiles are simply discarded to free
  space **(proposed)**.
- Burning does not use up the turn. The player still chooses Execute or
  Pocket afterwards. Time spent burning counts as deciding.

### Quick

- Quick cuts the next cooldown, scaling with how many are stacked (line
  tile plus pocketed duplicates): 1 Quick 50%, 2 Quicks 100% (the next
  spin starts at once), 3 Quicks 200% (the next two spins start at once,
  a double move). Values in `tune.json`. Burning Quick tiles uses the
  same table. This is the rapid-offence strategy (Skyreave).
- The Execute button names the Quick effect before the player commits.

### Shields

- Shield is a mutator tile. Executing with Shield on the line fires the
  attack **and** grants shield points, so defending never costs a turn.
- Shield points absorb damage before HP. They stack across Executes and
  last until broken, capped at a share of max HP (`tune.json`, default
  50%).
- Parts add Shield tiles to the mutator reel, and some parts raise how
  much each Shield tile gives (for example Shell more, Fur less).
- Shown as a pale segment on the HP bar and a bubble on the 3D monster.

### Hits, drops and part breaks

- Every hit lands on the part named by the line target tile.
- Damage goes to shield points first, then HP. Shields protect parts
  too: only the damage that gets past the shield counts towards the hit
  part's break threshold.
- **Pocket drop**: if any damage reaches HP, 1 pocketed move tile that
  came from the hit part falls out. If the shield absorbs the whole hit,
  nothing drops ("shield up = pocket safe").
- Each part has a break threshold: a percentage of body HP, adjusted by
  armour type.
- When a part breaks: its tiles leave its owner's reels, every pocketed
  tile from that part drops, the matching target tiles leave the
  attacker's target reel, and a result the owner is deciding on is
  cancelled. The part visibly comes off the 3D model.
- Weakspot: the part with the highest weak value takes extra damage.
  Total weak value adds hidden fragility (not shown on the HUD).
- Feedback is in the arena, not only the log: floating damage
  numbers, and a one-line reason on the spot when a hit is shielded,
  resisted or lands on the weak spot (fizzle exists only in Prep).

### Damage types

The full set: slash, crush, pierce, exotherm, endotherm, corrosion,
electron, bio, psychic, gravity, time, wave.

First prototype uses 4 **(proposed)**: slash, crush, pierce, exotherm.
Resistances are a table of damage type x armour type in `tune.json`. The
HUD only says "RESISTED" or "EFFECTIVE", never the numbers.

### Removed in the 3-reel redesign

Cut to keep combat readable: off-line tile effects, passive attack,
defence and speed buffs from held tiles, the Guard move and the
Attack/Defend/Brains stances, Jam and Snatch, High/Low/Back attack
directions, and the fragility readout.

### Battle log

After a fight, a "Battle log" button on the result and game-over screens
opens a paged list of every Execute and Burn from both sides: time, who,
the tile, move > target + mutator, and the outcome (damage, shield
absorbed, weak spot, resisted or effective, part broken, tile knocked
out, shield gained, Quick effect, or a miss). A summary line per side
shows total damage, breaks and supers.

### Yield

A losing player can yield before the final hit. Yield ends the fight as
a loss but keeps the monster. Taking the final hit means the monster is
lost for good (ends the run).

Yield is a small button in the player panel, outside the two combat
buttons, and needs a second tap within 2 seconds to confirm. After a
yield the player retries the same floor if gold covers the bet.

## Run and progression

- Each floor has an entry bet. Winning pays out more than the bet.
- Each win gives one level. Each level offers a choice of 3 tiles,
  rolled from a pool that gets stronger with level. No manual reel
  editing outside these choices.
- Game over when gold cannot cover the next entry bet.
- Defeated enemies drop a part that can replace one of yours (later in
  scope order). The loot screen shows your monster already wearing the
  dropped part, so the transformation is the reward.
- Defeat screen states plainly what was lost (gold, monster) and
  what happens next.

## Title screen and saving

- 3D title screen: "WOW! REEL CHIMERAS!" in chunky toon voxel letters
  (a built-in 5x7 pixel font, no font file), the three starters on a
  turntable stage, and three spinning slot drums.
- Tap to start a new run, or to continue a saved run (the title shows
  the monster, floor and gold). "New run" replaces a save and needs a
  second tap.
- The title screen labels the build ("Chimeras!" vs "Prep") so the
  two versions are distinguishable at a glance.
- Fullscreen on phones: the first tap on a touch device asks for
  fullscreen (browsers require a user gesture); the title screen has a
  Fullscreen toggle where the browser supports it. iPhone Safari has no
  fullscreen API for pages, so the page carries home-screen meta tags and
  a manifest: "Add to Home Screen" launches it full screen. If fullscreen
  is refused, play continues in the browser window.
- The run is saved in localStorage (`chimera-reels:save:v1`, one JSON
  blob) whenever the screen changes, at safe points only: prefight,
  result, loot and level-up. Rewards are settled before the result
  shows, so reopening there cannot pay twice or reroll them. Quitting
  mid-fight resumes at that floor's prefight with the gold from before
  the entry bet. Game over clears the run and keeps the best streak.
  The same blob keeps the Auto, reduced-motion and hint settings.

## Presentation

- Three.js scene, portrait. One monster in front of each side, reels in
  the lower half of the screen.
- Placeholder first: monsters are built from primitives (box body, sphere
  head, cylinder limbs, flat wings, coloured by part). Each part is its
  own mesh, so hitzones and breaks are visible.
- Placeholder art follows the Kimberly Tank Study workflow (owner
  request): cel-shaded toon materials, inverted-hull outlines, chamfered
  primitives, damped springs for secondary motion, toon smoke puffs. All
  generated in code; no art files.
- Animation is simple procedural motion on those primitives (lunge,
  recoil, hop, flinch, wing flap, hover). No skeletal animation yet.
- The slots must feel juicy (owner request): blurred spins with ticks,
  landing overshoot and thunk, a slowed tease when a super is about to
  land, tiles flying between reels and pocket, sparks, hit-stop, screen
  shake and flash on supers, coin shower on payouts. Sounds are
  synthesised placeholders.
- Attack effects in 3D on the receiver (attacker just lunges): Bite is
  two rows of fang cones snapping shut, Claw and Rend are glowing
  slash streaks, Slam a shockwave ring, Quake a ground ring with rock
  spikes, Gore a horn thrust, Breath and Inferno a stream of fire from
  the attacker's head. Supers play them bigger, burns smaller.
- Bigger moments look bigger (2026-12-13): damage numbers grow with
  the hit (a 100 hit is about twice the size of a 10); very big hits
  add a spark burst and shake; supers punch the camera in; broken
  parts launch off and bounce (`feel.breakLaunch`, `feel.breakLifeSec`);
  a knock-out bursts the loser into all its parts.
- UI is drawn inside the WebGL canvas, not as DOM overlay.
- Responsive layout (owner request): the canvas fills the whole screen
  on any phone shape. The HUD is designed at 390 x 844 in three bands
  (enemy panel, middle, player panel); the panels pin to the top and
  bottom, the middle band centres in the gap, and panel backgrounds and
  the 3D arena span the full width. Tall phones (20:9, 21:9) give the
  extra height to the arena; short or wide screens (16:9, iPhone SE,
  foldable inner screens, landscape) centre the HUD column and widen the
  arena. The arena camera re-frames to the gap between the panels and
  always keeps both monsters in view.
- On short screens the player panel (buttons, reels, pocket) gets its own
  larger scale, up to the screen width and at most 1.3 times the rest of
  the HUD, while keeping at least 24% of the screen height for the arena.

## Stack

- Engine: Three.js (approved for 3D prototypes repo-wide), `three`
  pinned to 0.187.0.
- TypeScript (strict), Vite, Tweakpane, Playwright, as elsewhere.
- All repo rules still apply in Three.js form: intent layer for input,
  `tune.json` plus Tweakpane on `?debug=1` with copy-to-clipboard,
  version stamp top-left, devicePixelRatio capped through
  `renderer.setPixelRatio`, playable on phone, never block the player.
- Hosting: static site on GitHub Pages, built and deployed by the
  existing `.github/workflows/deploy.yml` alongside the hub. The version
  counter is bumped by that workflow.

## Scope order

1. Three.js scene in portrait, two placeholder monsters, touch and mouse
   input through intents, version stamp, debug panel.
2. Speed cooldowns, auto spin, the 2x3 reels, Execute and Pocket,
   pocket buffs and power-ups, Burn, RPS stances, HP, win and loss.
3. Parts give stats and tiles. Starter parts and 3 starter chimeras.
4. Attack directions, hitzones, part breaks, flight.
5. Armour types, the 4 damage types, weakspot and fragility.
6. Tower run: entry bet, payout, level-up tile choice, game over, yield.
7. 3v3: reserves, swapping (costs a command), AoE split 50% forward and
   25% to each reserve.
8. Enemy part drops and part replacement.
9. 3-reel redesign (move, target, mutator), shields, pocket drops on
   hit, damage preview, icon tiles. Replaces the 2-reel combat built in
   steps 2, 4 and 5.
10. Parts viewer, random-roll starter, rarity with floor gating and
    placeholder rare and epic parts, reel blank rules.
11. Slot-first fixes (2026-11-29): banked rolls, tile readability,
    Execute vs Pocket decision info, Floor 1 balance, in-arena
    feedback, defeat screen, title build label.
12. Review pass (2026-12-13): Auto-attack toggle, outcome-first Pocket,
    larger bank, one incoming threat with interruption, spectacle tiers,
    loot transformation preview.
13. Next build (2026-12-13): one action plan for every promise, Super
    states, Auto countdown tab and take-over, damage outcome line,
    reward-safe saves, portrait re-layout, stage lighting, reduced
    motion, loot preview and confirm.

Feel (spin timing, hit stops, recoil, break effects) is tuned before any
later step is added.

## Out of scope

PvP and networking, breeding and part transfer between monsters, genes,
DNA values, mutator genes, training points and caps, blue and red exp,
breeder economy, eggs and pulls, betting between players, tournaments,
clans, spectating features, seasons, cyborg parts, real-money anything,
skeletal animation, training mini-games, final art, the 8 damage types
not listed above.

## Success test

Watching both reels land and seeing a part break feels exciting, and
choosing Execute or Pocket feels like a real decision rather than a
coin flip.
