# Claude-account migration — handover pack

**For the incoming Claude account. Migration date: 13 Dec 2026. Outgoing
account access ends 15 Dec 2026 (subscription).**

## How to use this pack

1. Read this README first, then `workflow.md`.
2. Read the project file(s) for whatever you are asked to work on.
3. Then read the "Source of truth" files listed at the bottom of each
   project file, in the listed order. The repo files are the authority; these
   handover notes are a map to them, not a replacement.
4. Repo state was verified live on 8 Dec 2026 and re-verified on 13 Dec
   2026 (final run by the outgoing Claude). Where a handover note and a
   repo file disagree, trust the repo file — and tell Tian.

## Index: project files

| File | Project | Repo | State at handover |
|---|---|---|---|
| `warfield.md` | Warfield — browser top-down Battlefield-like | `tianz88-bit/game-prototypes`, `prototypes/warfield/` | **13 Dec:** protocol v15, live server switch `on`. Landing menu, tutorial, Team Deathmatch with 3v3 private rooms, online prediction and lag compensation. TDM not yet human-playtested. |
| `prospectors.md` | Prospectors — incremental dice-dig SLG | `tianz88-bit/game-prototypes`, `prototypes/prospectors/` | Backend build 1 live on staging; **client build 1 built (8 Dec)** and on the hub. Production Worker not deployed. No commits since 8 Dec. |
| `chimera-reels.md` | Chimera Reels — 3D monster battler | `tianz88-bit/game-prototypes`, `prototypes/chimera-reels/` | **13 Dec:** both variants moved: real-time `chimera-reels` (combat promises, auto-attack) and `chimera-reels-prep` (Spin, Plan, Clash, pass 3). Ask Tian which leads. |
| `steroids-alpha.md` | Steroids-Alpha — realtime PvP extraction shooter | `tianz88-bit/game-prototypes`, `prototypes/steroids-alpha/` | Live on itch, protocol 38, ~40 PRs since 8 Dec (slot weapons, results screen, launch sequence, phone WebGL fix). **Playtest Party Sat 19 Dec 2026, Toa Payoh Public Library.** A4 stand wording check pending. |
| `kaiten-express.md` | Kaiten Express — cozy sushi-train puzzle | `tianz88-bit/game-prototypes`, `prototypes/densha-domino/` | **Active source is branch `claude/friendly-pasteur-lhoowh`**; live pin `a0a5f5a4` (6 Dec); 13 Dec input buffering and hint nudge not live yet. Playgama fix list (2 Dec) not in the repo. |
| `tidal-protocol.md` | Tidal Protocol — Playdate item-finding game | `tianz88-bit/playdate`, `games/tidal-protocol/` | DESIGN.md Draft v0.1 on main. **Prototype 0.1 exists on unmerged branch `ccr-67646686-kpb08b` (8 Nov).** Cheated-hours system still to be designed. |
| `dice-dig.md` | Dice-dig prototype (Prospectors) | `tianz88-bit/game-prototypes`, `prototypes/dice-dig/` | Scope steps 1–2 of 8. Last commit 14 Oct. Tuning verdict pending; superseded as the implementation by the Prospectors backend. |
| `punchies.md` | Punchies: top-down mobile boxing (+ Playable, Tuner, Analytics) | `tianz88-bit/game-prototypes`, `prototypes/punchies/` | Production game untouched on main since 15 Oct; in the itch WIP slot. **Relaunch rig + combat lab on unmerged branch (10 Nov).** |
| `operation-c.md` | Operation C: two-HQ hex strategy sandbox | `tianz88-bit/game-prototypes`, `prototypes/operation-c/` | Progression build (#410) merged 2 Nov and on the hub. Codex follow-up branch unmerged (4 Nov). Not playtested. |
| `suits-of-madness.md` | Suits of Madness: 4-player hidden-role card game | `tianz88-bit/game-prototypes`, `prototypes/suits-mp/` (+ hotseat `suits/`) | Live on itch (daily-daily-games). Last real work 1 Nov. Real two-player invite test pending. |
| `firestorm-arena.md` | Firestorm Arena: 16 vs 16 squad arena | `tianz88-bit/game-prototypes`, `prototypes/firestorm-arena/` + `packages/arena-sim`, `packages/firestorm-net` | 0.19.1 merged 23 Oct; idle since. Several open design questions. |
| `dig-family.md` | Dig Match, Dig Tap, Digger Legacy | `tianz88-bit/game-prototypes`, `prototypes/dig-*` | Idle since 14 Oct. Alive or archive? |
| `playdate-games.md` | Bobble Bay, Tairot Readers, Tour de Cina, Wyrmcrank, Stroids Alpha (Playdate) | `tianz88-bit/playdate` (private) | Bobble Bay v1.0 sold on itch. Main idle since 13 Nov. Wyrmcrank 0.5.0 and Stroids Alpha exist only off main. |
| `godot-games.md` | Neonshard, Eternity Jetty, Gemma Card, Effects Lab, Battleshield | `tianz88-bit/Godot-games` (private), `godot-effects-lab`, `game-prototypes/godot/` | All idle since 1 Nov. |
| `studies-and-tech.md` | Studies, mp-net / mp-console, shared packages | `tianz88-bit/game-prototypes` | Reference only. |
| `tidebound.md` | Tidebound: two-board 3x3 turn-based tactics (new 12 Dec) | `tianz88-bit/game-prototypes`, `prototypes/tidebound/` | Combat and party orders built, on the hub. Playtest pending. |
| `skyline-shift.md` | Skyline Shift: three-lane rooftop courier runner (new 12 Dec) | `tianz88-bit/game-prototypes`, `prototypes/skyline-shift/` | First playable + mobile layout, on the hub. Physical phone check pending. |
| `neonshard-bts.md` | NEONSHARD: Behind the Scenes, walkable Three.js alley study (new 12 Dec) | `tianz88-bit/game-prototypes`, `studies/neonshard-bts/` | Very active 12–13 Dec (live shows, jukebox, Signal Clash card arcade). ~47 MB media committed in git: ask Tian. |
| `workflow.md` | How Tian works with Claude and Codex, Agent Comms reconnect, accounts and hosting | n/a | Read this second, after this README. |

All project files live in GitHub — that is why this pack is context only:
current status, decisions already made, open items. Nothing here is code.

## Temporary home — read this before adding anything

This pack lives temporarily in `tianz88-bit/game-prototypes` under
`claude-migration/` because that repo is the one both Myuse and Claude can
write to. **That repo is public.** These notes name internal URLs, test
accounts, staging tools and unresolved decisions — that is acceptable for a
temporary handover, but do NOT add anything account-sensitive here: no API
keys, no passwords, no personal account details, no private credentials of
any kind. Anything sensitive stays out of this folder entirely. Delete this
folder after the migration is done (after 13 Dec, once the incoming account
has taken over).

## What is NOT in GitHub — copy by hand from the outgoing account

These do not transfer automatically. Tian (or the outgoing Claude) must copy
them before the outgoing account lapses on 15 Dec:

- **Project custom instructions** — each Claude Project's instructions
  (the "what this project is / how to work on it" text). Copy each one into
  the matching Project on the incoming account. There is no export for
  these; copy-paste is the only route.
- **Uploaded knowledge files** — anything uploaded into a Claude Project
  that is not already in a GitHub repo (design PDFs, reference images,
  pasted notes). Download from the outgoing Project, re-upload to the
  incoming one. Known case: the Prospectors design doc PDF
  (`prospectors-design-notes.pdf`) is not in any repo — it lives locally at
  `~/workspace/your_files/prospectors-design-notes/`; if the incoming
  Claude needs it, upload it or put it in the repo first.
- **Raw conversation history — cannot be transferred.** Claude has no
  account-to-account chat export. These MD files are the replacement for
  it: they carry the decisions and open items that used to live only in
  chat. Anything that exists only in an old chat thread and is not in these
  files or in GitHub is lost unless Tian copies it out by hand before the
  15th.
- **Account setup on the incoming side** (no repo can do these):
  grant the Claude GitHub app access to `game-prototypes`, `playdate`,
  `Godot-games` and `godot-effects-lab`; re-add local folders in the
  Claude desktop app; reconnect connectors. **Agent Comms** needs its
  private connector URL copied from the outgoing account's connector
  settings (see `workflow.md`; never put the URL in this repo).
- **Personal profile preferences and memory.** These live in the private
  repo `tianz88-bit/playdate`, folder `claude-migration-private/`
  (preferences text for Settings, a memory import text, and the Agent
  Comms setup checklist for the incoming Claude). They are deliberately
  not in this public repo. Grant the Claude GitHub app access to
  `playdate` to read them.

## Still to confirm with Tian (unanswered at pack time)

- Is the incoming Claude account already created, and on what plan?
- Does the Claude API key the Mac mini DeepSeek harness (DSH) uses live on
  the outgoing account? API access is separate from the subscription — if
  the key belongs to the outgoing account, it needs its own move (new key +
  spend cap) before the 15th, or DSH's Claude backup breaks.

## Gaps found while verifying (8 Dec 2026)

Repo state was checked live (BRIEF.md / BUILD_STATUS.md / HANDOFF.md /
recent commits / live URLs). These are the things the repo does NOT say, or
says differently from chat memory:

- **Warfield:** BRIEF.md still says 16v16; the live game is 4v4 (5 Dec).
  GitHub Pages deploy failed 6 Dec (commit `2fae483`); itch deploy on the
  same commit succeeded — use itch, not Pages, for playtests. Neither is
  recorded in the repo.
- **Prospectors:** the design PDF is not in the repo, so all server tuning
  values are placeholders. Two backend interpretations need Tian's
  sign-off (tool dice = number of dice thrown; board layers = rows).
- **Chimera Reels:** the 8 Dec loop verdict ("not interesting enough") and
  the loop-v2 proposal exist only in chat. Since then (13 Dec) both the
  real-time build and the prep variant got new passes. The incoming Claude
  must ask Tian which variant leads.
- **Steroids-Alpha:** BRIEF.md is stale in several places (three-tab shop,
  bot threat, tutorial v2, Arena, 3D rocks). BUILD_STATUS carries an older
  line ("Live itch remains 201126r0113 from PR605, protocol 35") — verify
  the live version before asserting it. The A4 stand and itch page assets
  are local files, not in the repo.
- **Kaiten Express:** the Playgama Sandbox URL and the 2 Dec playtest fix
  list are not in the repo at all. (The 8 Dec note "last repo commit 30
  Nov" was wrong: work continued on branch `claude/friendly-pasteur-lhoowh`
  through 13 Dec; see `kaiten-express.md`.)
- **Tidal Protocol:** no code on main (last main commit 13 Nov), but a
  playable prototype 0.1 exists on unmerged playdate branch
  `ccr-67646686-kpb08b` (8 Nov). The cheated-hours system design is the
  biggest open item. PC commit of the 13 Nov art backup zip is
  unconfirmed.
- **Punchies:** production game untouched on main since 15 Oct; the
  newest Punchies work is the relaunch lab on unmerged branch
  `proto/punchies/relaunch-lab-upload` (10 Nov). Its role (replacement or
  side study) is not recorded. Beta page still deploys to the old
  `polsia` itch account.
- **Operation C:** BUILD_STATUS says "do not merge PR #410 without
  approval", but #410 is merged on main (2 Nov) and on the hub.
- **Firestorm Arena:** BUILD_STATUS says 0.19.1 is "on the branch"; it was
  merged on 23 Oct (#404).
- **Suits-mp:** BUILD_STATUS "merge and upload pending" predates the 1 Nov
  itch migration (#411). Verify the live invite URL.
- **Wyrmcrank (Playdate):** main is 0.2.0, but v0.5.0 build 7 exists at
  commit `500f01f` (pinned by the Agent Comms Simulator runner) and v0.3.1
  on `codex/wyrmcrank-windows-sync`. Stroids Alpha (Playdate port) exists
  only on branch `stroids-alpha-workflow`.
- **Hub:** links "NEONSHARD: Last Train" at `studies/last-train/`, but that
  folder is not on main.
- **Dice-dig:** last commit 14 Oct — untouched for ~8 weeks. The W1 tuning
  proposal lives only locally. Do not quote the false "40-roll sim" /
  "816 total HP" figures from an earlier draft; verified figures are
  630/148/48 rolls and ~1,085 total HP.

## Gaps found in the final run (13 Dec 2026)

- **Kaiten Express:** the active branch is not main and not the Codex
  sushi branch. Live is pinned to 6 Dec; the 13 Dec work needs a pin bump
  to go live.
- **Warfield:** server switch is now `on`; the 8 Dec "live server OFF"
  note is outdated. BRIEF.md still lacks TDM, the private room lobby, the
  fire button and off-role chip damage.
- **Steroids-Alpha:** BRIEF.md does not describe slot weapons, the results
  screen flow or one run per account. Codex has two local passes waiting
  for owner review (shop credits needs the Worker deployed before itch).
- **NEONSHARD BTS:** ~47 MB of `.mp3` / `.bin` / `.webp` committed in
  `studies/neonshard-bts/`, against the repo's art-in-R2 rule. Commits go
  straight to main without PRs.
- **No change since 8 Dec:** Operation C, Punchies, Suits of Madness,
  Firestorm Arena, dig family, dice-dig, Prospectors server, all Playdate
  and Godot repos (playdate main last 13 Nov, Godot-games 1 Nov, Effects
  Lab 24 Oct). Their 8 Dec notes still hold.

## Verification notes

- Verified 8 Dec 2026 by reading each project's BRIEF.md, BUILD_STATUS.md
  (and HANDOFF.md / COLLAB.md / DESIGN.md where they exist) from the live
  repos, plus recent commits per folder and HTTP checks of the live URLs
  (Pages 200 for densha-domino, dice-dig, chimera-reels; itch 200 for
  steroids-alpha; prospectors staging `/health` 200; warfield itch 404 —
  expected, the page is a draft; Playgama Sandbox 302 — redirect, not
  directly verified).
- Local goal notes at `~/workspace/goals/` were checked for anything the
  repos do not say. Where they added anything, it is folded into the
  project files above.
- Second pass, 8 Dec 2026 (outgoing Claude, final run): added the
  remaining projects (Punchies, Operation C, Suits of Madness, Firestorm
  Arena, dig family, Playdate games, Godot games, studies and tech) and
  `workflow.md`. Checked against main of all four game repos plus every
  remote branch's latest commit date and merge state. Live URLs were not
  re-fetched in this pass; itch and Butler targets were read from the
  workflows.
- Final run, 13 Dec 2026 (outgoing Claude): re-read main of all four game
  repos and every branch updated since 8 Dec. Added `tidebound.md`,
  `skyline-shift.md`, `neonshard-bts.md`; added "Update 13 Dec" sections
  to Warfield, Steroids-Alpha, Kaiten Express, Prospectors and Chimera
  Reels. Live URLs were not re-fetched; live versions come from the repo
  (pin files, server switch, HANDOFF notes).
