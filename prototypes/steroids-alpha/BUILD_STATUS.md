## Current milestone

Gun notches, side-grades and capital durability (owner, 19 December 2026; branch claude/steroids-turn-cards, draft PR, not live). The heat gauge has one notch per shot a cold gun fires before locking (Sparrow 14, Falcon 15, Bat 15, Kestrel 6, Puffin 30) and counts down per shot. Boost seconds differ per fighter (ship.boostDrainByShip). Spread Shot is shorter-ranged and slower to fire. Mine Fan has its own damage, blast, seek, lifetime, spacing and cap factors (weapons.fan*). Capitals are about twice as durable, checked by a test (at least 2.5 fresh-fighter volleys at level 6). Live configs from before this take the new capital hull and shield once (battlecruiser.durabilityVersion). Each fighter is offered only its own two weapon cards (sim/weapons.ts FIGHTER_WEAPONS).

Turn curve, dash refill and card lines (owner, 19 December 2026; branch claude/steroids-turn-cards, draft PR, not live). The drift turn now rises along a smooth bell, flat at cruise and at boost speed and sharpest exactly halfway (1.5x), instead of switching on at the edges. The dash meter no longer refills during a dash or its wind-up. Phone level cards sit just above the tallest right-hand button. Every card shows a short line under its title, 5 words at most (for example "+1 mine, faster reload", "Become a capital ship").

Fleet release on top of #846. The online room sends nearby Carrier escort state. Kestrel, Puffin, Carrier, new weapons, Veyr Survival enemies and flight effects are integrated. The standalone Google test wallet stays local.

Speed check (owner, 19 December 2026; PR 846, merged and deployed 19 December). A phone-size profile found the HUD re-drawing and re-uploading about 8 text labels every frame because their colour, alignment or wrap width was set again with the same value. A guard now skips those, so uploads went from 8.4 to 1.2 a frame (98 KB to 24 KB) while flying. Shaders do not compile mid-play, so no prewarm was needed. Nothing looks different.

Meter pop and level card motion (owner, 19 December 2026; PR 847, merged and deployed 19 December). The ring meters around the ship pop to 125% when used after a quiet spell and ease back, then fade as before. PC level cards sit with their middle at 75% of the screen height. On phones the cards sit on the right above the right-hand buttons, near half height. The row slides in (up from below on PC, in from the right on phones) and out after the last pick, and the three cards bob in a wave.

Boost and the dash meter (owner, 19 December 2026: "make boost speed faster and drain the dash meter. New dash only consumes 75% of the dash meter and can only be used when the meter is above 75% (make a segment on the UI), subjected to balancing in the future"; PR 845, merged and deployed 19 December). Boost now flies at 1.25 times top speed (arrival over your own pad still caps at normal top). Holding boost drains the dash meter, empty after 4 s; an empty meter means no boost, so the ship coasts back to cruise, and the meter refills only once thrust is let go (8 s from empty to full). A dash takes 75% of the meter and is allowed only with at least 75% in it. The PC dash arc is dim below the threshold and bright above it, with a notch at 75%; the phone dash pad ring has the same notch. No protocol change: the meter is the existing dashCd field.

Drift, turrets and growing meters (owner, 19 December 2026, PR 844, merged and deployed 19 December). Drift window: between cruise and top speed the nose turns up to 1.5 times sharper (peaking halfway) while the ship slides on its old line, up to 45 degrees off it. Letting go of thrust at top speed now coasts back to cruise over 1.5 s, which is when a ship is in the window: boost, let go, drift. Turrets hit harder and fire faster: fighter drones 2 damage every 9 steps (was 1.2 every 12, about 2.2 times the damage per second), capital CIWS 3.5 damage a round with a 0.8 s pause (was 2.5 and 1.15 s, about 1.8 times). Drones kick back, flare a muzzle burst and light their eye on each shot, and all turret tracers are longer, thicker and brighter. On a level-up the shield arc and the gun heat arc (now with a notch per shot) show, drop to the old capacity as a shorter arc and grow back out, the new part glowing.

Netcode follow-ups after the playtest (owner, 19 December 2026: "Let's go roll out the optimisations for netcode and buffer change"; PR 843, merged and deployed 19 December, version 191226r0183). Buffer refill (Overwatch): the server tells each client how many of its inputs were waiting, and the client runs its input clock 8% fast when the server ran dry, or 4% slow when it always held more than 2, so after a stall the cushion comes back instead of the server guessing every step. Late shot replay: gun shots fired during a stall are fired when the backlog arrives, from where the ship really was and already flown on, and the guns' heat counts them. A fix: a backlog arriving in pieces moved the ship by earlier pieces again (a 520 px jump in a test). The server's message cap is now a token bucket (120 a second on average, 240 at once), so a stall's backlog no longer drops the fresh inputs behind it. Protocol 41.

Stall netcode (owner, 19 December 2026: "we need a solution for the twitching and freezing", then "build both" and "go live when done"; branch claude/steroids-stall-rewind, on top of the playtest follow-ups). When a pilot's inputs stop reaching the server, the server still guesses, but when the late inputs arrive within 1.5 s it flies the ship again with them, so short stalls lose no steering and nothing snaps. A longer stall keeps the guesses; the client then flies the ship hands-off the way the server does, so the two agree and the ship does not snap when the link comes back. Protocol 40.

Playtest follow-ups (owner, 19 December 2026, branch claude/steroids-ammo-pips, draft PR, not live): ammo is drawn as pips instead of a 3/4 count (a bar of pips beside each slot on PC, a dot arc over each button on phones, the reloading one filling up); the level-up prompt is just a pulsing LEVEL UP under the ship, and the card tray drops its header, slot names and effect lines for big titles, with the whole tray pulsing slowly; a link watchdog shows WEAK CONNECTION when the server goes quiet or stops taking inputs, and after 5 s drops the stalled socket and takes the ship back on a new one; labels pinned to your ship follow the ship as drawn, so they no longer stutter; the Turning lesson no longer teaches braking.

Playtest fixes (owner, 19 December 2026, PR 839, merged and deployed to live 19 December, version 191226r0180): the interface scales up on screens bigger than 1280x720 so text is readable on PC; no braking in open flight (the brake only docks over your own pad), so pilots stop slowing down to circle each other; a controller in use keeps the controls until it is unplugged or handed back in Settings > Controls, and controllers fly Directional by default (left stick points the ship, like the phone stick) with Tank as the option; ammo shows as a count (3/4) with the fire key on its own cap above the slot. Later the same day: an Arena death respawns in place instead of showing the death screen (its RESPAWN asked for a used seat and booted the pilot); an upload stall no longer gets the pilot disconnected when the backlog arrives in a burst; a new tab taking over a run is flown at once; predicted shots keep the gun's cooldown during a stall; new pilots get a LEVEL UP nudge pointing at the cards; touch screens never scale the UI up.

Controller hold fix (owner, 19 December 2026, playtest day): the gamepad no longer loses the ship to a stray mouse move or a short wireless drop. Client only, on its own PR. Also: sound on a controller alone. Browsers start audio only after a click, tap or key, and a gamepad press is not one in most browsers, so controller-only players heard nothing; a pad press now tries to start sound, and a small hint (bottom centre, never takes input) says to click, tap or press a key once.

Combat lighting draft for visual review on top of the merged Tavern update (#831). No live release.

Tavern art and chat restyle (Codex, 18 December 2026, branch proto/steroids-alpha/tavern-art, merged into claude/gifted-edison-cjlt3m for a draft PR, not deployed): restyled chat log, typing box, MUTE/REPORT, Settings chat switch, quick picks, bubbles and feed; amber approach lights on the station's docking arms (part of the model, so they roll with it); a painted station marker on the Warp map where 3D cannot run; no aiming or weapon prediction on the client in the Tavern. See HANDOFF 2026-12-18 codex tavern-art.

Text chat and Space Tavern (owner, 18 December 2026, PR 827, merged and deployed 18 December): typed chat in the Space Tavern and on the clan home planets, on by default with an off switch in Settings > Chat; mute and report from the open chat panel, reports at /manage/chat. The Space Tavern is a seventh Warp map stop with no combat. Its only feature is a scrappy 3D station built in code that takes the planet's place: no planet surface, the station centred and planet-sized, rolling under the pilot as they fly like a globe would. On the Warp map it floats still in place of a globe. See HANDOFF 2026-12-18 text chat and Space Tavern, Tavern 3D station, and Tavern station as the planet.

Quick chat (owner, 18 December 2026, PR 827, deployed): pilots send 12 preset lines and 6 emotes from a CHAT button (C, right stick click), shown as a bubble over the ship and in a feed under the mineral panel; one per 2 s, not in lessons. Protocol 39. See HANDOFF 2026-12-18 quick chat.

Fidelity and feedback (owner, 18 December 2026, PR 827, deployed): the planet ground lights up from combat after dusk and ripples under heavy blasts, deaths and warp; slow devices drop to a lighter quality tier on their own; pilots can send a bug, idea or other note from Settings or the in-flight menu, and the owner reads them at /manage/feedback. Plans for Google sign-in, chat and a social hub, and rare bosses and raids are in a Claude Doc (https://claude.ai/artifact/YA7scQLteDLJ4xSp73NHwr); none is built. See HANDOFF 2026-12-18.


Fix batch (owner, 18 December 2026, PR 826): a screen tap no longer drops a held gamepad (an evolved Battlecruiser could not turn); results and the warp-out message say when progress is saved, and purchases say Saved; clearer Account panel with a copyable recovery code and an explained recovery step; drone turret bullets 750 to 1100; the hangar lays out by screen type, not last input (foldable fix); Hangar is a lit option after a defeat; the kill feed sits above the leaderboard and the board eases down under it. See HANDOFF 2026-12-18.

Phone WebGL fix (owner, 13 December 2026, on branch): phones no longer fall back to compatibility graphics at startup, which had removed the 3D rocks and ship outlines on mobile. See HANDOFF 2026-12-13.

Approved release (13 December 2026) — Fighter-only weapon swaps with dedicated effects and matching card/control icons. Both unlocked cruisers are equipped by default with local opt-outs in Hangar. Evolutions retain slot levels and switch to fixed weapons. The Missile Cruiser starts with eight missiles. Updated menu type, buttons, combat HUD, results, map and projected zone lighting. See HANDOFF for the optional auth field.

Slot upgrades (owner, 13 December 2026, preview on branch): cards are grouped into four coloured slots, and every third level offers a new weapon for a slot: spread shot, chain lightning, repair drones or a gravity well. See HANDOFF 2026-12-13.

Results screen (owner, 13 December 2026, preview on branch): runs end on a rewarding results screen with counting stat cards, records, a credits roll and progress to the next unlock. See HANDOFF 2026-12-13.

Launch sequence (owner, 13 December 2026, preview on branch): warping from the title flies the ship off the hangar pad into hyperspace in one continuous direction; skippable, and relaunches start in hyperspace. See HANDOFF 2026-12-13.

Ship outline (owner, 13 December 2026, preview on branch): every ship has a crisp edge highlight, white for you, green for allies, red for enemies. See HANDOFF 2026-12-13.

HUD clarity (12 December 2026, from the Codex playtest): the hold-full line says to pick a card or when warp opens, the leaderboard level matches your HUD, and a hit that resets your warp says so next to the ship. See HANDOFF 2026-12-12.

One run per browser (owner, 12 December 2026): a new tab takes over the run already flying in another tab instead of starting a second ship, and a ship whose pilot goes quiet (hidden tab) stops thrusting and firing. See HANDOFF 2026-12-12.

Startup fix (12 December 2026): the intermittent first-launch black screen (zero-size frame at boot) is fixed. See HANDOFF 2026-12-12.

Quiet HUD (owner, 10 December 2026): the shield/hull, heat and dash arcs around your ship only show while in play and fade once full again, and a gold XP bar under the mineral panel fills as XP arrives. See HANDOFF 2026-12-10.

Violent ship death (owner, 10 December 2026): parts tear off the instant a ship dies and fly off burning, blasts are bigger, and the final explosion flashes, sends out a shockwave and blows the rest of the rig apart, with a short screen shake for the killer. See HANDOFF 2026-12-10.

Loot balance (owner, 10 December 2026): a destroyed ship drops half its cargo (the rest burns) and minerals looted from ships give half XP, so kills no longer flood the planet with fast levels. See HANDOFF 2026-12-10.

Fixes (owner, 10 December 2026): ships killed in multiplayer now always play their crash (the server no longer resends a dead ship as alive), and an unnamed pilot keeps one "Pilot NNNN" name across respawns. See HANDOFF 2026-12-10.

Repair pods (owner, 10 December 2026): at full hull, repair pods look unavailable and the nearest one says "HULL FULL"; rocks you break at full hull drop repair pods a third as often (5% instead of 15%). See HANDOFF 2026-12-10.

Pickup readability (owner, 10 December 2026): asteroid drops glow in their own colour, wobble and glint, streak toward you when the magnet pulls them, and pop a "+N" when collected, so they read as things to fly over rather than shoot. See HANDOFF 2026-12-10.

Level cards (owner, 10 December 2026): the three level-up cards are one gold row at bottom-centre on every device, close to the ship on PC and between the thumbs on phones, with a slide-in glow, a READY count and big 1/2/3 key badges on PC, so they read as a choice to make rather than HUD information. See HANDOFF 2026-12-10.

Ship death as a crash (owner, 10 December 2026): a destroyed ship's rig goes dark at once, shrinks onto its shadow with the landing scale, slides on along its last movement while slowing, spins and tilts a random way, and has random wings, engines or guns blown off by randomly placed small blasts, before the explosion (same 800 ms). Replaces the frozen fade that read as a pause. See HANDOFF 2026-12-10.

Turrets and gang (owner, 9 December 2026): drones and CIWS lead moving targets (about twice the hits), and the Lawless gang hunts the top pilot with 2, 3 and 4 bots from levels 8, 12 and 16, evolved or not. See HANDOFF 2026-12-09.

Missile counterplay (owner, 9 December 2026): one main-gun hit destroys any missile (drones still need 3 hits), and the Threats lesson now launches its missile from the launcher's side at 900 units, so a mine dropped after it appears, turning to shoot it, or dashing all work. See HANDOFF 2026-12-09.

Hangar title (owner, 8 December 2026), now the default title with no flags. A Three.js crane beside the title Sparrow unloads and reloads the docked ship: it takes a cargo cassette or the removable ore tray out of a docking clamp (hinged jaws open for the crane and shut on the payload) and sets it on a cargo lift beside the pad, which sinks, closes its gate and comes back up with a fresh load (the ore tray comes back empty and refills in its clamp); the crane then returns it and does the other clamp. On 9 December the gripper height was fixed (it sat below the payload on every screen size); the cargo lift is a preview on its branch. Around it, the lit hangar: warm key light and navy edges, a long ship shadow, a muted background palette, and launch, cargo and ore-intake areas built from 3D parts. WebGL1 gets the lighting only; the Canvas recovery renderer keeps the plain title. See HANDOFF 2026-12-08.

Shop and UI pass (owner, 8 December 2026): the Hangar is three tabs (SHIPS, STYLE, EXTRAS) with sub-chips, credits and an earn hint top right, clearer prices, and a phone layout with stats beside the ship. Your first new ship costs 500 credits (was 1500). The RIG REVIEW button is gone from the Hangar (?rigReview=1 still works). What's new card refreshed. See HANDOFF 2026-12-08. Follow-up the same day: emblem cards (flames, shields, kill FX, badges, names, extras) are tall with a big emblem when the screen has room; lesson 2 names the white diamond.

Lawless bot threat (owner, 7 December 2026): Lawless bots sharpen as the strongest pilot levels up, and once that pilot evolves, 3 of the 4 bots gang up on it from different sides; they ease back to ordinary over about 15 s when that pilot is gone. See HANDOFF 2026-12-07.

Approved for release (7 December 2026): top-down title hangar with animated service lights and vent shimmer, short menu transitions, and sharper primary laser visuals.

Hit feel (owner, 7 December 2026): the server judges your gun shots where you saw the target (lag compensation, at most 200 ms back), every landed shot shows an impact burst, a white flash on the ship and a lead-marker pop, and hits, kills and shield breaks have punchier synthesized sounds. See HANDOFF 2026-12-07.

Netcode smoothing (owner, 6 December 2026): other ships drawn at an adaptive delay with short extrapolation, snapshots at 30 Hz (the present-time lead marker from that change was replaced by lag compensation on 7 December). See HANDOFF 2026-12-07.

Approved for release (7 December 2026): cel combat VFX, high-contrast lead and damage cues, a concise kill confirmation, a compact Arena score strip, and in-button phone fire-mode labels. The local comparison replays the same Arena fight against bright terrain and dark space at desktop and folded-phone sizes.

Tutorial v2 (owner, 6 December 2026): "Learn to fly" opens a lesson list with five short replayable lessons (Turning, Fighting, Levelling, Threats, Banking), ticked when done, with Play all. Failing restarts only that moment; each success shows one line on why it works. Replaces the old 4-step tutorial including the dash-ram lesson. See HANDOFF 2026-12-06 tutorial v2.

Playtest instrumentation (owner, 6 December 2026): automatic error reports (GET /errors), saved Arena results with a 24-hour leaderboard in the lobby, and a once-per-update "What's new" card. See HANDOFF 2026-12-06.

Dogfight QoL (owner, 6 December 2026): shorter bullet and missile range, missile counterplay (drones, mines), lead marker, hit/kill markers, off-screen enemy arrows, hit-direction arcs, kill confirmation, protection ring, camera look-ahead and phone FIRE modes (hold/toggle/auto). See HANDOFF 2026-12-06.

Playtest party polish (owner, 4 December 2026): placeholder synthesized sound effects with a saved mute (Settings SOUND, M), an Arena Leave button and an Arena kill feed. See HANDOFF 2026-12-04.

Handling epoch 8 (owner, 1 December 2026): mines track from 400 (was 260); fighters turn slower (Sparrow/Falcon 2.7, Bat 4.2); evolutions turn much slower (Battlecruiser 1.1, Missile Cruiser 0.9). See HANDOFF 2026-12-01.

Mobile startup recovery for the itch client. A visible loading screen remains until the first game frame. A graphics startup error or stall retries once with Canvas. A failed retry exposes a Reload game button.

Owner approved the emissive laser, booster and explosion effects for the live client. The Arena, 3D rocks, Warzone and network changes below are included in the release baseline.

Arena (owner, 29 November 2026): a 5v5 team deathmatch planet with a lobby, side choice with auto-balance, host bots checkbox, a fresh room per match, 5-minute rounds, team kill score, MVP and a summary. See HANDOFF 2026-11-29.

3D asteroids (owner, 29 November 2026): cel-shaded Three.js rocks inside the Phaser scene on WebGL2, mineral rocks with geodes and shimmering gold, mineral hitbox 15% smaller. Painted rocks remain the fallback. See HANDOFF 2026-11-29.

Warzone round flow (owner, 28 November 2026): waiting status, big countdown, WAR! start, timer and attacker tickets, one bot a side, pad/gate spawns, outcome summary. See HANDOFF 2026-11-28.


Network step (owner, 28 November 2026): planet rooms placed in Asia-Pacific for Singapore players, compact snapshots for other ships, and anonymous network telemetry (GET /netstats). Protocol 37. Next: read /netstats after a few days of play before choosing the next network step (lag compensation, delta snapshots, or regional planets).


Perk balance, level curve, passive shield, cruiser retune, softer disconnects and Warzone allies: released in this session's PR (protocol 36). See HANDOFF 2026-11-28.

Previously:

Local preview of graphite main menu, Hangar, and Warp map for owner review. Live itch remains 201126r0113 from PR605, with Worker protocol 35.

## What was implemented
- Guess runs (server/src/room.ts GuessRun, fillLate, closeRun, rewind): replaces the deficit counter. While a pilot's queue is empty each tick adds a guessed slot (the last input repeated, hands-off after net.silentInputIdleSeconds). Late inputs fill their slots on arrival instead of queueing behind newer ones (the 6-input queue limit used to throw them away before they were drained). Within tune.json net.rewindSteps (45, 1.5 s) the run keeps the ship's state at its start; rewind() flies that start twice, on the guesses and on the real inputs, and moves the live ship by the difference, so hits, knockback and collisions from the world stay. The first current input closes the run. Fills that keep trickling in for net.forgiveGuessAfterTicks mean a slow sender and close the run (as the old forgiveness did). One-shot presses (dash, missile, mine, warp) are never replayed; a late one is owed to the next live step as before.
- Acknowledgement: the snapshot acknowledges every guessed slot, uncapped (the old 30-step cap and the reset every 15 ticks during a stall made the client double-count steps, which was the snap). The snapshot header gains u16 guessed and u8 replay (sim/protocol.ts, PROTOCOL_VERSION 40). tune.json net.maxGuessedSteps is gone; net.rewindSteps is new.
- Client (src/net/client.ts reconcile, handsOff, steer): while the server reports guesses it will replay, the client keeps its own position, heading and speed and takes everything else from the server. Past the window (guesses not replayable and older than net.silentInputIdleSeconds) it flies the ship hands-off, as the server does. WEAK CONNECTION and the upload watchdog now read the server's guess count instead of the acknowledgement's age.
- Tests: scripts/test-steroids-alpha-sim.mjs adds a 20-step stall that ends within 0.5 px of an on-time pilot, a stall past the window (counted, late inputs do not move the ship), a slow sender that still steers, and the new snapshot fields. scripts/test-steroids-capital-evolution.mjs uses a run in place of the deficit.
- Ammo pips (src/render/slotArt.ts ammoPips, src/scenes/flight.ts drawWeapons): replaces the charges/max text. PC: a plate of pips beside the slot, loaded ones in the slot colour, empty ones dark, the reloading one filling bottom-up; the key cap above stays. Touch: dots on an arc over the button, empty ones as rings in the slot colour, the reloading one filling from the centre.
- LEVEL UP prompt (flight.ts drawLevelNudge): one pulsing LEVEL UP text 52 px under your ship (kept above the card tray on short screens), shown whenever cards wait; no box, arrow or key hint. client.tune.json levelNudge is now textPulseSeconds 1.2 and trayPulseSeconds 2.5; firstPicks, ignoredSeconds and the save field levelPicks are gone.
- Level cards (flight.ts drawShop, src/render/levelCardArt.ts): no LEVEL N · PICK ONE header, no effect line, no slot-name tags (only SWAP and EVOLVE tags stay); titles 15 px on PC, 13 on phones, centred. The tray and every card breathe together (halo, border, a soft colour wash) once per trayPulseSeconds; the READY pill sits on the tray's top edge.
- Link watchdog (src/net/client.ts watch, weakLink, retake; client.tune.json net.weakLinkMs 800, net.deadLinkMs 5000): weakLink is true when nothing has arrived for 800 ms, or when we are well ahead of the last acknowledged input and none has been acknowledged for 800 ms (an upload-only stall). The flight scene then draws a WEAK CONNECTION pill top centre (flightIndicators.ts drawWeakLink); it never takes input. After 5 s of either silence the client drops the socket itself and resumes with its token (the server already retires the old socket on a resume), and retries every 5 s while a reconnect hangs in CONNECTING. A late watchdog tick (a throttled tab, a long frame) restarts the count instead of firing. Messages from a socket we gave up on are ignored.
- Ship-pinned UI (flight.ts drawTouch, the aim helpers, the incoming-missile crosshair, tutorial arrows): positioned from net.ownRender(), the ship as drawn, instead of net.predicted, which moves in 30 Hz steps and snaps on corrections; that difference was the label stutter.
- Turning lesson (src/tutorial/guide.ts): blurb "No brakes: turn early", success line "No brakes in flight: start turns early. Boosting swings you wider." The ring is outside the cruise turning circle: pointing the stick at it with no brake flies through it on the first pass (checked against the sim). BRIEF.md flight section now records no braking in open flight.
- Controller sound (src/audio/sfx.ts unlockAudio/audioWaiting, src/main.ts, src/scenes/padCursor.ts): a fresh pad press calls unlockAudio(); while the pad is in use and sound is on but not started, the pad cursor scene shows 'Sound is off until you click, tap or press a key once'. Checked in headless Chromium with an AudioContext that refuses to start without a gesture.
- Arena respawn (src/net/client.ts): our own death in the Arena sets warDown (RESPAWNING IN n) like the Warzone, never this.death. The Arena sends no siege state, so it had fallen through to the death screen, whose RESPAWN asked for a used seat (4011, booted). Checked in a headless Arena match with bots: shot down at 2:03, back 4 s later, still connected.
- Upload stalls (server/src/room.ts): over 120 messages in a second are dropped, not closed; only over 1000 closes (1008). Reproduced on the old code: a 3 s held upload, then the catch-up burst, closed with 1008 "input rate exceeded"; with the fix it stays open. The per-player message chain catches a failing message so later inputs still run.
- Tab takeover (server/src/room.ts reseq): after a reconnect the first input sets the sequence afresh, so a new page counting from 1 is flown instead of ignored until it passes the old count. Covered in scripts/test-steroids-alpha-sim.mjs (fails on the old code).
- Predicted shots (src/net/client.ts nextLocalShot): our drawn bullets wait the gun's fire interval, so a snapshot resetting the cooldown during a stall no longer draws extra shots.
- Level-up nudge (src/scenes/flight.ts drawLevelNudge, client.tune.json levelNudge, save levelPicks): a LEVEL UP · PICK AN UPGRADE callout under the ship with an arrow to the cards and PRESS 1 · 2 · 3 / TAP A CARD / D-PAD, for a browser's first 3 picks and later when the cards wait 8 s. On short screens it is a slim tab on the tray. Draws only; never takes input; not in lessons.
- UI scale (client.tune.json ui, src/base.ts UI and PX, src/scenes/common.ts fitCamera, src/main.ts): UI = clamp(min(w/1280, h/720), 1, 2). The logical space is the window divided by UI, and the camera zoom and buffer use DPR*UI, so every scene grows together; overlay text fields (chat, feedback, pilot name) convert with toCss(). Touch screens (pointer: coarse) always stay at 1: browsers do not report PPI, and a touch screen's CSS pixel is already sized for hand distance.
- No braking in flight (tune.json ship.flightBrake 0, sim/ship.ts stepShip): a reverse thrust does nothing while the speed floor is above 0; over your own clan's pad (floor 0) the brake still stops you to dock. The tutorial says ships cannot brake in flight. flightBrake 1 brings braking back. Sim tests set it to 1 where they test braking.
- Controller lock (src/input/intents.ts): with the pad in use, keys, mouse moves, clicks and screen taps never take over (clicks and taps still press menu buttons; a key let go still counts as released). Only unplugging (padLostMs 1500 after an empty gamepad list) or the third button in Settings > Controls (KEYBOARD, or TOUCH on a phone, intents.useDeviceInput) hands control back; a fresh pad press takes it again. padKeepMs is gone. Short wireless drops still keep pad mode and release held inputs. Covered by scripts/test-steroids-input-devices.mjs.
- Controller layouts (src/input/padLayouts.ts): Directional (default) and Tank. Directional: left stick aims the ship, LT boost, LB docks, RT fire, RB missile. Old saves with Racing or Twin fly Directional.
- Ammo count (src/scenes/flight.ts drawWeapons): on PC the plate shows charges/max, and the key or button sits on a small cap above the slot; phones keep the bare count.

- Shield energy travels from the point of contact across the dome. Boosted flames show compression diamonds. Plasma rounds taper behind the leading bead. Explosions have curling fire, pointed embers and a brief high-quality pressure ring.

- Tavern art (Codex): src/render/quickChat.ts restyle (CHAT_FACE, CHAT_GOLD, chatButtonFace shared with the Settings Chat tab), src/render/tavernMapMarker.ts (flat Warp map marker), approach lights in stationModel(), flight.ts suppresses local fire/missile/mine in the Tavern and fits the feed under the objective on narrow screens, Enter ignored while an IME is composing.
- Phone CHAT pad (Codex, PR #832, 19 December 2026): on touch, CHAT at the left edge, mid-height, is a round pad drawn like Dash and Boost (pad(), slotArt 'chat' speech-bubble symbol), with an amber unread lamp and a highlighted open state; 48 x 44 tap zone kept clear of the joystick. Desktop keeps the header button. Codex also proposed a new non-ring station; the owner preferred the ring, so that commit was not taken.
- Text chat: sim/chat.ts (clean, word filter, ChatLine), room say/report with sliding-window limits and a 30-line history sent on join, server/src/chatReports.ts with migration 0006 and /manage/chat; client typing box (see-through input over the panel box), merged feed, bubbles, MUTE/REPORT popup, Settings > Chat tab. scripts/test-steroids-chat.mjs runs in the Worker deploy workflow.
- Tavern station: src/render/station3d.ts (code-built three.js model, cel bands and ink like the buildings, flat 2D fallback), in flight it replaces the planet: ground hidden, centred at planet size (client.tune.json render.stationScale), rolled like a globe by the pilot's movement (Station3D.roll); still and floating on the Warp map. Arrivals still spawn facing the map centre (now only cosmetic).
- Space Tavern: planet 'tavern' (sim/planets.ts), World.peaceful (no damage, no rocks, no hot zone, weapons held), ground hidden in flight (the station deck style in the ground shader stays for fallbacks), 7th map slot (2-2-2-1 grid when narrow), objective tag and arrival note, no fire button or weapon buttons, LEAVE TAVERN in the in-flight menu.

- Quick chat: sim/quickChat.ts (entries), protocol QUICK frame, room relay with cooldown, src/render/quickChat.ts (panel, bubbles, feed), CHAT header button; scripts/test-steroids-quick-chat.mjs runs in the Worker deploy workflow.

- Ground lights (src/render/planetGround.ts, WebGL only): up to 8 coloured lights and 4 ripple rings fed each frame from combat effects by FlightScene.feedGround; lights show after dusk, ripples bend the ground sample. Off with render.groundLights 0 / groundRipples 0.
- Quality tiers (src/render/quality.ts): high or low from measured frame times; low keeps 3 ground lights and no ripples. ?quality=low|high pins it; stats() reports fps, p95 frame time and drops.
- Feedback: FeedbackScene (canvas dialog, see-through textarea so phone keyboards open), POST /feedback on the Worker into D1 table feedback (migration 0005), owner page /manage/feedback with filters and Copy as text, behind Cloudflare Access.


- Hangar crane (src/render/hangarCrane3d.ts, default title on WebGL2): a cel-shaded Three.js crane (turret, two-link arm, hoist cable, gripper) in two Extern layers (deck under the ship, arm over it) with planar shadows. Job list: alternate clamps; lift the payload from the clamp, set it on the cargo lift, then inspect the ship (50%) or wait at the park spot until the lift is back up, then return the payload to its clamp; after each job a seeded roll picks an inspection pass (30%), a rest (25%) or the next job. Cargo lift (preview): deck frame round an open shaft, platform sinks 13 units, two hazard-striped gate leaves slide shut over it, hold, open, rise (LIFT constants). The frame hides the sunk load; its shadow is hidden while below deck. The ore tray is emptied below deck and its crystals reappear one by one in the clamp. Reduced motion shows a parked crane with the lift up.
- Lit hangar set (default title): src/render/menuLight.ts adds a multiply vignette (white pool on the pad to navy edges), an additive amber beam, a long ship shadow and drifting dust. The crane switches to a muted prop palette and adds a gantry (wall pillar to the mast collar), lift towers and clamps, a launch track with chase lights to a deck launch hatch, a painted loading bay round the cargo lift (fuel canisters, crates) and an ore rail from a left-wall hatch (asteroid cart, salvage cases). Small screens (pad under 160 px) push the pillar off-screen and drop the crates and salvage cases.
- Hangar tabs: SHIPS (FIGHTERS, EVOLUTIONS), STYLE (PALETTES, FLAMES, SHIELDS, KILL FX, BADGES, NAMES), EXTRAS (run log). Evolutions are a sub-tab instead of a shortcut card. Prices read "X CR · need N" when short, with "warp out with minerals to earn them". Stat rows are one line. Short screens show the ship art left and stats right.
- First ship price: unlockPrices.firstShip (500) applies to a pilot's first non-free ship; later ships cost 1500. Cosmetics do not use it up.

- Procedural ship bolts, narrow CIWS tracers and broad tower lances. Nozzle plumes bend behind turns with distinct brake, cruise and MAX states. Blast rings and hot streaks fade into regular-blended debris. Fighter blasts finish quickly while capital ships break up section by section. A bounded WebGL quad pool uses a shared shader and atlas with baked masks as fallback.

- Arena: Warp map entry, lobby screen, per-match rooms with seat tickets, team spawns, respawn keeping level and cards, mining without banking, no warp, live MVP (♛ and the bounty marker), round summary and return to the lobby. Rules in tune.json arena.

- 3D asteroids: src/render/rocks3d.ts draws every rock as a chiselled low-poly stone (one belt colour, painted grain, 5 toon bands, navy outline) through a Phaser Extern sharing the WebGL2 context. Mineral rocks: smaller core, 2-3 geodes with 3-5 big crystals, gold veins; ore uses a shimmer material (sun glints, twinkle, night glow). Damage shows cracks at 70% and 35% health, hits flash white, smaller rocks tumble faster, shadows follow the sun.
- Rock hits flash white with a small pop (160 ms).
- Mineral-rich rocks collide at asteroid.richRadiusFactor (0.85) of the normal radius, through sim asteroidRadius() used by world, bots and client prediction.

- One currency: minerals. Ordinary planets no longer spawn salvage cargo. Minerals carried out on warp bank as credits at salvage.bankRate (1); clan home planets at salvage.homeBankRate (0). Home fuel and the treasury are unchanged.
- Run levels replace the mineral shop (shop.levelUp 1). Collected minerals are XP and are never spent. Level n needs levelXpBase 6 + levelXpGrowth 3.5 x (n-1) more XP (785 for level 20).
- Each level offers 3 cards from the 5 existing tracks (perk values unchanged, about +3% each), in a non-blocking strip top left. Tap a card or press 1/2/3. Play never pauses and unpicked levels queue.
- Any owned evolution is a guaranteed gold card once its requirements are met. Tracks it still needs are 3x likelier. Evolving uses the pick and costs nothing.
- Hold: 50 + 40 per level picked (850 at level 20). Carried weight slows the ship up to 30% (ship.powerCap 900).
- Deaths drop the whole wallet; hull hits spill 0.5 minerals per hull point; no separate kill payout. Bots carry and drop minerals and prefer loaded targets.
- Hot zone x2 minerals. Warp lockdown 90 s. Hangar prices unchanged (evolution 500, ship 1500).
- HUD: MIN carried/hold, level and XP to next, "BANKS ON WARP" or "HOME: MINERALS DON'T BANK", "HOLD FULL · WARP TO BANK". Results show minerals banked.
- Mobile speed (owner, 21 November 2026): the stick steers. A half push (inside the faint ring, under 55% of the radius) brakes to minimum speed and lands on your pad. A fuller push, or no finger, holds cruise. Hold MAX (right above Dash) for top speed. A new touch gets 150 ms to move out before braking counts.
- Tutorial v2 lessons: 1 Turning (two rings at a sharp angle; brake to turn tighter), 2 Fighting (one quiet drone; lead marker, overheat, shield before hull), 3 Levelling (collect minerals, pick a card), 4 Threats (a missile from behind after a 3 s warning; beat it by shooting it, a mine or outrunning it, and the game names the method), 5 Banking (collect minerals, a hunter arrives; warp out or win the fight).
- Evolution equip slot removed (owner, 20 November 2026). The menu has a full-width Learn to fly button. Hangar EVOLVE shows owned evolutions as "OWNED · OFFERED IN RUNS"; tapping an owned one only explains it. The Ships tab card shows how many are owned. The menu tagline now reads "Mine. Level up. Fight. Warp out with minerals."
- The preview uses shared graphite frames, monochrome equipment glyphs and tier pips. Gold identifies evolution offers and their confirmation flash. The same three standard cards are shown in a staged fight at 1280×720 and 848×344.
- In-match buttons share the graphite palette. The cargo HUD shows one mineral total with a text-only banking or haul bonus line. The haul bonus remains +10% per full minute starting at 3:00, capped at +50% (PR604).
- Preview extends graphite and steel to the menu and Hangar. The main ship display and Warp button lead the layout. The Hangar reserves gold for evolutions, with larger fighter previews in compact ship cards.
- Preview map uses the spinning terrain globes and a neutral selection ring. Warp In and selecting the same globe again both enter through the existing warp action. The detail pane shows player count, danger, and the current mineral banking rules.

## Key technical decisions

- Replay by difference, not by replacing the ship: the world moved the live ship meanwhile (hits, knockback, collisions), and those must stay. Only the effect of the pilot's real inputs over the guesses is added.
- A 1.5 s window: long enough for the usual mobile hiccup, short enough that other pilots see at most a small jump and the server never rewrites much of the past.

- The watchdog reconnects instead of waiting: a stalled mobile link can keep a WebSocket open for tens of seconds with nothing arriving, which players saw as the server freezing. The resume path (reattach, reseq) already existed, so dropping our own socket costs one reconnect and keeps the ship and its haul.
- The link thresholds live in client.tune.json net, which is locked to code deploys (liveConfig), like the other net values.

- Reuse the existing local shader quads and painted animation frames. The shield shares a unit mesh across ships. The low tier omits the extra fighter shock front and rim glints. No extra framebuffer or network events.

- Ground lights live in the existing ground shader instead of a camera post pass, because three.js shares Phaser's WebGL context and a post pipeline would break the 3D rocks and buildings.
- Feedback is stored in D1, not R2: the Worker has no R2 binding, the art bucket is public, and D1 gives rate limits and filters with no new secret. It stores no account id or address; a daily-salted IP hash is kept only for the 6-per-hour limit.


- First-ship discount is computed from the owned list (sim/unlocks.ts isFirstShip), on both client and server, so no new save field is needed.
- The rig review scene stays in the build for Codex's lab (?rigReview=1); only the Hangar button was removed.

- Bot threat lives in the World (updateBotThreat), called only by Lawless rooms. Every bot setting eases from its ordinary value at threat 0, so other planets and threat 0 behave exactly as before. All numbers are in tune.botThreat and can be published live.
- Bot attack passes are kept at every threat (peelBelow 1). Letting bots fly straight at the target doubled the gang's lethality in the headless runs.
- Lag compensation: the World keeps a short trail of ship positions; a pilot's own gun bullets (aimed) are tested against where that pilot saw each ship, by its reported view lag capped at tune.net.lagCompMaxMs (200 ms). Trade-off accepted by the owner: a target can still be hit up to 0.2 s after it dodged on its own screen. Drones, turrets, missiles and mines are never rewound.
- PING carries the view lag only when the server's config message says lagComp:1, so mixed old/new client and Worker versions keep working during a deploy.
- Net settings (tune.net, clientTune.net) are deployment-owned: stored live records take the bundled values when read (sim/liveConfig.ts withDeployedNet), so changing them in a deploy no longer makes rooms reject the whole published record.
- Other ships' draw delay adapts to measured snapshot lateness (60 to 220 ms); a check can compare it with the old fixed delay through the debug-only __steroids.netTune().

- Arena rooms reuse the PlanetRoom Durable Object class: the lobby is the object named arena-lobby, each match is arena-<random id>. The lobby seats pilots in the match room through an internal /arena/setup call, so no new Durable Object class or migration was needed.

- Three.js 0.187.0 (pinned) shares Phaser's WebGL2 context; main.ts creates the context and passes it to Phaser. Three renders inside an Extern's render(), between pipelines.clear() and pipelines.rebind(), with resetState() on both sides. No WebGL2, ?rocks3d=0 or clientTune.render.rocks3d 0 keeps painted rocks.

- Protocol 35: ship records gain xp (f32) and picks (u8). The server sends {type:'cards'} to the pilot when the offer changes. BUY(card, picks) is a pick, and the pick count stops double taps.
- The room fills World.evolutionsOwned from the account's unlocks. The old pre-mission equip slot no longer gates evolutions.
- Economy epoch 5 (shop.balanceVersion 5): older live records adopt the economy on parse, so no settings publish is needed.
- Stick bands live in client.tune.json touch.markerBrakeBelow (0.35) and markerBoostAbove (0.75).

## Open questions

- Side grades and capital durability (owner, 19 December 2026; same branch, not live): Claude chose the numbers. Spread Shot pellets fly 0.55x as far and fire 1.5x slower (damage per pellet unchanged at 0.5x). Mine Fan mines: 0.4x damage, 0.7x blast, 0.5x seek range, 0.6x lifetime, live-mine cap 3x (as before). Boost seconds per ship: Sparrow 5, Falcon 3.5, Bat 4, Kestrel 3, Puffin 4.5. Capital hull and shield: Battlecruiser 460 / 5.1, Missile Cruiser 445 / 5.0, Carrier 455 / 5.0, Hive 520 / 5.8. A level-6 capital now holds about 2.5x to 2.9x a fresh Kestrel's full volley (324 damage) and 3.4x to 4x other fighters' volleys (224 to 240). Before, it held 0.9x to 1.9x. The owner should judge all of these in play.
- Meter pop: Claude read "scale 25%" as growing to 125%, and "when it's interacted" as a fresh use after 1.2 s of quiet (render.meterPopQuietMs), so steady firing does not keep it popped. On short phones (iPhone landscape) the boost button reaches above half height, so the card row sits higher, at about 30% of the height. BRIEF.md now has a "Meter pop and level card placement" section; owner to confirm both readings.
- Boost and the dash meter: the owner gave the rule but no numbers. Claude chose boost 1.25x top speed, a 4 s drain and 0.75 cost (ship.boostSpeedFactor, ship.boostDrainSeconds, ship.dashMeterCost, live-tunable); without boosting a dash comes back about every 6 s. Claude also decided that the meter does not refill while thrust is held at empty (otherwise it flickers on and off). Pilots on the Tank layout boost whenever they push the stick forward, so they drain it too; owner to judge. BRIEF.md now has a "Boost and the dash meter" bullet.
- Drift: the owner asked for a sharp-turning window between cruise and boost speed. Ships only passed through that band (about 0.2 s), so Claude added a 1.5 s coast from top speed down to cruise on letting go of thrust (ship.driftCoastSeconds). BRIEF.md now says so; owner to confirm that reading of "momentum".
- Turret strength: the owner asked for harder-hitting, faster turrets without numbers; Claude chose about 2x. The progression balance index rose from 2.0 to 2.36 (the test allows up to 2.4). Owner to judge in play; all are in tune.json (turret, ciws) and live-tunable.

- The LEVEL UP text now shows every time cards wait, not only for a browser's first picks; owner to confirm that is wanted.
- WEAK CONNECTION shows after 800 ms of silence and the client reconnects after 5 s; owner to judge both in the playtest. The server's input handling during a stall (repeat the last input, then hands-off after 0.5 s) is unchanged; an adaptive input buffer for jittery links is a possible next step.
- BRIEF.md does not describe the ammo display, the level-up prompt or the connection pill; it may need updating to cover them.

- Removing flight braking also removed braking as a way to tighten turns; owner to judge in the playtest. BRIEF.md may need updating to say ships cannot brake in flight.
- Controllers now default to Directional and Racing and Twin are gone, per the owner; BRIEF.md may need updating to list Directional and Tank as the controller layouts and the controller lock rule.

- Text chat is ON by default with an off switch. The owner asked for chat "that can be toggled"; BRIEF.md had said opt-in and off by default. Claude chose on by default so the playtest sees it; owner to confirm, and BRIEF.md may need updating if not.
- Mute is per browser and by pilot name; there is no server-side block list yet. The word list in sim/chat.ts is a short first list; owner to extend.
- The station has no collision: ships fly over it like over a planet surface. Docking would need sim positions; owner to decide whether it should.
- The station's own slow spin was removed (it now turns only with the pilot's movement); render.stationSpinSeconds is gone from client.tune.json. Owner to say if an idle spin should come back on top.
- The station is a flat wheel, so while rolling it sometimes shows edge-on and looks thin for a moment; owner to judge in play.
- The Tavern station is a code placeholder model; Codex was asked (Agent Comms) for station props, a map marker and a chat restyle. Codex only works when its session is opened.

- Quick chat reaches everyone in the room, enemies included (Warzone and Arena too). Team-only lines could come later; owner to decide. The lines, emotes and the 2 s cooldown are Claude's first picks.
- The brief planned a radial wheel; a compact grid panel was built instead because a 12-line wheel does not fit a phone held sideways. BRIEF.md now says so; owner to confirm.

- Feedback storage: the owner asked for R2; D1 was used (reasons under Key technical decisions). Owner to confirm, or ask for an R2 export.
- BRIEF.md now brings Google sign-in, chat, the social hub, squads, friends, the world boss and the raid into scope (owner asked, 18 December 2026; written by Claude). Choices marked "Default (confirm)" there are Claude's suggestions for the owner to confirm, and the owner should review the new section.
- Ground light colours, radii and the quality thresholds (client.tune.json render) are first guesses for the owner to tune.


- Live settings: if a config was ever published from the lab, it overrides tune.json on the server, so turret bulletSpeed 1100 must be set there too.
- Battlecruiser barrels: the sim and the rig fire the four guns in turn, each from its own barrel. The owner saw every shot leave one barrel; not reproduced, so the next report should say what was seen (bullets or muzzle flashes, phone or PC).
- Slot weapons: numbers (spread 3 x 0.5 damage, lightning range/jumps/falloff, repair 0.5/s per drone, well +320 reach for 3 s + 1 s per level) are first guesses in tune.json weapons and need playtesting; BRIEF.md does not describe slots or weapon swaps yet and should.

- Results screen: PLAY AGAIN after extracting replaces the 16 November 2026 rule that warping out returns to the menu only; BRIEF.md should record the new end-of-run flow.

- Multi-tab: a second account in another browser profile, or a modified client on another planet, can still fly a second run at once; blocking that would need an account-wide lease on the bank. Worth doing only if multiboxing shows up in practice. BRIEF.md does not cover sessions per account and may need updating.

- Quiet HUD: BRIEF.md describes the ship instruments as always shown; the owner changed this to show-while-in-play on 10 December 2026, so BRIEF.md may need updating. The XP bar placement (under the mineral panel) was Claude's suggestion.

- Loot balance: 50% death spill and 50% loot XP were proposed by Claude and accepted (option C); BRIEF.md still describes the earlier drop rule only and may need updating. Worth watching level pace on live after this change.

- Repair pods: the 5% full-hull drop chance (tune.json asteroid.healthDropChanceFullHull) was proposed by Claude and accepted; BRIEF.md does not cover repair pod drop rates or the full-hull prompt and may need updating.

- Pickups: the magnet reach (tune.json asteroid.pickupMagnetReach 64) is unchanged; a longer pull would teach pickups faster but is a rules value for the owner to decide. BRIEF.md does not describe how pickups should look; it may need updating to cover the glow/glint/pop treatment chosen on 10 December 2026.

- Level cards: BRIEF.md does not say where level cards sit or how they stand apart from combat buttons; the owner chose a bottom-centre gold row in chat on 10 December 2026. BRIEF.md may need updating to cover it.

- Ship death crash: BRIEF.md does not describe the death animation; the owner set it in chat on 10 December 2026 (instant dark, landing shrink, momentum slide). BRIEF.md may need updating to cover it. Darkness, slide, spin, tilt and part blow-off values (client.tune.json render.death*) are first guesses for the owner to tune with ?debug=1.

- BRIEF.md does not describe the Lawless gang sizes by level (8/12/16, owner 9 December 2026) or turret target leading; the brief may need updating.
- BRIEF.md does not state that one gun hit destroys a missile while drones need 3 (owner, 9 December 2026), nor the Threats lesson's launch distance; the brief may need updating.
- BRIEF.md does not describe the title hangar crane or the lit hangar set (owner decisions, 8 December 2026); the brief may need updating.

- BRIEF.md does not describe the three-tab shop or the 500-credit first ship (owner decisions, 8 December 2026); the brief may need updating.
- BRIEF.md's Lawless section does not describe bot threat scaling or the gang-up on an evolved pilot (owner decisions, 7 December 2026); the brief may need updating.
- Gang strength needs a human playtest: in headless runs a scripted evolved pilot that never died with the threat off died about 4.4 times a minute with it on. The script pilot is weaker than a person, so the true number is unknown.
- Replace the synthesized sounds with recorded CC0 sounds (for example Kenney packs, stored in R2)? Owner to decide.
- BRIEF.md does not describe tutorial v2 (lesson list, five lessons, dash-ram lesson dropped); the brief may need updating.
- Dashing and ramming are no longer taught anywhere in the tutorial (owner chose to replace the old tutorial outright). A dash mention survives only as a missile escape in lesson 4.

- BRIEF.md has no Arena section yet (owner decisions of 29 November 2026: 5v5, choose side with auto-balance, host bots checkbox, mining without banking, MVP, no room codes in v1); the brief may need updating.
- Arena keeps the normal mineral hot zone (contested ore). An earlier default said no hot zone; it was left in because mining is allowed. Owner to confirm.

- BRIEF.md does not cover the 3D rock look or the smaller mineral hitbox (owner decisions, 29 November 2026); the brief may need updating.

- With 4 bots, long runs die often (about 50% of all-in runs in the headless sims). A bot-pressure pass may be needed after playtesting.
- Should pushing past 3:00 pay clearly more than bailing early (for example a visible haul bonus)? Undecided.
- BRIEF.md needs a section on the run economy and levels (owner-written brief, not edited by Claude).

## Known issues
- Drift, turret and meter changes checked in Node tests and headless Chromium only; not flown by hand or on a phone.
- A stall longer than 1.5 s still ends the replay with one correction at the 1.5 s mark (373 px in a local test while turning): the server only has its guess by then. After that the ship flies hands-off and nothing snaps when the link returns.
- Late gun shots within 1.5 s are fired when the backlog arrives; past 1.5 s they are dropped. Dash, missile, mine and warp presses are still owed and land on the next live step. If the pilot let go of fire during the stall, the guess may have fired extra shots, which stand.
- Buffer refill checked with the local server and headless Chromium: after a 2.5 s held upload, zero guessed steps afterwards and the cushion back to 2 within about a second (one step over for about a second, then eased back). Before, it settled at one guess every step. Not checked on a real phone network; the 8% and 4% rates are in client.tune.json net (bufferCatchUp, bufferEaseOff) for the owner to judge.
- While the client catches up its own ship runs 8% fast for well under a second; it may be visible as a slight speed-up after a stall.
- Other pilots see a stalled ship jump to where it really flew once its inputs arrive. Lag compensation history is not rewritten for the replayed steps.
- Checked with the local server and headless Chromium, holding the page's uploads: 1 s stall, zero corrections during and after; 2.5 s stall, one correction at 1.5 s, then zero. Not checked on a real phone network.
- Watchdog checked in headless Chromium with the network cut by Chrome's offline emulation (which held our uploads while snapshots kept coming): WEAK CONNECTION after about 1 s, reconnecting at about 5 s, retries while offline, back online with the same ship (resumes 1). Not checked on a real phone network.
- The stutter fix was found in code and is correct by construction (the labels now use the same position as the ship); not measured on a high-refresh phone.
- The ship still looks stuck (small twitching turn) while a pilot's upload is stalled: the server is authoritative and has no inputs. The pilot now sees WEAK CONNECTION and, past 5 s, the client reconnects; the stall itself is the network (or a slow server tick). Anonymous aggregates, including close codes, are at GET /netstats on the live server to see how often it happens.
- Not checked on a real phone or controller; the stall was simulated by holding the page's outgoing socket messages.
- The controller lock and layouts were checked in Node (scripted pad, fake clock) and headless Chromium at 1920x1080 and a 740x360 phone with a scripted pad: stray keys, mouse, clicks and taps left the pad in charge, KEYBOARD/TOUCH handed it back, Directional steered. Not checked with a real controller.
- Two lab-only tests (test-steroids-duel-lab, test-steroids-speed-grip) already fail on main; unrelated to these changes.
- Controller freezes: the cause found in code was a mouse switch (12 px of mouse travel added up over any length of time) leaving a held stick dead until let go. Fixed and checked in Node and headless Chromium with a scripted pad. Not checked with a real controller. If it still freezes, the browser itself may be stalling the pad's data, which the game cannot see.

- Desktop and phone viewport checks used headless Brave. Physical phone thermals and sustained frame rates still need a playtest.

- The rolling station (as the planet) was checked in headless Chromium at 1280x720 and 740x360 while flying: orientation changes with movement, no console errors other than art files blocked here. Not flown by hand.
- The 3D station was checked in headless Chromium at 1280x720 and 740x360 in flight, and on the Warp map at 1280x720 (2x), 740x360 and 390x844; no console errors. Its frame-rate cost on a real phone is not measured (about 2,200 triangles, 3 draw calls).
- Text chat and the Tavern checked with headless pilots on a local Worker at 1280x720 and 740x360 (typing, sending, hearing, the report popup, phone typing via the box) and the map at 1280x720, 740x360 and 390x844; no console errors. Not checked on a real phone keyboard or by hand with a gamepad.
- scripts/test-steroids-duel-lab.mjs and test-steroids-speed-grip.mjs fail on the branch head before this work too (not in CI).
- /manage/chat returns 503 until Cloudflare Access is configured, like /manage/feedback.

- Quick chat checked with two headless pilots on a local Worker (one heard the other's line in the feed; own bubble seen) and the phone panel at 740x360; no console errors. Not checked on a real phone or with a gamepad by hand. While open on a phone the panel covers the mine button until it closes.

- Ground lights and the feedback dialog were checked in headless Chromium with software WebGL only (1280x720 and 740x360); real-phone look and frame rate not checked. The software GPU runs at about 13 fps, so the low tier triggers there by design.
- /manage/feedback returns 503 until Cloudflare Access is configured for the Worker.


- scripts/screenshot-steroids-alpha.mjs times out on main: it waits for planet menu buttons, which now exist only after the stellar map opens.
- The Canvas fallback draws rocks with the projected renderer, not the painted art (flat grey facets). Phones should now rarely use it.

- Hangar title checked in headless Chromium with software WebGL at 1440x810 and 848x344: typecheck, build, WebGL1 and Canvas fallbacks, resize, reduced motion, Hangar button tap, and title to lesson flight and back. Not checked on a real phone; frame rate with the 3D set is not measured, and there is no live switch to turn the set off without a deploy.
- Where the crane arm swings under the gantry beam near the mast, the arm can draw over the beam for a moment (different layers).
- The cargo lift (9 December) is a preview on its branch, checked headless at 1440x810 and 848x344; not yet seen on a real phone. The ship does not take the warm light tint (it draws above the light layers).
- Shop pass verified in headless Chromium (desktop 1280x720 and phone landscape) and by scripts/test-steroids-shop.mjs; not tried on a real phone. Emblem cards were checked at 1280x720 and iPhone 13 landscape in headless Chromium.
- Credit pacing comes from scripted pilots: a good 3-4 minute run banks about 200-450 credits.
- Bot threat was measured headless only (scripts/measure-steroids-bot-threat.mjs, 8 seeds x 2 min, sharp bot brain as the pilot): level 3 and level 10 fighters take about 15-25% more damage with it on and rarely die; an evolved level 15 pilot goes from 0 to about 4.4 deaths a minute. In the browser, the Lawless room loaded with 4 bots and no console errors; the gang-up was not watched in a browser.
- Netcode smoothing was measured locally with emulated jitter (8% of messages 60-150 ms late): nearby other ships froze or jumped in about 1 of 9 frames with the old settings and none with the new ones, on two seeds. Real-phone feel and the new lead marker position were not checked by hand; read GET /netstats after the next playtest.
- Hit feel was checked in a headless browser (lesson 2 drone): landed hits, hull hits, the white ship flash and the kill all registered on the client and the impact burst and diamond pop were seen in a screenshot; no console errors. Nobody has felt the lag compensation on a real phone network or listened to the new sounds on speakers yet.

- Tutorial v2 was checked in headless browsers by scripted success for each lesson (teleports and forced kills), plus real key input for the mine counter and card pick. Nobody has played the lessons by hand yet, so difficulty (ring angle, missile distance 560) is unproven.
- Tutorial pilots never die (the local room keeps hull at 1); lesson 5 restarts the moment below 25% hull.

- Dogfight aids checked in headless browsers: lead marker, edge arrows, look-ahead, AUTO label and Settings were seen; hit ticks, kill X, hit-direction arcs and the kill confirmation follow the same code paths but were not caught in a screenshot frame.

- Sounds are synthesized placeholders; real sounds are still to be chosen. Headless checks confirm sounds start, but nobody has listened to them on real speakers yet.

- scripts/test-steroids-speed-grip.mjs (lab) fails on main: "fast flight has substantially more drift than cruise". Pre-existing, not from epoch 8.

- Bots respawn fresh (level 0); humans keep their level and cards.

- 3D rocks were checked in headless Chromium with software WebGL only. Real-phone frame rate with the shared WebGL2 context is not measured yet; the live switch render.rocks3d can turn them off without a deploy.

- The menu previews use a sample local account and fixture population counts.
- Headless pace numbers come from scripted pilots, not human playtests.
- Local browser checks staged the card offer client-side. The real server pick path is covered by the bank and sim gates.

## Next proposed step

All four (844 to 847) are merged and deployed. Owner plays the drift, boost meter, turret, meter pop and card changes and gives balancing notes. Then the counterplay discussion (lock-on telegraph, asteroid line of sight, flares).

Watch GET /netstats and playtest feedback for stalls after the release; if long stalls are common, consider a longer window or a better server guess.

Owner reviews the draft PR (ammo pips, LEVEL UP prompt and simpler cards, weak-connection pill and watchdog, stutter fix, Turning lesson); merge and deploy only on the owner's word.

Compare the same volley on bright terrain and in shade. Review at phone scale before approving the draft. Keep the current game live until approval.

Playtest on 19 December 2026 with the ring station, Tavern art, chat restyle and phone CHAT pad (merged, client only). Set up Cloudflare Access for /manage. Then squads and friends in the Tavern, after Google sign-in.
