## Current milestone

Milestone 2 (BRIEF.md scope order step 2) built on top of milestone 1: the persistent campaign
(macro map), the round-to-round territory shift, and all 8 districts. Placeholder art. Not yet
playtested by a person. The milestone 1 Worker deploy was running on main when this was written;
the itch.io client deploy waits for the itch.io project (Tian: later).

## What was implemented

- Campaign (`sim/campaign.ts`): a linear chain of 8 territories. Blue holds Harbor..Downtown and Red
  holds Civic Plaza..Airfield at the start, with the front between 4 and 5. Each round's map is the
  two territories at the front. The winner takes the loser's territory and the front moves one step
  toward the loser. When one side holds all 8, the campaign is won, added to the tally, and reset
  to 4-4.
- Campaign storage: the server keeps it in Durable Object storage (it survives restarts). The
  offline war keeps its own campaign in `warfield:save:v1`.
- Round maps (`sim/map.ts`): Blue's district fills the west half and Red's the east half, mirrored so
  both face the border. A/B are in Blue's district, C is on the border, and D/E are in Red's.
  Every district has its own generator:
  1. Harbor: water edge, quay, cranes, container yard (stacked containers collapse into piles), warehouses.
  2. Industrial: wide streets, big factories, chimneys.
  3. Old Town: dense blocks of small low buildings with alleys, some already in ruins (rubble cover from the start).
  4. Downtown: towers (the destruction showcase).
  5. Civic Plaza: wide open square ringed by government buildings.
  6. Riverside: a river across the district with two bridges (water blocks vehicles and infantry, not helis or shots).
  7. Suburbs: small houses on garden blocks, open streets.
  8. Airfield: runway, taxiway, hangars, control tower, wide open.
- Each district is seeded by its own index, so it looks the same wherever the front is.
- HUD:
  - The district names of the current battle.
  - A macro strip: 8 territories coloured by owner, the two being fought outlined, plus the
    campaign number and tally.
  - The round-over banner says who took which district and what the next battle is, or that the
    campaign was won and the war resets.
- `?front=0..6` starts the offline war at that front, to playtest a specific district pair.
- Protocol v2: welcome and reset carry the campaign; a `campaign` message announces each round result.
- Tests: 10 rules tests, covering every front's map (reachability from both bases), district
  features, the campaign rules (including win and reset), and a 12-minute bot war.

Milestone 1 (unchanged; see PR #678):
- 4 vehicles with the counter triangle, creep waves, capture points, tickets, and full building
  destruction with collapse, rubble and spill.
- Bots fill empty seats, so the war is never empty.
- Worker netcode, with an offline fallback within 3.5 s.
- Intent layer with WASD/mouse and dual touch sticks.
- `?debug=1` tune panel and the version stamp.

## Key technical decisions

- The client builds the round map itself from the campaign (district pair). The server only
  sends the campaign and each building's hp and fallen direction, so a new map costs a few hundred
  bytes.
- One generator per district in local half-map coordinates, with automatic clearing around
  points, the base zone and the border street. Adding a district or changing one cannot block a
  point; a test checks every front's map is fully reachable.
- Water is a static blocker only for ground units and nav. Helis and shots cross it, which makes
  Riverside's bridges real chokepoints for ground forces while staying open to helis.
- Old Town's ruins are ordinary buildings that start collapsed, using the same rubble rule as
  destruction.
- `TEST_TICKETS` Worker variable (testing only, never set in production) gives short rounds for
  checking round ends on `wrangler dev`, like Steroids-Alpha's `TEST_SHIP_HP`.
- `buildings.minHp` lowered from 600 to 120 (my own starting value), so containers, sheds and houses
  break in one or two shells. Big buildings are unaffected.

## Open questions

- Bots in empty vehicle seats: agreed in chat on 3 Dec 2026. BRIEF.md says only humans play in
  vehicles, so BRIEF.md may need updating to cover bot-filled seats.
- Collapse model (server event + client animation + seeded rubble): agreed in chat. BRIEF.md may
  need a line on it.
- Side names and orientation: BRIEF.md does not name the two sides. I used Blue (west, starts with
  Harbor..Downtown) and Red (east, Civic Plaza..Airfield). BRIEF.md may need updating if they
  should have names.
- Scope step 3 (more maps, jeep / transport heli, progression) needs a decision before it can be
  built. Transport is listed under "Out of scope for now" and was cut for v1, and "progression" is
  not defined. BRIEF.md needs updating before step 3.
- Art pass: BRIEF.md says the Chimera Reels style goes on once the loop is confirmed. Waiting on a
  playtest to confirm the loop.
- The itch.io project name is assumed to be `daily-daily-games/warfield` (Tian creates it later).
- Ticket bleed values are my starting placeholders. BRIEF.md only fixes the 150 starting tickets.
- Hub link: not added (not asked for).

## Known issues

- No client-side prediction for your own vehicle online: input lag is about 110 ms plus the round
  trip.
- Tall buildings can hide your vehicle; the yellow ring under it draws on top as a stopgap.
- Verified locally only (wrangler dev + Playwright with a software renderer). Not yet checked on the
  deployed Worker or a real phone.
- A Durable Object restart loses the round in progress (the campaign is kept). The new round starts
  already 75 s in.
- A 33rd player is turned away by the server and falls back to the offline war.
- Debug panel edits change only the offline war.

## Next proposed step

- Playtest on phones and desktop (online once the Worker is live; `?offline=1&front=N` for any
  district pair). Then tune vehicles, creeps and ticket bleed in tune.json.
- Once the loop is confirmed: the Chimera Reels art pass (toon materials, outlines) on vehicles,
  creeps and buildings.
- Own-vehicle prediction online.
- Brief update for scope step 3 (transport vehicles vs. the v1 cut, what progression means).
