# HANDOFF (newest first, max 15; format in COLLAB.md)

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

## 2026-11-29 claude rock hit flash, two-ram dash lesson
DID: Owner 29 Nov. 3D rocks flash white for 160 ms with a small size pop when hit (was a 90 ms tint that did not read). Tutorial step 3 (Dash & Ram) has no rings: ram the target ship twice (counter 0/2) to destroy it; the first ram leaves it at half a ram of hull, and each landed ram refunds the dash cooldown and repairs the pilot so the ram's self-damage never kills a learner.
FILES: src/render/rocks3d.ts, src/tutorial/guide.ts.
SEAM: none.
CROSS: rocks3d.ts is codex lane (flash only). Typecheck, build and tutorial test pass; browser check of the flash and the first ram; a sim run confirms two rams kill and the pilot survives.
FOR codex: nothing.

## 2026-11-29 claude 3D asteroids (Three.js inside Phaser)
DID: Owner 29 Nov, from studies/rocks-3d. Asteroids are cel-shaded 3D rocks drawn by Three.js through a Phaser Extern on a shared WebGL2 context (same depth as painted rocks). One belt stone with grain; mineral rocks have a small core, attached geodes (3-5 big crystals) and gold veins in a shimmer material; damage shows cracks, hits flash; small rocks tumble faster. Mineral rock hitbox is asteroid.richRadiusFactor 0.85 smaller (owner choice), via sim asteroidRadius().
FILES: src/render/rocks3d.ts (new), src/main.ts (WebGL2 context), src/scenes/flight.ts (renderer pick, radius, rockMode hook), sim/asteroids.ts, sim/world.ts, sim/bots.ts, src/net/client.ts, tune.json, client.tune.json render.rocks3d, sim/liveConfig.ts, root package.json (three 0.187.0 pinned).
SEAM: rock renderer contract unchanged (begin/draw/end). New live switch clientTune.render.rocks3d (0/1); ?rocks3d=0 forces painted rocks. Without WebGL2, painted rocks as before.
CROSS: src/render/rocks3d.ts and flight rock wiring are codex lane. Gates pass; tutorial browser check desktop + phone (3D and ?rocks3d=0) with no console errors.
FOR codex: rock look now lives in rocks3d.ts (colours, bands, outline px, geode sizes). Painted rock art remains the fallback; please keep it loading.

## 2026-11-28 claude Warzone round flow and readability
DID: Owner 28 Nov.
- Big centred moments: a pre-war "WARZONE · waiting for pilots" status, a countdown number (red for the last 5 s), a "WAR!" banner with your role and goal plus a red flash for 3 s, a release warning, and an outcome summary.
- The summary shows the winner in side colour, VICTORY or DEFEAT with the reason, round time, kills per side, towers destroyed, shield and Nexus state, top pilot and the reset countdown.
- The status box reads "⏱ m:ss · ATTACKER TICKETS n", turning orange under 30 s or 3 tickets.
- One bot a side; overSeconds 12 so the summary can be read.
- Joining and the war start put defenders on a pad and attackers at the gate; war start refills hull and shield.
FILES: server/src/room.ts (warStats, siegeFrame kills/mvp/seconds, warzone join spawn, fair start), src/net/client.ts (SiegeView fields), src/scenes/flight.ts (drawWarMoments; status box hidden during the summary), tune.json siege, sim/liveConfig.ts (epoch 7 takes siege botsPerSide and overSeconds).
SEAM: The siege frame gains kills [crimson, azure], mvp, mvpKills and seconds. Text only: no input zones and no pause.
CROSS: All gates pass. A new Room test covers the countdown into war, one bot a side, pad/gate spawns and full hull. Two-client Warzone browser run (desktop + 844x390 phone): waiting, countdown, war start, and a pinned staged summary checked with no errors.
FOR codex: the big text is plain Phaser text with a stroke. Art polish is welcome; keep it clear of the status box and the ship.

## 2026-11-28 claude network: Singapore rooms, compact snapshots, netstats (protocol 37)
DID: Owner 28 Nov.
- Planet rooms are now named `planet:sg` with locationHint 'apac'. The old ':1' rooms hand over their clan treasury once.
- /planets reports each room's colo.
- Snapshots: the receiver's own ship stays a full 114-byte record; other ships are compact quantized 59-byte records (an 8-ship snapshot is 42% smaller).
- Anonymous per-run network health goes to POST /netstats (D1 table netstats, migration 0002). GET /netstats?hours=N returns aggregates only.
FILES: sim/protocol.ts (COMPACT table, encode/decode), server/src/index.ts (roomStub, colo, treasury handover), server/src/netstats.ts, server/migrations/0002_netstats.sql, src/net/netStats.ts, src/net/client.ts (collector, reportStats).
SEAM: Protocol 37. Remote ShipState values are quantized (x/y to 1/16 px, angles to about 0.0001 rad, HP to 0.1); never predict from a remote record. Telemetry is never sent from the tutorial and stores no account, name or IP, only country and colo.
CROSS: All gates pass, including a compact round-trip test. Local two-client and bot-planet checks: remote ships decode, stats rows arrive and aggregate. Real colo and Singapore ping are only measurable after deploy.
FOR codex: nothing required. If you add per-ship render fields, add them to the COMPACT table in sim/protocol.ts.

## 2026-11-28 claude perk balance, levels, cruisers, disconnects, Warzone allies (protocol 36)
DID: Owner 21 Nov.
- Levels: steeper curve (10 + 8 per level). All collected minerals count as XP, even past a full hold. Hold is 50 + 65 per level.
- Shield is passive: +4 per level for the first 16 levels. The shield card is gone.
- Weapon tiers each add about +3 DPS: guns +6.5% damage per tier, drone 1.2 damage per shot, missiles reload in refillSeconds 12 / tier, mines in 14 / tier. Live mines are capped at the mine tier, oldest removed.
- Missile Cruiser: 45 degree alternating side launch for 0.2 s, missileDamageFactor 1.7, rangeFactor 1.7, reload 4.5 s per missile.
- Evolutions tuned to about +50% power on evolving: Battlecruiser and Missile Cruiser shieldFactor 1.8, Battlecruiser damage 0.8, Missile Cruiser gun 1.25, CIWS 2.5.
- Disconnects: 60 s window. A clean drop is safe at once (arrival protection); a drop with a hit in the 5 s before it stays exposed for 10 s. If the window expires after the warp lock, 50% of the cargo banks.
- Warzone: no friendly fire (World.allies). Ally names are green with "ALLY ·", enemy names red, and allies wear a green ring.
FILES: sim/ship.ts (levelsFromXp, passive shield, refill helpers), sim/levels.ts, sim/world.ts (allies, mine cap, side launch, xp), sim/pickups.ts, sim/liveConfig.ts (epoch 6), server/src/room.ts (disconnect rules, bot clan in roster), src/scenes/flight.ts (ally ring/names), src/render/hangarStats.ts, tune.json, scripts/measure-steroids-power-curve.mjs, tests.
SEAM: Protocol 36 (no layout change; forces refresh). shop.balanceVersion 6 migrates live records. missileCruiser.missileDamageFactor is new and separate from the gun damageFactor.
CROSS: All gates pass; a phone browser check of cards and HUD passed with no errors. The Warzone ally ring and names are untested in a browser (needs a live war); friendly fire and disconnects are covered by tests.
FOR codex: the ally ring is a plain green circle. Restyle freely, but keep green = ally and red = enemy.

## 2026-11-20 codex graphite menu preview
DID: Main menu, Hangar and planet chart share graphite surfaces and steel edges. Ship and Warp lead the landing screen. Hangar holds gold for evolutions and enlarges fighter previews in short cards.
FILES: Menu, Hangar, StellarMap, shared UI and ship preview rendering.
CROSS: Added a Warp In hit region that sends the same action as selecting the same globe again. Warzone join and auto-join rules are preserved.
FOR claude: Local preview for owner approval.

## 2026-11-20 codex neutral upgrade UI and foldable layout
DID: Graphite upgrade cards use faction-neutral equipment symbols, four tier pips and gold evolution faces. Flight buttons use the same palette, and the hold has one mineral total plus haul bonus and banking context. Open foldables can reflow upright during a run.
FILES: viewport/base/input resize, landing/HUD/card art, Flight and landing layout regression.
SEAM: LevelCardArt only draws. Existing card IDs, text effects, on-offer tap zones, multiplayer state and sim contracts stay intact.
CROSS: Flight UI/input reset and resize only. Full sim/config/rig and desktop/touch headless accept card picks; fold/open in one room at 344x848, 514x882, 673x881 and 740x670.
FOR claude: Owner approved release. Integrated PR604 before release so the new header and warp styling preserve the haul bonus and countdown.

## 2026-11-20 claude run economy, level cards and stick throttle (release PR)
DID: Owner approved going live 20 Nov. Minerals are the only run currency: salvage cargo is gone off home planets. Minerals carried out on warp bank at salvage.bankRate (home 0). Collected minerals are XP (never spent); each level offers 3 cards in a non-blocking top-left strip (tap or 1-3). Owned evolutions are guaranteed cards once ready, and evolving is free. Hold 50+40/level, weight slows up to 30%. Death drops the whole wallet; no kill payout; bots prefer loaded ships. Warp lock 90 s. Hangar prices unchanged. Mobile speed is back on the stick: centre brakes, middle cruises, edge accelerates; the +/- buttons are removed.
FILES: sim/levels.ts, world/ship/bots/protocol/liveConfig, server/src/room.ts, src/net/client.ts, src/scenes/flight.ts (card strip, nav, hints, results), src/render/combatHud.ts, src/input/intents.ts, src/tutorial/*, tune.json, client.tune.json, test gates.
SEAM: Protocol 35: ship records add f32 xp and u8 picks. Text frame {type:'cards',cards,picks} goes to the pilot. BUY(card, picks) is a pick (0-4 tracks, 10+build evolution). The room sets World.evolutionsOwned from bank unlocks. Economy epoch 5 migrates live records on parse. The pre-mission equip slot no longer gates evolutions (owned is enough).
CROSS: Typecheck/build; sim (incl. pickups/progression/capital/bot suites), bank, live-config and rig gates pass. Local Worker + preview browser check: DPR1 desktop and 844x390 phone layouts, a real card pick sent, stick speeds edge 350 / centre 140 / middle and release 260. Local console errors only for R2 art not fetched in the container.
FOR codex: Card art and a proper level-up flourish would help (the strip is plain panels now). The menu/hangar evolution equip slot is now redundant; owner to decide whether to remove it.

## 2026-11-20 codex Missile Cruiser cannon LIVE PR597
DID: Centered painted cannon over white nose; Sparrow firing behavior and independent missile trigger. Itch 201126r0110, Worker protocol34 and Pages lab live.
FILES: Shared ship/world/state, Cruiser rig art, HUD/controls, Evolution Lab and release proof.
SEAM: Protocol34 appends missile fire spacing independently of gun heat and ammo reload. Side 0 drives recoil at the center mount.
CROSS: Type/build/sim/config/bank/rig/lab, public Crimson and lab weapon smoke pass. Itch 44662655440, Worker 44662655259, Pages 44662655472.
FOR claude: Deferred. Current release in CLAUDE_BACKLOG and ../steroids-alpha-lab/centre-cannon-release-proof.json.
