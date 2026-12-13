# Godot games (Neonshard, Eternity Jetty, Gemma Card, Effects Lab, Battleshield): handover

Verified live from the repos on 8 Dec 2026. Repo state wins over chat memory.
Re-checked 13 Dec 2026 (final run): the Godot repos are unchanged since 8 Dec.
The NEONSHARD studies in game-prototypes moved a lot; see `neonshard-bts.md`.

## Repos

| Repo | Visibility | Holds | Last commit |
|---|---|---|---|
| `tianz88-bit/Godot-games` | private | Neonshard, Eternity Jetty, Gemma Card, experiments | 1 Nov 2026 |
| `tianz88-bit/godot-effects-lab` | public | Elemental Atelier effects study site | 24 Oct 2026 |
| `tianz88-bit/game-prototypes` | public | `godot/battleshield/` and the Neonshard studies under `studies/` | |

## Godot-games workflow (from its `AGENTS.md`)

- Pinned to **Godot 4.7.2-stable**, Compatibility renderer,
  single-threaded Web export.
- One isolated git worktree + branch per game task, one PR per game task,
  shared infra in its own PR. CI per game is scoped to `games/<game>/`.
- Design discussed with Claude; bounded tasks handed to Codex via Agent
  Comms (Tian confirms each handoff: locked vs open, then go-ahead).
  Codex self-reviews PRs with Playwright smoke tests; infra PRs that pass
  may auto-merge; gameplay/balance/feel PRs go through Tian's go/no-go.
- Previews: Cloudflare Pages, one per PR (`pr-<n>.godot-games.pages.dev`);
  production from `main`. itch builds publish under `daily-daily-games`
  (#21, 1 Nov).

## Games

| Game | Where | What it is | State at handover |
|---|---|---|---|
| **Neonshard** (main Godot game) | `Godot-games/games/neonshard/` | Strategy RPG in the Unicorn Overlord style; futuristic setting with medieval blade aesthetics. Optional subtitle "Girls of Infinity" | Deterministic combat simulator/lab is the preview entry. Gear-driven loadout spec in `docs/neonshard-gear-loadout-spec.md` (class gives stats and slots, gear gives skills). Demo on https://daily-daily-games.itch.io/neonshard. Platform (mobile vs PC) undecided; Steam/console shelved |
| Neonshard studies | `game-prototypes/studies/neonshard-relay/` ("After the Blackout" three-clash encounter, Godot 4.7.2 web build) and `studies/neonshard-cards/` ("Holofoil Card Viewer", Three.js shader study) | Playable/visual studies on the Pages hub | Study rules apply (see repo CLAUDE.md, Studies). The hub also links "NEONSHARD: Last Train" at `studies/last-train/`, but that folder is not on main; find its source before touching it |
| **Eternity Jetty** | `Godot-games/games/jetty/` | Design handoff (`DESIGN.md`) plus infrastructure only | Cloudflare Worker preview backend (dedicated Workers deploy credential, 7 Oct), private draft itch page. Local source folder lives on Tian's PC |
| **Gemma Card** | `Godot-games/games/gemma-card/` | 9:16 portrait character card: parallax, sensor tilt, animated foil and space shaders | Composite art renders; true layer parallax waits on separate transparent layer art. Preview `pr-11-gemma.godot-games.pages.dev` |
| Experiments | `Godot-games/games/experiments/` | Validation slices for Neonshard | Empty |
| **Effects Lab** | `godot-effects-lab` | Eight composed RPG skill effects (sprites + shaders + GPU particles) with layer mute/solo, electric attack studies | Idle since 24 Oct. README links the old Pages address under `zitian-ff`; check the live URL |
| **Battleshield** | `game-prototypes/godot/battleshield/` | Airship Battle 1v1 (Godot 4.3) imported as-is, on the Pages hub (`battleshield/`) | Out of scope: new mechanics, balance or art. Idle since 18 Oct |

## Open items / decisions pending Tian

- All Godot work has been idle since 1 Nov. Is Neonshard paused or
  continuing after the migration?
- Neonshard final platform.
- Gemma Card needs separate transparent layer art from Tian.

## Source of truth: read first

1. `Godot-games/AGENTS.md`, `Godot-games/README.md`
2. `Godot-games/docs/neonshard-gear-loadout-spec.md`
3. Each game's `BUILD_STATUS.md` / `README.md` / `DESIGN.md`
4. `game-prototypes/studies/neonshard-relay/README.md`
