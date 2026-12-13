# Playdate games: handover

Verified live from the repo on 8 Dec 2026. Repo state wins over chat memory.
Re-checked 13 Dec 2026 (final run): no repo changes since 8 Dec.
Tidal Protocol has its own file (`tidal-protocol.md`).

## Repo + rules

- Repo: `tianz88-bit/playdate` (**private**). Lua + Playdate SDK 3.1.2,
  developed on Windows. One folder per game under `games/`.
- `AGENTS.md` is the rulebook: offline-first, light Lua (no per-frame
  table/string allocation), shared tunables in `shared/rules/*.json`,
  never commit SDK files, credentials, `.dev.vars`, `.env*`, Wrangler
  state, `.pdx` bundles or sideload ZIPs. Never automate the play.date
  login. Report hardware tests separately from Simulator/headless/build-only.
- Docs: `docs/ARCHITECTURE.md`, `docs/TESTING.md`,
  `docs/SDK_AND_NETWORK.md`. Build any game:
  `./scripts/dev-sim.ps1 -Game <folder>`.
- Tools: `tools/pdshot` (headless screenshots and logic tests; run at most
  two suites at once), `tools/pixel` (Pixel 1-bit Studio, a 1-bit art tool
  for Claude to draw with).
- `README.md` still links the old repo location `zitian-FF/playdate`.
  The live repo is `tianz88-bit/playdate`.
- **Main has had no commits since 13 Nov 2026.** Several games have
  newer or extra work on branches, listed below.

## Games

| Game | Folder | On main | What it is |
|---|---|---|---|
| **Bobble Bay** | `games/bobblebay/` | v1.0, build 44 | Cozy crank fishing: 12 locations, Album, Ojii's lessons, Kero's shop, rare weather and legend fish, Leviathan boss, Big Bobble end-game. Sold on itch.io |
| **Tairot Readers** | `games/tairotreaders/` | v0.2.0, build 6 | Offline tarot reading toy: pick spread, category, time frame; crank to shuffle |
| **Tour de Cina** | `games/tourdecina/` | v0.2.0, build 2 | Offline cycling race: crank to pedal, manage stamina on hills, beat the clock riders |
| **Wyrmcrank** | `games/wyrmcrank/` + `server/` | v0.2.0, build 2 | Crank-driven dragon raising, offline-first, async online PvP verified by a Cloudflare Worker (staging live) |
| **Stroids Alpha (Playdate)** | `games/stroids-alpha/` on branch `stroids-alpha-workflow` only | not on main | "Asteroids on a tiny planet": crank to turn, auto-fire. v0.1.0 build 1, tilted camera and layered ship art with placeholders (24 Oct) |

## Per-game notes

**Bobble Bay**
- `games/bobblebay/NOTES.md` is the single design + status + release
  history doc. Art tools: `tools/bobblebay_art.py`, `bobblebay_species.py`,
  `bobblebay_howto.py`. Bundle ID `com.zitian.bobblebay`.
- CI builds three ZIPs per commit: sale build, Dev build (unlocks, own
  save) and Demo (plays to Calm Pond, same bundle ID so saves carry over).
- To ship an update: bump `pdxinfo` version/buildNumber, take the CI sale
  ZIP, replace the itch upload via Butler, post a devlog.
- `fishing.lua` is near Lua's local-variable limit: add state to existing
  tables.

**Tairot Readers**: store media in `docs/tairot-readers-store-media.*`.
Branch `tarot-reader` (4 Nov) recaptured store media from build 6.

**Wyrmcrank**
- Main is 0.2.0 (hardware smoke-test shell). **Newer code exists off
  main:** commit `500f01f` (18 Oct, "fight engine and seeds safe for
  Playdate's 32-bit Lua integers") carries v0.5.0 build 7; branch
  `codex/wyrmcrank-windows-sync` (15 Oct) carries v0.3.1 build 4.
- The Agent Comms mailbox has a fixed "Wyrmcrank Simulator" runner that
  builds exactly commit `500f01f` on Tian's PC. Simulator-only results are
  never hardware evidence.
- Design canon: `shared/rules/wyrmcrank.json`, `docs/ARCHITECTURE.md`.

## Open items / decisions pending Tian

- Wyrmcrank: which line is canonical (main 0.2.0 vs `500f01f` 0.5.0)?
  Merge the newer work to main?
- Stroids Alpha Playdate: keep as a side port of Steroids-Alpha, merge,
  or drop?
- Tidal Protocol prototype 0.1 sits on an unmerged branch (see
  `tidal-protocol.md`).

## Source of truth: read first

1. `AGENTS.md`, `README.md`, `docs/TESTING.md`
2. The game's `NOTES.md` (or `DESIGN.md`) and `pdxinfo`
3. Branches named above for work not on main
