# Dig family (Dig Match, Dig Tap, Digger Legacy): handover

Verified live from the repo on 8 Dec 2026. Repo state wins over chat memory.
Re-checked 13 Dec 2026 (final run): no repo changes since 8 Dec.
Dice-dig has its own file (`dice-dig.md`); Prospectors is the current
direction for dice digging (`prospectors.md`).

## What it is

Casual, portrait, one-thumb digging games built in October as sibling
experiments to dice-dig. Vanilla TypeScript on `packages/dig-kit` (pinned
0.1.0; Kaiten Express also pins it, so bump consumers deliberately, one at a time). All idle since 14 Oct 2026.

| Game | Folder | What it is | State at handover |
|---|---|---|---|
| **Dig Match** | `prototypes/dig-match/` | Skill-based match-3: an ore board below digs a layered shaft above | Two-board version playable. Never tried on a real phone |
| **Dig Tap** | `prototypes/dig-tap/` | Skill-free tap-to-mine incremental: splash damage, untappable rocks, gravity, TNT and crystal chains, four upgrades (#388) | Upgraded loop ready. Never tried on a real phone |
| Digger Legacy | `prototypes/digger-legacy/` | The original idle digger clicker that dice-dig replaced | Archived. No work planned |

- Live on the Pages hub: `prototypes/dig-match/`, `prototypes/dig-tap/`,
  `prototypes/digger-legacy/`.
- itch deploys are manual (`deploy-dig-itch.yml`); nothing deploys on merge.

## Open items / decisions pending Tian

- Are Dig Match and Dig Tap still alive now that Prospectors is the dice
  direction, or are they archive material like Digger Legacy?
- If alive: playtest on a phone, then (Dig Match) gem economy and
  persistent upgrades, (Dig Tap) tune numbers and decide combo meter,
  chest and gem cap.
- Digger Legacy can be deleted whenever Tian agrees.

## Source of truth: read first

1. `packages/dig-kit/README.md`
2. `prototypes/<dig-match|dig-tap>/BRIEF.md` and `BUILD_STATUS.md`
