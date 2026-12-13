# Dice-dig prototype — handover

Verified live from the repo on 8 Dec 2026. Repo state wins over chat memory.
Re-checked 13 Dec 2026 (final run): no repo changes since 8 Dec.

## What it is

The dice-dig prototype for Prospectors: a mobile-first portrait one-thumb
game. Tap to roll dice; dice damage tiles on a layered board; breaking tiles
reveals treasure; treasure is tapped to collect; gems buy upgrades. **Only
scope steps 1–2 of 8 are built** (board + rolls, plus a feel pass). Tian's
verdict 6 Dec 2026: "already made and not good enough". The pacing is far too
slow and there is no reward loop yet. This prototype is the feel/rules
reference for the Prospectors frontend — it is NOT the codebase the frontend
extends (different stack; see Prospectors handover).

## Repo + key paths

- Repo: `tianz88-bit/game-prototypes`, folder `prototypes/dice-dig/`
  (was `prototypes/digger`; old build archived untouched as
  `prototypes/digger-legacy`; a frozen copy of this version is on branch
  `shelf/dice-dig-luck-v1`).
- `BRIEF.md` — spec and scope order (8 steps). `BUILD_STATUS.md` — current
  milestone. `tune.json` — all tuning. `version.json` — deploy stamp.
- `src/game/` (pure rules), `src/render/` (Skin interface), `src/scenes/`,
  `src/input/`, `src/debug/`.
- Shared code in `packages/dig-kit` (pinned 0.1.0): RNG, colours, sounds,
  button, intent bus, tune panel, pillow baking, cracks, palette.
- Live: https://tianz88-bit.github.io/game-prototypes/prototypes/dice-dig/
  (verified 200).
- **Last commit 14 Oct 2026.** The folder is untouched for ~8 weeks. All
  December dice work (tuning proposal, backend + frontend briefs) happened
  outside this folder.

## Current status (8 Dec 2026)

- Scope steps 1 and 2 plus the first feel pass. Playable on a phone-sized
  portrait canvas. Not yet playtested by Tian.
- One 6×8 board, 3 layers, 144 tiles, 5 treasures. Tile HP: soft 2, normal
  4, hardened 8; layer multipliers ×1 / ×1.5 / ×2; layer 3 adds +1 hardness.
  Mix per layer: L1 soft 30 / normal 50 / hardened 20; L2 20 / 50 / 30;
  L3 10 / 45 / 45. Weak points: 12% chance, ×2 damage, ignores hardness.
- Dice faces (weights): Miss 30 (0 dmg), Strike 38 (1), Critical 12 (3),
  Wild 8 (5, any layer), Lucky 12 (5, prefers treasure cells). Expected
  damage per die: **1.74**. Tools: Pickaxe 1–3 dice (tier 1), Hammer 4–9
  (tier 2), C4 10–20 (tier 3). A tool below a tile's hardness deals glancing
  damage 1 (unless weak point).
- Feel: dice tumble, staggered resolve that speeds up with dice count, tile
  shake, white flash, spring drop when a layer breaks, cracks, particles,
  floating damage numbers, rising hit pitch per combo, ring bursts, hitstop,
  camera shake and punch zoom on Critical / Wild / Lucky, vibration.
  Tapping ROLL while a roll resolves finishes it instantly and rolls again.
- Treasures exist in the data (needed by Lucky) and show as gold gems on the
  floor once uncovered. **They cannot be collected yet.**
- When the board is cleared the ROLL button becomes NEXT BOARD, which only
  generates a fresh board (no progression yet).
- Four art skins behind a `Skin` interface: pastel (default), bevel, flat,
  iso. `?debug=1` Tweakpane panel edits `tune.json` values live, switches
  skin, makes a new board, copies JSON. `?skin=` picks a skin.
- Rules (`src/game/`) are pure and separate from the scene, so they can be
  simulated and later tested without Phaser. Rendering is driven by
  `CellView` data through the `Skin` interface. Sounds are synthesised
  with the Phaser WebAudio context (no files, no new dependency).
- Itch deploys are manual (`deploy-dig-itch.yml`); nothing deploys on merge.

## Key decisions already made (do not re-litigate)

- Stack: vanilla TypeScript + `dig-kit` 0.1.0. **No Phaser, no Three.js.**
  (Contrast: Steroids-Alpha is Phaser 3 + Three.js; the Prospectors
  frontend brief specifies Phaser, not this stack.)
- Board model: 6 columns × 8 rows × 3 layers; treasures sit under the
  deepest layer; "top layer" means the shallowest layer that still has an
  unbroken tile anywhere on the board.
- Face targeting: Strike/Critical hit a random tile on the top-most layer;
  Wild hits any layer (the cell's current surface); Lucky hits a top-layer
  tile above a treasure (falls back to any top-layer tile).
- Hardness rule: a tool whose tier is below the tile's hardness deals
  glancing damage 1 per hit, unless the tile is a weak point.
- Feel is tuned before any later system is added (BRIEF scope order).
- Out of scope for this prototype: raids, guild base view, relics,
  monetisation, social features, backend.
- Success test: tapping roll and breaking blocks feels satisfying enough
  that the player wants one more tap.

## Open items / decisions pending Tian

- **Pacing — Tian's call pending.** Builder's sim over 200 boards: about
  **630 Pickaxe, 148 Hammer, or 48 C4 rolls** to clear one board (~0.2 /
  1.0 / 3.0 tiles break per roll). Random targeting scatters damage.
  Tuning proposal v0.2 (local only, NOT in the repo —
  `~/workspace/goals/prospectors-incremental-game/files/dice-dig-tune-v02.md`):
  W1 package — 4×5×2 board, 40 tiles, 3 treasures, tile HP 1/2/4, Pickaxe
  2–4 dice → ~26 Pickaxe / 12 Hammer / 5 C4 rolls to clear. Faces
  unchanged. **Tian's verdict pending: accept the W1 package, or keep
  6×8×3 and raise face damage instead?** Also: re-run the sim per tool and
  record it.
- Fix order (from the tuning proposal): (1) tuning, so board 1 teaches the
  loop; (2) the reward loop (scope steps 3–5: tap-to-collect, gems, tool
  upgrades, energy, pity, economy); (3) aiming/skill input. Tuning alone
  does not fix "not good enough" — without something to spend, there is
  still no loop.
- Which art skin to keep (pastel is the current default).
- "Board endurance" (from BRIEF.md) is not built; it is needed for the
  flooding variant. Confirm it is a separate meter from tile HP.
- BRIEF.md was written from the handoff and the confirmed defaults, so it
  may need updating once pacing is tuned.
- Note: a false claim circulated in an earlier draft (a "40-roll sim" and
  "816 total HP"). Both are wrong — the verified figures are 630/148/48
  rolls (builder's sim) and ~1,085 total board HP derived from tune.json.
  Do not use 40 or 816.
- Relationship to Prospectors: the authoritative implementation of this
  game is now the Prospectors backend (`prototypes/prospectors/server/`,
  all calculations server-side). Dice-dig's local math is superseded by
  it. The new Phaser client (see `prototypes/prospectors/CLIENT_BRIEF.md`)
  reuses dice-dig's board feel and Skin concepts, not its code.

## Known issues (from BUILD_STATUS)

- Iso skin leaves a lot of empty space (14 tiles wide at phone width).
- No save/load, energy, pity, or economy yet (later scope steps).
- Sound and feel are untested on a real phone.

## Source of truth — read first

1. `prototypes/dice-dig/BRIEF.md`
2. `prototypes/dice-dig/BUILD_STATUS.md`
3. `prototypes/dice-dig/tune.json`
4. Local tuning proposal (not in repo):
   `~/workspace/goals/prospectors-incremental-game/files/dice-dig-tune-v02.md`
