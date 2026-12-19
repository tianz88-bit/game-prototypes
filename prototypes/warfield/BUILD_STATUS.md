## Current milestone
Latest (19 Dec 2026, owner: "Stop the idle redraws when nothing changed"): landing redraws
only on a change. Client only.
- Measured first: in a fight none of 187 HUD redraws in 20 s was identical to the one before (the
  clock, cooldowns, ability pulse and blinking points change at the idle rate), so the battle HUD
  keeps its 12-a-second idle redraw. On the landing menu 215 of 216 were identical.
- The landing pages now redraw only when something they show changes (page, hover, lobby, room
  code, status, settings, XP, notices) or while an animation runs; idle, they do no redraws at all.
- Fixed with it: the menu fade-in only asked for redraws once partly open, so a fade starting on a
  frame with no elapsed time stalled (it had been rescued by the idle redraw).

Latest (19 Dec 2026, owner: "Why can't the UI just draw on top of the game and only update on
change", then "Override the rule is allowed if it's a better solution"): HUD moved to its own
layer. Client only.
- The HUD canvas is now a 2D `<canvas>` laid over the WebGL canvas (CLAUDE.md records the
  exception) instead of a texture re-uploaded on every redraw (a full-screen copy, about 5 MB at 2x
  on a phone, up to 30 times a second). It still redraws only when something on it changes.
- Minimap dots and touch sticks, which move every frame over the HUD, are drawn on a thin second
  2D layer above it, cleared only while something is on it. The red screen edge, your health bar
  and the world marks stay in the WebGL HUD scene, under the HUD canvas.
- Both layers ignore pointer events; input still goes to the game canvas, and the controls test
  (which taps the real buttons) passes. Profile: the HUD texture upload (3.6% of browser time) is
  gone.

Latest (19 Dec 2026, owner: "The game is getting more chuggy, is it the netcode?" and "The game
was already chuggy before today"): stutter fix. Client only.
- Not the netcode: Conquest vs bots on the landing menu is fully local, and a CPU profile shows
  the sim, bots and networking under 1% of the time; the time is in drawing.
- Found: the load-time shader compile built every shader for drawing to the screen, but the scene
  is drawn into an offscreen target whenever it renders below the HUD's resolution (Low quality,
  or adaptive resolution stepping down on a slow phone). That target needs different shaders, so
  about 30 shaders compiled all at once mid-fight the first time it happened, plus rubble shaders
  at the first building collapse. On a phone each compile can freeze a frame for tens to hundreds
  of milliseconds.
- Fixed: the prewarm compiles for both the screen and an offscreen target, with every hidden
  object shown while compiling. Measured in the test browser over 75 s of fighting: shaders built
  mid-fight went from about 32 (mostly heavy toon and outline shaders) to about 7 small ones.

Latest (19 Dec 2026, owner: "study Defilade and advise how we can improve our game's visuals and
effects and game feel", then "make the changes that you suggest, but remember to keep latency and
browser load managed"): battlefield mess, bigger blasts, lower sun, hit feel. Client only (no sim,
protocol or server change; new tune keys are client-side).
- The battlefield keeps its mess for the round: wrecks stay where they died (up to `fx.wreckKeep`
  40, oldest go first) and burn, then smoulder (`fx.smolderSec`); craters, scorch, tank treads and
  APC tyre marks, and the dust a building collapse leaves are painted into the ground with no
  cap and no recycling.
- Bigger explosions: a shockwave ring and dark jets of thrown earth on ground blasts, dark smoke
  and missile trails that hang longer (`fx.smokeLinger`, `fx.trailSec`) and drift with a light
  wind (`fx.windX/Y`).
- Lower, warmer sun (about 40 degrees up, was about 50): longer shadows.
- Game feel: a brief white flash on a hit vehicle (`fx.hitFlashSec`), soldiers thrown by nearby
  blasts (they lie `fx.bodySec`, then sink), a small camera kick on your own cannon and on big
  shots close by (`camera.fireKick`), and distant blasts heard later and muffled
  (`audio.soundSpeed`, `audio.muffleFromM`).

Latest (12 Dec 2026, owner: "Do 2,4,5", round 5 of the suggested improvements): test
reliability. Tests and a test hook only; no gameplay change.
- The controls test reads the phone buttons' positions from the game (`pads` in the test hook,
  the same `touchPads` the HUD draws with) instead of hard-coding them, so moving the buttons can no
  longer make it tap empty screen.
- Each check prints its result as soon as it finishes, so a run that dies later still names what
  failed; a failed check also saves `fail-<check>.png` and prints the game state.
- New check: the marks over your vehicle (health bar, ammo pips) stay within 1 px of it while
  driving, guarding today's follow fix.

Latest (12 Dec 2026, owner: "Do 2,4,5", round 4 of the suggested improvements): online
smoothness. Shared sim (server and client); no protocol change.
- Other players' vehicles no longer move in uneven steps: the server applies a human's queued
  movement commands one a tick, so a burst that arrives together is spread out (a small jitter
  buffer); it applies two or three a tick only when a player is more than 2 commands behind, so a
  backlog still drains and nothing is dropped. Own-vehicle prediction is unchanged (it replays from
  the ack, which may now arrive a tick later).
- Lag compensation no longer hits a target that has reached cover since the shooter saw it: a
  rewound shot that would have to pass a standing building to reach where the target is now
  misses. In the open, shots still land where the shooter saw the target.
- Tests (sim): bunched commands move the vehicle every tick with even steps and the backlog
  drains; a rewound shot hits a target that moved into the open but misses one that moved behind a
  building (checked to fail without the fix).

Latest (12 Dec 2026, owner: "Do 2,4,5", round 2 of the suggested improvements): TDM polish.
Client and Worker (the room's round flow changed; no protocol bump: new messages only).
- TDM scoreboard: kills and deaths per player for the round (reset each TDM round; Conquest's
  running tally is unchanged). The server sends it when the round ends; the round-over screen shows
  Cobalt and Crimson side by side, you in yellow.
- Rematch: after the round-over pause a TDM room goes back to its lobby, teams kept, with last
  round's scoreboard. The host presses Start for a rematch, or changes the map or mode first.
  Open panels close and the lobby page opens on every client.
- A TDM draw has its own sting (two even phrases) instead of the defeat one.
- Tests: rooms test (run with the Worker's TEST_TDM_SEC and SHORT_TDM=1) plays a 3 s round:
  scoreboard with 6 rows and the humans' lobby ids, back to the lobby with it, teams kept,
  rematch starts. Round-over and lobby screens checked in phone screenshots.

Latest (12 Dec 2026, owner: the UI following your unit "is always lagging behind, the UI position
updates are not smooth"): fixed. Client only.
- Cause: the ammo pips under your health bar copied the bar's position, and the lock-on bracket
  its target's, before the units moved that frame, so both trailed a frame behind and wobbled
  with the frame rate. They are now placed after the units move.
- Measured while driving (test browser, about 6 fps): pips vs your vehicle wobbled up to 4.7 px
  and trailed 8 px; now steady to 0.1 px, like the health bar.
- Not moved to the 2D HUD canvas: it redraws at most 30 times a second and re-uploads, so it would
  lag more. Constant-size bars could later move to the GPU screen-space layer (where the bottom
  health bar is), which updates every frame after the camera.
- Test hook `follow` gives the screen positions of your vehicle, its bar and its pips.

Latest (11 Dec 2026, owner: "It's still too near the edge, how to aim right"; picked "Both"):
more room to aim right on phones. Client only.
- The fire button moves further in: its centre is now about 110 px from the right edge on a
  phone (was 78); the alternate and commander buttons move with it.
- Aim sticks (fire and alternate) are shorter than the move stick: a full aim takes 44 px of drag
  (new `aim.stickPx` in tune.json, on the debug panel); the move stick stays 56 px. A hard-right
  aim now ends about 66 px from the edge (was 22).

Latest (10 Dec 2026, owner: "Move the big attack button to a more centralised place so people can
drag and shoot. Also give space to secondary aim button space. Then the commander button on the
side. Reference from MOBAs"; owner picked the MOBA arc layout): phone action buttons re-laid.
Client only.
- The fire button is pulled in from the corner so a full aim drag (STICK_R) plus a thumb's margin
  fits on every side (portrait centre about 78 px from the right edge, was 62).
- The alternate weapon sits on an arc up and to the left of fire, further out (a 40 px gap, 30 on
  small screens), so each has its own drag room.
- The commander ability is smaller and moves to the right edge, above the fire button.
- One function places all three (`touchPads` in hud.ts); input hit areas follow the drawn buttons.

Latest (10 Dec 2026, owner answers): Harbor and Suburbs stay Conquest-only (not TDM arenas).
BRIEF.md now records the landing menu, tutorial, private room lobby and TDM (owner said yes to
updating it). The failed #777 Pages counter step was not re-run: re-running the job would first
redeploy the old #777 site over the live one, and the counters were already saved by the #779 and
#780 deploys (the step only raises them), so nothing was lost.

Latest (10 Dec 2026, owner: TDM maps "only 1 sector", "only allow sectors that pass", 3v3 "tune
it", about 3 minute rounds): TDM arenas, PR B of 2. Protocol v15 (client and Worker deploy
together).
- TDM is fought in an arena: one campaign district between the two yards (238 m wide instead of
  368 m: yard, the district, a 30 m open apron matching the one at the district's outer edge,
  yard). The map width is now per map (`GameMap.w`, `baseOf`, `yardOf`, `inYard(side, x, w)`);
  the flow-field grid stays full size with every cell past the arena closed. Points are hidden in
  TDM and are only where bots look for the enemy; in an arena they sit symmetric about the middle.
- The host picks the arena in the lobby (Map: < district >, arrows for the host only). The
  welcome and reset messages carry the arena, snapshots carry the point count (3 in an arena).
- Fairness soak (new scripts/soak-warfield-arenas.mjs): 100 all-bot 3v3 tank rounds per district
  at the final tuning. A district is offered only if Cobalt's win share and kill share both stay
  within 40-60%. Each district plays differently from each end, so each is built from the end that
  soaks fair (`ARENA_FLIP`: Downtown and Riverside have Crimson at the outer edge).
  | District | Cobalt wins | Cobalt kill share | Median round | Offered |
  |---|---|---|---|---|
  | Industrial | 51% | 50% | 166 s | yes |
  | Old Town | 52% | 50% | 163 s | yes |
  | Downtown (flipped) | 55% | 50% | 167 s | yes |
  | Civic Plaza | 48% | 50% | 167 s | yes |
  | Riverside (flipped) | 45% | 50% | 163 s | yes |
  | Airfield | 56% | 50% | 163 s | yes |
  | Harbor | 19% (80% flipped) | 47% (53%) | 183 s | no |
  | Suburbs | 96% (4% flipped) | 57% (44%) | 180 s | no |
- What the soak found on the way: (1) Crimson spawning right at the district's border edge with
  no apron won most rounds, and Suburbs trapped bots there (124 stuck events); the apron fixed the
  trap. (2) With the district's own points the bots fought next to one side's yard (the end point
  30 m from one yard, 50 m from the other), so that side rejoined faster and won 80-95% of rounds
  on a 2-3% kill edge; symmetric bot points fixed most districts.
- Tuning (owner asked for about 3 minute 3v3 rounds, tuned by bot tests): `tdm.tickets` 40 -> 20,
  `tdm.timeSec` 480 -> 240. Bot rounds now last 138-211 s, median about 165 s; the clock is only a
  stop (it ended 0 of 600 offered-arena rounds).
- Tests: sim test for arenas (width, 3 points, every building inside, deterministic, units stay
  in, deploys in the right yard, closed cells past the edge, 3 or 5 points in snapshots); rooms
  test for the map pick (host only, unoffered districts refused, welcome carries it, 3 points in
  snapshots); lobby browser test steps the map and checks both players build the same arena.
  Downtown and Riverside (flipped) checked in screenshots.

Latest (10 Dec 2026, owner: TDM is tank against tank, "1. perks allow. 2. out 3. loadout free in
tdm", 3v3, "go ahead for both"): TDM loadout, PR A of 2. No protocol bump (the choice message
already carries the alternate; the Worker deploys with the client since the room rules changed).
- TDM is tanks only. The deploy cards, the yard row and the loadout screen show only the tank; a
  request for another vehicle is turned into a tank by the World (`legalLoadout`), so the server,
  offline play and prediction agree.
- TDM alternates: pick one of AT missile, AT mines or Smoke screen, all free at any level (alt
  values 2, 3, 1; `EXTRA_ALTS`, `TDM_ALTS`, `slotKey`). Perks and shapes come from the Career's tank
  loadout as unlocked. Conquest still allows only alternates 0 and 1 with their unlocks.
- TDM commanders: Blitz, Wrench, Rush and Ghost (`TDM_COMMANDERS`); Lifeline, Flak, Ace and Breaker
  are out. The commander page lists only those four in TDM.
- The TDM picks are saved separately (`progress.tdm`, same save key) so they never change the
  Conquest loadout. A room switching mode resends the matching loadout.
- Rooms are 3v3 in TDM (`tdm.perSide` 3, new): the lobby shows 3 seats a side, bots fill to 3 a
  side, the room takes at most 6. The host cannot pick TDM with more than 6 in the lobby (the
  client says so; the server also refuses); a side with more than 3 moves its newest across.
- Tests: sim test for the TDM loadout (bots and a human asking for a heli, Lifeline and a Conquest
  alternate get a legal tank loadout; Conquest refuses the TDM extras; the saved picks); rooms
  tests for 3v3 seats, a crowded side moving across, six bot tanks, refusal above 6; the lobby
  browser test now opens the TDM loadout and commander pages, picks mines and checks the fire
  button changes.
- Fix found on the way: in the three-column alternate row, descriptions ran past their cells;
  they now shrink to fit.

Latest (10 Dec 2026, owner: "do rounds of recursive tests, improvements, and optimisations", one
round after the menus): test round, PR 4 of 4. Client only (no sim rule or protocol change).
- Bot soak (new scripts/soak-warfield.mjs): 30 minutes of sim time per mode, all bots. Conquest
  4 rounds, 341 vehicle kills; TDM 6 rounds, 513 kills. No NaN or out-of-map units, no bot stuck
  for 20 s, sim 0.29 ms a tick (Conquest) and 0.05 ms (TDM), worst tick 13 ms (a round reset
  rebuilding the map), largest snapshot 1,000 bytes, heap 22 MB. Nothing to fix.
- CPU profile of a phone-sized fight (new scripts/profile-warfield.mjs): the client's own
  JavaScript is about 5% of the time; the rest is rendering (software GL in the test browser, so
  its fps says nothing about a phone). No JS hotspot worth changing.
- Menus cost less: the landing pages and the lobby draw at most 30 frames a second (the battle
  behind them holds still), and those frames no longer lower the 3D resolution. Measured on a
  small viewport: 54 -> 30 frames a second, main-thread busy time 0.98 -> 0.62 s per second.
- Fix: notices never showed on the landing pages (toasts were only drawn in the battle HUD), so
  "Join the War" and "Private rooms need the game server" gave no answer. They now show along the
  bottom edge, shortened to fit a phone.
- Fix: a connection lost while in a room's lobby left a "Connecting..." page. It now returns to the
  landing and says the room disconnected.
- Tests added: the host leaving a lobby passes host to the next player (rooms test); a TDM round
  rolls into a fresh TDM round on the same front (sim test).

Latest (10 Dec 2026, owner: "let's make a TDM private room game mode with lobby, Conquest
(current)"): TDM and the private room lobby, PR 3 of 4. Protocol v14 (client and Worker deploy
together).
- Private rooms open as a lobby: everyone in the room is listed under their team (bots or empty
  seats shown), anyone can switch team while it has a free seat, and the host (first in, passed on
  if they leave) picks Conquest or Team Deathmatch and the bots box, then presses Start. Leave and
  Invite sit next to Start. Players who join after the start go straight into the war. Works on
  phone portrait, landscape phone and desktop.
- Team Deathmatch (shared sim, so server, offline World and prediction agree): vehicles only, no
  infantry waves (an APC's dropped squad still works and costs no tickets), no capture (the points
  stay neutral and are hidden in the 3D view, the HUD and the minimap; bots still use them as places
  to fight). Each side starts with `tdm.tickets` (40, new); every vehicle lost costs one. A side
  at zero loses; after `tdm.timeSec` (480 s, new) the side with more tickets wins, level is a
  draw. The district war does not move. The HUD shows the round clock where the point badges sit;
  the round-over banner reads VICTORY, DEFEAT or DRAW with the ticket score.
- TDM bots hunt: front bots head for the point nearest the closest enemy vehicle, raiders for one
  near a random enemy, defenders hold the middle point.
- Landing and How to play now say "Conquest or TDM" for private rooms; How to play has a Team
  Deathmatch section.
- New test scripts/test-warfield-lobby.mjs (preview server plus `wrangler dev`: phone host creates
  a room, desktop and landscape phone join by link, team switch, host picks TDM and starts, both
  end up in a TDM war with no console errors). scripts/test-warfield-rooms.mjs gains a lobby test
  (host rules, team swap, TDM in snapshots, late joiner). scripts/test-warfield-sim.mjs gains a TDM
  test, and now runs every test before deciding pass or fail (a test after the final check could
  fail without failing the run).

Latest (10 Dec 2026, owner: "add in the basic tutorial"): tutorial, PR 2 of 4.
- Landing entry "Tutorial": a practice ground on the offline map (tank, no bots, no infantry
  waves, tickets that never run out). Six steps, each worded for the device in use, moving on by
  itself once done: drive out of the yard; tap-fire at an outlined still tank; aim by hand
  (drag the fire button, or the mouse) at a still APC; fire the alternate weapon; use the
  commander ability; capture the nearest point. Then "Training complete" with Play Conquest or
  Main menu. A Skip button is always on the step card; nothing blocks play.
- Practice targets are still enemy vehicles at 35% health that never respawn (`World.addDummy`,
  `wavesOn`); in the tutorial they give no XP and do not count on the career.
- New tests: scripts/test-warfield-landing.mjs (preview server: every landing page on phone,
  landscape phone and desktop, war paused on the landing, Main menu returns) and
  scripts/test-warfield-tutorial.mjs (dev server: all six steps with touch input).

Latest (10 Dec 2026, owner: "add the missing menu elements like landing, game modes, dont jump
straight to the game", a campaign page, a separate career page, how to play): landing menu, PR 1
of 4 (then the tutorial, TDM private rooms with a lobby, and one test-and-fix round).
- Landing on every load, after the intro (?offline=1 still goes straight in, for tests): Join the
  War (shown disabled, "coming soon": the persistent war waits until big battles run smoothly,
  owner 10 Dec 2026), Conquest vs bots, Private room (disabled when the build has no server),
  Campaign, Career, How to play, and Sound / Graphics toggles. The offline war is built behind it
  and holds still (no sim time passes) until a mode is picked; the battle HUD is hidden under it.
- Campaign page: the 8-district chain with owners, the two front districts, the next battle,
  districts held and campaigns won; "Fight this battle" starts Conquest.
- Career page: level, XP bar, lifetime numbers (vehicles destroyed, infantry, deaths, points
  captured, rounds, rounds won; new `stats` in the save, same key, old saves read as zeros) and
  the full unlock track, owned / next / locked, paged on short screens.
- How to play page: controls for the device in use, the round, the vehicles, the modes (two
  columns on a landscape phone).
- Pause menu gains "Main menu" (leaves a room if in one).
- Fix: a tap on an open panel used to go to a battle button drawn under it first (the pause menu's
  bottom row over the fire button on a landscape phone). The topmost button now wins.
- Controls test presses menu rows by name instead of fixed positions (test hook: `buttons`).

Latest (9 Dec 2026, owner: turrets and the heli "randomly rotate and face the wrong side" when
steering with the left stick only and tapping fire; the 2D intro "shows 3 boxes in a glitchy
scene"): one PR, client only (no sim or protocol change).
- Aim bug: a tap held the target's old ground spot for a flat 2 s, so the turret (and a heli's
  whole body) swung toward empty ground as you drove past, then snapped back. A tap now follows
  the tapped unit (vehicle or soldier) and lets go `aim.releaseSec` (0.4 s, new) after the burst.
- Left stick only, ground vehicles (owner said yes, 9 Dec 2026): the turret follows the outlined
  auto target; with none it faces the way you drive. The heli still faces where it flies.
  Measured on a phone viewport next to an enemy: turret within 0.02 rad of the target (median),
  7 of 7 fire-button taps fired.
- Intro: on a slow connection the convoy started before its art arrived and played as flat blue
  placeholder boxes. It now holds on black ("Tap to skip") until every layer is in, up to
  `intro.artWaitSec` (3 s, new); if the art is still missing then, the intro is dropped and the game
  starts. Reproduced and checked in Playwright with the vehicle PNGs delayed 4 s and 1.5 s.

Latest (9 Dec 2026, owner: "All weapons should chip at its least effective state", "mines more
menacing", "vehicles more fluid to control"): one PR, sim and tune.json (server, offline war,
prediction and bots all follow).
- Chip damage: every damaging weapon now does a small amount to the targets it used to pass
  through. Shots used to skip any unit whose multiplier was 0; those units now take the hit.
  New multipliers: cannon vsAir 0.4; ATM vsAir 0.25, vsCreep 0.25; gun pod vsAir 0.3; rockets
  vsAir 0.25; AA gun vsGround 0.55, buildingMult 0.05; AA missile vsGround 0.4, vsCreep 0.25,
  buildingMult 0.05; SAM vsGround 0.35, vsCreep 0.25, buildingMult 0.05; mines vsCreep 0.5.
  Off-role, a full mag does 1-5% of a vehicle. Mines stay 0 against helis (they never trigger
  under air). Smoke and squad drop do no damage, unchanged.
- Mines: damage 300 -> 450, trigger radius 3 -> 4.5 m, blast 3 -> 4.5 m, and the blast now also
  hits other enemy ground vehicles inside it (half damage) and infantry (vsCreep 0.5). A tank
  side-on now dies to 3 mines (was 4).
- Handling: ground vehicles keep `turnCarry` (0.45) of their speed through a turn and arc instead
  of stopping to pivot. turnRate tank 1.8 -> 2.5, APC 2.4 -> 3.3, AA 2.2 -> 3.1; accel tank
  10 -> 13, APC 14 -> 18, AA 12 -> 16, heli 16 -> 24. Measured (sim, open ground, full speed):
  a 90 degree turn takes tank 0.87 -> 0.63 s, APC 0.67 -> 0.47 s, AA 0.70 -> 0.50 s, and the
  slowest point in the turn is 67-72% of top speed (was 51-60%). Top speeds unchanged.
- Sim tests: the counter-triangle test now checks every damaging weapon chips off-role but stays
  at or below a quarter of its best multiplier; mines vs tank side 4 -> 3 hits. A 4-minute bot
  war's median vehicle life fell 28.7 -> 22.9 s (more damage lands everywhere).
- Controls test (scripts/test-warfield-controls.mjs) brought up to the fire-button layout from
  the previous PR: it now taps the fire, alternate and ability buttons where they are drawn.

Latest (9 Dec 2026, owner: "culling and optimisations", fire button, noob-friendly auto aim, hit
markers, target outline, commander on the right): one PR.
- Culling: buildings (per shape), props, parked cars, street furniture and trees are now one
  instanced mesh per 96 m map tile instead of one per kind for the whole map, with hand-set
  bounds (widened by how far a collapse throws chunks), so off-screen tiles are skipped. Infantry
  off screen are left out of their batch. Only meshes that changed re-upload (a hit on one
  building used to re-upload all ~2,500). Measured, Playwright 390x844: Low (phone default)
  ~190k -> ~85k triangles and 83 -> ~70 draw calls; High in the city 428k -> 234k triangles
  (draw calls 128 -> ~170 there: shadows draw each tile twice). Screenshots before/after match.
- HUD: the health bar, the red damage / low-health edge, kill marks, rear-hit marks and the new
  hit markers moved from the HUD canvas to the GPU layer, so fights no longer force full-screen
  HUD re-uploads for them. Not measurable in the headless browser (15 fps); verify with ?debug=1.
- Controls (phone, Mobile Legends style, owner 9 Dec 2026): a big fire button bottom-right. Tap:
  one shot at the auto target; press and drag: aim by hand, release to fire. Any press released in
  the centre counts as a tap (no time limit). Empty ground on the right no longer starts an aim
  stick. The alternate weapon sits left of it and the commander ability above (moved from the left).
- The target a tap would shoot is outlined (pulsing red to white, so it reads on red vehicles too)
  with a red ground ring; a targeted soldier gets the ring.
- Hit marker: a small white cross where any of your rounds lands on an enemy unit, armoured or not.

Latest (9 Dec 2026, owner: "Implement the effects"): codex's four effects merged (PR #768,
authored by codex): 2D intro convoy wakes, spinning rotor and rotor wash; capture-point pulse ring;
rotor wash under helis; track/tyre wakes by distance moved; rear-vent smoke and fire on damaged
vehicles. All new puffs scale with the existing Low/High effect budget. The 3D intro is kept in
the code but unused (2D is the default; only ?intro=3d plays it).

Latest (9 Dec 2026, owner: "framerate is choppy again, any more optimisation?"): perf pass, part 1.
The sim now finds nearby buildings through a spatial grid (sim/grid.ts) instead of scanning all
~2,500 buildings and props for every infantry collision, sight line, shot, crush and cover check.
Same results bit for bit (a 4-minute bot war ends in the identical state), sim step ~30% faster.
The sim is only ~0.3-0.5 ms a tick on desktop, so this alone will not cure phone choppiness:
frame time is dominated by drawing (see Known issues and Next proposed step).

Latest (9 Dec 2026, owner: "Do B and C"): online netcode. Your own vehicle now moves the moment
you steer (client-side prediction with server reconciliation), and human shots are judged against
where targets were on the shooter's screen (lag compensation, 110 ms), so a hit you see is a hit.
Protocol v13 (server and client must both update).

Latest (9 Dec 2026, owner: hits that "puncture" with no damage; infantry attack animations):
shots now hit the drawn hull, not just the smaller movement circle (PR #760); a drawn round stops
where the sim's shot ended instead of flying on through the target (PR #761); infantry shoulder
their rifles to shoot and kneel with a launcher to fire a javelin, which pops up, climbs and dives
onto the vehicle's roof (javelins still never target air). Follow-up (owner, 9 Dec 2026): the
javelin's damage now lands when the missile does, `creeps.javelinFlightSec` after launch, instead
of at launch.

Latest (9 Dec 2026, owner: "try the 2D", and yes to codex's track and ripple): a 2D convoy title
intro is now the default, on trial. Codex's painted boulevard with the tank, APC, AA and heli as
separate layers grow from 60% to full size about the vanishing point over 3.6 s, with contact
shadows, heli drift, smoke columns and dust, then the WARFIELD logo lands and the game fades in.
`?intro=3d` plays the 3D snap-and-freeze intro instead (kept for comparison); `?intro=0` skips
both. Rail lines now use codex's track texture (PR #758) and the water codex's ripple tile.

Latest (9 Dec 2026, owner requests): snap-freeze title intro, roof equipment masks, and more
detailed parked vehicles. The intro is now a 0.5 s snap entry of the tank, APC, AA and heli into
a frozen dynamic pose (explosion, smoke columns, muzzle blast, rocket trails, debris and sparks),
then the WARFIELD logo lands and the game fades in. Codex's roof equipment masks
(roof-<district>-<a|b>-mask.png) now tint roof equipment a cooler grey, and the revised Downtown
and Industrial roof PNGs load from R2. Parked cars come in 14 muted paints with roof glass, lamps,
roof racks or sunroofs; trucks get three cargo looks and fuel lorries a walkway and hatches.
Render and UI only: sim, balance and protocol unchanged (v12).

Latest (8 Dec 2026, owner request: depth at the rivers, and a title screen): river and dock
banks and a title intro. The water now sits 1.6 m below the land behind bank walls (stone quays
in Harbor, rough stone and earth on the river), with a light coping or grass lip along every
bank and a soft shadow on the water below the sun-side wall. On every load a skippable intro
plays: the tank, APC, AA and heli charge a low camera down a battlefield road, drop into slow
motion as a white hit-flash lands the WARFIELD logo, then the game fades in. Any tap, click or key
skips it. Code-drawn logo for now; codex is designing loose/ui-title-logo.png and the title UI
(a0b9155f), which swap in from R2 once Tian approves. Render and UI only: sim, balance and
protocol unchanged (v12).

Latest (8 Dec 2026, diagonals, owner request "1 a d 2": angled buildings and diagonal roads):
oriented footprints in the sim (Rect `ang`/`hw`/`hd`) and four diagonal avenues: Broadway in
Downtown (replaces the straight V3), the Mall in Civic Plaza, Orchard Lane in Suburbs, and a
diagonal taxiway on the Airfield, each lined with buildings turned to face it. Protocol v12.
Bot rounds (16 a pair) put every changed district inside 40-60%: Downtown 50% (main 41%), Civic
Plaza 53%, Suburbs 53%, Airfield 44%, Riverside 47%. Harbor, Industrial and Old Town are as on
main (44%, 38%, 66-72%; Industrial | Old Town is lopsided on main too, after the infantry buff).


Latest (8 Dec 2026, combat polish, owner requests): rail z-fighting fixed (ground layers now stack
by overlap, 0.022 m apart, instead of 0.0006 m by draw index); a facing chevron ahead of every
ground vehicle (front armour and fast direction); ground vehicles crush enemy infantry when moving
faster than creeps.crushMinSpeed (1.5), with kill credit; infantry rifle 6 -> 8 damage and vsAir
0.15 -> 0.6 (Javelins still never fire at helis); Javelin 300 -> 500 damage with its reload
6 s -> 3.5 s; APC squad drop refill 45 s -> 30 s (owner's numbers, tune.json). Roof atlas
(src/render/roofs.ts): roof parts' up-facing faces tile a per-district design, two variants per
district, code-drawn until codex's tex-roof-<district>-<a|b> PNGs arrive (requested, d61524e2).
Bot war: median vehicle life 26.7 s -> 24.2 s, deaths 45 -> 55.

Latest (8 Dec 2026, newest): codex's full VFX batch (cdde0d29, commits 479883f and ef25a18).
Directional cannon muzzle forks and smoke; a separate cannon-on-armour contact (bright double
core, uneven spikes, 7-10 sparks); distinct flight meshes for all 11 rounds (src/render/rounds.ts),
including finned missiles, infantry rifle tracers and timed Javelin smoke. The sim's boom event
gains an optional `armorAngle` (rendering only; no damage or balance change). Procedural, so no
new art. Checked in an offline battle on High and Low: armour and ground hits render, no console
errors. Rounds in flight were not caught in stills under the software renderer.

Latest (8 Dec 2026, newest): codex's shell impact effect (5293e48a). Ground cannon hits now play
a painted flash-and-smoke card (fx-shell-impact.png from R2), a short expanding pressure ring,
7 sparks and 3 chips, plus a scorch mark. Air bursts and other weapons keep the old puff
explosion, and so does everything when the art is missing. The sim's boom event gains an
optional `cannon: true` flag (rendering only; no damage or balance change). Checked in a
running offline battle on High and Low and with the art removed: no console errors.

Latest (8 Dec 2026, last): vehicle edge highlight (codex d5c1cbca item 2): a light hairline on
each vehicle's shaded side, so dark hulls don't merge into the asphalt.

Latest (8 Dec 2026, latest): colour match to codex's city mockup (city-palettes.png, left
intersection; brief d5c1cbca). Asphalt, embankment/sidewalk concrete, roofs and shaded facades
now match the mockup's rendered tones within a few levels, measured on final pixels.

Latest (8 Dec 2026, later): lighting pass from codex's direction (7c3f98ed). Sun lowered to
about 50 degrees from the upper left, soft three-band toon ramps, wall bounce light so a shaded
facade sits about 20% below its sunlit roof (was about 2x darker), turret/hull bevel highlights,
soft grounding under buildings, lighter contact shadows with sun shadows on, and a wider, fainter
heli ground shadow. Codex's 35 textures are now live on R2 (ETag 923744d5, verified).

Latest (8 Dec 2026): buildings, props and textures from codex's art request (4a04a1fb, model
sheets 01-63 and textures 64-72). Every building, prop, street furniture piece, tree, the capture
point pole, mines and infantry are now built from codex's parametric kit. New owner modelling rule
(CLAUDE.md, "Modelling (Warfield)"): the camera is top-down, so side details are textures, not
polygons. Codex's 35 texture PNGs are wired in with code-drawn fallbacks; they show in the game
once Tian uploads the merged warfield_assets.zip to R2. Codex's VFX sheets V01-V29 are rejected
by the owner and not used. Render only: sim, balance and protocol unchanged (v11).


Latest (8 Dec 2026): landmark look pass (option 1, code-drawn, owner 8 Dec): Old Town's citadel
walls and towers, and the Airfield's hangars, control tower and fuel tanks now have their own
shapes. Render only: the sim, balance and protocol are unchanged (still v11).

Latest (7 Dec 2026): archetype rollout complete. Airfield redesigned as an open field (runway,
hangars as the only hard cover, points at the control tower and the fuel farm); Downtown's south
point moved inward to Market Street; Old Town's outer point re-tuned. Over 16 bot rounds a pair
every district sits at 41-59% except Riverside at 38% (layout unchanged, 50% in the previous
run). No lopsided pairs. Protocol v11.

Latest (7 Dec 2026): archetype rollout batch 2: Industrial and Suburbs redesigned. Over 20 bot
rounds a pair: Industrial 42.5%, Suburbs 45%. Protocol v10. Next: Airfield (30% now), then
Downtown's south point.

Latest (7 Dec 2026): Old Town redesigned as a fortress hub (owner moved it ahead of batch 2):
Old Town wins 50% over 40 bot rounds (was 25%). Protocol v9. Next: Industrial + Suburbs.

Latest (7 Dec 2026): district archetype rollout, batch 1 of 4: Harbor and Riverside redesigned
and balanced with the measure script (Harbor 40% over 20 rounds, Riverside 50% over 20).
Protocol v8. Next: batch 2, Industrial + Suburbs (or Old Town first, see Known issues).

Latest (6 Dec 2026): the APC's 30 mm autocannon hits vehicles 50% harder (owner: "slightly more
effective against other ground units, not just infantry"). Next: the district archetype rollout.

Latest (6 Dec 2026, owner's third notes, part 2 of 2, all built): home yards. Each side has a
24 m safe yard behind its map edge (map 320 -> 368 m). The enemy cannot drive, fly or shoot into
it; inside you take no damage, cannot fire, and a changed loadout swaps your vehicle in place with
full health and ammo. Protocol v7. Map measurement tool added (bot-war heat and pair balance).
Next: the district archetype rollout (owner approved the table, 6 Dec 2026).

Latest (6 Dec 2026, owner's third notes, part 1 of 2): points and tickets back at top-centre in
one small strip, your health a small bar at bottom-centre, a lock-on bracket on the heli your
missile is locking, Brawl Stars style ground aim shapes, and much stronger but frailer infantry.
Next: home yards behind each map edge (part 2).

Latest (6 Dec 2026, owner's second round of notes, part 4 of 4, all parts now built): every
vehicle can unlock a sidegrade alternate weapon (levels 10-13): tank smoke screen, APC squad
drop, heli AA missile, AA long-range SAM. Not yet playtested by a person.

Before that (parts 1-3): weapon ranges are now x0.6 so
fights stay on screen and you can break off, and portrait screens see a little wider. Before that: the HUD is rearranged
around the fight with a lime outer silhouette on your vehicle and quieter engines (#712); now the
two fire bugs are fixed, taps pick targets by score, and infantry fire javelins at flat damage.
Was next: fire bugs and smarter tap targeting with javelin infantry (part 2), shorter weapon
ranges (part 3), and new secondary weapons as sidegrade unlocks (part 4).

Before that (6 Dec 2026): start menu and multiplayer rooms (#711), self outline and HUD clutter cut
(#709), obstacles at half speed, heli capture, base respawn and infantry squads (#708).

Previous (6 Dec 2026): the 12 vehicle shapes are rebuilt and codex's UI sprite set is wired into
the HUD. The art is not in R2 yet: Tian uploads `warfield_assets.zip`, and the next itch deploy
fetches it. Until then every build shows the code-drawn HUD.

Earlier (6 Dec 2026): owner: set the mine cap to 4, and give codex a UI asset list. Each player
keeps at most 4 mines across lives (was 6). A 32-item UI asset list went to codex in the Warfield
art thread; nothing is implemented until Tian approves an asset set.

Earlier (6 Dec 2026, owner: limit mines per player, oldest despawns): the mine cap now counts per
player across lives instead of per vehicle.

Latest (6 Dec 2026, owner: balance the other vehicles like Battlefield too, align roads and bridges,
raise regen so a tactical retreat makes sense): every vehicle weapon now kills in Battlefield-like
hit counts with Battlefield-like reloads, regen is 4x faster, and Riverside's cross streets run
onto its bridges.

Latest (6 Dec 2026, owner playtest: tank shells weak, vehicles always point at 0 degrees, river
and bridge look the same, buildings on roads): Battlefield-style tank cannon damage and three
bug fixes (idle turret, hidden water, buildings on streets).

Scope step 3 (BRIEF.md v5/v6) is built: destructible environment and level design on all 8
districts, perks and alternate shapes, XP progression, and the 8 commanders, plus a polish pass.
Earlier this session: a mobile performance pass and the switch to 8v8 (PR #688). Then, after a
genre and market study, the owner picked tactical depth (3 Dec 2026): Brawl Stars style controls,
a main and an alternate weapon per vehicle with ammo pips, armour facing, out-of-combat
regeneration, repair at held points and longer vehicle lives. Built; not yet playtested by a person.
Latest (4 Dec 2026): the owner picked the "muted diorama" art direction so the background stays
quiet and the vehicles stand out. A code-only placeholder pass is built (no owner art yet).
Then (4 Dec 2026, owner: "time to update the 3D assets") the 3D models follow the concept board
Codex delivered (building kit, street props, mobile HUD mockup), still generated in code.
Latest (4 Dec 2026, owner: "the map just looks like a mess"): a tidier city (streets, sidewalks,
road paint), rubble heaps baked from a rendered texture, street furniture, a round library in
Civic Plaza and team-shape badges. All render-only; the sim and collision are unchanged.
Latest after that (4 Dec 2026, owner: "are the levels designed with deliberate chokes, routes
and combat spaces? Do it"): a level design pilot on Downtown and Civic Plaza (owner picks: pilot
one pair first, points may move). The other 6 districts keep their generated grids for now.
Latest (4 Dec 2026, owner: choppy frame rate and movement; the attack stick is floaty, hard to
aim, needs a release dead zone; bullets fly everywhere but miss): a stutter fix and an aiming
pass. Owner picks: centre release cancels but a quick tap still auto-fires, turret speeds
roughly doubled, light aim snap.
Latest after that (5 Dec 2026, owner: helis phase through tall buildings; how do I destroy
buildings; aim for 60 fps): towers block helis, building HP capped with a damage bar, and a
fill-rate cut on phones. Owner picks: towers block helis, cap HP plus a damage bar, cut cost now.
Latest (5 Dec 2026, owner: offline controls feel choppy and laggy): the offline war now runs at
60 ticks a second and the camera follows twice as fast (owner pick).
Latest (5 Dec 2026, owner: "let's tweak to 4v4 instead"): 4 vehicles a side.
Latest after that (5 Dec 2026, owner: the game feels like it runs at a variable frame rate): a
frame pacing pass. (A switch to arcade driving was started on a misread and undone, uncommitted.)

Latest (6 Dec 2026, owner: fps ranges 23 to 50+ on an Android phone on Low, dropping in dense, tall
areas; the phone does not heat up): building draw order, to cut overdraw in dense views.

Brief history kept from the owner's notes:
- BRIEF.md v5 (3 Dec 2026): bots fill empty vehicle seats, sides named Cobalt Vanguard (west) vs
  Crimson Sentinel (east), step 3 defined (more maps, vehicle perks, alt skins; transport stays
  cut), collapse model written into the brief, ticket bleed stays tuning, hub links the itch page.
- BRIEF.md v6 (3 Dec 2026): commanders: 8 to start, free pick, any vehicle, one active and one
  passive each, 2D portraits (placeholders first), tuning in tune.json.

## What was implemented
- (19 Dec) `src/render/groundMarks.ts`: one map-sized marks texture (5.4 px/m on High, half on
  Low, at most 2048 px), cleared to mid grey each round. Stamps (crater, scorch, tread, tyre, dust
  from a small atlas drawn in code) are drawn on the GPU in one instanced draw, at most every
  250 ms. `marksHook` makes every ground and world material multiply its colour by the texture on
  upward faces under 0.8 m (roofs and walls stay clean); stored at half so dust can lighten.
- (19 Dec) Wrecks: one instanced batch per vehicle type (hull and turret merged, knocked askew,
  plus outline), rebuilt only when the set in view changes (camera frustum test per wreck). Heli
  wrecks drop to the ground. Ground scorch under each.
- (19 Dec) fx.ts: shockwave `rings` and dirt `jets` instanced meshes (counts scale with the
  effect budget); the old scorch decal mesh removed (now ground marks); wind drift on rising puffs.
- (19 Dec) Bodies: killed soldiers become a 48-instance batch with simple ballistic throw from any
  ground blast in the last 0.5 s within reach, tumble, land, lie, sink.
- (19 Dec) Hit flash: a vehicle whose hp drops is drawn for a few frames with a white material
  (stencil refs kept); its shaders are compiled at load.
- (19 Dec) sfx.ts: `boom` delayed by distance / soundSpeed (capped at 0.2 s) and low-passed and
  lowered beyond muffleFromM; the crack is dropped when far.
- (19 Dec) Load: empty effect batches are hidden so they issue no draw; the prewarm shows them
  while compiling so no shader builds mid-fight. Dev-only hooks `__warfieldScene` and
  `__warfieldRenderer`; new `scripts/fx-warfield.mjs` plays blasts and kills around you and
  screenshots them (dev server only).

- Input commands (sim/world.ts `queueCmd`, `runCmds`): online clients send one numbered command
  per client tick (20 Hz); the server applies each exactly once, in order (up to 3 per tick to
  catch up, 8 queued at most), moving the vehicle by one tick per command; weapons still step per
  server tick. `driveVehicle` split into `moveVehicle` (what the client predicts) and weapons.
  Offline play and bots are unchanged.
- Snapshots carry the last applied command (`me.ack`) and the own vehicle's exact movement state
  (f32 x, y, heading, turret, speed, vx, vy).
- Client prediction (src/net/predict.ts `Predictor`): a local World built from the same map (kept
  in step with collapse events) runs `moveVehicle` for the own vehicle each client tick. On each
  snapshot it resets to the server state at `ack` and replays the unacknowledged commands; any
  remaining difference is blended out (`net.predictBlend`, new in tune.json). The own vehicle is
  drawn from the prediction, interpolated between client ticks.
- Lag compensation (`World.lagComp`, on in the server room only): positions of vehicles and
  infantry are kept for the last 8 ticks; a human's shot tests targets `net.interpDelayMs` back,
  interpolated. Those shots and their impacts carry `lc` and are drawn on arrival instead of
  through the 110 ms interpolation delay, so the drawn round meets the target where the server
  hit it.
- Test hook `own` (own vehicle drawn position) in `window.__warfield()`.
- Delayed javelin damage (sim/world.ts `javelins`): a launch queues the hit; it lands after
  `creeps.javelinFlightSec` (the same time the drawn missile flies) from the launch side, and only
  if the target still lives and is out of its yard. Online the health drop shows about 110 ms after
  the strike (snapshot interpolation).
- Hull hit boxes (sim/world.ts `segHull`): a shot tests each enemy vehicle's box along its
  heading (`hullFront`, `hullBack`, `hullHalf` per vehicle in tune.json, measured from the models at
  the 1.2 draw scale) as well as its movement circle, and takes the nearer hit. Movement collision
  is unchanged. 4-seed bot war vs main: kills 487 -> 493, same rounds.
- `boom` events carry the ending shot's id (`shot`); scene3d shortens that round's drawn flight to
  the impact point. Optional field, no protocol bump.
- Infantry poses (models.ts `creepModel(pose)`): carry, aim (rifle shouldered forward) and kneel
  (body lowered, launcher tube on the right shoulder). Two extra instanced meshes with outlines.
  scene3d matches each `tracer` event to the nearest same-side soldier and holds the pose
  (`creeps.aimHoldSec`, `kneelSec`), with a recoil kick (`rifleKickSec`), a rifle flash and a
  javelin back-blast puff.
- Javelin top attack (scene3d `drawJavelin`): a cubic Bezier from the shoulder, up to
  `creeps.javelinApex` (capped by range), down almost vertically onto the target's roof, following
  the target vehicle as it moves; slow soft launch, then the motor and a smoke trail; flash and
  debris on the roof. Flight time `creeps.javelinFlightSec`.
- 2D convoy intro (src/render/intro2d.ts, `ConvoyIntro`, same interface as `TitleIntro`): loads
  loose/intro-boulevard.webp and loose/intro-{tank,apc,aa,heli}.png from the art manifest and
  paints them into the HUD canvas through a new `TitleOverlay.backdrop` hook, under the logo.
  Codex's layout (bottom-centre x, y and width as screen fractions); portrait phones use wider
  flankers and a tank about a third of the screen wide. The boulevard covers the screen keeping
  its vanishing point (.5, .61) and pushes in 6%. Logo at 0.37 of the height (`TitleOverlay.logoY`).
  Flat coloured stand-ins draw when the art is missing. Test hook: `introT`.
- Rail track (src/render/railtrack.ts): rail-stripe pairs 1.4 m apart and rows of sleepers in the
  map decor become one 3.2 m textured strip per track; those stripes are no longer drawn.
- Water ripple (scene3d.ts water shader): two drifting samples of codex's tile, divided by its
  average colour, multiply the existing banded water.
- Intro rework (9 Dec 2026, src/render/intro.ts): four poses with yaw, roll and pitch on a pivot;
  entry eases (1-(1-p)^4) over `intro.entrySec` 0.5 s, then the world creeps at 2.5% speed while
  the camera drifts. Sprite effects with a soft puff texture and an additive glow: one explosion
  with an orange point light, smoke columns, dust fans, tank muzzle flash and blast smoke, a
  tracer, heli rocket trails and downwash dust, debris boxes and sparks. A white hit-flash on the
  freeze and on the logo. Portrait uses its own camera (fov 62) and a higher logo.
- Roof equipment masks (src/render/roofs.ts): `roofMaskAtlas()` packs codex's masks into an atlas
  matching the roof atlas (black where a mask is missing); the roof shader mixes the tile colour
  toward `EQUIP_TINT` #8e989f where the mask is white.
- Parked vehicles (src/render/props.ts): CAR_COLOURS widened to 14 muted paints. Each vehicle draws
  as two instanced meshes on one matrix buffer: the paint (per-instance colour) and the details
  (windscreen and rear glass on the roof, head and tail lamps on bonnet and boot, roof rack and bag
  or sunroof on sedans, cab windscreen and beacon, cargo box and roof ribs on trucks in white,
  olive tarp or rust, silver tank with walkway, band and hatches on fuel lorries). Details keep
  their colours and only darken with damage. Looks are a fixed hash of the prop id.
- River banks (8 Dec 2026, src/render/riverbanks.ts): water at WATER_Y -1.6 m. A stencil mask
  over each water rect (bit 4, renderOrder -10) makes every ground layer skip the opening
  (`holeTest`), so nothing is cut out of the full-size floor boxes. Bank walls are textured quads
  on each water edge that meets land (edges shared by two water rects stay open), with code-drawn
  quay-wall / river-bank textures that `loose/tex-quay-wall.png` / `tex-river-bank.png` from R2
  would replace. Coping strips along the top; vertex-alpha shadow strips on the water, wider on
  the sun side. Boats sit at the new water level. Vehicle rim and lime outline stencil tests mask
  out bit 4.
- Title intro (8 Dec 2026, src/render/intro.ts + Hud.drawTitle): its own scene and camera (dusk
  sky, road, hazy ruins, smoke columns, track dust) drawn instead of the battlefield while it
  plays; the offline war already runs underneath. Timings in tune.json `intro` (driveSec 3.6,
  logoSec 0.35, holdSec 1.4, fadeSec 0.5, slowMo 0.12). HUD overlay: letterbox bars, logo landing
  with overshoot and hit shake, white flash, skip hint, fade out, then a 450 ms fade in over the
  game; the round's battle banner restarts after it and the first-run hint waits for it. The
  whole screen is one `intro:skip` button; any key or press (the intent layer's gesture hook)
  skips. `?intro=0` leaves it out (game-control tests). UI sprite slot `title-logo` (320x120).
- Tests: the controls test loads with `?intro=0` and adds phone and desktop checks that the intro
  plays and a tap or key skips it without firing or opening a menu; the screenshot script loads
  with `?intro=0` and adds two title shots (charge, logo).
- Diagonals (8 Dec 2026): `orientedRect`, `rectCorners`, `overlapsRect` (SAT) in sim/map.ts;
  `inRect`, `segRect` and `pushOut` honour a turned rect; nav paints only the cells whose centres
  fall inside one. Gen gains `angled()` (a turned building; skipped on streets and other
  buildings) and `avenue()` (render-only diagonal road or taxiway in `layout.avenues`; buildings
  and props added after it keep off it), plus `alongAvenue()` to line one with turned buildings.
  Square lots give way to turned buildings placed before them; a turned building on a street is
  dropped, never trimmed. Render: turned kit models (buildings.ts), grounding rims, rubble heaps
  and minimap polygons follow the turn; avenues are a kerbed asphalt strip with centre dashes
  (taxiway: tarmac with a yellow line) at 0.25 m, over every ground decor layer; lawn trees and
  street furniture keep off them. New sim test "diagonals: turned buildings block on their real
  footprint"; the tower test now picks a square tower.


- Vehicle edge highlight (8 Dec 2026): toon.ts edgeRimMat(), a BackSide shell 0.12 m (about one
  CSS px at phone scale) past the dark outline, colour #d9d5ca, discarded unless the normal faces
  away from the sun and sideways. Vehicle bodies and dark outlines write stencil 2; the rim draws
  after them (renderOrder 5) only where the stencil is 0, so overlapping part shells never show
  across a hull. Hidden on your own vehicle (the lime band covers it).

- Colour match (8 Dec 2026, codex d5c1cbca): groundTex.ts TONE multiplies ground colours per
  decor colour (asphalt x(1.42, 1.46, 1.68); embankment '#8f8a7c' x(2.09, 2.19, 2.61) to sidewalk
  concrete). buildings.ts ROOF '#c7c5c4' replaces the kit's greenish roof grey (Old Town keeps its
  warm roofs). streets.ts sidewalks lerp 0.9 toward concrete (were 0.55, so suburban ones read
  green). toon.ts wall bounce 0.38 (was 0.42) with a warm tint (1.1, 1.0, 0.84).

- Lighting pass (8 Dec 2026, codex 7c3f98ed): SUN_DIR (-60, 86, -40), about 50 degrees, upper
  left on screen. toon.ts: softRamp() builds RAMP and ENV_RAMP as 64-texel linear ramps keeping
  the same three bands with soft steps; withBevel() adds a sun-facing edge lift to the unit
  materials; wallBounce() adds a bounce term to vertical faces of every world material (shared
  uniform WALL_BOUNCE: 0.42 on High, 0 on Low; now 0.38, see colour match). grounding.ts: one merged mesh of soft dark rims
  (2.4 m, opacity 0.26) round every standing building, not ruins. Contact blobs 0.38 with sun
  shadows, 0.55 without; the heli's blob is 1.5x wider at half opacity.

- 8 Dec 2026 (PRs #737, #738 and the textures PR): `src/render/kit.ts` ports codex's kits.py and
  roster.py (part lists in metres: box, chamfer, cylinder, cone, dome, ball, ring, gable, vault,
  wedge, saw); `kitGeo.ts` has the unit shapes and a part-list merge. Buildings (01-40) are kit
  models fitted to each footprint and height, one InstancedMesh per shape; big parts split at bay
  and storey seams so collapses still break apart. Per district: Harbor warehouses, dock sheds,
  container stacks, quay cranes (boom over the water); Industrial sawtooth halls, sheds, rail
  wagons, chimneys; Old Town houses (warm roofs, awnings), citadel walls (battlements face out),
  corner towers; Downtown office towers and shopfront mid-rises with a roof accent each; Civic
  Plaza ministries, the library rotunda, the obelisk; Riverside flats; Suburbs houses and school
  wings; Airfield hangars, control tower, operations block, fuel tanks.
- Facade atlas (`facades.ts`): per district a windowed facade, plain wall, loading door and
  container ribs, replacing the sheets' thin window bands, glazing, doors, seams, ribs and shop
  canopies (modelling rule). Codex's tex-facade-* and tex-wall-* PNGs replace the code-drawn
  cells when loaded.
- Props (41-52), Arcade Lane piers (32), street furniture (53-56), trees (57), capture point pole
  and flag (58), mine disc (61), infantry (62). Wrecks keep each vehicle's codex silhouette in
  graphite (sheet 63's intent). `dressing.ts`: pitch goals and lines (39), quay bollards (18),
  moored boats (36).
- Ground textures (`groundTex.ts`, sheets 64-71): asphalt, sidewalk slabs, plaza paving, cobbles,
  three grasses, runway, apron, rail ballast, tiled in world metres. Each PNG is divided by its
  base tone and its variation stretched x3, so it adds detail over the existing muted colours.
  `texArt.ts` loads loose/tex-*.png from the art manifest like the UI sprites.


- Landmark looks, drawn from chunks so they still fall into rubble like any block:
  - Citadel walls: coursed stone, a wall-walk and merlons along both edges; corner towers with
    merlons on all four sides and a darker roof.
  - Hangars: low side walls, a vaulted metal roof in alternating sheet shades, filled gable ends,
    and four dark door leaves under a pale header on the runway side.
  - Control tower: a slim concrete shaft, a balcony slab, a glass cab with pale corner posts, a
    roof and a mast.
  - Fuel tanks: round shells with a grey band and a stepped roof.
- `BUILDING_LOOK` in `sim/map.ts` names the look values (the library stays at 1); `Gen.add` takes
  a `look` option.
- Airfield (archetype: open field): a 28 m runway across the district, north and south aprons
  with three hangars each, a control tower (tall) beside point D, a fuel farm with four tanks
  beside point E, revetments, fuel trucks and perimeter fences. Points at (58,160) and (122,34)
  local, sandbag corners on each.
- Downtown: south point A moved inward from the lane to Market Street (96,158); its cover stays
  at (64,150).
- Old Town: outer point moved to (143,150) to balance against the redesigned neighbours.
- Protocol v11 (client and server must build the same map).
- Industrial, "dense maze, one long cut": sheds packed with 3 m alleys (infantry only), cut by a
  20 m rail yard right across the district (four tracks, wagons on the outer sidings, main tracks
  open): the one long sightline. B on the rail yard; A inside the Foundry, a walled compound
  with halls on its north and south sides, chimneys, and a gate in each wall.
- Suburbs, "open, scattered low cover": low houses on big garden lots (about half built on),
  hedges and fences vehicles roll through, flank roads north and south. The school campus
  (classroom wings round a yard, a hall and a gym, the playing field beside it) is the one hard
  block and stops a straight run from the base to C. A on the north flank, B on the south.

- Old Town, "fortress hub": the Citadel, a walled square near the border holding B. Its walls
  are low buildings (they stop vehicles and can be blown open) with corner towers, the west gate
  on Castle Street from the base, north and south gates off the ring road, and a breach already
  fallen in the east wall facing C. Dense old houses round it, some starting as ruins. A sits in
  the Old Market outside the south gate; Cathedral Square opens from the breach to C.

- Archetype rollout, batch 1 (owner approved the table, 6 Dec 2026):
  - Harbor, "split by water, few crossings": two dock basins cut in from the sea and make three
    piers. A (outer) at the end of a 12 m jetty on the west pier (easy by heli, one road for the
    rest); B (inner) on the middle pier among destructible container stacks; cranes and open
    quay on the east pier toward C. Crossings: the swing bridge (west basin), the causeway (east
    basin) and the dock road along the basin heads; warehouses on the land side to the south.
  - Riverside, "split by a river, three crossings": the north ford (low causeway), the centre road
    bridge onto Mill Island and the south rail bridge (sleepers drawn). A on Mill Island, which
    joins the far bank by a 24 m land neck; B on the far bridgehead of the rail bridge.
  - Riverside: parked cars are kept off the crossing mouths (two nav cells wide; a car there sealed
    the rail bridge for infantry).
  - In-yard chips read 1 Tank / 2 APC / 3 Heli / 4 AA on desktop (the long names overflowed).
  - Protocol v8: the server and the client must build the same map.
  - `scripts/measure-warfield-maps.mjs`: a pair is flagged lopsided only at 75%+ (5-3 in 8 rounds
    is chance); it now prints each district's win share over both its pairs, the real gate.

- APC autocannon `vsGround` 1.5 -> 2.25 (owner, 6 Dec 2026). Infantry and air damage unchanged.
  Alone, the main gun now kills a tank side-on in about 27 s (was 40 s), an APC in 24 s (was
  36 s), an AA in 22 s (was 32 s); 108 front hits on a tank (was 162). The tank still beats the
  APC (counter-triangle test).

- Third notes, part 2: home yards (owner, 6 Dec 2026):
  - `sim/map.ts`: `YARD` 24, `FIELD_W` 320, `MAP_W` 368, `YARDS`, `inYard()`. Districts are
    still generated in local half-map coordinates and shifted out by `YARD`; bases sit mid-yard.
  - `sim/world.ts`: enemy vehicles, helis and infantry are pushed back out of a yard
    (`keepOut`); shots stop at the yard edge with no damage; vehicles and infantry in their own
    yard take no damage and are not targeted by infantry; weapons do not fire from inside the
    yard; `swapAtHome` rebuilds a human's vehicle in place when the loadout changes (ability
    cooldown carries over) and emits a `swap` event.
  - Client: team-coloured yard apron with a bold edge stripe and a deploy pad; yards tinted on the
    minimap; an in-yard row above the health bar ("Home yard: safe", Tank / APC / Heli / AA chips,
    Loadout, Commander), two rows on narrow phones; a lime burst and a refit chime on swap. The
    first-seconds controls hint is hidden while in the yard (the row replaces it).
  - Debug "Destroy my vehicle" now works inside the yard (`damageVehicle(..., force)`).
  - Protocol v7 (map size and the new event; old clients get the refresh notice).
- `scripts/measure-warfield-maps.mjs` (PR #718): all-bot rounds on every front pair; per district
  deaths/min, north/centre/south spread of deaths and traffic, deaths near points and at the
  border, concentration, killer mix; per pair the win split, flagged lopsided over 60%; writes a
  heatmap page. First run (6 rounds per pair): 75-87% of deaths within 2 point-radii everywhere;
  the pilot lanes did not spread fights (Downtown 17/81/2% N/C/S); 3 pairs lopsided 6-0
  (Harbor | Industrial, Civic Plaza | Riverside, Riverside | Suburbs).

- Third notes, part 1 (owner, 6 Dec 2026):
  - Top-centre strip: the A-E badges (smaller) with both ticket bars under them, numbers inside
    the bars. On narrow screens it centres in the gap between the minimap and the menu button.
    K/D and the kill feed stay top-right.
  - Your health: a small bar at bottom-centre (22% of the width on desktop, 40% on phones,
    150-260 px), same lime / red pulse / low-health edge glow. The first-seconds hint moved up.
  - Lock-on bracket: four corners round the heli your AA missile or SAM is locking, drawn at
    flight height; they close in as the lock builds and turn lime when locked.
  - Aiming like Brawl Stars (owner asked): while an aim stick is held, the shot's footprint lies
    on the ground as a translucent fill with a bright rim: a lane to full range for straight guns,
    a cone for spread guns (AA gun) and lock-on missiles, a lane plus a filled blast circle and a
    faint reach ring for aimed shells (cannon, gun cannon, rockets), and a circle round you for
    smoke and the squad drop. Touch only, as before (the mouse aims directly).
  - Infantry (owner picked "even stronger"): HP 40 -> 25, rifles vs vehicles x6 (`vsVehicle`
    0.25 -> 1.5), javelin 90 -> 300. Bot war median vehicle life 31 s -> 24 s.
  - Dev server only: `window.__warfieldWorld` exposes the offline World so screenshot scripts can
    stage scenes (stripped from builds, checked).
- Sidegrade alternate weapons (owner, 6 Dec 2026, second notes, part 4). Each replaces the
  vehicle's standard alternate in the loadout (new "Alternate weapon" row on the loadout screen;
  the standard one stays pickable). Unlocked one per level after the first shape skins: tank 10,
  APC 11, heli 12, AA 13 (the later perks and skins move up 4 levels; max level 21 -> 25).
  Bots pick either at random.
  - Tank: Smoke screen. 1 charge, 20 s refill. An 8 m cloud for 6 s where the tank stands;
    friendly vehicles inside take 40% less damage (`smoke.damageMult` 0.6). Enemy tap-targeting
    skips ground vehicles inside enemy smoke (aiming by hand still works).
  - APC: Squad drop. 1 charge, 45 s refill. 4 infantry out of the rear, sent to the point nearest
    the APC; they hold it until their side owns it, then fight on like wave infantry. One dropped
    squad alive per APC: the button does nothing (no charge used) while it lives.
  - Heli: AA missile. 2 missiles, 7 s refill, 28 m, 0.5 s lock, turns fast (4 rad/s), vs helis only.
  - AA: SAM. 2 missiles, 10 s refill, 60 m, 1.8 s lock, turns slower (2.4 rad/s), vs helis only.
  - Lock-on: holding the alternate (or a tap, which keeps the aim on the tapped heli) locks the
    enemy heli nearest the aim line within range and within about 37 degrees. Holding it builds
    the lock; switching target restarts it. Ace's flares break it. Once locked the missile
    launches toward it and homes; only towers stop it (it climbs). The HUD shows "no lock",
    "lock 40%" or a green "LOCKED" in place of the reload time.
  - Visuals and sound: smoke burst and drifting cloud, missile trails, dust at the squad drop,
    a pop and hiss for smoke, a door clank for the squad.
  - Wire: protocol v6. Snapshots carry your alternate pick and lock state, and the smoke clouds;
    the choice frame and connect URL carry `a` (alternate pick).
  - Tests: 5 new sim tests (sidegrade per vehicle, lock-on and homing, smoke damage and wire,
    squad drop to the nearest point and one at a time, bots use all four); the controls test now
    picks the sidegrade on the loadout screen and checks the deployed vehicle carries it.
- Ranges (owner, 6 Dec 2026, second notes, part 3): every weapon range x0.6 (owner asked, so
  disengaging is possible): cannon 70 -> 42, HMG 50 -> 30, autocannon 55 -> 33, ATM 75 -> 45,
  gunpod 50 -> 30, rockets 55 -> 33, AA gun 70 -> 42; Flak's missile lock range 70 -> 42. Vision
  (minimap fog) and infantry range (22) unchanged. Portrait screens widen the view a little more
  (`camera.portraitWiden` 30 -> 40, was hardcoded): a portrait phone now sees about 24 m sideways
  and 53 m up and down, a landscape one about 55 m and 31 m. Bot war: median vehicle life 23 s.
- Fire fixes and targeting (owner, 6 Dec 2026, second notes, part 2):
  - A tap just outside the alternate weapon button started the main aim stick and fired the main
    gun (reproduced in Playwright: 8 px past the edge). The alt and ability buttons now take a
    16 px touch margin.
  - A trigger pulled on an empty weapon used to stay queued for 2 s and fire on its own when a pip
    refilled. `World.trigger` now refuses it (returns false) and the client plays a dry click.
  - Tap targeting scores every enemy in range: the weapon's multiplier against it, whether it shot
    at you in the last 4 s (x2.5), how hurt it is, distance, how far the turret must turn, and the
    last tapped target (x1.3, so it does not flip). Targets behind standing buildings are skipped
    (helis see over them); splash weapons favour bunched infantry.
  - Infantry: the squad group bonus is gone. Soldiers fire a small javelin at ground vehicles in
    range (`creeps.javelinDamage` 90 every `javelinReloadSec` 6 s, about 15 dps each, so an
    ignored squad of 4 takes a quarter of a tank in about 17 s) and rifles in between. Javelins
    show a smoke trail and a small blast. Helis only take rifle fire.
- HUD layout (owner, 6 Dec 2026, second notes):
  - Minimap top-left, under the version stamp.
  - Top-right: point badges, both sides' tickets, your K/D, and the 3-line kill feed, beside the
    menu button. The district name plate is gone from the battle screen (the intro banner names
    the fight).
  - Ammo on the right: desktop shows both weapon rows bottom-right; phones show the main weapon's
    row above the alternate weapon button, whose own pips show its ammo.
  - Commander ability on the left: the round button on phones (left edge, mid height), the
    ability panel bottom-left on desktop.
  - Your health is a strip along the whole bottom edge (lime; red and pulsing below 35%, with a
    red edge glow over the screen so low health reads without looking down).
  - The vehicle picker row is gone from the battle screen; you pick on the respawn screen (cards),
    or with keys 1-4 on desktop. "Tank · beats ground" removed; K/D moved to the score block.
- Your vehicle: a lime (#A6F03A) band around its outer silhouette only, drawn with the stencil
  buffer (body and dark outlines write 1, the lime shell draws where it is 0). The bar over it and
  your minimap dot are lime too.
- Engine sound halved (`audio.engine` 0.35 -> 0.17, owner asked).
- Gameplay notes part 3 (6 Dec 2026), lobby and rooms:
  - Start screen (canvas, over an offline war that is already running): "Single player (with
    bots)" closes it and keeps that war; "Multiplayer" opens the room page: "Create a room", a
    "Fill empty seats with bots" / "Humans only" box, and join-by-code with 4 slots, on-screen
    letter keys (no I or O) and keyboard typing. It only shows when a server address is built in;
    without one (local dev, server off) play starts at once as before.
  - Rooms: `?room=CODE` joins that room directly, skipping the start screen. Creating a room
    copies the invite link (phones get the share sheet). While in a room the pause menu adds
    "Room CODE · copy invite link" and "Leave room (play solo)". The address bar keeps
    `?room=CODE`, so a reload rejoins. If a room cannot be reached, play falls back offline.
  - Server: `/room/<CODE>/ws` and `/room/<CODE>/status` route to one Durable Object per code
    (`room:<CODE>`). The first player sets bots on or off (stored); later joiners keep it. Each room
    stores its own campaign. When the last human leaves the war pauses and a storage alarm fires
    in 30 s; if nobody came back the room deletes its storage, and that code starts fresh next
    time. Rooms start at minute zero (no warm-up). The old single `/ws` war is gone.
  - Humans-only rooms: `World.botsOn = false` keeps every seat empty that no human takes.
  - `.github/warfield-server` is `on` (owner: "Yes, switch it on").
  - Tests: `scripts/test-warfield-rooms.mjs <server>` (run against `wrangler dev`) checks the bots
    setting, joiners keeping it, bot fill, rejoin within 30 s, and the 30 s shutdown; a sim test
    covers humans-only. A Playwright run against the local server checked create, invite link,
    second player joining from the link on a phone, the room menu rows, and the landscape-phone
    layout.
- Gameplay notes part 2 (6 Dec 2026):
  - Your vehicle's outline is player yellow (#FFE14D) and a little thicker; the yellow ground ring
    is gone. Other vehicles keep the dark outline.
  - Aim snapping is removed: the aim stick fires exactly where it points (`aim.assistRad` and
    `aim.assistReach` removed from tune.json, unused now).
  - HUD clutter cut: no fps readout, no "You: <side> · offline" line, no "next spawn" label; the
    campaign map and the level/XP bar moved into the menu (above its rows); the controls hint shows
    in the first game only (saved as `hinted` in `warfield:save:v1`); the kill feed keeps 3 lines.
    Frame stats are still measured for `?debug=1` and the tests.
- Gameplay notes part 1 (6 Dec 2026):
  - Ground vehicles drive over walls, sandbags and collapsed rubble (footprints and spills) at
    `buildings.rubbleSpeedMult` (now 0.5). Walls and sandbags stay standing as infantry cover;
    cars and fences are still flattened. Only standing buildings block vehicles. The vehicle
    flow field paints props and spills as slow cells instead of walls.
  - Helis count `capture.heliWeight` (0.5) toward capturing a point; ground vehicles and
    infantry count 1.
  - Every respawn deploys at the side's base (the old "near a held point" spawn is gone).
  - Infantry waves: `creeps.waveSize` 8 every `waveIntervalSec` 16 s, spawned as squads of
    `squadSize` 4. A squad shares one goal and pulls toward its centre. A soldier's damage to
    vehicles grows by `groupBonusPerMate` (4) per mate within `groupRadius` (8 m), up to
    `groupMax` 4, so an ignored full squad takes about a quarter of a tank in 10 s.
  - Sim tests cover each of these (`scripts/test-warfield-sim.mjs`).
- Vehicle shapes from codex's sheets (6 Dec 2026), all 12 in `src/render/models.ts`, still built
  in code from chamfered primitives with the TEAM vertex colours:
  - Shared parts: segmented track pads with hubs, big rubber wheels with grey hubs, rocket and
    missile boxes with a 2x2 cluster of tube mouths, rear doors on the APCs.
  - Tank: Standard has a round turret with a cupola, a gun mantlet and mudguards; Bulwark a wide
    armoured hull with skirts, a tall box turret and a short thick gun; Lancer a wedge turret and
    a very long gun.
  - APC: Standard has 8 wheels, a sloped nose and a small turret; Tracked IFV adds a quad missile
    box on the turret side; Strider has 6 big wheels, a tall cab with dark windows and a ring mount.
  - Heli: one faceted airframe with skids, stub wings and a chin gun (kept separate, per codex),
    in three variants: Standard (one pod a side), Viper (slim, tandem canopy, two pods a side) and
    Hornet (coaxial rotors, twin tail fins).
  - AA: Standard has twin guns from dark mounts, a flat radar panel on a post and side pods (per
    codex); Quad Gun has four barrels and a dish; Skyguard has two quad missile boxes on posts and
    a dish on a mast. Radar posts moved onto the hull so the turret cannot swing them away from
    the spinning dish.
  - Muzzle points follow the new barrels. Hit radii, speeds and the sim are unchanged.
- UI sprites (6 Dec 2026), `src/render/uiArt.ts`: loads every `loose/ui-<name>.png` listed in the
  packed art manifest. Sizes and 9-slice insets come from codex's `ui-manifest.json`; team-tinted
  sprites are white and multiplied by the team colour. Every draw helper returns false while its
  sprite is missing and the HUD then draws the old shapes, so an art-free build is unchanged.
  - HUD: ticket bars, objective badges and capture rings, district plate, health bar with damage
    trail, weapon rows and ammo pips, the alternate weapon button, the ability socket with the
    commander portrait and its cooldown/ready/active rings, the menu button, minimap frame and
    point markers, kill feed lines, toasts, the battle banner, the damage vignette, respawn and XP
    bars, the level badge, territory tiles, kill and rear-hit markers, the deploy ring, the logo.
  - Screens: pause panel and rows, deploy cards with class icons, small vehicle buttons with class
    icons, loadout and commander rows with the lock icon, all 8 commander portraits.
  - Touch sticks: base, knob and dead-zone sprites on the GPU layer.
  - World: unit and building health bars, the dashed aim line, the splash ring, the capture-point
    floor rings.
  - Not used yet: `fire-arc-*`, `aim-line-locked` (the line is tinted instead), `point-flag` (the
    3D flag stays), `commander-card` (the commander rows are wide), `capture-progress` on the
    minimap, `map-own/friendly/enemy` (the minimap dots are a GPU layer), `building-damage-*`
    (building bars share the unit bar sprites).
- Art pipeline: `deploy-warfield-itch.yml` now reads the R2 ETag of `warfield_assets.zip`, caches
  on it, and fetches and packs the art before the build; when the zip is absent it builds without
  art and says so. Names are flattened to `loose/ui-<name>.png` because the shared packer copies
  top-level `loose/` files only (left unchanged, so other prototypes are unaffected).
- Mine cap 4 (6 Dec 2026, owner request): `mines.maxPerPlayer` 6 to 4 in `tune.json`. No code
  change; the per-player cap test reads the tuned value.
- UI asset list for codex (6 Dec 2026): sent in the Warfield art thread. Covers the top bar,
  vehicle and weapon HUD, right-side buttons, touch sticks, minimap, feeds and banners, menus and
  screens, the 8 commander portraits and in-world markers. Delivery contract: 2x PNG with alpha,
  9-slice insets stated, neutral art tinted to team colours, uploaded by Tian to R2 under
  `loose/ui/`, never committed.
- Mines capped per player (6 Dec 2026): each player keeps at most `mines.maxPerPlayer` (6, the
  old per-vehicle value, renamed from `maxPerVehicle`) across all their lives; laying one more
  removes that player's oldest. Before, the cap was per vehicle, so every respawn started a fresh
  6 while the old mines (90 s life) stayed out. Mines now record the laying player; kill credit
  still goes to the laying vehicle. Sim test covers the cap across a respawn and that other
  players' mines are untouched.
- Battlefield balance for every vehicle (6 Dec 2026, owner chose "Battlefield hits + Battlefield
  reloads"). Direct hits to kill, front armour unless noted (tune.json `vsGround` / `vsAir`, which
  change vehicle damage only; buildings and infantry are unchanged):

  | Weapon | Target | Hits | Reload (refillSec) |
  |---|---|---|---|
  | Tank cannon | tank | 5 front, 4 side, 3 rear | 2.4 to 4.5 s per shell |
  | APC AT missile | tank | 4 front, 3 side, 2 rear | 9 s (unchanged) |
  | APC autocannon | tank / heli | 162 rounds (chip) / 18 rounds | 1.6 to 2.0 s per burst |
  | Heli gun pod | tank | 30 shells | 1.3 to 3.0 s per burst |
  | Heli rockets | tank | 11 rockets (a full 8-salvo is about 73%) | 10 to 12 s |
  | AA gun | heli | 25 pellets | 1.0 to 2.5 s per burst |
  | AA mines | tank | 4 mines | 12 s (unchanged) |
  | Tank MG | heli | 62 rounds (about 600 on a tank front) | 2.6 s (unchanged) |

  The counter triangle still holds (heli beats tank, AA beats heli, tank beats APC; sim test).
- Regen raised so pulling back pays: 8% of max HP a second (was 2%) once 5 s pass without taking
  damage (was 6 s), so a vehicle at a quarter health is full about 14 s after it disengages.
  Point repair stays 6% a second.
- Riverside's cross streets moved from y 40/80/120/160 to y 48/144, the centres of the two bridges,
  so both streets run straight across the river and no road ends at the water. Bridges (the
  chokepoints) did not move. Lots are about 20 m deep so the long middle blocks keep a similar
  building count; the points' clear zones leave the middle open.
- Playtest fixes (6 Dec 2026):
  - Tank cannon vs vehicles now kills a tank in 5 hits from the front, 4 from the side and 3 from
    the rear (owner: "reference Battlefield"). Only the cannon's `vsGround` changed (1 to 6);
    its damage to buildings and infantry is unchanged.
  - Idle turret: on touch, with no aim and no move input, the aim point defaulted to 20 m due
    east, so turrets (and a heli's whole body) swung to 0 degrees whenever the sticks were let
    go. It now holds its current bearing.
  - Water was never visible: it was drawn at 0.06 m, under the district floor and embankment
    ground (tops up to 0.24 m), so Riverside's river and Harbor's sea showed as stone. Water now
    sits at 0.26 m and is a clearer, still muted blue. Riverside's bridges have a dark asphalt
    deck with light railings so they read against the stone embankments.
  - Buildings on streets: Harbor (11, containers and a crane on the x=90 street), Riverside (4
    east-bank buildings across the cross streets), Suburbs (3 slivers). The map builder now
    trims a building that clips a street back to the kerb and drops one that stands on it;
    Riverside's east bank is laid out per block and Harbor's crane moved off the street. The
    Civic Plaza obelisk is exempt (it splits the Ceremonial Axis on purpose).
  - Sim tests: no building on any district's streets; tank kill counts 5 / 4 / 3.
- Dense-area frame rate (6 Dec 2026): building chunks are now drawn highest first, so the tall
  storeys nearest the top-down camera fill the depth buffer before the storeys and streets they
  hide, and the GPU skips shading those hidden pixels. Measured in the headless browser (best of
  12 renders): a dense Downtown view went from about 112 to 80 ms per render (about 29% less);
  an open view was unchanged (about 45 ms). Low quality and the look are unchanged.
- Always-on frame-rate readout (6 Dec 2026, owner request): next to the version stamp, every build
  shows `fps · worst ms · hitches/s · scale` (updated twice a second), so playtests report frame
  pacing without `?debug=1`.
- Frame pacing (5 Dec 2026):
  - Rubble: every collapse rebuilt and re-uploaded the rubble of every building fallen so far
    that round, so each collapse cost more than the last (about 13 a minute now). Heaps are now
    appended to preallocated buffers and only the new heap's range is uploaded; the buffers are
    rebuilt only on a new round or when they fill up (they start with room to spare).
  - Frame timing uses the vsync time requestAnimationFrame passes in, not the moment the frame
    code runs, so motion steps are even from frame to frame.
  - The HUD canvas (re-uploaded to the GPU whenever it redraws) redrew on most frames in a busy
    fight; its animations now redraw at most 30 times a second (state changes still at once).
  - Adaptive resolution steps resize only the offscreen scene target; before, each step also
    reallocated the canvas and the HUD, a hitch of its own.
  - `?debug=1` shows `worstMs` (slowest frame in the last half second) and `hitchesPerSec`
    (frames over 25 ms), to measure unevenness on a real phone.
  - Profiled with per-phase frame timing in the headless browser: no game event handler took
    over 8 ms; the one big spike (about 170 ms) was the map load behind the opening fade.
- 4v4 (5 Dec 2026): `bots.vehiclesPerSide` 8 to 4 (owner request). The server's human cap now
  follows it (`MAX_HUMANS`: one per seat, so 8). Bot roles are now handed out by seat on each
  side (front, raider, front, defender, ...) so a side of 4 still has all three roles; before,
  they came from the player id and a small side could miss one. The hub entry says 4v4.
  Measured in bot wars (6 rounds, 3 fronts, 8v8 vs 4v4): rounds still last 5 to 7 minutes (the
  ticket bleed from held points decides them), vehicle kills fall from about 20 to about 8 a
  minute, point changes from about 6 to about 3 a minute. Sides stay even: 10 wins each over 20
  rounds.
- Offline responsiveness (5 Dec 2026):
  - Cause: the offline war ran the sim at the server's 20 ticks a second and drew one tick behind,
    so your vehicle answered a stick move 50 to 100 ms late and moved in 20 Hz steps, and the
    camera trailed it (follow 6: about 170 ms to close most of the gap).
  - The tick rate is now per World (`World.hz`). The server keeps `net.tickHz` (20); the offline
    war uses the new `net.offlineTickHz` (60), so input lands within 17 ms and is drawn 17 ms
    behind. `camera.follow` 6 to 12 (owner OK). Sim cost at 60 Hz: about 0.24 ms a tick on a
    desktop CPU (warm-up unchanged at about 0.2 s).
  - Bug fix found on the way: scraping a wall cut a ground vehicle's speed by 15% per tick, and a
    heli's by half per tick against a tower, so they depended on the tick rate. Both are now per
    1/20 s. A bot war at 60 Hz plays like 20 Hz (kills 18.6 vs 20.7 a minute, point changes 6.3 vs
    6.8, collapses 13.1 vs 13.3, 3 seeds, within run-to-run noise).
  - New sim test: a 60 Hz world moves, reloads and times respawns like a 20 Hz one.
- Towers, building HP and frame rate (5 Dec 2026):
  - Towers: a standing building taller than the heli's flight height (14 m, less 1.5 m so the
    rotor never clips a roof) is a wall to helis: they slide along it, and their rounds stop on
    it (they still fly over and fire over anything lower). The starting front has 40 such towers.
    A third flow field layer (`air`) routes bot helis round towers; it is rebuilt with the others.
  - Building HP is capped at `buildings.maxHp` (1500, new in `tune.json`): the biggest building
    falls to about 18 s of one tank's sustained cannon fire, against up to 107 s before. Smaller
    buildings are unchanged (HP still comes from size). A bot war now sees about 130 collapses a
    round.
  - Damage bar: a building being shot shows an orange health bar over its roof for 3 s after
    each hit (red under 35%). A pool of 6 bars, so the busiest buildings show.
  - Frame rate: measured on the software renderer, the scene's cost is mostly pixels (halving the
    pixel ratio cut render time about 60%; removing all buildings only 25%, building outlines 4%,
    furniture 8%). So on low graphics (the phone default) the scene now renders at most 1.25x the
    CSS size (was 1.5x, about 30% fewer pixels) with 2x multisampling (was 4x). The HUD stays at
    full sharpness. Adaptive resolution now aims at 60 fps: it lowers the scene's resolution
    whenever frames average over 17.8 ms (was 21 ms) and climbs back at the refresh rate.
- Stutter and aiming pass (4 Dec 2026):
  - Stutter: each time a prop or building fell, the sim recomputed all 10 flow fields in one tick
    (about 11 ms on a desktop CPU, every few seconds in a bot war; several times that on a
    phone). Now the grids repaint at once and one field is recomputed per tick (the old field
    stays in use until then), and the search itself is about 3 times faster (typed-array heap,
    no tuple destructuring). Worst tick went from 21 ms to 3 ms; 99% of ticks are under 1 ms.
    The offline war runs the sim on the page's main thread, so this was a visible hitch.
  - Hits are on the straight line: a round hits the first vehicle, soldier or building its path
    crosses. Aimed weapons (cannon, heli gun and rockets) burst at the aim circle if nothing is
    in the way. That was already so; what was wrong is below.
  - The gun used to fire once the turret was within about 11 degrees of the aim, so rounds left
    up to 8 m off at 40 m. Now it waits until it is within `aim.fireCone` (0.06 rad, about 3.4
    degrees) and the round then leaves along the aim line itself (`sim/world.ts`).
  - Turret speeds doubled at the owner's OK: tank 2.4 to 4.8, APC 4 to 8, AA 5 to 10; the
    heli aims with its body, so its `turnRate` went 3 to 6 (and the unused `turretRate` 6 to 12).
  - Aim stick: its base stays where the thumb landed (it used to slide after a thumb pushed past
    the rim, so the aim drifted); pushing past the rim holds full throw. Aimed weapons' throw now
    runs from the dead zone's edge to the rim.
  - Dead zone (`aim.deadZone`, 30% of the stick radius) is drawn as a small ring and turns red
    while letting go would cancel. Any release inside it does not fire, except a quick tap
    (under `aim.tapMs`, 220 ms, never leaving the centre), which still fires at the nearest
    target. Tap timing uses the events' own times, so a slow frame cannot turn a tap into a hold.
  - Aim snap: while dragging, an enemy the weapon can hurt within `aim.assistRad` (0.12 rad) of
    the stick's line snaps the aim onto it (infantry count as 1.5 times further off than
    vehicles; aimed weapons only if it is within `aim.assistReach`, 10 m, of the stick's throw).
    The aim line turns yellow when locked.
  - Aim line: straight-fire weapons (MG, autocannon, AA gun) show their full range (it showed
    75%), and a faint second line shows where the gun points until it is on the aim line.
  - Bug fix: on a phone the alternate weapon button only appeared after the first touch, so a
    first press on it fired the main gun. Touch screens now start in touch mode.
  - Tests: the tap check sends realistic event times; a new check proves that letting go in the
    centre (a hold, or a drag out and back) does not fire.
- Level design pilot (4 Dec 2026), Downtown and Civic Plaza, hand-placed in `sim/map.ts`:
  - Three-lane plan (`LANES`): a north flank, a centre lane to C and a south flank. Each lane
    crosses the border in a fixed band (north y 22..40, centre y 78..114 round C, south y 152..164),
    so lanes carry on into whatever district is across the border.
  - Each half puts its two points in different lanes, so every lane has an objective.
  - Downtown: the Avenue (18 m boulevard, planter median, long sightlines) through Exchange Square
    (B); the Core, a narrow street that kinks through the Midtown crossing so the base cannot see
    C; Market Street through the Transit Plaza (A). Lanes meet only at four narrow connectors
    (the chokes); 2.5 m slots between buildings are infantry-only short cuts.
  - Civic Plaza: Parade Road through the Ministry Court (outer point), joined to the square by one
    narrow gate; the Ceremonial Axis into the Great Square and on to C (the open long-range lane,
    split by an obelisk); Arcade Lane along the square's south side, by the inner point. The
    library is now a marked landmark on the square's north side.
  - Designed districts may build up to the border (closing the old open border street) except
    round C. `Gen.block` and `Gen.street` record the render layout for hand-placed districts.
  - Each point has its own cover set-up (jersey barriers at Exchange Square's mouths, buses at
    the Transit Plaza, planters across the Great Square, sandbag nests in Midtown).
  - Measured in a bot war (4 seeds, up to 8 min each, before vs after): ground vehicles' time in
    the flank lanes 0% to 7% each; point captures 5.3 to 8.2 a minute; kills away from points
    (fights on the way) 12% to 24%. Point C is the hottest spot (37% of kills near it).
- Layout and destruction pass (4 Dec 2026), owner picks: baked rubble heap, visual-only layout,
  street furniture, round library, team-shape badges:
  - Streets: districts on a street grid now draw their open ground as asphalt and each city block
    as a raised sidewalk ring with a kerb around a slightly darker lot (`src/render/streets.ts`).
    Streets 10 m and wider get centre dashes and zebra crossings either side of each junction;
    Old Town's narrow lanes get none. The per-building kerb slabs are gone. The block and street
    layout is recorded by `buildMap` in `GameMap.layout` (render only; nothing in the sim reads it).
    Parked cars already sat at the kerb, so they now read as kerbside parking.
  - Yards, plazas and runways are drawn a little higher, so they sit on top of the sidewalks.
  - Rubble (`src/render/rubble.ts`): a detailed rubble pile is rendered once at load, from above,
    into a tileable texture. When a building falls, its chunks tumble briefly and shrink away while
    one low lumpy mound rises over its footprint and spill zone (exactly the area the sim blocks),
    with that texture projected straight down and tinted by the building's wall colour. Every heap
    is one merged mesh, so the whole city's rubble is a single draw call. Ruins that start the
    round collapsed are heaps from the start.
  - Street furniture (`src/render/furniture.ts`): lamp posts along every block edge, benches
    between them, bollards at block corners and the odd bus shelter. Ground vehicles knock them
    over (lamps fall, low things flatten) with a small puff, like trees. Render only.
  - Round library: Civic Plaza's squarest big block is drawn as a rotunda: a two-step podium
    filling the rectangular footprint, a windowed drum, a colonnade, and a stepped copper dome with
    a lantern. It is built from the same chunks, so it collapses into a heap like any building.
  - Team shapes: Cobalt points are squares, Crimson circles and neutral diamonds, on the A to E
    badges in the top bar, the badges over the points and the minimap (`src/render/shapes.ts`).
- 3D asset pass after the concept board (4 Dec 2026), all render-only, no sim or protocol change:
  - Buildings: cream, limestone and overcast-grey walls per district; facades are one window
    band per storey with mullions, a sill and a plinth course (no more window grid); a grey-sage
    roof slab with a pale parapet lip on every block; bigger blocks step down over one corner (a
    roof terrace); shop awnings on street fronts in Old Town, Downtown, Riverside and Suburbs;
    Industrial halls get sawtooth roofs with glazed slopes. Rooftop units sit on the higher roof.
    All of it is extra chunks in the same instanced mesh, so it still collapses into rubble.
  - Props: parked sedans are now hatchbacks and trucks are box vans, in road-adjacent greys;
    concrete walls are jersey barriers; planters have clustered shrubs.
  - Vehicles: the light hatches and details on all 12 models take the team's light tint instead
    of sand, so each vehicle's top reads as one team colour.
  - Road: a lighter overcast grey.
- Muted diorama art pass (owner pick, 4 Dec 2026), placeholders only:
  - Every environment colour (ground, district decor, buildings, props, trees, kerbs) goes
    through `mute()` in `src/render/toon.ts`: saturation capped at 0.2 and lightness squeezed
    into a narrow mid-to-light range. Team colours, capture points, the team base pads and
    effects keep full colour.
  - The world uses a flatter light ramp (`ENV_RAMP`); units keep the full-contrast ramp, so they
    are the punchiest things on screen.
  - Parked cars recoloured to greys, sand and sage (they used team red and blue and a yellow
    close to your highlight ring). The river is grey-green instead of team blue. Window grids on
    facades are softer. The district border line is pale instead of yellow.
  - Environment outlines are a warm dark grey and thinner; unit outlines are near-black and
    slightly thicker.
  - Vehicles and wrecks are drawn 20% larger (`UNIT_SCALE` in `scene3d.ts`, looks only: hit
    radii, muzzle flashes and the heli's altitude match the sim) and get a soft contact shadow,
    which is also their only shadow on Low graphics. Your highlight ring grows with them.
- Weapons (owner's design, 3 Dec 2026; `tune.json` `weapons`, each vehicle names `main` and `alt`):
  - Tank: Cannon (aimed, splash) and Heavy MG (anti-infantry, light damage to helis).
  - APC: Autocannon and AT missile (heavy damage to ground vehicles, flies over infantry).
  - Heli: Gun cannon (bursts that hurt ground vehicles) and Rocket salvo (8 rockets on an area).
  - AA: AA gun (3 rounds per shot in a tight cone; air and infantry) and AT mines (dropped
    behind, arm after 1 s, go off under enemy ground vehicles, at most 6 each, last 90 s; enemy
    mines show only within 12 m of you).
  - Ammo pips (Brawl Stars style): each weapon holds a few pips that refill one at a time; a pip
    fires a burst. Vehicle `damage`, `reloadSec` and `range` are now multipliers on both weapons,
    so perks and commander passives still apply.
- Controls:
  - Phone: drag the right thumb to aim (a line on the ground shows where; aimed weapons land where
    the stick says, with a ring for the blast), release to fire. Release without dragging (a tap)
    fires at the nearest target in range, infantry first. Drag back to the centre to cancel. The
    orange button on the right is the alternate weapon and works the same way.
  - Desktop: hold left mouse or Space for the main weapon, right mouse or Q for the alternate;
    the ability moved to E or Shift only.
- Weapon status: a panel bottom-left shows both weapons, their pips (the refilling one drawn in
  part) and the seconds to the next pip when empty; the phone alt button shows its pips and
  refill ring; your main weapon's pips also sit under your health bar in 3D.
- Armour facing (`tune.json` `armor`): ground vehicles take 0.75x from the front, 1x from the side
  and 1.5x from behind (helis have none). Your rear hits show "REAR HIT" over the target.
- Repair (`tune.json` `repair`): 2% of max HP a second after 6 s out of combat (no damage taken or
  shot fired); 6% a second inside a point your side holds and is not contested, even in combat.
  Wrench's passive is now faster (2x) and sooner (half the wait) regeneration.
- Longer lives: vehicle HP raised (tank 4000, APC 3600, heli 3000, AA 3200), and a vehicle death
  now costs 0.5 tickets (was 0.25) so rounds still end. Bot war (4 seeds, 10 min each): median
  vehicle life 28 to 43 s by type (was about 10 to 14 s), rounds 6 to 8 min.
- Bots: pick the best loaded weapon per target, fire alternates and lay mines. They now split
  into front, raider and defender roles, because with tougher vehicles every bot parked on the
  middle point and no point changed hands in 10 minutes.
- Protocol v5: your ammo, mines and the alternate-fire bit travel on the wire, plus a trigger
  message for a released stick or tap.
- Tests: 5 new sim tests (weapons and triggers, mines, armour, repair, bots' alternates and
  vehicle life); controls test checks right-click alt fire, the phone tap, and the alt button drag.
- 8v8 (owner request, 3 Dec 2026; since replaced by 4v4): `tune.json` `bots.vehiclesPerSide` 16 to 8, and the live server
  takes at most 16 humans (`MAX_HUMANS`). Bot-war measurement (4 seeds, 40 min each): median
  round 7.1 min (was 5.5), 69 vehicle kills a minute (was 144), point flips 2.7 a minute (was 1.4).
  Tickets (150) are unchanged.
- Mobile performance pass (owner report of lag on phones, 3 Dec 2026):
  - The HUD canvas (uploaded to the GPU as a texture) now redraws only when something changed or
    animates, otherwise 12 times a second, instead of every frame. That upload was the largest
    single cost in the phone profile.
  - Things that move every frame left the HUD canvas: vehicle health bars, point badges and Ghost
    reveal markers are drawn in the 3D scene; minimap dots and the touch sticks are a GPU layer.
  - Adaptive resolution: if frames run slow, the 3D scene renders at a lower resolution (down to
    60%) and is scaled up behind the sharp HUD; it undoes a step that does not help and steps back
    up when frames are fast again. Phones cap the HUD at 2x.
  - Low quality hides the outlines on props and trees (buildings and vehicles keep theirs). Phone
    3x Low in a fight: about 179k triangles and 60 draw calls, was about 264k and 76.
  - All vehicle models are built and their shaders compiled while the first map loads, so the
    first spawn of each type no longer stutters.
  - `?debug=1` shows a live performance readout (fps, frame time, 3D render scale, HUD redraws a
    second, draw calls, triangles), so real phone numbers can be reported.
- Sharp HUD (owner request, 3 Dec 2026): the HUD draws at the screen's own pixel ratio (up to 3x),
  independent of the 3D quality cap. Before, phones on Low drew text at 1.5x and stretched it to
  3x. When the 3D scene's ratio is lower than the HUD's, the scene renders into an offscreen target
  that is scaled up behind the HUD. Text outlines use round joins (no spiky edges).
- Animated UI and transitions (owner request, 3 Dec 2026), all in `src/render/hud.ts`:
  - Menu, help, loadout and commander panels scale and fade in over a light dim, and fade out.
  - Buttons light up on hover (desktop) and flash when pressed.
  - Toasts drop in, reflow smoothly and fade; level-up toasts pop in larger with a gold sweep.
  - Kill-feed lines slide in from the right, glide up and fade out.
  - Ticket bars and the XP bar ease to their values; the XP bar glows on level-up.
  - Your health bar eases, shows a light trail for damage just taken, and pulses red when low.
  - Captured points send out two rings in the new owner's colour (top bar and over the flag);
    contested points pulse smoothly instead of blinking.
  - A cross snaps in where your kills die, then fades.
  - Ability: a ring bursts out when it comes off cooldown, the edge breathes while it is ready,
    and pulses while it is active.
  - Death screen: the band fades in, the title drops in, the vehicle cards rise in one after
    another, with a deploy countdown bar.
  - Deploy: a short fade from dark hides the camera cut, and a ring marks your new vehicle.
  - New round map: a fade in from dark covers the map swap. The battle intro band opens from the
    centre and its lines slide in.
  - Round over: the band opens and VICTORY or DEFEAT stamps in, with the lines below following.
  - None of these block input or play; buttons answer only while their panel is open.
- Commanders (`sim/commanders.ts`, `tune.json` `commanders`), decided in chat on 3 Dec 2026:
  - Blitz (Assault): Overdrive, a short speed and damage boost; passive +damage.
  - Wrench (Engineer): Field repair, an instant heal; passive faster and sooner regeneration.
  - Lifeline (Support): Resupply, faster reload for a few seconds; passive: friendly troops near
    your vehicle capture faster.
  - Ghost (Recon): Spotting pulse, reveals enemies in a wide radius on the minimap; passive
    longer vision range.
  - Flak (Anti-air): Lock-on burst, shots fired during it home on helis; passive +damage vs air.
  - Breaker (Demolition): Breaching charge, heavy bonus damage to buildings and props; passive
    +building damage.
  - Rush (Vanguard): Ram shield, no damage taken and rams hurt what you drive into; passive +speed.
  - Ace (Pilot): Flares, break every missile lock on you; passive better air handling.
  - Any commander works with any vehicle. Bots pick commanders at random and use their abilities.
- Light fog on the minimap only: enemies show only inside the vision of a friendly vehicle, a
  point your side holds, or an active Ghost pulse. The 3D view is unchanged.
- Controls: the ability is on E or Shift on desktop (right-click is now the alternate weapon), and a round button on the right
  edge on phones. C opens the commander screen.
- Commander screen: menu row "Commander", the C key, or the button on the death screen. Eight cards
  with placeholder portraits (coloured tiles with a letter). Free pick, saved per browser, used
  from your next deploy. Play continues underneath.
- HUD: an ability panel (bottom-left) with portrait, cooldown bar and seconds left; a yellow border
  and draining bar while the ability is active. The death screen names your commander.
- VFX and sound: a per-commander burst and sound on use, a Ghost ring, Ace flares, a shield bubble
  for Rush, an exhaust boost for Blitz, and trails on homing missiles.
- Protocol v4: vehicles carry the commander and an "ability active" bit; your own snapshot carries
  your commander, cooldown and time left. New client messages: use ability; the choice message and
  connect URL carry the commander.
- Tests:
  - `scripts/test-warfield-sim.mjs`: 5 new commander tests (21 in all): passives, cooldowns and
    events, Wrench/Rush/Lifeline/Breaker effects, Flak homing and Ace flares, bots using abilities
    and the wire format.
  - `scripts/test-warfield-controls.mjs`: commander pick, kept after reload and carried by the
    deployed vehicle, E fires the ability, and a phone tap on the ability button. Menu checks
    updated for the sixth row.

## Key technical decisions
- (19 Dec) Idle redraws are skipped only on the landing, not in battle: measured, every battle
  redraw changed pixels, so skipping there would freeze the clock and cooldowns. Anything new shown
  on a landing page that changes over time must set `busy` or join the landing key in `draw`.

- (19 Dec) HUD as a DOM 2D canvas (owner allowed overriding the WebGL-only UI rule for a better
  solution): the browser composites it, so a redraw costs only the drawing, with no texture copy.
  Things that must be above the HUD and move every frame went to a second 2D layer rather than a
  second WebGL context (no extra GPU context, a handful of shapes per frame).

- (19 Dec) Prewarm compiles twice (screen and offscreen output) rather than always rendering
  through the offscreen target: the extra compile happens once at load (about 1 s longer to the
  first vehicle in the software test browser, behind the landing menu) instead of mid-fight.

- (19 Dec) No hit-stop (a freeze on hits). Defilade is single-player; online, a pause in our
  frames would read as lag and desync the view from the server. The flash and camera kick give
  the impact without stopping time.
- (19 Dec) Marks are one texture painted on the GPU, so they cost the same with 5 or 5,000 marks
  (no per-mark meshes, nothing recycled). Painting is batched to 4 times a second because
  switching to a map-sized target is costly on phone GPUs.
- (19 Dec) Wrecks are visuals only: they do not block or give cover (that would be a sim and
  gameplay change; not asked).
- (19 Dec) Budget measured (test browser, software GL, phone, 10 s Conquest fight): before 68 draw
  calls / 101k triangles / 82 ms a frame; after about 82 draw calls / 102k triangles / 89 ms. The
  frame time difference is within this renderer's noise; the new batches add at most about a
  dozen draws, fixed. Puffs keep their existing cap (900 x budget), so lingering smoke cannot
  exceed the old worst case.

- Prediction replays commands rather than smoothing toward the server: the server moves a human
  once per command (not per tick), so the client's replay lands exactly where the server did when
  nothing else interferes (sim test checks this to 1e-6 m). Other vehicles, rams and collapses are
  not predicted; they show as small blended corrections.
- Lag compensation favours the shooter by a fixed `interpDelayMs` (the client's view delay
  relative to event arrival), so no client-reported time is trusted.
- New tune key `intro.growSec` 3.6 (codex's timing for the 2D grow). It is longer than the 0.5 s
  snap the owner asked for on the 3D intro; it is in the debug panel to try shorter.
- The 2D intro is drawn in the HUD canvas (repo rule: UI in the canvas, no DOM); the WebGL view
  behind it renders an empty black scene.
- The 3D intro stays in the code behind `?intro=3d` until the owner picks one.
- Codex's logo PNGs (ui-title-logo.png) are not on R2 yet (awaiting the owner's approval of codex's
  title design), so the code-drawn logo is used.
- `tune.json` intro keys: `driveSec` and `slowMo` are gone (the old slow-motion charge); the new
  keys are `entrySec` 0.5 (owner's "0.5 s"), `logoSec`, `holdSec` and `fadeSec`.
- Equipment tint #8e989f: the first pick (#b4b8ba) was invisible on pale roofs; a red test proved
  the masks line up, then a cooler mid grey was chosen so equipment reads on every district.
- Vehicle paint and details are separate instanced meshes so glass and lamps stay dark and pale
  whatever the paint. Costs one extra draw call per vehicle look (about 7 more in total). Only
  top-visible details are geometry; side glass stays out (modelling rule).
- No taxi yellow or team-like reds and blues in car paints, so a car never reads as a unit or as
  your highlight.
- River depth uses a stencil hole, not cut geometry: the ground is many overlapping full-size
  boxes, and cutting each around every water rect would touch most of the ground code. Bank walls
  only face into the water, so back-face culling hides the near wall and the far wall shows, as
  in a real cut. 1.6 m rather than 1 m: at the play camera's steep angle a 1 m wall was a hairline.
- The title intro never blocks play: the war runs under it, and it skips on any input. It is
  shown on every load (owner's choice).
- Turned footprints keep x0..y1 as their bounding box, so every existing AABB user (spill
  rects, quick rejects, the renderer's centre maths) keeps working; only the four geometry
  helpers and nav painting look at `ang`. Side 2 mirrors x, so its turn is negated.
- Avenues are render-only, like streets: the sim sees only the buildings and props they displace.
- Diagonals were tuned by bot rounds, not by eye: the first layout moved Suburbs to 66% and
  Downtown to 31%. Square estates outside Orchard Lane, an 8 m Broadway and Mall, and bigger
  turned blocks along them brought both back.


- Colour match measured, not eyeballed: a temporary URL probe painted one material magenta to
  mask its pixels, then medians of sunlit pixels were compared with patches from the mockup.
  Result (mockup -> game): asphalt #959697 -> #959698, sidewalk #beb8b1 -> #c0bab1, roof #cac3bb
  -> #c9c2b9, shaded facade #8e8c86 -> #8c8b84. Multipliers are linear, applied after the decor
  colours, so the sim's colour keys (and the texture lookup by colour) are unchanged.

- Lighting (8 Dec 2026): measured, not guessed. Before: roof 177, shaded facade 84 (sRGB grey).
  After: roof 177, facade 147 on both High and Low (codex target: roof about 20% brighter). The
  bounce lifts only vertical faces, so ground shadows keep their contrast; units don't get it,
  so they stay the most contrasty thing on screen. On Low, walls facing away from the sun are not
  shadowed, so the bounce is off there. Kept the lime self marker (owner, 6 Dec) over codex's
  #ffe14d, and kept building outlines: a one-shot test without them blurred roof edges into the
  lighter facades and hid rooftop units.

- Models come from codex's own generator data, not from tracing the SVGs, so shapes match the
  sheets exactly and refit to any footprint.
- Facade and ground textures are near-white detail tinted by the existing colours, so the owner-
  approved muted palette is unchanged and a missing PNG only removes detail.
- Not built as geometry, by the modelling rule or because the ground decor already shows them
  from above: bridge piers and the swing bridge drum, the rail yard, causeway, jetty, embankment
  faces, the foundry yard walls, the bund, the citadel gate and breach, home yard and base edge
  (the owner-specified yard look stays). tex-asphalt-centre, tex-asphalt-zebra (road paint is
  geometry), tex-runway-threshold, shore, water and rubble PNGs are loaded but not used yet.


- Building looks live in the existing render-only `style` field, so the sim still treats every
  building as its rectangle and the protocol did not change. The curved and round shapes sit
  inside the footprint, so what blocks you is at most the drawn rectangle.
- The renderer's colour picks for buildings after Old Town shift slightly (the special looks skip
  some random draws). Palettes are unchanged; only which colour a block gets may differ.
- Cover placed on a point helps the attacker more than the defender in bot play: moving
  Downtown's sandbags onto the new point dropped it to 31%, so the cover stays off the point.
- The Airfield control tower sits just outside the 15 m point clear zone so it is not rejected.
- Old Town's A was placed by sweep: with both points sheltered (A in the west market) Old Town
  won 83%; A in Cathedral Square-side positions swung from 62% (x 130) to 33% (x 142);
  x 139 by the south gate gave 20 of 40.

- Points first, then the layout. Riverside's B was placed by sweeping positions with bot rounds:
  near bank behind the river won every round from both sides; deep on the far bank lost most;
  the far bridgehead of the rail bridge is even. The river guarding a point is decisive, so on
  split maps each point needs a route that does not cross the barrier for the attacker.
- The gate is per district (40-60% over both pairs, 10+ rounds each), since per pair 10 rounds
  carries about +-15% of chance.

- Yards are extra map width, not carved out of the districts, so every district layout and the
  border bands are unchanged; only `toWorld` shifts by `YARD`.
- No firing from inside your own yard (my call, flagged below): with invulnerability, firing out
  would make the yard a free turret.
- Bots do not swap in the yard (they pick at deploy as before).
- Map design direction (owner, 6 Dec 2026): per-district archetypes with a signature feature,
  points placed first, campaign goes from a dense core (Downtown, Civic Plaza) to open edges
  (Harbor, Airfield). Table: Harbor split by water; Industrial dense maze with a rail cut; Old Town
  fortress hub; Downtown three lanes (kept, south point moves in); Civic Plaza kept as the pilot;
  Riverside split by a river with 3 crossings; Suburbs open with scattered cover; Airfield open
  field. Each must pass the measure script at 40-60% wins in both pairs it is in.

- Weapons gained four fields (`lockSec`, `turn`, `smoke`, `squad`, all 0 on the old weapons) and
  vehicles an `alt2` key, so a sidegrade is just tune.json data. Smoke and the squad drop act
  where the vehicle is, like mines (`unaimed()`), so they never wait for the turret.
- The sidegrades sit in the unlock track after the first shape skins rather than at the end, so
  they arrive mid-progression. Existing players whose picks are now above their level fall back to
  standard for those picks (stored progress is re-checked on load).
- The renderer and the offscreen scene target now have a stencil buffer (for the lime
  silhouette). The lime shell has renderOrder 6 so every opaque mesh has written the stencil first.
- The 30 s shutdown uses a Durable Object alarm rather than a timer, so it fires even if the
  object would otherwise be evicted; `deleteAll()` wipes the room's campaign and settings.
- Codes are picked at random on the client (24^4, about 330k codes). Two groups picking the same
  code at once would share a room; acceptable for a prototype.
- Room codes are typed on canvas keys, not a DOM text field (canvas-only UI rule).
- The invite link is the page's own address plus `?room=CODE`. On itch.io the game runs in an
  iframe, so the link opens the game's iframe page directly rather than the itch.io page.
- The self outline swaps the outline material on your vehicle's meshes each frame (cheap: one
  vehicle), so a respawned or rebuilt vehicle picks it up without extra bookkeeping. It keeps
  normal depth testing, so tall buildings can hide it; the camera's near top-down view keeps that
  rare. The old ring drew over buildings.
- Walls and sandbags are slow ground for vehicles rather than crushable, so infantry keep their
  cover (owner picked "keep them standing", 6 Dec 2026).
- The infantry group bonus applies to vehicle targets only, so infantry fights stay as they were.
- UI art loads at run time from the packed manifest rather than being imported, so the art stays
  out of git and the bundle, and an art-free checkout builds and plays the same.
- Selected panels in codex's set are dark with a yellow border, so selected text turns yellow on
  the sprites (it stays dark on the old yellow fill).
- The alternate weapon sprite carries its own chevron icon, so with art the weapon name moves
  under the button and the pips sit low inside it.
- Battlefield balance changes hit counts and reload times together: hit counts alone cut median
  vehicle life in an all-bot war from 21.5 s to 7 s. With slower reloads it is about 13 s. Bots
  never retreat to regenerate, so that figure is a floor; the sim test floor moved from 20 s to
  8 s on the owner's choice.
- The heli gun pod and AA mines were set to the high end of Battlefield first and were the top
  killers in bot wars (bots drive over mines a human would avoid), so they sit at 30 shells and
  4 mines.
- Battlefield damage through `vsGround`, not `damage`: the cannon's per-shell damage also drives
  building and infantry damage, which were not part of the request.
- Streets are kept clear by one rule in the map builder rather than hand-moving each building, so
  future district edits cannot put a building on a road (and a test guards it).
- Dense views are fill-rate bound (the phone not heating up and the drops tracking building
  density point there; buildings were 50 to 63% of a dense view's cost). Cheapest fix first:
  draw order, which changes no pixels. Building outlines stay on Low for now because they carry
  the look; turning them off on Low would save about another 14% in dense views.
- Offline only goes to 60 Hz: the server stays at 20 Hz (bandwidth and Worker CPU), and the
  sim is written in seconds, so both rates play the same.
- Tower collision is a sim rule (server and offline alike), not a render trick, so a tower is real
  cover from air attack.
- The frame-rate cut is a resolution change, not a content cut, because measurements showed
  pixels cost far more than geometry. Draw calls (about 50 to 90) and triangles (about 230,000)
  were left alone.
- Flow fields are recomputed one per tick after a collapse instead of all at once. Bots follow a
  slightly stale field for up to half a second; physical collision is unaffected.
- The new aim values live in a new `aim` section of `tune.json` (on the `?debug=1` panel).
- Aim snap runs on the client (it only moves the aim point the client sends), so it needs no
  protocol change and the server stays the judge of hits.
- Level layouts are hand-placed rectangles, not ASCII maps or an editor: small, reviewable, and
  the sim test checks every point stays reachable from both bases for vehicles and infantry.
- The library is chosen by a landmark flag on the building (`style` 1) instead of a size guess.
- The palette is enforced by one function (`mute()`) instead of hand-picking every colour, so new
  props or districts stay in range automatically. Its limits (`ENV_SAT`, `ENV_LO`, `ENV_HI`) and
  `UNIT_SCALE` are art constants, not game feel, so they are not in `tune.json`.
- HUD pixel ratio cap 3 on desktop, 2 on touch screens (`UI_MAX_PIXEL_RATIO` in `src/main.ts`);
  the 3D caps stay High 2, Low 1.5, times the adaptive scale (0.6 to 1).
- Adaptive resolution and the HUD idle rate (12 a second) are rendering constants, not game feel,
  so they are not in `tune.json`.
- Animation timings (0.14 to 0.9 s) are UI presentation constants in the HUD, not game feel, so
  they are not in `tune.json`. Say if you want them there.
- Passives are folded into the vehicle's stats at spawn, like perks, so most of them need no
  per-tick code. Wrench regen, Lifeline capture and the actives run in the sim tick.
- Homing is a flag on the shot, steered in the sim and mirrored in the client's shot drawing. Ace
  flares clear the homing flag and disable the proximity fuse on shots aimed at you.
- The fog is a client-side minimap filter only. The server still sends every vehicle, so it does
  not stop a modified client from seeing everything; fine for a prototype without accounts.
- The ability runs on the server online (the client sends a "use ability" message), the same as
  firing.
- Starting values (mine, not human-tuned): all `tune.json` `commanders` values (cooldowns 20 to
  30 s, durations 3 to 6 s, multipliers), vision range 55 m, point vision 25 m.
- Performance: sim tick about 0.53 ms (was 0.37 to 0.44 ms). Desktop High about 200 draw calls in a
  busy fight, Low about 87.

## Open questions
- (19 Dec) The sun moved from codex's approved 50 degree lighting pass to about 40 degrees for longer
  shadows. Keep it, or go back?
- (19 Dec) Should wrecks block movement or give cover? They are visual only now. BRIEF.md may
  need updating to record the lasting battlefield marks and wrecks (from the owner in chat).

- The TDM soak is bots only; a human play test of the six offered arenas is still needed. BRIEF.md needs updating to describe TDM and the private room
  lobby (host, team switch, Start), which came from the owner in chat (10 Dec 2026).
- Should the heli also face the auto target when only the left stick is used (it would fly
  sideways while facing the enemy)? Ground vehicles only for now. BRIEF.md may need updating to
  record the left-stick turret tracking.
- tune.json aim.tapMs is no longer read: the fire and alt buttons treat any press released in the
  centre as a tap (owner asked for tap-to-shoot, no hold). Remove the key, or keep a time limit?
  BRIEF.md may need updating to cover the Mobile Legends style fire button.
- Off-role chip values (9 Dec 2026) and the shorter vehicle life (median 28.7 -> 22.9 s in a bot
  war) need a play test: is the chip noticeable but not a counter? BRIEF.md's counter triangle
  ("beats") still holds, but BRIEF.md may need updating to say off-role weapons chip.
- BRIEF.md says nothing about infantry attack animations or the javelin's top attack; both came
  from the owner in chat (9 Dec 2026). BRIEF.md may need updating to record them.
- BRIEF.md does not describe the intro's freeze-frame style or the parked vehicle looks; both came
  from owner requests in chat (9 Dec 2026). BRIEF.md may need updating to record them.
- 2D or 3D intro? The 2D convoy is the default on trial; the owner picks one and the other goes.
- Codex's title design (52467b5d: logo PNGs, letterbox .065h, hold 1.4 s) awaits the owner's
  approval before codex uploads it. BRIEF.md may need updating to record the chosen intro.
- BRIEF.md does not mention a title screen, an intro animation or river banks; the owner asked for
  them in chat (8 Dec 2026). BRIEF.md may need updating to record them.
- BRIEF.md does not mention diagonal streets or turned buildings; the owner's "1 a d 2" answer
  (angled buildings and diagonal roads) chose them. BRIEF.md may need updating to record it.


- Lighting: codex's look target (city-palettes.png, capture-point-390px.png) is on Tian's PC; the
  pass matches codex's written numbers but has not been compared against the mockup.
- Codex's revised shell impact (8762c104): bundle on Tian's PC, codex cannot push. Deferred by
  Tian to a later session ("Effects next time").

- BRIEF.md has no art or modelling section; the top-down modelling rule now lives in CLAUDE.md and
  the kit sheets in codex's delivery. Record them in BRIEF.md too?
- Codex's ground textures are very low contrast; I stretch them x3 (`DETAIL` in groundTex.ts).
  Owner may want codex to repaint them bolder instead.
- Water keeps its animated shader; use tex-water-* and tex-shore-* there, or leave as is?


- Riverside's B is on the far bank by measurement, matching the approved table's "one on the far
  bank"; the island neck (24 m land link to the far bank) is my addition to stop the island being
  untakeable.

- Autocannon at +50% vs vehicles is my pick for "slightly more effective"; tune by play.

- BRIEF.md does not cover home yards (size, safety, no firing out, instant swap); it may need
  updating. "No firing from the yard" was my decision, not the owner's.
- BRIEF.md does not describe district archetypes or point placement rules; the approved table
  above may need recording there.

- BRIEF.md may need its UI section updated again (top-centre points/tickets, bottom-centre health)
  and for Brawl Stars style aim footprints.
- Infantry at x6 rifles and 300 javelins: a full wave now takes most of a tank in a few seconds.
  That is what was picked; tune by play.
- BRIEF.md may need updating for the sidegrade weapons and where they unlock: the notes did not
  say the level, so I placed them at levels 10-13. Smoke numbers (40%, 6 s, 8 m), squad cooldown
  (45 s) and the missile numbers are my first guesses; tune by play.
- Lock-on gives no marker on the locked heli yet, only the HUD text. If players can't tell what
  they are locking, a bracket on the target is the next step.
- Ranges still exceed the portrait view sideways (about 24 m). If off-screen hits still feel
  unfair, the next lever is a further zoom-out on portrait, at the cost of smaller units.
- Javelin numbers (90 damage every 6 s) are my first guess at "decent flat damage"; tune by play.
- BRIEF.md may need its UI section updated for the new layout (minimap top-left, scores
  top-right, ability left, full-width health strip, picker on the respawn screen only).
- BRIEF.md may need updating for the start menu and rooms (create, join by code, bots box, 30 s
  shutdown, per-room campaign); it currently describes one shared live war.
- Should the invite link point at the itch.io page instead of the game's iframe address? That
  needs the itch.io page to pass the room code in, which itch does not do by default.
- BRIEF.md may need updating for the 6 Dec 2026 gameplay notes: base-only respawn, heli capture at
  half rate, infantry squads and their group bonus, vehicles crossing obstacles at half speed, and
  (coming) the start menu and multiplayer rooms.
- The new infantry values (`creeps.*` squad and group numbers, `waveIntervalSec`) are my first
  guesses, not tuned in play. Same for `capture.heliWeight` 0.5 and `rubbleSpeedMult` 0.5, which
  the owner asked for directly.
- UI art and the new vehicle shapes were approved in chat (6 Dec 2026, "complete all the 3D ones
  and implement the UI elements"). BRIEF.md has no art section and may need one.
- Should the unused sprites (fire arc, locked aim line, point flag, commander card, minimap unit
  markers) replace their current shapes? Each needs a small design call.
- Bots never retreat, so they get little from the faster regen. Teach them to pull back when low
  (and to avoid enemy mines)? BRIEF.md does not cover bot tactics at this level.
- BRIEF.md may need to record the Battlefield-reference balance and the retreat-and-regen loop as
  design intent, since both now drive tune.json.
- Cannon splash on vehicles is still half a direct hit (now about 405 front-armour damage from a
  near miss). Battlefield splash on armour is smaller; lower it if near misses feel too strong.
- Turn building outlines off on Low quality for more frame rate in dense areas (about 14% in
  the headless measurement), at the cost of a flatter look on Low? Owner's call.
- The frame-rate readout is on for everyone in every build, not just debug (owner request). Hide
  it again before any public release?
- BRIEF.md says 16v16 (lines 3, 48 and 119); the owner asked for 8v8 on 3 Dec and 4v4 on 5 Dec
  2026 in chat. BRIEF.md needs updating.
- With 4v4 the map (320 x 192 m, 5 points) feels emptier: about 8 vehicle kills a minute against
  20 at 8v8. Keep, or shrink the map or the point count for 4v4? Tickets were left at 150.
- BRIEF.md does not say how helis relate to buildings or how tough buildings are; towers
  blocking helis and the HP cap were decided in chat (5 Dec 2026) and may need recording there.
- The HP cap (1500) and the damage bar timing are my starting values for the owner to tune.
- Battlefield comparison asked by the owner: Battlefield's destruction is authored states
  (EA describes part-based destruction and a state-transition system). Warfield works the same
  way (standing or a fixed rubble footprint), so the nav update cost stays small.
- BRIEF.md does not cover aim assist, the release dead zone or the fire cone (decided in chat,
  4 Dec 2026); they may need recording there.
- The new `aim` values and the doubled turret speeds are my starting values for the owner to tune.
- Lead on moving targets is not done: rounds go where you aim, so a fast target needs leading by
  hand. A lead hint or lead in the snap could come next if misses on movers remain.
- Level design pilot: does the three-lane plan feel right in play? If yes, the same rules go to
  the other 6 districts (Harbor, Industrial, Old Town, Riverside, Suburbs, Airfield).
- The pilot moved points (owner OK, 4 Dec 2026). BRIEF.md does not describe lanes or point
  placement rules; the three-lane plan may need recording there.
- The round library collides as the rectangle under its podium (agreed in chat, 4 Dec 2026).
  True round collision would need a new shape in the sim; say if wanted.
- The "calmer height rhythm" from the layout request was not done: building heights are sim data
  (they set HP and how far rubble spills), so changing them is a gameplay change. Say if wanted.
- BRIEF.md does not cover the visual city layout (streets, sidewalks, furniture), the library or
  team-shape badges; these were decided in chat on 4 Dec 2026 and may need recording there.
- BRIEF.md has no art direction section; the "muted diorama" choice (4 Dec 2026, in chat) may
  need recording there.
- Codex was briefed for a reference board (muted world, saturated units, toy-city palettes,
  small-size vehicles, phone readability); waiting on a Codex session to pick it up.
- The ground is now a fairly even mid grey; a warmer tint per district could help, once the
  owner has seen it in play.
- BRIEF.md needs updating for the weapons and controls decided in chat (3 Dec 2026): the main
  and alternate weapon per vehicle, ammo pips, drag-aim and release-to-fire, tap to auto-fire
  (infantry first), the alternate weapon on its own button (a second stick), armour facing,
  out-of-combat regeneration, and Wrench's passive changing to faster regeneration.
- Weapon, armour, repair and the new HP values are my starting placeholders, as is the vehicle
  death cost (0.25 to 0.5, to keep rounds near 7 minutes with tougher vehicles).
- Point repair (6% a second on a held point) came from my proposal; keep it, or rely on
  out-of-combat regeneration only?
- Bots now split into roles (front, raider, defender) to stop a stalemate on the middle point.
  This was not asked for; it was needed for the longer lives to work.
- BRIEF.md may need lines covering decisions made in chat for commanders (3 Dec 2026):
  - Ghost's vision means a light fog on the minimap only (no fog in the 3D view).
  - Flak's lock-on is a burst of homing shots at helis; Ace's flares break those locks.
  - The ability is on E / Shift, plus a phone button.
  - Free pick from the death screen and a commander screen, applied at the next deploy.
- BRIEF.md may need updating to record the earlier step 3 answers given in chat:
  - "more maps" means the same 8 districts improved, with destructible props;
  - progression is XP and levels in the browser;
  - perks are sidegrades with one slot per vehicle;
  - alt skins are shape changes in team colours.
- Should commanders unlock with XP, or stay a free pick? The brief says free pick, so they are free.
- Extract the toon kit into a shared package (Chimera Reels and Warfield carry variants of it)?
- Recorded sound packs (CC0, via R2) instead of synthesis?
- Ticket bleed, fx, audio, prop, perk, XP and commander values are my starting placeholders.
- Portrait art: the owner's 2D portraits can replace the placeholder tiles via R2 `loose/`.

## Known issues
- (19 Dec) The aim dead-zone ring turns red when a release would cancel; with the sprite art loaded
  it now swaps to the code-drawn red ring for that moment (the sprite cannot be recoloured cheaply
  on the 2D layer).

- (19 Dec) About 7 small shader variants still compile mid-fight (basic materials whose instance
  colour buffer is created on first use, and an outline shader for models added later).

- (19 Dec) In the test browser (about 1 fps per screenshot) the dirt jets and shockwave ring are
  mostly hidden by the blast smoke in still frames; they need checking at full frame rate on a
  device. Smoke does not cast shadows (suggested from the study, not done).

- The controls test failed one check once in six runs on 10 Dec 2026; the name was not captured
  then. It now prints each result at once and saves a screenshot and state on failure, so a repeat
  will say which check and why.
- Perf (9 Dec 2026): on Low quality a portrait phone view draws ~200k triangles in ~95 calls. All
  ~2,500 building/prop instances (59k triangles with outlines), the trees and the kerbside cars
  are one instanced mesh each and are drawn whole even though the screen shows a part of the map.
  The full-screen HUD canvas (780x1688 at 2x) is re-uploaded up to 30 times a second while
  anything on it animates (fights, low health). Which of these limits real phones is not measured
  yet: needs the ?debug=1 perf numbers from the owner's phone.
- Measured in a slow headless browser with 300 ms added each way: own vehicle moves on screen after
  about 0.24 s with prediction against about 2.8 s without (both inflated by the test browser's
  ~10 fps). Not yet felt on a real phone over a real connection.
- Online, vehicles are drawn 110 ms in the past while hits are checked on the present, so a moving
  target can still look up to 1-2 m off where the server hit it (left as is: lag compensation is a
  bigger job).
- The drawn-round stop was checked by a sim test and code review only; screenshots are too slow to
  catch a shell mid-flight.
- Kneel pose is a squashed standing model plus the tube; it reads from above as "launcher on the
  shoulder" rather than a true kneel.
- 2D intro on portrait phones: the landscape boulevard is cropped to its middle, so the shot is
  mostly sky and road; the side buildings are cut off.
- The test browser is too slow to catch the start of the grow (first shot at about 1.6 s in); the
  layout at full size and the logo were checked, the motion itself only through the code.
- Intro shots in the software renderer run slow (frames are capped at 0.1 s), so the 0.5 s entry
  was not seen at speed; only the frozen pose was checked. Not seen on hardware yet.
- On a portrait phone the AA is partly hidden behind the tank's muzzle smoke in the freeze frame.
- Explosions, scorch marks and splashes over water are still drawn at land height (they float
  about 1.6 m above the sunk water). Rare: nothing fights on the water.
- Industrial | Old Town is lopsided (3-13) and Old Town wins 66-72% of its rounds; this is on
  main as well (infantry buff), not from the diagonals. Industrial sits at 38%.


- Edge highlight: also traces helicopter rotor blades on their shaded side (faint); judged fine.

- Block sidewalks are mostly hidden under building footprints in the current maps, so the
  mockup's wide sidewalk rings around blocks don't appear; that's a layout difference, not colour.
- Downtown's tall towers shade most of its streets, so it reads darker than the mockup's
  low-rise intersection even with matched materials.

- Lighting: the masked edge highlight where a vehicle silhouette merges into asphalt, and road and
  sidewalk tone matching to the mockup, are not done (need the reference images).

- The new textures only appear after the merged warfield_assets.zip (UI sprites + 35 textures) is
  uploaded to R2 and the next deploy fetches it. Until then the game shows the code-drawn facades
  and flat ground, as designed.
- Not checked on a real phone yet: draw calls rose by about 20 (one mesh and outline per
  primitive shape), and the facade atlas is 1024 x 2048.


- Bot balance after the rollout (16 rounds a pair): Harbor 56%, Industrial 41%, Old Town 59%,
  Downtown 50%, Civic Plaza 53%, Riverside 38%, Suburbs 53%, Airfield 56%. Riverside is just
  under the 40% gate; its layout did not change and it measured 50% over 20 rounds a pair before,
  so this is likely noise or coupling through its neighbours. Bot-only numbers; human play may
  differ.
- Balance after batch 2 (20 rounds a pair for the changed pairs): Harbor 45%, Industrial 42.5%,
  Old Town 62.5%, Suburbs 45%, Airfield 30% (one pair only, 6 of 20). Airfield is next.

- The Citadel walls draw as plain low buildings with windows; a stone wall look would sell the
  fortress (art follow-up, needs a render style).

- Balance after batch 1 (10 rounds a pair, Harbor re-run at 20): Harbor 40%, Industrial 65%,
  Old Town 25%, Downtown 80%, Civic Plaza 50%, Riverside 50%, Suburbs 40%, Airfield 50%.
  Old Town | Downtown went 1-9; it was 3-3 before the autocannon buff and the yards. Old Town
  is the weakest district now, so it may be worth moving ahead of batch 2.
- Harbor sits at the bottom edge of the gate (40%); weakest at C (holds it 27% vs 45%).

- 3 front pairs are lopsided in bot play (6-0): Harbor | Industrial, Civic Plaza | Riverside,
  Riverside | Suburbs. To be fixed by the archetype rollout.
- Yards are only checked offline and against a local `wrangler dev`.

- Rooms are only tested against a local `wrangler dev`; the first real check is after this deploys.
- The phone share sheet opens right after "Create a room"; if the owner finds that abrupt, copying
  silently and keeping the menu row is the alternative.
- On phones the vehicle row sits close under the district plate; it fits but is tight.
- With 64 infantry per side allowed, crowded fights may cost frame time on older phones; not yet
  checked on a device.
- The UI art shows only after Tian uploads `warfield_assets.zip` to R2 and Warfield deploys again
  (a push that touches Warfield, or a manual run of the itch workflow).
- On phones the small vehicle buttons are too narrow for icon and name, so they show the name only.
- The unit health bar sprite is stretched, not 9-sliced, because it is a single 3D quad.
- Frame pacing on a real phone is not measured: the software renderer cannot show GPU cost or
  phone GC pauses. Per-frame allocations remain (interpolated snapshots build new objects every
  frame); next to trim if `hitchesPerSec` stays high.
- Online play (when the server is back on) still has the old input delay: there is no prediction
  for your own vehicle. The live server is off, so every current build plays offline.
- The old controls-test flake is explained and fixed: the alternate weapon button did not exist
  before the first touch, and the headless browser (2 to 4 fps) made quick taps look like holds.
- 60 fps is not confirmed on a real phone: the software renderer cannot measure a phone GPU.
  `?debug=1` shows fps, frame time and the current render scale.
- A heli that spawns or is pushed against a tower slides along it; there is no crash damage.
- Bots do not pick lanes on purpose; they follow the shortest path to their goal point, so flank
  use comes only from the points placed there.
- Street furniture and kerbs exist only where a district lays out a street grid; open ground
  (yards, the airfield, the bases) has none, by design.
- Furniture knocked over stays down until the next round map, like trees, and is not synced
  between players online (render only).
- The building pass adds roof slabs, parapets and trim as extra chunks: same draw calls, more
  triangles. Not yet measured on a real phone (`?debug=1` shows the count).
- The live server is switched off (owner request, 3 Dec 2026): `.github/warfield-server` says
  `off`, so the itch.io build plays the offline war with bots, the Worker's workers.dev address is
  off, and Worker deploys are skipped. Write `on` in that file to bring it back; the switch
  workflow (`warfield-server-switch.yml`) re-enables the address and the next itch build connects
  again. The stored campaign is kept. Each switch run writes a usage report from Cloudflare
  analytics to its run summary (`scripts/warfield-server-usage.mjs`).
- Online play with protocol v5 was checked by the wire-format tests only, not against
  `wrangler dev` this session (the live server is off).
- On landscape phones the ability button overlaps the minimap corner (as before this session).
- Performance was profiled with a software renderer, not a real phone GPU. The `?debug=1` readout
  is there to get real numbers.
- Playwright screenshots on the software renderer are too slow to catch animations at full speed;
  they were checked with a slowed page clock.
- No client-side prediction for your own vehicle online: input lag is about 110 ms plus the round
  trip, which also delays the ability by that much.
- Unlocks and commander picks are per browser and trusted by the server (by design).
- Minimap fog is cosmetic (see above).
- Verified with Playwright and a software renderer, offline and against `wrangler dev`. Not yet on
  a real phone's GPU.
- The point cover can stop a vehicle that drives into a corner; players steer around it.
- The kill feed names the killer's vehicle only if it is still alive at the time.
- A Durable Object restart loses the round in progress (the campaign is kept). A 17th player falls
  back to the offline war. Debug panel edits change only the offline war.

## Next proposed step
- Tian plays Conquest vs bots on the phone that chugs: are the stutters gone, or is it a steady
  low frame rate? With ?debug=1, note fps, worstMs and renderScale.

- Tian plays a round on a phone and a desktop: do the lasting wrecks, craters and tracks, the
  bigger blasts and the lower sun read well? Is the camera kick, hit flash or lingering smoke too
  much (all on the debug panel)? Check the frame rate in a big fight on a real phone.

- Play test TDM on the six arenas with people (the soak is bots only).
- Measure frame rate on a real phone in a full Conquest fight (the test browser renders in
  software, so only a device shows the GPU cost).
- Owner creates a private room on a phone, joins from a second device, tries the team switch and
  a TDM round: are 40 tickets and 8 minutes about right?

- Tian plays a phone round in each ground vehicle: do turns feel fluid now, or still stiff (raise
  `turnCarry` / turnRate) or slidey (lower them)? Lay mines on a lane and see if they feel menacing.

- Turn the live server on and play an online room on a phone: does steering feel instant, do
  corrections show as jumps, and do hits match what you see?

- Tian plays: do shells now hit what they visibly cross and stop there? Watch infantry fire and
  javelin dives; check the health drop now lands with the javelin strike.

- Tian plays a load on a phone and desktop: 2D convoy (default) against `?intro=3d`, and the new
  track and water. Then pick an intro, and approve or change codex's title design.

- Tian plays a load on a phone: the intro's snap and freeze, the roof equipment tint, and the
  parked vehicles from the play camera. Then decide on codex's train track and water ripple.

- Tian plays a load on a phone: the intro's pacing and logo, and whether the river banks read
  from the play camera. Then codex's title logo and title UI (a0b9155f) and revised roof tiles.

- Owner plays Downtown, Civic Plaza, Suburbs and the Airfield and says whether the diagonals read
  well from the play camera; then decide whether to rebalance Old Town after the infantry buff.


- Tian reviews the lighting in game; then the shell impact effect (codex bundle) next session.

- Tian: upload the merged warfield_assets.zip (prepared in the session scratchpad) to R2, deploy
  to itch, and playtest the look on a phone.


- Owner playtests the redesigned campaign maps (rollout complete): Harbor, Industrial, Old Town,
  Downtown, Riverside, Suburbs, Airfield. Check the open-field districts feel distinct from the
  dense core. If Riverside feels weak in human play, probe its point positions.
- Owner looks at the landmark pass in play (Old Town citadel, Airfield hangars, tower, fuel
  tanks) and says what to push. Final art from the owner can replace it later.
- Owner playtests the yards on a phone: swap in the yard, try to push into the enemy yard.
- Owner playtests the sidegrades (debug: set XP high in the save, or level up): smoke under fire,
  the squad drop on a point, heli vs heli with AA missiles, AA SAM at long range.
- Owner opens the itch build after deploy, creates a room on one device and joins from the invite
  link on another; checks the humans-only box and the 30 s shutdown (rejoin after a minute starts a
  fresh campaign).
- Owner playtests the squads: are they dangerous enough when ignored, too strong in groups?
- Tian uploads `warfield_assets.zip` (from the Claude session, SHA-256 cd92078e...) to R2, then
  runs the itch workflow; then plays and reviews the HUD and the new vehicle shapes on a phone.
- Owner playtests the new balance: a tank duel (5 front hits, one shell every 4.5 s), heli vs AA,
  and backing off to regenerate. Then Riverside's streets and bridges.
- Owner playtests: tank fights (5 front hits), the idle turret holding its aim, Riverside and
  Harbor water. Report fps and scale in dense areas with the readout.
- Owner plays the dense areas (Downtown core) on the phone on Low and reports the readout,
  including the `scale` value during drops. If it is still low, decide on building outlines on
  Low.
- Owner plays and reports the always-on readout (fps, worst ms, hitches/s) during a fight.
- Owner plays on a phone with `?debug=1`: check fps and render scale, try bringing down a
  tower, and fly a heli round the Downtown core.
- Owner plays on a phone: does the stutter go, does aiming feel tight, is the snap too strong or
  too weak (`aim.assistRad`)? If it is still choppy, read fps from `?debug=1`.
- Owner playtests Downtown vs Civic Plaza (the starting front): lanes, chokes, point arenas.
  Then roll the plan out to the other districts, a pair at a time.
- Owner reviews the layout pass in play: street look, rubble heaps, furniture density, the
  library, the badge shapes. Then decide on round collision and the height rhythm.
- Owner looks at the muted pass in play (itch build) and says what to push further: more or less
  colour in the world, vehicle size, outline weight. Then final art can follow the same rules.
- Playtest the new weapons on a phone: whether drag-aim and tap feel right, the alt button
  position, ammo and refill times, armour and repair values, and vehicle life.
- Next tactical layer from the study, if wanted: points with roles, or squad orders to bots.
- Turn the live server back on when online playtests resume.
- Check frame rate on a real phone with `?debug=1`.
- Playtest on phones and desktop: commander balance and cooldowns, the ability button position,
  whether the minimap fog reads clearly, plus props, perks and XP pace.
- Swap in the owner's commander portraits once they exist.
- Own-vehicle prediction online.
