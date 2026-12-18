# HANDOFF (newest first, max 15; format in COLLAB.md)

## 2026-12-18 claude claude/gifted-edison-cjlt3m (PR 827) Tavern station as the planet
DID: Owner: the Tavern map has only the station, treated as a planet. The ground (deck shader, halo) is hidden in the Tavern; the station is drawn at the screen centre at planet size (planetRadius x view scale x stationScale / STATION_REACH) and rolls like a globe under the pilot: each frame the view centre's move turns it about the screen axis across that move by distance / planetRadius. Idle spin and the TAVERN edge arrow are gone (it is always in view). Flat 2D stand-in without WebGL2 turns with map position.
FILES: src/render/station3d.ts (roll, rolledFacing, orientation, draw rolled), src/render/planetGround.ts (setVisible), src/scenes/flight.ts, src/main.ts (__steroids.station), client.tune.json (render.stationSpinSeconds removed), sim/liveConfig.ts, BRIEF.md.
SEAM: Station3D.roll(sx, sy, angle) and draw({..., rolled:true}); PlanetGround.setVisible(on). FlightScene.stationOrientation() test hook. No protocol or tune.json change.
CROSS: station3d.ts and planetGround.ts are render lane (owner ask).
FOR codex: Tavern art can dress the station model; keep roll/draw and the flat fallback. The deck style in planetGround is now unused in flight.

## 2026-12-18 claude claude/gifted-edison-cjlt3m (PR 827) Tavern 3D station
DID: Space Tavern centrepiece: a scrappy code-built 3D station (hub, dome, neon sign, 20-segment habitat ring, spokes, solar arms, docking arms, mast, beacon) turning at the map centre over the deck shader; flat 2D stand-in without WebGL2. Warp map shows it as a still floating model (three-quarter tilt, slow bob) instead of a globe. Tavern arrivals spawn about 880 units out facing the station (distance derived from the warp arrival flight, so it ends over the station); an edge arrow labelled TAVERN points back to it when off screen.
FILES: src/render/station3d.ts (new), src/render/stellarMap.ts, src/scenes/flight.ts, server/src/room.ts (tavernSpawn), client.tune.json (render.stationSpinSeconds 90, render.stationScale 1), sim/liveConfig.ts, scripts/test-steroids-chat.mjs, BRIEF.md.
SEAM: Station3D.create(scene, depth) returns null without WebGL2 (same switch as buildings3d); draw({at, spin, tilt, lean, sun, daylight, brightness}); STATION_AT is the map centre; STATION_REACH 420. FlightScene.stationShown() test hook. New client.tune.json keys validated in liveConfig. No protocol or tune.json change.
CROSS: station3d.ts and stellarMap.ts are in the render lane (owner asked for a 3D station model by Claude).
FOR codex: The station is Claude's placeholder model; replace or dress it freely, keep Station3D.create/draw and the flat fallback.

## 2026-12-18 claude claude/gifted-edison-cjlt3m (PR 827) text chat and Space Tavern
DID: Text chat in the Space Tavern and on the clan home planets, on by default with Settings > Chat to turn it off. Typing box and SEND on top of the CHAT panel (Enter opens it ready to type); feed under the mineral panel merges quick and typed lines; with the panel open a tap on a line offers MUTE / REPORT. Server cleans and filters lines, rate-limits, keeps history for joiners, stores reports in D1 (owner page /manage/chat). New Space Tavern destination (7th on the Warp map): no combat, no rocks, no mining, drawn as a station deck by the ground shader (placeholder). LEAVE TAVERN in the in-flight menu.
FILES: sim/{chat,planets,world,liveConfig}.ts, tune.json (chat), server/src/{room,chatReports,admin,index}.ts, server/migrations/0006_chat_reports.sql, src/net/client.ts, src/input/intents.ts (say, releaseKeys), src/render/{quickChat,planetGround,stellarMap}.ts, src/scenes/{flight,menu,flightMenu,settingsPanel}.ts, src/tutorial/objectiveTags.ts, src/save.ts (chat, mutedPilots), src/main.ts (__steroids.chat), scripts/test-steroids-chat.mjs, worker workflow, BRIEF.md.
SEAM: Planet id 'tavern' (PLANETS[6]; WARZONE stays PLANETS[4]); isTavern, chatPlanet in sim/planets.ts; World.peaceful. Text frames {type:'say', text} and {type:'report', mid, reason} from client; server sends chat {line}, chatlog {lines}, chatSlow, reported {mid}. ChatLine {mid,id,name,text,at}. PlanetGround style 'station' (clanSkin 4). New tune.json chat {maxChars 120, burst 5, windowSeconds 10, historyLines 30, reportsPerMinute 3}. Migration 0006 on Worker deploy. Protocol stays 39.
CROSS: quickChat.ts, planetGround.ts, stellarMap.ts are in the render lane (owner asked for full chat and a station-looking tavern).
FOR codex: Agent Comms brief asks for tavern station art (src/render/tavern3d.ts, shaped like BuildingRigs), a map marker and a chat restyle. Keep the hit boxes in render/quickChat.ts (PanelLayout input/send/picks, FeedHit, PopupButton) and the see-through input placed over layout.input.

## 2026-12-18 claude claude/gifted-edison-cjlt3m (PR 827) quick chat
DID: Quick chat (BRIEF.md phase 1): 12 preset lines and 6 emotes. CHAT button left of MENU in the flight header, C key, gamepad right stick click; a pick panel under the header (gamepad cursor snaps across it, B or Esc closes). Lines show as a bubble over the speaker's ship and in a feed under the mineral panel. Server relays only valid entries, one per tune.json quickChat.cooldownSeconds per pilot. Also fixed the input-devices test (the feedback change assumed HTMLTextAreaElement exists).
FILES: sim/{quickChat,protocol,liveConfig}.ts, tune.json (quickChat), server/src/room.ts, src/net/client.ts, src/input/intents.ts, src/render/{quickChat,hudLayout}.ts, src/scenes/flight.ts, scripts/test-steroids-quick-chat.mjs, .github/workflows/deploy-steroids-alpha-worker.yml, BRIEF.md.
SEAM: Protocol 39: client QUICK frame (u8 type 4, u8 entry); server text frame {type:'quick', id, entry}. Old servers close a 2-byte frame, so client and Worker must deploy together (the protocol bump makes an old client show outdated). flightHeader().chat. net.quickChats, net.sendQuick(entry). New tune.json quickChat {cooldownSeconds 2, bubbleSeconds 4, feedSeconds 6, feedRows 4}, validated in liveConfig.
CROSS: src/render/quickChat.ts and hudLayout.ts are in the render lane (owner asked).
FOR codex: Panel, bubble and feed looks are placeholders; restyle freely, keep the pick hit boxes and the header slot.

## 2026-12-18 claude claude/gifted-edison-cjlt3m
DID: Planet ground lights up from combat after dusk: blasts, warp, missiles, rams, deaths, heals, sparks, muzzle flashes and bullets; heavy blasts, deaths and warp also send a ripple through the ground. Automatic quality tiers: after about 3 s of slow frames the game drops to a low tier (3 ground lights, no ripples) and climbs back after a healthy stretch. In-game feedback: Settings and the in-flight menu have a Feedback tab; pilots write a bug, idea or other note and it is stored in D1 with version, scene, planet, device and fps. Owner reads them at /manage/feedback (Cloudflare Access).
FILES: src/render/{quality,planetGround}.ts, src/scenes/{flight,flightMenu,menu,settingsPanel,feedback}.ts, src/net/{feedback,errorReport}.ts, src/input/intents.ts, src/main.ts, client.tune.json (render), sim/liveConfig.ts, server/src/{feedback,admin,index}.ts, server/migrations/0005_feedback.sql, scripts/test-steroids-feedback.mjs, .github/workflows/deploy-steroids-alpha-worker.yml.
SEAM: New render keys autoQuality, qualitySlowFrameMs, qualitySlowSeconds, qualityRecoverySeconds, groundLights, groundLightsMax, groundLightStrength, groundRipples, groundRippleAmp (validated in liveConfig). ?quality=low|high pins the tier. Public POST /feedback (204; 6 per hour per daily IP hash; no account id or address stored). Migration 0005 applies on Worker deploy. intents.textBox accepts a textarea. No tune.json or protocol change.
CROSS: planetGround.ts and quality.ts are in the render lane (owner asked for fidelity updates).
FOR codex: Restyle the feedback dialog freely (keep the see-through textarea over the box). Ground light colours, radii and strength are first guesses in feedGround (flight.ts) and client.tune.json.

## 2026-12-18 claude proto/steroids-alpha/battlecruiser-turn-barrels (PR 826)
DID: A held gamepad on a phone keeps flying after a screen tap (an evolved Battlecruiser could not turn). Save status: results show Saving, then Progress saved (or Saves on warp out after a defeat); the EXTRACTED line says Saved; purchases say Saved. Account panel explains what the account holds, shows credits and unlocks, puts the recovery code in a tap-to-copy box, and recovery has its own explained step with red errors. Drone turret bulletSpeed 750 to 1100 (owner asked for more hits). Hangar layout uses coarse pointer, not last input (foldable relayout after gamepad play). Defeat results light the Hangar button. Kill feed drawn above the leaderboard; the board eases below it.
FILES: src/input/intents.ts, src/render/{runResults,killFeed}.ts, src/scenes/{flight,menu,hangar}.ts, tune.json (turret.bulletSpeed), scripts/test-steroids-input-devices.mjs.
SEAM: RunSummary.saved {text, ok}. killFeed.height(). FlightScene.boardShift eases the board top. landingLayout gets touchScreen() (pointer: coarse). tune.json change redeploys the Worker; a published live config would still hold 750.
CROSS: killFeed.ts and runResults.ts are in the render lane (owner asked).
FOR codex: nothing.

## 2026-12-17 claude claude/steroids-freeze-fix
DID: Fixed the warp freeze: objective tag texts were kept across build() and setText on a destroyed Text threw, which stops Phaser's loop. FlightScene.update now catches and reports a throw. A server update (room restarted) or an outdated client now ends the run and shows a notice over the hangar. /health sends CORS and no-store.
FILES: src/scenes/{flight,menu}.ts, src/net/{client,errorReport}.ts, server/src/{room,index}.ts, sim/protocol.ts (SERVER_RESTARTED), scripts/test-steroids-alpha-bank.mjs.
SEAM: Resume token is `<instance>.<uuid>`; an unknown token from another instance closes RESUME_LOST with reason 'server restarted' (old clients still read it as lost). NetStatus adds 'restarted' and 'outdated' (after a failed connect, /health protocol differs). menu init({notice}). No tune change; protocol stays 38.
CROSS: flight.ts (shared).
FOR codex: The hangar notice is a plain banner at the top centre (drawNotice in menu.ts); restyle freely.

## 2026-12-17 claude proto/steroids-alpha/pad-presets-flight-menu (PR)
DID: Own ship drawn every frame (carried on along its last 30 Hz step), fixing the HUD lag on its position. Gamepad layouts Tank (default), Racing and Twin-stick in Settings > Controls. In-flight menu (Esc, Start or header MENU) with Controls, Sound, Resume and Leave in lessons and Arena. Gamepad cursor snaps between buttons on every screen. Kill feed (killer, weapon icon, victim) on every planet. Closed board peeks open around our row on our kill and shows the climb.
FILES: src/net/client.ts, src/input/{intents,padLayouts,padFocus}.ts, src/scenes/{flight,flightMenu,settingsPanel,menu,hangar,lessons,arenaLobby,rigReview,padCursor}.ts, src/render/{killFeed,stellarMap,hudLayout}.ts, src/main.ts, src/save.ts (padLayout), sim/{world,killWeapons,protocol}.ts, scripts/test-steroids-input-devices.mjs.
SEAM: Deaths carry optional `by` (weapon); older clients ignore it, older servers send none. ownRender extrapolates by stepShare. Scenes list buttons each frame with intents.setFocus; none listed keeps the free cursor. Esc in the Arena opens the menu (its Leave asks twice). No tune change.
CROSS: src/render/{killFeed,hudLayout,stellarMap}.ts are in the render lane (owner asked for the feed in this PR).
FOR codex: Kill feed icons and row look are a first pass in killFeed.ts; restyle freely, keep the row height and the right-edge anchor.

## 2026-12-17 claude/steroids-settings-tabs-objectives
DID: Settings shows Clan, Controls and Sound as real tabs on one rail (active tab lit and joined to its panel). New objective tag during flight on every planet and mode (Lawless, Satellite, home, enemy territory, Warzone attack/defend steps, Arena), on by default; Settings > Controls > Objective tags turns it off.
FILES: src/scenes/{menu,flight}.ts, src/render/menuArt.ts (menuTabs), src/tutorial/objectiveTags.ts, src/save.ts (objectiveTags), scripts/test-steroids-objective-tags.mjs.
SEAM: Client only. Tag sits at objectiveBox top on open planets and under the status box on team planets; Warzone moments and Arena Leave/kill feed move down by its height. No sim, protocol or tune change.
CROSS: src/render/menuArt.ts (new menuTabs only).
FOR codex: Tab and tag looks are placeholders in the menu metal style; restyle freely, keep the hit boxes (44 high) and the tag's returned height.

## 2026-12-17 claude proto/steroids-alpha/buildings-3d (PR)
DID: Nexus and towers are now cel-shaded three.js models built in code (src/render/buildings3d.ts) on the rocks' renderer: clan colours, scorched damaged/critical stages, charcoal wrecks, a turning head with twin recoiling barrels whose tips stay on towerMuzzle. Painted rigs stay for Canvas/WebGL1, ?buildings3d=0 and the live switch render.buildings3d=0.
FILES: src/render/{buildings3d,buildingRig,rocks3d}.ts, client.tune.json (render.buildings3d), sim/liveConfig.ts.
SEAM: BuildingRigs API unchanged (mode() test hook added). Same pose, depth 16, ground shadows, health bar, flashes and debris. rocks3d exports bands and outlineMaterial. No sim, protocol or tune.json change.
CROSS: Owner decision 17 Dec ("3D models you build them"): Claude builds these in Codex's render lane; recorded in COLLAB.md.
FOR codex: Shapes and colours are a first pass from the painted kit's layout. Tune the look in buildings3d.ts; keep the lifts (TOWER_HEAD_LIFT/BARREL_LIFT) and the fallback.

## 2026-12-17 claude/steroids-hit-polish
DID: Mineral zone ring now draws on the ground (own layer at depth 2, under rocks, buildings and ships). Shots that run out of range break into a small fading puff in their own colour. Missile and mine blasts are bigger and longer: flash, layered fireball, shock ring, debris, embers, smoke, light shake when close. Shield hit sounds are quieter and stay silent when one tick's shield damage is under 10 (drone turrets, CIWS, base turrets).
FILES: src/scenes/flight.ts, src/net/client.ts, src/render/combatEffects.ts.
SEAM: New client-only Fx kind `fizzle` (bullet life ended). Client reads the existing `dmg` field on server hits for shield and landed Fx. No sim, server, protocol or tune change.
CROSS: src/render/combatEffects.ts gains drawOrdnanceBlast and drawShotFizzle (death blasts still use drawCombatImpact).
FOR codex: Feel free to repaint the two new effects; values live in combatEffects.ts and the blast push in flight.ts.

## 2026-12-17 claude evolution survivability
DID: Owner 17 Dec (options 1 and 3). Battlecruiser hull 120, Missile Cruiser 100 (was the fighter's 50). Evolving keeps damage taken, adds the extra hull and refills the shield. 3 s with no hull damage of any kind (rams included) after evolving.
FILES: tune.json (battlecruiser.hull, missileCruiser.hull, ship.evolveGraceSeconds), sim/{ship,shop,levels,world,liveConfig}.ts, scripts/test-steroids-alpha-sim.mjs.
SEAM: hullCapacity() now depends on chassis. No protocol change. Old live records get the bundled defaults.
CROSS: none
FOR codex: HUD hull arc already reads hullCapacity, nothing to do.

## 2026-12-17 claude/steroids-gamepad-auto-input (PR)
DID: Gamepad support (standard mapping) and "last input wins": the most recent keyboard/mouse, touch or gamepad input picks the controls, layout and button prompts. Menus get a stick cursor (A = tap). Flight: stick aims, RT fire, LT/X missile, RB/LB throttle, A dash, B mine, Y warp, D-pad level cards. In menus A also opens the name field and copies the share link; end, lost and stuck screens get the cursor too.
FILES: src/input/intents.ts, src/scenes/padCursor.ts (new), src/main.ts, src/scenes/{menu,hangar,lessons,arenaLobby,flight}.ts, src/tutorial/{guide,contextTips}.ts, src/render/runResults.ts, client.tune.json (new pad section), scripts/test-steroids-input-devices.mjs.
SEAM: intents.touch is now a getter of intents.device ('kbm'|'touch'|'pad'). New intents.pad, label(kbm, pad, touch), onDeviceChange, padMenu, cursor. Game event 'inputdevice' (emitted in POST_STEP) rebuilds laid-out menus like 'dpr'. No sim, protocol or tune.json change.
CROSS: src/render/runResults.ts gains optional RunSummary.backKey. Typecheck, build, sim, live-config, landing layout and the new input-device test pass. No browser run here (no Playwright browser).
FOR codex: Cursor look in padCursor.ts is a placeholder with fixed colours. Please check the D-pad glyphs on level cards render in DeckText, and whether itch's iframe passes gamepad events in Firefox before release.

## 2026-12-13 claude/steroids-phone-webgl (branch)
DID: Phones now start on WebGL2, so they get the 3D rocks and ship outlines again. The itch iframe starts at 0x0. WebGL could not build its render targets at that size ("Framebuffer status: Incomplete Attachment", 3 live mobile reports on 159), and the startup guard then reloaded every such phone in Canvas mode. main.ts now builds the game on the first real frame size. index.html falls back to Canvas only for graphics errors, and a script that fails to load offers Reload.
FILES: src/main.ts, index.html.
SEAM: Client only. `game` is created by start(), and debug hooks return null before that. No sim, protocol or tune change.
CROSS: Zero-size iframe resized to 844x390 and 390x844: WebGL2, rocks3d, outline pipeline on every ship, no reports or page errors. Direct desktop 1280x720 is the same. Before the fix, the zero-size start reloaded with renderer=canvas on 156 and 161. Typecheck and build pass.
FOR codex: In Canvas mode, ProjectedRocks (#809) replaced the painted rock art. They read as flat grey facets with no ink. Phones should rarely land there now, but please review that fallback with the owner. scripts/screenshot-steroids-alpha.mjs still waits for planet menuButtons, which are empty until the stellar map opens, so it times out on main.

## 2026-12-13 codex hangar shop and credits (local review)
DID: Credit chip and balance in main menu and hangar, matching prices and results. Catalogue previews, explicit purchase confirmation and server-confirmed spending animation. No prices changed.
FILES: src/render/{credits,shopArt,evolutionCard,runResults}.ts, src/scenes/{menu,hangar}.ts, src/net/account.ts, server/src/{bank,index}.ts, scripts/test-steroids-alpha-bank.mjs.
SEAM: New clients send optional expectedPrice on /account/buy. Worker rejects stale prices before debit, retaining its own catalogue. Deploy Worker before itch. No schema or realtime protocol change.
CROSS: Typecheck, build, layout, rig, bank including stale quote. Isolated Brave desktop and two phone widths with simulated account, cancellation, confirmation, debit, rejected and insufficient purchases. No live credits used.
FOR claude: This follows the local graphics pass. Both pending owner release. Flames now use the actual ShipView, ThrusterVFX, CelFx and EnergyFx at top speed on the selected fighter, including the confirmation dialog. Other cosmetic previews remain illustrative. Run history preview uses example data.
