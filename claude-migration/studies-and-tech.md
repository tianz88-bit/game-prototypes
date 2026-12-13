# Studies, networking bases and shared packages: handover

Verified live from the repo on 8 Dec 2026. Repo state wins over chat memory.
Re-checked 13 Dec 2026 (final run): new study `neonshard-bts` added (own
file); `neonshard-cards` updated alongside it. Everything else unchanged.
Everything here is in `tianz88-bit/game-prototypes`.

## Studies (`studies/`)

Quick visual or technical experiments. Lighter rules (no BRIEF, tune.json,
version stamp or BUILD_STATUS); see "Studies" in the repo `CLAUDE.md`.
Published on the Pages hub only when Tian asks.

| Study | What it is |
|---|---|
| `kimberly-tank-study/` | Cel-shaded 3D tank (on the hub) |
| `rocks-3d/`, `sparrow-3d/` | Three.js model/look tests (Vite + TS) |
| `neonshard-bts/` | NEONSHARD: Behind the Scenes walkable alley; see `neonshard-bts.md` |
| `neonshard-relay/`, `neonshard-cards/` | Neonshard studies; see `godot-games.md` (cards also feed Signal Clash in BTS) |

## Networking bases (`prototypes/`)

| Folder | What it is | State |
|---|---|---|
| `mp-net/` | Multiplayer base/tech demo on Trystero (Nostr signaling). Hub tag "Tech"; itch `daily-daily-games/mp-net:web` | Idle since 30 Sep. Relays must stay pinned (repo CLAUDE.md, Networking) |
| `mp-console/` | Older multiplayer console base | Idle since early Oct. Its itch slot now hosts punchies-playable |

## Shared packages (`packages/`, versions pinned per consumer)

| Package | Version | Used by |
|---|---|---|
| `mp-core` | 0.2.0 | suits-mp, mp-net, mp-console |
| `dig-kit` | 0.1.0 | dice-dig, dig-match, dig-tap, densha-domino (Kaiten Express) |
| `arena-sim` | 0.15.0 | Firestorm Arena (rules engine) |
| `firestorm-net` | 0.15.0 | Firestorm Arena (match server) |

`STACK.md` lists what each package provides. Never upgrade a consumer's
pin automatically.

## Other repos on the account (not games)

- `tianz88-bit/garmin-tools` (public): Garmin route planner, linked from
  the hub as a Tool. Not part of game work.
