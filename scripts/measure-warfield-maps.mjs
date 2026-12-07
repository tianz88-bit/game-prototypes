// Warfield map measurement: runs all-bot rounds on every front pair of the campaign and reports,
// per district, where vehicles travel and die, and per pair, which side wins. Use it as the
// balance gate for map changes: each district should win 40-60% of its rounds over both of its
// pairs (8+ rounds a pair). A single pair is flagged lopsided at 75%+ for one side; with 8 rounds
// a 5-3 split is within chance.
//
//   node scripts/measure-warfield-maps.mjs <out-dir> [rounds-per-pair=6] [max-minutes=12]
//
// Writes <out-dir>/measure.json (the numbers) and <out-dir>/heat.html (a heatmap per pair:
// yellow vehicle traffic, red vehicle deaths, green capture points). Bots, not humans: bots take
// the shortest path to points, so this shows where points pull fights, not how people flank.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sim = path.join(root, 'prototypes/warfield/sim');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'wf-measure-'));
const entry = ['world.ts', 'map.ts', 'tune.ts', 'campaign.ts'].map((f) => `export * from ${JSON.stringify(path.join(sim, f))};`).join('\n');
const out = path.join(tmp, 'sim.mjs');
await build({ stdin: { contents: entry, resolveDir: sim, loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'warning' });
const S = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });
const { World, TUNE, DISTRICTS, MAP_W, MAP_H, HALF } = S;
const YARD = S.YARD ?? 0; // home yards, where present
const FIELD = MAP_W - 2 * YARD;

const outDir = process.argv[2];
if (!outDir) { console.error('usage: node scripts/measure-warfield-maps.mjs <out-dir> [rounds-per-pair] [max-minutes]'); process.exit(1); }
mkdirSync(outDir, { recursive: true });
const SEEDS = Number(process.argv[3] ?? 4), CAP_MIN = Number(process.argv[4] ?? 8);
const CELL = 16, GX = Math.ceil(MAP_W / CELL), GY = Math.ceil(MAP_H / CELL);
const capR = TUNE.capture.radius;

const per = new Map(); // district -> stats
const stat = (d) => {
  if (!per.has(d)) per.set(d, { name: DISTRICTS[d], min: 0, kills: [], occ: new Float64Array(GX * GY), occN: 0, flips: 0, killerType: {}, nearPt: 0, border: 0 });
  return per.get(d);
};
const pairs = [];
for (let f = 0; f < DISTRICTS.length - 1; f++) {
  const pair = { f, left: DISTRICTS[f], right: DISTRICTS[f + 1], kills: [], occ: new Float64Array(GX * GY), points: null, buildings: null, rounds: [] };
  for (let seed = 1; seed <= SEEDS; seed++) {
    const w = new World(seed * 101 + f, { front: f, tally: { 1: 0, 2: 0 }, number: 1 });
    w.fillBots();
    pair.points = w.map.points.map((p) => ({ x: p.x, y: p.y, name: p.name }));
    pair.buildings = w.buildings.filter((b) => b.kind === 'building').map((b) => ({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 }));
    const hz = w.hz, cap = hz * 60 * CAP_MIN;
    let t = 0, ended = false;
    for (; t < cap && !ended; t++) {
      w.step();
      for (const e of w.takeEvents()) {
        if (e.k === 'round') ended = true;
        if (e.k === 'point') { const p = w.map.points.find((q) => q.id === e.id); if (p && e.owner) stat(p.x < HALF ? f : f + 1).flips++; }
        if (e.k === 'kill' && e.type !== 'creep') {
          const kp = w.players.get(e.killer), kv = kp && w.vehicles.get(kp.vehicle);
          const k = { x: e.x, y: e.y, type: e.type, by: kv?.type ?? 'creep/other' };
          pair.kills.push(k);
          const s = stat(e.x < HALF ? f : f + 1);
          s.kills.push(k);
          s.killerType[k.by] = (s.killerType[k.by] ?? 0) + 1;
          if (w.map.points.some((p) => Math.hypot(p.x - e.x, p.y - e.y) < capR * 2)) s.nearPt++;
          if (Math.abs(e.x - HALF) < 20) s.border++;
        }
      }
      if (t % hz === 0) for (const v of w.vehicles.values()) {
        if (v.x < YARD || v.x > MAP_W - YARD) continue; // ignore time parked in the yards
        const c = Math.min(GX - 1, Math.floor(v.x / CELL)) + Math.min(GY - 1, Math.floor(v.y / CELL)) * GX;
        pair.occ[c]++;
        const s = stat(v.x < HALF ? f : f + 1); s.occ[c]++; s.occN++;
      }
    }
    const mins = t / hz / 60;
    stat(f).min += mins; stat(f + 1).min += mins;
    pair.rounds.push({ seed, mins: +mins.toFixed(1), winner: ended ? w.winner : 0, tickets: [Math.round(w.tickets[1]), Math.round(w.tickets[2])] });
  }
  pairs.push(pair);
  const wins = [1, 2].map((sd) => pair.rounds.filter((r) => r.winner === sd).length), done = wins[0] + wins[1];
  pair.balance = { cobalt: wins[0], crimson: wins[1], unfinished: pair.rounds.length - done, lopsided: done > 0 && Math.max(...wins) / done >= 0.75 };
  process.stderr.write(`${pair.left} | ${pair.right}: ${pair.kills.length} deaths, Cobalt ${wins[0]} - Crimson ${wins[1]}${pair.balance.lopsided ? '  LOPSIDED' : ''}\n`);
}

// Metrics per district.
const band = (y) => (y < MAP_H / 3 ? 0 : y < (2 * MAP_H) / 3 ? 1 : 2);
const entropy3 = (a) => { const n = a.reduce((x, y) => x + y, 0) || 1; return -a.reduce((h, c) => (c ? h + (c / n) * Math.log(c / n) : h), 0) / Math.log(3); };
const rows = [];
for (const [d, s] of [...per.entries()].sort((a, b) => a[0] - b[0])) {
  const kb = [0, 0, 0]; for (const k of s.kills) kb[band(k.y)]++;
  const ob = [0, 0, 0];
  for (let i = 0; i < s.occ.length; i++) ob[band((Math.floor(i / GX) + 0.5) * CELL)] += s.occ[i];
  // Concentration: share of the half's cells that hold 80% of its kills.
  const cells = new Map(); for (const k of s.kills) { const c = Math.floor(k.x / CELL) + Math.floor(k.y / CELL) * GX; cells.set(c, (cells.get(c) ?? 0) + 1); }
  const sorted = [...cells.values()].sort((a, b) => b - a); let acc = 0, n80 = 0; for (const c of sorted) { if (acc >= 0.8 * s.kills.length) break; acc += c; n80++; }
  const halfCells = (FIELD / 2 / CELL) * GY;
  const kt = Object.entries(s.killerType).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round((100 * v) / s.kills.length)}%`).join(', ');
  rows.push({
    district: s.name, minutes: +s.min.toFixed(1), killsPerMin: +(s.kills.length / s.min).toFixed(2),
    killBandsNCS: kb.map((c) => Math.round((100 * c) / (s.kills.length || 1)) + '%').join('/'), killBandEven: +entropy3(kb).toFixed(2),
    trafficBandsNCS: ob.map((c) => Math.round((100 * c) / (s.occN || 1)) + '%').join('/'), trafficBandEven: +entropy3(ob).toFixed(2),
    killsNearPoints: Math.round((100 * s.nearPt) / (s.kills.length || 1)) + '%', killsAtBorder: Math.round((100 * s.border) / (s.kills.length || 1)) + '%',
    cellsFor80pctKills: `${Math.round((100 * n80) / halfCells)}%`, flipsPerMin: +(s.flips / s.min).toFixed(2), killers: kt.replace(/creep\/other/g, 'infantry'),
  });
}
// Each district's win share over the rounds it played (both its pairs, either side).
const share = DISTRICTS.map((name, d) => {
  let won = 0, played = 0;
  for (const p of pairs) {
    if (p.f === d) { won += p.balance.cobalt; played += p.balance.cobalt + p.balance.crimson; }
    if (p.f + 1 === d) { won += p.balance.crimson; played += p.balance.cobalt + p.balance.crimson; }
  }
  return { district: name, won, played, pct: played ? Math.round((100 * won) / played) : null };
});
console.log('District win share: ' + share.map((x) => `${x.district} ${x.pct ?? '-'}%${x.pct !== null && (x.pct < 40 || x.pct > 60) ? '!' : ''}`).join(', '));
writeFileSync(path.join(outDir, 'measure.json'), JSON.stringify({ seeds: SEEDS, capMin: CAP_MIN, rows, districts: share, pairs: pairs.map((p) => ({ pair: `${p.left} | ${p.right}`, balance: p.balance, rounds: p.rounds })) }, null, 2));
console.table(rows);
const bad = pairs.filter((p) => p.balance.lopsided);
console.log(bad.length ? `Lopsided pairs (one side 75%+): ${bad.map((p) => `${p.left} | ${p.right}`).join(', ')}` : 'No lopsided pairs.');

// Heatmap page: one panel per pair, traffic as shaded cells, kills as dots, points as rings.
const svg = (p) => {
  const max = Math.max(...p.occ) || 1;
  let s = `<svg viewBox="0 0 ${MAP_W} ${MAP_H}" width="${MAP_W * 2}" height="${MAP_H * 2}" style="background:#222">`;
  s += `<rect x="0" y="0" width="${YARD}" height="${MAP_H}" fill="#24406e"/><rect x="${MAP_W - YARD}" y="0" width="${YARD}" height="${MAP_H}" fill="#6e2424"/>`;
  for (let i = 0; i < p.occ.length; i++) if (p.occ[i]) s += `<rect x="${(i % GX) * CELL}" y="${Math.floor(i / GX) * CELL}" width="${CELL}" height="${CELL}" fill="rgba(255,200,60,${(0.85 * Math.sqrt(p.occ[i] / max)).toFixed(2)})"/>`;
  for (const b of p.buildings) s += `<rect x="${b.x0}" y="${b.y0}" width="${b.x1 - b.x0}" height="${b.y1 - b.y0}" fill="none" stroke="#999" stroke-width="0.6"/>`;
  s += `<line x1="${HALF}" y1="0" x2="${HALF}" y2="${MAP_H}" stroke="#fff" stroke-dasharray="4 4" stroke-width="0.6"/>`;
  for (const k of p.kills) s += `<circle cx="${k.x.toFixed(1)}" cy="${k.y.toFixed(1)}" r="1.6" fill="#ff3b3b" opacity="0.75"/>`;
  for (const q of p.points) s += `<circle cx="${q.x}" cy="${q.y}" r="${capR}" fill="none" stroke="#7CFF6B" stroke-width="1.2"/>`;
  return s + '</svg>';
};
const html = `<!doctype html><html><body style="background:#111;color:#eee;font:14px system-ui;margin:16px">
<h2 style="margin:0 0 8px">Warfield bot-war heat: yellow = vehicle traffic, red = vehicle deaths, green = capture points (${SEEDS} rounds per pair, max ${CAP_MIN} min)</h2>
${pairs.map((p) => `<div style="margin:10px 0"><b>${p.left} (Cobalt) | ${p.right} (Crimson)</b> ${p.kills.length} deaths, wins ${p.balance.cobalt}-${p.balance.crimson}${p.balance.lopsided ? ' <span style="color:#ff6b6b">lopsided</span>' : ''}<br>${svg(p)}</div>`).join('')}
</body></html>`;
writeFileSync(path.join(outDir, 'heat.html'), html);
