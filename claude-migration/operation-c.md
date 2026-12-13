# Operation C: handover

Verified live from the repo on 8 Dec 2026. Repo state wins over chat memory.
Re-checked 13 Dec 2026 (final run): no repo changes since 8 Dec.

## What it is

A two-HQ, human-versus-bot hex strategy sandbox with progression. Pick a
base-card loadout, research T1/T2/T3, build timed and vulnerable
structures, convert bases (Armoury, Bomber Airfield) and fight with squads
(five-member infantry squads, bombers, splash MLRS). Phone and desktop.
The full game would add multiplayer, six-player geography and three race
catalogs; none of that is built.

## Repo + key paths

- Repo: `tianz88-bit/game-prototypes`, folder `prototypes/operation-c/`
  (own `vite.config.ts`, `tests/`, `README.md`).
- `BRIEF.md`: the permanent design reference (all confirmed rules and
  design history). Check it before re-asking a settled question; update
  the relevant section when a decision changes.
- `BUILD_STATUS.md`, `tune.json`, `version.json`.
- Hub entry: `prototypes/operation-c/` (tagged Prototype).
  Preview workflow: `operation-c-preview.yml`.

## Current status (8 Dec 2026)

- **PR #410 (loadouts, research, construction, upgrades, squads) is
  merged on main (2 Nov 2026)** and the hub serves it. Note: BUILD_STATUS
  still says "do not merge or publish PR #410 without explicit approval".
  That line is stale; the merge happened. Ask Tian whether publishing
  was intended.
- Earlier merged work: hex-war core loop (#406, 31 Oct), capture flips and
  Barracks cost (#407, 1 Nov).
- **Unmerged:** `codex/operation-c-roster-rts-ui` (4 Nov, Codex: economy
  recovery, HQ-connected upgrade support) and
  `proto/operation-c/readability-feedback` (2 Nov).
- No work since 4 Nov.

## Key decisions already made

- The 2 Nov build replaced the long design-question sequence with
  documented provisional defaults. No further rule-by-rule design gate is
  needed for this build: playtest first, then discuss rules.
- One shared air/ground slot intentionally allows congestion.
- Numeric balance, splash and reinforcement values are provisional and
  meant to be adjusted after play.

## Open items / decisions pending Tian

- Playtest the build (it has not been played by Tian as far as the repo
  records).
- Decide on the two unmerged branches above (merge, update or drop).
- Physical phones and long-session performance are unverified.

## Source of truth: read first

1. `prototypes/operation-c/BRIEF.md`
2. `prototypes/operation-c/BUILD_STATUS.md` (remember the stale PR #410 line)
3. `prototypes/operation-c/README.md`
4. Branch `codex/operation-c-roster-rts-ui` for the newest unmerged work
