# Tidal Protocol — handover

Verified live from the repo on 8 Dec 2026. Repo state wins over chat memory.

## What it is

A chill, lore-rich Playdate item-finding game on a mystical beach. The player
talks with eight residents, collects what the tide brings in, and unlocks new
parts of the shore. Every event and item spawn is tied to the Playdate's real
clock. Beneath the surface, the beach is a simulation running after the end
of the world: humanity ended in satisfaction (a Universe-25-like collapse),
the rich departed for a spacefaring civilisation, and the system kept running
on autopilot. The eight residents are AI actors who know the truth and perform
the past anyway; the tides are the system clock; the ending is the actors
stopping the pretence. **Design only — no implementation exists yet.**

## Repo + key paths

- Repo: `tianz88-bit/playdate`, folder `games/tidal-protocol/`
- `DESIGN.md` — Draft v0.1, the source of truth for design consistency. Any
  rule change here should be reflected in `shared/rules/tidal-protocol.json`
  once implementation begins, with matching tests. §8 is casting, §11 is
  lore, §14 is open questions.
- `art/` — art docs (1-bit workflow + art README, backed up 13 Nov 2026).
- Local backup: `~/workspace/goals/tidal-protocol/files/tidal-protocol-art-backup-2026-11-13.zip`
  (PC commit of the art backup zip unconfirmed).
- Platform: Playdate (1-bit, 400×240, crank). Fully offline; no online
  features planned.
- Last repo commit 13 Nov 2026 ("Tidal Protocol: back up art docs"). No code.

## Current status (8 Dec 2026)

- DESIGN.md Draft v0.1, complete through §14. Design pillars: chill first
  (no fail states, no punishing timers); the clock is the world; the crank
  is your hands; lore is layered; light on the hardware (repo Lua rules: no
  per-frame allocation, cached API calls, sprites and dirty rectangles).
- Core loop: daily check-in (2–5 min) — see what the tide brought, talk to
  whoever is around, collect items, clear one or two quick events. Longer
  sessions clear the backlog and advance character arcs. Long arc: lore
  fragments slowly reveal the simulation.
- Time system: world state derived from the Playdate clock at launch and on
  resume; spawns deterministic (`save seed + calendar date + time-of-day
  phase`); tides on a fixed daily schedule (two highs, two lows); low tide
  reveals tide pools and buried items; high tide brings floating items.
- Desync system: clock tampering is not blocked — it is *noticed* and turned
  into lore. Backward jump or implausible forward jump increments a hidden
  desync counter; the save records cumulative hours "cheated". Short-term
  effects are cosmetic (sky renders wrong for a day; characters remark "the
  sun jumped"). Actors know, pretend otherwise, and slip. Desync thresholds
  unlock extra lore fragments. Desync never deletes progress or removes items.
- Legal time skips (earned in game, do not raise desync): hammock nap (next
  phase, once/day), tide clock (advance tide one stage, limited charges),
  Keeper's hourglass (replay a missed timed event, rare). Late-game reveal:
  legal skips are administrative commands into the simulation.
- Event board: up to 5 active events; backlog queue never fades or expires;
  clearing releases the next queued event within daily quotas (activity 4,
  backlog 3, board cap 5, rollover 05:00 local). Story events prioritised.
- Crank: scrolls dialogue like a scroll, digs, reels nets/lines, tunes the
  radio, unscrews bottles / winds clocks / turns valves. Every crank action
  needs a button fallback.
- Casting (§8, settled 5 Nov 2026): Guide Ginni (Gemma), Trader Dea (Tee),
  Collector Lance (Cid), Keeper Cloud (Claudia), Night visitor Cique
  (Seeker), Newcomer Miyu (Myuse), the one who remembers Kami (Kimi),
  anomaly Roxane (Roxxy). MC default name Drift, player-renameable.
- Lore (§11): The Fall; the Simulation; the Actors; Drift (a descendant of
  the Departed, jacking in with a faulty ancient system, memory stripped —
  and not the first living visitor since the die-off); the Tides as the
  system clock; four layers (Surface / Cracks / Signal / Truth); performance
  slips (e.g. "12...3392 days ago"); the ending (actors stop pretending,
  reconcile with Drift; single vs variants deferred — see Open items).
- Locations: Main Shore (start), Tide Pools, Driftwood Camp, Lighthouse,
  Shipwreck, Dunes, Radio Hut, The Seam (late game, desync or story).
- Portrait method (not in DESIGN.md — settled in chat): AI line-art trace
  plus GPT shading preserved per region as dither. Ginni portrait approved.
  Sprite work parked after blobbing; do not resume 1-bit conversion
  unprompted.
- DESIGN.md §8.1 Drift look line is outdated and should be folded into the
  next batched write without asking again.

## Key decisions already made (do not re-litigate)

- Chill first: no fail states, no punishing timers; missing a day never
  destroys progress.
- Real clock drives everything; spawns deterministic and testable offline.
- Clock tampering is noticed and becomes lore, never punished with progress
  loss.
- The eight AI-cast characters are the actors (see casting above); each keeps
  a signature silhouette, a signature dither pattern, and a signature
  dialogue style (frame, text speed, sound blip).
- 1-bit visual direction: distinct silhouettes, one dither texture per
  character, dialogue styles per character. Sound: gentle, melodic, quiet
  lo-fi/generative underneath.
- Sound direction decided (gentle melodic). Radio is part of exploration,
  not a separate mini-mode. Drift is not the first living visitor.
- Ending shape decided: reconciliation (actors stop pretending). Single vs
  variants deferred.
- Working rules: batched DESIGN.md writes at the assistant's discretion;
  Claude must pull before editing after the assistant commits; Tian's ideas
  stay visibly separate from assistant suggestions; art is native 1-bit by
  colouring rules, dither sparingly in the mid-tone band, trace line work
  first then values, generate greyscales first then convert; read the
  character sheet or pack before generating.
- Playdate Catalog policy (from earlier work): generative art, audio, music,
  text and dialogue are rejected; code-only is acceptable with disclosure.
  This constrains how the game can be submitted.

## Open items / decisions pending Tian

- **Cheated-hours system design** (DESIGN.md §4.4, §11.8, §14.3–4): what
  the cumulative hours-"cheated" value unlocks, desync thresholds and what
  each unlocks, and whether the ending is single or has variants based on
  desync level. The system that uses the cheated-hours value is still to be
  designed. This is the biggest open design item.
- Implementation has not started. When it does: tunable values go in
  `shared/rules/tidal-protocol.json` (phase boundaries, tide cycle, board
  cap and quotas, desync thresholds, legal skip limits, spawn tables), with
  matching simulation tests per repository rule.
- §8.1 Drift look line is outdated — fold into the next batched DESIGN.md
  write.
- PC commit of the art backup zip (13 Nov) unconfirmed.

## Source of truth — read first

1. `games/tidal-protocol/DESIGN.md` (in `tianz88-bit/playdate`)
2. `games/tidal-protocol/art/` (1-bit workflow + art README)
3. Local art backup:
   `~/workspace/goals/tidal-protocol/files/tidal-protocol-art-backup-2026-11-13.zip`
