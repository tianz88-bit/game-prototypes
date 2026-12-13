# NEONSHARD: Behind the Scenes (study): handover

Verified live from the repo on 13 Dec 2026. Repo state wins over chat memory.
New since the 8 Dec pack. The busiest folder in the repo on 12–13 Dec.

## What it is

A walkable Three.js cyberpunk night alley for the NEONSHARD cast, built as a
**study** (`studies/`, lighter rules: no BRIEF, tune.json, version stamp or
BUILD_STATUS; Tian's chat requests define scope). On the hub as a
"Playable" entry.

What is in it (from the code and commit log):
- Night alley with WASD strafing plus twin thumbsticks on phones, a night
  rail, sharper turn views, reflections.
- Nine original cast characters with registered blinks, idle rigs, eight
  directional views and concert poses (cast includes Myuse, Roxxy, Kimi,
  Cid, Ginni, Claudia, Tee).
- Live stage shows with singer rigs, timed vowel/lip shapes and bilingual
  subtitles: "Express to Summer" (take A), "Even If I Forget Tomorrow"
  (take B, Tee and Claudia), "Slip Through" (take B, Myuse, reactive Null
  Field), plus three solo shows (Roxxy, Kimi, Cid) housed in an alley CD
  jukebox with numbered discs.
- "Midnight Shift" scene with nine voiced portraits, train and a
  holographic whale.
- Ginni's photo walk with opt-in dialogue; Ginni "Mirror Break" card frame.
- **Signal Clash**: a playable nine-card arcade cabinet in the alley, with
  gallery shaders, cyberpunk rivals, boost readouts and chain cues;
  `clash.test.mjs` covers rival search and endgames. Card textures use
  spectral noise synthesis (shared with `studies/neonshard-cards/`).

## Repo + key paths

- Repo: `tianz88-bit/game-prototypes`, folder `studies/neonshard-bts/`
  (`index.html`, `main.js`, `street.js`, `district.js`, `cast.js`,
  `jukebox.js`, `live.js`, `solos.js`, `midnight.js`, `arcade.js`,
  `clash.js`, `art/`, `rivals/`, `voice/`).
- Related: `studies/neonshard-cards/` (Holofoil Card Viewer),
  `studies/neonshard-relay/` (After the Blackout), Godot Neonshard in
  `Godot-games` (see `godot-games.md`).
- Commits land straight on main (no PR numbers), many per day.

## Rule check for the incoming Claude

- **About 47 MB of media is committed in git here** (`.mp3` songs, `.bin`
  data, `.webp` art). The repo `CLAUDE.md` art pipeline says art lives in
  R2 and is never committed, and studies keep that rule. Ask Tian whether
  this was a deliberate exception or should move to R2 before it grows.

## Open items / decisions pending Tian

- Is this a study that stays a study, or heading for graduation?
- The media-in-git question above.
- The hub still links "NEONSHARD: Last Train" at `studies/last-train/`,
  which is not on main (same gap as 8 Dec).

## Source of truth: read first

1. Repo `CLAUDE.md`, section Studies
2. `studies/neonshard-bts/` source and the commit log for the folder
   (there is no status file)
