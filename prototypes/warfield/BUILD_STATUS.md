## Current milestone

Scope step 3 (BRIEF.md v5/v6), first part: destructible environment and a level design pass on
all 8 districts, vehicle perks and alternate shapes, and XP progression that unlocks them. Commanders
(added to step 3 in BRIEF.md v6) are not built yet; they are the next step. Builds on the art, VFX,
audio and UI pass (PR #681). Not yet playtested by a person.

Brief history kept from the owner's notes:
- BRIEF.md v5 (3 Dec 2026): bots fill empty vehicle seats, sides named Cobalt Vanguard (west) vs
  Crimson Sentinel (east), step 3 defined (more maps, vehicle perks, alt skins; transport stays
  cut), collapse model written into the brief, ticket bleed stays tuning, hub links the itch page.
- BRIEF.md v6 (3 Dec 2026): commanders: 8 to start, free pick, one active and one passive each, 2D
  portraits (placeholders first).

## What was implemented

- Step 3 decisions, from questions in chat on 3 Dec 2026:
  - "More maps" = the same 8 districts with more fidelity and level design, plus a destructible
    environment.
  - Progression = XP and levels.
  - Perks = sidegrades, one slot per vehicle.
  - Alt skins = shape changes; the team colour stays.
- Destructible props (`sim/map.ts`, `sim/world.ts`, `sim/nav.ts`), in four kinds:
  - Walls and sandbags stop vehicles and shots, give infantry cover (less damage taken), and can
    be shot down.
  - Cars are crushed by ground vehicles, which lose a little speed doing it, and stop shots.
  - Fences are crushed and let shots through.
  - Props never block line of sight (troops see over them).
  - Fallen props leave low rubble on their own footprint and never spill into the street.
  - Nav lanes update in batches (`props.navRebuildSec`) rather than per prop.
- Level design pass, every district:
  - All districts:
    - Every capture point has corner cover (four L pieces, 9.5 m out) with open approaches on
      all four sides.
    - Both sides of border point C are covered.
    - Cars are parked along the streets.
  - Harbor: quay barriers, fuel trucks by the cranes, a mesh fence along the container yard.
  - Industrial: walled factory yards with gates on every side, trucks.
  - Old Town: stone half-wall chicanes narrowing the alleys, stone cover at the points.
  - Downtown: dense parked cars, concrete checkpoints.
  - Civic Plaza: a grid of planters across the square.
  - Riverside: sandbagged bridgeheads on both banks.
  - Suburbs: picket fences and hedges around the gardens, with gaps.
  - Airfield: earth revetments, fuel trucks, a perimeter mesh fence with gaps, sandbags at the
    tower.
- Graphics:
  - `src/render/props.ts`: an instanced model per prop look, about a dozen looks across the four
    kinds:
    - Concrete, stone, planter and revetment walls.
    - Sandbag rows.
    - Sedans, trucks and fuel trucks in varied colours.
    - Picket, hedge and mesh fences.
  - Props darken when hit, squash into wrecks or rubble when destroyed, with a debris and dust
    pop, and make their own sounds (metal crunch, wood snap, thud).
  - Rooftop AC units and water tanks on taller buildings, which fall with the rubble.
  - The minimap shows walls and sandbags.
- Perks (`tune.json` `perks`, `sim/tune.ts`): 3 per vehicle, one slot. Each trades one stat
  against another (for example Reactive Armour: +20% armour, -12% speed). They are applied when
  the vehicle spawns.
- Shapes (`src/render/models.ts`): 2 alternates per vehicle, team colours kept, looks only (the
  sim body is the same):
  - Tank: Bulwark (squat, armour skirts, short gun), Lancer (long, low, very long gun).
  - APC: Tracked IFV, Strider (6 big wheels, raised).
  - Heli: Viper (slim tandem gunship), Hornet (stubby, twin tails, stacked rotor).
  - AA: Quad Gun, Skyguard (missile boxes, tall dish).
  - Bots run random perks and shapes, so every look shows up in the war.
- Progression (`src/progress.ts`), stored in `warfield:save:v1`, per browser:
  - XP sources:
    - Your vehicle kills.
    - Your infantry kills.
    - Captures while your vehicle is on the point.
    - The round result (a win, or a smaller amount for a loss).
  - Levels 1 to 21. Each level from 2 unlocks one perk or shape, cycling through the vehicles.
  - HUD:
    - Level and XP bar under the campaign strip.
    - "+XP" toasts and level-up toasts naming the unlock.
    - XP earned shown on the round-over banner.
- Loadout screen: menu row "Loadout", the L key, or the button on the death screen. It has:
  - Vehicle tabs.
  - The perk slot, showing each perk's trade.
  - Shape buttons. Locked picks show the level that unlocks them.
  - Picks are saved per vehicle and used from your next deploy. The death screen shows your
    current perk and shape. Play continues underneath.
- Protocol v3:
  - Vehicles carry a perk and shape byte.
  - Hp is sent as a fraction of the perk-adjusted max.
  - The loadout rides on the connect URL, so your first vehicle already has it. Later changes
    are sent as a choice message.
- Tests:
  - `scripts/test-warfield-sim.mjs`, 7 new tests (16 in all):
    - Props in every district, clear of the points.
    - Crushing, wall collision, cover and lane rebuild.
    - Shots and line of sight.
    - Perks are sidegrades, and the loadout reaches the vehicle and the wire.
    - Choice validation.
    - The XP curve and unlock re-checks.
    - XP from events.
  - `scripts/test-warfield-controls.mjs`: a new loadout check. Locked picks stay locked; unlocked
    picks persist and reach the deployed vehicle.
  - The drive and phone-tap checks were made robust to busy wars.

## Key technical decisions

- Props are buildings with a `kind`, so damage, collapse events, the wire format and map resets
  needed no new message types. Rubble rules differ by kind.
- Props are thinner than a nav cell, so they mark every cell they touch. Otherwise the flow field
  would lead troops and bots into fences. Gates and lanes are at least 8 m wide so this cannot seal
  a route, and the sim test checks every front's map stays reachable from both bases.
- Spawn ring at a held point tightened from 3-8 m to 3-5.5 m, so vehicles never spawn inside the
  point cover.
- XP is computed in the client from world events everyone receives. No accounts (out of scope),
  so the server trusts the loadout the client sends. Perks are sidegrades, so a forged unlock buys
  a trade-off, not an edge.
- Starting values (mine, not human-tuned):
  - Prop hp: wall 260, sandbag 360, car 90, fence 30.
  - Crush slowdown 0.75.
  - Nav batch 0.5 s.
  - All perk multipliers.
  - XP: kill 100, infantry 10, capture 150, win 300, loss 100.
  - Level cost: 400 + 150 per level.
- Performance:
  - Sim tick 0.37-0.44 ms (was 0.18 ms; the props roughly double the static geometry).
  - Busy desktop frames on High: about 165-320 draw calls (was about 170).
  - Low: about 77-95 draw calls.

## Open questions

- BRIEF.md may need updating to record the step 3 answers given in chat:
  - "more maps" means the same 8 districts improved, with destructible props;
  - progression is XP and levels in the browser;
  - perks are sidegrades with one slot per vehicle;
  - alt skins are shape changes in team colours.
- Commanders (BRIEF.md v6) refer to systems the game does not have yet:
  - Ghost's spotting pulse and longer vision range: there is no fog of war or vision limit.
  - Flak's lock-on missiles and Ace's flares: no weapon locks on today.
  - The ability button on phones: a new touch button is needed.
  - BRIEF.md may need lines on these before commanders are built.
- Extract the toon kit into a shared package (Chimera Reels and Warfield carry variants of it)?
- Recorded sound packs (CC0, via R2) instead of synthesis?
- Ticket bleed, fx, audio, prop, perk and XP values are my starting placeholders.

## Known issues

- No client-side prediction for your own vehicle online: input lag is about 110 ms plus the round
  trip.
- Unlocks are per browser and trusted by the server (by design, see above).
- Verified with Playwright and a software renderer, offline and against `wrangler dev`. Not yet on
  a real phone's GPU. The props add draw calls on High; Low has no shadows.
- The point cover can stop a vehicle that drives into a corner; players steer around it (the lanes
  are 13 m wide).
- The kill feed names the killer's vehicle only if it is still alive at the time.
- A Durable Object restart loses the round in progress (the campaign is kept). A 33rd player falls
  back to the offline war. Debug panel edits change only the offline war.

## Next proposed step

- Playtest on phones and desktop (props, cover, perks, loadout screen, XP pace).
- Commanders (BRIEF.md v6), once the open questions above are settled:
  - Pick screen with placeholder portraits.
  - One active ability on the secondary intent (a touch button on phones).
  - One passive each.
  - Tuning values in tune.json.
- Own-vehicle prediction online.
