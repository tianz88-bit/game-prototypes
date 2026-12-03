## Current milestone

Art, VFX, audio and UI pass on top of milestones 1 and 2 (requested in chat on 3 Dec 2026: "keep
iterating on the graphics so it's not just primitives ... basic VFX and machine audio ... test the
controls and make sure UI and menu flows are complete"). The Chimera Reels look is now on vehicles,
creeps, buildings and the ground. The client is on itch.io (deploy workflow green) and the server
is live on Cloudflare Workers (`/health` ok, a browser joined it online). Not yet playtested by a
person.

BRIEF.md v6 (3 Dec 2026): commanders added — 8 to start, Delta Force operators style, free pick
(any commander, any vehicle), one active + one passive each, 2D portraits. Mechanics first with
placeholder portraits; portrait designs chosen later. Commanders sit in scope step 3.

## What was implemented

- Art (Chimera Reels pipeline, all generated in code, no asset files):
  - `src/render/toon.ts`: stepped toon ramp (three's MeshToonMaterial, so shadows and instancing
    still work), inverted-hull outlines from smoothed normals (also on InstancedMesh), chamfered
    boxes, and vertex-coloured part merging.
  - `src/render/models.ts`: toy-army models for the Tank (tracks, road wheels, sloped glacis,
    barrel), APC (8 wheels, autocannon), Mobile AA (twin angled guns, spinning radar), Attack heli
    (canopy, tail boom, stub wings with pods, skids, rotor plus blur disc) and a chunky creep soldier.
    Team colours on each.
  - Buildings: windowed walls from a canvas texture (plain for sheds, ruins and Harbor's
    containers), outlines that fall with the rubble, and sidewalk curbs around city blocks.
  - Ground: kerbed map edge, grass beyond it, a tree line framing the map, trees in gardens and
    yards that vehicles flatten, animated toon water, a dashed district border, and flag poles on
    the points.
  - Motion: turret recoil, heli hover bob and nose-down tilt with speed, and creep walk bob.
- VFX (`src/render/fx.ts`, one draw call per effect type):
  - Dissolving toon puffs for muzzle smoke, shell and rocket trails, explosion fire and smoke,
    impact dust, track dust and collapse dust clouds.
  - Muzzle and impact flashes, and scorch marks.
  - Burning wrecks: heli wrecks fall from flight height, and every wreck sinks away after
    `fx.wreckSec`.
  - Damaged vehicles smoke, then burn.
- Audio (`src/audio/sfx.ts`, synthesized WebAudio, no sound files):
  - Engine loop for your vehicle (pitch follows throttle; the heli has a chopped rotor).
  - Gun sounds per weapon, rifle crackle, explosions sized by blast, building-collapse rumble.
  - Capture and lost chimes, victory and defeat stingers, kill confirm, your death, deploy and UI
    clicks.
  - Positional: volume falls off with distance and pans left/right. Capped at 26 voices.
  - Starts on the first tap or key.
- UI flows (canvas HUD; never blocks play):
  - Joining screen.
  - A battle intro banner on every new map ("Battle for X and Y", the goal).
  - Kill feed (5 lines, 3 on phones).
  - Toasts for points changing hands and your kills.
  - Red damage flash at the screen edge when you are hit.
  - Minimap with buildings (it updates as they fall), water, points and vehicles.
  - Death screen: who destroyed you, the deploy countdown and the vehicle cards.
  - Round over: VICTORY/DEFEAT, who took which district, your kills and deaths, the next battle.
  - Menu (button, Esc or P): Resume, Sound on/off, Graphics High/Low, How to play (controls for your
    device, the rules and the counter triangle). It says the war goes on underneath. Clicks on it
    never fire.
  - M toggles sound.
- Settings saved in `warfield:save:v1` (sound, graphics). Phones (coarse pointer) default to Low.
- Debug panel (`?debug=1`):
  - Moved to the left and starts collapsed, so it no longer covers the vehicle row and menu button.
  - New "Destroy my vehicle (offline)" button to check the death flow.
- Tests:
  - New `scripts/test-warfield-controls.mjs`: 10 browser checks covering desktop WASD, mouse fire,
    1-4 and the HUD row, Esc / P / menu button, the menu rows and their persistence, clicks on the
    menu not firing, and death, pick and redeploy.
  - On phone, the same script checks:
    - Both sticks at once.
    - Taps on the vehicle row and the menu.
    - Tap outside to close.
    - Landscape keeps playing.
- Fixed the Warfield Worker deploy, which hung in wrangler's project auto-setup (PR #680). It now
  deploys.

## Key technical decisions

- Batching over detail: every vehicle piece is one merged mesh, and creeps, trees, building chunks,
  outlines and each effect type are InstancedMeshes. A busy desktop frame measured about 170 draw
  calls on High (about 216k triangles including the shadow pass). Low measured about 124 draw calls
  (no shadows, fewer puffs, pixel ratio capped at 1.5).
- MeshToonMaterial with a shared 3-step ramp instead of Chimera Reels' custom toon shader, so
  shadows, fog and instancing keep working. Outlines are the same inverted-hull idea.
- Audio is synthesized rather than taken from a free sound pack:
  - The art pipeline keeps all assets out of the repo, and putting packs in R2 needs Tian to upload
    them.
  - Synthesis costs no download and keeps the "machine" feel.
- The toon kit is a copy adapted from Chimera Reels, not a shared package (see Open questions).
- New tune.json groups `fx` (tread dust interval, smoke threshold, wreck time) and `audio` (volume,
  engine, hearing range). These are my starting values.

## Open questions

- Extract the toon kit into a shared package? Chimera Reels and Warfield now carry two variants of
  the same pipeline (toon ramp, outlines, chamfered boxes, puffs). A `packages/toon3d` that both can
  opt into is the natural next step; Chimera Reels would not be changed unless asked.
- Sound packs: if real recorded sounds are wanted, pick a CC0 pack (for example Kenney's) and upload
  it to R2 as part of `warfield_assets.zip`; the client can then swap the synth per sound.
- Bots in empty vehicle seats: agreed in chat on 3 Dec 2026. BRIEF.md says only humans play in
  vehicles, so BRIEF.md may need updating to cover bot-filled seats.
- Collapse model (server event + client animation + seeded rubble): agreed in chat. BRIEF.md may need
  a line on it.
- Side names: BRIEF.md does not name the sides; Blue (west) and Red (east) are used. BRIEF.md may need
  updating if they should have names.
- Scope step 3 (more maps, jeep / transport heli, progression) conflicts with "transport out of scope
  for v1", and "progression" is not defined. BRIEF.md needs updating before step 3.
- The menu, settings and how-to-play were asked for in chat, not in BRIEF.md (which says "no lobby").
  The menu never gates play. BRIEF.md may need a line on it.
- Ticket bleed, fx and audio values are my starting placeholders.

## Known issues

- No client-side prediction for your own vehicle online: input lag is about 110 ms plus the round
  trip.
- Verified with Playwright and a software renderer; not yet checked on a real phone's GPU. On Low
  graphics the outlines remain (they carry the look); if a phone struggles, outlines are the next thing
  to drop on Low.
- The kill feed names the killer's vehicle only if it is still alive at the time; otherwise it says
  infantry.
- A Durable Object restart loses the round in progress (the campaign is kept). A 33rd player falls
  back to the offline war. Debug panel edits change only the offline war.

## Next proposed step

- Playtest on phones and desktop online (the itch.io page is live). Tune vehicles, creeps, ticket
  bleed and the new fx / audio values in tune.json.
- Decide on the toon-kit shared package and on recorded sound packs.
- Own-vehicle prediction online.
- Brief update for scope step 3.
