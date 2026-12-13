## Current milestone
Scope step 12: review pass from the external Codex playtest
(2026-12-13). Goal: cut the attention load of the live build without
adding verbs, and make big moments look big. Direction unchanged:
slot-first, real-time, two verbs (Execute, Pocket).

## What was implemented
- Auto-attack: a landed roll left alone plays itself after
  `auto.decideSec` (1.6 s): Execute if the line attacks, otherwise
  Pocket. A countdown bar sits on top of the button it will press.
  Burning restarts the countdown. AUTO on/off toggle beside Yield
  (keyboard O), saved in the save blob (`auto`), on by default. Replaces
  the "(proposed) full bank plays itself" rule. The strategy sims keep
  auto off (`Combat.autoPlayer` defaults to false), so their numbers
  are unchanged.
- Pocket button shows the outcome: "SUPER BITE READY", "1 MORE = SUPER
  BITE", "POWER UP x2", else "save N tiles", plus "lose N". The middle
  row badge reads "POCKET: SUPER READY" / "POCKET: POWER x2".
- Bank: three large gold pips with a glow and "N rolls ready".
- One incoming threat: when the enemy pocket holds 2+ of one move and
  it can build supers, the arena shows "DANGER! SUPER <MOVE> CHARGING"
  (or READY) and which part to hit. When the line hits that part, the
  hint becomes "EXECUTE NOW TO INTERRUPT!" and Execute turns gold with
  a cyan frame. Knocking tiles out of that stack pops "INTERRUPTED!"
  with sparks and a flash. Never shows on floor 1 (no enemy supers).
- Spectacle: damage numbers scale with the hit (about 20 px for small
  hits up to 56 px), very big hits (3x `feel.bigHit`) add a spark
  burst and shake; supers punch the camera in (`feel.superPunch`,
  `feel.superPunchSec`); broken parts launch higher and bounce longer
  (`feel.breakLaunch` 6, `feel.breakLifeSec` 2.2; the old values were
  hardcoded 3.2 and 1.4); a knock-out bursts the loser into all its
  remaining parts.
- Loot screen shows the player's monster already wearing the dropped
  part ("Shown wearing the new part").
- BRIEF.md updated (review section, Auto-attack, Pocket wording, threat,
  spectacle, loot preview, scope step 12).

## Key technical decisions
- Auto-attack lives in the sim (`playerAuto`, `autoChoice`, `autoLeft`)
  and reuses the fighter's `aiWait` timer, so the countdown shown is
  the one that fires.
- The threat is read from the enemy's pocket (the charge the player can
  already see), not from a new enemy intent system, so there is no
  hidden pre-roll and no new rule.
- New tune values are additions only: `auto.decideSec`,
  `feel.breakLaunch`, `feel.breakLifeSec`, `feel.superPunch`,
  `feel.superPunchSec`. No existing tuned value changed.

## Open questions
- BRIEF.md may need updating to confirm: Auto-attack on by default, and
  1.6 s as the window. Codex suggested testing it as a toggle; it is a
  toggle, but the default is my call under the autoplay pillar.
- Is a "1 MORE = SUPER" pitch from two copies on the side rows (none
  held yet) too eager? It is correct, but fires often.
- Codex's bigger asks are not built: exaggerated part silhouettes and
  proportions (owner art and design), an Auto prototype of its own, and
  player tests across all versions.
- Carried over: Rush's edge in mirror matches, enemy cadence closeness,
  floor 1 values not owner-tuned, open reels and 3v3 items.

## Known issues
- Passive (auto only) play was not simulated; it is close to the Rush
  bot (floor 1 Rush win rates 73 to 80% from the last pass), but Auto
  never burns.
- The knock-out burst leaves only the loser's body on the result and
  loot screens until the next fight rebuilds it.
- Verified in headless Chromium at 390x844 (scripted run plus forced
  threat, interrupt and loot states); not tested on a real phone.

## Next proposed step
Owner plays a few floors with AUTO on and off, tunes `auto.decideSec`
and the spectacle values with `?debug=1`, and decides the default.
Then check floors 2 to 5 with the bots, with an auto-only bot added.
