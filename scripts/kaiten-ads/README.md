# Kaiten Express ad pipeline

Records real gameplay of the live Kaiten Express build (`.github/kaiten-express-ref`, folder
`prototypes/densha-domino`) and cuts it into vertical 1080x1920 30 fps ads with captions, zooms,
speed ramps, freeze frames and a rebuilt sound mix. Nothing it makes is committed: the source
checkout, art, clips and videos all live in the work folder (`.cache/kaiten-ads`, git-ignored, or
`$KAITEN_ADS_WORK`).

Needs Node with Playwright and Chromium (as for the screenshot scripts), `ffmpeg`, and Python 3
with `numpy` and `Pillow`.

## Steps

```sh
bash scripts/kaiten-ads/setup.sh                        # pinned source, R2 art, decoded audio
W=.cache/kaiten-ads
(cd $W/src && npx vite --port 5199 --strictPort) &      # dev server of the pinned source
node scripts/kaiten-ads/scan.mjs                        # optional: biggest chains per level
node scripts/kaiten-ads/plan.mjs 98                     # optional: blocked and greedy moves for a fail clip
for s in hero98 fail98 hero110 hero76; do               # about 10 to 30 min each, can run in parallel
  node scripts/kaiten-ads/record.mjs scripts/kaiten-ads/shots/$s.json $W/clips/$s &
done; wait
python3 scripts/kaiten-ads/ads.py                       # all ads -> $W/out/*.mp4 (or name some: one_swipe meme_kuma challenge satisfying)
```

## How it works

- `record.mjs` runs the game with `?test=1` under Playwright's fake clock, paused, and advances it by
  exactly 1/30 s per screenshot, so the clip is smooth however slow the machine renders. It drags
  trains with the mouse over several frames, so the drag preview shows. Actions in a shot file:
  `goto`, `wait`, `best` (the solver's next optimal move), `train` (a chosen move by train id),
  `tap`, `mark`. It writes numbered frames, `marks.json` (frame of each action) and `sounds.json`
  (every sample the game played, with its game time).
- `edit.py` is the editor: segments of a clip at a speed, held, reversed or zoomed; overlays
  (meme caption bar, pop text, badges, flash, the game's customer faces); an end card from the
  game's logo and customers; a mix of the game's own samples re-timed to the edit, the gameplay
  music, and a few generated hits (boom, record scratch, rewind, ticks, dings, riser).
- `ads.py` holds the four edits. Frame numbers in it come from each clip's `marks.json` and
  `sounds.json` (exit sounds are `orderup`); a re-recorded clip can shift them, so check those
  files after recording.

The ads show the version stamp of the build they were recorded from, top left, under the captions.
