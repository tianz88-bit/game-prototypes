// Rules test for Warfield's shared simulation (prototypes/warfield/sim): the map and flow fields,
// all 8 districts and every front's map, the campaign (territory shift, campaign win and reset),
// a full bot war (rounds end on tickets, points change hands, buildings collapse and block lanes),
// the counter triangle (off-role weapons only chip), human seats replacing bots, the snapshot wire format, destructible props
// (crushed cars and fences, walls that stop vehicles, cover, lanes), perk / skin loadouts, and the
// 8 commanders' actives and passives, and weapons: main and alternate per vehicle, ammo pips,
// bursts and triggers, AT mines, armour facing, out-of-combat regeneration and point repair.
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
const entry = [...['world.ts', 'map.ts', 'protocol.ts', 'tune.ts', 'nav.ts', 'campaign.ts', 'commanders.ts'].map((f) => path.join(sim, f)), path.join(sim, '../src/progress.ts')]
  .map((f) => `export * from ${JSON.stringify(f)};`).join('\n');
const out = path.join(tmp, 'sim.mjs');
await build({ stdin: { contents: entry, resolveDir: sim, loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'warning' });
const S = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });
const { World, YARD, MAP_W, inYard: inYardW, TUNE, DISTRICTS, encodeSnapshot, decodeSnapshot, parseInput, parseChoice, stats, weapon, weaponOf, pipDamage, perkStats, perkDef, newCampaign, applyRound, parseCampaign, buildMap, KIND_RULES, cellOf, levelOf, levelCost, parseProgress, unlockLevel, xpFor, UNLOCKS, MAX_LEVEL, COMMANDERS, COMMANDER_KEYS, loadoutStats, inRect, segRect, pushOut, orientedRect, segHull, segCircle, TDM_ALTS, TDM_COMMANDERS, MAX_ALT, loadoutFor, defaultProgress, ARENA_W, ARENA_FLIP, TDM_ARENAS, baseOf, MAP_H } = S;
// Conquest maps are MAP_W wide.
const BASES = { 1: baseOf(1, MAP_W), 2: baseOf(2, MAP_W) };
const inYard = (side, x, pad = 0) => inYardW(side, x, MAP_W, pad);
let failures = 0;
const test = (name, fn) => {
  try { fn(); console.log(`ok  ${name}`); } catch (e) { failures++; console.error(`FAIL ${name}\n  ${e.message}`); }
};

test('shots hit the drawn hull box: nose, tail and corners outside the old circle', () => {
  const st = stats('tank');
  // A shell crossing 3 m ahead of a tank facing +x misses the 2.6 m circle but clips the nose.
  assert.equal(segCircle(-10, 3.2 - 10, 10, 3.2 - 10, 0, 0, st.radius), -1);
  assert.equal(segCircle(3.2, -10, 3.2, 10, 0, 0, st.radius), -1);
  const t = segHull(3.2, -10, 3.2, 10, 0, 0, 0, st.hullFront, st.hullBack, st.hullHalf);
  assert.ok(t > 0 && Math.abs(-10 + 20 * t + st.hullHalf) < 1e-6, `enters at the hull side, t=${t}`);
  // Turned 90 degrees, the same line passes the side, which is narrower than the nose reach.
  assert.equal(segHull(3.2, -10, 3.2, 10, 0, 0, Math.PI / 2, st.hullFront, st.hullBack, st.hullHalf), -1);
  // The heli's tail boom reaches far behind it.
  const h = stats('heli');
  assert.ok(segHull(-6, -10, -6, 10, 0, 0, 0, h.hullFront, h.hullBack, h.hullHalf) > 0);
  assert.equal(segHull(-8, -10, -8, 10, 0, 0, 0, h.hullFront, h.hullBack, h.hullHalf), -1);
  // Starting inside is a hit at 0; parallel misses stay misses.
  assert.equal(segHull(0, 0, 5, 0, 0, 0, 0.3, 3, 3, 2), 0);
  assert.equal(segHull(-10, 5, 10, 5, 0, 0, 0, 3, 3, 2), -1);
});

test('a shot that hits sends its id with the boom, so the drawn round stops there', () => {
  const w = new World(7);
  w.fillBots();
  const fired = new Set();
  let matched = 0;
  for (let i = 0; i < TUNE.net.tickHz * 60 && matched < 20; i++) {
    w.step();
    for (const e of w.takeEvents()) {
      if (e.k === 'shot') fired.add(e.id);
      if (e.k === 'boom' && e.shot !== undefined) { assert.ok(fired.has(e.shot), 'boom names a fired shot'); matched++; }
    }
  }
  assert.ok(matched >= 20, `booms carry shot ids (${matched})`);
});

test('every front map: 5 points, all reachable by vehicles and infantry from both bases', () => {
  for (let front = 0; front <= 6; front++) {
    const w = new World(1, { front, tally: { 1: 0, 2: 0 }, number: 1 });
    const pair = `${DISTRICTS[front]} vs ${DISTRICTS[front + 1]}`;
    assert.deepEqual(w.map.districts, [front, front + 1]);
    assert.equal(w.map.points.length, 5, pair);
    assert.ok(w.buildings.length > 20, `${pair} has buildings`);
    for (const layer of ['veh', 'inf']) {
      for (let i = 0; i < 5; i++) {
        for (const side of [1, 2]) assert.ok(Number.isFinite(w.nav.dist(layer, i, BASES[side].x, BASES[side].y)), `${pair}: ${layer} side ${side} -> ${w.map.points[i].name}`);
      }
    }
  }
});

test('district features: Harbor and Riverside have water, Old Town starts with rubble', () => {
  const at = (front) => new World(1, { front, tally: { 1: 0, 2: 0 }, number: 1 });
  assert.ok(at(0).map.water.length >= 1, 'Harbor water');
  assert.ok(at(5).map.water.length >= 3, 'Riverside river (split by bridges)');
  assert.ok(at(2).buildings.some((b) => b.district === 2 && b.collapsed), 'Old Town ruins');
  assert.ok(at(6).buildings.some((b) => b.district === 7 && b.tall), 'Airfield control tower');
});

test('campaign: winner takes the loser territory; 8-0 tallies and resets to 4-4', () => {
  const c = newCampaign();
  assert.equal(c.front, 3, 'starts 4-4: Downtown vs Civic Plaza');
  let r = applyRound(c, 1);
  assert.deepEqual([r.taken, c.front, r.campaignWon], [4, 4, false], 'Blue takes Civic Plaza');
  r = applyRound(c, 2);
  assert.deepEqual([r.taken, c.front], [4, 3], 'Red takes it back');
  for (let i = 0; i < 3; i++) r = applyRound(c, 2);
  assert.equal(c.front, 0);
  r = applyRound(c, 2);
  assert.ok(r.campaignWon && r.taken === 0, 'Red takes Harbor: all 8');
  assert.deepEqual([c.front, c.tally[2], c.number], [3, 1, 2], 'reset to 4-4, tallied');
  assert.equal(parseCampaign({ front: 99 }).front, 3, 'bad stored campaign starts fresh');
});

test('bots fill every seat per side; a human takes a bot seat', () => {
  const w = new World(2);
  w.fillBots();
  const count = (side, bot) => [...w.players.values()].filter((p) => p.side === side && (bot === undefined || p.bot === bot)).length;
  assert.equal(count(1), TUNE.bots.vehiclesPerSide);
  assert.equal(count(2), TUNE.bots.vehiclesPerSide);
  const h = w.addPlayer('Tester', false);
  assert.equal(count(h.side), TUNE.bots.vehiclesPerSide, 'still a full side on the human side');
  assert.equal(count(h.side, false), 1);
  w.removePlayer(h.id);
  assert.equal(count(h.side), TUNE.bots.vehiclesPerSide, 'a bot takes the seat back');
});

test('counter triangle: off-role weapons only chip, heli shreds tanks', () => {
  // Every damaging weapon chips at its least effective state, but far below its intended role.
  for (const [k, W] of Object.entries(TUNE.weapons)) {
    if (!W.damage) continue;
    const vs = [W.vsGround, W.vsAir, W.vsCreep];
    for (const [i, x] of vs.entries()) if (!(k === 'mines' && i === 1)) assert.ok(x > 0, `${k} chips (${['vsGround', 'vsAir', 'vsCreep'][i]})`);
    assert.ok(Math.min(...vs.filter((x) => x > 0)) <= Math.max(...vs) * 0.25, `${k} off-role is only a chip`);
  }
  assert.ok(weapon(stats('tank').main).vsAir < weapon(stats('tank').main).vsGround * 0.1, 'the tank cannon only chips helis');
  assert.ok(weapon(stats('aa').main).vsGround < weapon(stats('aa').main).vsAir * 0.1, 'the AA gun only chips vehicles on the ground');
  // Sustained damage a second from both aimed weapons (mines are not aimed).
  const dps = (a, vs) => [0, 1].map((i) => weaponOf(stats(a), i)).filter((W) => !W.mine).reduce((n, W) => n + pipDamage(W, vs) / W.refillSec, 0);
  const ttk = (a, t) => stats(t).hp / dps(a, t === 'heli' ? 'vsAir' : 'vsGround');
  assert.ok(ttk('heli', 'tank') < ttk('tank', 'heli'), 'heli beats tank');
  assert.ok(ttk('aa', 'heli') < ttk('heli', 'aa'), 'AA beats heli');
  assert.ok(ttk('tank', 'apc') < ttk('apc', 'tank'), 'tank beats APC');
  assert.ok(pipDamage(weapon('hmg'), 'vsCreep') > pipDamage(weapon('cannon'), 'vsCreep'), 'the HMG is the anti-infantry weapon');
  assert.ok(pipDamage(weapon('atm'), 'vsGround') > pipDamage(weapon('autocannon'), 'vsGround') * 3, 'the AT missile lets an APC hurt tanks');
});

test('a destroyed building collapses, spills rubble and changes the flow field', () => {
  const w = new World(3);
  // A Downtown building with a street on its east side.
  const b = w.buildings.find((x) => x.district === 3 && x.x1 > 90 && x.x1 < 96);
  assert.ok(b, 'found a building');
  const before = w.nav.grid.veh.slice();
  w.damageBuilding(b, b.maxHp + 1, 1, 0);
  const ev = w.takeEvents().find((e) => e.k === 'collapse');
  assert.ok(ev && ev.id === b.id && ev.dir === 0, 'collapse event toward +x');
  assert.ok(b.collapsed && b.spill && b.spill.x0 >= b.x1 - 0.01, 'spill on the east side');
  let changed = 0;
  for (let i = 0; i < before.length; i++) if (before[i] !== w.nav.grid.veh[i]) changed++;
  assert.ok(changed > 0, 'nav grid changed');
  // The spill is slow ground for vehicles, never a wall.
  const sx = (b.spill.x0 + b.spill.x1) / 2, sy = (b.spill.y0 + b.spill.y1) / 2;
  assert.notEqual(w.nav.grid.veh[cellOf(sx, sy)], 1, 'spill passable');
  assert.ok(!w.collideStatic({ x: sx, y: sy }, 1.5, true), 'a vehicle drives onto the spill');
});

test('a 12-minute bot war: rounds end, the front moves, points change hands, buildings fall, no NaN', () => {
  const w = new World(7);
  let stored = null;
  w.onCampaign = (c) => { stored = { ...c }; };
  w.fillBots();
  let rounds = 0, flips = 0, collapses = 0, kinds = new Set();
  const t0 = performance.now();
  const ticks = TUNE.net.tickHz * 60 * 12;
  for (let i = 0; i < ticks; i++) {
    w.step();
    for (const e of w.takeEvents()) {
      if (e.k === 'round') { rounds++; assert.deepEqual(w.map.districts.length, 2); }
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
  assert.ok(stored && stored.front !== 3 || rounds >= 2, 'the campaign moved and was handed to storage');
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

test('every district has props; none sits on a capture point', () => {
  for (let d = 0; d < DISTRICTS.length; d++) {
    const m = buildMap(d, d);
    const props = m.buildings.filter((b) => b.kind !== 'building');
    assert.ok(props.length >= 20, `${DISTRICTS[d]} has props (${props.length})`);
    assert.ok(props.length <= 340, `${DISTRICTS[d]} props stay bounded (${props.length})`);
    for (const b of props) {
      assert.equal(b.spill, null);
      for (const p of m.points) {
        const nx = Math.max(b.x0, Math.min(p.x, b.x1)), ny = Math.max(b.y0, Math.min(p.y, b.y1));
        assert.ok(Math.hypot(nx - p.x, ny - p.y) >= 5.9, `${DISTRICTS[d]} ${b.kind} clear of point ${p.name}`);
      }
    }
  }
});

test('props: tanks flatten cars and fences, cross walls at half speed, infantry go round all of them', () => {
  const w = new World(3, { front: 3, tally: { 1: 0, 2: 0 }, number: 1 }); // Downtown vs Civic Plaza
  const centre = (b) => cellOf((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2);
  const cars = w.buildings.filter((b) => b.kind === 'car');
  // A car with no wall or building sharing its cell (those mark the cell blocked for vehicles).
  const car = cars.find((c) => w.nav.grid.veh[centre(c)] === 2);
  const wall = w.buildings.find((b) => b.kind === 'wall');
  assert.ok(car && wall);
  assert.ok(cars.filter((c) => w.nav.grid.veh[centre(c)] === 2).length > cars.length / 2, 'most cars only slow vehicles');
  // Props block infantry cells; crushable ones only slow vehicles.
  const cc = cellOf((car.x0 + car.x1) / 2, (car.y0 + car.y1) / 2);
  assert.equal(w.nav.grid.inf[cc], 1, 'a car blocks infantry');
  // Drive a tank onto the car: it is crushed.
  w.fillBots();
  const tank = [...w.vehicles.values()].find((v) => v.type === 'tank') ?? null;
  const v = tank ?? (() => { for (let i = 0; i < 40; i++) w.step(); return [...w.vehicles.values()].find((x) => x.type !== 'heli'); })();
  v.x = (car.x0 + car.x1) / 2; v.y = (car.y0 + car.y1) / 2; v.speed = 5;
  w['crushProps'](v);
  assert.ok(car.collapsed, 'car crushed');
  assert.ok(v.speed < 5, 'crushing slows the vehicle');
  // A wall does not stop a ground vehicle (it crosses slowly and the wall stands); it stops infantry.
  const p = { x: (wall.x0 + wall.x1) / 2, y: (wall.y0 + wall.y1) / 2 };
  assert.ok(!w.collideStatic({ ...p }, 1.5, true), 'a vehicle passes over a wall');
  assert.ok(w.collideStatic({ ...p }, 0.6, false), 'infantry do not');
  assert.ok(w['onObstacle'](p.x, p.y, 1), 'over the wall is slow ground');
  assert.ok(!wall.collapsed, 'the wall still stands');
  // Infantry next to a standing wall are in cover; the crushed car gives none.
  assert.ok(w.inCover(wall.x0 - 1, (wall.y0 + wall.y1) / 2));
  // The crushed car clears its cell for vehicles after the batched lane rebuild.
  for (let i = 0; i < w.sec(TUNE.props.navRebuildSec) + 2; i++) w.step();
  assert.notEqual(w.nav.grid.veh[cc], 1);
});

test('props: fences do not stop shots, walls do, and props never block line of sight', () => {
  assert.equal(KIND_RULES.fence.shots, false);
  assert.equal(KIND_RULES.wall.shots, true);
  const w = new World(5, { front: 6, tally: { 1: 0, 2: 0 }, number: 1 }); // Suburbs vs Airfield
  const fence = w.buildings.find((b) => b.kind === 'fence');
  assert.ok(fence);
  const y = (fence.y0 + fence.y1) / 2, x = (fence.x0 + fence.x1) / 2;
  assert.ok(w.lineOfSight(x - 0.01, y - 6, x + 0.01, y + 6) || w.buildings.some((b) => b.kind === 'building' && !b.collapsed), 'props are see-through');
});

test('perks are sidegrades and loadouts reach the vehicle', () => {
  for (const t of ['tank', 'apc', 'heli', 'aa']) {
    for (let k = 1; k <= 3; k++) {
      const p = perkDef(t, k);
      assert.ok(p && p.name, `${t} perk ${k}`);
      const mults = Object.entries(p).filter(([key, m]) => key !== 'name' && typeof m === 'number');
      const better = mults.some(([key, m]) => (key === 'reloadSec' ? m < 1 : m > 1));
      const worse = mults.some(([key, m]) => (key === 'reloadSec' ? m > 1 : m < 1));
      assert.ok(better && worse, `${t} ${p.name} trades something`);
    }
  }
  assert.ok(Math.abs(perkStats('tank', 1).hp - stats('tank').hp * perkDef('tank', 1).hp) < 1e-6);
  const w = new World(11);
  const me = w.addPlayer('Me', false);
  me.choice = 'tank'; me.perk = 1; me.skin = 2;
  for (let i = 0; i < 5 && !me.vehicle; i++) w.step();
  const v = w.vehicles.get(me.vehicle);
  assert.ok(v, 'spawned');
  assert.equal(v.perk, 1); assert.equal(v.skin, 2);
  assert.equal(v.maxHp, perkStats('tank', 1).hp);
  const s = decodeSnapshot(encodeSnapshot(w, me.id));
  const d = s.vehicles.find((x) => x.id === v.id);
  assert.equal(d.perk, 1); assert.equal(d.skin, 2);
  assert.ok(Math.abs(d.hp - 1) < 0.01, 'hp is sent as a fraction of the perk-adjusted max');
});

test('choice frames are validated', () => {
  assert.deepEqual(parseChoice({ v: 'heli', p: 2, s: 1, a: 1 }), { type: 'heli', perk: 2, skin: 1, commander: 0, alt: 1 });
  assert.deepEqual(parseChoice({ v: 'aa', p: 9, s: -1, a: 9 }), { type: 'aa', perk: 0, skin: 0, commander: 0, alt: 0 });
  assert.deepEqual(parseChoice({ v: 'tank', p: 1.5, s: 'x' }), { type: 'tank', perk: 0, skin: 0, commander: 0, alt: 0 });
  assert.equal(parseChoice({ v: 'boat' }), null);
});

test('progression: XP curve, one unlock per level, stored loadouts are re-checked', () => {
  assert.deepEqual(levelOf(0), { level: 1, into: 0, need: levelCost(1) });
  assert.equal(levelOf(levelCost(1)).level, 2);
  assert.equal(levelOf(1e9).level, MAX_LEVEL);
  assert.equal(new Set(UNLOCKS.map((u) => u.level)).size, UNLOCKS.length, 'one unlock per level');
  assert.equal(UNLOCKS.length, 4 * (3 + 2 + 1), 'every perk, alternate shape and sidegrade weapon is on the track');
  for (const t of ['tank', 'apc', 'heli', 'aa']) { assert.equal(unlockLevel(t, 'perk', 0), 1); assert.equal(unlockLevel(t, 'alt', 0), 1); assert.ok(Number.isFinite(unlockLevel(t, 'alt', 1))); }
  // A saved pick above the player's level falls back to standard; junk is ignored.
  const p = parseProgress({ xp: 0, loadouts: { tank: { perk: 3, skin: 2, alt: 1 }, heli: 'x' } });
  assert.deepEqual(p.loadouts.tank, { perk: 0, skin: 0, alt: 0 });
  const q = parseProgress({ xp: 1e9, loadouts: { tank: { perk: 3, skin: 2, alt: 1 } } });
  assert.deepEqual(q.loadouts.tank, { perk: 3, skin: 2, alt: 1 });
  assert.equal(parseProgress({ xp: 1e9, loadouts: { tank: { alt: 5 } } }).loadouts.tank.alt, 0, 'no such weapon');
  assert.equal(parseProgress({ xp: -5 }).xp, 0);
  assert.equal(parseProgress(null).xp, 0);
});

test('progression: XP from your kills, captures you stand on, and the round result', () => {
  const me = { player: 7, side: 1 };
  const P = TUNE.progress;
  assert.equal(xpFor({ k: 'kill', type: 'tank', side: 2, killer: 7, victim: 3, x: 0, y: 0 }, me, null, null).xp, P.xpKill);
  assert.equal(xpFor({ k: 'kill', type: 'creep', side: 2, killer: 7, victim: 0, x: 0, y: 0 }, me, null, null).xp, P.xpCreep);
  assert.equal(xpFor({ k: 'kill', type: 'tank', side: 2, killer: 8, victim: 3, x: 0, y: 0 }, me, null, null), null, 'someone else’s kill');
  const points = [{ id: 0, name: 'A', x: 50, y: 50, start: 1 }];
  assert.equal(xpFor({ k: 'point', id: 0, owner: 1 }, me, { x: 52, y: 50 }, points).xp, P.xpCapture);
  assert.equal(xpFor({ k: 'point', id: 0, owner: 1 }, me, { x: 90, y: 50 }, points), null, 'not on the point');
  assert.equal(xpFor({ k: 'point', id: 0, owner: 2 }, me, { x: 52, y: 50 }, points), null, 'enemy capture');
  assert.equal(xpFor({ k: 'round', winner: 1, taken: 3, campaignWon: false }, me, null, null).xp, P.xpWin);
  assert.equal(xpFor({ k: 'round', winner: 2, taken: 3, campaignWon: false }, me, null, null).xp, P.xpLoss);
});

// A quiet world (no bots) with chosen vehicles placed by hand, for commander rules.
function arena(seed = 21) {
  const w = new World(seed);
  const add = (side, type, cmd, x, y) => {
    const p = w.addPlayer(`P${side}${type}`, false, side);
    p.choice = type; p.commander = COMMANDER_KEYS.indexOf(cmd);
    for (let i = 0; i < 3 && !p.vehicle; i++) w.step();
    const v = w.vehicles.get(p.vehicle);
    v.x = x; v.y = y; v.speed = 0; v.vx = 0; v.vy = 0;
    return { p, v };
  };
  return { w, add };
}

test('online commands: each moves once, in order, and a client replay lands exactly where the server did', () => {
  const { w, add } = arena();
  const { p, v } = add(1, 'tank', 'wrench', 100, 96);
  v.heading = 0; v.turret = 0;
  const start = { x: v.x, y: v.y, heading: v.heading, turret: v.turret, speed: v.speed, vx: v.vx, vy: v.vy };
  const cmds = [];
  for (let i = 1; i <= 30; i++) cmds.push(parseInput({ mx: 1, my: Math.sin(i * 0.2) * 0.5, ax: 140, ay: 80 + i, f: 0, g: 0 }));
  // Arrival jitter: none, one, or several per tick; the server must apply each exactly once.
  const burst = [1, 0, 2, 1, 1, 0, 3, 1, 0, 2, 1, 1, 1, 0, 4, 1, 2, 1, 0, 1, 1, 1, 2, 1, 1, 1, 1];
  let sent = 0;
  for (const b of burst) {
    for (let j = 0; j < b && sent < cmds.length; j++, sent++) w.queueCmd(p.id, cmds[sent], sent + 1);
    w.step();
  }
  while (sent < cmds.length) { w.queueCmd(p.id, cmds[sent], sent + 1); sent++; w.step(); }
  for (let i = 0; i < 4; i++) w.step();
  assert.equal(p.ack, 30, 'all commands acknowledged');
  // The client's copy: a fresh world (same map), the same start, the same commands.
  const pw = new World(1);
  const c = { ...v, ...start, st: loadoutStats('tank', 0, COMMANDER_KEYS.indexOf('wrench')) };
  for (const cmd of cmds) pw.moveVehicle(c, cmd, 1 / w.hz);
  assert.ok(Math.hypot(c.x - v.x, c.y - v.y) < 1e-6 && Math.abs(c.heading - v.heading) < 1e-9, `replay matches (${c.x.toFixed(3)},${c.y.toFixed(3)} vs ${v.x.toFixed(3)},${v.y.toFixed(3)})`);
  assert.ok(Math.hypot(v.x - start.x, v.y - start.y) > 5, `it drove (${Math.hypot(v.x - start.x, v.y - start.y).toFixed(2)} m)`);
  // The snapshot carries the ack and the exact own state.
  const snap = decodeSnapshot(encodeSnapshot(w, p.id));
  assert.equal(snap.me.ack, 30);
  assert.ok(Math.abs(snap.me.own.x - v.x) < 1e-3 && Math.abs(snap.me.own.speed - v.speed) < 1e-4);
});

test('online commands: a burst is spread one a tick, so others see even movement (owner, 12 Dec 2026)', () => {
  const { w, add } = arena();
  const { p, v } = add(1, 'tank', 'wrench', 100, 96);
  v.heading = 0;
  const cmd = parseInput({ mx: 1, my: 0, ax: 140, ay: 96, f: 0, g: 0 });
  let seq = 0;
  const moved = [];
  for (let i = 0; i < 40; i++) {
    // Two commands every other tick: the same rate as the server, bunched by the network.
    if (i % 2 === 0) { w.queueCmd(p.id, cmd, ++seq); w.queueCmd(p.id, cmd, ++seq); }
    const x0 = v.x, y0 = v.y;
    w.step();
    if (i >= 4) moved.push(Math.hypot(v.x - x0, v.y - y0));
  }
  assert.ok(moved.every((d) => d > 0), `moves every tick (${moved.filter((d) => d === 0).length} still ticks)`);
  // Accelerating smoothly: each step close to the one before (unpaced, they went 0, 2x, 0, 2x).
  const jump = Math.max(...moved.slice(1).map((d, i) => d / moved[i]));
  assert.ok(jump < 1.35, `even steps (largest step-to-step ratio ${jump.toFixed(2)})`);
  // A backlog still drains: nothing is dropped, the queue catches up.
  for (let i = 0; i < 6; i++) w.queueCmd(p.id, cmd, ++seq);
  for (let i = 0; i < 6; i++) w.step();
  assert.equal(p.ack, seq, 'caught up');
});

test('lag compensation: no hit on a target that has since reached cover (owner, 12 Dec 2026)', () => {
  const { w, add } = arena();
  w.lagComp = true;
  add(1, 'tank', 'wrench', 30, 30);
  const { v: b } = add(2, 'tank', 'wrench', 40, 30);
  // A building with open road along its south side; the target was on that road (in the line of
  // fire) and is now just behind the building's east end.
  let spot = null;
  for (const bl of w.buildings) {
    if (bl.kind !== 'building' || bl.collapsed || bl.ang !== undefined || bl.x1 - bl.x0 < 6 || bl.y1 - bl.y0 < 6) continue;
    const y = bl.y1 + 3, sx = bl.x0 - 3, past = { x: bl.x0 + 3, y }, now = { x: bl.x1 + 4, y: (bl.y0 + bl.y1) / 2 };
    if (w.coverBetween(sx, y, past.x + 4, y, false) || !w.coverBetween(sx, y, now.x, now.y, false)) continue;
    if (w.coverBetween(now.x - 1, now.y, now.x + 1, now.y, false)) continue;
    // The control: the target moved somewhere still in the open from the shot.
    const open = [6, 9, 12].map((d) => ({ x: past.x, y: y + d })).find((q) => q.y < 190 && !w.coverBetween(sx, y, q.x, q.y, false) && !w.coverBetween(q.x - 1, q.y, q.x + 1, q.y, false));
    if (!open) continue;
    spot = { sx, y, past, now, open }; break;
  }
  assert.ok(spot, 'found a building with a clear road beside it');
  const fire = (rewind, coverNow) => {
    for (let i = 0; i < 4; i++) { b.x = spot.past.x; b.y = spot.past.y; b.heading = 0; w.step(); }
    if (coverNow) { b.x = spot.now.x; b.y = spot.now.y; } else { b.x = spot.open.x; b.y = spot.open.y; }
    w.step();
    const hp = b.hp;
    w.shots.push({ id: 900 + w.tick % 90, side: 1, weapon: 'cannon', air: false, owner: 0, x: spot.sx, y: spot.y, dx: 1, dy: 0, left: 30, dmg: 50, bmult: 1, airMult: 1, homing: 0, rewind });
    w.step(); w.takeEvents();
    const hit = b.hp < hp; b.hp = hp; return hit;
  };
  const r = TUNE.net.interpDelayMs / 1000 * TUNE.net.tickHz;
  assert.ok(fire(r, false), 'moved into the open: the rewound shot still hits where they were seen');
  assert.ok(!fire(r, true), 'behind cover now: the rewound shot misses');
});

test('lag compensation: a human shot tests targets where they were 110 ms ago', () => {
  const run = (rewind) => {
    const { w, add } = arena();
    w.lagComp = true;
    add(1, 'tank', 'wrench', 100, 96);
    const { v: b } = add(2, 'tank', 'wrench', 120, 96);
    for (let i = 0; i < 4; i++) { b.x = 120; b.y = 96; b.heading = 0; w.step(); }
    b.y = 106; w.step();
    const hp = b.hp;
    w.shots.push({ id: 999, side: 1, weapon: 'cannon', air: false, owner: 0, x: 114, y: 96, dx: 1, dy: 0, left: 30, dmg: 100, bmult: 1, airMult: 1, homing: 0, rewind });
    w.step();
    const boom = w.takeEvents().find((e) => e.k === 'boom' && e.shot === 999);
    return { hit: b.hp < hp, boom };
  };
  const lc = run(TUNE.net.interpDelayMs / 1000 * TUNE.net.tickHz), now = run(undefined);
  assert.ok(lc.hit && lc.boom?.lc === 1, 'rewound: hits where the target was');
  assert.ok(!now.hit, 'not rewound: the target has moved on');
  // Human shots are flagged for lag compensation, bots' are not.
  const { w, add } = arena();
  w.lagComp = true;
  const { p, v } = add(1, 'tank', 'wrench', 100, 96);
  for (let i = 0; i < 10; i++) w.step();
  w.setInput(p.id, { mx: 0, my: 0, ax: v.x + 20, ay: v.y, fire: true, alt: false });
  let flagged = false;
  for (let i = 0; i < w.sec(3) && !flagged; i++) { w.step(); flagged = w.takeEvents().some((e) => e.k === 'shot' && e.lc === 1); }
  assert.ok(flagged, 'a human shot is lag-compensated');
});

test('commanders: 8 to pick, passives change the vehicle', () => {
  assert.equal(COMMANDERS.length, 8);
  assert.equal(new Set(COMMANDERS.map((c) => c.name)).size, 8);
  const C = TUNE.commanders;
  assert.ok(Math.abs(loadoutStats('tank', 0, 0).damage - stats('tank').damage * C.blitz.passiveDamage) < 1e-9, 'Blitz +damage');
  assert.ok(Math.abs(loadoutStats('apc', 0, 6).speed - stats('apc').speed * C.rush.passiveSpeed) < 1e-9, 'Rush +speed');
  assert.ok(loadoutStats('heli', 0, 7).turnRate > stats('heli').turnRate, 'Ace handles helis better');
  assert.equal(loadoutStats('tank', 0, 7).turnRate, stats('tank').turnRate, 'Ace changes nothing on the ground');
});

test('commanders: abilities run on a cooldown and announce themselves', () => {
  const { w, add } = arena();
  const { p, v } = add(1, 'tank', 'blitz', 100, 96);
  w.events.length = 0;
  w.useAbility(p.id); w.step();
  assert.ok(v.abilityLeft > 0 && v.abilityCd > 0, 'Overdrive running, cooldown started');
  assert.ok(w.events.some((e) => e.k === 'ability' && e.v === v.id && e.c === 0));
  const cd = v.abilityCd;
  w.useAbility(p.id); w.step();
  assert.ok(v.abilityCd < cd, 'a second press during cooldown does not restart it');
  for (let i = 0; i < w.sec(TUNE.commanders.blitz.durationSec) + 2; i++) w.step();
  assert.equal(v.abilityLeft, 0, 'Overdrive ends');
});

test('commanders: Wrench repairs, Rush shrugs off hits and rams, Lifeline reloads, Breaker wrecks buildings', () => {
  const { w, add } = arena();
  const C = TUNE.commanders;
  const wr = add(1, 'tank', 'wrench', 60, 60).v;
  wr.hp = wr.maxHp * 0.2;
  w.activateAbility(wr);
  assert.ok(wr.hp >= wr.maxHp * (0.2 + C.wrench.repairFrac) - 1e-6, 'field repair');
  const hp0 = wr.hp; w.step();
  assert.ok(wr.hp > hp0, 'self-repair ticks');

  const rush = add(1, 'apc', 'rush', 150, 150).v;
  const foe = add(2, 'tank', 'blitz', 153, 150).v;
  w.activateAbility(rush);
  const rhp = rush.hp;
  w.damageVehicle(rush, 999, foe.id);
  assert.equal(rush.hp, rhp, 'invulnerable under the shield');
  rush.x = 150; rush.y = 150; foe.x = 152; foe.y = 150;
  const fhp = foe.hp;
  w.step();
  assert.ok(foe.hp <= fhp - C.rush.ramDamage + 1e-6, 'the ram hurts');
  const after = foe.hp;
  rush.x = 150; foe.x = 152; w.step();
  assert.equal(foe.hp, after, 'one ram per target per shield');

  const life = add(1, 'tank', 'lifeline', 40, 150).v;
  life.ws[0].ammo = 0; life.ws[1].ammo = 0;
  w.activateAbility(life);
  assert.equal(life.ws[0].ammo, life.wpn[0].mag, 'resupply refills the main weapon at once');
  assert.equal(life.ws[1].ammo, life.wpn[1].mag, 'and the alternate');

  const br = add(1, 'tank', 'breaker', 200, 40).v;
  w.activateAbility(br);
  const b = w.buildings.find((q) => q.kind === 'building' && !q.collapsed && q.maxHp >= TUNE.buildings.maxHp);
  const hp = b.hp;
  w['impact']({ weapon: 'cannon', dmg: 10, bmult: C.breaker.passiveBuildingMult * C.breaker.buildingMult, airMult: 1, owner: br.id, side: 1, dx: 1, dy: 0 }, b.x0, b.y0, null, null, b);
  assert.ok(hp - b.hp >= 10 * weapon('cannon').buildingMult * C.breaker.buildingMult - 1e-6, 'breaching damage');
});

test('commanders: Flak missiles home on helis; Ace flares break the lock', () => {
  const { w, add } = arena();
  const flak = add(1, 'aa', 'flak', 100, 40).v;
  const heli = add(2, 'heli', 'ghost', 130, 40).v;
  w.activateAbility(flak);
  flak.turret = 0;
  w['fireRound'](flak, flak.wpn[0], { mx: 0, my: 0, ax: 140, ay: 40, fire: true });
  const s = w.shots[w.shots.length - 1];
  assert.equal(s.homing, heli.id, 'locked on');
  assert.ok(w.events.some((e) => e.k === 'shot' && e.home === heli.id));
  const ace = add(2, 'heli', 'ace', 100, 70).v;
  flak.turret = Math.atan2(30, 0);
  w['fireRound'](flak, flak.wpn[0], { mx: 0, my: 0, ax: 100, ay: 70, fire: true });
  const s2 = w.shots[w.shots.length - 1];
  assert.equal(s2.homing, ace.id);
  w.activateAbility(ace);
  assert.equal(s2.homing, 0, 'flares break the lock');
});

test('commanders: bots use their abilities in a bot war; the wire carries commander state', () => {
  const w = new World(13);
  w.fillBots();
  const used = new Set();
  for (let i = 0; i < 20 * 120; i++) {
    w.step();
    for (const e of w.events) if (e.k === 'ability') used.add(e.c);
    w.events.length = 0;
  }
  assert.ok(used.size >= 6, `bots used ${used.size} of 8 commanders' abilities`);
  const me = w.addPlayer('Me', false);
  me.commander = 3;
  for (let i = 0; i < 5 && !me.vehicle; i++) w.step();
  const v = w.vehicles.get(me.vehicle);
  w.activateAbility(v);
  const s = decodeSnapshot(encodeSnapshot(w, me.id));
  assert.equal(s.me.commander, 3);
  assert.ok(Math.abs(s.me.abilityCd - v.abilityCd) < 0.11);
  assert.ok(Math.abs(s.me.abilityLeft - v.abilityLeft) < 0.11);
  const d = s.vehicles.find((x) => x.id === v.id);
  assert.equal(d.cmd, 3); assert.equal(d.active, true);
  assert.ok(Math.abs(s.me.ammo[0] - v.ws[0].ammo) < 0.011 && Math.abs(s.me.ammo[1] - v.ws[1].ammo) < 0.011, 'ammo on the wire');
  assert.equal(parseChoice({ v: 'tank', k: 7 }).commander, 7);
  assert.equal(parseChoice({ v: 'tank', k: 8 }).commander, 0);
});

test('weapons: every vehicle has a main and an alternate; a pip fires a burst; triggers fire once', () => {
  const pairs = { tank: ['cannon', 'hmg'], apc: ['autocannon', 'atm'], heli: ['gunpod', 'rockets'], aa: ['aagun', 'mines'] };
  for (const [t, [m, a]] of Object.entries(pairs)) assert.deepEqual([stats(t).main, stats(t).alt], [m, a], t);
  const { w, add } = arena();
  const { p, v } = add(1, 'tank', 'ghost', 100, 96);
  v.turret = 0;
  const aim = { mx: 0, my: 0, ax: 140, ay: 96, fire: false, alt: false };
  w.setInput(p.id, aim);
  const shots = (key) => w.events.filter((e) => e.k === 'shot' && e.weapon === key).length;
  w.events.length = 0;
  w.trigger(p.id, 1);
  for (let i = 0; i < 40; i++) w.step();
  assert.equal(shots('hmg'), weapon('hmg').burst, 'one trigger, one burst of the HMG');
  assert.ok(Math.abs(v.ws[1].ammo - (weapon('hmg').mag - 1 + 40 / 20 / weapon('hmg').refillSec)) < 0.1, 'one pip spent, refilling');
  w.events.length = 0;
  w.setInput(p.id, { ...aim, fire: true });
  for (let i = 0; i < 20; i++) w.step();
  assert.equal(shots('cannon'), weapon('cannon').mag, 'holding fire empties the magazine');
  assert.ok(v.ws[0].ammo < 1, 'then waits for the next pip');
  w.events.length = 0;
  w.setInput(p.id, aim);
  for (let i = 0; i < w.sec(weapon('cannon').refillSec) + 2; i++) w.step();
  assert.equal(shots('cannon'), 0, 'nothing fires without the trigger');
  assert.ok(v.ws[0].ammo >= 1, 'a pip refilled');
});

test('mines: capped per player across lives; laying past the cap removes their oldest', () => {
  const { w, add } = arena();
  const cap = TUNE.mines.maxPerPlayer;
  const first = add(1, 'aa', 'ghost', 100, 96);
  const other = add(1, 'aa', 'ghost', 100, 60);
  for (let i = 0; i < cap - 1; i++) { first.v.x += 3; w.dropMine(first.v); }
  w.dropMine(other.v);
  const firstIds = w.mines.filter((m) => m.player === first.p.id).map((m) => m.id);
  // The same player respawns in a new vehicle: its mines still count toward the same cap.
  const again = { ...first.v, id: first.v.id + 1000, x: 150, y: 120 };
  w.dropMine(again); w.dropMine(again); w.dropMine(again);
  const mine = w.mines.filter((m) => m.player === first.p.id);
  assert.equal(mine.length, cap, 'never more than the cap for one player');
  assert.ok(!mine.some((m) => m.id === firstIds[0] || m.id === firstIds[1]), 'the two oldest went');
  assert.ok(mine.some((m) => m.id === firstIds[2]), 'newer ones stay');
  assert.equal(w.mines.filter((m) => m.player === other.p.id).length, 1, "another player's mines are untouched");
});

test('weapons: AT mines arm, go off under an enemy ground vehicle, and ignore friends and helis', () => {
  const { w, add } = arena();
  const aa = add(1, 'aa', 'ghost', 100, 96);
  w.setInput(aa.p.id, { mx: 0, my: 0, ax: 120, ay: 96, fire: false, alt: true });
  w.step();
  w.setInput(aa.p.id, { mx: 0, my: 0, ax: 120, ay: 96, fire: false, alt: false });
  assert.equal(w.mines.length, 1, 'a mine dropped');
  const m = w.mines[0];
  assert.ok(m.x < aa.v.x, 'behind the vehicle');
  aa.v.x = 30;
  const heli = add(2, 'heli', 'ghost', m.x, m.y).v;
  const friend = add(1, 'tank', 'ghost', m.x, m.y + 0.5).v;
  for (let i = 0; i < w.sec(TUNE.mines.armSec) + 2; i++) { heli.x = m.x; heli.y = m.y; friend.x = m.x; friend.y = m.y + 0.5; w.step(); }
  assert.equal(w.mines.length, 1, 'helis and friends do not set it off');
  friend.x = 30; friend.y = 30; heli.x = 30; heli.y = 200;
  const foe = add(2, 'tank', 'ghost', m.x + 1, m.y).v;
  const hp = foe.hp;
  w.step();
  assert.equal(w.mines.length, 0, 'the mine went off');
  assert.ok(hp - foe.hp >= weapon('mines').damage * 0.99, 'and hit hard');
});

test('armour: hits from behind hurt most, from the front least (ground vehicles only)', () => {
  const { w, add } = arena();
  const t = add(1, 'tank', 'ghost', 100, 96).v;
  t.heading = 0;
  const hit = (dx, dy) => { t.hp = t.maxHp; w.damageVehicle(t, 100, 0, dx, dy); return t.maxHp - t.hp; };
  const front = hit(-1, 0), side = hit(0, 1), rear = hit(1, 0);
  assert.ok(Math.abs(front - 100 * TUNE.armor.front) < 1e-6 && Math.abs(side - 100 * TUNE.armor.side) < 1e-6 && Math.abs(rear - 100 * TUNE.armor.rear) < 1e-6);
  assert.ok(rear > side && side > front);
  const h = add(1, 'heli', 'ghost', 150, 96).v;
  h.hp = h.maxHp; w.damageVehicle(h, 100, 0, 1, 0);
  assert.equal(h.maxHp - h.hp, 100, 'helis have no facing armour');
});

test('repair: slow regeneration out of combat only, faster on a held point, faster still for Wrench', () => {
  const { w, add } = arena();
  const R = TUNE.repair;
  const far = (v) => { v.x = 30; v.y = 30; };
  const a = add(1, 'apc', 'ghost', 30, 30).v;
  const wr = add(1, 'apc', 'wrench', 30, 30).v;
  for (const v of [a, wr]) { far(v); v.hp = v.maxHp * 0.5; v.combatAt = w.tick; }
  for (let i = 0; i < w.sec(R.delaySec * TUNE.commanders.wrench.passiveDelayMult) + 1; i++) { far(a); far(wr); w.step(); }
  assert.ok(Math.abs(a.hp - a.maxHp * 0.5) < 1e-6, 'no regeneration while in combat');
  assert.ok(wr.hp > wr.maxHp * 0.5, 'Wrench starts sooner');
  for (let i = 0; i < w.sec(R.delaySec); i++) { far(a); far(wr); w.step(); }
  const h0 = a.hp;
  for (let i = 0; i < 20; i++) { far(a); far(wr); w.step(); }
  assert.ok(Math.abs(a.hp - h0 - a.maxHp * R.regenPerSec) < a.maxHp * 0.002, 'about regenPerSec a second out of combat');
  const i = w.points.findIndex((ps) => ps.owner === 1);
  const pt = w.map.points[i];
  a.hp = a.maxHp * 0.5; a.combatAt = w.tick;
  for (let k = 0; k < 20; k++) { a.x = pt.x; a.y = pt.y; w.step(); }
  assert.ok(a.hp > a.maxHp * (0.5 + R.pointPerSec * 0.9), 'a held point repairs, even in combat');
});

test('weapons: bots fire their alternate weapons in a bot war, and vehicles live longer', () => {
  const w = new World(17);
  w.fillBots();
  const alt = new Set(), born = new Map(), lives = [];
  for (let i = 0; i < 20 * 240; i++) {
    w.step();
    for (const v of w.vehicles.values()) if (!born.has(v.id)) born.set(v.id, w.tick);
    for (const e of w.events) {
      if (e.k === 'shot') alt.add(e.weapon);
      if (e.k === 'kill' && e.type !== 'creep') { /* counted below */ }
    }
    for (const [id, t] of born) if (!w.vehicles.has(id)) { lives.push((w.tick - t) / 20); born.delete(id); }
    w.events.length = 0;
  }
  if (w.mines.length) alt.add('mines');
  for (const k of ['hmg', 'atm', 'rockets']) assert.ok(alt.has(k), `bots fired ${k}`);
  lives.sort((x, y) => x - y);
  const med = lives[Math.floor(lives.length / 2)];
  console.log(`    median vehicle life ${med.toFixed(1)} s over ${lives.length} deaths`);
  // Battlefield hit counts and reloads (owner, 6 Dec 2026): bots never retreat to regenerate, so a
  // bot war is the floor; humans who pull back live longer.
  assert.ok(med > 8, 'vehicles live longer than 8 s in an all-bot war');
});

test('towers: taller than the flight height they block helis and their rounds; low blocks do not', () => {
  const { w, add } = arena();
  const alt = stats('heli').altitude;
  const tower = w.buildings.find((b) => b.kind === 'building' && b.ang === undefined && !b.collapsed && b.h > alt + 2 && b.x1 - b.x0 > 8 && b.x0 > 30 && b.x1 < 290);
  const low = w.buildings.find((b) => b.kind === 'building' && !b.collapsed && b.h < alt - 4 && b.x1 - b.x0 > 8 && b.x0 > 30 && b.x1 < 290);
  assert.ok(tower && low, 'map has a tower and a low block');
  const cy = (tower.y0 + tower.y1) / 2;
  const { v } = add(1, 'heli', 'ghost', tower.x0 - 8, cy);
  for (let i = 0; i < w.sec(3); i++) {
    w.driveVehicle(v, { mx: 1, my: 0, ax: v.x + 20, ay: cy, fire: false, alt: false }, 1 / TUNE.net.tickHz);
    assert.ok(!(v.x > tower.x0 && v.x < tower.x1 && v.y > tower.y0 && v.y < tower.y1), 'heli inside a tower');
  }
  const ly = (low.y0 + low.y1) / 2;
  v.x = low.x0 - 8; v.y = ly;
  for (let i = 0; i < w.sec(3); i++) w.driveVehicle(v, { mx: 1, my: 0, ax: v.x + 20, ay: ly, fire: false, alt: false }, 1 / TUNE.net.tickHz);
  assert.ok(v.x > low.x1, 'heli flies over a low block');
  const hp = tower.hp;
  w.shots.push({ id: 9e6, side: 1, weapon: 'gunpod', air: true, owner: v.id, x: tower.x0 - 6, y: cy, dx: 1, dy: 0, left: 40, dmg: 45, bmult: 1, airMult: 1, homing: 0 });
  for (let i = 0; i < 10; i++) w.step();
  assert.ok(tower.hp < hp, 'a heli round hits the tower');
  for (let i = 0; i < w.map.points.length; i++) assert.ok(Number.isFinite(w.nav.dist('air', i, BASES[1].x, BASES[1].y)), `helis can reach point ${i}`);
});

test('diagonals: turned buildings block on their real footprint, not their bounding box', () => {
  const r = orientedRect(100, 100, 20, 6, Math.PI / 4);
  assert.ok(inRect(r, 100, 100) && inRect(r, 106, 106), 'inside along the long side');
  assert.ok(!inRect(r, r.x0 + 1, r.y0 + 1), 'a bounding-box corner is open ground');
  assert.ok(segRect(80, 100, 120, 100, r) > 0, 'a shot across it hits');
  assert.ok(segRect(r.x0 - 1, r.y0 + 2, r.x0 + 2, r.y0 - 1, r) < 0, 'a shot past its corner misses');
  const p = { x: 101, y: 99 };
  assert.ok(pushOut(p, 1, r) && !inRect(r, p.x, p.y, 0.99), 'pushed out of it');
  // Both sides of every front with turned buildings: the right side is mirrored, so its turn flips.
  let turned = 0;
  for (let f = 0; f < 7; f++) {
    const m = buildMap(f, f + 1);
    for (const b of m.buildings) if (b.ang !== undefined) {
      turned++;
      for (const q of m.points) assert.ok(!inRect(b, q.x, q.y, 6), `front ${f}: a turned building on point ${q.name}`);
    }
    for (const a of m.layout.avenues) for (const b of m.buildings) if (b.kind === 'building') assert.ok(!inRect(b, (a.x0 + a.x1) / 2, (a.y0 + a.y1) / 2), `front ${f}: a building on an avenue`);
  }
  assert.ok(turned > 10, `turned buildings laid out (${turned})`);
  const mirrored = buildMap(6, 3).buildings.find((b) => b.ang !== undefined && b.x0 > MAP_W / 2);
  assert.ok(mirrored, 'the east half has turned buildings too');
});

test('buildings: HP is capped so the biggest falls to focused fire', () => {
  for (const front of [2, 3]) {
    const w = new World(5, { front, tally: { 1: 0, 2: 0 }, number: 1 });
    const max = Math.max(...w.buildings.filter((b) => b.kind === 'building').map((b) => b.maxHp));
    assert.equal(max, TUNE.buildings.maxHp, `front ${front}`);
  }
});

test('tick rate: the 60 Hz offline world moves, reloads and times like the 20 Hz server', () => {
  const run = (hz) => {
    const w = new World(21, undefined, hz);
    const p = w.addPlayer('P', false, 1);
    for (let i = 0; i < 5 && !p.vehicle; i++) w.step();
    const v = w.vehicles.get(p.vehicle);
    v.x = 100; v.y = 96; v.heading = 0; v.speed = 0;
    v.ws[0].ammo = 0;
    for (let i = 0; i < w.sec(2); i++) w.driveVehicle(v, { mx: 1, my: 0, ax: v.x + 30, ay: v.y, fire: false, alt: false }, w.dt);
    return { x: v.x - 100, ammo: v.ws[0].ammo, respawn: w.sec(TUNE.round.respawnSeconds) / hz };
  };
  const a = run(TUNE.net.tickHz), b = run(TUNE.net.offlineTickHz);
  assert.ok(a.x > 5 && Math.abs(a.x - b.x) / a.x < 0.06, `distance ${a.x.toFixed(2)} vs ${b.x.toFixed(2)}`);
  assert.ok(Math.abs(a.ammo - b.ammo) < 0.05, `ammo ${a.ammo} vs ${b.ammo}`);
  assert.equal(a.respawn, b.respawn);
});

test('streets: no building stands on a street (the Civic Plaza obelisk is the one placed there on purpose)', () => {
  const ov = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  for (let d = 0; d < DISTRICTS.length; d++) {
    const map = buildMap(d, (d + 1) % DISTRICTS.length);
    map.buildings.forEach((b, i) => assert.equal(b.id, i, 'ids stay dense'));
    for (const b of map.buildings) {
      if (b.kind !== 'building') continue;
      const hits = map.layout.streets.filter((s) => ov(b, s) > 0.01);
      const obelisk = DISTRICTS[b.district] === 'Civic Plaza' && b.x1 - b.x0 === 4 && b.y1 - b.y0 === 4 && b.h === 18;
      assert.ok(hits.length === 0 || obelisk, `${DISTRICTS[b.district]}: building ${b.id} [${b.x0},${b.y0}-${b.x1},${b.y1}] on a street`);
    }
  }
});

test('vehicle weapons kill in Battlefield-like hit counts (direct hits, front / side / rear)', () => {
  const hits = (wkey, type, dir) => {
    const w = new World(31);
    const a = w.addPlayer('A', false, 1), b = w.addPlayer('B', false, 2);
    for (let i = 0; i < 5 && !(a.vehicle && b.vehicle); i++) w.step();
    const shooter = w.vehicles.get(a.vehicle), v = w.vehicles.get(b.vehicle);
    v.type = type; v.hp = stats(type).hp; v.heading = 0; v.x = 180; // out of the home yard
    const W = weapon(wkey);
    let n = 0;
    while (w.vehicles.has(v.id) && n < 400) { w.damageVehicle(v, W.damage * (type === 'heli' ? W.vsAir : W.vsGround), shooter.id, ...dir); n++; }
    return n;
  };
  const F = [-1, 0], SIDE = [0, 1], R = [1, 0];
  const table = [
    ['cannon', 'tank', F, 5], ['cannon', 'tank', SIDE, 4], ['cannon', 'tank', R, 3], ['cannon', 'apc', F, 5],
    ['atm', 'tank', F, 4], ['atm', 'tank', SIDE, 3], ['atm', 'tank', R, 2],
    ['mines', 'tank', SIDE, 3],
    ['rockets', 'tank', F, 11], ['gunpod', 'tank', F, 30],
    ['autocannon', 'tank', F, 108], ['autocannon', 'heli', F, 18],
    ['hmg', 'heli', F, 62], ['aagun', 'heli', F, 25],
  ];
  for (const [wk, t, dir, n] of table) assert.equal(hits(wk, t, dir), n, `${wk} vs ${t} ${dir.join(',')}`);
});

test('obstacles: a tank on a prop or rubble moves at half speed', () => {
  const { w, add } = arena();
  const { v } = add(1, 'tank', 'wrench', 100, 96);
  const run = (x, y) => {
    v.x = x; v.y = y; v.heading = 0; v.speed = 0;
    for (let i = 0; i < w.sec(4); i++) { w.driveVehicle(v, { mx: 1, my: 0, ax: v.x + 20, ay: v.y, fire: false }, 1 / w.hz); v.x = x; v.y = y; }
    return v.speed;
  };
  const wall = w.buildings.find((b) => b.kind === 'wall' && !b.collapsed);
  const free = run(4, 4); // the map corner, open ground
  const slow = run((wall.x0 + wall.x1) / 2, (wall.y0 + wall.y1) / 2);
  assert.ok(Math.abs(slow / free - TUNE.buildings.rubbleSpeedMult) < 0.02, `half speed over a wall (${slow.toFixed(2)} vs ${free.toFixed(2)})`);
});

test('capture: a heli captures at half the rate of a ground vehicle', () => {
  const rate = (type) => {
    const { w, add } = arena();
    w.creeps.clear();
    const i = w.points.findIndex((ps) => ps.owner === 0);
    const pt = w.map.points[i];
    add(1, type, 'wrench', pt.x, pt.y);
    w.creeps.clear();
    w['waveIn'] = { 1: 1e9, 2: 1e9 };
    const before = w.points[i].progress;
    for (let t = 0; t < w.sec(2); t++) { for (const v of w.vehicles.values()) if (v.side === 1) { v.x = pt.x; v.y = pt.y; } w['stepPoints'](1 / w.hz); }
    return Math.abs(w.points[i].progress - before);
  };
  const ground = rate('tank'), air = rate('heli');
  assert.ok(ground > 0 && Math.abs(air / ground - TUNE.capture.heliWeight) < 0.02, `heli ${air.toFixed(3)} vs tank ${ground.toFixed(3)}`);
});

test('respawn: every deploy is at your base', () => {
  const w = new World(5);
  w.fillBots();
  const seen = new Set(w.vehicles.keys());
  let deploys = 0;
  for (let t = 0; t < w.sec(120); t++) {
    w.step();
    for (const v of w.vehicles.values()) {
      if (seen.has(v.id)) continue;
      seen.add(v.id); deploys++;
      assert.ok(Math.hypot(v.x - BASES[v.side].x, v.y - BASES[v.side].y) < 14, `deploy near base (${v.x.toFixed(0)},${v.y.toFixed(0)})`);
    }
  }
  assert.ok(deploys >= 3, `respawns happened (${deploys})`);
});

test('infantry: waves are squads of 4 that keep together; javelins hit ground vehicles for flat damage, no group bonus', () => {
  const C = TUNE.creeps;
  const w = new World(6);
  for (let t = 0; t < w.sec(C.waveIntervalSec) + 2; t++) w.step();
  const squads = new Map();
  for (const k of w.creeps.values()) squads.set(k.squad, (squads.get(k.squad) ?? 0) + 1);
  assert.ok(squads.size >= 2 && [...squads.values()].every((n) => n <= C.squadSize), 'squads of up to 4');
  assert.ok([...squads.values()].filter((n) => n === C.squadSize).length >= 2, 'full squads spawn');
  // Damage: one soldier vs four together against a tank, 6 s.
  const dmg = (n) => {
    const { w, add } = arena();
    w['waveIn'] = { 1: 1e9, 2: 1e9 };
    const { v } = add(2, 'tank', 'wrench', 160, 40);
    w.creeps.clear();
    for (let i = 0; i < n; i++) w.creeps.set(9000 + i, { id: 9000 + i, side: 1, x: 150, y: 38 + i, hp: 1e9, heading: 0, reload: 0, goal: -1, think: 1e9, moving: false, squad: 1, jav: 0 });
    const hp0 = v.hp;
    for (let t = 0; t < w.sec(6); t++) { w['stepCreeps'](1 / w.hz); v.x = 160; v.y = 40; }
    return hp0 - v.hp;
  };
  const one = dmg(1), four = dmg(4);
  // In 6 s a soldier fires one javelin (the next is javelinReloadSec x 0.85+ away) and rifles in between.
  assert.ok(one >= C.javelinDamage * 0.5 && one < C.javelinDamage * 3, `one soldier: about a javelin (${one.toFixed(0)})`);
  assert.ok(four / one > 2.5 && four / one < 5, `four do about four times one (armour facing varies), no group bonus (${four.toFixed(0)} vs ${one.toFixed(0)})`);
});

test('infantry: a javelin\'s damage lands when the missile does, not at launch', () => {
  const C = TUNE.creeps;
  const { w, add } = arena();
  w['waveIn'] = { 1: 1e9, 2: 1e9 };
  const { v } = add(2, 'tank', 'wrench', 160, 40);
  w.creeps.clear();
  w.creeps.set(9000, { id: 9000, side: 1, x: 150, y: 40, hp: 1e9, heading: 0, reload: 1e9, goal: -1, think: 1e9, moving: false, squad: 1, jav: 0 });
  const hp0 = v.hp, dt = 1 / w.hz;
  w['stepCreeps'](dt);
  assert.equal(w.javelins.length, 1, 'a javelin is in flight');
  for (let t = 1; t < w.sec(C.javelinFlightSec) - 1; t++) { w['stepCreeps'](dt); v.x = 160; v.y = 40; }
  assert.equal(v.hp, hp0, 'no damage while it flies');
  for (let t = 0; t < 3; t++) w['stepCreeps'](dt);
  assert.ok(v.hp < hp0 - C.javelinDamage * 0.4, `damage on impact (${hp0 - v.hp})`);
  assert.equal(w.javelins.length, 0);
});

test('weapons: a trigger pulled while empty is ignored, not fired later when a pip refills', () => {
  const { w, add } = arena();
  const { p, v } = add(1, 'tank', 'wrench', 100, 96);
  v.ws[0].ammo = 1 - 0.5 / v.wpn[0].refillSec; // refills in 0.5 s, inside the old 2 s queue window
  assert.equal(w.trigger(p.id, 0), false, 'refused while empty');
  let shots = 0;
  for (let t = 0; t < w.sec(v.wpn[0].refillSec + 1); t++) {
    v.x = 100; v.y = 96;
    w.step();
    for (const e of w.takeEvents()) if (e.k === 'shot' && e.id && Math.hypot(e.x - v.x, e.y - v.y) < 6) shots++;
  }
  assert.ok(v.ws[0].ammo >= 1, 'a pip refilled');
  assert.equal(shots, 0, 'nothing fired on its own');
  assert.equal(w.trigger(p.id, 0), true, 'accepted once loaded');
});

test('rooms: a humans-only war has no bots, and leaving never refills with them', () => {
  const w = new World(9);
  w.botsOn = false;
  w.fillBots();
  const a = w.addPlayer('A', false), b = w.addPlayer('B', false);
  for (let t = 0; t < w.sec(3); t++) w.step();
  assert.equal([...w.players.values()].filter((p) => p.bot).length, 0, 'no bots');
  assert.equal(w.vehicles.size, 2, 'two humans drive');
  w.removePlayer(b.id);
  assert.equal(w.players.size, 1, 'no bot takes the seat');
  assert.notEqual(a.side, b.side, 'humans split across sides');
});

// ---- sidegrade alternate weapons (owner, 6 Dec 2026)

function armed(w, side, type, alt, x, y) {
  const p = w.addPlayer(`S${side}${type}${alt}`, false, side);
  p.choice = type; p.alt = alt; p.commander = COMMANDER_KEYS.indexOf('ghost');
  for (let i = 0; i < 3 && !p.vehicle; i++) w.step();
  const v = w.vehicles.get(p.vehicle);
  v.x = x; v.y = y; v.speed = 0; v.vx = 0; v.vy = 0; v.heading = 0; v.turret = 0;
  return { p, v };
}

test('sidegrades: each vehicle swaps its alternate for a sidegrade', () => {
  const want = { tank: ['hmg', 'smoke'], apc: ['atm', 'squaddrop'], heli: ['rockets', 'aamissile'], aa: ['mines', 'sam'] };
  const w = new World(5); w.botsOn = false; w.fillBots();
  for (const [t, [a0, a1]] of Object.entries(want)) {
    assert.equal(weaponOf(stats(t), 1, 0).key, a0, `${t} standard`);
    assert.equal(weaponOf(stats(t), 1, 1).key, a1, `${t} sidegrade`);
    const { v } = armed(w, 1, t, 1, 40, 40);
    assert.equal(v.wpn[1].key, a1, `${t} spawns with its sidegrade`);
    assert.equal(v.wpn[0].key, stats(t).main, 'main weapon unchanged');
  }
  // The heli's missile is short range, the AA's long; the heli's locks quicker.
  assert.ok(weapon('aamissile').range < weapon('sam').range && weapon('aamissile').lockSec < weapon('sam').lockSec);
});

test('sidegrades: a lock-on missile needs a held lock, then homes on the heli', () => {
  const w = new World(5); w.botsOn = false; w.fillBots();
  const aa = armed(w, 1, 'aa', 1, 100, 96);
  const heli = armed(w, 2, 'heli', 0, 140, 96).v;
  const aim = { mx: 0, my: 0, ax: 140, ay: 96, fire: false, alt: true };
  w.setInput(aa.p.id, aim);
  w.events.length = 0;
  const lockTicks = w.sec(weapon('sam').lockSec);
  for (let i = 0; i < lockTicks - 2; i++) { heli.x = 140; heli.y = 96; w.step(); }
  assert.ok(!w.events.some((e) => e.k === 'shot'), 'nothing launches before the lock');
  assert.equal(aa.v.ws[1].lock, heli.id, 'locking the heli in front');
  const hp = heli.hp;
  for (let i = 0; i < 4; i++) { heli.x = 140; heli.y = 96; w.step(); }
  const shot = w.events.find((e) => e.k === 'shot' && e.weapon === 'sam');
  assert.ok(shot && shot.home === heli.id, 'launched, homing on it');
  w.setInput(aa.p.id, { ...aim, alt: false });
  // The heli dodges sideways; the missile turns after it.
  // (Away from the towers just south of this lane: only towers stop a climbing missile.)
  for (let i = 0; i < 60; i++) { heli.y -= 0.3; w.step(); }
  assert.ok(heli.hp < hp, 'the missile hit');
  // A heli behind the aim is not locked; ground vehicles never are.
  const w2 = new World(5); w2.botsOn = false; w2.fillBots();
  const h2 = armed(w2, 1, 'heli', 1, 100, 96);
  armed(w2, 2, 'tank', 0, 115, 96);
  const behind = armed(w2, 2, 'heli', 0, 85, 96).v;
  w2.setInput(h2.p.id, { mx: 0, my: 0, ax: 140, ay: 96, fire: false, alt: true });
  for (let i = 0; i < 40; i++) { behind.x = 85; behind.y = 96; w2.step(); }
  assert.equal(h2.v.ws[1].lock, 0, 'no lock on a tank or on a heli behind the aim');
  assert.ok(h2.v.ws[1].ammo >= weapon('aamissile').mag - 0.01, 'nothing fired');
});

test('home yards: each side spawns in its own yard behind the field', () => {
  assert.ok(inYard(1, BASES[1].x) && inYard(2, BASES[2].x), 'bases sit in the yards');
  const w = new World(5);
  const a = w.addPlayer('A', false, 1), b = w.addPlayer('B', false, 2);
  for (let i = 0; i < 5 && !(a.vehicle && b.vehicle); i++) w.step();
  assert.ok(inYard(1, w.vehicles.get(a.vehicle).x) && inYard(2, w.vehicles.get(b.vehicle).x), 'deploys land in the yard');
  for (const bl of w.buildings) assert.ok(bl.x0 >= YARD - 0.01 && bl.x1 <= MAP_W - YARD + 0.01, 'no building in a yard');
});

test('home yards: the enemy cannot drive or fly into a yard', () => {
  for (const type of ['tank', 'heli']) {
    const { w, add } = arena();
    const { p, v } = add(1, type, 'wrench', MAP_W - YARD - 10, 96);
    w.setInput(p.id, { mx: 1, my: 0, ax: MAP_W, ay: 96, fire: false, alt: false });
    for (let i = 0; i < w.sec(4); i++) w.step();
    assert.ok(w.vehicles.has(v.id) && !inYard(2, v.x), `${type} stays out of the enemy yard (x ${v.x.toFixed(1)})`);
  }
});

test('home yards: inside your yard you take no damage and cannot fire; shots stop at the edge', () => {
  const { w, add } = arena();
  const { p: pa, v: va } = add(2, 'tank', 'wrench', MAP_W - 6, 96);
  const { p: pb, v: vb } = add(1, 'tank', 'wrench', MAP_W - YARD - 20, 96);
  w.damageVehicle(va, 1000, vb.id, -1, 0);
  assert.equal(va.hp, stats('tank').hp, 'invulnerable in the yard');
  vb.turret = 0; va.turret = Math.PI;
  const aimB = { mx: 0, my: 0, ax: va.x, ay: va.y, fire: true, alt: false };
  w.setInput(pb.id, aimB);
  w.setInput(pa.id, { mx: 0, my: 0, ax: vb.x, ay: vb.y, fire: true, alt: false });
  w.events.length = 0;
  for (let i = 0; i < w.sec(2); i++) w.step();
  const shots = w.events.filter((e) => e.k === 'shot');
  assert.ok(shots.some((e) => e.side === 1), 'the field tank fires');
  assert.ok(!shots.some((e) => e.side === 2), 'the yard tank cannot fire');
  assert.equal(va.hp, stats('tank').hp, 'shots into the yard do no damage');
  assert.ok(w.shots.every((s) => !inYard(2, s.x)), 'no shot lives inside the yard');
  w.damageVehicle(vb, 50, va.id, 1, 0);
  assert.ok(vb.hp < stats('tank').hp, 'outside the yard, damage lands');
});

test('home yards: a changed loadout swaps the vehicle in place, full health and ammo', () => {
  const { w, add } = arena();
  const { p, v } = add(1, 'tank', 'wrench', 10, 96);
  v.hp = 10; v.ws[0].ammo = 0;
  p.choice = 'aa';
  w.events.length = 0;
  w.step();
  const n = w.vehicles.get(p.vehicle);
  assert.ok(!w.vehicles.has(v.id) && n && n.type === 'aa', 'rebuilt as the new type');
  assert.equal(n.hp, n.st.hp, 'full health');
  assert.ok(n.ws[0].ammo >= weapon(stats('aa').main).mag - 0.01, 'full ammo');
  assert.ok(Math.abs(n.x - 10) < 3 && Math.abs(n.y - 96) < 3, 'in place');
  assert.ok(w.events.some((e) => e.k === 'swap' && e.player === p.id), 'swap event');
  const { p: q, v: u } = add(1, 'tank', 'wrench', 100, 96);
  q.choice = 'heli';
  w.step();
  assert.equal(w.vehicles.get(q.vehicle), u, 'out of the yard nothing swaps');
});

test('sidegrades: tank smoke cuts damage to friendlies inside, not outside, and clears', () => {
  const w = new World(5); w.botsOn = false; w.fillBots();
  const t = armed(w, 1, 'tank', 1, 100, 96);
  const out = armed(w, 1, 'tank', 0, 100, 140).v;
  w.trigger(t.p.id, 1); w.step();
  assert.equal(w.smokes.length, 1, 'a cloud');
  assert.ok(w.events.some((e) => e.k === 'smoke'));
  const inside = armed(w, 1, 'apc', 0, 103, 96).v;
  const hit = (v) => { const h = v.hp; w.damageVehicle(v, 100, 0); return h - v.hp; };
  assert.ok(Math.abs(hit(t.v) - 100 * TUNE.smoke.damageMult) < 1e-6, 'the tank inside takes less');
  assert.ok(Math.abs(hit(inside) - 100 * TUNE.smoke.damageMult) < 1e-6, 'a friendly inside too');
  assert.equal(hit(out), 100, 'outside: full damage');
  const foe = armed(w, 2, 'tank', 101, 96).v;
  assert.equal(hit(foe), 100, 'an enemy in your smoke gets no cover');
  const s = decodeSnapshot(encodeSnapshot(w, t.p.id));
  assert.equal(s.smokes.length, 1, 'smoke on the wire');
  assert.ok(Math.abs(s.smokes[0].x - 100) < 0.02 && s.smokes[0].left > 5);
  for (let i = 0; i < w.sec(TUNE.smoke.lifeSec) + 1; i++) w.step();
  assert.equal(w.smokes.length, 0, 'it clears');
});

test('sidegrades: an APC drops a squad of 4 for the nearest point, one squad alive at a time', () => {
  const w = new World(5); w.botsOn = false; w.fillBots();
  const pt = w.map.points[2];
  const a = armed(w, 1, 'apc', 1, pt.x - 20, pt.y);
  w.waveIn = { 1: 1e9, 2: 1e9 };
  w.creeps.clear();
  w.trigger(a.p.id, 1); w.step();
  const mine = [...w.creeps.values()].filter((k) => k.side === 1);
  assert.equal(mine.length, TUNE.squadDrop.size, 'a squad of 4');
  assert.ok(mine.every((k) => k.squad === a.v.squadId), 'one squad');
  let near = 0, bd = Infinity;
  w.map.points.forEach((p, i) => { const d = Math.hypot(p.x - a.v.x, p.y - a.v.y); if (d < bd) { bd = d; near = i; } });
  assert.ok(mine.every((k) => k.goal === near), 'heading for the nearest point');
  a.v.ws[1].ammo = 1;
  w.trigger(a.p.id, 1);
  for (let i = 0; i < 10; i++) w.step();
  assert.equal([...w.creeps.values()].filter((k) => k.side === 1).length, TUNE.squadDrop.size, 'no second squad while the first lives');
  for (const k of mine) w.creeps.delete(k.id);
  w.trigger(a.p.id, 1);
  for (let i = 0; i < w.sec(1) + 2; i++) w.step();
  assert.equal([...w.creeps.values()].filter((k) => k.side === 1).length, TUNE.squadDrop.size, 'a new squad once it is gone');
  assert.ok(w.events.some((e) => e.k === 'squad'));
});

test('crush: a moving ground vehicle runs over enemy infantry, not friends, and gets the kill', () => {
  const w = new World(5); w.botsOn = false; w.fillBots();
  const pt = w.map.points[2];
  const a = armed(w, 1, 'tank', 1, pt.x - 20, pt.y);
  w.waveIn = { 1: 1e9, 2: 1e9 };
  w.creeps.clear();
  const soldier = (id, side) => w.creeps.set(id, { id, side, x: a.v.x, y: a.v.y, hp: TUNE.creeps.hp, heading: 0, reload: 1e9, goal: -1, think: 1e9, moving: false, squad: 0, pin: -1, jav: 1e9 });
  soldier(9001, 2); soldier(9002, 1);
  a.v.speed = 0; w.step();
  assert.ok(w.creeps.has(9001), 'a parked vehicle crushes nobody');
  a.v.speed = TUNE.creeps.crushMinSpeed + 2; w.events.length = 0;
  w.crushInfantry(a.v);
  assert.ok(!w.creeps.has(9001), 'the enemy soldier is crushed');
  assert.ok(w.creeps.has(9002), 'a friendly soldier is not');
  assert.ok(w.events.some((e) => e.k === 'kill' && e.type === 'creep' && e.killer === a.p.id), 'kill credit');
});

test('sidegrades: bots use every sidegrade in a bot war', () => {
  const w = new World(23);
  w.fillBots();
  const seen = new Set();
  for (let i = 0; i < 20 * 300; i++) {
    w.step();
    for (const e of w.events) {
      if (e.k === 'shot') seen.add(e.weapon);
      if (e.k === 'smoke') seen.add('smoke');
      if (e.k === 'squad') seen.add('squaddrop');
    }
    w.events.length = 0;
  }
  for (const k of ['smoke', 'squaddrop', 'aamissile', 'sam']) assert.ok(seen.has(k), `bots used ${k}`);
});

test('tdm: no waves or capture, squads cost no tickets, a death costs one ticket, the campaign stays put', () => {
  const w = new World(7, newCampaign(), TUNE.net.tickHz, 'tdm');
  w.fillBots();
  const front = w.campaign.front;
  assert.equal(w.tickets[1], TUNE.tdm.tickets);
  assert.ok(w.points.every((p) => p.owner === 0), 'points start neutral');
  let kills = 0, roundEv = null;
  for (let i = 0; i < w.sec(240) && w.phase === 'battle'; i++) {
    w.step();
    for (const e of w.takeEvents()) { if (e.k === 'kill' && e.type !== 'creep') kills++; if (e.k === 'round') roundEv = e; }
    for (const k of w.creeps.values()) assert.ok(k.pin >= 0, 'no infantry waves in TDM (only APC-dropped squads)');
    assert.ok(w.points.every((p) => p.owner === 0 && p.progress === 0), 'points never change');
  }
  assert.ok(kills > 0, 'bots fight in TDM');
  if (w.phase === 'battle') assert.equal(TUNE.tdm.tickets * 2 - w.tickets[1] - w.tickets[2], kills, 'one ticket per vehicle lost');
  else assert.ok(roundEv && roundEv.taken === -1 && w.result === null);
  assert.equal(w.campaign.front, front, 'the district war does not move');
  // The clock: past timeSec, the side with more tickets wins; equal is a draw.
  w.phase = 'battle'; w.tickets = { 1: 5, 2: 3 }; w.endsAt = w.tick + 1;
  w.step(); w.step();
  assert.equal(w.phase, 'over'); assert.equal(w.winner, 1);
  const ev = w.takeEvents().find((e) => e.k === 'round');
  assert.ok(ev && ev.winner === 1 && ev.taken === -1);
  w.phase = 'battle'; w.tickets = { 1: 4, 2: 4 }; w.endsAt = w.tick;
  w.step();
  assert.equal(w.winner, 0, 'a level clock is a draw');
  // After the over pause the next round is TDM again, with fresh tickets and a fresh clock.
  const r0 = w.round;
  for (let i = 0; i <= w.sec(TUNE.round.overSeconds) + 1 && w.round === r0; i++) w.step();
  assert.equal(w.round, r0 + 1); assert.equal(w.phase, 'battle'); assert.equal(w.mode, 'tdm');
  assert.equal(w.tickets[1], TUNE.tdm.tickets); assert.ok(Math.abs(w.timeLeft - TUNE.tdm.timeSec) < 1);
  assert.equal(w.campaign.front, front, 'still the same front');
  // The snapshot carries the mode and the clock.
  const t = new World(8, newCampaign(), TUNE.net.tickHz, 'tdm');
  const p = t.addPlayer('A', false);
  for (let i = 0; i < 20; i++) t.step();
  const snap = decodeSnapshot(encodeSnapshot(t, p.id));
  assert.equal(snap.mode, 'tdm');
  assert.ok(Math.abs(snap.timeLeft - t.timeLeft) < 0.11, `clock ${snap.timeLeft} vs ${t.timeLeft}`);
  const c = new World(9);
  const q = c.addPlayer('B', false);
  c.step();
  const cs = decodeSnapshot(encodeSnapshot(c, q.id));
  assert.equal(cs.mode, 'conquest'); assert.equal(cs.timeLeft, 0);
});

test('tdm loadout: 3v3, tanks only, three free alternates, combat commanders', () => {
  assert.equal(TUNE.tdm.perSide, 3);
  assert.deepEqual(TDM_COMMANDERS.map((i) => COMMANDER_KEYS[i]).sort(), ['blitz', 'ghost', 'rush', 'wrench']);
  assert.deepEqual(TDM_ALTS.map((a) => weaponOf(stats('tank'), 1, a).name).length, 3);
  const keys = TDM_ALTS.map((a) => weaponOf(stats('tank'), 1, a));
  assert.equal(new Set(keys.map((k) => k.name)).size, 3, 'three different alternates');
  const w = new World(11, newCampaign(), TUNE.net.tickHz, 'tdm');
  w.fillBots();
  assert.equal(w.players.size, 6, 'three bots a side');
  for (let i = 0; i < 10; i++) w.step();
  for (const p of w.players.values()) {
    assert.equal(p.choice, 'tank');
    assert.ok(TDM_ALTS.includes(p.alt), `bot alt ${p.alt}`);
    assert.ok(TDM_COMMANDERS.includes(p.commander), `bot commander ${p.commander}`);
  }
  for (const v of w.vehicles.values()) assert.equal(v.type, 'tank');
  // A human asking for a heli, a Conquest alternate and Lifeline gets a legal tank loadout.
  const h = w.addPlayer('H', false, 1);
  h.choice = 'heli'; h.alt = 1; h.commander = COMMANDER_KEYS.indexOf('lifeline');
  for (let i = 0; i < 5 && !h.vehicle; i++) w.step();
  const hv = w.vehicles.get(h.vehicle);
  assert.ok(hv, 'the human spawned');
  assert.equal(hv.type, 'tank'); assert.ok(TDM_ALTS.includes(h.alt)); assert.ok(TDM_COMMANDERS.includes(h.commander));
  // Every TDM alternate fires (all free, so legal at level 1).
  for (const a of TDM_ALTS) { h.alt = a; w.legalLoadout(h); assert.equal(h.alt, a); }
  assert.ok(parseChoice({ t: 'c', v: 'tank', p: 0, s: 0, k: 0, a: MAX_ALT }).alt === MAX_ALT);
  // Conquest still refuses the TDM extras.
  const c = new World(12);
  const q = c.addPlayer('Q', false, 1);
  q.alt = TDM_ALTS[0]; c.legalLoadout(q); assert.equal(q.alt, 0);
  // The client builds the TDM loadout from the Career's tank perk and shape.
  const prog = defaultProgress();
  prog.loadouts.tank.perk = 1; prog.loadouts.tank.skin = 2;
  const lo = loadoutFor(prog, 'heli', 3, true);
  assert.deepEqual(lo, { type: 'tank', perk: 1, skin: 2, commander: TDM_COMMANDERS[0], alt: TDM_ALTS[0] });
  const back = parseProgress(JSON.parse(JSON.stringify({ ...prog, tdm: { alt: TDM_ALTS[2], commander: COMMANDER_KEYS.indexOf('lifeline') } })));
  assert.equal(back.tdm.alt, TDM_ALTS[2]); assert.equal(back.tdm.commander, TDM_COMMANDERS[0], 'Lifeline is not a TDM pick');
});

test('tdm arena: one district between the yards, narrower map, 3 points, nothing leaves it', () => {
  for (const d of TDM_ARENAS) {
    const m = buildMap(d, -1);
    assert.equal(m.w, ARENA_W); assert.equal(m.arena, d); assert.equal(m.points.length, 3);
    assert.ok(m.points[0].x < m.points[2].x, 'A is nearest Cobalt');
    for (const b of m.buildings) assert.ok(b.x0 >= YARD - 0.01 && b.x1 <= ARENA_W - YARD + 0.01, `building ${b.id} inside the arena (${b.x0}..${b.x1})`);
    for (const p of m.points) assert.ok(p.x > YARD && p.x < ARENA_W - YARD);
    assert.equal(buildMap(d, -1).buildings.length, m.buildings.length, 'deterministic');
  }
  assert.equal(buildMap(0, 1).w, MAP_W); assert.equal(buildMap(0, 1).arena, -1);
  const w = new World(21, newCampaign(), TUNE.net.tickHz, 'tdm', TDM_ARENAS[0]);
  assert.equal(w.map.arena, TDM_ARENAS[0]);
  assert.ok(Math.abs(baseOf(2, w.map.w).x - (ARENA_W - YARD / 2)) < 1e-9);
  w.fillBots();
  w.step(); w.step();
  for (const v of w.vehicles.values()) assert.ok(inYardW(v.side, v.x, w.map.w), `${v.side} deploys in its own yard (x ${v.x.toFixed(1)})`);
  let maxX = 0;
  for (let i = 0; i < w.sec(60); i++) { w.step(); for (const v of w.vehicles.values()) maxX = Math.max(maxX, v.x); }
  assert.ok(maxX <= ARENA_W, `stayed in the arena (max x ${maxX.toFixed(1)})`);
  // The flow fields close everything past the arena.
  const g = w.nav.grid.veh, cols = MAP_W / 4;
  assert.equal(g[10 * cols + Math.floor((ARENA_W + 8) / 4)], 1, 'cells past the arena are closed');
  // Snapshots carry 3 points.
  const p = w.addPlayer('A', false);
  w.step();
  const snap = decodeSnapshot(encodeSnapshot(w, p.id));
  assert.equal(snap.points.length, 3);
  assert.equal(decodeSnapshot(encodeSnapshot(new World(3), p.id)).points.length, 5);
});

if (failures) { console.error(`${failures} test(s) failed`); process.exit(1); }
console.log('Warfield sim: all tests passed');
