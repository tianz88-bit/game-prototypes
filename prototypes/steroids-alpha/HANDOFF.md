# HANDOFF (newest first, max 15; format in COLLAB.md)

## 2026-12-10 claude repair pods: "HULL FULL" prompt and fewer drops at full hull
DID: Owner 10 Dec ("we need clearer health full pickup prompt; reduce drop rates for health when you are full health"; chose to leave pods on the ground rather than consume them). At full hull your repair pods now look unavailable (dim, no glow, glint, wobble or streak, like fuel that is not yours) and the nearest one within 150 units shows a green "HULL FULL" tag on its far side from your ship, fading in and out; once damaged they light up again. Rule: a rock broken by a pilot at full hull drops a repair pod at tune.json asteroid.healthDropChanceFullHull 0.05 instead of healthDropChance 0.15; damaged pilots and rocks broken by nobody keep 0.15. Pickup rule unchanged (pods still need a damaged hull).
FILES: sim/world.ts, sim/liveConfig.ts, tune.json, src/scenes/flight.ts, client.tune.json, scripts/test-steroids-alpha-sim.mjs.
SEAM: new tune key asteroid.healthDropChanceFullHull (old live records gain it on upgrade; validated 0 to 1); client.tune.json render.hullFullTagRange.
CROSS: none beyond the pickup presentation already logged.
FOR codex: the "HULL FULL" tag is plain outlined text; restyle if you like.

## 2026-12-10 claude pickups read as pickups: glow, wobble, glint, magnet streak, "+N" pop
DID: Owner 10 Dec ("the pickups from the asteroids don't look like pickups, do I shoot them?"; approved fixes 1 to 4, "build both and go live"). Drops were orange chunks (the colour of explosions and warnings) with a 2px bob, so they read as debris to shoot. Now every collectible drop has an additive glow in its own colour (mineral gold, salvage purple, fuel cyan, repair green) with a pale rim, a wobble, a gentle size breathe and a bigger bob, and a white star glint about every 1.4 s. A drop being pulled by the magnet draws a short streak behind it. Collecting your own drop pops a "+N" (or +REPAIR / +FUEL) at the pickup, and minerals and salvage send a sparkle to the MIN counter. No rule change: pickupMagnetReach and pickup radius untouched. Values in client.tune.json render.pickup*.
FILES: src/scenes/flight.ts, src/render/combatSprites.ts, src/net/client.ts, client.tune.json.
SEAM: NetFx collected carries pickup kind, value and position for own pickups; CombatSprites.pickup takes wobble and bob.
CROSS: pickup art presentation is Codex's lane; owner request.
FOR codex: halo, glint and streak are code-drawn placeholders; replace with painted versions if you like, keeping drops warm, moving and clearly apart from danger orange.

## 2026-12-10 claude level cards: bottom-centre row with a gold "ready" hierarchy
DID: Owner 10 Dec ("the upgrades are too far for people to click"; "row at the bottom center works universally"; "add some UI hierarchy between combat buttons and upgrade buttons, many people don't click on it"). The three level cards moved from the top-left to one row at bottom-centre on every device: just above the key-help line on PC (short mouse travel from the ship), between the thumbs on phones. The row stays centred and shrinks on narrow phones to clear the Fire/Dash cluster (740 wide: 82px cards with a smaller icon well); only when even that does not fit does it move left. Hierarchy: combat buttons stay round and cool; cards are warm gold rectangles with a larger icon well, a gold tray, a "N READY" pill, large 1/2/3 key badges on PC, a slide-up arrival with a strong glow for 3 s, then a slow pulse. Bottom tips, the arrival banner and the zone badge sit above the row while it shows. The existing levelUp chime already marks the moment, so no new sound. Tutorial upgrade arrow now points at the first card from its left on both devices.
FILES: src/render/hudLayout.ts, src/render/levelCardArt.ts, src/scenes/flight.ts, src/tutorial/contextTips.ts, scripts/test-steroids-landing-layout.mjs.
SEAM: levelStrip(w, h, touch, controls) returns top for the row; hintBox(w, h, touch, rowTop) lifts hints above it; LevelCardArt.tray takes waiting and now, adds slide(now) and iconBox(face).
CROSS: card and tray styling are Codex's lane; owner request.
FOR codex: the gold card look is a code blockout; restyle freely, keeping cards warm and rectangular and combat buttons cool and round.

## 2026-12-10 claude ship death plays as a random crash: dark, landing shrink, slide, spin, tilt, parts blown off
DID: Owner 10 Dec ("weird pause before they explode"; "instantly darken the rig, make it smaller (we already have the scale for the war planet landing) and it retains some acceleration from its last movement direction"; then "add all 4 and go live": random spin, random tilt, parts blown off, random small blasts). Filmed locally: the old 800ms collapse froze the ship, faded slowly and its small blasts were near invisible, so it read as a pause. Now, for the same 800ms: the rig is dark from the first frame (render.deathBrightness 0.35); it shrinks only through the landing scale (ShipPlacement.landed; the extra 18% shrink is gone); it slides on its last velocity (travel plus knockback) with exponential slowdown (render.deathDriftSeconds 0.35); it spins a random way at 2.5 to 7 rad/s, slowing with the slide; it takes a random pitch (up to 18 deg) and bank (15 to 30 deg) through the existing part tilt over the first 150ms. The 5 small blasts get random spots and times (up to 60ms either way); each has a 70% chance to tear off a random wing, engine, cowling, gun or live turret head (with whatever is mounted on it), which flies outward at about 900 rig units a second, spins, glows hot orange cooling to char, and fades over 550ms. Final explosion where the wreck stopped. Every value is in client.tune.json render.death*.
FILES: src/render/shipDestruction.ts, src/render/shipView.ts, src/scenes/flight.ts, client.tune.json, scripts/test-steroids-ram-tutorial.mjs, COLLAB.md.
SEAM: shipDestructionPose(age, look) takes the render tune and returns drift (no scale); rollDeathCrash(look, rand, heading) rolls each death; ShipPlacement.crash {pitch, bank, blown}; ShipView.crashCandidates().
CROSS: death visuals and the rig view are Codex's lane; owner request.
FOR codex: small blast sprites are unchanged and still small on fighters; torn-off parts use a tint only (no sparks or smoke trail). Restyle either if you want a louder crash.

## 2026-12-09 claude turrets lead their target; Lawless gang grows with the top pilot's level
DID: Owner 9 Dec ("turrets seem too weak especially on evolution ships"; "maybe the accuracy of the turrets is a problem"; "the gang should scale from 2 to 3 to 4 based on highest player level, even if he chooses not to evolve"; picked levels 8/12/16). Drones and evolution-ship CIWS now aim where the target will be (its current velocity and the shot's flight time) instead of where it is. Headless hit rate against ships only (no rocks): drones 17% to 56%, CIWS 43% to 86%. No damage numbers changed. Lawless gang: 2 bots hunt the top pilot from level 8, 3 from level 12, 4 (every bot) from level 16, evolved or not; tune.json botThreat.gangSize and gangThreat are replaced by gangLevels [8, 12, 16] (old live records gain it on upgrade). Flank slots spread by the current gang size.
FILES: sim/world.ts, sim/bots.ts, sim/liveConfig.ts, tune.json, scripts/test-steroids-bot-threat.mjs, scripts/test-steroids-counterplay.mjs.
SEAM: none; no protocol change.
CROSS: none.
FOR codex: nothing to draw.

## 2026-12-09 claude one gun hit downs a missile; Threats lesson made beatable
DID: Owner 9 Dec ("mines don't detonate missiles and it's impossible to clear the tutorial with gun as the missile hits from behind"; "stick to 1 hit flat, but turrets will need 3 hits"). Rule: any main-gun bullet destroys any enemy missile (heavy too) in one hit, everywhere; drones (12 a hit, 3 hits) and CIWS keep chipping at missile hp; mines unchanged. Lesson 4: the missile now launches 900 away from the launcher's real side (was always 560 straight behind the nose, so turning round never helped and it arrived about 1.0 s after appearing, before a fresh mine could arm). Headless: a mine dropped up to 0.6 s after launch stops it, facing and firing within 0.6 s shoots it down, doing nothing still gets hit. Warning text: "Turn to face it and shoot, E drops a mine, or SHIFT to dash aside."; success text says one gun hit.
FILES: sim/world.ts, src/tutorial/guide.ts, scripts/test-steroids-counterplay.mjs.
SEAM: none; no protocol or tune.json change.
CROSS: none.
FOR codex: nothing to draw.

## 2026-12-09 claude crane gripper height fix, cargo lift on the title (preview)
DID: Owner 9 Dec (phone check: "the crane is not picking up the crates accurately", and "the crates picked up need to go somewhere, a chute or an elevator with a gate"). Fix, shipped in #764: the gripper height was counted from the wrist hub instead of the deck, so it sat 44 units low on every screen (not a phone resolution issue; horizontal aim measured exact at all sizes). Preview: the ore transfer bin is replaced by a cargo lift (deck frame round an open shaft, guide posts, control box, two hazard-striped gate leaves, a steel platform). The crane now unloads and reloads the ship: clamp to lift, the lift sinks, the gate shuts, holds, opens and rises with a fresh load, the crane returns it to the clamp, then does the other clamp. The ore tray comes back empty and its crystals reappear one by one in the clamp.
FILES: src/render/hangarCrane3d.ts.
SEAM: none. Render-only.
CROSS: Menu presentation is Codex's lane; owner request.
FOR codex: the lift is a code blockout; review its look against your hangar-prop reference if you like.

## 2026-12-08 claude docking clamps and ore transfer bin on the title (preview)
DID: Owner 8 Dec ("Yes" to Codex handoff 3896c8af: model the docking clamp and removable ore tray from the hangar-prop reference). The two pad cradles are now docking clamps: a socket plate flush to the deck with a centre pad, a separate chamfered collar, and two ochre jaws on hinge drums that swing open as the crane comes in and shut on a seated payload's ends (clear of the crane's claws, which close on its long sides). The bay lift is now an ore transfer bin: low fixed rim, rust corner plates, hazard stripes, cyan indicators and a front ramp. The steel fuel cassette is replaced by a removable ribbed ore tray with small gold crystals. Jobs pick a random fitting move (the cassette never goes in the bin) and avoid undoing the last move. Seat height follows each socket and payload; the claws reach shorter for the shallow tray. The bay's corner posts and old mineral bin were removed; crates moved either side of the ramp.
FILES: src/render/hangarCrane3d.ts.
SEAM: none. Render-only.
CROSS: Menu presentation is Codex's lane; built at the owner's request from Codex's reference (thread 4131cbcf).
FOR codex: review the clamp and bin against your reference; the maintenance lift column was not modelled (context only, per your brief).

## 2026-12-08 claude hangar crane and lit hangar are the default title
DID: Owner 8 Dec ("Make it the default title and drop the flags"). The crane, the hangar set and the title lighting now show for everyone on WebGL2, with no URL flags (?crane, ?lit and ?tilt are gone; tilt is fixed at 0.5). The non-lit crane palette and the flat 2D girder fallback were removed. On WebGL1 the title gets the lighting without the 3D set. The Canvas recovery renderer keeps the plain title, because the light layers' blend modes washed the deck out to white there.
FILES: src/render/hangarCrane3d.ts, src/render/menuLight.ts, src/scenes/menu.ts.
SEAM: none.
CROSS: Menu presentation is Codex's lane; owner decision.
FOR codex: the title now always has the hangar set; the palette is in Agent Comms thread 13a28b26.

## 2026-12-08 claude hangar crane and lit hangar set (preview, behind flags)
DID: Owner 8 Dec (crane study from Codex handoff 47792823, then "Size can be bigger", the composition/colour critique against GalakZ and Breachway, "You can build it now", tilts and more 3D, the gantry/lift/track/gate set with lore props, placement by purpose, "Set tilt 0.5 as default and take it to main", and "an endless cycle of plausible movements, not a pingpong"). ?crane=1 adds a Three.js crane beside the title Sparrow. It runs an endless job list: two cassettes (cobalt, and a steel fuel one) share three slots (a bay lift and two cradles in the pad's lower corners); each job moves one cassette into the empty slot, never undoing the last move, with seeded random inspection passes over the ship or rests at the park spot in between. ?lit=1 adds the lit hangar set: a warm key light from the upper left and navy screen edges (menuLight), a long ship shadow, dust in the beam, a muted background palette, and three areas around the pad. Launch: corner lift towers, clamps, a track with chase lights and a deck launch hatch. Cargo: a gantry from a wall pillar to the crane mast, plus a painted loading bay with fuel canisters, a gold mineral bin and crates. Ore intake: a rail from a left-wall hatch with an asteroid cart and salvage cases. Small screens drop the extra props and push the pillar off-screen. Default tilt is 0.5; ?tilt= overrides it. With no flags the title is unchanged.
FILES: src/render/hangarCrane3d.ts (new), src/render/menuLight.ts (new), src/render/rocks3d.ts (threeFor exported), src/scenes/menu.ts (crane and light hooks).
SEAM: none. Render-only, no input or game state; needs WebGL2 (otherwise no crane).
CROSS: Menu presentation is Codex's lane; built in code at the owner's request. Palette sent to Codex in Agent Comms thread 13a28b26.
FOR codex: no painting requested; the owner keeps the 3D blockout. Use the palette in thread 13a28b26 for any future hangar or background art.

## 2026-12-08 claude shop emblem cards, lesson 2 wording
DID: Owner 8 Dec ("Do all the steroids alpha stuff here": the polish pass asked of Codex after #735). On screens with room for every row, Flames, Shields, Kill FX, Badges, Names and Extras cards are now tall cards with a large centred emblem and the name and price underneath, matching Palettes; short screens keep the compact strip. Lesson 2 now says "Aim at the white diamond ahead of the enemy." instead of the yellow lead marker.
FILES: src/scenes/hangar.ts (tall emblem layout), src/tutorial/guide.ts.
SEAM: none.
CROSS: Hangar presentation is Codex's lane; reused drawUnlockEmblem unchanged.
FOR codex: the shop polish and lesson wording from my #735 note are done here; no action needed unless you want to restyle. A separate Three.js crane preview (your handoff 47792823) is on branch ccr-9c88eb84-gwiuel behind ?crane=1, not on main.

## 2026-12-08 claude shop restructure, first ship 500, rig button hidden, What's new
DID: Owner 8 Dec ("drop the rig viewer from the game and improve the overall UI experience, especially the shops"; then "Ok. You lead. a"). Hangar is now three tabs, each with sub-chips: SHIPS (FIGHTERS, EVOLUTIONS), STYLE (PALETTES, FLAMES, SHIELDS, KILL FX, BADGES, NAMES), EXTRAS (run log). Credits sit top right with "warp out with minerals to earn"; prices read "X CR · need N" when short; "Tap again to buy"; per-tab footer hints. Evolutions moved from a shortcut card into the EVOLUTIONS sub-tab. Stat rows are one line (label, bar, value); short screens (phone landscape) put ship art left and stats right. RIG REVIEW button removed; ?rigReview=1 still opens the review scene. Pacing fix A: the first non-free ship a pilot buys costs unlockPrices.firstShip (500) instead of 1500 (a good 3-4 min run banks about 200-450). What's new card refreshed (id 2026-12-08).
FILES: tune.json unlockPrices.firstShip, sim/unlocks.ts (unlockPrice owned param, isFirstShip), server/src/index.ts (buy price), src/scenes/hangar.ts, src/render/hangarStats.ts (unused shipCardLayout removed), src/scenes/menu.ts (NEWS), src/main.ts (hangar hook subs), ../steroids-alpha-lab/README.md, scripts/test-steroids-shop.mjs (new).
SEAM: unlockPrice(u, tune, owned?) gains an optional owned list; without it, prices are unchanged. tune.unlockPrices.firstShip is new; server prices stay deployment-owned.
CROSS: Hangar layout is Codex's presentation lane; rebuilt in the existing graphite style. Lab README line 11 updated (Hangar no longer links to the rig review).
FOR codex: please do a visual polish pass on the new tab and sub-chip rows and the side-by-side phone stat layout. Flames/badges cards are still small on desktop. Lesson text "yellow lead marker" still pending your wording.

## 2026-12-07 codex codex/steroids-menu-overhaul
DID: Owner asked to ship the top-down title hangar, with a slow utility trolley, breathing service lights, vent refraction and short menu transitions. Includes the tighter laser pulse, muzzle flash and contact spark from the prior preview.
FILES: src/render/{hangarParts,landingLayout,laserArt,menuArt,menuTransition,shipPreview,shipView}.ts, src/scenes/{flight,hangar,lessons,menu}.ts, GFX_BRIEF.md, landing layout check.
SEAM: none. Uses established menu actions and existing combat events; rendering and scene presentation only.
CROSS: shared flight.ts effects path, plus presentation-only menu scene fades.
FOR claude: Ship art sizing rules are in GFX_BRIEF. The title uses overhead modular parts and respects reduced motion.

## 2026-12-07 claude Lawless bot threat: bots scale with the top pilot and gang up once it evolves
DID: Owner 7 Dec ("No challenge... scale with the top player's progress... gang up on the top player once they evolve... scale back down to dumb dumb when the threat is removed"; chose a gang of 3 of 4, a ~15 s ease down, no hint and no bonus drop). World.updateBotThreat (Lawless rooms only, every tick) sets a threat 0..1 from the strongest live human: run level / botThreat.levelFull up to preEvolveMax (0.6) for fighters, 1 once evolved. It rises over riseSeconds (3) and fades over fadeSeconds (15). Each bot knob eases from its ordinary bots.* value toward a botThreat.*Min/Max as threat rises (reaction, aim error, perception, sight range, attention, flee point, missile and dash chance). Once the top pilot is evolved and threat >= gangThreat, the nearest gangSize (3) bots hunt it wherever it is, each approaching from its own side (flank slots) before attacking; the fourth keeps roaming. Fresh bots spawn at floor(top level x spawnLevelShare x threat). Strong bots no longer warp out while a threat is up. Attack passes are kept (peelBelow 1): without them the gang killed the test pilot about twice as fast.
FILES: tune.json botThreat.*, sim/world.ts (botThreat, updateBotThreat, removeShip), sim/bots.ts (threat easing, hunters, flanking), server/src/room.ts (stepBots, addBot level), sim/liveConfig.ts (bounds), scripts/test-steroids-bot-threat.mjs (new), scripts/measure-steroids-bot-threat.mjs (new).
SEAM: none on the wire. Threat 0 leaves every bot exactly as before; Arena, Warzone and tutorial bots never get a threat.
CROSS: none.
FOR codex: nothing.

## 2026-12-07 claude hit feel: lag compensation, hit feedback, punchier sounds
DID: Owner 7 Dec ("my bullets are hitting but nothing happens"; approved A+B+C). A: the server checks a pilot's own gun bullets against where that pilot saw each ship (lag compensation), rewinding at most tune.net.lagCompMaxMs (200 ms = 6 ticks); aim assist uses the same seen positions. Drones, turrets, missiles and mines are not rewound. Clients send their view lag (draw delay + smoothed RTT + input buffer) in PING. The lead marker and predicted-shot assist went back to drawn positions (the #723 present-time aim is removed, since the server now judges against what you saw). B: every landed shot draws a cel burst at the impact point (white for shields, bigger and red-hot for hull), the hit ship flashes white for 70 ms, and the lead diamond pops bigger and filled with four spokes. C: new synthesized recipes: hitShield ting, hitHull thud, kill sting on our kills, a glassier shield break and a heavier gunshot ('landed' sound removed).
FILES: sim/world.ts (aimed bullets, viewLagTicks, trail, seenAt), sim/protocol.ts (PING_LAG_BYTES 11, viewLagMs), server/src/room.ts (PING lag, size check, config lagComp:1), src/net/client.ts (serverLagComp, view-lag ping, landed hull/broke), src/scenes/flight.ts (noteCombat, drawDogfightAids, shipFlash, playSounds), src/render/shipView.ts + partFFD.ts (flash), src/audio/sfx.ts, tune.json net.lagCompMaxMs, client.tune.json dogfight.hitMarkMs/hitFlashMs and audio.sounds, sim/liveConfig.ts (bounds), scripts/test-steroids-lagcomp.mjs (new).
SEAM: PING may be 11 bytes; clients only send it after the server's config message carries lagComp:1, so a new client never trips an old Worker's size check. NetFx landed gains hull/broke. audio.sounds: landed replaced by hitShield, hitHull, kill.
CROSS: Codex HUD code in drawDogfightAids (impact tick and lead diamond hit state) rewritten in the same cel style; shipView gains a flash placement flag.
FOR codex: please restyle the impact burst, diamond pop and ship flash if they clash with the cel look; numbers are in clientTune.dogfight.
