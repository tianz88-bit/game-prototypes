# Chimera Reels — handover

Verified live from the repo on 8 Dec 2026. Repo state wins over chat memory.

## What it is

"Wow! Reel Chimeras!" — a 3D monster battler in Three.js, mobile-first
portrait. Players build chimeras from swappable body parts (Body / Head /
Limbs / Legs / Skin / Aux plus a fixed Soul per species); parts decide reel
tiles, speed decides spin cooldown. Single-player tower run first; PvP is the
long-term goal. **Built through scope step 11 — but on 8 Dec 2026 Tian judged
the game loop not interesting enough.** That verdict and the loop-v2 proposal
are NOT in the repo yet (see Open items); the repo still reads as "play the
slot-first build".

## Repo + key paths

- Repo: `tianz88-bit/game-prototypes`, folders `prototypes/chimera-reels/`
  (V1, slot-first) and `prototypes/chimera-reels-prep/` (Prep variant,
  Slay-the-Spire-like prep phase — stays as-is for comparison).
- `BRIEF.md` — source of truth (495 lines). `BUILD_STATUS.md` — current
  milestone + open questions.
- `tune.json`, `src/`.
- Live: https://tianz88-bit.github.io/game-prototypes/prototypes/chimera-reels/
  (verified 200) and the `-prep` variant at the same prefix.

## Update 13 Dec 2026 (final run, supersedes the 8 Dec section where they differ)

Both variants moved on 13 Dec, so the 8 Dec "loop verdict only in chat"
gap is partly overtaken. Ask Tian which variant leads.

- **`prototypes/chimera-reels/` (real-time):** #807 auto-attack, threat
  interrupts and bigger spectacle; #812 reliable, readable "combat
  promises" (fun to watch hands-free, rewarding to interrupt with one
  thumb). A tap on the reels hands the roll over ("YOUR CALL"; built as yes
  without a brief line). Next: phone playtest of hands-off, mixed and
  manual fights. Supers stay rare (0 in six comparison fights).
- **`prototypes/chimera-reels-prep/` ("Spin, Plan, Clash"):** active again
  after Tian's second playtest (13 Dec, #803 and later): exact predictions
  on a shared clash timeline, clearer stash, honest onboarding text,
  gentler nudge economy, clash speed controls, starter playstyle cards.
  Next: Tian replays and tunes with `?debug=1`. Interactive tutorial
  deferred by Tian.
- Open: Super frequency target; first-fight hint per run or per browser;
  Skyreave's 2 free nudges (intended?); faster 4x clash and hidden enemy
  numbers on later floors (not asked, left as built).

## Status as of 8 Dec 2026

- Scope step 11 done: banked rolls, tile readability, two middle-row badges,
  Floor 1 balance, defeat screen, title build label "CHIMERAS! · real-time".
- Implemented: 3 reels (move / target / mutator), Execute fires the middle row
  with pocketed duplicates powering it up to a super; Pocket stores the other
  tiles in type stacks of 3; Burn; shields that also protect parts; part
  breaks and knock-outs; Souls; rarity with floor gating; parts viewer; random
  starter; title screen; saving; 3D attack effects; fullscreen; responsive
  layout; battle log; strategy sim with floor-1 feel metrics.
- Banked rolls: cooldown runs at full rate between spins; each completed
  cooldown spins at once if idle, otherwise banked (`bank.maxRolls` 3); past
  the cap the roll is lost ("ROLL LOST"). After Execute/Pocket the next banked
  roll slides in with a short spin (0.35 s).
- Floor 1 balance (`run.floor1`, enemies only): enemy attack x0.7, enemy HP
  x1.25, enemy speed pulled 20% towards the player's, enemy stacks capped at
  2 (no enemy supers on floor 1).
- Loop: pick starter → pay entry bet → 1v1 fight (reels auto-spin on speed
  cooldown; Execute or Pocket; enemy acts on its own cooldown in real time;
  enemy reels hidden) → win: payout + one level + choice of 1 of 3 tiles →
  next floor until gold cannot cover the bet. Yield keeps the monster and
  allows retry if gold covers the bet; taking the final hit loses the monster
  and ends the run. Save in localStorage at safe points; game over clears the
  run and keeps the best streak. Goal: longest win streak with one monster.
- **Not built: 3v3 (scope 7), enemy part drops / replacement (scope 8).**
- Last real work 29 Nov 2026 (scope step 11); since then only version-stamp
  counter commits.

## Key decisions already made (do not re-litigate)

- Direction settled 29 Nov 2026: V1 slot-first real-time low-agency won over
  the Prep variant's Spire-like prep phase. Prep stays as-is for comparison.
- Agency is exactly two verbs: Execute and Pocket (plus Burn taps).
- Pillars: Autoplay, Educated agency, Spectacle resolution.
- Banked rolls cap at 3 (`bank.maxRolls`).
- Tiles read as one sentence in the middle row (move / target / mutator).
- Enemy reels are hidden — Tian's earlier owner decision. (This is one of
  the two calls the loop-v2 proposal questions.)
- `computeHit` is pure and drives previews, badges and resolution, so the
  shown damage always matches what lands.
- Floor 1 values are Claude's sim picks from the strategy sim, not
  owner-tuned.

## Open items / decisions pending Tian

- **THE decision: loop v2.** Tian's verdict 8 Dec: the loop is not
  interesting enough. Diagnosis given in chat (not in the repo):
  1. The monster never changes — parts are picked once at starter selection
     and frozen; part drops (scope 8) and 3v3 (scope 7) are unbuilt, so the
     build-a-chimera hook never happens inside the loop.
  2. The decision is solved — Execute shows exact final damage before
     committing, so Execute vs Pocket is arithmetic, not judgment.
  3. Nothing persists — game over keeps only the best streak; no collection
     or unlocks.
  4. No early tension — floor 1 sim win rates 72–92%, and the three
     strategies play roughly even, so strategy choice barely matters.
  5. The enemy is a black box — enemy reels hidden, so fights are slot
     pulls watched rather than duels read.
  Proposed mega project: **Chimera loop v2** — bring the build into the loop
  (part drops and swaps every floor, 3v3 reserves), a meta collection across
  runs, and a readable enemy (telegraphed intent). That means questioning
  two of Tian's earlier calls: hidden enemy reels and possibly the two-verb
  cap. **Tian has not picked yet.** The incoming Claude must ask him, not
  assume. If he picks it, the next step is writing the loop-v2 brief.
- From BUILD_STATUS open questions (still open): full-bank auto-play
  (oldest roll auto-plays instead of being lost) — proposed in BRIEF.md, not
  built, owner to confirm. Rush loses its mirror matches (42–46% vs Charge /
  Utility, was ~52%) because banking removed the tempo cost of thinking —
  decide whether Rush needs a new edge. Enemy cadence: Skyreave's foes act
  at ~0.48× its rate, Bulwark's foes 1.17× as often; brief asks "roughly
  equal", stronger pull made Bulwark trivial — confirm close enough.
- Prep variant freeze status, "1 blank per 2 parts destroyed" reading, 3v3
  Swap placement, and rare/epic part designs remain open.
- Floors 2+ unchanged and not re-checked after banking.

## Known issues (from BUILD_STATUS)

- Floor 1 sim win rates (Rush / Charge / Utility): Tuskrel 73/87/88,
  Skyreave 75/75/86, Bulwark 80/92/90, Random 76/72/86. Biggest enemy hit:
  Skyreave 88% of max HP (4% of fights see a 60%+ hit), others 53–83%.
  The player always acts before the enemy's second attack.
- Not tested on a real phone (headless Chromium 390×844 and 360×640).
- Rare/epic parts reuse common meshes at larger size.

## Source of truth — read first

1. `prototypes/chimera-reels/BRIEF.md`
2. `prototypes/chimera-reels/BUILD_STATUS.md`
3. `prototypes/chimera-reels/tune.json`
