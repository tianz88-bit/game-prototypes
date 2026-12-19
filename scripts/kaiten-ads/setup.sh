#!/usr/bin/env bash
# Prepares the work folder for recording Kaiten Express ads:
#   1. checks out the live source (.github/kaiten-express-ref) as a git worktree in <work>/src
#   2. installs it, builds the shared packages, fetches and packs its R2 art (kaiten-express_assets.zip)
#   3. decodes the game's sounds and music to WAV in <work>/aud for the editor
# Usage: bash scripts/kaiten-ads/setup.sh      (work folder: $KAITEN_ADS_WORK or .cache/kaiten-ads)
set -euo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
WORK="${KAITEN_ADS_WORK:-$REPO/.cache/kaiten-ads}"
REF="$(cat "$REPO/.github/kaiten-express-ref")"
mkdir -p "$WORK"

if [ ! -d "$WORK/src" ]; then
  git -C "$REPO" fetch -q origin "$REF"
  git -C "$REPO" worktree add -q --detach "$WORK/src" "$REF"
elif [ "$(git -C "$WORK/src" rev-parse HEAD)" != "$REF" ]; then
  git -C "$REPO" fetch -q origin "$REF"
  git -C "$WORK/src" checkout -q --detach "$REF"
fi

cd "$WORK/src"
npm ci --no-audit --no-fund
npm run build:packages
# Node's fetch ignores HTTPS_PROXY unless asked; harmless where there is no proxy.
NODE_USE_ENV_PROXY=1 node scripts/fetch-assets.js densha-domino kaiten-express_assets.zip
node scripts/pack-assets.js densha-domino

AUD="$WORK/aud"; GAME="$WORK/src/prototypes/densha-domino"; LOOSE="$WORK/src/public/prototypes/densha-domino/assets/loose"
mkdir -p "$AUD"
for f in "$LOOSE"/sfx-*.ogg; do ffmpeg -loglevel error -y -i "$f" -ar 44100 -ac 2 "$AUD/$(basename "$f" .ogg).wav"; done
for n in orderup chainpickup perfectservice onemorego; do ffmpeg -loglevel error -y -i "$GAME/audio/$n.mp3" -ar 44100 -ac 2 "$AUD/sfx-$n.wav"; done
for set in gameplay title; do
  : > "$AUD/$set.txt"
  for f in "$GAME/audio/$set"/*.mp3; do echo "file '$f'" >> "$AUD/$set.txt"; done
done
ffmpeg -loglevel error -y -f concat -safe 0 -i "$AUD/gameplay.txt" -ar 44100 -ac 2 "$AUD/bgm.wav"
ffmpeg -loglevel error -y -f concat -safe 0 -i "$AUD/title.txt" -ar 44100 -ac 2 "$AUD/title.wav"
echo "kaiten-ads: ready in $WORK (source $REF)"
