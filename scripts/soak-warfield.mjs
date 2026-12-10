// Bot soak for Warfield's shared sim: a long all-bot war in each mode (Conquest, then TDM), checking
// for NaN or out-of-map units and bots stuck for 20 s, and reporting rounds, kills, peak entity
// counts, ms per tick (average and worst), the largest snapshot and heap. Usage:
//   node scripts/soak-warfield.mjs [minutes of sim time per mode, default 30]
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import os from 'node:os';
import { mkdtempSync, rmSync } from 'node:fs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../prototypes/warfield/sim');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'warfield-soak-'));
const out = path.join(tmp, 'sim.mjs');
await build({ stdin: { contents: ['world.ts','protocol.ts','campaign.ts','tune.ts','map.ts'].map(f=>`export * from ${JSON.stringify(path.join(root,f))};`).join('\n'), resolveDir: root, loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'warning' });
const S = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });
const { World, TUNE, newCampaign, encodeSnapshot, MAP_W, MAP_H } = S;
for (const mode of ['conquest', 'tdm']) {
  const w = new World(12345, newCampaign(), TUNE.net.tickHz, mode);
  w.fillBots();
  const minutes = Number(process.argv[2] ?? 30), n = w.sec(minutes * 60);
  let rounds = 0, kills = 0, maxCreeps = 0, maxShots = 0, maxMines = 0, bad = [], worst = 0, total = 0, snapBytes = 0, still = new Map(), stuck = 0;
  const t0 = performance.now();
  for (let i = 0; i < n; i++) {
    const a = performance.now();
    w.step();
    const d = performance.now() - a; total += d; if (d > worst) worst = d;
    for (const e of w.takeEvents()) { if (e.k === 'round') rounds++; if (e.k === 'kill' && e.type !== 'creep') kills++; }
    maxCreeps = Math.max(maxCreeps, w.creeps.size); maxShots = Math.max(maxShots, w.shots.length); maxMines = Math.max(maxMines, w.mines.length);
    for (const v of w.vehicles.values()) {
      if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.hp) || !Number.isFinite(v.heading)) bad.push(`v${v.id} ${v.type} ${v.x},${v.y},${v.hp}`);
      if (v.x < 0 || v.x > MAP_W || v.y < 0 || v.y > MAP_H) bad.push(`out ${v.id} ${v.x},${v.y}`);
    }
    for (const c of w.creeps.values()) if (!Number.isFinite(c.x) || !Number.isFinite(c.hp)) bad.push(`c${c.id}`);
    if (i % w.hz === 0) {
      // A bot vehicle that has not moved 1 m in 20 s (outside its yard) counts as stuck.
      for (const v of w.vehicles.values()) {
        const s = still.get(v.id);
        if (!s || Math.hypot(s.x - v.x, s.y - v.y) > 1) still.set(v.id, { x: v.x, y: v.y, t: i });
        else if (i - s.t > w.sec(20)) { stuck++; still.set(v.id, { x: v.x, y: v.y, t: i }); }
      }
      const p = [...w.players.values()][0];
      snapBytes = Math.max(snapBytes, encodeSnapshot(w, p.id).byteLength);
    }
    if (bad.length > 5) break;
  }
  console.log(JSON.stringify({ mode, minutes, rounds, kills, maxCreeps, maxShots, maxMines, stuckEvents: stuck, bad: bad.slice(0, 5), msPerTickAvg: +(total / n).toFixed(3), msPerTickWorst: +worst.toFixed(2), maxSnapBytes: snapBytes, wallSec: +((performance.now() - t0) / 1000).toFixed(1), heapMB: +(process.memoryUsage().heapUsed / 1e6).toFixed(1) }));
}
