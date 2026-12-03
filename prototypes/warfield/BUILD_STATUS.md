## Current milestone

Milestone 1 (BRIEF.md scope order step 1), first playable build, placeholder art. All four build
steps agreed with Tian on 3 Dec 2026 are in: the local war with bots, destruction, all 4 vehicles,
and 16v16 netcode on a Cloudflare Worker. Not yet deployed (the branch is pushed, no PR yet) and not
yet playtested by a person.

## What was implemented

- Map: Downtown (west, Blue) + Civic Plaza (east, Red), 320 x 192 m street grid from a fixed seed.
  Downtown has towers on split lots; Civic Plaza has a wide open square ringed by low government
  buildings. 5 capture points: A, B (Downtown, Blue), C (border crossroads, neutral), D, E (Civic
  Plaza, Red). A base at each end.
- Shared game rules in `sim/` (used by both the server and the offline war):
  - Vehicles: Tank, APC, Attack heli, Mobile AA. Twin-stick control (move in world space, the turret
    follows the aim). The heli flies over buildings. The counter triangle is a damage table in
    tune.json: the tank cannot hit helis, AA cannot hit ground, the heli does extra damage to tanks.
  - Creeps: waves of 6 from each base. They walk flow fields to the nearest point their side does
    not hold, shoot the nearest enemy they can see, and capture points.
  - Capture points (vehicles and creeps count, helis do not), tickets (150 each, bleed from deaths,
    lost points and holding fewer points), round end, and a new round on the same map after 10 s.
  - Destruction: buildings have HP. The killing hit's direction sets the collapse side. The
    footprint becomes rubble (passable, slow, cover for infantry), and a spill pile blocks vehicles
    in the street on that side. Units in the fall zone are crushed. Flow fields rebuild on every
    collapse, so bots and creeps reroute through new gaps.
  - Bots: fill every empty driver seat (16 per side). They pick vehicles to fill a mix and to answer
    enemy helis with AA, then drive to points and shoot the best target in range.
  - Respawn: 3 s, at the held point nearest where you died, never at a point under attack. First
    spawn is the most forward held point.
- Client (Three.js, `src/`): placeholder primitives. Instanced building chunks fall and tumble into
  a seeded rubble heap matching the sim's spill zone. Also tracers, shells, rockets, explosions,
  dust, and camera shake.
- Canvas HUD (in the WebGL canvas): tickets, point badges with capture progress, health bars,
  vehicle cards on respawn, a "next spawn" vehicle row, the round-over banner and the version stamp.
- Input through an intent layer: WASD/arrows + mouse aim + click/Space fire + 1-4 vehicle pick on
  PC; dual floating touch sticks on phones (the right stick fires past the dead zone).
- No lobby. On load the client joins the live war. If the server does not answer within 3.5 s, it
  starts an offline war (already 75 s in) with bots and says so. `?offline=1` forces offline.
  `?server=ws://...` points at another server.
- Server (`server/`): Worker + one Durable Object (`WarRoom`, placed in Asia-Pacific like
  Steroids-Alpha). It ticks at 20 Hz while anyone is connected. Binary snapshots run about 15 KB/s
  per player, with JSON event batches. A fresh war is run forward 75 s first. 32 human seats max.
- `?debug=1` Tweakpane panel over tune.json, with Copy JSON and Restart offline round.
- Save: `warfield:save:v1` keeps the last vehicle picked.
- CI: `deploy-warfield-worker.yml` (typecheck, rules test, wrangler deploy, health check) and
  `deploy-warfield-itch.yml` (rules test, version bump, build with the Worker URL, Butler push).
  The itch workflow skips the upload until the itch.io project exists.
- Tests: `scripts/test-warfield-sim.mjs` (7 rules tests, including a 12-minute bot war) and
  `scripts/screenshot-warfield.mjs` (desktop + phone, offline or against a server).

## Key technical decisions

- Collapse sync (agreed with Tian): the server sends only "building N collapsed toward direction D".
  Every client plays the fall locally. The rubble heap is seeded by building id and direction, and
  the sim uses the same spill rectangle for blocking, so line of sight and lanes match for everyone.
- Same rules everywhere: the offline war runs the exact sim the server runs, so the offline mode
  doubles as the playtest and debug path.
- Everyone, human or bot, drives through the same input struct, so bots exercise every vehicle
  code path.
- Online drawing is 110 ms behind the server clock, interpolated. Events are held until the render
  clock reaches their tick, so shots leave the barrel where the vehicle is drawn.
- Flow fields (Dijkstra on a 4 m grid, one per point, separate vehicle and infantry layers) instead
  of per-unit pathfinding. A full tick costs about 0.17 ms with 32 vehicles and up to 96 creeps.
- Starting tune values are mine and are meant for Tian to tune. With bots only, a round runs about
  5 minutes. Vehicle HP was raised and the death cost per vehicle set to 0.25 tickets, because 32
  vehicles at 1 ticket per death ended rounds in under 2 minutes.
- No shared package yet. Proposal: extract a renderer-agnostic `tune-panel` package. Chimera
  Reels and Warfield now carry near-identical Tweakpane panels, and dig-kit's version is tied to
  Phaser.

## Open questions

- Bots in empty vehicle seats: agreed in chat on 3 Dec 2026 and built. BRIEF.md only says humans
  play in vehicles, so BRIEF.md may need updating to cover bot-filled seats.
- Collapse model (server event + client animation + seeded rubble): agreed in chat. BRIEF.md may
  need a line on it.
- After a round ends, milestone 1 starts a new round on the same map (the territory shift is
  milestone 2). BRIEF.md is silent on this for milestone 1, so BRIEF.md may need updating.
- The itch.io project name is assumed to be `daily-daily-games/warfield`. It needs creating (HTML
  game) before the client can deploy.
- Ticket bleed values (vehicle death 0.25, creep death 0.1, lost point 3, 0.12/s per point behind)
  are placeholders. BRIEF.md only fixes the 150 starting tickets.
- Hub link: not added (the brief does not ask). Add one?
- Player names: everyone is "Player" (no naming UI, since the brief has no lobby).

## Known issues

- No client-side prediction for your own vehicle online: input lag is about 110 ms plus the round
  trip. Offline has 50 ms.
- Tall buildings between the camera and your vehicle can hide it. The yellow ring under you draws
  on top as a stopgap.
- Verified locally only (wrangler dev + Playwright with a software renderer). Not yet run on the
  deployed Worker or on a real phone.
- A Durable Object restart loses the war in progress (a new one starts already 75 s in). Fine for
  milestone 1, since the campaign is milestone 2.
- A 33rd player is turned away by the server and falls back to the offline war.
- Debug panel edits change only the offline war; the server keeps its own copy of the values.

## Next proposed step

- Tian: create the itch.io project, then merge. The Worker deploys with the existing Cloudflare
  secrets, and the client deploys once the project exists.
- First playtest on phones and desktop, then tune vehicle stats, creep strength and ticket bleed
  in tune.json.
- Then: own-vehicle prediction online, and the Chimera Reels art pass once the loop is confirmed.
