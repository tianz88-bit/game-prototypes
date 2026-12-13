# HANDOFF (newest first, max 15; format in COLLAB.md)

## 2026-12-13 claude slot-based upgrades: four coloured slots, one new weapon each
DID: Owner 13 Dec ("introduce coloured or typed upgrades... for each part slot there can be many weapons... getting the part replaces the current control slot and raises the part level by 1"; evolutions still owned; went with Claude's suggestions: one new weapon per slot first, 3 cards a level with a weapon card every few levels). Slots (sim/weapons.ts) reuse the existing tiers as slot levels: Primary orange (damage: TWIN GUNS / SPREAD SHOT, 3 bullets fanned 9 deg at 0.5 damage each), Alt purple (missile: MISSILES / CHAIN LIGHTNING, uses missile charges; strikes the nearest enemy ship (else rock) within 420 and jumps 1 more time per level within 240, 0.8 of missile damage falling 0.7 per jump), Defense blue (turret: GUN DRONES / REPAIR DRONES, 0.5 hull per drone per second instead of shooting; capitals always keep deck guns and evolving resets it), Deploy green (mine: MINES / GRAVITY WELL, uses mine charges; the magnet reaches 320 further for minerals and salvage for 3 s + 1 s per level). Every shop.weaponCardEvery (3) levels one offered card is a weapon card (NEW WEAPON tag in the slot colour): it swaps the slot's weapon and still adds a slot level. Bots keep the original weapons (never offered weapon cards). Track cards name the weapon in the slot (e.g. CHAIN LIGHTNING 3/4). Cards carry slot colours; the Q/E buttons show a bolt or rings; missile lock brackets hide for lightning; tips describe the weapon in the slot. Evolution requirements unchanged (slot levels = the old tiers). Protocol 38 (full ship gains a loadout byte); new 'zaps' and 'wells' text frames draw arcs and well rings for every client.
FILES: sim/weapons.ts (new), sim/levels.ts, sim/world.ts, sim/ship.ts, sim/protocol.ts, server/src/room.ts, src/net/client.ts, src/scenes/flight.ts, src/render/levelCardArt.ts, src/tutorial/contextTips.ts, tune.json (weapons group, shop.weaponCardEvery), client.tune.json (render.zapMs), scripts/test-steroids-alpha-sim.mjs.
SEAM: weapon cards 20-23 (WEAPON_CARD + slot); evolutions 10-11 via isEvolveCard; ShipState.loadout bits; PROTOCOL_VERSION 38.
CROSS: card colours, button glyphs, arc and well visuals are code-drawn (Codex's lane); owner request.
FOR codex: lightning arc, well rings and the two button glyphs are placeholders; the four slot colours are in sim/weapons.ts.

## 2026-12-13 claude end-of-run results screen
DID: Owner 13 Dec (approved mockup; "go with your suggestions"). Every real run (not the tutorial or Arena) ends on a results screen drawn in the canvas (src/render/runResults.ts): EXTRACTED (gold) or DESTROYED (red, with the killer), the run time, five stat cards that count up one after another (minerals banked or lost with how many dropped and burned, pilots eliminated, level reached, peak rank of N pilots, time survived) with BEST badges against the saved run history, the banked credits rolling up with "+N", a bar toward the cheapest unlock not owned yet that flips to UNLOCK AVAILABLE once reached, then PLAY AGAIN / DROP IN AGAIN (Space or R; restarts in hyperspace) and HANGAR (Esc). Presses before the buttons show are ignored; touch controls hide. Run records now keep level and best rank. Note: PLAY AGAIN after extracting reverses the 16 November rule "after warping out, the menu only" (owner approved the mockup with it). Timing in client.tune.json render.resultsCardMs and resultsCreditsMs.
FILES: src/render/runResults.ts (new), src/scenes/flight.ts, src/save.ts, sim/unlocks.ts (nextUnlock), client.tune.json.
SEAM: deathButtonZones() returns the results buttons (ids respawn/menu unchanged for scripts).
CROSS: end screen presentation is Codex's lane; owner request.
FOR codex: card and banner styling are code-drawn placeholders matching the mockup.

## 2026-12-13 codex mechanical SFX and looping music
DID: Owner-approved 37-cue stereo-panned Web Audio bank with procedural fallback. Hangar uses Dockside Shift A, flight uses Break Orbit A, each with a one-time intro and sample-timed loop. Generated with owner's Suno, no Artlist. Audio loads on interaction, never blocks Boot. M/settings mute both.
FILES: src/audio/{score.ts,sfx.ts,machine.json,machine.wav,hangar.mp3,combat.mp3}, src/scenes/{menu,flight}.ts.
SEAM: No wire, server, balance or config changes. Reuses collected.pickup, confirmed evolution, orbit and wreck phases. Engine gains follow local input. Ship burst sound follows pose.finished.
CROSS: Minimal menu ignition and flight lifecycle hooks. Keep flightMusic(false) on shutdown so returning to menu releases engine voices.
FOR claude: No Worker deploy required. Keep machine.json paired with machine.wav and loop points paired with the MP3s. Check on physical mobile when convenient.

## 2026-12-13 claude hangar launch sequence into hyperspace
DID: Owner 13 Dec ("when warping to a planet, go back to the hangar view, rotate the ship towards the runway and launch it onto a fade to black, then the hyperspace transition, maintaining movement direction"; "launch sequence can skip; relaunch doesn't play it, start at hyperspace"). Warping from the title (planet map Warp, Warzone join, Warzone auto-join) now closes the map onto the hangar; the ship stops spinning and turns to the launch ramp (render.launchAngleDeg 318, up-right where the chevrons point) over launchTurnMs 650, lifts and accelerates out with an engine flame over launchRunMs 1150 above the gantry and crane, its ground shadow following and fading, and the screen fades to black over launchFadeMs 450. The flight scene receives that heading: hyperspace streaks flow the same way, the arriving ship faces it, and over the first launchBlendShare 0.6 of the arrival the view swings smoothly to the ship's real heading. Any tap or key skips straight to a short fade. Relaunches (play again, drop in again, respawn), the tutorial, Arena and ?planet= links never play it and start in hyperspace. Reduced motion skips the animation. Frame-stepped at 1280x720 and 848x344 with a local worker; skip checked.
FILES: src/scenes/menu.ts, src/scenes/flight.ts, src/render/shipPreview.ts, src/render/menuLight.ts, client.tune.json.
SEAM: flight init data launch (screen radians); shipPreview data 'angle' overrides the idle spin; menuLight names its shadow 'hero-shadow'.
CROSS: title presentation and the orbital arrival are Codex's lane; owner request.
FOR codex: the flame is a code-drawn placeholder; the ramp direction is a tune value if the hangar art changes.

## 2026-12-13 claude pixel edge highlight on every ship, coloured by side
DID: Owner 13 Dec (combat readability from the Codex playtest; chose an outline over painted rim light). Every rigged ship gets a crisp 1-3 px edge glow around the whole rig (Phaser postFX Glow on the ship container, WebGL only): white-cyan for you (render.outlineOwn), green for Warzone/Arena allies (outlineAlly, matches the existing ally ring), red for everyone else (outlineEnemy; orange is already used in the game). Strength and distance are render.outlineStrength 3 and outlineDistance 3; strength 0 turns it off live. Wrecks lose the outline when they crash. Live config now treats the three outline colours as RGB values (they failed the generic 0-10000 range check, which made the local server refuse the game before this was fixed). Checked with an enemy and an ally staged next to the ship at 1280x720 and 848x344. Headless software rendering showed about 4-7% more frame time with three ships; not measured on a real phone.
FILES: src/render/shipView.ts, src/scenes/flight.ts, client.tune.json, sim/liveConfig.ts.
SEAM: ShipView.setOutline(colour|null); DrawnShip.setOutline?.
CROSS: ship presentation is Codex's lane; owner request.
FOR codex: outline colours and thickness are code values; tune or replace with art rim light if preferred.

## 2026-12-12 claude HUD clarity from the Codex playtest: hold full, board level, warp reset
DID: Codex playtest 12 Dec (owner: "work on things you can confidently fix"). (1) "HOLD FULL · WARP TO BANK" showed while warp was still locked and cards were waiting, although a card adds hold room. The line now says what helps: "PICK A CARD: +65 ROOM" when a card is waiting (room from shop.holdPerUpgrade), else "WARP OPENS IN m:ss" during lockdown, else "WARP TO BANK"; home planets keep "HOLD FULL" plus the card hint. (2) The leaderboard showed upgrades taken while the HUD showed the level earned from XP, so unpicked cards made them disagree (playtest: 6 vs 4). The board's level is now the level earned, from the room's live config. (3) Any hit while warping resets warp progress (sim/world.ts), which happened silently; "WARP RESET · HIT" now shows for 1.6 s in the warning slot next to the ship.
FILES: src/render/combatHud.ts, src/scenes/flight.ts, server/src/room.ts, scripts/test-steroids-alpha-sim.mjs.
SEAM: roster level is now levels earned (rank order follows it).
CROSS: HUD text only.
FOR codex: nothing to draw.

## 2026-12-12 claude one live run per browser; quiet pilots go hands-off
DID: Owner 12 Dec ("what happens when I open multiple instances in the same browser"; "suggest a solution and best practices and fix it"). Every tab shares one save, so one bank account: two tabs were two ships banking into one account, and a hidden tab's ship flew on its last input (the server repeated it forever). Fix, following the usual practice of one active session per account with the newest one winning: (1) a tab starting a flight asks the other tabs over a BroadcastChannel whether one is flying (src/net/tabRun.ts, 250 ms); if so it takes that run over with its resume token, same ship and haul, moving to that planet if it picked another. The server retires the old socket with the new CLOSE.SUPERSEDED (4012) and that tab shows "Your run continued in another tab. Tap to go back"; nothing ever stops the player. (2) Server backstop: a second connection on the same account in one room retires the older one. (3) A pilot whose inputs stop for tune.json net.silentInputIdleSeconds 0.5 goes hands-off (no thrust, turn or fire) instead of repeating the last input. (4) First-visit account creation runs under a Web Lock so two tabs cannot each create an account. Tutorial and Arena are not shared (local or single-use seat). Checked in one browser with three tabs: tab 2 took over ship 1 and tab 1 was retired with 4012; tab 3 asked for another planet and was moved to the live run; one pilot in the roster throughout.
FILES: src/net/tabRun.ts (new), src/net/client.ts, src/net/account.ts, src/scenes/flight.ts, sim/protocol.ts, server/src/room.ts, tune.json, scripts/test-steroids-alpha-sim.mjs.
SEAM: CLOSE.SUPERSEDED 4012; NetClient.shareRun and takeOver(token); flight init data resume; tune key net.silentInputIdleSeconds.
CROSS: none.
FOR codex: nothing to draw.

## 2026-12-12 claude fix: black screen on first launch
DID: Codex playtest 12 Dec (owner forwarded): first launch showed a black screen with "createRadialGradient: r0 less than 0" and "Cannot read properties of null (reading 'drawImage')"; a reload fixed it. Live error reports (GET /errors) gave the chain: a resize at a 0x0 frame size (the itch iframe before it is laid out) made the title lighting compute a negative radius and throw halfway through the menu layout; the menu's per-frame update then called setColor on text the aborted layout had destroyed, every frame. Fixes: the window resize handler ignores sizes under 16 px and waits for a real one; the menu skips layout at such sizes and its update does nothing until a layout has finished; the light radii never go below 1. Reproduced in a browser by resizing to 1x1 and back: old code throws both errors, new code none and the menu draws.
FILES: src/main.ts, src/scenes/menu.ts, src/render/menuLight.ts.
SEAM: none.
CROSS: menuLight.ts is Codex's title lighting; guard only, no look change.
FOR codex: nothing to draw.

## 2026-12-10 claude quiet ring around the ship; gold XP bar
DID: Owner 10 Dec ("hide all the UI around the player when they are full, so they only show up when they are being interacted with, linking the understanding"; "add a progress bar to next level that increases when XP is gained"). The instrument ring around your ship now shows each instrument only while it is in play: shield and hull while either is below full or the shield is recovering, gun heat while the guns are warm, dash while it is charging, active or recharging. Each appears instantly when it changes and fades out render.hudMeterHoldMs 1500 after it is full again, over hudMeterFadeMs 400. Hull-critical flashing and the HULL CRITICAL / OVERHEATED labels are unchanged. XP: a 4 px gold bar along the bottom of the top-left mineral panel (panel 5 px taller; HOLD FULL line moved down) eases toward your XP (render.xpBarEase 6), with a bright leading edge while it grows; on a level-up it fills to the end, pulses, then restarts empty. Compact panel gets the same bar.
FILES: src/render/combatHud.ts, client.tune.json.
SEAM: none.
CROSS: HUD presentation is Codex's lane; owner request.
FOR codex: the XP bar is a plain gold fill; restyle if you like.

## 2026-12-10 claude violent ship death: instant break-up, burning parts, full burst, shake
DID: Owner 10 Dec ("the death animation needs to be more violent with parts flying off and satisfaction"; approved all six changes). On death 2 or 3 parts (render.deathOpenParts 2, plus one half the time) tear off at once with sparks and a white-hot pop. Torn parts fly harder and longer (deathPartSpeed 1300, was 900; deathPartLifeMs 900, was 550) and leave a fire-to-smoke trail. Small blasts are twice the size (deathBlastScale 2) with a white-hot core. The final explosion adds a white flash, a shockwave ring with 16 shards, and blows every remaining part off the rig, hull core included; the empty rig carries its flying parts until they burn out. A short screen shake (deathShakeMs 220, deathShakeIntensity 0.006) plays for the killer, at half strength for a wreck within deathShakeRange 700 of you; the killer also hears the heavier blast sound. Same 0.8 s collapse timing.
FILES: src/scenes/flight.ts, src/render/shipView.ts, src/render/shipDestruction.ts, client.tune.json, scripts/test-steroids-ram-tutorial.mjs.
SEAM: DeathCrash gains openPicks, opened, burstAt; ShipView.remainingParts().
CROSS: death visuals are Codex's lane; owner request.
FOR codex: trails, sparks, flash and shockwave reuse code-drawn effects; restyle freely.

## 2026-12-10 claude loot balance: half the cargo burns on a kill, looted minerals give half XP
DID: Owner 10 Dec ("when a ship with lots of cargo gets destroyed the resources can be picked up with no loss, causing the server to be saturated with minerals for quick level up"; chose option C). A destroyed ship now drops tune.json ship.deathSpillFraction 0.5 of its carried minerals (was 1); the rest is destroyed. Minerals spilled by a ship (death or hull hits, pickup.from set) give ship.lootXpFactor 0.5 of their XP; they still bank in full. Mined minerals unchanged. Example: a kill on a 200-mineral ship drops 100 minerals worth 50 XP (was 200 and 200). Live config: records from before lootXpFactor existed take both new values once (loot epoch); later owner edits survive; lootXpFactor validated 0 to 1.
FILES: sim/world.ts, sim/liveConfig.ts, tune.json, scripts/test-steroids-alpha-sim.mjs, scripts/test-steroids-progression-balance.mjs.
SEAM: new tune key ship.lootXpFactor; loot epoch keyed on its absence.
CROSS: none.
FOR codex: nothing to draw.

## 2026-12-10 claude fix: kills in multiplayer skipped the death animation; unnamed pilots counted up
DID: Owner 10 Dec ("ships killed in multiplayer and the animation doesn't play; just sync that the ship is dead and simulate the animation locally"; "an unnamed pilot gets a count-up number each time"). Death: the server sent 'deaths' and then, in the same tick, a snapshot that still held the dead ship (removal happens after), so clients re-created it as a live remote and drew it alive over its own wreck until the 1.5 s remote timeout. Server snapshots now skip ships at 0 hull; the client also ignores 0-hull ships and any ship it heard die in the last 2 s (client.tune.json net.deadIgnoreMs), so death is synced once and the collapse plays locally. Room test reproduces the old failure. Names: the server's fallback was "Pilot <join id>", and every respawn is a new join. The client now flies an unnamed pilot as one stand-in "Pilot NNNN", made once and kept in the save (autoName); the menu name field stays empty.
FILES: server/src/room.ts, src/net/client.ts, client.tune.json, src/save.ts, src/scenes/flight.ts, src/scenes/arenaLobby.ts, scripts/test-steroids-alpha-sim.mjs.
SEAM: save.ts pilotName(); no protocol change.
CROSS: none.
FOR codex: nothing to draw.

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
