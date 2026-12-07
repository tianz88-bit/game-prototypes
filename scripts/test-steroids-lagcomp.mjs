// Hits count where you saw them (owner, 7 December 2026): a pilot's gun shots are checked against
// ships where that pilot saw them (its view lag, capped at tune.net.lagCompMaxMs); drone shots are not.
// Run: node scripts/test-steroids-lagcomp.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
const contents = `export * from ${JSON.stringify(path.resolve('prototypes/steroids-alpha/sim/world.ts'))};export * from ${JSON.stringify(path.resolve('prototypes/steroids-alpha/sim/protocol.ts'))};export { TUNE } from ${JSON.stringify(path.resolve('prototypes/steroids-alpha/sim/tune.ts'))};`;
const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent' });
const S = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const T = S.TUNE, hz = T.net.tickHz;
let seed = 5; const rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const idle = { seq: 0, turn: 0, aim: NaN, thrust: 0, dash: false, fire: false, missile: false, mine: false, warp: false };
// No rocks and no aim help, so the shot flies dead straight along +x from y = 1000.
const tune = { ...T, asteroid: { ...T.asteroid, targetMass: 0 }, weapon: { ...T.weapon, assistRange: 0 } };
const LAG = Math.round(T.net.lagCompMaxMs / 1000 * hz);
assert.ok(T.net.lagCompMaxMs <= 200, 'rewind capped at 200 ms');

/** Fire once at a target crossing the line of fire; returns whether the target took the hit. */
function duel({ lag, arrive, crossAt, drone = false }) {
  const w = new S.World(tune, rng); w.drain();
  const a = w.addShip(1), b = w.addShip(2);
  Object.assign(a, { x: 1000, y: 1000, heading: 0, travelHeading: 0, arrival: 0, speed: 0 });
  Object.assign(b, { x: 1300, y: 1000, heading: Math.PI / 2, travelHeading: Math.PI / 2, arrival: 0, speed: 0 });
  if (lag) w.viewLagTicks.set(1, lag);
  // The target moves down 10 units a tick and is level with the shooter at tick crossAt.
  const place = (tick) => { b.y = 1000 + (tick - crossAt) * 10; };
  let hit = false;
  for (let tick = 0; tick < 40 && !hit; tick++) {
    place(tick);
    if (!drone) w.stepShip(1, { ...idle, fire: tick === 0 });
    else if (tick === 0) w.spawnBullet(1000, 1000, T.weapon.bulletSpeed, 0, 5, 30); // a training shot, not aimed by a pilot
    w.step();
    hit = w.drain().hits.some((h) => h.id === 2);
  }
  return hit;
}
// How many ticks the shot takes to reach x = 1300: a still target is hit then.
let arrive = 0;
{ const w = new S.World(tune, rng); w.drain(); const a = w.addShip(1), b = w.addShip(2);
  Object.assign(a, { x: 1000, y: 1000, heading: 0, travelHeading: 0, arrival: 0, speed: 0 }); Object.assign(b, { x: 1300, y: 1000, arrival: 0, speed: 0 });
  for (let t = 0; t < 40; t++) { w.stepShip(1, { ...idle, fire: t === 0 }); w.step(); if (w.drain().hits.some((h) => h.id === 2)) { arrive = t; break; } } }
assert.ok(arrive > 0, 'shot reaches the still target');

// The shooter saw the target crossing LAG ticks before the shot arrived (the target is 60 units further on).
assert.equal(duel({ lag: 0, crossAt: arrive - LAG }), false, 'without rewind the shot misses the ship it was aimed at');
assert.equal(duel({ lag: LAG, crossAt: arrive - LAG }), true, 'with the pilot view lag the shot hits where it was aimed');
assert.equal(duel({ lag: LAG, crossAt: arrive }), false, 'with rewind, aiming at where the ship really is (unseen) does not count');
assert.equal(duel({ lag: LAG, crossAt: arrive - LAG, drone: true }), false, 'shots not fired by a pilot are never rewound');

// Ping: old clients send 9 bytes, new ones add the view lag.
assert.deepEqual(S.decodeClient(S.encodePing(S.MSG.PING, 123.5)), { type: S.MSG.PING, clientTime: 123.5 });
assert.deepEqual(S.decodeClient(S.encodePing(S.MSG.PING, 123.5, 187.4)), { type: S.MSG.PING, clientTime: 123.5, viewLagMs: 187 });
console.log(`PASS lag compensation: shots hit where the pilot saw the ship (rewind ${LAG} ticks max), not where it was unseen; drone shots unchanged; ping carries view lag`);
