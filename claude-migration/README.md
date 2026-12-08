# Claude-account migration — handover pack

**For the incoming Claude account. Migration date: 13 Dec 2026. Outgoing
account access ends 15 Dec 2026 (subscription).**

## How to use this pack

1. Read this README first.
2. Read the project file(s) for whatever you are asked to work on.
3. Then read the "Source of truth" files listed at the bottom of each
   project file, in the listed order. The repo files are the authority; these
   handover notes are a map to them, not a replacement.
4. Repo state was verified live on 8 Dec 2026. Where a handover note and a
   repo file disagree, trust the repo file — and tell Tian.

## Index — the seven projects

| File | Project | Repo | State at handover |
|---|---|---|---|
| `warfield.md` | Warfield — browser top-down Battlefield-like | `tianz88-bit/game-prototypes`, `prototypes/warfield/` | Built through scope step 3 + full district rollout (protocol v11). Live server OFF; itch build plays offline war with bots. **Not yet human-playtested.** |
| `prospectors.md` | Prospectors — incremental dice-dig SLG | `tianz88-bit/game-prototypes`, `prototypes/prospectors/` | Backend build 1 done, live on staging. Production not deployed. Frontend briefed (`CLIENT_BRIEF.md`), not built. |
| `chimera-reels.md` | Chimera Reels — 3D monster battler | `tianz88-bit/game-prototypes`, `prototypes/chimera-reels/` | Built through scope step 11. **Loop judged not interesting enough (8 Dec); loop-v2 brief decision pending Tian.** |
| `steroids-alpha.md` | Steroids-Alpha — realtime PvP extraction shooter | `tianz88-bit/game-prototypes`, `prototypes/steroids-alpha/` | Live on itch. **Playtest Party Sat 19 Dec 2026, Toa Payoh Public Library.** A4 stand wording check pending. |
| `kaiten-express.md` | Kaiten Express — cozy sushi-train puzzle | `tianz88-bit/game-prototypes`, `prototypes/densha-domino/` | 110 levels live on Pages; Playgama Sandbox live. Last repo work 30 Nov. Playgama fix list (2 Dec) is not in the repo. |
| `tidal-protocol.md` | Tidal Protocol — Playdate item-finding game | `tianz88-bit/playdate`, `games/tidal-protocol/` | DESIGN.md Draft v0.1 only. **No implementation.** Cheated-hours system still to be designed. |
| `dice-dig.md` | Dice-dig prototype (Prospectors) | `tianz88-bit/game-prototypes`, `prototypes/dice-dig/` | Scope steps 1–2 of 8. Last commit 14 Oct. Tuning verdict pending; superseded as the implementation by the Prospectors backend. |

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
  the loop-v2 proposal exist only in chat. The repo still reads as "play
  the slot-first build". The incoming Claude must ask Tian for the pick.
- **Steroids-Alpha:** BRIEF.md is stale in several places (three-tab shop,
  bot threat, tutorial v2, Arena, 3D rocks). BUILD_STATUS carries an older
  line ("Live itch remains 201126r0113 from PR605, protocol 35") — verify
  the live version before asserting it. The A4 stand and itch page assets
  are local files, not in the repo.
- **Kaiten Express:** the Playgama Sandbox URL and the 2 Dec playtest fix
  list are not in the repo at all. Last repo commit 30 Nov.
- **Tidal Protocol:** design only, no code; last commit 13 Nov. The
  cheated-hours system design is the biggest open item. PC commit of the
  13 Nov art backup zip is unconfirmed.
- **Dice-dig:** last commit 14 Oct — untouched for ~8 weeks. The W1 tuning
  proposal lives only locally. Do not quote the false "40-roll sim" /
  "816 total HP" figures from an earlier draft; verified figures are
  630/148/48 rolls and ~1,085 total HP.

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
