# Punchies: handover

Verified live from the repo on 8 Dec 2026. Repo state wins over chat memory.
Re-checked 13 Dec 2026 (final run): no repo changes since 8 Dec.

## What it is

Top-down 2D boxing for phones in landscape. Modes: Single Player vs AI,
Training vs a dummy, Local VS on one screen, and online 1v1 with rollback
netcode over the repo's Trystero/WebRTC networking (3-character room codes,
QR join). Touch joystick plus punch buttons, keyboard and controller. Ten
fighter roster, skins, profile, XP and titles, shop, survival mode, ranked
rating, six languages. Ships to itch.io and web portals (CrazyGames, Poki,
Playgama) through a portal layer.

## Repo + key paths

- Repo: `tianz88-bit/game-prototypes`

| Path | What it is | Last real work |
|---|---|---|
| `prototypes/punchies/` | **Production game.** `BRIEF.md` (long, grep by topic), `README.md`, `BUILD_STATUS.md`, `art/PRODUCTION_STANDARD.md` (read before ANY art work) | 14–15 Oct 2026 on main |
| `docs/punchies-*.md` | ~35 approved feature specs (shop, profile, ranked, survival, controls, editions, staging) | |
| `experiments/punchies-relaunch/` on branch `proto/punchies/relaunch-lab-upload` | **Relaunch rig + combat lab** (layered puppet fighters, new combat feel). NOT merged | 10 Nov 2026 |
| `prototypes/punchies-playable/` | Zombie-horde arcade spin-off | 12 Oct 2026 |
| `prototypes/punchies-tuner/` | Balance Workshop (fighter stats, GitHub-saved presets) | 11 Oct 2026 |
| `prototypes/punchies-analytics/` | Private beta analytics dashboard | 15 Oct 2026 |

- Portal layer: `src/portal/`. Same game builds per portal with
  `PORTAL=... npm run build`; the game never calls a portal SDK directly.
- Workflows: `deploy-wip-itch.yml`, `promote-punchies-reviewed.yml`,
  `deploy-punchies-beta*.yml`, `deploy-punchies-rating.yml`,
  `build-punchies-profiles.yml`, `pull-punchies-translations.yml`,
  `deploy-punchies-playable-itch.yml`.

## Where it is live

- itch "Current WIP" slot: https://daily-daily-games.itch.io/wip
  (`.github/wip-prototype` = `punchies`). Retarget only when Tian asks.
- Staging (hub link): `staging/punchies/?build=c3b4a67`. "Punchies Master"
  stays on its staging pin.
- Beta test page still deploys to the OLD itch account:
  `polsia/punchies-beta-test:html5`. Every other game moved to
  `daily-daily-games`. Confirm with Tian whether this is intended.
- Playable spin-off: https://daily-daily-games.itch.io/mp-console (the
  old mp-console itch slot now hosts punchies-playable).

## Current status (8 Dec 2026)

- **Production game: no commits on main since 15 Oct.** The version
  counter keeps rising only because the hub deploy runs on every merge.
- BUILD_STATUS (14 Oct): CrazyGames edition prepared; next step was to
  deploy it to itch through the once-only promotion workflow and confirm
  the live build, keeping Master on staging pin `1abdc04`. Whether that
  promotion ran is not recorded in the repo. Verify before asserting.
- **Relaunch lab (10 Nov, unmerged):** plain JavaScript + Phaser
  experiment copied from Tian's local lab. Marco boxer is the frozen
  approved baseline (`rig-calibration/marco-boxer/approved-2026-10-27.json`,
  do not overwrite). Jab on tap, flick for cross, hold to charge (+50%
  over 1 s), guard, perfect guard, flick dash, placeholder super. Art and
  Phaser bundle come from the GitHub release tagged
  `punchies-relaunch-lab-20261110` (SHA-256 checked by `setup-assets.ps1`).
  Runs locally only; nothing deploys. Not integrated with the production
  TypeScript game.
- Unmerged test branches: `proto/punchies/migration-roster-tests` (2 Nov),
  `proto/punchies/migration-menu-test` (1 Nov).
- Playable spin-off: stack of PRs #353–#356 merged 12 Oct (zombie HP,
  presentation pass, sound, screen effects). Phone playtest of the
  effects was still pending.

## Open items / decisions pending Tian

- Is the relaunch lab the future of Punchies (replace production combat),
  or a side study? It is the most recent Punchies work.
- Did the CrazyGames edition promotion to itch happen?
- Keep the beta page on the old `polsia` itch account or move it?
- Real-device checks never done for: CrazyGames portal ads, controller,
  iOS, two-device WebRTC.

## Source of truth: read first

1. `prototypes/punchies/BRIEF.md` (grep by topic) and `README.md`
2. `prototypes/punchies/BUILD_STATUS.md`
3. `prototypes/punchies/art/PRODUCTION_STANDARD.md` (art only)
4. Branch `proto/punchies/relaunch-lab-upload`:
   `experiments/punchies-relaunch/README.md`, then
   `rig-lab/CALIBRATION_LAB.md`, `rig-lab/COMBAT_PROTOTYPE.md`,
   `rig-lab/PERFORMANCE_CHECK.md`
5. `CHANGELOG.md` for base changes newer than 15 Oct
