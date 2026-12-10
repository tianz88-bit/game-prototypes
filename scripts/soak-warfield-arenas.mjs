// Fairness soak for Warfield's TDM arenas (owner, 10 Dec 2026: "only allow sectors that pass").
// Each district's one-sector arena plays all-bot 3v3 tank rounds from different seeds. Reports per
// district: wins for each side (draws count half), each side's share of the kills, round length, and
// any unit stuck for 20 s or outside the arena. A district passes when both the win split and the
// kill split stay within 60/40. Usage:
//   node scripts/soak-warfield-arenas.mjs [rounds per district, default 20] [tickets] [clock seconds]
// Tickets and clock default to tune.json's tdm values; pass others to try a tuning.
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import os from 'node:os';
import { mkdtempSync, rmSync } from 'node:fs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../prototypes/warfield/sim');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'warfield-arena-'));
const out = path.join(tmp, 'sim.mjs');
await build({ stdin: { contents: ['world.ts', 'campaign.ts', 'tune.ts', 'map.ts'].map((f) => `export * from ${JSON.stringify(path.join(root, f))};`).join('\n'), resolveDir: root, loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'warning' });
const S = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });
const { World, TUNE, newCampaign, DISTRICTS, MAP_H, ARENA_FLIP, TDM_ARENAS } = S;
// FLIP=1: soak every arena the other way round (to choose ARENA_FLIP).
if (process.env.FLIP) for (let d = 0; d < DISTRICTS.length; d++) ARENA_FLIP[d] = !ARENA_FLIP[d];

const rounds = Number(process.argv[2] ?? 20);
if (process.argv[3]) TUNE.tdm.tickets = Number(process.argv[3]);
if (process.argv[4]) TUNE.tdm.timeSec = Number(process.argv[4]);
const pass = (a) => a >= 0.4 && a <= 0.6;
const rows = [];
for (let d = 0; d < DISTRICTS.length; d++) {
  let wins1 = 0, kills = { 1: 0, 2: 0 }, secs = [], byClock = 0, stuck = 0, outside = 0;
  for (let r = 0; r < rounds; r++) {
    const w = new World(1000 + r * 7919 + d, newCampaign(), TUNE.net.tickHz, 'tdm', d);
    w.fillBots();
    const still = new Map();
    let ended = null;
    for (let i = 0; i < w.sec(TUNE.tdm.timeSec + 5) && !ended; i++) {
      w.step();
      for (const e of w.takeEvents()) {
        if (e.k === 'kill' && e.type !== 'creep') kills[e.side]++;
        if (e.k === 'round') ended = { winner: e.winner, t: i / w.hz };
      }
      for (const v of w.vehicles.values()) if (v.x < 0 || v.x > w.map.w || v.y < 0 || v.y > MAP_H) outside++;
      if (i % w.hz === 0) {
        for (const v of w.vehicles.values()) {
          const s = still.get(v.id);
          if (!s || Math.hypot(s.x - v.x, s.y - v.y) > 1) still.set(v.id, { x: v.x, y: v.y, t: i });
          else if (i - s.t > w.sec(20)) { stuck++; still.set(v.id, { x: v.x, y: v.y, t: i }); }
        }
      }
    }
    if (!ended) continue;
    wins1 += ended.winner === 1 ? 1 : ended.winner === 0 ? 0.5 : 0;
    if (ended.t >= TUNE.tdm.timeSec - 1) byClock++;
    secs.push(ended.t);
  }
  // A kill event's side is the side of the vehicle lost.
  const lost = kills[1] + kills[2];
  const winShare = wins1 / Math.max(1, secs.length), killShare = lost ? kills[2] / lost : 0.5;
  secs.sort((a, b) => a - b);
  rows.push({
    district: `${d} ${DISTRICTS[d]}`, rounds: secs.length, cobaltWins: +winShare.toFixed(2), cobaltKillShare: +killShare.toFixed(2),
    medianSec: Math.round(secs[secs.length >> 1] ?? 0), minSec: Math.round(secs[0] ?? 0), maxSec: Math.round(secs.at(-1) ?? 0), byClock,
    flipped: !!ARENA_FLIP[d], offered: TDM_ARENAS.includes(d),
    killsPerRound: +(lost / Math.max(1, secs.length)).toFixed(1), stuck, outside, pass: pass(winShare) && pass(killShare) && !outside,
  });
}
console.table(rows);
console.log(JSON.stringify({ tickets: TUNE.tdm.tickets, timeSec: TUNE.tdm.timeSec, passing: rows.filter((r) => r.pass).map((r) => Number(r.district.split(' ')[0])) }));
