# Suits of Madness: handover

Verified live from the repo on 8 Dec 2026. Repo state wins over chat memory.
Re-checked 13 Dec 2026 (final run): no repo changes since 8 Dec.

## What it is

A 4-player trick-taking card game with hidden roles. 40-card deck: four
Lovecraftian gods (Cthulhu, Nyarlathotep, Shub-Niggurath, Yog-Sothoth) x
10 cards. Each player is secretly one god. Teams: Chaos (Cthulhu +
Nyarlathotep) vs Cosmos (Shub-Niggurath + Yog-Sothoth). Win by completing
your own suit. Doubles beat singles; redistribution after each trick; role
guessing from trick 40.

## Repo + key paths

| Version | Path in `tianz88-bit/game-prototypes` | State |
|---|---|---|
| **suits-mp** (current) | `prototypes/suits-mp/` | True online multiplayer on `packages/mp-core` (Trystero/WebRTC), bots, single player, tutorial (6 scenes), portrait, 3-character room codes |
| suits (original) | `prototypes/suits/` | Hotseat pass-and-play. Frozen since Oct; never got suits-mp's bug fixes (e.g. trick-1 forced opener is UI-only there) |

- Live: https://daily-daily-games.itch.io/suits-mp (workflow
  `deploy-suits-mp-itch.yml`, Butler target `daily-daily-games/suits-mp:html5`)
  and on the GitHub Pages hub (`prototypes/suits-mp/`).
- Player-facing copy follows the canonical Suits of Madness GDD terms
  (Room, Player, Host, Bot, Connection, Game).

## Current status (8 Dec 2026)

- Last real work: itch account migration (#411, 1 Nov) and tutorial
  completion (#264/#266, 8 Oct). Later commits are version counter bumps.
- BUILD_STATUS milestone: invite links point at
  `daily-daily-games.itch.io/suits-mp`. Its "merge and upload pending"
  note predates #411; verify the live itch build carries the new invite
  URL before asserting it.

## Open items / decisions pending Tian

- Test one real invitation between two players after the itch move
  (recorded as not done).
- The hotseat `suits` build: keep frozen, backport fixes, or retire?

## Source of truth: read first

1. `prototypes/suits-mp/BRIEF.md` (large)
2. `prototypes/suits-mp/BUILD_STATUS.md`
3. `packages/mp-core/README.md` (networking)
4. `prototypes/suits/BUILD_STATUS.md` only if touching the hotseat original
