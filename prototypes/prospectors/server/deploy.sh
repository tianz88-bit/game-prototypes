#!/usr/bin/env bash
# Deploys one Prospectors environment: ensures its D1 database exists, applies pending migrations,
# then deploys the Worker with the version stamp and checks /health.
# Usage (CI): deploy.sh <wrangler-env> <d1-name> <id-placeholder> <public-url>
# Needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in the environment.
set -euo pipefail
ENV_NAME="$1"; DB_NAME="$2"; PLACEHOLDER="$3"; URL="$4"
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../../.." && pwd)"
CONFIG="$HERE/wrangler.jsonc"
WRANGLER="${WRANGLER:-npx --yes wrangler@4.143.0}"
cd "$HERE"

db_id() {
  $WRANGLER d1 list --json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const l=JSON.parse(s);const d=l.find(x=>x.name===process.argv[1]);process.stdout.write(d?d.uuid:"")})' "$DB_NAME"
}
ID="$(db_id)"
if [[ -z "$ID" ]]; then
  echo "Creating D1 database $DB_NAME"
  $WRANGLER d1 create "$DB_NAME" > /dev/null
  ID="$(db_id)"
fi
[[ -n "$ID" ]] || { echo "Could not find or create D1 database $DB_NAME" >&2; exit 1; }
sed -i "s/$PLACEHOLDER/$ID/" "$CONFIG"

echo "Applying migrations to $DB_NAME"
$WRANGLER d1 migrations apply "$DB_NAME" --env "$ENV_NAME" --remote --config "$CONFIG"

# Version stamp DDMMYYrXXXX: this deploy's counter is the committed one + 1 (bumped after deploy).
COUNTER=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).counter + 1)' "$ROOT/prototypes/prospectors/version.json")
STAMP="$(date -u +%d%m%y)r$(printf '%04d' "$COUNTER")"
echo "Deploying $ENV_NAME as $STAMP"
$WRANGLER deploy --env "$ENV_NAME" --config "$CONFIG" --var "DEPLOY_VERSION:$STAMP"

for attempt in 1 2 3 4 5 6; do
  if curl -fsS "$URL/health"; then echo; exit 0; fi
  echo "Not answering yet (attempt $attempt of 6); waiting 10s..."
  sleep 10
done
echo "Worker /health did not answer" >&2
exit 1
