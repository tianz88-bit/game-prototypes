# Fleet trials

This build runs the Hangar, tutorial and Survival locally. There is no hosted multiplayer or live economy here. Never deploy this server. Its test bank grants 20,000 CR on account creation. Guest and Google are separate profiles. The Google wallet mapping lives in fleet-preview.sqlite one level above the repository. Recovery and Google re-entry can change the active device key. The Survival high score belongs to the browser.

From the repo root, after normal dependency installation, use Node 24 and PowerShell.

```powershell
npm ci --prefix scripts/fleet-lab --ignore-scripts
$env:VITE_FLEET_LAB='1'
$env:VITE_STEROIDS_SERVER='ws://localhost:18940'
node_modules/.bin/vite.cmd build --outDir ../combat-fleet
$env:GOOGLE_CLIENT_ID='<Google Web client public ID>'
node scripts/fleet-lab/serve.mjs
```

Open [Fleet trials](http://localhost:18940/). Guest play works without Google configuration. For SSO use the testing client in the Steroids Alpha Lab project with both [Google development origins](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid) registered. No client secret is used. The server checks the Google ID token and one-time challenge, and indexes Google profiles by a hash of the verified subject. The launcher backs up the local guest before switching wallets. The practice shortcut skips nine waves and excludes the run from record writes.

## Review targets

* Test Kestrel against a large target, then against a turning fighter. Each base round deals 54 damage every 0.4 seconds, regardless of target class. Its lower speed, low turn rate and broad hit area leave room for flanking.
* Puffin is an armoured miner with 90 hull and a top speed of 405. Its short-range cutters expire after four ticks. Rocks it breaks drop 50% more minerals. Existing loot, salvage and fuel retain their normal values. Its trial gives a 20-second mining lead before the first raid.
* A Carrier requires Defense 4 and Deploy 2. On evolution, four independently rigged fighters take off from the flight decks and run three-shot passes. A primary hit designates a ship for three seconds. Fighters have 18 HP and return five seconds after destruction. The lab reads wing positions from local Survival only. Before multiplayer release, replicate the flight state and focus marker to remote clients.
* Lance fires a delayed pair. Sickle sweeps across a lane. Hive anchors waves 10 and 20 with two automatic escorts and a six-shot sweep. Watch for the amber segments and the hull readout.
* Check Rail Lance against moving targets, Torpedo against capitals, Aegis during shield recovery and Mine Fan on a retreat. Look for the matching new symbol on each active control.
* The Survival simulation verifies scheduling with health top-ups. Test difficulty with ordinary play. No performance claim is implied by the tests.

## Shooter references and next tests

[Nova Drift](https://store.steampowered.com/app/858210/Nova_Drift/) builds variety through modular upgrades. Here, a slot keeps its earned level when the player changes its behavior. Next test a small “replaces” caption on swap cards and track how often players immediately swap back.

[EVERSPACE 2's Vindicator](https://store.steampowered.com/news/posts/?appids=1128920&enddate=1646425635&feed=steam_community_announcements) gives players control over a drone formation's attack. The local prototype now uses primary hits to coordinate an attack. Measure Hive time-to-kill and whether players can still see hostile bolts before adding another button.

Measure late-wave frame times on a physical phone before raising enemy caps. This pass reuses cached enemy rig profiles and avoids allocating an array per mine when looking for incoming missiles.

Run the regression tests from repo root.

```powershell
node scripts/fleet-lab/dps.mjs --check
node scripts/test-steroids-alpha-sim.mjs
node scripts/test-steroids-alpha-bank.mjs
node scripts/test-steroids-survival.mjs
```
