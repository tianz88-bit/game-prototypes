## Current milestone

Scope step 3 (BRIEF.md v5/v6) is built: destructible environment and level design on all 8
districts, perks and alternate shapes, XP progression, and now the 8 commanders. Not yet playtested
by a person.

Brief history kept from the owner's notes:
- BRIEF.md v5 (3 Dec 2026): bots fill empty vehicle seats, sides named Cobalt Vanguard (west) vs
  Crimson Sentinel (east), step 3 defined (more maps, vehicle perks, alt skins; transport stays
  cut), collapse model written into the brief, ticket bleed stays tuning, hub links the itch page.
- BRIEF.md v6 (3 Dec 2026): commanders: 8 to start, free pick, any vehicle, one active and one
  passive each, 2D portraits (placeholders first), tuning in tune.json.

## What was implemented

- Commanders (`sim/commanders.ts`, `tune.json` `commanders`), decided in chat on 3 Dec 2026:
  - Blitz (Assault): Overdrive, a short speed and damage boost; passive +damage.
  - Wrench (Engineer): Field repair, an instant heal; passive slow self-repair.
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
- Controls: the ability is on E, Shift or right-click on desktop, and a round button on the right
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

- BRIEF.md may need lines covering decisions made in chat for commanders (3 Dec 2026):
  - Ghost's vision means a light fog on the minimap only (no fog in the 3D view).
  - Flak's lock-on is a burst of homing shots at helis; Ace's flares break those locks.
  - The ability is on E / Shift / right-click, plus a phone button.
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

- No client-side prediction for your own vehicle online: input lag is about 110 ms plus the round
  trip, which also delays the ability by that much.
- Unlocks and commander picks are per browser and trusted by the server (by design).
- Minimap fog is cosmetic (see above).
- Verified with Playwright and a software renderer, offline and against `wrangler dev`. Not yet on
  a real phone's GPU.
- The point cover can stop a vehicle that drives into a corner; players steer around it.
- The kill feed names the killer's vehicle only if it is still alive at the time.
- A Durable Object restart loses the round in progress (the campaign is kept). A 33rd player falls
  back to the offline war. Debug panel edits change only the offline war.

## Next proposed step

- Playtest on phones and desktop: commander balance and cooldowns, the ability button position,
  whether the minimap fog reads clearly, plus props, perks and XP pace.
- Swap in the owner's commander portraits once they exist.
- Own-vehicle prediction online.
