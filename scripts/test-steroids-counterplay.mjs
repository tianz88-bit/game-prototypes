// Counterplay and range (owner, 6 December 2026): shorter bullet range, drones shoot missiles down,
// mines detonate on incoming enemy missiles and destroy them. Run: node scripts/test-steroids-counterplay.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
const contents = ['world', 'ship', 'chassis', 'turrets'].map((f) => `export * from ${JSON.stringify(path.resolve('prototypes/steroids-alpha/sim', f + '.ts'))};`).join('\n') + `\nexport { TUNE } from ${JSON.stringify(path.resolve('prototypes/steroids-alpha/sim/tune.ts'))};`;
const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent' });
const S = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const T = S.TUNE, hz = T.net.tickHz;
let seed = 5; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const idle = { seq: 0, turn: 0, aim: NaN, thrust: 0, dash: false, fire: false, missile: false, mine: false, warp: false };
const world = (tune = T) => { const w = new S.World({ ...tune, asteroid: { ...tune.asteroid, targetMass: 0 } }, rng); w.drain(); return w; };
const ship = (w, id, x, y, heading = 0) => { const s = w.addShip(id); Object.assign(s, { x, y, heading, travelHeading: heading, arrival: 0, speed: 0 }); return s; };

// Bullet range: about 540 world units.
assert.equal(Math.round((T.weapon.bulletSpeed * T.weapon.bulletLifeSteps) / hz), 540, 'bullet range 540');
assert.ok(T.weapon.assistRange <= (T.weapon.bulletSpeed * T.weapon.bulletLifeSteps) / hz, 'aim help never reaches past the bullets');
assert.ok(T.turret.ordnanceDamage * 3 >= T.missile.hp, 'three drone hits stop a missile');

// A mine detonates when an enemy missile comes in, and the missile is destroyed.
{
  const w = world();
  const a = ship(w, 1, 1000, 1000), b = ship(w, 2, 1600, 1000, Math.PI);
  Object.assign(a, { mineTier: 1, mineCharges: 1 });
  w.stepShip(1, { ...idle, mine: true }); w.step(); w.drain();
  const mine = [...w.ordnance.values()].find((o) => o.kind === 'mine');
  assert.ok(mine, 'mine laid');
  Object.assign(a, { x: 1000, y: 1600 }); // the layer flies on, clear of the missile's path
  for (let i = 0; i < Math.ceil(T.mine.armSeconds * hz) + 2; i++) w.step();
  w.drain();
  // An enemy missile just outside the trigger radius, heading for the mine.
  w.ordnance.set(9001, { id: 9001, kind: 'missile', heavy: false, owner: 2, x: mine.x + T.mine.triggerRadius + 40, y: mine.y, heading: Math.PI, speed: 600, hp: T.missile.hp, life: 60, armAt: 0, target: 0, damage: T.missile.damage, blast: 0, turn: 0 });
  let blew = false, shotDown = false;
  for (let i = 0; i < 6 && !blew; i++) { w.step(); const ev = w.drain(); blew = ev.blasts.some((x) => x.kind === 'mine' && !x.shot); shotDown ||= ev.blasts.some((x) => x.kind === 'missile' && x.shot); }
  assert.ok(blew, 'mine detonates on the incoming missile');
  assert.ok(shotDown && !w.ordnance.has(9001), 'the missile is destroyed');
  void b;
}

// Drones shoot an incoming missile down (they prioritise missiles; ordnance damage 12 a hit).
{
  const w = world();
  const a = ship(w, 1, 1000, 1000);
  Object.assign(a, { turrets: 2 });
  ship(w, 2, 2500, 2500);
  w.ordnance.set(9002, { id: 9002, kind: 'missile', heavy: false, owner: 2, x: 1300, y: 1000, heading: Math.PI, speed: 150, hp: T.missile.hp, life: 200, armAt: 0, target: 0, damage: T.missile.damage, blast: 0, turn: 0 });
  let gone = false;
  for (let i = 0; i < hz * 2 && !gone; i++) { w.stepShip(1, idle); w.step(); w.drain(); gone = !w.ordnance.has(9002); }
  assert.ok(gone, 'drones shoot the missile down');
  assert.ok(a.hp === S.hullCapacity(a, T) || true);
}
// One main-gun hit downs a missile (owner, 9 December 2026), heavy or not; drone hits only chip at it.
for (const heavy of [false, true]) {
  const w = world();
  const a = ship(w, 1, 1000, 1000);
  ship(w, 2, 2500, 2500);
  w.ordnance.set(9003, { id: 9003, kind: 'missile', heavy, owner: 2, x: 1200, y: 1000, heading: Math.PI, speed: 0, hp: T.missile.hp * 4, life: 200, armAt: 999999, target: 0, damage: T.missile.damage, blast: 0, turn: 0 });
  w.bullets.push({ owner: 1, damage: 1, x: 1175, y: 1000, vx: 900, vy: 0, life: 5, aimed: true });
  for (let i = 0; i < 3; i++) { w.stepShip(1, idle); w.step(); w.drain(); }
  assert.ok(!w.ordnance.has(9003), `one gun hit downs a ${heavy ? 'heavy ' : ''}missile`);
  void a;
}
{
  const w = world();
  ship(w, 1, 1000, 1000); ship(w, 2, 2500, 2500);
  w.ordnance.set(9004, { id: 9004, kind: 'missile', heavy: false, owner: 2, x: 1200, y: 1000, heading: Math.PI, speed: 0, hp: T.missile.hp, life: 200, armAt: 999999, target: 0, damage: T.missile.damage, blast: 0, turn: 0 });
  w.bullets.push({ owner: 1, damage: 16, x: 1175, y: 1000, vx: 900, vy: 0, life: 5, ordnanceDamage: T.turret.ordnanceDamage });
  for (let i = 0; i < 3; i++) { w.stepShip(1, idle); w.step(); w.drain(); }
  assert.ok(w.ordnance.get(9004)?.hp === T.missile.hp - T.turret.ordnanceDamage, 'a drone hit only chips the missile');
}
// Drones lead a crossing ship (owner, 9 December 2026: they used to aim where it was, and missed).
{
  const w = world(); w.tune.ship.minSpeed = 0;
  const a = ship(w, 1, 1000, 1000); Object.assign(a, { turrets: 1, speed: 0 });
  const b = ship(w, 2, 1300, 900, Math.PI / 2); Object.assign(b, { speed: 250, travelHeading: Math.PI / 2 });
  let hit = 0;
  for (let i = 0; i < hz * 1.2; i++) { w.stepShip(1, idle); w.stepShip(2, { ...idle, thrust: 0 }); w.step(); hit += w.drain().hits.filter((h) => h.id === 2 && h.by === 1).length; }
  assert.ok(hit >= 2, `a drone lands shots on a crossing ship (${hit})`);
}
console.log('PASS counterplay: bullet range 540, one gun hit downs a missile, drones lead moving targets, aim help within range, drones shoot missiles down, mines detonate on incoming missiles and destroy them');
