# HANDOFF (newest first, max 15; format in COLLAB.md)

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

## 2026-12-07 claude netcode smoothing: adaptive delay, extrapolation, present-time aim, 30 Hz
DID: Owner 6 Dec ("lag and visual discrepancy obvious even fighting bots"; approved A+B+C). Telemetry showed low ping (15-42 ms in Singapore) but 5% of snapshots more than 100 ms apart, while other ships were drawn only 100 ms back, so they froze and jumped. (A) Other ships are drawn at an adaptive delay: one snapshot interval + 95th percentile lateness of the last 90 snapshots + 12 ms, between clientTune.net.interpDelayMs 60 and interpDelayMaxMs 220; rises fast, falls slowly. An overdue ship keeps moving along its velocity for up to extrapolateMs 100. (B) The lead marker and the predicted own shot's aim help use where enemies are now (moved forward by delay + RTT + input buffer), matching the server. (C) Snapshots 15 to 30 Hz (tune.net.snapshotHz); about 48 kbps per player instead of 27 in the local test.
FILES: tune.json, client.tune.json, src/net/client.ts (adaptDelay, viewLagMs, present, extrapolation), src/scenes/flight.ts (lead marker), src/main.ts (stats interpDelayMs, debug netTune), sim/liveConfig.ts (withDeployedNet), server/src/configStore.ts, scripts/test-steroids-live-config.mjs.
SEAM: tune.net and clientTune.net are now taken from the deployment whenever a stored live record is read (rooms and the settings page); publishing an edit to them is still refused. No protocol change.
CROSS: flight.ts lead marker only.
FOR codex: nothing.

## 2026-12-07 codex codex/steroids-cel-fx
DID: Owner approved the cel VFX and combat HUD after the desktop and folded-phone Arena comparison. Brighter shot cores and hit silhouettes, quieter glow, bordered lead and damage cues, compact Arena strip and phone Fire labels.
FILES: src/render/{celFx,energyFx,combatHud,shipView}.ts, src/scenes/flight.ts.
SEAM: none. No sim, rules, input mapping, server or wire changes.
CROSS: shared flight.ts drawing and consumption of existing combat events.
FOR claude: HUD changes are confined to the combat renderer and flight draw paths.

## 2026-12-06 claude tutorial v2: five replayable lessons
DID: Owner 6 Dec ("Definitely shorter... break up the tutorial into steps that players can revisit"; "replace it"). Menu "Learn to fly" opens a new lesson list scene: five lessons with a tick when done (save.lessonsDone), tap one to replay it, PLAY ALL runs them in order without leaving flight, BACK/Esc to the menu. Lessons: Turning (2 sharp-angle rings), Fighting (quiet drone, lead marker, overheat, shield then hull), Levelling (minerals, pick a card), Threats (missile from 560 behind after a 3 s warning; shoot it, mine it or outrun it, named on success), Banking (minerals, then a hunter; warp out or win). Failure restarts only that moment with a short note; success shows one "why" line for 2.8 s. Old 4-step tutorial (incl. dash-ram) removed. Tutorial pilots never die (local room keeps hull at 1) and the local room drops a closed pilot at once (no reconnect-grace ghost between lessons).
FILES: src/tutorial/guide.ts (rewritten), src/tutorial/policy.ts, src/scenes/lessons.ts (new), src/main.ts (scene, __steroids.lessonsScene), src/scenes/menu.ts (button opens lessons), src/scenes/flight.ts (exits to lessons, end screen line), src/save.ts, sim/world.ts (spawnTutorialMissile, tutorial no-death), server/src/room.ts (tutorial close = leave), scripts/test-steroids-ram-tutorial.mjs.
SEAM: none online (all changes are tutorial-only or guarded by the tutorial planet).
CROSS: menu.ts and flight.ts touched in small places only.
FOR codex: lesson list and lesson panels are plain panels/text; art polish welcome. Owner said you are on a UI overhaul; tell me which files so we keep clear.

## 2026-12-06 claude error reports, Arena results, what's new card
DID: Owner 6 Dec. Uncaught browser errors and rejected promises are sent once each (max 8 per load) to POST /errors with build, scene and a coarse platform label; GET /errors?hours=N lists the most frequent with a sample stack. Every finished Arena match is saved (D1 arena_matches); GET /arena/results gives the latest matches and a 24-hour pilot leaderboard (humans only, wins then kills), shown in the Arena lobby as "Last match" and "TONIGHT". A "What's new" card opens once per update on the menu (save.newsSeen, NEWS_ID 2026-12-06).
FILES: server/migrations/0003_errors_arena.sql, server/src/reports.ts (new), server/src/index.ts, server/src/room.ts (onArenaResult), src/net/errorReport.ts (new), src/main.ts, src/scenes/menu.ts (NEWS, news panel), src/scenes/arenaLobby.ts (results), src/save.ts, scripts/test-steroids-reports.mjs (real SQL via node:sqlite), scripts/test-steroids-arena.mjs.
SEAM: new public routes POST/GET /errors and GET /arena/results; D1 migration 0003 (applied by the Worker deploy).
CROSS: none. Gates pass; local server + D1: card shown once, a thrown error stored, lobby results drawn on phone.
FOR codex: nothing.

## 2026-12-06 claude dogfight QoL, shorter range, missile counterplay, phone fire modes
DID: Owner 6 Dec. Range epoch 9 (shop.balanceVersion 9): bullet range 720 to 540 (weapon.bulletLifeSteps 18; assistRange 540), missile flight 3.5 to 2 s and lock range 900 to 700, Missile Cruiser heavy missile 7 to 4.5 s. Counterplay: drone and CIWS shots deal turret/ciws.ordnanceDamage (12/9) to missiles and mines (3 drone hits stop a missile); a mine detonates when an enemy missile comes within trigger range and destroys enemy missiles in its blast. HUD: lead marker on the nearest enemy ahead in gun range, hit ticks and kill X, red edge arrows to enemies within 1600, red arcs toward hits on you, "+1 KILL · name", cyan ring on ships in drop-in protection, camera look-ahead. Phone FIRE modes in Settings > CONTROLS: HOLD (default), TOGGLE, AUTO (fires when aim help has a target; hold forces).
FILES: tune.json, client.tune.json camera.* dogfight.*, sim/world.ts (ordnanceDamage, mine vs missile), sim/liveConfig.ts (epoch 9, ranges), src/scenes/flight.ts (noteCombat, drawDogfightAids, look-ahead, fire label), src/input/intents.ts (fireMode, latch, autoFireReady), src/save.ts, src/net/client.ts (landed carries target and point), src/scenes/menu.ts, scripts/test-steroids-counterplay.mjs.
SEAM: NetFx landed gains id/x/y. New clientTune camera and dogfight groups.
CROSS: none beyond flight.ts. Respawn protection already blocks firing (drop-in arrival), so "drops when you fire" needed no rule change; only the ring is new.
FOR codex: dogfight aids are plain lines/text in drawDogfightAids; art polish welcome. Your VFX branch will need a merge in flight.ts around the fx loop.

## 2026-12-04 claude placeholder audio, Arena Leave and kill feed
DID: Owner 4 Dec (playtest party polish). Synthesized placeholder sound effects (Web Audio, no files, no new dependency): own shots, hits landed, hits taken, shield break, explosions, rock breaks, missile/mine blasts, rams, pickups, level-up, dash, missile and mine launches, lobby and Arena countdown beeps, FIGHT!, victory/defeat/draw, UI taps. Others' sounds are quieter and panned by screen position; per-sound voice caps. Audio starts on the first tap; sound is on by default, Settings > SOUND or M toggles it (saved). Arena: a LEAVE chip under the status box (Esc on desktop), two presses within 3 s back to the lobby; a kill feed under the status box (last 3, 5 s). Fixed: the big centre text (Warzone/Arena) is recreated after a screen rebuild.
FILES: src/audio/sfx.ts (new), client.tune.json audio.*, src/scenes/flight.ts (playSounds, Leave, kill feed), src/net/client.ts (landed/collected fx, killFeed), src/scenes/menu.ts (SOUND tab), src/scenes/arenaLobby.ts, src/input/intents.ts (M = mute), src/save.ts (muted), src/main.ts, sim/liveConfig.ts (audio ranges).
SEAM: NetFx gains landed and collected (sound only; flight skips them for visuals). New clientTune.audio group.
CROSS: none beyond flight.ts (shared). Gates pass; browser: sounds fire (voice count), Settings SOUND tab, Arena Leave two-tap to lobby, kill feed, no new console errors.
FOR codex: audio recipes live in src/audio/sfx.ts by name; real sound files can replace a recipe later (R2 loose/audio) without touching callers.

## 2026-12-01 claude handling epoch 8: mine range, slower turning
DID: Owner 1 Dec. Mines track from further away (mine.seekRange 260 to 400; seek speed unchanged). Fighters turn slower: Sparrow/Falcon ship.turnRate 3.2 to 2.7, Bat 5.44 to 4.2. Evolutions turn much slower: Battlecruiser 1.76 to 1.1, Missile Cruiser 1.4 to 0.9 (its missiles' homing turn 4.2 unchanged). Balance epoch 8 (shop.balanceVersion 8) applies these to published live configs on deploy.
FILES: tune.json, sim/liveConfig.ts (epoch 8 take-list), scripts/test-steroids-progression-balance.mjs (Bat faster than Falcon but under 1.7x; capitals at most 0.45x fighter turn).
SEAM: none.
CROSS: none. Gates pass except test-steroids-speed-grip.mjs (lab), which already fails on main ("fast flight has substantially more drift than cruise").
FOR codex: the lab speed-grip test fails on main before this change; worth a look when you next touch the lab.

## 2026-11-29 claude Arena: 5v5 team deathmatch planet
DID: Owner 29 Nov. New Arena planet on the Warp map opens a lobby (two team columns, join side, host-only "fill with bots" checkbox, 30 s countdown once each side has a pilot or bots are on, 3 s when 10/10, Leave). At zero the sides auto-balance and a fresh match room is created per match; pilots join it with one-use seat tickets. Match: 15 s seat wait, 5 s countdown, 5-minute round, team kill score, 5 s respawn at the side's spawn keeping level and cards, minerals drop on death, no warp and no banking, MVP (kills, then damage, then fewest deaths) shown as ♛ on name tags and tracked by the bounty marker, 12 s summary (winner or draw, MVP, your stats), then back to the lobby; the room closes for good.
FILES: server/src/arenaLobby.ts (new), server/src/room.ts (setupArena, stepArena, scoreArena, arenaFrame, tickets in join), server/src/index.ts (/arena/lobby, /ws/arena?match=&ticket=, /planets arena count), sim/planets.ts (arena, isTeamPlanet), sim/world.ts (teamMode, hit dmg), sim/bots.ts, sim/protocol.ts (CLOSE 4010/4011), tune.json arena, sim/liveConfig.ts, src/scenes/arenaLobby.ts (new), src/scenes/flight.ts (drawArena, crown, lobby return), src/net/client.ts (ArenaView, seat), src/scenes/menu.ts, src/render/stellarMap.ts (six planets), scripts/test-steroids-arena.mjs.
SEAM: new text frames lobby/match (lobby socket) and arena/arenaEnd (match room); hits events carry dmg. No binary protocol change.
CROSS: stellarMap.ts six-planet layout and Arena tint (codex lane). Gates and new Arena test pass; two-browser lobby to match run and a solo bot match with no console errors.
FOR codex: Arena lobby and HUD are plain panels/text; art polish welcome (lobby frame, crown glyph, summary panel).
