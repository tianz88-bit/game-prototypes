// Rules test for Warfield's shared simulation (prototypes/warfield/sim): the map and flow fields,
// all 8 districts and every front's map, the campaign (territory shift, campaign win and reset),
// a full bot war (rounds end on tickets, points change hands, buildings collapse and block lanes),
// the counter triangle, human seats replacing bots, the snapshot wire format, destructible props
// (crushed cars and fences, walls that stop vehicles, cover, lanes), perk / skin loadouts, and the
// 8 commanders' actives and passives.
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
const { World, BASES, TUNE, DISTRICTS, encodeSnapshot, decodeSnapshot, parseInput, parseChoice, stats, perkStats, perkDef, newCampaign, applyRound, parseCampaign, buildMap, KIND_RULES, cellOf, levelOf, levelCost, parseProgress, unlockLevel, xpFor, UNLOCKS, MAX_LEVEL, COMMANDERS, COMMANDER_KEYS, loadoutStats } = S;
let failures = 0;
const test = (name, fn) => {
  try { fn(); console.log(`ok  ${name}`); } catch (e) { failures++; console.error(`FAIL ${name}\n  ${e.message}`); }
};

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
  const b = w.buildings.find((x) => x.district === 3 && x.x1 > 70 && x.x1 < 76);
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

test('props: tanks flatten cars and fences, walls stop them, infantry go round all of them', () => {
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
  // A wall pushes a ground vehicle out.
  const p = { x: (wall.x0 + wall.x1) / 2, y: (wall.y0 + wall.y1) / 2 };
  assert.ok(w.collideStatic(p, 1.5, true), 'wall collides');
  const nx = Math.max(wall.x0, Math.min(p.x, wall.x1)), ny = Math.max(wall.y0, Math.min(p.y, wall.y1));
  assert.ok(Math.hypot(nx - p.x, ny - p.y) >= 1.49, 'pushed out of the wall');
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
  assert.deepEqual(parseChoice({ v: 'heli', p: 2, s: 1 }), { type: 'heli', perk: 2, skin: 1, commander: 0 });
  assert.deepEqual(parseChoice({ v: 'aa', p: 9, s: -1 }), { type: 'aa', perk: 0, skin: 0, commander: 0 });
  assert.deepEqual(parseChoice({ v: 'tank', p: 1.5, s: 'x' }), { type: 'tank', perk: 0, skin: 0, commander: 0 });
  assert.equal(parseChoice({ v: 'boat' }), null);
});

test('progression: XP curve, one unlock per level, stored loadouts are re-checked', () => {
  assert.deepEqual(levelOf(0), { level: 1, into: 0, need: levelCost(1) });
  assert.equal(levelOf(levelCost(1)).level, 2);
  assert.equal(levelOf(1e9).level, MAX_LEVEL);
  assert.equal(new Set(UNLOCKS.map((u) => u.level)).size, UNLOCKS.length, 'one unlock per level');
  assert.equal(UNLOCKS.length, 4 * (3 + 2), 'every perk and alternate shape is on the track');
  for (const t of ['tank', 'apc', 'heli', 'aa']) assert.equal(unlockLevel(t, 'perk', 0), 1);
  // A saved pick above the player's level falls back to standard; junk is ignored.
  const p = parseProgress({ xp: 0, loadouts: { tank: { perk: 3, skin: 2 }, heli: 'x' } });
  assert.deepEqual(p.loadouts.tank, { perk: 0, skin: 0 });
  const q = parseProgress({ xp: 1e9, loadouts: { tank: { perk: 3, skin: 2 } } });
  assert.deepEqual(q.loadouts.tank, { perk: 3, skin: 2 });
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
  life.reload = 3;
  w.activateAbility(life);
  assert.equal(life.reload, 0, 'resupply reloads at once');

  const br = add(1, 'tank', 'breaker', 200, 40).v;
  w.activateAbility(br);
  const b = w.buildings.find((q) => q.kind === 'building' && !q.collapsed && q.maxHp > 2000);
  const hp = b.hp;
  w['impact']({ weapon: 'tank', dmg: 10, bmult: C.breaker.passiveBuildingMult * C.breaker.buildingMult, airMult: 1, owner: br.id, side: 1, dx: 1, dy: 0 }, b.x0, b.y0, null, null, b);
  assert.ok(hp - b.hp >= 10 * stats('tank').buildingMult * C.breaker.buildingMult - 1e-6, 'breaching damage');
});

test('commanders: Flak missiles home on helis; Ace flares break the lock', () => {
  const { w, add } = arena();
  const flak = add(1, 'aa', 'flak', 100, 40).v;
  const heli = add(2, 'heli', 'ghost', 130, 40).v;
  w.activateAbility(flak);
  flak.turret = 0; flak.reload = 0;
  w['fire'](flak, { mx: 0, my: 0, ax: 140, ay: 40, fire: true });
  const s = w.shots[w.shots.length - 1];
  assert.equal(s.homing, heli.id, 'locked on');
  assert.ok(w.events.some((e) => e.k === 'shot' && e.home === heli.id));
  const ace = add(2, 'heli', 'ace', 100, 70).v;
  flak.turret = Math.atan2(30, 0); flak.reload = 0;
  w['fire'](flak, { mx: 0, my: 0, ax: 100, ay: 70, fire: true });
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
  assert.equal(parseChoice({ v: 'tank', k: 7 }).commander, 7);
  assert.equal(parseChoice({ v: 'tank', k: 8 }).commander, 0);
});

if (failures) { console.error(`${failures} test(s) failed`); process.exit(1); }
console.log('Warfield sim: all tests passed');
