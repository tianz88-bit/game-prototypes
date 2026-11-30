# Permanent sushi edition

Canonical branch: `codex/densha-domino-sushi`. This is an independent edition; do not merge its game changes over the original Claude prototype.

Claude backup: `codex/densha-domino-claude-backup-2026-11-19`, pinned to `d622721a1208c40b4ec4f1436dcbb580fdec4947`. The original hub path remains `/game-prototypes/prototypes/densha-domino/`.

The sushi edition is published on the owner's prototypes site at `https://tianz88-bit.github.io/game-prototypes/prototypes/densha-domino-sushi/`. Claude remains at `https://tianz88-bit.github.io/game-prototypes/prototypes/densha-domino/`. The separate paths use distinct save keys (`save:v2` for sushi and `save:v1` for Claude).

Release 2 corrects the original hosting choice through PR #580. GitHub Pages installs a checksum-pinned, self-contained build artifact after its normal build, so the sushi source remains on its permanent branch without overwriting main's Claude game. The original Claude folder remains byte-identical to its backup tree. The two shortcuts are adjacent. See `releases/2026-11-19-pages.json` for the hosting-migration provenance; `releases/2026-11-19.json` records the superseded first publication.

Build with `node scripts/build-densha-public.mjs`; the output is `dist/densha-sushi/`. Run the pinned workspace package builds first and prepare the approved art through the existing ignored asset pipeline. Binary artwork is excluded from Git commits and included in the versioned build archive.

For a release, use the existing `bump-version.js densha-domino` and version-stamp generator, build/test the exact package, attach its ZIP to a versioned GitHub release, and update `.github/densha-sushi-release.json` on main with its source provenance and SHA-256. `scripts/install-densha-sushi-release.mjs` verifies integrity and writes only `dist/prototypes/densha-domino-sushi/`. The Pages workflow publishes it alongside the existing games. Persist the counter on this permanent branch after successful publication. Do not retarget the shared Current WIP itch slot.

The former ChatGPT Sites project is a superseded snapshot, not the active publishing target or an asset dependency. Do not publish further game updates there.

Release 3 publishes the owner-approved pillar/blocker, conveyor-cap, train readability, larger plate/food and authored animation pass through PR #581. Pages run 44453465379 succeeded. The live build displays r0003, and anonymous Brave gameplay, rewards and GPU checks passed at approximately 59.95 fps. Current provenance: `releases/2026-11-19-polish.json`. The Claude prototype tree remains byte-identical to its backup.

## Playgama package

Build from the sushi source with the existing prepared art and a directory of cleared music files. Supply `gameplay-loop.ogg`, `gameplay-loop.mp3`, and `LICENSE.txt`. Optional `title-loop.ogg` and `title-loop.mp3` let the title use its own track.

```sh
npm ci
npm run build:packages
node scripts/build-densha-public.mjs dist/kaiten-playgama --playgama --music path/to/cleared-music
node scripts/build-densha-public.mjs dist/kaiten-playgama-qa --playgama --qa --music path/to/cleared-music
node scripts/test-densha-playgama.cjs
```

The browser verification expects Playwright and Brave. Set `PLAYWRIGHT_MODULE` to an installed Playwright package path if necessary, and `BRAVE_EXE` to the browser executable if it differs from its default Windows installation. Zip the **contents** of `dist/kaiten-playgama/` so `index.html` and `playgama-bridge-config.json` sit at the archive root. The QA output exposes canvas inspection and must stay local.

Playgama uses Bridge storage for progress and sound. The migration can read old values available on the same origin. A different host cannot read GitHub Pages' browser saves. The Playgama edition uses unrestricted retries, and the optional Hint and Undo controls appear on platforms with rewarded ads. At post-tutorial level completion, Bridge decides whether to show an interstitial when the player leaves the results. Review the package through the [developer dashboard](https://developer.playgama.com/) using **Test Game** and **Save as Draft**.
