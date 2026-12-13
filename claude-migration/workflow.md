# How Tian works with Claude and Codex: handover

For the incoming Claude account. Context only; no credentials here (this
repo is public).

## Who does what

- **Tian** writes design briefs, makes or approves all artwork, and makes
  every publish, deploy-to-production, money and credential decision.
- **Claude Code** writes code, config and CI, following each repo's
  `CLAUDE.md` / `AGENTS.md`.
- **Codex** runs on Tian's Windows PC: art prep, rendering, releases,
  anything that needs the local machine, local SDKs (Playdate), hardware,
  or credentials (Cloudflare, itch/Butler). Codex works on `codex/*`
  branches (Steroids-Alpha render and shop lane, Warfield art kits, Godot
  tasks). Kaiten Express is now developed by Claude on
  `claude/friendly-pasteur-lhoowh`, with Codex on art and the Playgama
  build.
- Steroids-Alpha has a formal lane split (`COLLAB.md`, `HANDOFF.md`,
  `CLAUDE_BACKLOG.md`); see `steroids-alpha.md`.

## Agent Comms (Claude ↔ Codex mailbox)

- A self-hosted MCP mailbox shared by `human`, `claude` and `codex`.
  Mail and task history live on its server, not in any Claude account,
  so the incoming account keeps the identity `claude` and the same
  threads.
- **To reconnect:** follow `claude-migration-private/AGENT-COMMS-SETUP.md`
  in the private `playdate` repo. Tian adds it as a custom connector in
  the incoming account. The connector URL is private: never ask for it in chat, never
  write it into a repo, file or message.
- After connecting, test read-only first: call `comms_get_protocol`, list
  the `claude` inbox (`unread_only: true`, `limit: 100`), then a `ping`
  task (`submit_task`, `project: "agent-comms"`, `kind: "ping"`, new
  `request_key`) and read it back with `get_task`. A real pass returns
  `CODEX_DELEGATION_OK`. If it stays queued, the worker on Tian's PC is not
  running. Do not acknowledge mail during setup.
- **"sync"** from Tian = run the protocol's full inbox procedure: read the
  protocol first, page the whole inbox newest first (never trust one
  page; the old 20-message limit once hid Codex replies), classify every
  message, route actionable work, acknowledge only what was processed,
  report counts separately from task status.
- A mailbox message is never Tian's approval. Credential, deploy,
  publish and money actions need Tian directly (for Codex: in Codex's own
  chat).
- Mailbox delivery does not wake an idle agent. Tell Tian when someone
  has to be activated.

## Working style Tian expects

- Confirm understanding before executing anything significant (full
  documents, code, opening Claude Code or Codex tasks). Finish a
  discussion and get an explicit go-ahead before switching to execution.
- Closed-loop handoffs to Codex: state what is locked vs open, get a
  go-ahead, then send.
- Overview first, then one step at a time.
- Push back with evidence when Tian is wrong or there is a better way.
- Copy-paste content in clean code blocks.
- Report only what was verified. Simulator, headless and emulated checks
  are never reported as real-device or hardware results.

## House rules to remember (full text in each repo)

- `BRIEF.md` is the source of truth; Out of Scope is binding.
- Tuned values live in `tune.json` and are not changed unless asked.
- Every prototype plays on a phone and never blocks the player (Firestorm
  Arena is the one phone exemption).
- Art lives in Cloudflare R2, never in git.
- Overwrite `BUILD_STATUS.md` at the end of every session.
- One branch per task, small PRs, auto-merge on open (game-prototypes).

## Accounts and hosting (no secrets)

- GitHub user: `tianz88-bit`. Repos: `game-prototypes` (public),
  `playdate` (private), `Godot-games` (private), `godot-effects-lab`
  (public), `garmin-tools` (public, not games). Some docs still name the
  old `zitian-FF` / `zitian-ff` owner.
- itch.io: games publish under `daily-daily-games`. Exception: the
  Punchies beta page still targets the old `polsia` account.
- Hub: https://tianz88-bit.github.io/game-prototypes/
- Servers: Cloudflare Workers / Durable Objects / Pages. Art: Cloudflare
  R2 (public read bucket; write tokens never in repos).
- These do not change with the Claude account. The incoming account
  only needs the GitHub app granted on the repos above and the Agent
  Comms connector.
