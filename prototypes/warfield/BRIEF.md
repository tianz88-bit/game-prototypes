# Warfield

Browser top-down Battlefield-like. 4v4 vehicle combat over a persistent district campaign, with
MOBA-style infantry bots and full building destruction. No install: a short landing menu, then
straight into a battle that is already under way.

Updated 17 Dec 2026 to match the live build (protocol v15). Owner decisions made in chat since the
first brief are recorded here with their dates.

## Engine and art direction

- Three.js (3D), TypeScript, Vite. Top-down camera over a 3D world, slightly angled so depth reads.
- Art direction: a muted toy-city diorama with saturated, readable units (owner, 4 Dec 2026), built
  on a variant of the toon pipeline from Chimera Reels (`prototypes/chimera-reels/`). Low-poly and
  characterful, not realistic and not flat 2D.
- Buildings, props, street furniture, trees, capture poles, mines and infantry come from Codex's
  parametric model kit (8 Dec 2026). Textures, roof designs and UI art load from R2 at run time;
  every one has a code-drawn fallback, so an art-free checkout builds and plays the same.
- Modelling rule (owner, 8 Dec 2026; full text in the repo CLAUDE.md): the camera looks down, so
  silhouettes and roofs are geometry and side details on walls are textures.
- Commanders are 2D portrait art (select screen, HUD). Placeholder portraits until the owner's
  designs exist.
- Title intro: a skippable 2D convoy (tank, APC, AA and heli) that lands the WARFIELD logo, on
  every load. On trial as the default; a 3D intro stays behind `?intro=3d` until the owner picks.

## The hook (what a 5-second video shows)

A tank shell collapses a building onto a street while vehicles and infantry pour through the gap.
Top-down, chaotic, and the cause and effect reads instantly.

## Core loop (Conquest)

1. Pick a mode on the landing menu; the battle is already mid-round (a 75 s warm-up is simulated
   before you arrive).
2. Deploy in a vehicle from your home yard.
3. Fight for 5 capture points (A to E) with infantry support; destroy cover and buildings to open
   lanes.
4. Tickets bleed on losses and on points held by the enemy. A side at zero loses the round.
5. The loser loses its district on the macro map; the next round is fought at the new front.

## Sides

- Cobalt Vanguard (west, blue): starts with Harbor, Industrial, Old Town, Downtown.
- Crimson Sentinel (east, red): starts with Civic Plaza, Riverside, Suburbs, Airfield.

## Campaign (macro map)

- A linear chain of 8 territories, Hydro-style (TF2 Territorial Control). Even, so the chain splits
  4-4 with no unowned middle.
- Each round is fought on one map made of the 2 territories at the front, one from each side.
- The winner takes the loser's territory in the pair; the front moves one step toward the loser.
- A campaign ends when one side owns all 8; it resets to 4-4 and the win goes on the tally.
- The first round fights Downtown + Civic Plaza, the city centre.
- The Campaign page shows the chain with owners, the front, the next battle, districts held and
  campaigns won.

## Districts

Each district has an archetype and a signature feature (owner, 6 Dec 2026). Points are placed first,
then the layout. The campaign goes from a dense core to open edges. In chain order:

1. Harbor: split by water; docks, containers, cranes, stone quays.
2. Industrial: dense maze of factories and warehouses with a rail cut.
3. Old Town: fortress hub around a citadel; dense alleys and low buildings.
4. Downtown: three lanes, tall towers, Broadway diagonal; the destruction showcase.
5. Civic Plaza: open square and government buildings, the Mall diagonal.
6. Riverside: split by a river with 3 crossings; bridges are the chokepoints.
7. Suburbs: open streets, low houses, scattered cover, Orchard Lane diagonal.
8. Airfield: open field; runway, hangars as the only hard cover, control tower, fuel farm.

- Diagonal avenues with buildings turned to face them (owner, 8 Dec 2026). River and dock water sits
  below the land behind bank walls.
- Balance gate: each district wins 40-60% of all-bot rounds in both pairs it is in. Layouts are
  tuned by bot rounds, not by eye.

## Maps

- Conquest map: the 2 front districts side by side (320 x 192 m), 5 points, with point C on the
  border between them.
- Home yards (owner, 6 Dec 2026): a 24 m strip behind each side's map edge. Every deploy is there.
  The enemy cannot drive, fly or shoot into it; inside, vehicles take no damage and cannot fire, and
  changing loadout swaps your vehicle in place with full health and ammo. (No firing out of the yard
  was Claude's call, to stop the yard becoming a free turret.)
- Destruction state resets each round; maps are rebuilt per round.

## Players and bots

- Conquest: 4v4 (owner, 5 Dec 2026; was 16v16, then 8v8). Bots fill empty vehicle seats, so a
  battle is never empty; a joining human takes a bot's seat.
- Humans play in vehicles only. No on-foot human play.
- Bots split into roles (front, raider, defender) so fights do not stall on one point.

## Infantry

- Infantry are bots, MOBA-style: they spawn at base, advance on the points, fight and capture.
- Waves of 8 every 16 s, in squads of 4, up to 64 per side (tune.json `creeps`).
- Rifles chip at everything; squads near a vehicle get a group bonus against it.
- Javelins: a kneeling soldier launches a small missile that climbs and dives onto a ground
  vehicle's roof; damage lands on impact. Javelins never target helis (owner, 8 to 9 Dec 2026).
- Ground vehicles moving fast enough crush enemy infantry.

## Vehicles

- Full vehicle combat is the core. Roster: Tank, APC/IFV, Attack helicopter, Mobile AA.
- Counter triangle: tank beats ground, heli beats tank, AA beats heli.
- Off-role chip damage (owner, 9 Dec 2026): every damaging weapon does a little to targets outside
  its role (a full magazine does about 1-5% of a vehicle), so nothing is fully immune. Mines still
  never hit helis.
- Transport is cut entirely: no transport heli, no jeep, and the APC carries no players. Players
  deploy straight into the fight.

| Vehicle | Main weapon | Alternate | Sidegrade alternate (unlocked) |
|---|---|---|---|
| Tank | Cannon | Heavy MG | Smoke screen |
| APC | Autocannon | AT missile | Squad drop (4 infantry) |
| Attack heli | Gun cannon | Rocket salvo | AA missile |
| Mobile AA | AA gun | AT mines | SAM |

- Hit counts and reloads follow a Battlefield reference (owner, 3 Dec 2026).
- Armour facing: front hits do less, rear hits more.
- Out of combat a vehicle slowly regenerates; standing on a held point repairs it faster.
- Ground vehicles keep part of their speed through a turn and arc rather than pivot (owner,
  9 Dec 2026).
- Helis fly over walls but are blocked by towers. Walls and sandbags slow vehicles instead of being
  crushed, so infantry keep their cover.
- AT mines: armed after 1 s, trigger at 4.5 m, also hit nearby enemy ground vehicles and infantry.
- Destroyed vehicle: the player respawns at their home yard after 3 s, in any vehicle.

## Commanders

- 8 named commanders, free pick, available to both sides. Pick any commander, drive any vehicle;
  the abilities come with you. A new pick applies at the next deploy.
- Each has one active ability and one passive:
  1. Blitz (Assault): active overdrive, brief speed and damage boost. Passive: +damage.
  2. Wrench (Engineer): active field repair, restores vehicle health. Passive: faster, sooner
     out-of-combat regeneration.
  3. Lifeline (Support): active resupply, instant reload then fast reloads. Passive: nearby infantry
     capture faster.
  4. Ghost (Recon): active spotting pulse, reveals enemies around you. Passive: longer vision.
     Vision is a light fog on the minimap only, not in the 3D view.
  5. Flak (Anti-air): active lock-on burst, shots home on aircraft. Passive: +damage vs air.
  6. Breaker (Demolition): active breaching charge, shots wreck buildings. Passive: +damage to
     buildings.
  7. Rush (Vanguard): active ram shield, brief invulnerability and ram damage. Passive: +speed.
  8. Ace (Pilot): active flares, break missile locks. Passive: better air handling.

## Destruction

- Full version: buildings collapse, not just walls and cover.
- Collapsed buildings become rubble: new cover, slower or blocked lanes. Bots re-path around it.
- Collapse model: authored states (standing or a fixed rubble footprint). The server sends the
  event; clients play the collapse and seed the same deterministic rubble.
- Building health scales with size, within a cap, so towers take sustained fire.

## Tickets and rounds

- Conquest: 150 tickets a side. Losses cost tickets (vehicle 0.5, infantry 0.1), losing a point
  costs 3, and a side bleeds while the enemy holds more points. A side at zero loses.
- All ticket values are tune.json values.

## Progression

- XP for kills, infantry kills, captures and round results; levels unlock one item per level from
  level 2, cycling through the vehicles: perks (one sidegrade slot per vehicle), shape skins in team
  colours, and the sidegrade alternate weapons at levels 10 to 13.
- Stored in the browser, per browser. No accounts.
- Career page: level, XP, lifetime stats (vehicles destroyed, infantry, deaths, points captured,
  rounds, rounds won) and the full unlock track.

## Menus

Owner decision, 10 Dec 2026: a landing menu on every load instead of dropping straight into the war.

- Landing entries: Join the War (the persistent war; shown, disabled as "coming soon" until big
  battles run smoothly), Conquest vs bots, Private room (needs the game server), Tutorial,
  Campaign, Career, How to play, plus Sound and Graphics toggles. The battle is built behind the
  menu and holds still until a mode is picked.
- Tutorial: a practice ground with six steps (drive out of the yard, tap-fire at a target, aim by
  hand, fire the alternate, use the commander ability, capture a point). Skippable at any time;
  never blocks play. Practice gives no XP.
- The pause menu has Main menu (leaves a room if in one).

## Private rooms

Owner decisions, 6 and 10 Dec 2026.

- Create a room (4-letter code) or join by code or by invite link. The room has its own campaign.
- A room opens as a lobby: players listed by team, anyone can switch team while it has a free seat,
  and the host (first in, passed on if they leave) picks the mode, the bots box and, in TDM, the
  map, then presses Start. Players who join after the start go straight into the war.
- Bots box: bots fill empty seats, or humans only.
- When the last human leaves, the room waits 30 s and then deletes itself; the same code then
  starts a fresh room.

## Team Deathmatch (TDM)

Owner decisions, 10 Dec 2026. Private rooms only.

- 3v3, tanks only (no heli, APC or AA: the game is built on hard counters, which a free mix would
  break). No capture points, no infantry waves; the district war does not move.
- Each side has 20 tickets and every tank lost costs one. A side at zero loses; after 4 minutes the
  side with more tickets wins, level is a draw. Tuned by bot tests toward rounds of about 3 minutes.
- Loadout: perks and shapes as unlocked in Career; the alternate is one of AT missile, AT mines or
  smoke, all free. Commanders limited to the combat four: Blitz, Wrench, Rush, Ghost. TDM picks are
  saved apart from the Conquest loadout.
- Map: one campaign district between the two yards (a single sector). Only districts that pass a
  fairness bot soak (each side within 60/40 on wins and kills) are offered: Industrial, Old Town,
  Downtown, Civic Plaza, Riverside, Airfield. Harbor and Suburbs fail it and stay Conquest-only.
- After a round: a scoreboard (kills and deaths per player), then back to the lobby with teams kept;
  the host starts a rematch or changes the map or mode.

## Input

Intent layer per repo rules; phone play required.

- PC: WASD or arrows drive, mouse aims, left click or Space fires the main weapon, right click or Q
  the alternate, E or Shift the commander ability, 1-4 vehicle, L loadout, C commander, Esc menu.
- Phone (Mobile Legends style, owner 9 to 11 Dec 2026):
  - Left half: drag anywhere to drive.
  - Big fire button, bottom right, pulled in from the edge so a full aim drag fits. Tap: one shot at
    the auto target, which is outlined in red with a ground ring. Press and drag: aim by hand,
    release to fire.
  - Alternate weapon button on an arc up and to the left of fire (tap, or drag to aim). Commander
    ability button on the right edge, above fire.
  - Aim drags are shorter than the move stick, so a hard-right aim stays clear of the screen edge.
- Driving with the left stick only: a ground vehicle's turret follows the auto target, or faces the
  way you drive if there is none. The heli faces where it flies.
- Aim assist snaps toward targets near the aim point.
- Hit markers show where your rounds land on an enemy unit.

## HUD

- Layout (owner, 6 Dec 2026): minimap top left, scores, K/D and the kill feed top right next to the
  menu button, your health as a strip along the bottom edge. The middle stays clear for the fight.
- All UI is drawn in canvas or the GPU layer, no DOM (repo rule).

## Netcode

- Server-authoritative at 20 Hz. Your own vehicle is predicted and reconciled, so it moves the moment
  you steer. Human shots are lag-compensated against what the shooter saw, but never through a
  building the target has since reached. A jitter buffer smooths other players' movement.
- The client and the Worker share one sim (`sim/`) and deploy together when the protocol changes.

## Hosting

- Client: itch.io via Butler (same as Steroids-Alpha): daily-daily-games.itch.io/warfield. Merges
  that touch the game deploy there automatically.
- Server: Cloudflare Workers with one Durable Object per room, placed in Asia-Pacific. The live
  switch is `.github/warfield-server` (currently `on`).
- Hub: the repo hub (index.html) links to the itch page.

## Scope order and status

1. Built: one map (Downtown + Civic Plaza, 5 points), tickets, infantry, 4 vehicles, destruction,
   netcode.
2. Built: macro map and round-to-round territory shift; all 8 districts.
3. Built: district redesigns with destructible props, 8 commanders, progression (perks, shape
   skins, sidegrades). Transport stays cut.
4. Built (10 Dec 2026): landing menu, tutorial, private room lobby, TDM.
5. Next: human playtests (Conquest on a phone, TDM on the six arenas), then the persistent shared
   war behind Join the War.

## Out of scope for now

Real-money purchases, accounts, backend beyond the game server, ranked matchmaking, voice chat,
single-player campaign, console builds, transport vehicles (cut entirely).

## Success test

A player goes from load to fighting within 10 seconds (one tap past the landing menu), and a
5-second clip of a building collapsing makes someone want to try it.

## Open questions

- Human playtest of everything: vehicle stats, infantry strength, ticket bleed, commander
  cooldowns and TDM's 20 tickets and 4 minutes are tune.json values set by bot tests only.
- 4v4 on a 320 m map with 5 points feels emptier than 8v8: keep, or shrink the map or point count?
- 2D or 3D title intro, and Codex's title logo design (awaiting owner approval).
- When to open Join the War (the persistent shared war).
