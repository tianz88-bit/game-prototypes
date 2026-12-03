// Rules test for Warfield's shared simulation (prototypes/warfield/sim): the map and flow fields,
// a full bot war (rounds end on tickets, points change hands, buildings collapse and block lanes),
// the counter triangle, human seats replacing bots, and the snapshot wire format.
// Run: node scripts/test-warfield-sim.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sim = path.join(root, 'prototypes/warfield/sim');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'warfield-sim-'));
const entry = ['world.ts', 'map.ts', 'protocol.ts', 'tune.ts', 'nav.ts'].map((f) => `export * from ${JSON.stringify(path.join(sim, f))};`).join('\n');
const out = path.join(tmp, 'sim.mjs');
await build({ stdin: { contents: entry, resolveDir: sim, loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'warning' });
const S = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });
const { World, POINTS, TUNE, encodeSnapshot, decodeSnapshot, parseInput, stats } = S;
let failures = 0;
const test = (name, fn) => {
  try { fn(); console.log(`ok  ${name}`); } catch (e) { failures++; console.error(`FAIL ${name}\n  ${e.message}`); }
};

test('every point is reachable by vehicles and infantry from both bases', () => {
  const w = new World(1);
  for (const layer of ['veh', 'inf']) {
    for (let i = 0; i < POINTS.length; i++) {
      assert.ok(Number.isFinite(w.nav.dist(layer, i, 14, 96)), `${layer} Blue base -> ${POINTS[i].name}`);
      assert.ok(Number.isFinite(w.nav.dist(layer, i, 306, 96)), `${layer} Red base -> ${POINTS[i].name}`);
    }
  }
});

test('bots fill 16 seats per side; a human takes a bot seat', () => {
  const w = new World(2);
  w.fillBots();
  const count = (side, bot) => [...w.players.values()].filter((p) => p.side === side && (bot === undefined || p.bot === bot)).length;
  assert.equal(count(1), TUNE.bots.vehiclesPerSide);
  assert.equal(count(2), TUNE.bots.vehiclesPerSide);
  const h = w.addPlayer('Tester', false);
  assert.equal(count(h.side), TUNE.bots.vehiclesPerSide, 'still 16 on the human side');
  assert.equal(count(h.side, false), 1);
  w.removePlayer(h.id);
  assert.equal(count(h.side), TUNE.bots.vehiclesPerSide, 'a bot takes the seat back');
});

test('counter triangle: tank cannot hit helis, AA cannot hit ground, heli shreds tanks', () => {
  const c = TUNE.counters;
  assert.equal(c.tank.air, 0);
  assert.equal(c.aa.ground, 0);
  const dps = (a, cls) => (stats(a).damage * c[a][cls]) / stats(a).reloadSec;
  const ttk = (a, t) => stats(t).hp / dps(a, t === 'heli' ? 'air' : 'ground');
  assert.ok(ttk('heli', 'tank') < ttk('tank', 'heli') || !Number.isFinite(ttk('tank', 'heli')), 'heli beats tank');
  assert.ok(ttk('aa', 'heli') < ttk('heli', 'aa') || !Number.isFinite(ttk('heli', 'aa')), 'AA beats heli');
  assert.ok(ttk('tank', 'apc') < ttk('apc', 'tank'), 'tank beats APC');
});

test('a destroyed building collapses, spills rubble and changes the flow field', () => {
  const w = new World(3);
  // A Downtown building with a street on its east side.
  const b = w.buildings.find((x) => x.district === 0 && x.x1 > 70 && x.x1 < 76);
  assert.ok(b, 'found a building');
  const before = w.nav.grid.veh.slice();
  w.damageBuilding(b, b.maxHp + 1, 1, 0);
  const ev = w.takeEvents().find((e) => e.k === 'collapse');
  assert.ok(ev && ev.id === b.id && ev.dir === 0, 'collapse event toward +x');
  assert.ok(b.collapsed && b.spill && b.spill.x0 >= b.x1 - 0.01, 'spill on the east side');
  let changed = 0;
  for (let i = 0; i < before.length; i++) if (before[i] !== w.nav.grid.veh[i]) changed++;
  assert.ok(changed > 0, 'nav grid changed');
});

test('a 12-minute bot war: rounds end, points change hands, buildings fall, no NaN', () => {
  const w = new World(7);
  w.fillBots();
  let rounds = 0, flips = 0, collapses = 0, kinds = new Set();
  const t0 = performance.now();
  const ticks = TUNE.net.tickHz * 60 * 12;
  for (let i = 0; i < ticks; i++) {
    w.step();
    for (const e of w.takeEvents()) {
      if (e.k === 'round') rounds++;
      if (e.k === 'point') flips++;
      if (e.k === 'collapse') collapses++;
      if (e.k === 'kill' && e.type !== 'creep') kinds.add(e.type);
    }
    if (i % 200 === 0) {
      for (const v of w.vehicles.values()) assert.ok(Number.isFinite(v.x + v.y + v.hp + v.heading), 'vehicle state finite');
      for (const c of w.creeps.values()) assert.ok(Number.isFinite(c.x + c.y), 'creep state finite');
    }
  }
  const ms = (performance.now() - t0) / ticks;
  console.log(`    rounds ${rounds}, point changes ${flips}, collapses ${collapses}, ${ms.toFixed(3)} ms/tick`);
  assert.ok(rounds >= 1, 'at least one round ended');
  assert.ok(flips >= 4, 'points changed hands');
  assert.ok(collapses >= 3, 'buildings collapsed');
  assert.equal(kinds.size, 4, 'all four vehicle types fought and died');
  assert.ok(ms < 2, 'tick stays cheap enough for a Worker');
});

test('snapshot round-trips through the wire format', () => {
  const w = new World(9);
  w.fillBots();
  const me = w.addPlayer('Me', false);
  for (let i = 0; i < 200; i++) w.step();
  const s = decodeSnapshot(encodeSnapshot(w, me.id));
  assert.equal(s.tick, w.tick);
  assert.equal(s.me.player, me.id);
  assert.equal(s.vehicles.length, w.vehicles.size);
  assert.equal(s.creeps.length, w.creeps.size);
  const v = [...w.vehicles.values()][0];
  const d = s.vehicles.find((x) => x.id === v.id);
  assert.ok(Math.abs(d.x - v.x) < 0.02 && Math.abs(d.y - v.y) < 0.02, 'positions to the centimetre');
  assert.equal(d.type, v.type);
  assert.ok(Math.abs(s.tickets[1] - w.tickets[1]) < 0.01);
});

test('malformed input is clamped, never trusted', () => {
  const p = parseInput({ mx: 50, my: 'x', ax: 1e9, ay: NaN, f: 'yes' });
  assert.ok(Math.hypot(p.mx, p.my) <= 1.0001);
  assert.ok(p.ax <= 400 && p.ay === 0 && p.fire === false);
});

if (failures) { console.error(`${failures} test(s) failed`); process.exit(1); }
console.log('Warfield sim: all tests passed');
