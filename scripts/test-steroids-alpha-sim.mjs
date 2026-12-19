// Rules test for Steroids-Alpha's shared simulation (prototypes/steroids-alpha/sim): throttle,
// guns, splitting asteroids, contact damage, deaths, population and the wire format.
// Run: node scripts/test-steroids-alpha-sim.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sim = path.join(root, 'prototypes/steroids-alpha/sim');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'steroids-sim-'));
const entry = `export * from ${JSON.stringify(path.join(sim, 'mapCells.ts'))};
export * from ${JSON.stringify(path.join(sim, 'world.ts'))};
export * from ${JSON.stringify(path.join(sim, 'ship.ts'))};
export * from ${JSON.stringify(path.join(sim, 'turrets.ts'))};
export * from ${JSON.stringify(path.join(sim, 'shop.ts'))};
export * from ${JSON.stringify(path.join(sim, 'bots.ts'))};
export * from ${JSON.stringify(path.join(sim, 'ordnance.ts'))};
export * from ${JSON.stringify(path.join(sim, 'wrap.ts'))};
export * from ${JSON.stringify(path.join(sim, 'chassis.ts'))};
export { Room } from ${JSON.stringify(path.join(root, 'prototypes/steroids-alpha/server/src/room.ts'))};
export * from ${JSON.stringify(path.join(sim, 'asteroids.ts'))};
export * from ${JSON.stringify(path.join(sim, 'protocol.ts'))};
export * from ${JSON.stringify(path.join(sim, 'leaderboard.ts'))};
export { equippedBuilds } from ${JSON.stringify(path.join(sim, 'unlocks.ts'))};
export * as weapons from ${JSON.stringify(path.join(sim, 'weapons.ts'))};
export * as levels from ${JSON.stringify(path.join(sim, 'levels.ts'))};
export * as thrusters from ${JSON.stringify(path.join(root, 'prototypes/steroids-alpha/src/render/thrusters.ts'))};
export * as liveConfig from ${JSON.stringify(path.join(sim, 'liveConfig.ts'))};
export * as orbital from ${JSON.stringify(path.join(root, 'prototypes/steroids-alpha/src/render/orbitalTransition.ts'))};
export * as planet from ${JSON.stringify(path.join(root, 'prototypes/steroids-alpha/src/render/planet.ts'))};`;
await build({ stdin: { contents: entry, resolveDir: sim, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: path.join(tmp, 'sim.mjs'), logLevel: 'silent' });
const S = await import(pathToFileURL(path.join(tmp, 'sim.mjs')).href);
rmSync(tmp, { recursive: true, force: true });
const tune = JSON.parse(readFileSync(path.join(root, 'prototypes/steroids-alpha/tune.json'), 'utf8'));
// The braking physics below are checked with flight braking switched back on (owner, 19 December 2026:
// the game ships with tune.ship.flightBrake 0); the default is checked separately.
assert.equal(tune.ship.flightBrake, 0, 'flight braking is off by default');
tune.ship.flightBrake = 1;
// Likewise the movement checks below predate boost and the dash meter (owner, 19 December 2026): they
// run with boost at top speed, free and a dash costing the whole meter, which is exactly the old rule.
// The live values are checked in "Boost and the dash meter" below.
const liveShip = { ...tune.ship };
Object.assign(tune.ship, { boostSpeedFactor: 1, boostDrainSeconds: 0, boostDrainByShip: {}, dashMeterCost: 1 });
// Cell broad phase must never omit a neighbour or duplicate it across wrapped seams.
{
  const grid = new S.MapCells(4000,3200,12);
  const pts = Array.from({length:400},(_,i)=>({x:(i*149)%4000,y:(i*313)%3200}));
  for (const p of pts) grid.add(p,p.x,p.y);
  for (const x of [-1,0,1210,3999]) for (const y of [1,800,3201]) for (const r of [0,85,950,1400,2500,6000]) {
    const near = grid.near(x,y,r), set = new Set(near);
    assert.equal(set.size,near.length);
    for (const p of pts) if (S.wrapDist2(x,y,p.x,p.y,4000,3200)<=r*r) assert(set.has(p));
  }
  grid.clear();
  assert.equal(grid.near(0,0,6000).length,0);
  const room = new S.Room(), player = {ship:{x:1,y:1}};
  const mine = {id:1,kind:'mine',owner:1,target:0,x:3999,y:1,hp:1,armAt:10,heading:0};
  assert.equal(S.decodeServer(room.ordnanceFor(player,[])).items.length,0);
  assert.equal(room.ordnanceFor(player,[]),null);
  assert.equal(S.decodeServer(room.ordnanceFor(player,[mine])).items.length,1);
  assert.equal(S.decodeServer(room.ordnanceFor(player,[])).items.length,0);
}
// Run levels replace the shop live (owner, 19 November 2026); levelTune keeps those rules for the
// level tests below. The older fixtures here exercise the shop module directly, so they switch the
// level system off and give the hold the full wallet cap.
const levelTune = structuredClone(tune);
tune.shop.levelUp = 0;
tune.shop.holdBase = tune.ship.powerCap;
const arrivalTune = structuredClone(tune);
// Most combat fixtures begin after arrival; dedicated arrival tests below keep the real countdown.
tune.warp.arrivalSeconds = 0;
// Shots fly straight in most cases below; the aim assist has its own section.
const assistTune = structuredClone(tune);
tune.weapon.assistMaxDeg = 0;
const dt = 1 / tune.net.tickHz;

function rng(seed = 1) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}
// Existing twin-gun regression fixtures stay on Falcon; starter behavior is tested separately below.
const falcon = (...args) => Object.assign(S.newShip(...args), {chassis:S.FALCON});
const idle = { seq: 0, turn: 0, aim: NaN, thrust: 0, dash: false, fire: false, missile: false, mine: false, warp: false };
const near = (a, b, eps, what) => assert(Math.abs(a - b) <= eps, `${what}: ${a} vs ${b}`);

// Level wins over kills, kills over minerals; ties are stable by player id, including older rosters.
{
  const rows = [
    { id: 9, name: 'Rich', level: 1, kills: 50, power: 999 },
    { id: 4, name: 'Veteran', level: 3, kills: 0, power: 1 },
    { id: 5, name: 'Fighter', level: 2, kills: 4, power: 10 },
    { id: 2, name: 'Miner', level: 2, kills: 3, power: 100 },
    { id: 1, name: 'Tie', level: 2, kills: 3, power: 100 },
    { id: 8, name: 'Older', kills: 100, power: 9999 },
  ];
  const original = rows.map(r => r.id);
  assert.deepEqual(S.rankPilots(rows.values()).map(r => r.id), [4, 5, 1, 2, 9, 8], 'level, kills, minerals, stable id');
  assert.deepEqual(rows.map(r => r.id), original, 'ranking never mutates the source roster');
  assert.equal(S.mineralCount(rows[0]), 999, 'mineral balance uses authoritative existing hull currency');
}

// --- Boost and the dash meter (owner, 19 December 2026): thrust flies faster but drains the dash meter;
// a dash needs and takes dashMeterCost of it. ---
{
  const t = structuredClone(tune); Object.assign(t.ship, liveShip);
  const fresh = () => Object.assign(S.newShip(1000, 1000, 0, S.topSpeed(t.ship.maxHp, t)), { hp: t.ship.maxHp, hullMax: t.ship.maxHp });
  const go = (s, input, n) => { for (let i = 0; i < n; i++) S.stepShip(s, { ...idle, ...input }, dt, t); };
  const s = fresh();
  go(s, { thrust: 1 }, 15);
  near(s.speed, S.topSpeed(s.hullMax, t) * t.ship.boostSpeedFactor, 1e-6, 'boost flies at boostSpeedFactor x top speed');
  const drained = 15 * dt / S.boostDrain(s.chassis, t);
  near(S.dashMeter(s, t), 1 - drained, 1e-6, 'boosting drains the meter');
  go(s, { thrust: 1 }, Math.ceil(S.boostDrain(s.chassis, t) / dt));
  assert.equal(S.dashMeter(s, t), 0, `a long boost empties it (${s.dashCd} of ${t.ship.dashCooldown}, drain ${S.boostDrain(s.chassis, t)}, chassis ${s.chassis})`);
  go(s, { thrust: 1 }, 45);
  near(s.speed, Math.max(S.shipMotion(0, t).minSpeed, S.topSpeed(s.hullMax, t) * S.shipMotion(0, t).cruiseSpeed / S.shipMotion(0, t).maxSpeed), 1e-6, 'with the meter empty, thrust does nothing and the ship coasts to cruise');
  assert.equal(S.dashMeter(s, t), 0, 'and it does not refill while thrust is held');
  go(s, {}, 30);
  near(S.dashMeter(s, t), 1 / t.ship.dashCooldown, 1e-6, 'it refills over dashCooldown when not boosting');
  // Dash: needs dashMeterCost, takes dashMeterCost.
  const d = fresh();
  go(d, { dash: true }, 1);
  assert(d.dashCharge > 0, 'a full meter dashes');
  near(S.dashMeter(d, t), 1 - t.ship.dashMeterCost, 1e-6, 'and the dash takes dashMeterCost of it');
  // No refill during the dash, its charge included (owner, 19 December 2026).
  go(d, {}, Math.floor((t.ship.dashChargeSeconds + t.ship.dashDuration) / dt) - 3);
  assert(d.dashCharge > 0 || d.dashTime > 0, 'still dashing');
  near(S.dashMeter(d, t), 1 - t.ship.dashMeterCost, 1e-6, 'the meter does not refill while dashing');
  go(d, {}, 6);
  assert.equal(S.canDash(d, t), false, 'below the threshold it cannot dash');
  go(d, { dash: true }, 1);
  assert.equal(d.dashCharge, 0, 'so a press does nothing');
  d.dashCd = t.ship.dashCooldown * (1 - t.ship.dashMeterCost);
  assert.equal(S.canDash(d, t), true, 'at exactly the threshold it can');
  // Arrival forces thrust but neither boosts nor drains.
  const a = Object.assign(fresh(), { arrival: 1 });
  go(a, {}, 10);
  near(a.speed, S.topSpeed(a.hullMax, t), 1e-6, 'arrival holds normal top speed');
  assert.equal(S.dashMeter(a, t), 1, 'and costs no dash meter');
}

// --- Server-synchronized arrival: all damage is blocked, attacks suppressed, release is automatic. ---
{
  const t=structuredClone(arrivalTune);t.asteroid.targetMass=0;
  const w=new S.World(t,rng(99)),s=w.addShip(1);Object.assign(s,{x:1000,y:1000,heading:0,missileTier:1,mineTier:1,missileCharges:1,mineCharges:1});
  const hp=s.hp,shield=s.shield,bearing=s.heading,commands={...idle,turn:1,aim:Math.PI,thrust:-1,fire:true,dash:true,missile:true,mine:true,warp:true};
  const before=S.copyShip(s),prediction=S.copyShip(s);
  S.stepShip(prediction,commands,dt,t);w.stepShip(1,commands);w.step();
  near(s.arrival,prediction.arrival,1e-6,'prediction and server advance arrival exactly once');
  near(s.x,prediction.x,1e-6,'protected full-speed movement agrees');
  assert.equal(s.heading,bearing);assert.equal(s.speed,S.topSpeed(s.hullMax,t));
  assert.equal(s.shots,0);assert.equal(s.missileShots,0);assert.equal(s.mineShots,0);assert.equal(s.dashCd,0);assert.equal(s.warping,false);
  while(s.arrival>dt*2){
    w.damageShip(1,s,1e6,2,s.x,s.y);
    w.bullets.push({owner:2,damage:1e6,x:s.x,y:s.y,vx:0,vy:0,life:2});
    w.step();assert.equal(s.hp,hp);assert.equal(s.shield,shield);assert.equal(s.shieldCd,0,'protected hits never reset recharge');
  }
  const orbit=new S.orbital.OrbitalTransition();assert.equal(orbit.update(0,true,false,false,s.arrival).phase,'entry');
  while(s.arrival>0)w.step();
  assert.equal(orbit.update(9999,true,false,false,s.arrival).phase,'flight','animation ends from authority, not a second timer');
  s.shield=0;w.damageShip(1,s,10,2,s.x,s.y);assert.equal(s.hp,hp-10,'vulnerability starts only after arrival');
  assert.equal(S.copyShip(before).arrival,t.warp.arrivalSeconds,'prediction copies remaining protection');
  for(const p of[0,.2,.5,.8]){
    const entry=new S.orbital.OrbitalTransition().update(0,true,false,false,t.warp.arrivalSeconds*(1-p));
    const leave=new S.orbital.OrbitalTransition();leave.update(0,true,true,false,0);
    const exit=leave.update(t.warp.departureSeconds*1000*(1-p),false,true,false);
    if(p>0){near(entry.zoom,exit.zoom,1e-6,'departure reverses globe zoom');near(entry.spaceAlpha,exit.spaceAlpha,1e-6,'departure reverses hyperspace fade');}
  }
  // Flight and hyperspace overlap so the planet is already moving when the streaks fade.
  const reveal=new S.orbital.OrbitalTransition();
  let prev=reveal.update(0,true,false,false,t.warp.arrivalSeconds);
  for(let i=1;i<=100;i++){
    const frame=reveal.update(0,true,false,false,t.warp.arrivalSeconds*(1-i/100));
    assert(frame.spaceAlpha<=prev.spaceAlpha&&frame.speedlines<=prev.speedlines&&frame.zoom>=prev.zoom);
    assert(prev.spaceAlpha-frame.spaceAlpha<.04&&prev.speedlines-frame.speedlines<.03);
    if(i===40)assert(frame.zoom>.2&&frame.speedlines>frame.spaceAlpha&&frame.spaceAlpha>0);
    prev=frame;
  }
  assert.equal(prev.speedlines,0);assert.equal(prev.zoom,1);
  const approach=S.orbital.remoteArrivalPose(t.warp.remoteArrivalSeconds),stop=S.orbital.remoteArrivalPose(0);
  assert.equal(approach.alpha,0);assert(approach.offset<0);assert.equal(stop.alpha,1);assert.equal(stop.offset,0);
  const resume=new S.orbital.OrbitalTransition();assert.equal(resume.update(0,true,false,false,0).phase,'flight','old ships/reconnects do not replay a new entrance');
}

// --- No flight braking by default (owner, 19 December 2026): a held brake returns to cruise, and
// only over one's own landing pad (speed floor 0) does it slow the ship, so docking still works. ---
{
  const off = structuredClone(tune); off.ship.flightBrake = 0;
  const s = falcon(100, 100, 0, off.ship.maxSpeed);
  for (let i = 0; i < 120; i++) S.stepShip(s, { ...idle, thrust: -1 }, dt, off);
  assert.equal(s.speed, off.ship.cruiseSpeed, 'a held brake in open flight settles at cruise, not below');
  for (let i = 0; i < 120; i++) S.stepShip(s, { ...idle, thrust: -1 }, dt, off, 0);
  assert.equal(s.speed, 0, 'over a landing pad the brake still stops the ship to dock');
}
// --- Throttle: accelerate to the maximum, brake to the minimum, never stop. ---
{
  const s = falcon(100, 100, 0, tune.ship.cruiseSpeed);
  for (let i = 0; i < 90; i++) S.stepShip(s, { ...idle, thrust: 1 }, dt, tune);
  assert.equal(s.speed, tune.ship.maxSpeed, 'accelerates to max speed');
  for (let i = 0; i < 90; i++) S.stepShip(s, { ...idle, thrust: -1 }, dt, tune);
  assert.equal(s.speed, tune.ship.minSpeed, 'brakes to min speed, not to a stop');
  const x0 = s.x;
  for (let i = 0; i < 30; i++) S.stepShip(s, idle, dt, tune);
  assert(s.speed>tune.ship.minSpeed&&s.x>x0,'neutral accelerates from minimum toward cruise');
  for(const chassis of [0,1,2,3,4])for(const power of [50,500])for(const fast of [false,true]){
    const a=falcon(100,100,0,0);a.chassis=chassis;a.hullMax=a.hp=power;const m=S.shipMotion(chassis,tune),top=S.topSpeed(power,tune,chassis),cruise=Math.max(m.minSpeed,top*m.cruiseSpeed/m.maxSpeed);a.speed=fast?top:m.minSpeed;
    for(let i=0;i<180;i++)S.stepShip(a,idle,dt,tune);near(a.speed,cruise,1e-6,'neutral restores chassis/power cruise');
  }
}

// --- Guns: fire rate in whole steps, alternating sides. ---
{
  const s = falcon(100, 100, 0, tune.ship.cruiseSpeed);
  const sides = [];
  for (let i = 0; i < tune.weapon.fireIntervalSteps * 4; i++) {
    const before = s.shots;
    S.stepShip(s, { ...idle, fire: true }, dt, tune);
    if (s.shots !== before) sides.push(S.muzzleShot(s, tune).side);
  }
  assert.deepEqual(sides, [1, -1, 1, -1], 'one shot per fire interval, alternating guns');
}

// A world with no random asteroids, for controlled cases.
function emptyWorld(seed = 7) {
  const w = new S.World({ ...tune, asteroid: { ...tune.asteroid, targetMass: 0 } }, rng(seed));
  w.drain();
  return w;
}
function rock(w, size, x, y, vx = 0, vy = 0, hp = tune.asteroid.hp[size]) {
  const a = { id: 500 + w.asteroids.size, size, x, y, vx, vy, t0: w.tick, hp, family: 1 };
  w.asteroids.set(a.id, a);
  return a;
}
function placeShip(w, id, x, y, heading) {
  const s = w.addShip(id);
  Object.assign(s, { x, y, heading, travelHeading:heading, chassis:S.FALCON });
  // Skip the drop-in immunity.
  for (let i = 0; i < 2 * tune.net.tickHz + 1; i++) w.step();
  w.drain();
  return s;
}

// --- Mineral-rich rocks collide at asteroid.richRadiusFactor of the normal radius (owner, 29 Nov 2026). ---
for (const size of [0, 1, 2]) {
  assert.equal(S.asteroidRadius({ size, rich: false }, tune), tune.asteroid.radius[size], 'plain rock radius unchanged');
  assert.ok(Math.abs(S.asteroidRadius({ size, rich: true }, tune) - tune.asteroid.radius[size] * tune.asteroid.richRadiusFactor) < 1e-9, 'rich rock radius scaled');
}
assert.ok(tune.asteroid.richRadiusFactor > 0.5 && tune.asteroid.richRadiusFactor < 1, 'rich rocks are smaller');

// --- Shooting a large asteroid: hp drops, then it splits into two mediums. ---
function shootDown(damage, parentV = { vx: 0, vy: 0 }) {
  const t = { ...tune, asteroid: { ...tune.asteroid, targetMass: 0, splitJitter: 0 }, weapon: { ...tune.weapon, damage }, ship: { ...tune.ship, minSpeed: 0 } };
  const w = new S.World(t, rng(3));
  w.drain();
  const s = placeShip(w, 1, 1000, 1000, 0);
  s.speed = 0; // hold still so only bullets reach the rock
  const a = rock(w, 0, 1300, 1000, parentV.vx, parentV.vy, 60);
  const seen = { upserts: [], gone: [] };
  for (let i = 0; i < 300 && w.asteroids.has(a.id); i++) {
    w.stepShip(1, { ...idle, fire: true, thrust: -1 });
    w.step();
    const e = w.drain();
    seen.upserts.push(...e.asteroids);
    seen.gone.push(...e.gone);
  }
  assert(!w.asteroids.has(a.id), 'asteroid destroyed by bullets');
  assert.equal(seen.gone.length, 1);
  const kids = [...w.asteroids.values()];
  assert.equal(kids.length, 2, 'splits into two');
  assert(kids.every((k) => k.size === 1 && k.hp === tune.asteroid.hp[1]), 'pieces are one size smaller with full hp');
  return { kids, seen, s };
}
{
  const { kids, seen } = shootDown(10);
  assert(seen.upserts.some((u) => u.size === 0 && u.hp < 60 && u.hp > 0), 'hp changes are reported before the kill');
  // Shot along +x: both pieces are pushed along +x and fly apart in y.
  const push = tune.asteroid.splitPushPerDamage * 10;
  const spread = tune.asteroid.splitSpreadBase + tune.asteroid.splitSpreadPerDamage * 10;
  // Both guns converge on the locked rock (owner, 15 November): the killing bullet arrives from its
  // wing muzzle, angled in to the rock's centre 300 px ahead.
  const tilt = Math.atan2(tune.weapon.muzzleSide, 300 - tune.weapon.muzzleForward);
  const mean = { vx: (kids[0].vx + kids[1].vx) / 2, vy: (kids[0].vy + kids[1].vy) / 2 };
  near(Math.hypot(mean.vx, mean.vy), push, 1e-6, 'pushed along the shot in proportion to damage');
  near(Math.abs(Math.atan2(mean.vy, mean.vx)), tilt, 1e-6, 'push follows the direction of the killing shot');
  near(Math.hypot(kids[0].vx - mean.vx, kids[0].vy - mean.vy), spread, 1e-6, 'sideways spread');
  near(Math.hypot(kids[1].vx - mean.vx, kids[1].vy - mean.vy), spread, 1e-6, 'pieces fly apart symmetrically');

  // A harder killing hit throws the pieces faster and wider.
  const hard = shootDown(30).kids;
  const hardMean = { vx: (hard[0].vx + hard[1].vx) / 2, vy: (hard[0].vy + hard[1].vy) / 2 };
  near(Math.hypot(hardMean.vx, hardMean.vy), push * 3, 1e-6, 'harder hit: faster along the shot');
  assert(Math.hypot(hard[0].vx - hardMean.vx, hard[0].vy - hardMean.vy) > spread * 1.5, 'harder hit: wider spread');

  // Pieces keep the parent's motion.
  const moving = shootDown(10, { vx: 0, vy: 40 }).kids;
  near((moving[0].vy + moving[1].vy) / 2 - mean.vy, 40, 12, 'pieces inherit the parent velocity');
}

// --- The smallest size just breaks. ---
{
  const w = emptyWorld();
  const a = rock(w, 2, 500, 500);
  const kids = S.splitAsteroid(a, { x: 500, y: 500 }, 1, 0, 10, 0, () => 99, rng(), tune);
  assert.equal(kids.length, 0);
}

// --- Asteroids travel straight and wrap around the planet. ---
{
  const a = { id: 1, size: 0, x: tune.world.width - 10, y: 50, vx: 60, vy: 0, t0: 0, hp: 1 };
  const p = S.asteroidPos(a, tune.net.tickHz, tune); // one second later
  near(p.x, 50, 1e-9, 'wraps past the edge');
  near(S.asteroidPos(a, tune.net.tickHz / 10, tune).x, tune.world.width - 10 + 6, 1e-9, 'straight line');
}

// --- Flying into an asteroid: the ship is hurt and bounced back; the asteroid is smashed and its
// pieces fly on the other way. ---
{
  const w = emptyWorld();
  const s = placeShip(w, 1, 1000, 1000, 0);
  const a = rock(w, 0, 1000 + tune.asteroid.radius[0] + tune.ship.radius + 40, 1000);
  let ev = { gone: [], asteroids: [] };
  for (let i = 0; i < 60 && w.asteroids.has(a.id); i++) {
    w.stepShip(1, idle);
    w.step();
    ev = w.drain();
  }
  assert(!w.asteroids.has(a.id), 'ramming destroys the asteroid outright');
  assert.equal(ev.gone.length, 1);
  const kids = ev.asteroids.filter((k) => k.size === 1);
  assert.equal(kids.length, 2, 'and it splits');
  assert(kids.every((k) => k.vx > 0), 'the pieces are pushed away from the ship (+x)');
  assert(s.kx < 0 && Math.abs(s.ky) < 1e-9, 'the ship is pushed back the other way (-x)');
  near(s.kx, -tune.ship.knockbackSpeed, 1e-9, 'knockback speed');
  // Contact damage goes to the shield first.
  assert.equal(s.shield, S.maxShield(s, tune) - tune.asteroid.contactDamage[0], 'shield takes the contact damage');
  assert.equal(s.hp, tune.ship.maxHp, 'hull untouched while the shield holds');
  // The knockback fades and the ship flies on.
  for (let i = 0; i < tune.net.tickHz * 2; i++) w.stepShip(1, idle);
  assert.equal(s.kx, 0, 'knockback decays to nothing');
}

// Hull presentation metadata follows actual damage, including spillover and invulnerability.
// (A breaking hit is absorbed in full once per recharge cycle: shield 1 vs damage 4 leaves the hull alone.)
for(const [shield,damage,invulnerable,want] of [[10,3,false,false],[3,3,false,false],[1,4,false,false],[0,4,false,true],[0,4,true,false],[0,0,false,false]]){
 const w=emptyWorld(),ship=placeShip(w,1,1000,1000,0);ship.shield=shield;w.invulnerable=invulnerable;
 const before=ship.hp;w['damageShip'](1,ship,damage,0,1000,1000);const hit=w.drain().hits.at(-1);
 assert.equal(hit.hull,want);assert.equal(hit.hull,ship.hp<before);assert.equal(hit.shielded,shield>0);
}

// --- Shield (forgiving, owner 14 November 2026): absorbs first; the hit that breaks it is absorbed in
// full and the hull is then safe for shieldBreakGraceSeconds; this save happens once per recharge
// cycle; recharging starts shieldRegenDelaySeconds after the last hit. ---
{
  const sh = tune.ship;
  const graceTicks = Math.round(sh.shieldBreakGraceSeconds * tune.net.tickHz);
  const w = emptyWorld();
  const a = placeShip(w, 1, 1000, 1000, 0);
  const b = placeShip(w, 2, 1200, 1000, Math.PI / 2);
  a.speed = b.speed = tune.ship.minSpeed;
  // A gun burst into b: record when the shield broke and when the hull was first touched.
  const hits = [];
  let brokeAt = null;
  let hullAt = null;
  for (let i = 0; i < 600 && b.hp === sh.maxHp; i++) {
    a.x = 1000; a.y = 1000; a.heading = 0; a.heat = 0; a.overheated = false;
    b.x = 1200; b.y = 1000;
    w.stepShip(1, { ...idle, thrust:-1, fire: true });
    w.step();
    const ev = w.drain().hits;
    hits.push(...ev);
    if (brokeAt === null && ev.some((h) => h.broke)) brokeAt = w.tick;
    if (b.hp < sh.maxHp) hullAt = w.tick;
  }
  assert(hits.length > 1 && hits.every((h) => h.id === 2));
  assert(hits.every((h) => h.x < 1200 && Math.abs(h.y - 1000) < 40), 'impacts land on the side facing the shooter');
  assert(brokeAt !== null, 'the shield broke');
  const breaker = hits.findIndex((h) => h.broke);
  assert(hits.slice(0, breaker + 1).every((h) => h.shielded && !h.hull), 'up to and including the breaking hit, nothing reaches the hull');
  assert(hullAt - brokeAt >= graceTicks, `hull safe for the break grace (${hullAt - brokeAt} ticks)`);
  assert.equal(b.shield, 0);
  near(sh.maxHp - b.hp, tune.weapon.damage, 1e-9, 'after the grace, the next hit reaches the hull in full');
  const hpAfter = b.hp;
  // Out of the line of fire: no recharge during the delay, then shieldRegenPerSecond of the pool per second.
  b.x = 3000; b.y = 3000;
  near(b.shieldCd, sh.shieldRegenDelaySeconds, 0.1, 'shield cooldown restarted by the last hit');
  const quiet = Math.round(sh.shieldRegenDelaySeconds * tune.net.tickHz);
  for (let i = 0; i < quiet - 2; i++) w.step();
  assert.equal(b.shield, 0, 'no recharge within the delay');
  assert(b.shieldCd > 0, 'cooldown still running');
  for (let i = 0; i < 2 + tune.net.tickHz; i++) w.step();
  near(b.shield, S.shieldRegen(b,tune), S.shieldRegen(b,tune) / tune.net.tickHz + 1e-8, 'recharge rate after the delay');
  assert.equal(b.hp, hpAfter, 'the hull does not regenerate');
  // Once per cycle: break again before it recharges past half and the overflow reaches the hull.
  w.drain();
  assert(b.shield < S.maxShield(b,tune) * sh.shieldGraceRechargeFraction);
  const sBefore = b.shield;
  w['damageShip'](2, b, sBefore + 10, 1, b.x, b.y);
  near(hpAfter - b.hp, 10, 1e-6, 'no second save until the shield recharges past half');
  // Recharged past half: the shield saves again.
  b.shield = S.maxShield(b,tune) * 0.6;
  w.step();
  const hp2 = b.hp;
  w['damageShip'](2, b, b.shield + 30, 1, b.x, b.y);
  assert.equal(b.hp, hp2, 'recharged past half: the breaking hit is absorbed again');
  w['damageShip'](2, b, 20, 1, b.x, b.y);
  assert.equal(b.hp, hp2, 'and the grace protects the hull right after');
}

// --- A ship at 0 hull is destroyed; the killing shot's owner is credited; bullets spare their owner. ---
{
  const w = emptyWorld();
  const a = placeShip(w, 1, 1000, 1000, 0);
  const b = placeShip(w, 2, 1200, 1000, Math.PI / 2);
  a.speed = b.speed = tune.ship.minSpeed;
  let deaths = [];
  for (let i = 0; i < 900 && !deaths.length; i++) {
    a.x = 1000; a.y = 1000; a.heading = 0; // hold the shooter in place, aimed at b
    b.x = 1200; b.y = 1000;
    w.stepShip(1, { ...idle, fire: true });
    w.step();
    deaths = w.drain().deaths;
  }
  assert.equal(deaths.length, 1);
  assert.equal(deaths[0].id, 2, 'the target is destroyed');
  assert.equal(deaths[0].killer, 1, 'and the shooter gets the kill');
  assert(Math.abs(deaths[0].x - 1200) < 1e-6, 'death is reported where it happened');
  assert.equal(a.hp, tune.ship.maxHp);
}

// --- Loot gives less XP than mining (owner, 10 December 2026). ---
{
  const w = new S.World({ ...tune, asteroid: { ...tune.asteroid, targetMass: 0, healthDropChance: 0, healthDropChanceFullHull: 0 } }, rng(9));
  w.drain();
  const s = placeShip(w, 1, 1000, 1000, 0);
  s.speed = 0; w.tune.ship.minSpeed = 0; s.xp = 0;
  w.pickups.set(500, { id: 500, x: 1000, y: 1000, kind: 'mineral', value: 10, from: 0, lockedUntil: 0, expires: w.tick + 999 });
  w.step(); w.drain();
  near(s.xp, 10, 1e-9, 'mined minerals give full XP');
  w.pickups.set(501, { id: 501, x: s.x, y: s.y, kind: 'mineral', value: 10, from: 7, lockedUntil: 0, expires: w.tick + 999 });
  w.step(); w.drain();
  near(s.xp, 10 + 10 * tune.ship.lootXpFactor, 1e-9, 'minerals spilled by a ship give lootXpFactor of the XP');
  assert.equal(tune.ship.lootXpFactor, 0.5);
}

// --- Repair pods are rarer for a breaker at full hull (owner, 10 December 2026). ---
{
  const drops = (hp) => {
    const t = { ...tune, asteroid: { ...tune.asteroid, targetMass: 0, healthDropChance: 1, healthDropChanceFullHull: 0 } };
    const w = new S.World(t, rng(5));
    w.drain();
    const s = placeShip(w, 1, 1000, 1000, 0);
    s.speed = 0; w.tune.ship.minSpeed = 0;
    if (hp !== null) s.hp = hp;
    const r = rock(w, 2, 1300, 1000, 0, 0, 2);
    const got = [];
    for (let i = 0; i < 120 && w.asteroids.has(r.id); i++) { w.stepShip(1, { ...idle, fire: true, thrust: -1 }); w.step(); got.push(...w.drain().pickups); }
    assert(!w.asteroids.has(r.id), 'the rock broke');
    return got.filter((k) => k.kind === 'heal').length;
  };
  assert.equal(drops(null), 0, 'a full-hull breaker uses healthDropChanceFullHull');
  assert.equal(drops(10), 1, 'a damaged breaker uses healthDropChance');
}

// --- Pickups: destroyed asteroids drop minerals (by size) and sometimes a health boost. ---
{
  const t = { ...tune, asteroid: { ...tune.asteroid, targetMass: 0, healthDropChance: 1, healthDropChanceFullHull: 1 } };
  const w = new S.World(t, rng(5));
  w.drain();
  const s = placeShip(w, 1, 1000, 1000, 0);
  s.speed = 0;
  w.tune.ship.minSpeed = 0;
  const r = rock(w, 2, 1300, 1000, 0, 0, 2);
  let pickups = [];
  for (let i = 0; i < 120 && w.asteroids.has(r.id); i++) {
    w.stepShip(1, { ...idle, fire: true, thrust: -1 });
    w.step();
    pickups.push(...w.drain().pickups);
  }
  const heals = pickups.filter((k) => k.kind === 'heal');
  const minerals = pickups.filter((k) => k.kind === 'mineral');
  assert.equal(heals.length, 1, 'a destroyed asteroid dropped a health boost');
  near(minerals.reduce((m, k) => m + k.value, 0), tune.asteroid.mineralYield[2] * tune.asteroid.miningMineralFactor, 0.2, 'and its size of minerals');
  // A health boost heals 25% of the starting hull.
  s.hp = 10;
  s.x = heals[0].x; s.y = heals[0].y;
  for (const k of pickups) if(k.kind!=='heal') w.pickups.delete(k.id);
  w.step();
  const ev = w.drain();
  near(s.hp, 10 + tune.ship.maxHp * tune.asteroid.healthHealFraction, 1e-9, 'heals 25% of the starting hull');
  assert.deepEqual(ev.pickupsGone, [{ id: heals[0].id, by: 1 }]);
  // Unclaimed pickups expire.
  const w2 = new S.World(t, rng(6));
  w2.drain();
  w2.pickups.set(10, { id: 10, x: 3500, y: 3500, kind: 'heal', value: 0, from: 0, lockedUntil: 0, expires: w2.tick + 3 });
  for (let i = 0; i < 4; i++) w2.step();
  assert(!w2.pickups.has(10), 'expires when nobody takes it');
}

// --- Power: minerals are hull, capped; shield maximum and gun damage come from the shop. ---
{
  const sh = tune.ship;
  const w = emptyWorld();
  const s = placeShip(w, 1, 1000, 1000, 0);
  w.pickups.set(1, { id: 1, x: s.x, y: s.y, kind: 'mineral', value: 40, from: 0, lockedUntil: 0, expires: w.tick + 100 });
  w.step();
  assert.equal(s.hp, sh.maxHp, 'mining does not increase combat hull');assert.equal(S.mineralBalance(s,tune),40,'mining credits the wallet');
  assert.equal(S.maxShield(s, tune), sh.maxShield + sh.fighterShieldBonus, 'but do not raise the shield maximum');
  w.pickups.set(2, { id: 2, x: s.x, y: s.y, kind: 'mineral', value: 100000, from: 0, lockedUntil: 0, expires: w.tick + 100 });
  w.step();
  assert.equal(s.hp,sh.maxHp,'carried money never grants health');assert.equal(s.hullMax,sh.powerCap,'wallet storage remains capped');
  // Scaling: nothing at the start, full effect at the cap, square-root growth in between.
  assert.equal(S.powerLevel(sh.maxHp, tune), 0);
  assert.equal(S.powerLevel(sh.powerCap, tune), 1);
  near(S.powerLevel(sh.maxHp + (sh.powerCap - sh.maxHp) / 4, tune), 0.5, 1e-9, 'diminishing returns');
  near(S.topSpeed(sh.powerCap, tune), sh.maxSpeed * (1 - sh.speedPenaltyAtCap), 1e-9, 'capped ship is slower');
  near(S.shipRadius(sh.powerCap, tune), sh.radius * (1 + sh.radiusBonusAtCap), 1e-9, 'and bigger');
  near(S.damageScale(s, tune), 1, 1e-9, 'power alone does not raise damage');
  s.shieldTier = 2;
  s.damageTier = 3;
  assert.equal(S.maxShield(s, tune), sh.maxShield + sh.fighterShieldBonus + 2 * tune.shop.shieldPerTier, 'shield tiers raise the maximum');
  near(S.damageScale(s, tune), 1 + 3 * tune.shop.damagePerTier, 1e-9, 'damage tiers raise damage');
  // A capped ship cannot reach the old top speed.
  const fast = falcon(0, 0, 0, sh.maxSpeed);
  fast.hp = fast.hullMax = sh.powerCap;
  // Over the cap it slows at the braking rate (no snap), then holds the cap.
  S.stepShip(fast, { ...idle, thrust: 1 }, 1 / tune.net.tickHz, tune);
  near(fast.speed, sh.maxSpeed - sh.braking / tune.net.tickHz, 1e-9, 'excess speed bleeds off at the braking rate');
  for (let i = 0; i < tune.net.tickHz; i++) S.stepShip(fast, { ...idle, thrust: 1 }, 1 / tune.net.tickHz, tune);
  near(fast.speed, S.topSpeed(sh.powerCap, tune), 1e-9, 'speed capped by power');
  // Larger shield pools recover at the capped capacity-scaled rate.
  s.shield = 0;
  for (let i = 0; i < tune.net.tickHz; i++) w.step();
  near(s.shield, S.shieldRegen(s, tune), 1, 'regen respects the absolute cap');
}

// --- Spills: hull damage spills minerals the victim cannot take straight back; death spills a share of all. ---
{
  const sh = tune.ship;
  const w = emptyWorld();
  const a = placeShip(w, 1, 1000, 1000, 0);
  const b = placeShip(w, 2, 1200, 1000, Math.PI / 2);
  a.speed = b.speed = sh.minSpeed;
  b.shield = 0;
  b.hp = b.hullMax = 200;
  const added = [];
  let killed = null;
  for (let i = 0; i < 900 && !killed; i++) {
    a.x = 1000; a.y = 1000; a.heading = 0;
    b.x = 1200; b.y = 1000; b.shield = 0;
    w.stepShip(1, { ...idle, fire: true });
    w.step();
    const ev = w.drain();
    added.push(...ev.pickups);
    if (ev.deaths.length) killed = ev.deaths[0];
  }
  assert(killed && killed.id === 2, 'b destroyed');
  const spilled = added.filter((k) => k.kind === 'mineral').reduce((m, k) => m + k.value, 0); // gold (salvage) is checked in its own section
  // Hull spills while alive (half of the 200 lost) plus half of what was left at the killing blow.
  assert(spilled >= 200 * sh.hullSpillFraction * 0.8 && spilled <= 200, `spilled minerals (${spilled.toFixed(1)})`);
  assert(added.every((k) => k.kind === 'mineral' || k.kind === 'salvage'));
  // b was locked out of its own spill (it never grew back while being shot).
  assert(w.pickups.size > 0);
  // Bullets of a ship with bought damage tiers hit harder.
  const w2 = emptyWorld();
  const big = placeShip(w2, 1, 1000, 1000, 0);
  const tgt = placeShip(w2, 2, 1200, 1000, Math.PI / 2);
  big.damageTier = 4;
  tgt.shieldTier = 4;
  const full = S.maxShield(tgt, tune);
  tgt.shield = full;
  for (let i = 0; i < 60 && tgt.shield === full; i++) {
    // The target is held in place, so it must not look like it is moving (the guns lead movers).
    big.x = 1000; big.y = 1000; big.heading = 0; tgt.x = 1200; tgt.y = 1000; tgt.speed = 0;
    w2.stepShip(1, { ...idle, fire: true });
    w2.step();
  }
  near(full - tgt.shield, tune.weapon.damage * (1 + 4 * tune.shop.damagePerTier), 1e-6, 'damage per hit with 4 damage tiers');
}

// --- Turret shop: tier i needs floors[i] power and costs costs[i] minerals; 4 at most. Then turrets
// turn at a capped rate, keep to their range, prefer ships, and do turret.damage. ---
{
  const tt = tune.turret;
  const base = tune.ship.maxHp;
  {
    const sp = tune.shop;
    const w = emptyWorld();
    const s = placeShip(w, 1, 1000, 1000, 0);
    assert.equal(s.turrets, 0, 'a fresh ship has no turrets');
    assert.equal(w.buy(1, 0, 0), false, 'below the floor: no sale');
    s.hp=base;s.hullMax=base+sp.turretFloors[0];
    assert.equal(w.buy(1, 0, 1), false, 'wrong tier (a stale or repeated tap): no sale');
    assert.equal(w.buy(1, 0, 0), true, 'at the floor: sold');
    assert.equal(S.mineralBalance(s,tune),sp.turretFloors[0]-sp.turretCosts[0],'paid from wallet');
    assert.equal(s.hp,base,'buying cannot reduce health');
    assert.equal(s.turrets, 1);
    assert.equal(w.buy(1, 0, 0), false, 'the same tap again buys nothing');
    s.hp=base;s.hullMax=100000;
    for (let tier = 1; tier < 4; tier++) assert.equal(w.buy(1, 0, tier), true);
    assert.equal(s.turrets, 4);
    assert.equal(w.buy(1, 0, 4), false, '4 at most');
    // Shield and gun upgrades work the same way, each on its own tier track.
    for (let tier = 0; tier < 4; tier++) assert.equal(w.buy(1, 1, tier), true);
    for (let tier = 0; tier < 4; tier++) assert.equal(w.buy(1, 2, tier), true);
    assert.deepEqual([s.shieldTier, s.damageTier], [4, 4]);
    assert.equal(w.buy(1, 6, 0), false, 'unknown item');
    // The shield refills up to its new maximum over time.
    s.shield = 0;
    for (let i = 0; i < Math.ceil(tune.net.tickHz*(S.maxShield(s,tune)/S.shieldRegen(s,tune)+tune.ship.shieldRegenDelaySeconds+1)); i++) w.step();
    assert.equal(s.shield, S.maxShield(s, tune), 'shield refills to the bought maximum');
  }
  // One turret, a rock just inside range behind the ship: the turret turns at its capped rate, then fires.
  const w = emptyWorld();
  const s = placeShip(w, 1, 1000, 1000, 0);
  s.speed = 0;
  w.tune.ship.minSpeed = 0;
  s.hp = base;
  s.turrets = 1;
  s.shield = S.maxShield(s, tune);
  const mount = S.turretPosition(s, 0, tune);
  const target = rock(w, 0, mount.x - (tt.range + tune.asteroid.radius[0] - 20), mount.y, 0, 0, 1000);
  const shots = [];
  let firstShot = -1;
  for (let i = 0; i < 60; i++) {
    w.stepShip(1, { ...idle, thrust: -1 });
    w.step();
    const ev = w.drain();
    const mine = ev.shots.filter((x) => x.side >= S.TURRET_SIDE);
    if (mine.length && firstShot < 0) firstShot = i;
    shots.push(...mine);
  }
  // Turning half a circle at turnRate takes at least PI / turnRate seconds.
  assert(firstShot >= Math.floor((Math.PI - tt.aimTolerance) / tt.turnRate * tune.net.tickHz) - 1, `turret turned at its capped rate (${firstShot} steps)`);
  assert(shots.length >= 2 && shots.every((x) => x.side === S.TURRET_SIDE && x.vx < 0), 'it fires at the rock behind');
  // Out of range: nothing to shoot.
  const w2 = emptyWorld();
  const s2 = placeShip(w2, 1, 1000, 1000, 0);
  s2.speed = 0;
  w2.tune.ship.minSpeed = 0;
  s2.turrets = 1;
  rock(w2, 2, 1000, 1000 + tt.range + tune.asteroid.radius[2] + 60, 0, 0, 1000);
  let fired = 0;
  for (let i = 0; i < 90; i++) {
    w2.stepShip(1, { ...idle, thrust: -1 });
    w2.step();
    fired += w2.drain().shots.length;
  }
  assert.equal(fired, 0, 'nothing in range, no shots');
  // Ships first, and the shots are weak: the enemy shield loses turret.damage per hit.
  const w3 = emptyWorld();
  const a = placeShip(w3, 1, 1000, 1000, 0);
  const b = placeShip(w3, 2, 1000, 1250, 0);
  a.speed = b.speed = 0;
  w3.tune.ship.minSpeed = 0;
  a.turrets = 1;
  rock(w3, 0, 1000, 760, 0, 0, 1000);
  const full = b.shield;
  const shots3 = [];
  for (let i = 0; i < 90 && b.shield === full; i++) {
    a.x = 1000; a.y = 1000; b.x = 1000; b.y = 1250;
    w3.stepShip(1, { ...idle, thrust: -1 });
    w3.stepShip(2, { ...idle, thrust: -1 });
    w3.step();
    shots3.push(...w3.drain().shots);
  }
  assert(shots3.length && shots3.every((x) => x.vy > 0), 'turret prefers the enemy ship over a rock');
  near(full - b.shield, tt.damage, 1e-9, 'turret shots do turret.damage');
}

// --- Aim assist: shots bend toward a target in the cone, at most assistMaxDeg; ships before rocks. ---
{
  const t = assistTune;
  const w0 = t.weapon;
  const dir = 0;
  const deg = (r) => (r * 180) / Math.PI;
  const at = (angleDeg, dist) => ({ x: 1000 + Math.cos((angleDeg * Math.PI) / 180) * dist, y: 1000 + Math.sin((angleDeg * Math.PI) / 180) * dist });
  near(S.assistDirection(1000, 1000, dir, [], t), 0, 1e-12, 'nothing to aim at: straight');
  near(deg(S.assistDirection(1000, 1000, dir, [{ ...at(3, 300), ship: false }], t)), 3, 1e-9, 'small offsets are corrected fully');
  near(deg(S.assistDirection(1000, 1000, dir, [{ ...at(w0.assistConeDeg - 1, 300), ship: false }], t)), w0.assistMaxDeg, 1e-9, 'bending is capped');
  near(S.assistDirection(1000, 1000, dir, [{ ...at(w0.assistConeDeg + 2, 300), ship: true }], t), 0, 1e-12, 'outside the cone: ignored');
  near(S.assistDirection(1000, 1000, dir, [{ ...at(2, w0.assistRange + 50), ship: true }], t), 0, 1e-12, 'out of range: ignored');
  near(deg(S.assistDirection(1000, 1000, dir, [{ ...at(1, 200), ship: false }, { ...at(-4, 400), ship: true }], t)), -4, 1e-9, 'a ship wins over a closer rock');
}

// --- Wallet transactions are independent of combat hull, including damaged ships. ---
{
 const w=emptyWorld(),s=placeShip(w,1,1000,1000,0),sp=tune.shop;
 s.hullMax=200;s.hp=20;s.shield=10;
 w.pickups.set(1,{id:1,x:s.x,y:s.y,kind:'mineral',value:100,from:0,lockedUntil:0,expires:w.tick+100});w.step();
 assert.deepEqual([s.hp,s.hullMax],[20,300],'minerals credit money and never repair/grow hull');assert(s.shield<11,'mining is not instant shield healing');
 assert(w.buy(1,0,0));assert.deepEqual([s.hp,s.hullMax],[20,300-sp.turretCosts[0]],'damaged ship buys without losing health');
 s.hp=tune.ship.maxHp;const before=s.hullMax;assert(w.buy(1,1,0));assert.equal(s.hp,tune.ship.maxHp,'full hull remains full after buying');assert.equal(s.hullMax,before-sp.shieldCosts[0]);
 s.hp=5;assert(w.buy(1,2,0),'low-health ships can spend their money');assert.equal(s.hp,5);
}

// --- Gun upgrades: each tier holds gunHeatPerTier more heat, so more shots before the lock. ---
{
  const dt = 1 / tune.net.tickHz;
  const shotsToLock = (tier) => {
    const sh = falcon(0, 0, 0, tune.ship.cruiseSpeed);
    sh.hp = sh.hullMax = tune.ship.maxHp;
    sh.damageTier = tier;
    let n = 0;
    for (let i = 0; i < 1000 && !sh.overheated; i++) {
      const before = sh.shots;
      S.stepShip(sh, { ...idle, fire: true }, dt, tune);
      if (sh.shots !== before) n++;
    }
    return n;
  };
  near(S.heatCapacity({ damageTier: 2 }, tune), 1 + 2 * tune.shop.gunHeatPerTier, 1e-12);
  assert(shotsToLock(4) > shotsToLock(0) * 1.1 && shotsToLock(4) <= shotsToLock(0) * 1.3, `4 gun tiers give a bounded burst extension (${shotsToLock(0)} → ${shotsToLock(4)} shots)`);
}

// --- Overheat: firing heats the guns; at full they lock until cooled to unlockHeat. ---
{
  const w0 = tune.weapon;
  const dt = 1 / tune.net.tickHz;
  const sh = falcon(0, 0, 0, tune.ship.cruiseSpeed);
  sh.hp = sh.hullMax = tune.ship.maxHp;
  let shots = 0;
  let steps = 0;
  while (!sh.overheated && steps < 600) {
    const before = sh.shots;
    S.stepShip(sh, { ...idle, fire: true }, dt, tune);
    if (sh.shots !== before) shots++;
    steps++;
  }
  assert(sh.overheated, 'holding fire overheats');
  const seconds = steps * dt;
  assert(seconds > 1.5 && seconds < 2.6, `about 2 s of fire to overheat (${seconds.toFixed(2)} s, ${shots} shots)`);
  // Locked: no shots until heat is back down to unlockHeat.
  const lockedAt = sh.shots;
  let lockSteps = 0;
  while (sh.overheated && lockSteps < 600) {
    S.stepShip(sh, { ...idle, fire: true }, dt, tune);
    lockSteps++;
  }
  assert(sh.shots - lockedAt <= 1, 'no shots while overheated (the step it unlocks may fire)');
  near(lockSteps * dt, (1 - w0.unlockHeat) / w0.coolPerSecond, 2 * dt, 'lock lasts until cooled to unlockHeat');
  // Short bursts never lock.
  const b = falcon(0, 0, 0, tune.ship.cruiseSpeed);
  for (let i = 0; i < 30 * tune.net.tickHz; i++) S.stepShip(b, { ...idle, fire: i % 60 < 20 }, dt, tune);
  assert(!b.overheated, 'bursts with pauses stay cool');
}


// --- Dash ram: once per dash, scaled damage to the target, a bump to the rammer, both pushed apart. ---
{
  const w = emptyWorld();
  const a = placeShip(w, 1, 1000, 1000, 0);
  const b = placeShip(w, 2, 1000 + 3 * tune.ship.radius + 120, 1000, 0);
  a.speed = b.speed = tune.ship.minSpeed;
  const bFull = b.hp + b.shield;
  const aFull = a.hp + a.shield;
  let rams = [];
  // The boost starts after the charge, then closes the gap.
  for (let i = 0; i < 2 * tune.net.tickHz; i++) {
    w.stepShip(1, { ...idle, thrust:-1, dash: i === 0 });
    w.stepShip(2, {...idle,thrust:-1});
    w.step();
    const got = w.drain().rams;
    if (got.length && !rams.length) var push = { a: a.kx, b: b.kx };
    rams.push(...got);
  }
  assert.equal(rams.length, 1, 'one ram per dash');
  assert.deepEqual([rams[0].id, rams[0].target], [1, 2]);
  // Owner, 16 November 2026: the target takes the ram straight to its hull (its shield untouched);
  // the rammer takes the same on its shield with no overflow (its hull untouched). The rammer may
  // pick up the minerals the target spills, so its own totals are not compared exactly.
  near(tune.ship.maxHp - b.hp, tune.ship.dashRamDamage, 1e-6, 'ram damage goes straight to the target hull');
  near(b.shield, S.maxShield(b, tune), 1e-6, 'the target shield is skipped');
  assert(a.hp >= tune.ship.maxHp && a.shield < S.maxShield(a, tune), 'the rammer takes it on its shield only');
  void bFull; void aFull;
  {
    // A rammer whose shield is down takes it on the hull; a partial shield takes what it can, no overflow.
    const w2 = emptyWorld();
    const r = placeShip(w2, 1, 500, 500, 0);
    r.arrival = 0;
    r.shield = 0;
    w2['damageShip'](1, r, 20, 2, r.x, r.y, 'shield');
    near(r.hp, tune.ship.maxHp - 20, 1e-6, 'shield down: the rammer hull takes it');
    const q = placeShip(w2, 3, 900, 900, 0);
    q.arrival = 0;
    q.shield = 5;
    w2['damageShip'](3, q, 40, 2, q.x, q.y, 'shield');
    assert(q.shield === 0 && q.hp === tune.ship.maxHp, 'a partial shield takes what it can, nothing spills to the hull');
  }
  assert(push.b > 0 && push.a <= 0, 'pushed apart');
  // Gun upgrades make rams hit harder too.
  near(S.damageScale({ ...a, damageTier: 2 }, tune), 1 + 2 * tune.shop.damagePerTier, 1e-9);
}

// --- Swept collision: a dashing ship moving further than a rock's size per step still hits it. ---
{
  const w = emptyWorld();
  const s = placeShip(w, 1, 1000, 1000, 0);
  // A small rock just past where the ship is now; the next step jumps clean over it.
  const r = rock(w, 2, 1000 + 120, 1000, 0, 0);
  s.speed = 0;
  s.dashTime = 1;
  s.hp = s.hullMax = 500;
  w.tune.ship.minSpeed = 0;
  const jump = 240 * tune.net.tickHz; // 240 px in one step, far more than ship + rock size
  s.speed = jump;
  w.stepShip(1, { ...idle, thrust: 0 });
  w.step();
  assert(!w.asteroids.has(r.id), 'the rock in the path was hit, not skipped');
}

// --- Bots: decisions (fight, flee, farm, buy) and the room rules (Planet A only, only with players). ---
{
  const bt = tune.bots;
  const fixed = () => 0.5; // no wobble, no random dashes or buys
  // Fight: an enemy ahead in range, guns cool: aim at it and fire.
  {
    const w = emptyWorld();
    const bot = placeShip(w, 1, 1000, 1000, 0);
    placeShip(w, 2, 1500, 1000, Math.PI / 2).speed = 0;
    const brain = S.newBrain(fixed);
    const first = S.botThink(1, bot, w, brain, tune, fixed).input;
    assert(!first.fire, 'a newcomer is not shot at instantly (reaction time)');
    let input = first;
    for (let i = 0; i < Math.ceil((bt.reactionSeconds + bt.reactionJitterSeconds) * tune.net.tickHz) + 1; i++) {
      w.tick++;
      input = S.botThink(1, bot, w, brain, tune, fixed).input;
    }
    assert(Math.abs(input.aim) < 0.1 && input.fire, 'engages an enemy ahead after reacting');
    // It aims at where it last saw the target, not where the target is now.
    const tgt = w.ships.get(2);
    const seenAt = brain.seen.at;
    tgt.y += 200; // the target jumps sideways between two reads
    const stale = w.tick + 1 - seenAt < bt.perceptionSeconds * tune.net.tickHz ? S.botThink(1, bot, w, brain, tune, fixed).input : null;
    if (stale) assert(Math.abs(stale.aim) < 0.1, 'between reads it aims at the old picture');
    tgt.y -= 200;
    // Attention span: after attentionSeconds on one fight it wanders off for distractedSeconds.
    w.tick = brain.engagedSince + Math.ceil(bt.attentionSeconds * tune.net.tickHz) + 1;
    S.botThink(1, bot, w, brain, tune, fixed);
    assert(brain.target === 0 && brain.distractedUntil > w.tick, 'gets bored and leaves the fight');
    // Only one bot hunts a pilot at a time.
    const other = S.newBrain(fixed);
    other.target = 2;
    const third = S.newBrain(fixed);
    S.botThink(1, bot, Object.assign(w, {}), third, tune, fixed, [other, third]);
    assert.equal(third.target, 0, 'a pilot already hunted by a bot is left alone');
  }
  // Bursts: near the heat limit it holds fire until cooled.
  {
    const w = emptyWorld();
    const bot = placeShip(w, 1, 1000, 1000, 0);
    placeShip(w, 2, 1500, 1000, 0);
    bot.heat = bt.burstHeat + 0.01;
    const brain = Object.assign(S.newBrain(fixed), { target: 2, reactAt: 0, engagedSince: w.tick }); // already in the fight
    assert(!S.botThink(1, bot, w, brain, tune, fixed).input.fire, 'stops at the burst heat');
    bot.heat = bt.resumeHeat - 0.01;
    assert(S.botThink(1, bot, w, brain, tune, fixed).input.fire, 'resumes once cooled');
  }
  // Flee: badly hurt, it turns away from the threat at full throttle.
  {
    const w = emptyWorld();
    const bot = placeShip(w, 1, 1000, 1000, 0);
    placeShip(w, 2, 1300, 1000, 0);
    bot.hp = bot.hullMax * (bt.fleeHullFraction - 0.1);
    const { input } = S.botThink(1, bot, w, Object.assign(S.newBrain(fixed), { target: 2, reactAt: 0, engagedSince: w.tick }), tune, fixed);
    assert(Math.abs(Math.abs(input.aim) - Math.PI) < 0.1 && input.thrust === 1 && !input.fire, 'flees when hurt');
  }
  // Farm: no enemy, a rock in range: shoot it; a mineral nearby: go for it.
  {
    const w = emptyWorld();
    const bot = placeShip(w, 1, 1000, 1000, 0);
    rock(w, 0, 1500, 1000, 0, 0);
    assert(S.botThink(1, bot, w, S.newBrain(fixed), tune, fixed).input.fire, 'shoots rocks when idle');
    w.pickups.set(7, { id: 7, x: 1000, y: 1300, kind: 'mineral', value: 5, from: 0, lockedUntil: 0, expires: w.tick + 100 });
    const go = S.botThink(1, bot, w, S.newBrain(fixed), tune, fixed).input;
    assert(Math.abs(go.aim - Math.PI / 2) < 0.1, 'goes for minerals');
  }
  // Leaving (owner, 15 November): strong enough or long enough on the planet, a bot warps out once
  // its lockdown is over, and just flies on while warping. Not before the lockdown ends.
  {
    const w = emptyWorld();
    const bot = placeShip(w, 1, 1000, 1000, 0);
    bot.hp = bot.hullMax = bt.warpPower;
    bot.lockdown = 5;
    assert(!S.botThink(1, bot, w, S.newBrain(fixed), tune, fixed).input.warp, 'no warp during lockdown');
    bot.lockdown = 0;
    assert(S.botThink(1, bot, w, S.newBrain(fixed), tune, fixed).input.warp, 'a strong bot warps out');
    bot.warping = true;
    const flying = S.botThink(1, bot, w, S.newBrain(fixed), tune, fixed).input;
    assert(!flying.warp && flying.thrust === 1 && !flying.fire, 'while warping it does not cancel, just flies on');
    bot.warping = false;
    bot.hp = bot.hullMax = tune.ship.maxHp;
    const old = { ...S.newBrain(fixed), bornAt: w.tick - bt.warpAfterSeconds * tune.net.tickHz };
    assert(S.botThink(1, bot, w, old, tune, fixed).input.warp, 'a bot that has been around long enough warps out');
    assert(!S.botThink(1, bot, w, { ...S.newBrain(fixed), bornAt: w.tick }, tune, fixed).input.warp, 'a new weak bot stays');
  }
  // Evolve: a bot that qualifies for the Battlecruiser takes it.
  {
    const w = emptyWorld();
    const bot = placeShip(w, 1, 1000, 1000, 0);
    bot.hp=tune.ship.maxHp;bot.hullMax=tune.ship.maxHp+tune.battlecruiser.powerFloor+10;
    Object.assign(bot, { turrets: 2, shieldTier: 2, damageTier: 4 });
    const { buy } = S.botThink(1, bot, w, { ...S.newBrain(() => 0), bornAt: w.tick }, tune, () => 0);
    assert(buy && buy.item === 5 && w.buy(1, buy.item, buy.tier) && bot.chassis === 2, 'a qualifying bot evolves');
  }
  // Shop: buys what it can afford (rng below the 2% gate).
  {
    const w = emptyWorld();
    const bot = placeShip(w, 1, 1000, 1000, 0);
    bot.hp = bot.hullMax = 300;
    const { buy } = S.botThink(1, bot, w, S.newBrain(() => 0), tune, () => 0);
    assert(buy && w.buy(1, buy.item, buy.tier), 'buys an affordable upgrade');
  }
  // Room: bots only on a bot planet, only while a player is there; they respawn after dying.
  {
    class Sock extends EventTarget { sent = []; send(v) { this.sent.push(v); } close() { this.dispatchEvent(new Event('close')); } }
    const ships = (room) => room.world.ships.size;
    const pvp = new S.Room(1);
    pvp.setBots(false);
    pvp.join(new Sock(), 'P');
    pvp.stop();
    for (let i = 0; i < 30; i++) pvp.step();
    assert.equal(ships(pvp), 1, 'no bots on the PvP planet');
    const room = new S.Room();
    room.setBots(true);
    room.stop();
    for (let i = 0; i < 10; i++) room.step();
    assert.equal(ships(room), 0, 'no bots without players');
    const sock = new Sock();
    room.join(sock, 'P');
    room.stop();
    for (let i = 0; i < 30; i++) room.step();
    assert.equal(ships(room), 1 + bt.count, 'bots join with a player');
    // Bots spread out over the planet instead of arriving on top of the player (owner).
    {
      const W = tune.world.width;
      const d = (p, q) => Math.hypot(S.wrapDelta(p.x, q.x, W), S.wrapDelta(p.y, q.y, tune.world.height));
      const player = [...room.players.values()][0].ship;
      const bots = [...room.bots.values()].map((b) => b.ship);
      const nearPlayer = Math.min(...bots.map((b) => d(b, player)));
      assert(nearPlayer > 900, `bots spawn well away from the player (${nearPlayer.toFixed(0)} px)`);
      let nearBot = Infinity;
      for (let i = 0; i < bots.length; i++) for (let j = i + 1; j < bots.length; j++) nearBot = Math.min(nearBot, d(bots[i], bots[j]));
      assert(nearBot > 600, `bots spread apart (${nearBot.toFixed(0)} px)`);
    }
    const roster = JSON.parse(sock.sent.filter((m) => typeof m === 'string').map((m) => JSON.parse(m)).filter((m) => m.type === 'roster').map((m) => JSON.stringify(m)).pop());
    assert.equal(roster.players.filter((r) => r.name.startsWith('BOT ')).length, bt.count, 'bots are on the leaderboard');
    // Destroy one bot: it is replaced after respawnSeconds.
    const botId = [...room.bots.keys()][0];
    room.world.ships.get(botId).arrival = 0; // Destruction fixture starts after the entrance.
    room.world.ships.get(botId).hp = 1;
    room.world.ships.get(botId).shield = 0;
    room.world['damageShip'](botId, room.world.ships.get(botId), 10, 0, 0, 0);
    room.step();
    assert(!room.bots.has(botId), 'a destroyed bot leaves');
    room.world.invulnerable = true; // the rest keep fighting while we wait; no other losses meanwhile
    for (let i = 0; i < bt.respawnSeconds * tune.net.tickHz + 5; i++) room.step();
    assert.equal(room.bots.size, bt.count, 'and is replaced after respawnSeconds');
    // A dropped connection keeps the ship (and the bots) for the reconnect grace, then all go.
    sock.close();
    room.step();
    assert.equal(ships(room), 1 + bt.count, 'a dropped pilot keeps the ship during the grace period');
    for (let i = 0; i < tune.net.reconnectGraceSeconds * tune.net.tickHz + 2 && room.players.size; i++) room.step();
    assert.equal(ships(room), 0, 'bots leave with the last player once the grace runs out');
  }
}

// --- Older published live settings upgrade: missing fields filled; the hull pool split into hull + shield. ---
{
  const L = S.liveConfig;
  const base = L.defaultConfig();
  const old = structuredClone(base);
  old.tune.ship.maxHp = 100;
  for (const k of ['maxShield', 'shieldRegenDelaySeconds', 'shieldRegenPerSecond', 'knockbackSpeed', 'knockbackDecayPerSecond']) delete old.tune.ship[k];
  for (const k of ['healthDropChance', 'healthDropChanceFullHull', 'healthHealFraction', 'pickupLifeSeconds', 'pickupRadius']) delete old.tune.asteroid[k];
  delete old.clientTune.touch.markerThrustCurve;
  old.clientTune.touch.speedBand = 40; // a field the game has since removed
  // Settings published while the dash was removed (12 Nov): no dash fields, an extra fire margin.
  for (const k of ['dashSpeed', 'dashDuration', 'dashCooldown']) delete old.tune.ship[k];
  for (const k of ['dashButtonRadius', 'dashButtonMargin']) delete old.clientTune.touch[k];
  old.clientTune.touch.fireButtonMargin = 34;
  delete old.clientTune.render.thrusterTopSpeedStretch;
  delete old.tune.turret; // published before turrets existed
  for (const k of ['heatPerShot', 'coolPerSecond', 'unlockHeat']) delete old.tune.weapon[k];
  for (const k of ['dashRamDamage', 'dashRamSelfDamage']) delete old.tune.ship[k];
  old.tune.ship.dashSpeed = 450; // replaced by dashSpeedFactor
  for (const k of ['dashSpeedFactor', 'dashChargeSeconds']) delete old.tune.ship[k];
  const up = L.validateConfig(old);
  assert.equal(up.tune.ship.maxHp, 50, 'old hull pool halved');
  assert.equal(up.tune.ship.maxShield, 50, 'the other half becomes shield');
  assert.equal(up.tune.asteroid.healthHealFraction, base.tune.asteroid.healthHealFraction, 'new fields get defaults');
  assert.equal(up.tune.asteroid.healthDropChanceFullHull, base.tune.asteroid.healthDropChanceFullHull, 'full-hull drop chance gets its default');
  {
    // Loot epoch: an old record (no lootXpFactor) takes the new death spill once; a newer record keeps owner edits.
    const legacy = structuredClone(base); delete legacy.tune.ship.lootXpFactor; legacy.tune.ship.deathSpillFraction = 1;
    const a = L.upgradeConfig(legacy);
    assert.equal(a.tune.ship.deathSpillFraction, base.tune.ship.deathSpillFraction, 'loot epoch applies the half death spill');
    assert.equal(a.tune.ship.lootXpFactor, base.tune.ship.lootXpFactor);
    const edited = structuredClone(base); edited.tune.ship.deathSpillFraction = .8;
    assert.equal(L.upgradeConfig(edited).tune.ship.deathSpillFraction, .8, 'later owner edits survive');
  }
  assert(!('speedBand' in up.clientTune.touch), 'removed fields are dropped');
  assert.equal(up.tune.ship.dashSpeed, base.tune.ship.dashSpeed, 'dash settings come back from the defaults');
  assert(!('fireButtonMargin' in up.clientTune.touch), 'the removed fire margin is dropped');
  assert.equal(up.clientTune.render.thrusterTopSpeedStretch, base.clientTune.render.thrusterTopSpeedStretch);
  assert.deepEqual(up.tune.turret, base.tune.turret, 'turret settings come from the defaults');
  assert.equal(up.tune.weapon.heatPerShot, base.tune.weapon.heatPerShot, 'overheat settings come from the defaults');
  assert(!('dashSpeed' in up.tune.ship) && up.tune.ship.dashSpeedFactor === base.tune.ship.dashSpeedFactor, 'dash settings move to the charge-and-boost dash');
  // A record from the auto-turret days (massPerTurret, max) loses those and gains the shop tiers.
  const auto = structuredClone(base);
  auto.tune.turret = { massPerTurret: 100, max: 4, ...base.tune.turret };
  auto.tune.ship.damageBonusAtCap = 2; // power used to scale damage
  delete auto.tune.shop;
  const upAuto = L.validateConfig(auto);
  assert(!('massPerTurret' in upAuto.tune.turret) && !('damageBonusAtCap' in upAuto.tune.ship), 'old power-scaling settings are dropped');
  assert.deepEqual(upAuto.tune.shop, base.tune.shop, 'the shop comes from the defaults');
  assert.deepEqual(L.validateConfig(base), base, 'current settings pass unchanged');
}

// --- Player names. ---
assert.equal(S.cleanName('  Ace\u0007  Pilot  '), 'Ace Pilot');
assert.equal(S.cleanName('a'.repeat(40)).length, 16);
assert.equal(S.cleanName(null), '');

// --- Population: stocked to the target mass, never on top of a ship or the drop zone. ---
{
  const w = new S.World(tune, rng(11));
  const mass = [...w.asteroids.values()].reduce((m, a) => m + S.asteroidMass(a.size), 0);
  assert.equal(mass, tune.asteroid.targetMass, 'initial population');
  for (const a of w.asteroids.values()) {
    const d = Math.hypot(a.x - tune.world.width / 2, a.y - tune.world.height / 2);
    assert(d >= tune.asteroid.spawnClearRadius, 'drop zone kept clear');
  }
}

// --- Ship bumps (owner, 15 November 2026): ships touching outside a dash bounce apart and both take
// bumpDamage (shield first); the same pair cannot bump again for contactGraceSeconds. ---
{
  const w = emptyWorld();
  const a = w.addShip(1);
  const b = w.addShip(2);
  Object.assign(a, { x: 1000, y: 1000, heading: 0, speed: 0, kx: 0, ky: 0 });
  Object.assign(b, { x: 1020, y: 1000, heading: Math.PI, speed: 0, kx: 0, ky: 0 });
  const shields = [a.shield, b.shield];
  w.stepShip(1, idle);
  w.stepShip(2, idle);
  w.step();
  assert(a.kx < 0 && b.kx > 0, 'bumped ships are pushed apart');
  near(shields[0] - a.shield + (a.hullMax - a.hp), tune.ship.bumpDamage, 1e-9, 'each takes bumpDamage');
  near(shields[1] - b.shield + (b.hullMax - b.hp), tune.ship.bumpDamage, 1e-9, 'both of them');
  const bumpHits = w.drain().hits;
  assert(bumpHits.some((h) => h.id === 2 && h.by === 1) && bumpHits.some((h) => h.id === 1 && h.by === 2), 'hits name the attacker (target health bar)');
  Object.assign(a, { x: 1000, y: 1000 });
  Object.assign(b, { x: 1020, y: 1000 });
  const after = [a.shield, b.shield];
  w.stepShip(1, idle);
  w.stepShip(2, idle);
  w.step();
  assert.deepEqual([a.shield, b.shield], after, 'no second bump within the grace');
}

// --- Cargo hold (owner, 15 November 2026): at most salvage.cargoMax carried; a full ship leaves gold
// where it lies, a nearly full one takes what fits, and mining stops adding salvage. ---
{
  const w = emptyWorld();
  const s = placeShip(w, 1, 1000, 1000, 0);
  const cap = tune.salvage.cargoMax;
  s.speed = 0;
  s.salvage = cap - 5;
  w.pickups.set(901, { id: 901, x: 1000, y: 1000, kind: 'salvage', value: 20, from: 0, lockedUntil: 0, expires: w.tick + 100, salvage: 0 });
  w.stepShip(1, idle);
  w.step();
  assert.equal(s.salvage, cap, 'a nearly full hold takes what fits');
  assert(w.pickups.has(901) && Math.abs(w.pickups.get(901).value - 15) < 1e-9, 'the rest stays on the ground');
  w.stepShip(1, idle);
  w.step();
  assert.equal(s.salvage, cap, 'a full hold takes no more');
  assert(w.pickups.has(901), 'and leaves the gold for others');
  w.pickups.delete(901);
  w.pickups.set(902, { id: 902, x: 1000, y: 1000, kind: 'mineral', value: 5, from: 0, lockedUntil: 0, expires: w.tick + 100, salvage: 5 });
  const power = s.hullMax;
  w.stepShip(1, idle);
  w.step();
  assert(!w.pickups.has(902) && s.hullMax > power && s.salvage === cap, 'mining still adds power but no salvage past the cap');
}

// --- Clan home planets (owner, Clan planets v0): docking, shield dome, base turrets, deposits. ---
{
  const w = emptyWorld();
  w.setPlanet('crimson');
  const L = w.layout;
  assert(L && L.clan === 1 && L.pads.length === tune.base.pads && L.turrets.length === tune.base.turrets, 'crimson home has the base layout');
  const pad = L.pads[0];
  // A member over a pad brakes all the way to a stop (ships never stop anywhere else).
  const m = w.addShipNear(1, pad.x, pad.y, 0);
  w.clanOf.set(1, 1);
  Object.assign(m, { x: pad.x, y: pad.y, speed: 100, heading: 0 });
  for (let i = 0; i < 30; i++) { w.stepShip(1, { ...idle, thrust: -1 }); m.x = pad.x; m.y = pad.y; w.step(); }
  assert.equal(m.speed, 0, 'a member over its pad can stop');
  assert(w.docked(1), 'and is docked');
  // Docked: safe, repaired, fuel unloaded into the treasury.
  m.hp = 10;
  m.fuel = 37.5;
  w['damageShip'](1, m, 30, 0, m.x, m.y);
  assert.equal(m.hp, 10, 'a docked ship takes no damage');
  w.stepShip(1, idle);
  w.step();
  assert(m.hp > 10, 'a docked ship is repaired');
  const ev = w.drain();
  assert.deepEqual(ev.deposits, [{ id: 1, amount: 37 }], 'whole fuel load unloaded to the treasury');
  assert(m.fuel < 1, 'only a fraction stays aboard after unloading');
  // Elsewhere the floor is the normal minimum speed.
  const away = w.addShipNear(2, 100, 100, 0);
  w.clanOf.set(2, 1);
  Object.assign(away, { x: L.treasury.x + 900, y: L.treasury.y, speed: tune.ship.minSpeed });
  for (let i = 0; i < 10; i++) { w.stepShip(2, { ...idle, thrust: -1 }); w.step(); }
  assert(away.speed >= tune.ship.minSpeed, 'no stopping away from a pad');
  // A non-member inside the dome is pushed back to its edge; non-member bullets stop at the shield.
  const intruder = w.addShipNear(3, L.treasury.x, L.treasury.y, 0);
  w.clanOf.set(3, 2);
  Object.assign(intruder, { x: L.treasury.x + 50, y: L.treasury.y, speed: tune.ship.minSpeed, heading: Math.PI });
  w.stepShip(3, idle);
  w.step();
  const dIn = Math.hypot(S.wrapDelta(intruder.x, L.treasury.x, tune.world.width), S.wrapDelta(intruder.y, L.treasury.y, tune.world.height));
  assert(dIn >= tune.base.domeRadius - 20, `a non-member cannot stay inside the shield (${dIn.toFixed(0)} px out)`);
  // Base turrets fire on the non-member in range, never on members.
  w.drain();
  Object.assign(intruder, { x: L.turrets[0].x + 200, y: L.turrets[0].y, kx: 0, ky: 0 });
  let baseShots = 0;
  for (let i = 0; i < 4 * tune.net.tickHz; i++) {
    for (const id of [1, 2, 3]) w.stepShip(id, idle);
    w.step();
    baseShots += w.drain().shots.filter((sh) => sh.side >= 40 && sh.owner === 0).length;
    if (baseShots) break;
  }
  assert(baseShots > 0, 'base turrets fire on a non-member in range');
  const calm = emptyWorld();
  calm.setPlanet('crimson');
  const friend = calm.addShipNear(1, calm.layout.turrets[0].x + 200, calm.layout.turrets[0].y, 0);
  calm.clanOf.set(1, 1);
  void friend;
  let friendly = 0;
  for (let i = 0; i < 3 * tune.net.tickHz; i++) { calm.stepShip(1, idle); calm.step(); friendly += calm.drain().shots.filter((sh) => sh.side >= 40).length; }
  assert.equal(friendly, 0, 'base turrets hold fire for members');
  // Home mining (owner): members mine fuel, never salvage; non-members get neither.
  const mine = emptyWorld();
  mine.setPlanet('crimson');
  const far = { x: mine.layout.treasury.x + 1500, y: mine.layout.treasury.y };
  const miner = placeShip(mine, 1, far.x, far.y, 0);
  mine.clanOf.set(1, 1);
  miner.speed = 0;
  mine.pickups.set(903, { id: 903, x: far.x, y: far.y, kind: 'mineral', value: 5, from: 0, lockedUntil: 0, expires: mine.tick + 100 });
  mine.pickups.set(1903,{id:1903,x:far.x,y:far.y,kind:'fuel',value:5,from:0,lockedUntil:0,expires:mine.tick+100,mined:true});
  mine.stepShip(1, idle);
  mine.step();
  assert(miner.fuel === 5 && miner.salvage === 0, `a member mines fuel, not salvage (fuel ${miner.fuel}, salvage ${miner.salvage})`);
  const guest = placeShip(mine, 2, far.x + 600, far.y, 0);
  mine.clanOf.set(2, 2);
  guest.speed = 0;
  mine.pickups.set(904, { id: 904, x: far.x + 600, y: far.y, kind: 'mineral', value: 5, from: 0, lockedUntil: 0, expires: mine.tick + 100 });
  mine.pickups.set(1904,{id:1904,x:far.x+600,y:far.y,kind:'fuel',value:5,from:0,lockedUntil:0,expires:mine.tick+100,mined:true});
  mine.stepShip(1, idle); mine.stepShip(2, idle);
  mine.step();
  assert(guest.fuel === 0 && guest.salvage === 0, 'a non-member mines neither fuel nor salvage on a home planet');
  // A death on a home planet drops no gold and loses the carried fuel.
  const before = [...mine.pickups.values()].filter((k) => k.kind === 'salvage').length;
  miner.salvage = 50;
  miner.shield = 0;
  mine['damageShip'](1, miner, 9999, 2, miner.x, miner.y);
  const after = [...mine.pickups.values()].filter((k) => k.kind === 'salvage').length;
  assert.equal(after, before, 'no gold drops on a home planet');
  assert.equal(miner.fuel, 0, 'carried fuel is lost on death');
  // Open planets have no layout and the usual floor.
  const open = emptyWorld();
  open.setPlanet('alpha');
  assert.equal(open.layout, null, 'open planets have no base');
}

// --- Combat changes (owner, 16 November 2026): corner speed, dash ram share of hull, harder bumps. ---
{
  const at = (speed, hull = tune.ship.maxHp) => { const s = S.newShip(0, 0, 0, speed); s.hp = s.hullMax = hull; return S.cornerFactor(s, tune); };
  near(at(tune.ship.cruiseSpeed), 1, 1e-9, 'best turning at cruise speed');
  near(at(tune.ship.minSpeed), tune.ship.turnAtMinSpeed, 1e-9, 'slower turning at minimum speed');
  near(at(tune.ship.maxSpeed), tune.ship.turnAtMaxSpeed, 1e-9, 'slower turning at top speed');
  assert(at(200) > tune.ship.turnAtMinSpeed && at(200) < 1, 'in between, in between');
  // A dash ram on a big ship takes the hull share when it beats the flat ram.
  const w = emptyWorld();
  const r = placeShip(w, 1, 1000, 1000, 0);
  const big = placeShip(w, 2, 1000 + 200, 1000, Math.PI);
  big.hp = big.hullMax = 400;
  big.shield = 0;
  r.arrival = big.arrival = 0;
  big.shieldCd = 99;
  big.speed = tune.ship.minSpeed;
  r.dashTime = tune.ship.dashDuration;
  r.speed = S.dashSpeed(r.hullMax, tune);
  const hp0 = big.hp;
  for (let i = 0; i < 20 && big.hp === hp0; i++) { w.stepShip(1, idle); w.stepShip(2, idle); w.step(); }
  const flat = tune.ship.dashRamDamage * S.damageScale(r, tune);
  near(hp0 - big.hp, Math.max(flat, tune.ship.dashRamHullFraction * tune.ship.maxHp), 1e-6, 'carried money cannot inflate ram hull damage');
}

// --- Siege v0 (owner, 16 November 2026): Warzone base at war. Turrets, shield and treasury take
// attackers' bullets; live turrets regenerate the shield until it is fully broken; tickets and the
// round timer; defenders cannot attack from inside a standing shield; pads give no safety at war. ---
{
  const w = emptyWorld();
  w.setPlanet('warzone');
  const L = w.layout, g = tune.siege;
  assert(L && w.siege && w.siege.phase === 'peace' && L.clan === 2 && w.attackerClan === 1, 'warzone: Azure base, Crimson attacks, at peace');
  w.startWar();
  assert(w.atWar && w.siege.tickets === g.attackerTickets && w.siege.shield === g.shieldHp, 'war starts with full shield and tickets');
  const shoot = (owner, x, y, damage = 50) => { w['bullets'].push({ owner, damage, x, y, vx: 0, vy: 0, life: 5 }); w.step(); };
  const att = w.addShipNear(10, 100, 100, 0);
  w.clanOf.set(10, 1);
  // A turret takes the hit.
  const t0 = L.turrets[0];
  shoot(10, t0.x, t0.y);
  assert.equal(w.siege.turretHp[0], g.turretHp - 50, 'a turret takes an attacker bullet');
  // The shield takes hits inside the dome while up, and regenerates by live turrets.
  shoot(10, L.treasury.x + 100, L.treasury.y);
  const after = w.siege.shield;
  assert(after < g.shieldHp - 49 + 1, 'the shield takes an attacker bullet');
  w.step();
  near(w.siege.shield - after, g.shieldRegenPerTurret * L.turrets.length / tune.net.tickHz, 1e-6, 'live turrets regenerate the shield');
  // The treasury is out of reach while the shield stands.
  shoot(10, L.treasury.x, L.treasury.y);
  assert.equal(w.siege.treasury, g.treasuryHp, 'the treasury is safe behind the shield');
  // Turrets destroyed stop regenerating it; once broken it stays down.
  w.siege.turretHp = w.siege.turretHp.map(() => 0);
  const flat = w.siege.shield;
  w.step();
  assert.equal(w.siege.shield, flat, 'no live turrets: no regeneration');
  w.siege.turretHp[0] = 100;
  shoot(10, L.treasury.x + 100, L.treasury.y, 99999);
  assert(w.siege.shield === 0 && w.siege.shieldBroken, 'the shield breaks');
  for (let i = 0; i < 30; i++) w.step();
  assert.equal(w.siege.shield, 0, 'a broken shield does not regenerate, even with a live turret');
  // A defender inside the dome could fire while the shield stood; now (shield down) it can.
  // The treasury now takes hits, and destroying it ends the round for the attackers.
  shoot(10, L.treasury.x, L.treasury.y, g.treasuryHp);
  assert(w.siege.phase === 'over' && w.siege.winner === 1 && w.siege.reason === 'treasury', 'treasury destroyed: attackers win');
  assert.deepEqual(w.drain().siegeOver, { winner: 1, reason: 'treasury' }, 'the round end is reported as an event');
  void att;
}
{
  const w = emptyWorld();
  w.setPlanet('warzone');
  const L = w.layout;
  w.startWar();
  // Defenders cannot fire from inside a standing shield.
  const d = w.addShipNear(20, L.pads[0].x, L.pads[0].y, 0);
  w.clanOf.set(20, 2);
  const shots = d.shots;
  for (let i = 0; i < 10; i++) { w.stepShip(20, { ...idle, fire: true }); w.step(); }
  assert.equal(d.shots, shots, 'a defender inside the standing shield cannot fire');
  // Pads give no safety at war.
  Object.assign(d, { speed: 0 });
  assert.equal(w.docked(20), false, 'no docking safety at war');
  // Tickets: each attacker death costs one; none left and the defenders win.
  w.siege.tickets = 2;
  for (const id of [30, 31]) {
    const a = w.addShipNear(id, 200, 200 + id * 50, 0);
    w.clanOf.set(id, 1);
    a.shield = 0;
    w['damageShip'](id, a, 99999, 20, a.x, a.y);
  }
  assert(w.siege.tickets === 0 && w.siege.phase === 'over' && w.siege.winner === 2 && w.siege.reason === 'tickets', 'no tickets left: defenders win');
  // Time: the round timer runs out and the defenders win.
  const t = emptyWorld();
  t.setPlanet('warzone');
  t.startWar();
  t.siege.endsAt = t.tick + 2;
  for (let i = 0; i < 3; i++) t.step();
  assert(t.siege.phase === 'over' && t.siege.reason === 'time' && t.siege.winner === 2, 'time up: defenders win');
  // Open planets and peacetime homes have no siege.
  const open = emptyWorld();
  open.setPlanet('crimson');
  assert.equal(open.siege, null, 'clan homes have no siege');
}

// --- Warzone room flow (owner, 16 November 2026): countdown when both clans are present, war with
// --- Slot weapons (owner, 13 December 2026): weapon cards, swaps and the four new weapons. ---
{
  const Wp = S.weapons, Lv = S.levels;
  const base = () => { const t = structuredClone(tune); t.asteroid.targetMass = 0; t.asteroid.healthDropChance = 0; t.asteroid.healthDropChanceFullHull = 0; return t; };
  // Every weaponCardEvery levels a player is offered one weapon card; bots never are.
  {
    const t = base(), s = S.newShip(0, 0, 0);
    s.picks = t.shop.weaponCardEvery - 1;
    const cards = Lv.drawCards(s, [], t, rng(3));
    assert(cards.some(Wp.isWeaponCard), 'a weapon card on its level');
    assert(!Lv.drawCards(s, [], t, rng(3), false).some(Wp.isWeaponCard), 'bots are never offered weapon cards');
    s.picks = 0;
    assert(!Lv.drawCards(s, [], t, rng(3)).some(Wp.isWeaponCard), 'not on other levels');
  }
  // A weapon card swaps the slot and still adds a level (and its charge).
  {
    const t = base(), s = S.newShip(0, 0, 0);
    s.missileTier = 1; s.missileCharges = 1;
    assert(Lv.applyCard(s, Wp.WEAPON_CARD + 1, t));
    assert.equal(Wp.weaponIn(s, 1), 1, 'Alt slot now chain lightning');
    assert.equal(s.missileTier, 2, 'and a level up');
    assert.equal(s.missileCharges, 2);
    assert.equal(Lv.cardText(3, s, t).title, 'CHAIN LIGHTNING 3/4', 'track cards name the weapon in the slot');
    assert(Lv.applyCard(s, Wp.WEAPON_CARD + 1, t));
    assert.equal(Wp.weaponIn(s, 1), 0, 'a second card swaps back');
  }
  // Every card's description is 5 words at most (owner, 19 December 2026), in every slot weapon.
  {
    const t = base(), words = (x) => x.trim().split(/\s+/).length;
    for (let v = 0; v < 3; v++) {
      const s = S.newShip(0, 0, 0);
      for (let slot = 0; slot < Wp.SLOTS.length; slot++) for (let k = 0; k < v; k++) Lv.applyCard(s, Wp.WEAPON_CARD + slot, t);
      for (const card of [0, 1, 2, 3, 4, 10, 11, 12, ...Wp.SLOTS.map((_, i) => Wp.WEAPON_CARD + i)]) {
        const c = Lv.cardText(card, s, t);
        assert(c.sub && words(c.sub) <= 5, `card ${card} description "${c.sub}" is 1-5 words`);
      }
    }
  }
  // Evolving keeps capitals on deck guns.
  {
    const t = base(), s = S.newShip(0, 0, 0);
    Object.assign(s, { hp: 50, turrets: 4, damageTier: 4, missileTier: 2, mineTier: 2 });
    Wp.swapWeapon(s, 2);
    assert(Lv.applyCard(s, 10, t), 'battlecruiser');
    assert.equal(Wp.weaponIn(s, 2), 0, 'repair drones go back to deck guns');
    assert(!Wp.canSwap(s, 2), 'and capitals are not offered the swap');
  }
  // Only owned and enabled builds are offered. Cruisers always restore their fixed equipment.
  {
    const ids=['evolution.battlecruiser','evolution.missile-cruiser'];
    assert.deepEqual(S.equippedBuilds(ids,undefined),[0,1]);
    assert.deepEqual(S.equippedBuilds(ids,ids),[]);
    assert.deepEqual(S.equippedBuilds([ids[0]], [ids[1]]),[0]);
    const w=new S.World(base(),rng(24)), s=placeShip(w,1,1000,1000,0);
    Object.assign(s,{hp:50,loadout:15,damageTier:4,turrets:2,missileTier:4,mineTier:2});
    const offers = disabled => Lv.drawCards(s,S.equippedBuilds(ids,disabled),w.tune,rng(8)).filter(Wp.isEvolveCard);
    assert.deepEqual(offers([]),[10,11]);
    assert.deepEqual(offers([ids[0]]),[11]);
    assert.deepEqual(offers(ids),[]);
    assert(Lv.applyCard(s,10,w.tune));
    assert.equal(s.loadout,0);
    assert.equal(s.damageTier,4);
    for(let i=0;i<4;i++)assert(!Lv.applyCard(s,20+i,w.tune));
    w.tune.shop.weaponCardEvery=1;
    assert(!Lv.drawCards(s,[0,1],w.tune,rng(4)).some(Wp.isWeaponCard));
  }
  {
    const w = new S.World(base(), rng(25)); w.drain();
    const s = placeShip(w, 1, 1000, 1000, 0);
    placeShip(w, 2, 1200, 1000, 0);
    Object.assign(s, { hp: 50, arrival: 0, missileTier: 4, mineTier: 2, damageTier: 1, turrets: 1,
      loadout: 15, missileCharges: 0, missileFireCd: 0, missileCd: 0 });
    assert(Lv.applyCard(s, 11, w.tune));
    assert.equal(s.loadout, 0, 'cruiser replaces all fighter variants');
    assert.equal(s.missileCharges, 8);
    w.stepShip(1, { ...idle, missile: true }); w.step();
    assert.equal(w.drain().zaps.length, 0, 'Alt launches a missile instead of lightning');
    assert.equal(s.missileCharges, 7);
  }
  // A Carrier lock designates the victim immediately. A wing shot cannot renew that order.
  {
    const w=new S.World(base(),rng(111));
    const host=placeShip(w,1,1000,1000,0),enemy=placeShip(w,2,1390,1000,Math.PI);
    Object.assign(host,{chassis:6,turrets:4,speed:0});
    Object.assign(enemy,{hp:5000,shield:0,speed:0});
    const hz=w.tune.net.tickHz;
    w.stepShip(1,{...idle,fire:true});
    assert.equal(w.wings.get(1)?.focus,2);
    const wing=w.wings.get(1);assert.equal(wing.focus,2);
    const started=w.tick;
    const phases=new Set();
    for(let i=0;i<3*hz;i++){
      w.step();
      for(const f of wing.fighters){
        phases.add(f.phase);
        if(f.phase==='attack')assert.equal(f.target,2);
      }
    }
    assert.equal(w.tick-started,hz*3);assert.equal(wing.focus,0);
    assert.equal(wing.fighters.length,8);
    assert(wing.fighters.slice(0,4).every(f=>f.shots>0));
    assert(wing.fighters.slice(4).every(f=>f.support&&!f.shots));
    assert(!w.turrets.has(1));
    // Focus skips the ordinary regroup delay. Let the next pass complete without it.
    for(let i=0;i<4*hz;i++){w.step();for(const f of wing.fighters)phases.add(f.phase);}
    for(const state of ['deck','launch','regroup','attack','break'])assert(phases.has(state));
    const f=wing.fighters[0];
    w.bullets.push({owner:2,x:f.x,y:f.y,vx:0,vy:0,life:2,damage:50});
    w.step();assert.equal(f.phase,'deck');
    for(let i=0;i<5*hz;i++)w.step();
    assert.equal(f.phase,'launch');assert.equal(f.hp,18);
    host.hp=0;w.step();assert(!w.wings.has(1));
  }
  // Puffin increases the rock payout, never the value of existing pickups.
  for(const chassis of [0,8]){
    const w=new S.World(base(),rng(205)),pilot=placeShip(w,1,1000,1000,0);
    Object.assign(pilot,{chassis,speed:0});
    w.hotZone={x:0,y:0,r:0,until:0};
    const rock=w.spawnAsteroid(2,1110,1000);
    Object.assign(w.asteroids.get(rock),{vx:0,vy:0,hp:1});
    w.stepShip(1,{...idle,fire:true});
    if(chassis===8){
      assert.equal(S.hullCapacity(pilot,w.tune),90);
      assert.equal(w.bullets[0].life,4);
      assert.equal(S.shipMotion(8,w.tune).maxSpeed,405);
    }
    for(let i=0;i<5;i++)w.step();
    assert(!w.asteroids.has(rock));
    const total=[...w.pickups.values()].filter(k=>k.kind==='mineral').reduce((a,p)=>a+p.value,0);
    assert.equal(total+S.mineralBalance(pilot,w.tune),chassis===8?3:2);
    const far=w.spawnAsteroid(2,1320,1000);
    Object.assign(w.asteroids.get(far),{vx:0,vy:0,hp:1});
    pilot.fireCd=0;w.stepShip(1,{...idle,fire:true});
    for(let i=0;i<16;i++)w.step();
    assert.equal(w.asteroids.has(far),chassis===8);
  }
  // Kestrel fires heavy rounds with identical damage against fighters and capitals.
  for(const chassis of [3,7]){
    const w=new S.World(base(),rng(117));
    const pilot=placeShip(w,1,1000,1000,0),enemy=placeShip(w,2,1330,1000,Math.PI);
    Object.assign(pilot,{chassis:5,speed:0});Object.assign(enemy,{chassis,shield:0,hp:200,speed:0,shieldCd:10});
    w.stepShip(1,{...idle,fire:true});
    assert.equal(pilot.fireCd,12);assert.equal(w.bullets[0].damage,54);
    for(let i=0;i<15&&enemy.hp===200;i++)w.step();
    assert.equal(enemy.hp,146);
  }
  // All four new loadout bits can coexist. One charge buys the entire mine fan.
  {
    const w=new S.World(base(),rng(82)),s=placeShip(w,1,1000,1000,0);
    Object.assign(s,{chassis:5,hp:70,shield:0});
    for(let i=0;i<4;i++){
      assert(Lv.applyCard(s,24+i,w.tune));
      assert.equal(Wp.weaponIn(s,i),2);
    }
    assert.equal(s.loadout,240);
    w.stepShip(1,{...idle,fire:true,mine:true,missile:true});
    const shots=[...w.ordnance.values()];
    assert.equal(shots.filter(o=>o.kind==='mine').length,3);
    assert.equal(shots.find(o=>o.kind==='missile').damage,w.tune.missile.damage*2);
    assert.equal(s.mineCharges,0);
    assert.equal(s.missileCharges,0);
    assert.equal(w.bullets.length,1);
    assert(Math.hypot(w.bullets[0].vx,w.bullets[0].vy)>w.tune.weapon.bulletSpeed*1.3);
    w.step();assert(s.shield>0);
    assert(!Lv.applyCard(s,12,w.tune));
    Object.assign(s,{turrets:4,mineTier:2});
    assert(!Lv.drawCards(s,[],w.tune,rng(5)).includes(12));
    assert(Lv.drawCards(s,[2],w.tune,rng(5)).includes(12));
    assert(Lv.applyCard(s,12,w.tune));assert.equal(s.chassis,6);assert.equal(s.loadout,0);
    assert(!Lv.applyCard(s,27,w.tune));
  }
  // Spread shot fires a fan of weaker bullets.
  {
    const w = new S.World(base(), rng(4)); w.drain();
    const s = placeShip(w, 1, 1000, 1000, 0); s.speed = 0; w.tune.ship.minSpeed = 0;
    Wp.swapWeapon(s, 0);
    w.stepShip(1, { ...idle, fire: true }); 
    const shots = w.drain().shots.filter((x) => x.owner === 1);
    assert.equal(shots.length, tune.weapons.spreadCount, 'one trigger pull fires the whole fan');
    const angles = shots.map((x) => Math.atan2(x.vy, x.vx));
    assert(Math.max(...angles) - Math.min(...angles) > 0.2, 'fanned out');
    assert(w.bullets.filter((b) => b.owner === 1).every((b) => Math.abs(b.damage - tune.weapon.damage * tune.weapons.spreadDamageFactor * S.primaryDamageScale(s, tune)) < 1e-9), 'each weaker');
  }
  // Side-grades and gauges (owner, 19 December 2026).
  {
    const t = structuredClone(tune); Object.assign(t.ship, liveShip);
    // Mine Fan: three mines, each weaker, smaller, shorter-sighted and shorter-lived; more may live.
    const w=new S.World(base(),rng(83)),s=placeShip(w,1,1000,1000,0);
    Object.assign(s,{chassis:1,hp:70,shield:0});
    assert(Lv.applyCard(s,27,w.tune)); assert.equal(Wp.weaponIn(s,3),2);
    w.stepShip(1,{...idle,mine:true});
    const fans=[...w.ordnance.values()].filter(o=>o.kind==='mine'), mn=w.tune.mine, wp=w.tune.weapons, tier=Math.max(1,s.mineTier);
    assert.equal(fans.length,3,'a fan is three mines');
    for(const o of fans){
      near(o.damage,(mn.damage+mn.damagePerTier*(tier-1))*wp.fanDamageFactor,1e-9,'fan mine damage');
      near(o.blast,(mn.blastRadius+mn.blastPerTier*(tier-1))*wp.fanBlastFactor,1e-9,'fan mine blast');
      near(o.seek,mn.seekRange*wp.fanSeekFactor,1e-9,'fan mine seek range');
      assert.equal(o.life,Math.round(mn.lifeSeconds*wp.fanLifeFactor*w.tune.net.tickHz),'fan mine life');
    }
    // Spread Shot: shorter range, slower fire.
    const sp = Object.assign(S.newShip(0,0,0,1),{chassis:3,loadout:0});
    const twin = S.fireInterval(sp,t), life = S.primaryLife(3,t,0);
    sp.loadout = 1;
    assert.equal(S.fireInterval(sp,t),Math.round(twin*t.weapons.spreadFireFactor),'spread fires slower');
    assert.equal(S.primaryLife(3,t,1),Math.round(life*t.weapons.spreadRangeFactor),'spread flies shorter');
    assert(t.weapons.spreadFireFactor>1 && t.weapons.spreadRangeFactor<1);
    // Per-ship boost: Sparrow and Falcon hold different amounts.
    assert.equal(S.boostDrain(3,t),t.ship.boostDrainByShip.sparrow);
    assert.equal(S.boostDrain(0,t),t.ship.boostDrainByShip.scrappy);
    assert.notEqual(S.boostDrain(3,t),S.boostDrain(0,t),'Sparrow and Falcon boost differ');
    assert.equal(S.boostDrain(2,t),t.ship.boostDrainSeconds,'ships without an entry use the default');
    // Heat gauge segments: magazine equals the shots a cold gun really fires before locking.
    for (const chassis of [0,1,3,5,8]) {
      const g = Object.assign(S.newShip(0,0,0,1),{chassis,heat:0,overheated:false,fireCd:0});
      const mag = S.magazine(g,t); let n=0;
      for (let i=0;i<4000&&!g.overheated;i++){ const before=g.shots; S.stepShip(g,{...idle,fire:true},dt,t); if(g.shots!==before){ n++; if(!g.overheated) assert.equal(S.shotsLeft(g,t),mag-n,`shots left after ${n} (chassis ${chassis})`);} }
      assert.equal(n,mag,`magazine matches shots fired (chassis ${chassis})`);
      assert.equal(S.shotsLeft(g,t),0,'locked guns have no shots');
    }
    // Weapon cards follow the fighter.
    for (const [chassis, pairs] of Object.entries(Wp.FIGHTER_WEAPONS)) {
      const f = Object.assign(S.newShip(0,0,0,1),{chassis:+chassis,loadout:0});
      const cards = Wp.weaponCardsFor(f);
      assert.deepEqual(cards.sort(),pairs.map(([slot,want])=>want===2?24+slot:20+slot).sort(),`fighter ${chassis} cards`);
    }
    // Capitals take at least 2.5 full fresh-gun volleys from any fighter at evolution (owner,
    // 19 December 2026: "shredded by 2 fighters now ... at least 2.5x to 3x").
    const T = S.liveConfig.defaultConfig().tune;
    const volley = (c) => {
      const g = Object.assign(S.newShip(0,0,0,1),{chassis:c,heat:0,overheated:false,fireCd:0});
      const bullets = Wp.muzzleVolley(g,T,[]).length, per = T.weapon.damage*S.primaryDamageScale(g,T)*Wp.primaryShotFactor(g,T);
      return S.magazine(g,T)*bullets*per;
    };
    const worst = Math.max(...[0,1,3,5,8].map(volley));
    for (const c of [2,4,6,7]) {
      const cap = Object.assign(S.newShip(0,0,0,1),{chassis:c,xp:Lv.xpForLevel(6,T)});
      const ehp = S.hullCapacity(cap,T)+S.maxShield(cap,T);
      assert(ehp >= 2.5*worst, `capital ${c} holds ${(ehp/worst).toFixed(2)} volleys (${ehp.toFixed(0)} vs ${worst.toFixed(0)})`);
    }
    // Old live configs take the new capital durability once.
    {
      const C = S.liveConfig, d = C.defaultConfig(), old = structuredClone(d);
      delete old.tune.battlecruiser.durabilityVersion;
      Object.assign(old.tune.battlecruiser,{hull:180,shieldFactor:2}); Object.assign(old.tune.missileCruiser,{hull:170,shieldFactor:2});
      const up = C.upgradeConfig(old);
      assert.equal(up.tune.battlecruiser.hull,d.tune.battlecruiser.hull); assert.equal(up.tune.missileCruiser.shieldFactor,d.tune.missileCruiser.shieldFactor);
      assert.equal(up.tune.battlecruiser.durabilityVersion,d.tune.battlecruiser.durabilityVersion);
      const kept = structuredClone(d); kept.tune.battlecruiser.hull = 700;
      assert.equal(C.upgradeConfig(kept).tune.battlecruiser.hull,700,'a tuned live value after the upgrade stays');
    }
  }
  // Chain lightning hits the nearest enemy, then jumps to the next.
  {
    const w = new S.World(base(), rng(5)); w.drain();
    const s = placeShip(w, 1, 1000, 1000, 0), a = placeShip(w, 2, 1300, 1000, 0), b = placeShip(w, 3, 1450, 1060, 0);
    for (const o of [s, a, b]) { o.speed = 0; o.shield = 0; o.arrival = 0; }
    w.tune.ship.minSpeed = 0;
    Object.assign(s, { missileTier: 2, missileCharges: 2, missileCd: 0, missileFireCd: 0 });
    Wp.swapWeapon(s, 1);
    const hp = [a.hp, b.hp];
    w.stepShip(1, { ...idle, missile: true }); w.step();
    const ev = w.drain();
    assert.equal(ev.zaps.length, 1, 'one arc');
    assert.equal(ev.zaps[0].points.length, 3, 'caster, first target, one jump');
    assert(a.hp < hp[0] && b.hp < hp[1], 'both ships hurt');
    assert(hp[0] - a.hp > hp[1] - b.hp, 'the jump does less');
    assert.equal([...w.ordnance.values()].filter((o) => o.owner === 1).length, 0, 'no missile launched');
  }
  // Gravity well pulls far minerals in; repair drones mend the hull.
  {
    const mk = (well) => {
      const w = new S.World(base(), rng(6)); w.drain();
      const s = placeShip(w, 1, 1000, 1000, 0); s.speed = 0; w.tune.ship.minSpeed = 0;
      Object.assign(s, { mineTier: 1, mineCharges: 1, mineCd: 0 });
      if (well) Wp.swapWeapon(s, 3);
      w.pickups.set(700, { id: 700, x: 1000 - 250, y: 1000, kind: 'mineral', value: 5, from: 0, lockedUntil: 0, expires: w.tick + 9999 });
      w.stepShip(1, { ...idle, mine: true }); w.step();
      const ev = w.drain();
      for (let i = 0; i < 60; i++) { w.stepShip(1, idle); w.step(); }
      return { ev, gone: !w.pickups.has(700), mines: [...w.ordnance.values()].filter((o) => o.kind === 'mine').length };
    };
    const off = mk(false), on = mk(true);

    assert(!off.gone && off.mines === 1, 'a plain mine does not pull minerals from 250 away');
    assert(on.gone && on.mines === 0, 'a gravity well pulls them in (and drops no mine)');
    assert.equal(on.ev.wells.length, 1, 'clients hear the well');
    const w = new S.World(base(), rng(7)); w.drain();
    const s = placeShip(w, 1, 1000, 1000, 0); s.speed = 0; w.tune.ship.minSpeed = 0;
    Object.assign(s, { turrets: 2, hp: 20 });
    Wp.swapWeapon(s, 2);
    for (let i = 0; i < tune.net.tickHz; i++) { w.stepShip(1, idle); w.step(); }
    assert(Math.abs(s.hp - (20 + 2 * tune.weapons.repairPerDronePerSecond)) < 0.05, 'two repair drones mend their rate for a second');
  }
}

// --- The leaderboard level is the level earned, as the HUD shows it (Codex playtest, 12 December 2026). ---
{
  class Sock extends EventTarget { sent = []; send(v) { this.sent.push(v); } close() { this.dispatchEvent(new Event('close')); } }
  const room = new S.Room();
  room.stop();
  const a = new Sock();
  room.join(a, 'A');
  for (let i = 0; i < 3; i++) { room.stop(); room.step(); }
  const pa = [...room.players.values()][0];
  let xp = 0; while (S.levelsFromXp(xp, tune) < 3) xp += 1;
  pa.ship.xp = xp; pa.ship.picks = 0;
  a.sent.length = 0;
  room['broadcastRoster']();
  const roster = a.sent.filter((f) => typeof f === 'string').map((f) => JSON.parse(f)).find((m) => m.type === 'roster');
  assert.equal(roster.players.find((r) => r.id === pa.id).level, 3, 'board level counts levels earned, not cards picked');
}

// --- Late inputs are flown in, not dropped (owner, 19 December 2026: "we need a solution for the
// twitching and freezing"). A stalled upload makes the server guess; when the backlog arrives within
// net.rewindSteps the ship ends up where the pilot really steered, so the client's ship does not snap. ---
{
  class Sock extends EventTarget { sent = []; code = 0; send(v) { this.sent.push(v); } close(code = 1000) { this.code = code; this.dispatchEvent(new Event('close')); } }
  const make = () => {
    const room = new S.Room(7); room.setBots(false);
    const sock = new Sock(); room.join(sock, 'Lag'); room.stop();
    const p = [...room.players.values()][0];
    room.world.asteroids.clear();
    Object.assign(p.ship, { arrival: 0, lockdown: 0, x: 1000, y: 1000, heading: 0, travelHeading: 0, speed: tune.ship.cruiseSpeed });
    p.started = true;
    return { room, sock, p };
  };
  const send = (t, seq, turn) => t.sock.dispatchEvent(new MessageEvent('message', { data: S.encodeInput({ ...idle, seq, turn }) }));
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const tick = (t) => { t.room.stop(); t.room.step(); };
  const snap = (t) => S.decodeServer(t.room['snapshotFor'](t.p));
  const turnOf = (seq) => (seq > 10 ? 1 : 0);
  const near = (a, b, what) => {
    const d = Math.hypot(S.wrapDelta(a.x, b.x, tune.world.width), S.wrapDelta(a.y, b.y, tune.world.height));
    assert(d < 0.5 && Math.abs(S.angleDelta(a.heading, b.heading)) < 1e-3, `${what} (off by ${d.toFixed(2)} px)`);
  };
  // Short stall: seq 11..30 arrive only after tick 30, in one burst with the current input 31.
  {
    const onTime = make(), late = make();
    for (let seq = 1; seq <= 30; seq++) { send(onTime, seq, turnOf(seq)); if (seq <= 10) send(late, seq, turnOf(seq)); await flush(); tick(onTime); tick(late); }
    const stalled = snap(late);
    assert.equal(stalled.guessed, 20, 'the stalled steps are reported as guesses');
    assert.equal(stalled.replay, true, 'and will be flown again');
    assert.equal(stalled.ackSeq, 30, 'guessed steps are acknowledged, so the client never replays them on top');
    const off = Math.hypot(late.p.ship.x - onTime.p.ship.x, late.p.ship.y - onTime.p.ship.y);
    assert(off > 20, `the guess flew somewhere else (${off.toFixed(0)} px)`);
    for (let seq = 11; seq <= 31; seq++) send(late, seq, turnOf(seq));
    send(onTime, 31, turnOf(31));
    await flush(); tick(onTime); tick(late);
    near(late.p.ship, onTime.p.ship, 'after the backlog arrives the ship is where the pilot steered');
    const after = snap(late);
    assert.equal(after.guessed, 0, 'no guesses left');
    assert.equal(after.ackSeq, 31, 'acknowledged up to the current input');
  }
  // Long stall: past net.rewindSteps the guesses stand (the server cannot rewrite that much of the past)
  // and the late inputs are dropped; the acknowledgement keeps counting so the client can match.
  {
    const t = make(), long = tune.net.rewindSteps + 15;
    for (let seq = 1; seq <= 10; seq++) { send(t, seq, 0); await flush(); tick(t); }
    for (let i = 0; i < long; i++) tick(t);
    const stalled = snap(t);
    assert.equal(stalled.guessed, long, 'every stalled step is counted, past the old 30-step cap');
    assert.equal(stalled.replay, false, 'too long to fly again');
    assert.equal(stalled.ackSeq, 10 + long, 'acknowledged through the last guessed step');
    const before = { ...t.p.ship };
    for (let seq = 11; seq <= 10 + long; seq++) send(t, seq, 1);
    await flush();
    assert.equal(t.p.ship.x, before.x, 'late inputs past the window do not move the ship');
    assert.equal(t.p.ship.heading, before.heading);
    send(t, 11 + long, 1); await flush(); tick(t);
    assert.equal(snap(t).guessed, 0, 'the run ends with the first current input');
    assert.equal(t.p.last.turn, 1, 'and that input is flown');
  }
  // Backlog that trickles in over several ticks: each fill moves the ship only by what it changes, so
  // the ship still ends where the pilot steered (an earlier fill must not be applied again).
  {
    const onTime = make(), late = make();
    for (let seq = 1; seq <= 30; seq++) { send(onTime, seq, turnOf(seq)); if (seq <= 10) send(late, seq, turnOf(seq)); await flush(); tick(onTime); tick(late); }
    for (let chunk = 0; chunk < 4; chunk++) {
      for (let seq = 11 + chunk * 5; seq < 16 + chunk * 5; seq++) send(late, seq, turnOf(seq));
      send(onTime, 31 + chunk, turnOf(31)); await flush(); tick(onTime); tick(late);
    }
    for (let seq = 31; seq <= 34; seq++) send(late, seq, turnOf(seq));
    send(onTime, 35, turnOf(35)); send(late, 35, turnOf(35));
    await flush(); tick(onTime); tick(late);
    near(late.p.ship, onTime.p.ship, 'a backlog arriving in pieces still lands where the pilot steered');
  }
  // Late shot replay: shots fired in stalled steps (the guess was not firing) are fired when the
  // backlog arrives, already flown on, and the guns' heat counts them.
  {
    const late = make(), onTime = make();
    for (const t of [late, onTime]) { Object.assign(t.p.ship, { heat: 0, overheated: false, fireCd: 0 }); t.room.world.bullets.length = 0; }
    const fireOf = (seq) => seq > 10 && seq <= 20;
    const sendF = (t, seq) => t.sock.dispatchEvent(new MessageEvent('message', { data: S.encodeInput({ ...idle, seq, fire: fireOf(seq) }) }));
    for (let seq = 1; seq <= 25; seq++) { sendF(onTime, seq); if (seq <= 10) sendF(late, seq); await flush(); tick(onTime); tick(late); }
    const mine = (t) => t.room.world.bullets.filter((b) => b.owner === t.p.id);
    assert.equal(mine(late).length, 0, 'the guess did not fire');
    for (let seq = 11; seq <= 26; seq++) sendF(late, seq);
    sendF(onTime, 26);
    await flush(); tick(onTime); tick(late);
    const a = mine(late), b = mine(onTime);
    assert(b.length > 0, 'the on-time pilot fired');
    assert.equal(a.length, b.length, `late shots are fired too (${a.length} of ${b.length})`);
    for (let i = 0; i < a.length; i++) {
      const d = Math.hypot(S.wrapDelta(a[i].x, b[i].x, tune.world.width), S.wrapDelta(a[i].y, b[i].y, tune.world.height));
      assert(d < 1, `late shot ${i} flies where the on-time one is (off by ${d.toFixed(2)} px)`);
      assert.equal(a[i].life, b[i].life, 'with the same life left');
    }
    assert(Math.abs(late.p.ship.heat - onTime.p.ship.heat) < 1e-6, 'heat counts the late shots');
  }
  // The snapshot reports the input cushion: the fewest inputs waiting at a step since the last one.
  {
    const t = make();
    const sent = () => { for (let i = t.sock.sent.length - 1; i >= 0; i--) { const m = typeof t.sock.sent[i] === 'string' ? null : S.decodeServer(t.sock.sent[i]); if (m?.type === S.MSG.SNAPSHOT) return m; } };
    for (let seq = 1; seq <= 3; seq++) send(t, seq, 0);
    await flush(); tick(t);
    assert.equal(sent().queued, 3, 'three waiting at the step');
    tick(t);
    assert.equal(sent().queued, 2, 'one fewer each step');
    tick(t); tick(t);
    assert.equal(sent().queued, 0, 'ran dry');
  }
  // A slow sender (one input every other tick) is forgiven and keeps control.
  {
    const t = make();
    let seq = 0, turned = 0, was = t.p.ship.heading;
    for (let i = 0; i < 90; i++) {
      if (i % 2 === 0) send(t, ++seq, 1);
      await flush(); tick(t);
      turned += S.angleDelta(t.p.ship.heading, was); was = t.p.ship.heading;
    }
    assert(Math.abs(turned) > 3, `a slow sender still steers (${turned.toFixed(1)} rad)`);
    assert(snap(t).guessed < 40, 'its guesses do not pile up');
  }
}

// --- One live run per browser and hands-off when inputs stop (owner, 12 December 2026). ---
{
  class Sock extends EventTarget { sent = []; code = 0; send(v) { this.sent.push(v); } close(code = 1000) { this.code = code; this.dispatchEvent(new Event('close')); } }
  const room = new S.Room();
  room.stop();
  const steps = (n) => { for (let i = 0; i < n; i++) { room.stop(); room.step(); } };
  const a = new Sock();
  room.join(a, 'A');
  steps(3);
  const pa = [...room.players.values()][0];
  // A pilot gone quiet (hidden tab) stops thrusting and firing on its last input.
  pa.started = true; pa.last = { ...pa.last, fire: true, thrust: 1, turn: 1 };
  steps(2);
  assert(pa.last.fire && pa.last.thrust === 1, 'a short gap repeats the last input');
  steps(Math.round(tune.net.silentInputIdleSeconds * tune.net.tickHz) + 2);
  assert(!pa.last.fire && pa.last.thrust === 0 && pa.last.turn === 0, 'a silent pilot goes hands-off');
  // Another tab takes the run over with the resume token: the old socket is retired as superseded.
  const token = a.sent.filter((f) => typeof f === 'string').map((f) => JSON.parse(f)).find((m) => m.type === 'resume')?.token;
  assert(token, 'the room hands out a resume token');
  const a2 = new Sock();
  assert(room.join(a2, 'A', token), 'the new tab resumes the same ship');
  assert.equal(a.code, S.CLOSE.SUPERSEDED, 'the old tab hears the run continued elsewhere');
  assert.equal([...room.players.values()].length, 1, 'still one ship');
  // The new tab counts its inputs from 1 again; the room must fly on them, not wait for the old count
  // (owner, 19 December 2026: the ship locked in a tiny rotation for a while).
  const input = (seq, turn) => a2.dispatchEvent(new MessageEvent('message', { data: S.encodeInput({ seq, turn, aim: NaN, thrust: 0, dash: false, fire: false, missile: false, mine: false, warp: false }) }));
  pa.last = { ...pa.last, seq: 5000 };
  for (let i = 1; i <= 4; i++) input(i, 1);
  await new Promise((r) => setTimeout(r, 0));
  steps(3);
  assert(pa.last.seq >= 1 && pa.last.seq <= 4 && pa.last.turn === 1, 'a resumed tab counting from 1 is flown, not ignored');
  input(2, -1); await new Promise((r) => setTimeout(r, 0));
  assert(!pa.queue.some((q) => q.turn === -1), 'replays are still ignored after the fresh start');
  // A stalled upload that flushes its backlog in one burst is not closed: the extra frames are dropped.
  for (let i = 5; i < 205; i++) input(i, 1);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(a2.code, 0, 'a burst after a stall does not close the socket');
  assert(pa.queue.length <= tune.net.maxQueuedInputs, 'the burst stays inside the input queue limit');
  assert.equal(pa.queue.at(-1)?.seq, 204, 'a whole stall backlog gets through, newest input included (token bucket)');
  // A flood past the burst room is dropped, still without closing.
  for (let i = 205; i < 605; i++) input(i, 1);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(a2.code, 0, 'a long flood is dropped, not closed');
  assert((pa.queue.at(-1)?.seq ?? 0) < 604, 'past the burst room messages are dropped');
  pa.tokens = undefined;
  // One message that throws must not stop the inputs after it.
  const real = room.handleBuffer; let thrown = false;
  room.handleBuffer = function (...args) { if (!thrown) { thrown = true; throw new Error('boom'); } return real.apply(this, args); };
  pa.budgetAt = Date.now(); pa.packets = 0;
  const before = pa.queue.length ? pa.queue.at(-1).seq : pa.last.seq;
  input(before + 1, 0); input(before + 2, 0);
  await new Promise((r) => setTimeout(r, 0)); await new Promise((r) => setTimeout(r, 0));
  room.handleBuffer = real;
  assert((pa.queue.at(-1)?.seq ?? pa.last.seq) === before + 2, 'inputs after a failed message are still read');
  // A second connection on the same account (a client that did not hand over) retires the older one.
  const b = new Sock(), c = new Sock(), secret = 'k'.repeat(48);
  room.join(b, 'B'); room.join(c, 'C'); steps(1);
  const auth = (sock) => sock.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'auth', secret }) }));
  auth(b); await new Promise((r) => setTimeout(r, 0));
  auth(c); await new Promise((r) => setTimeout(r, 0));
  assert.equal(b.code, S.CLOSE.SUPERSEDED, 'one live ship per account in a room');
  assert.equal(c.code, 0, 'the newest connection keeps flying');
}

// --- A destroyed ship is never sent as a live one (owner bug report, 10 December 2026). ---
// The death goes out in 'deaths'; the snapshot sent in that same tick must leave the dead ship out,
// or clients redraw it alive over its own wreck and the collapse never shows.
{
  class Sock extends EventTarget { sent = []; send(v) { this.sent.push(v); } close() { this.dispatchEvent(new Event('close')); } }
  const room = new S.Room();
  room.stop();
  const a = new Sock(), b = new Sock();
  room.join(a, 'A'); room.join(b, 'B');
  for (let i = 0; i < 5; i++) { room.stop(); room.step(); }
  const [pa, pb] = [...room.players.values()];
  const sa = room.world.ships.get(pa.id), sb = room.world.ships.get(pb.id);
  Object.assign(sb, { x: sa.x + 200, y: sa.y, arrival: 0, shield: 0 });
  for (let i = 0; i < 3; i++) { room.stop(); room.step(); }
  const shipsIn = (frames) => frames.filter((f) => typeof f !== 'string').map((f) => S.decodeServer(f)).filter((m) => m?.type === S.MSG.SNAPSHOT).map((m) => m.ships.map((x) => x.id));
  assert(shipsIn(a.sent).some((ids) => ids.includes(pb.id)), 'B is in A\'s snapshots while alive');
  a.sent.length = 0;
  room.world['damageShip'](pb.id, sb, 99999, pa.id, sb.x, sb.y, 'hull');
  room.stop(); room.step();
  const deathAt = a.sent.findIndex((f) => typeof f === 'string' && f.includes('"deaths"'));
  assert(deathAt >= 0, 'A hears about the death');
  const after = shipsIn(a.sent.slice(deathAt));
  assert(after.length > 0, 'a snapshot follows in the same tick');
  assert(after.every((ids) => !ids.includes(pb.id)), 'the dead ship is left out of snapshots');
}

// 2 bots per side, newcomers locked out, in-place respawns, release when a side empties. ---
{
  class Sock extends EventTarget { sent = []; code = 0; send(v) { this.sent.push(v); } close(code = 1000) { this.code = code; this.dispatchEvent(new Event('close')); } }
  const hz = tune.net.tickHz, g = tune.siege;
  const room = new S.Room();
  room.setPlanet('warzone');
  room.stop();
  // Joining starts the room's real-time timer; the test drives every step itself.
  const steps = (n) => { room.stop(); for (let i = 0; i < n; i++) room.step(); };
  const noClan = new Sock();
  room.join(noClan, 'X', null, 0);
  assert.equal(noClan.code, S.CLOSE.NEED_CLAN, 'Warzone needs a clan');
  const red = new Sock(), blue = new Sock();
  room.join(red, 'Red', null, 1);
  steps(5);
  assert.equal(room.siegePhase, 'peace', 'one side alone: peace');
  room.join(blue, 'Blue', null, 2);
  steps(2);
  assert.equal(room.siegePhase, 'countdown', 'both clans present: countdown');
  steps(g.startCountdownSeconds * hz + 2);
  assert.equal(room.siegePhase, 'war', 'the war begins');
  assert.equal(room.bots.size, 2 * g.botsPerSide, 'two bots per side');
  const late = new Sock();
  room.join(late, 'Late', null, 1);
  assert.equal(late.code, S.CLOSE.WAR_LOCKED, 'no joining mid-war');
  // An attacker destroyed at war stays connected and is back at once.
  const [redId] = [...room.players.values()].filter((p) => p.clan === 1).map((p) => p.id);
  const ship = room.world.ships.get(redId);
  ship.arrival = 0;
  ship.shield = 0;
  room.world['damageShip'](redId, ship, 99999, 0, ship.x, ship.y);
  steps(1);
  assert(room.players.has(redId) && red.code === 0, 'a destroyed pilot stays connected at war');
  steps(3);
  assert(room.world.ships.get(redId)?.hp > 0, 'the attacker respawns at once');
  // The defender takes longer.
  const [blueId] = [...room.players.values()].filter((p) => p.clan === 2).map((p) => p.id);
  const b = room.world.ships.get(blueId);
  b.arrival = 0;
  b.shield = 0;
  room.world['damageShip'](blueId, b, 99999, 0, b.x, b.y);
  steps(hz);
  assert(!room.world.ships.has(blueId), 'the defender waits to respawn');
  steps(g.defenderRespawnSeconds * hz);
  assert(room.world.ships.get(blueId)?.hp > 0, 'then respawns at the pads');
  // A side leaves: release countdown, then the session ends (owner, 17 November 2026): everyone is
  // sent back to the menu, the base resets and the Warzone stays closed for the cooldown.
  blue.close();
  steps(hz);
  assert.equal(room.siegePhase, 'release', 'a side gone (disconnected): release');
  steps(g.endCountdownSeconds * hz + 2);
  assert.equal(room.siegePhase, 'cooldown', 'then the session ends');
  assert.equal(red.code, S.CLOSE.ROUND_OVER, 'remaining pilots are sent back');
  assert.equal(room.players.size, 0, 'nobody left on the planet');
  assert.equal(room.bots.size, 0, 'war bots leave');
  assert.equal(room.world.siege.treasury, g.treasuryHp, 'structures restored');
  const early = new Sock();
  room.join(early, 'Early', null, 1);
  assert.equal(early.code, S.CLOSE.WAR_RESETTING, 'closed while it resets');
  assert.equal(room.siegeStatus().phase, 'cooldown', 'the planet list sees the reset');
  room['cooldownUntilMs'] = Date.now() - 1;
  const again = new Sock();
  room.join(again, 'Again', null, 1);
  assert(again.code === 0 && room.siegePhase === 'peace', 'open again after the cooldown');
  again.close();
  room.stop();
}

// --- Mineral-rich asteroids (owner, 17 November 2026): spawn by the hot zone, at most richMax alive,
// richMineralFactor x minerals, richHpFactor x health, fragments stay rich. ---
{
  const ta = tune.asteroid;
  const w = emptyWorld();
  w.hotZone = { x: 2000, y: 2000, r: tune.hotZone.radius, until: 1e9 };
  for (let i = 0; i < (ta.richRespawnSeconds + 2) * tune.net.tickHz * ta.richMax + 60; i++) w.step();
  const rich = [...w.asteroids.values()].filter((a) => a.rich);
  assert.equal(rich.length, ta.richMax, 'up to richMax rich rocks appear');
  for (const a of rich) {
    const p = S.asteroidPos(a, w.tick, tune);
    const d = Math.hypot(S.wrapDelta(a.x, 2000, tune.world.width), S.wrapDelta(a.y, 2000, tune.world.height));
    assert(d <= tune.hotZone.radius * 1.2 + 1, `spawned in or beside the hot zone (${d.toFixed(0)} px)`);
    assert.equal(a.hp, ta.hp[0] * ta.richHpFactor, 'rich rocks are tougher');
    void p;
  }
  // Destroying one spills richMineralFactor x the minerals; its fragments are rich too.
  const a = rich[0];
  const before = [...w.pickups.values()].filter((k) => k.kind === 'mineral').reduce((n, k) => n + k.value, 0);
  const at = S.asteroidPos(a, w.tick, tune);
  w['damageAsteroid'](a, at, 99999, 1, 0, new Map());
  const after = [...w.pickups.values()].filter((k) => k.kind === 'mineral').reduce((n, k) => n + k.value, 0);
  near(after - before, Math.floor(ta.mineralYield[0] * ta.richMineralFactor * ta.miningMineralFactor * 10 + 1e-8)/10, 1e-6, 'rich rocks pay more minerals');
  const kids = [...w.asteroids.values()].filter((k) => k.rich && k.size === 1);
  assert(kids.length === 2 && kids.every((k) => k.hp === ta.hp[1] * ta.richHpFactor), 'fragments stay rich and tough');
  // Wire: the flag survives encoding.
  const decoded = S.decodeServer(S.encodeAsteroids([kids[0]]));
  assert(decoded.asteroids[0].rich === true && decoded.asteroids[0].family === kids[0].family, 'rich flag on the wire');
}

// --- Both guns on the locked target (owner, 15 November 2026): each gun leads the target from its
// own muzzle, so both streams land; bots get no lock-on assist. ---
{
  for (const dist of [120, 250, 500]) {
    const s = falcon(1000, 1000, 0, tune.ship.minSpeed);
    s.hp = s.hullMax = tune.ship.maxHp;
    const target = { x: 1000 + dist, y: 1000 + 10, ship: true, vx: 0, vy: 120 };
    for (const shots of [0, 1]) {
      s.shots = shots;
      const shot = S.muzzleShot(s, tune, [target]);
      // Where the bullet is when it reaches the target's predicted x.
      const v = Math.hypot(shot.vx, shot.vy);
      const t = (target.x - shot.x) / shot.vx;
      const ty = target.y + target.vy * t;
      const by = shot.y + shot.vy * t;
      assert(Math.abs(by - ty) < tune.ship.radius, `gun ${shot.side} lands on a target ${dist} px out (${(by - ty).toFixed(1)} px off)`);
      void v;
    }
  }
  const s = falcon(1000, 1000, 0, tune.ship.minSpeed);
  s.hp = s.hullMax = tune.ship.maxHp;
  const plain = S.muzzleShot(s, tune, []);
  const off = S.muzzleShot(s, tune, [{ x: 1000, y: 1400, ship: true }]);
  near(Math.atan2(off.vy, off.vx), Math.atan2(plain.vy, plain.vx), 1e-12, 'no target in the cone: guns stay on their resting line');
}

// --- Wire format round trips. ---
{
  const input = { seq: 77, turn: -0.5, aim: NaN, thrust: 1, dash: true, fire: true, missile: true, mine: false, warp: true };
  const back = S.decodeClient(S.encodeInput(input)).input;
  assert.deepEqual({ ...back, aim: 0 }, { ...input, aim: 0 });
  assert(Number.isNaN(back.aim));
  // The old dash-aim float is still on the wire (reserved): whatever an old client puts there is ignored.
  { const buf = S.encodeInput(input); new DataView(buf).setFloat32(18, 1.5, true); assert(!('dashAim' in S.decodeClient(buf).input), 'dash aim is no longer read'); }
  assert.deepEqual(S.decodeClient(S.encodeBuy(0, 2)), { type: S.MSG.BUY, item: 0, tier: 2 });
  const ship = { id: 9, x: 12.5, y: 300.25, heading: 1.5, travelHeading:1.25, speed: 260, dashCharge: 0.25, dashTime: 0, dashCd: 0.5, hp: 40, hullMax: 120, shield: 12.5, kx: -80, ky: 30.5, fireCd: 3, shots: 41, heat: 0.5, overheated: true, turrets: 3, shieldTier: 2, damageTier: 1, missileTier: 2, mineTier: 1, missileCharges: 1, mineCharges: 0, missileCd: 2.5, missileFireCd: 7, mineCd: 7.75, missileShots: 5, mineShots: 3, lockdown: 42.5, warping: true, warpDist: 1234.5, salvage: 87.5, chassis: 2, shieldCd: 1.5, fuel: 33.5, arrival: 1.25 , xp: 37.5, picks: 4, loadout: 5 };
  assert.deepEqual(S.decodeServer(S.encodeSnapshot(1234, 55, [ship])), { type: S.MSG.SNAPSHOT, tick: 1234, ackSeq: 55, guessed: 0, replay: false, queued: 0, ships: [ship] });
  assert.deepEqual(S.decodeServer(S.encodeSnapshot(1234, 55, [ship], 21, true, 4)), { type: S.MSG.SNAPSHOT, tick: 1234, ackSeq: 55, guessed: 21, replay: true, queued: 4, ships: [ship] }, 'snapshots say how many steps were guessed and whether they will be flown again');
  // Other ships travel as compact quantized records (owner, 28 November 2026); our own stays exact.
  {
    const other = { ...ship, id: 10, x: 3999.9, y: 0.04, heading: -7.5, speed: -40.25, kx: 300.7, xp: 70000, hp: 12.34 };
    const snap = S.decodeServer(S.encodeSnapshot(5, 4, [ship, other]));
    assert.deepEqual(snap.ships[0], ship, 'own ship is exact');
    const o = snap.ships[1];
    near(o.x, 3999.9, 1 / 16, 'x to 1/16 px');near(o.y, 0.04, 1 / 16, 'y');near(Math.cos(o.heading - other.heading), 1, 1e-6, 'heading wraps');
    near(o.speed, -40.25, 1 / 16, 'speed keeps its sign');near(o.hp, 12.3, 0.051, 'hp to 0.1');assert.equal(o.xp, 65535, 'xp clamps');assert.equal(o.id, 10);
    assert(S.COMPACT_SHIP_BYTES < S.FULL_SHIP_BYTES / 1.8, 'compact records are about half the size');
  }
  const rockRec = { id: 3, size: 1, x: 10.5, y: 20.25, vx: -30, vy: 12.5, t0: 900, hp: 30, family: 2 };
  assert.deepEqual(S.decodeServer(S.encodeAsteroids([rockRec])).asteroids, [rockRec]);
  assert.deepEqual(S.decodeServer(S.encodeGone([{ id: 3, x: 1.5, y: 2.5 }])).gone, [{ id: 3, x: 1.5, y: 2.5 }]);
  const shot = { owner: 4, x: 5.5, y: 6.5, vx: 900, vy: -12.5, side: -1 };
  assert.deepEqual(S.decodeServer(S.encodeShots(88, [shot])), { type: S.MSG.SHOTS, tick: 88, shots: [shot] });
}

// --- Planet view and fixed-sun lighting (render/planet.ts, from the environment handoff v09). ---
{
  const P = S.planet;
  const R = 608.25;
  // Projection: centre unchanged, compressed toward the rim, hidden past a quarter turn.
  assert.deepEqual(P.projectOffset(0, 0, R), { x: 0, y: 0, scale: 1, visible: true });
  const mid = P.projectOffset(600, 0, R);
  near(mid.x, R * Math.sin(600 / R), 1e-9, 'projection is R sin(r/R)');
  assert(mid.scale < 1 && mid.scale > 0, 'things shrink toward the horizon');
  assert.equal(P.projectOffset(P.horizonDistance(R) + 1, 0, R).visible, false, 'hidden over the horizon');
  assert.equal(P.projectOffset(0, -(P.horizonDistance(R) - 1), R).visible, true);

  const sun = P.sunState(tune.planet.sunAzimuthDeg, tune.planet.sunElevationDeg);
  const RL = P.lightingRadius(tune.world.width);
  const f0 = P.planetFrame(0, 0, 0, RL, sun);
  // Reference daylight shadow from the handoff: about 17 px right and 27 px down at reach 56.
  const sh = P.shipShadow(f0.sun, 56);
  near(sh.x, 17.1, 0.2, 'reference shadow x');
  near(sh.y, 27.4, 0.2, 'reference shadow y');
  assert.equal(f0.daylight, 1);

  // Planet rotation and travel move the same position: turning the planet by an angle lights the
  // view exactly like travelling that far. Surface coordinates co-rotate with fixed objects.
  const byTravel = P.planetFrame(RL * 0.7, 0, 0, RL, sun);
  const byRotation = P.planetFrame(0, 0, (0.7 * 180) / Math.PI, RL, sun);
  for (const k of ['x', 'y', 'z']) near(byTravel.sun[k], byRotation.sun[k], 1e-12, 'rotation equals travel');
  near(byRotation.camera.x, 0, 1e-9, 'planet rotation does not slide terrain beneath fixed foundations');
  near(byTravel.camera.x, RL * .7, 1e-9, 'travel still scrolls the surface');
  for (const angle of [0,45,90,180,270,360,720]) {
    const f = P.planetFrame(123,45,angle,RL,sun);
    assert.deepEqual(f.camera,{x:123,y:45},'fixed surface texels survive every rotation');
  }
  // Stopping both freezes the light; heading is not an input at all.
  assert.deepEqual(P.planetFrame(123, 45, 10, RL, sun), P.planetFrame(123, 45, 10, RL, sun));
  // One lap of the wrapping map, or one full turn, brings the same light back: no jump at the seam.
  const lap = P.planetFrame(123 + tune.world.width, 45 + tune.world.height, 10, RL, sun);
  const turn = P.planetFrame(123, 45, 370, RL, sun);
  const here = P.planetFrame(123, 45, 10, RL, sun);
  for (const k of ['x', 'y', 'z']) {
    near(lap.sun[k], here.sun[k], 1e-9, 'light repeats across the map seam');
    near(turn.sun[k], here.sun[k], 1e-9, 'light repeats after a full turn');
  }
  // Night: the far side has no direct light, so no shadow; brightness never drops below 0.3.
  const night = P.planetFrame(0, 0, 180, RL, sun);
  assert.equal(night.daylight, 0, 'night removes the direct shadow');
  near(night.brightness, 0.3, 1e-9, 'night keeps a floor of brightness');
  // Low sun: the shadow lengthens but is bounded.
  const low = P.shipShadow({ x: 1, y: 0, z: 0.01 }, 56);
  near(Math.hypot(low.x, low.y), 56 * 2.5, 1e-9, 'shadow length is bounded');
}

// --- Thruster exhaust (render/thrusters.ts): the handoff lab's own acceptance cases. ---
{
  const { ThrusterVFX } = S.thrusters;
  const idleIn = { throttle: false, left: false, right: false };
  const origins = [{ x: -20, y: 30, width: 12, angle: 0 }, { x: 20, y: 30, width: 12, angle: 0 }];
  const v = new ThrusterVFX(() => 0.5);
  for (let i = 0; i < 60; i++) v.update(1 / 60, idleIn, origins);
  assert(v.particles.length > 0, 'steady idle exhaust');
  assert.deepEqual(v.bursts, [0, 0]);
  v.update(1 / 60, { ...idleIn, left: true }, origins);
  assert.deepEqual(v.strong, [false, true], 'left turn drives the right (outside) engine');
  assert.deepEqual(v.bursts, [0, 1]);
  for (let i = 0; i < 120; i++) v.update(1 / 60, { ...idleIn, left: true }, origins);
  assert.deepEqual(v.bursts, [0, 1], 'a held turn never bursts again');
  v.update(1 / 60, idleIn, origins);
  v.update(1 / 60, { ...idleIn, throttle: true }, origins);
  assert.deepEqual(v.strong, [true, true], 'throttle drives both engines');
  assert.deepEqual(v.bursts, [1, 2]);
  for (let i = 0; i < 120; i++) v.update(1 / 60, { ...idleIn, throttle: true }, origins);
  assert.deepEqual(v.bursts, [1, 2], 'held throttle never bursts again');
  v.update(1 / 60, idleIn, origins);
  v.update(1 / 60, { ...idleIn, right: true }, origins);
  assert.deepEqual(v.strong, [true, false], 'right turn drives the left engine');
  assert(v.particles.length <= 900 && v.particles.every((p) => Number.isFinite(p.x) && p.w > 0 && p.h > 0), 'bounded, valid particles');
  const burst = new ThrusterVFX(() => 0.5);
  burst.update(1 / 60, { ...idleIn, throttle: true }, origins);
  assert(burst.particles.length >= 172, 'burst emits at least 86 per engine');
  const big = new ThrusterVFX(() => 0.5);
  const small = new ThrusterVFX(() => 0.5);
  big.spawn(origins[0], true);
  small.spawn({ ...origins[0], particleScale: 0.375 }, true);
  near(small.particles[0].w / big.particles[0].w, 0.375, 1e-12, 'particles scale with the craft');
  near(small.particles[0].vy / big.particles[0].vy, 0.375, 1e-12, 'particle speed scales with the craft');
  // At top speed both engines run strong and the plume is longer: taller, faster particles (owner,
  // 15 November: the plume grows by speed, not by lingering).
  const slow = new ThrusterVFX(() => 0.5);
  const fast = new ThrusterVFX(() => 0.5);
  for (let i = 0; i < 30; i++) {
    slow.update(1 / 60, idleIn, origins, 1);
    fast.update(1 / 60, { ...idleIn, speedTrail: 1 }, origins, 1);
  }
  assert.deepEqual(fast.strong, [true, true], 'top speed keeps both engines strong');
  // Same engine strength (throttle held), with and without the top-speed stretch.
  const held = new ThrusterVFX(() => 0.5);
  const top = new ThrusterVFX(() => 0.5);
  for (let i = 0; i < 30; i++) {
    held.update(1 / 60, { ...idleIn, throttle: true }, origins, 1);
    top.update(1 / 60, { ...idleIn, throttle: true, speedTrail: 1 }, origins, 1);
  }
  const fastest = (v) => Math.max(...v.particles.map((p) => Math.hypot(p.vx, p.vy)));
  const longest = (v) => Math.max(...v.particles.map((p) => p.life));
  assert(fastest(top) > fastest(held) * 1.5, 'top-speed plume particles fly faster');
  near(longest(top), longest(held), 1e-9, 'and do not linger longer');
  // Speed and life scales (client tune): faster particles that fade sooner.
  const tuned = new ThrusterVFX(() => 0.5);
  const plain = new ThrusterVFX(() => 0.5);
  tuned.speedScale = 2;
  tuned.lifeScale = 0.5;
  // They apply as the plume stretches (full at top speed); the idle plume keeps its original look.
  tuned.update(1 / 60, { ...idleIn, speedTrail: 1 }, origins, 0);
  plain.update(1 / 60, { ...idleIn, speedTrail: 1 }, origins, 0);
  near(tuned.particles[0].vy / plain.particles[0].vy, 2, 1e-12, 'speed scale at top speed');
  near(tuned.particles[0].life / plain.particles[0].life, 0.5, 1e-12, 'life scale at top speed');
  const idleT = new ThrusterVFX(() => 0.5);
  const idleP = new ThrusterVFX(() => 0.5);
  idleT.speedScale = 2;
  idleT.lifeScale = 0.5;
  for (let i = 0; i < 6; i++) { idleT.update(1 / 60, idleIn, origins, 0); idleP.update(1 / 60, idleIn, origins, 0); }
  near(idleT.particles[0].life, idleP.particles[0].life, 1e-12, 'idle plume unchanged by the scales');
  const parked = new ThrusterVFX(() => 0.5);
  for (let i = 0; i < 30; i++) parked.update(1 / 60, { ...idleIn, throttle: i % 2 === 0, off: true }, origins, 0);
  assert.equal(parked.particles.length, 0, 'landed: engines off, no exhaust');
  const streams=[];
  for(const speedBand of ['slow','cruise','fast']){
    const fx=new ThrusterVFX(()=>.5);
    for(let i=0;i<10;i++)fx.update(1/60,{...idleIn,speedBand},origins);
    streams.push(fx);
  }
  assert.equal(new Set(streams.map(f=>f.particles[0].colour)).size,3,'slow/cruise/fast streams have distinct colours');
  assert(streams.every(f=>f.particles.length===streams[0].particles.length),'speed colours add no particles');
  assert.equal(S.thrusters.exhaustSpeedBand(tune.ship.minSpeed,tune.ship.cruiseSpeed,tune.ship.maxSpeed),'slow');
  assert.equal(S.thrusters.exhaustSpeedBand(tune.ship.cruiseSpeed,tune.ship.cruiseSpeed,tune.ship.maxSpeed),'cruise');
  assert.equal(S.thrusters.exhaustSpeedBand(tune.ship.maxSpeed,tune.ship.cruiseSpeed,tune.ship.maxSpeed),'fast');
}

// --- Dash: press = dashChargeSeconds wind-up; the direction held when it completes is where the
// boost goes, at dashSpeedFactor x top speed for dashDuration, ignoring the brake; then it eases out. ---
{
  const dt = 1 / tune.net.tickHz;
  const sh = falcon(0, 0, Math.PI / 2, tune.ship.minSpeed);
  sh.hp = sh.hullMax = tune.ship.maxHp;
  const boost = S.dashSpeed(sh.hullMax, tune);
  near(boost, tune.ship.maxSpeed * tune.ship.dashSpeedFactor, 1e-9, 'dash speed is a multiple of top speed');
  S.stepShip(sh, { ...idle, thrust: -1, dash: true }, dt, tune);
  assert(sh.dashCharge > 0 && sh.dashTime === 0, 'pressing dash starts the charge');
  const chargeHeading = sh.heading;
  let charge = 1;
  while (sh.dashCharge > 0) {
    // Slight steering only during the charge (owner, 16 November 2026: ship.dashSteerFactor).
    const before = sh.heading;
    S.stepShip(sh, { ...idle, thrust: -1, turn: 1 }, dt, tune);
    const slight = tune.ship.turnRate * tune.ship.dashSteerFactor * dt;
    if (sh.dashCharge > 0) assert(sh.heading > before && sh.heading - before <= slight + 1e-9, 'only slight steering while charging');
    charge++;
  }
  assert(Math.abs(charge * dt - tune.ship.dashChargeSeconds) <= dt, `charge lasts dashChargeSeconds (${charge} steps)`);
  assert(sh.heading - chargeHeading <= charge * tune.ship.turnRate * tune.ship.dashSteerFactor * dt + 1e-9, 'the charge steers only slightly');
  sh.heading = Math.PI / 2;
  let n = 0;
  let y0 = sh.y;
  const startY = sh.y;
  while (sh.dashTime > 0) {
    y0 = sh.y;
    S.stepShip(sh, { ...idle, thrust: -1 }, dt, tune);
    near((sh.y - y0) / dt, boost, 1e-6, 'boost speed holds while braking');
    n++;
  }
  near(sh.y - startY, boost * tune.ship.dashDuration, boost * 2 * dt, 'boost distance = dash speed x duration');
  assert(Math.abs(n * dt - tune.ship.dashDuration) <= 2 * dt, `boost lasts dashDuration (${n} steps)`);
  S.stepShip(sh, { ...idle, thrust: 0 }, dt, tune);
  // Above top speed the extra bleeds at the braking rate; at 1x the boost is top speed already.
  near(sh.speed, Math.max(tune.ship.maxSpeed, boost - tune.ship.braking * dt), 1e-6, 'eases out of the boost');
  for (let i = 0; i < 6 * tune.net.tickHz; i++) S.stepShip(sh, { ...idle, thrust: 0 }, dt, tune);
  near(sh.speed, tune.ship.cruiseSpeed, 1e-6, 'returns to cruise after dash when throttle released');
  // Steering returns once the boost is over.
  const before = sh.heading;
  S.stepShip(sh, { ...idle, turn: 1 }, dt, tune);
  assert(sh.heading > before, 'steering is back after the dash');
  // No direction held: straight on.
  const b = falcon(0, 0, 0.3, tune.ship.cruiseSpeed);
  b.hullMax = b.hp = tune.ship.maxHp;
  b.dashCd = 0;
  S.stepShip(b, { ...idle, dash: true }, dt, tune);
  while (b.dashCharge > 0) S.stepShip(b, idle, dt, tune);
  near(b.heading, 0.3, 1e-9, 'no direction held: straight ahead');
}

// --- Missiles and mines: bought in tiers, charges refill one at a time and are held; missiles lock
// ships only and home; mines arm, creep and blow up; both can be shot down (turrets alone barely). ---
{
  const sp = tune.shop;
  const mt = tune.missile;
  const mn = tune.mine;
  // Shop and charges.
  {
    const s = falcon(0, 0, 0, 0);
    s.hp = s.hullMax = 500;
    assert.equal(s.missileCharges, 0, 'no missiles before buying');
    S.stepShip(s, { ...idle, missile: true }, dt, tune);
    assert.equal(s.missileShots, 0, 'nothing fires without a charge');
    assert(S.buy(s, 'missile', 0, tune), 'missile tier 1 bought');
    assert.equal(s.missileTier, 1);
    assert.equal(s.missileCharges, 1, 'a bought tier comes with its charge');
    assert(S.buy(s, 'missile', 1, tune) && s.missileCharges === 2, 'tier 2 adds a charge');
    S.stepShip(s, { ...idle, missile: true }, dt, tune);
    assert.equal([s.missileCharges, s.missileShots].join(), '1,1', 'one press, one missile');
    // Each missile tier speeds the reload (owner, 21 November 2026): tier 2 reloads in refillSeconds / 2.
    near(s.missileCd, mt.refillSeconds / 2 - dt, dt, 'refill timer starts');
    for (let i = 0; i < Math.ceil(mt.refillSeconds / 2 * tune.net.tickHz) + 1; i++) S.stepShip(s, idle, dt, tune);
    assert.equal(s.missileCharges, 2, 'refilled after refillSeconds');
    for (let i = 0; i < 20 * tune.net.tickHz; i++) S.stepShip(s, idle, dt, tune);
    assert.equal(s.missileCharges, 2, 'charges are held, capped at the tier');
    assert(S.buy(s, 'mine', 0, tune) && s.mineCharges === 1, 'mine tier 1 bought with a charge');
  }
  // Missile lock: ships in the cone only, nearest the nose; never rocks.
  {
    const w = emptyWorld();
    const a = placeShip(w, 1, 1000, 1000, 0);
    const b = placeShip(w, 2, 1500, 1000 + 500 * Math.tan(((mt.lockConeDeg - 5) * Math.PI) / 180), 0);
    const c = placeShip(w, 3, 1000, 1500, 0); // 90 degrees off the nose
    assert.equal(S.missileLock(1, a, w.ships, tune), 2, 'locks the ship inside the cone');
    b.x = 1000 + mt.lockRange + 200;
    b.y = 1000;
    assert.equal(S.missileLock(1, a, w.ships, tune), 0, 'nothing beyond lockRange or outside the cone');
    void c;
  }
  // A missile homes onto a ship that is off its nose and hits it; owner credited.
  {
    const w = emptyWorld();
    w.tune.ship.minSpeed = 0;
    const a = placeShip(w, 1, 1000, 1000, 0);
    const b = placeShip(w, 2, 1600, 1150, 0);
    a.speed = b.speed = 0;
    a.missileTier = 1;
    a.missileCharges = 1;
    const full = b.hp + b.shield;
    w.stepShip(1, { ...idle, thrust: -1, missile: true });
    assert.equal(w.ordnance.size, 1, 'missile launched');
    const m = [...w.ordnance.values()][0];
    assert.equal(m.target, 2, 'locked on the ship');
    let blasts = [];
    for (let i = 0; i < 4 * tune.net.tickHz && w.ordnance.size; i++) {
      w.stepShip(1, { ...idle, thrust: -1 });
      w.stepShip(2, { ...idle, thrust: -1 });
      w.step();
      blasts.push(...w.drain().blasts);
    }
    assert.equal(w.ordnance.size, 0, 'missile spent');
    near(full - (b.hp + b.shield), mt.damage, 1e-6, 'missile does missile.damage');
    assert(blasts.some((x) => x.kind === 'missile' && !x.shot), 'hit blast reported');
  }
  // Without a lock it flies straight and fizzles at the end of its life.
  {
    const w = emptyWorld();
    const a = placeShip(w, 1, 1000, 1000, 0);
    a.missileTier = 1;
    a.missileCharges = 1;
    w.stepShip(1, { ...idle, missile: true });
    const m = [...w.ordnance.values()][0];
    assert.equal(m.target, 0, 'no lock with nobody around');
    let steps = 0;
    while (w.ordnance.size && steps < 10 * tune.net.tickHz) {
      w.step();
      w.drain();
      steps++;
    }
    near(steps * dt, mt.lifeSeconds, 2 * dt, 'fizzles after lifeSeconds');
  }
  // Mines: dropped behind, harmless until armed, creep toward a ship in seekRange, blast with falloff.
  {
    const w = emptyWorld();
    w.tune.ship.minSpeed = 0;
    const a = placeShip(w, 1, 1000, 1000, 0);
    a.speed = 0;
    a.mineTier = 1;
    a.mineCharges = 1;
    w.stepShip(1, { ...idle, thrust: -1, mine: true });
    const m = [...w.ordnance.values()][0];
    assert(m && m.kind === 'mine' && m.x < a.x, 'mine dropped behind the ship');
    for (let i = 0; i < 3 * tune.net.tickHz; i++) { w.stepShip(1, { ...idle, thrust: -1 }); w.step(); }
    assert.equal(w.ordnance.size, 1, 'owner never sets off their own mine');
    // An enemy parked inside seekRange but outside the trigger: the mine creeps to it.
    const b = placeShip(w, 2, 2500, 2500, 0); // placed far off, then moved in
    b.speed = 0;
    b.x = m.x;
    b.y = m.y + mn.seekRange - 20;
    const startD = Math.hypot(b.x - m.x, b.y - m.y);
    w.stepShip(1, { ...idle, thrust: -1 });
    w.stepShip(2, { ...idle, thrust: -1 });
    w.step();
    near(startD - Math.hypot(b.x - m.x, b.y - m.y), mn.seekSpeed * dt, 1e-6, 'mine creeps at seekSpeed');
    const full = b.hp + b.shield;
    let blasts = [];
    for (let i = 0; i < 5 * tune.net.tickHz && w.ordnance.size; i++) {
      w.stepShip(1, { ...idle, thrust: -1 });
      w.stepShip(2, { ...idle, thrust: -1 });
      w.step();
      blasts.push(...w.drain().blasts);
    }
    assert.equal(w.ordnance.size, 0, 'mine went off');
    const lost = full - (b.hp + b.shield);
    assert(lost >= mn.damage * 0.5 - 1e-6 && lost <= mn.damage + 1e-6, `blast damage within falloff (${lost})`);
    assert(blasts.some((x) => x.kind === 'mine' && x.r === mn.blastRadius), 'mine blast reported at blastRadius');
    assert.equal(a.shield, S.maxShield(a, tune), 'owner untouched by the blast');
  }
  // maxActive: dropping one more removes the oldest.
  {
    const w = emptyWorld();
    const a = placeShip(w, 1, 1000, 1000, 0);
    a.mineTier = 4;
    for (let i = 0; i < mn.maxActive + 1; i++) {
      a.mineCharges = 1;
      w.stepShip(1, { ...idle, mine: true });
      w.stepShip(1, idle);
    }
    assert.equal(w.ordnance.size, mn.maxActive, 'at most maxActive mines each');
  }
  // Shoot-down: missile hp outlasts two turrets over its life, falls to a few main-gun hits.
  {
    const turretDps = tune.turret.damage * tune.net.tickHz / tune.turret.fireIntervalSteps;
    assert(2 * turretDps * mt.lifeSeconds < mt.hp + 1e-9 || 2 * turretDps * 2 < mt.hp, `two turrets cannot reliably kill a missile (${2 * turretDps}/s vs hp ${mt.hp})`);
    assert(Math.ceil(mt.hp / tune.weapon.damage) <= 3, 'main gun finishes a missile in a few hits');
    assert(Math.ceil(mn.hp / tune.weapon.damage) <= 3, 'main gun finishes a mine in a few hits');
    // A main-gun bullet into an enemy mine reduces its hp; enough of them pop it as "shot".
    const w = emptyWorld();
    w.tune.ship.minSpeed = 0;
    const a = placeShip(w, 1, 1000, 1000, 0);
    const b = placeShip(w, 2, 2000, 2000, 0);
    a.speed = b.speed = 0;
    b.mineTier = 1;
    b.mineCharges = 1;
    w.stepShip(2, { ...idle, thrust: -1, mine: true });
    const mine = [...w.ordnance.values()][0];
    mine.x = 1000 + tune.weapon.convergeDistance; // where the two gun streams cross
    mine.y = 1000;
    mine.armAt = w.tick + 1e6; // keep it from seeking during the test
    let shot = false;
    for (let i = 0; i < 3 * tune.net.tickHz && !shot; i++) {
      a.x = 1000; a.y = 1000; a.heading = 0;
      w.stepShip(1, { ...idle, thrust: -1, fire: true });
      w.stepShip(2, { ...idle, thrust: -1 });
      w.step();
      shot = w.drain().blasts.some((x) => x.kind === 'mine' && x.shot);
    }
    assert(shot && w.ordnance.size === 0, 'guns shoot a mine down');
  }
  // Turret priority: an incoming missile before the ship that fired it.
  {
    const w = emptyWorld();
    w.tune.ship.minSpeed = 0;
    const a = placeShip(w, 1, 1000, 1000, 0);
    const b = placeShip(w, 2, 1000, 1300, 0);
    a.speed = b.speed = 0;
    a.turrets = 1;
    // A missile from b parked above a, off the line to b.
    w.ordnance.set(9, { id: 9, kind: 'missile', owner: 2, x: 1000, y: 800, heading: -Math.PI / 2, speed: 0, hp: 1e6, life: 1e6, armAt: 0, target: 0, damage: 0, blast: 0, turn: 0 });
    const shots = [];
    for (let i = 0; i < 60; i++) {
      w.ordnance.get(9).x = 1000; w.ordnance.get(9).y = 800;
      w.stepShip(1, { ...idle, thrust: -1 });
      w.stepShip(2, { ...idle, thrust: -1 });
      w.step();
      shots.push(...w.drain().shots);
    }
    assert(shots.length && shots.every((x) => x.vy < 0), 'turret shoots the missile before the ship');
  }
  // The room streams nearby ordnance to each player with its snapshots.
  {
    class Sock extends EventTarget { sent = []; send(v) { this.sent.push(v); } close() { this.dispatchEvent(new Event('close')); } }
    const room = new S.Room(1);
    room.setBots(false);
    const sock = new Sock();
    room.join(sock, 'P');
    room.stop();
    const me = [...room.world.ships.values()][0];
    room.world.ordnance.set(77, { id: 77, kind: 'mine', owner: 999, x: me.x + 50, y: me.y, heading: 0, hp: tune.mine.hp / 2, life: 1e6, armAt: 1e9, target: 0, damage: 0, blast: 0, turn: 0 });
    for (let i = 0; i < 10; i++) room.step();
    const frames = sock.sent.filter((m) => typeof m !== 'string').map((m) => S.decodeServer(m)).filter((m) => m && m.type === S.MSG.ORDNANCE);
    assert(frames.length, 'ordnance frames sent');
    const it = frames.at(-1).items.find((o) => o.id === 77);
    assert(it && it.kind === 1 && !it.armed, 'nearby mine streamed, not yet armed');
    near(it.hp, 0.5, 0.01, 'hp sent as a fraction');
  }
  // Actual fan-out: the indexed result equals a full toroidal scan for each viewer.
  {
    class Sock extends EventTarget { sent = []; send(v) { this.sent.push(v); } close() {} }
    const room = new S.Room(1);
    room.setBots(false);
    for(let i=0;i<8;i++){ room.join(new Sock(),'Viewer'+i); room.stop(); }
    assert.equal(room.players.size,8);
    for (let i=0;i<96;i++) room.world.ordnance.set(i+1,{
      id:i+1,kind:'mine',owner:999,x:i*141.3%4000,y:i*735.6%4000,heading:0,hp:tune.mine.hp,
      life:1e6,armAt:1e9,target:0,damage:0,blast:0,turn:0,
    });
    room.step();
    const frames = p=>p.ws.sent.filter(x=>typeof x!=='string').map(S.decodeServer).filter(x=>x?.type===S.MSG.ORDNANCE);
    for(const p of room.players.values()){
      const expected=[...room.world.ordnance.values()].filter(o=>S.wrapDist2(p.ship.x,p.ship.y,o.x,o.y,4000,4000)<=tune.net.interestRadius**2);
      assert.deepEqual(new Set(frames(p).at(-1).items.map(o=>o.id)),new Set(expected.map(o=>o.id)));
    }
    room.world.ordnance.clear();
    for(let i=0;i<30;i++)room.step();
    for(const p of room.players.values()){
      const sent=frames(p);
      assert.equal(sent.length,2);
      assert.equal(sent[1].items.length,0);
    }
  }
  // Bounty: the strongest real player, never a bot, only with two or more players; the holder
  // keeps it on a tie; its position goes to everyone. A launched missile's lock reaches clients.
  {
    class Sock extends EventTarget { sent = []; send(v) { this.sent.push(v); } close() { this.dispatchEvent(new Event('close')); } }
    const bounty = (sock) => sock.sent.filter((m) => typeof m === 'string').map((m) => JSON.parse(m)).filter((m) => m.type === 'bounty').pop();
    const room = new S.Room();
    room.setBots(true);
    const s1 = new Sock();
    room.join(s1, 'A');
    room.stop();
    for (let i = 0; i < 31; i++) room.step();
    assert.equal(bounty(s1).id, 0, 'no bounty with one player (bots never carry it)');
    const ids = [...room.players.keys()];
    for (const b of room.bots.values()) b.ship.hullMax = 999;
    const s2 = new Sock();
    room.join(s2, 'B');
    room.stop();
    const [a, b] = [...room.players.values()];
    a.ship.hullMax = 120;
    b.ship.hullMax = 80;
    for (let i = 0; i < 31; i++) room.step();
    const m = bounty(s2);
    assert.equal(m.id, a.id, 'the stronger player carries the bounty, not the stronger bots');
    assert.deepEqual([m.x, m.y], [Math.round(a.ship.x), Math.round(a.ship.y)], 'holder position sent');
    b.ship.hullMax = 120;
    for (let i = 0; i < 31; i++) room.step();
    assert.equal(bounty(s1).id, a.id, 'holder keeps it on a tie');
    b.ship.hullMax = 121;
    for (let i = 0; i < 31; i++) room.step();
    assert.equal(bounty(s1).id, b.id, 'passes to a stronger player');
    void ids;
    // Isolate wire delivery from the random bounty battle: bots can attract the
    // lock and rocks can destroy the missile before its first streamed frame.
    const wire = new S.Room(1);
    wire.tune.asteroid.targetMass = 0;
    wire.world.asteroids.clear();
    const source = new Sock(), target = new Sock();
    wire.join(source, 'Source'); wire.join(target, 'Target'); wire.stop();
    const [shooter, receiver] = [...wire.players.values()];
    Object.assign(shooter.ship, { arrival: 0, x: 1000, y: 1000, heading: 0, missileTier: 1, missileCharges: 1 });
    Object.assign(receiver.ship, { arrival: 0, x: 1400, y: 1000 });
    wire.world.stepShip(shooter.id, { ...idle, missile: true });
    for (let i = 0; i < 3; i++) wire.step();
    const ord = target.sent.filter((x) => typeof x !== 'string').map((x) => S.decodeServer(x)).filter((x) => x && x.type === S.MSG.ORDNANCE).pop();
    assert(ord && ord.items.some((o) => o.kind === 0 && o.owner === shooter.id && o.target === receiver.id), 'target sees the missile locked on them');
  }
  // Wire: ordnance frames round-trip; inputs carry the two new flags.
  {
    const items = [
      { id: 7, kind: 0, owner: 3, target: 9, x: 12.5, y: 99.25, heading: 1.25, hp: 0.5, armed: true },
      { id: 8, kind: 1, owner: 4, target: 0, x: 1, y: 2, heading: -2, hp: 1, armed: false },
    ];
    const back = S.decodeServer(S.encodeOrdnance(items));
    assert.equal(back.type, S.MSG.ORDNANCE);
    assert.equal(back.items.length, 2);
    for (let i = 0; i < 2; i++) {
      for (const k of ['id', 'kind', 'owner', 'target', 'armed']) assert.equal(back.items[i][k], items[i][k], `ordnance ${k}`);
      for (const k of ['x', 'y', 'heading']) near(back.items[i][k], items[i][k], 1e-4, `ordnance ${k}`);
      near(back.items[i].hp, items[i].hp, 0.01, 'ordnance hp');
    }
  }
}

// --- Lockdown and warp-out: the warp is offline for lockdownSeconds after drop-in; then Warp starts
// warp mode (accelerate to warp speed, slight steering, no firing); damage resets the distance;
// rocks are plowed through; covering warp.distance extracts the ship. ---
{
  const wt = tune.warp;
  // Lockdown counts down; Warp does nothing until it is over.
  {
    const w = emptyWorld();
    const s = placeShip(w, 1, 1000, 1000, 0);
    assert.equal(s.lockdown, wt.lockdownSeconds, 'lockdown starts at drop-in');
    w.stepShip(1, { ...idle, warp: true });
    assert.equal(s.warping, false, 'warp offline during lockdown');
    s.lockdown = dt / 2;
    w.stepShip(1, idle);
    assert.equal(s.lockdown, 0, 'lockdown ends');
    w.stepShip(1, { ...idle, warp: true });
    assert.equal(s.warping, true, 'warp starts after lockdown');
    w.stepShip(1, { ...idle, warp: true });
    assert.deepEqual([s.warping, s.warpDist], [false, 0], 'pressing again cancels and clears the distance');
  }
  // Warp mode: speed rises to warp speed regardless of throttle; steering is limited; no firing.
  {
    const s = falcon(0, 0, 0, tune.ship.cruiseSpeed);
    s.hp = s.hullMax = tune.ship.maxHp;
    s.missileTier = s.missileCharges = 1;
    S.stepShip(s, { ...idle, warp: true }, dt, tune);
    const ws = S.warpSpeed(s.hullMax, tune);
    for (let i = 0; i < 10 * tune.net.tickHz; i++) S.stepShip(s, { ...idle, thrust: -1, fire: true, missile: true, dash: true }, dt, tune);
    near(s.speed, ws, 1e-6, 'warp speed held, braking ignored');
    assert(ws > S.topSpeed(s.hullMax, tune) && ws <= S.topSpeed(s.hullMax, tune) * 1.5, 'warp only slightly faster than top speed');
    assert.deepEqual([s.shots, s.missileShots, s.dashCharge, s.dashTime], [0, 0, 0, 0], 'no guns, missiles or dash in warp');
    const h0 = s.heading;
    const corner = S.cornerFactor(s, tune);
    S.stepShip(s, { ...idle, turn: 1 }, dt, tune);
    near(s.heading - h0, tune.ship.turnRate * dt * wt.steerFactor * corner, 1e-9, 'slight steering only');
    const d0 = s.warpDist;
    S.stepShip(s, idle, dt, tune);
    near(s.warpDist - d0, ws * dt, 1e-6, 'warp distance grows with distance flown');
  }
  // Damage resets the distance (warp continues); rocks are plowed through without damage or reset.
  {
    const w = emptyWorld();
    w.tune.ship.minSpeed = 0;
    const a = placeShip(w, 1, 1000, 1000, 0);
    const b = placeShip(w, 2, 1300, 1000, Math.PI);
    a.lockdown = 0;
    b.speed = 0;
    w.stepShip(1, { ...idle, warp: true });
    a.warpDist = 800;
    const full = a.hp + a.shield;
    let reset = false;
    for (let i = 0; i < 30 && !reset; i++) {
      b.x = a.x + 300; b.y = a.y; b.heading = Math.PI;
      w.stepShip(1, idle);
      w.stepShip(2, { ...idle, thrust: -1, fire: true });
      w.step();
      w.drain();
      reset = a.hp + a.shield < full;
    }
    assert(reset && a.warping && a.warpDist < 100, `hit in warp resets the distance, warp continues (${a.warpDist.toFixed(0)})`);
    // A rock dead ahead: smashed, no damage, distance kept.
    const w2 = emptyWorld();
    const c = placeShip(w2, 1, 1000, 1000, 0);
    c.lockdown = 0;
    w2.stepShip(1, { ...idle, warp: true });
    c.warpDist = 500;
    const rk = rock(w2, 0, 1000 + tune.asteroid.radius[0] + 20, 1000);
    const hp = c.hp + c.shield;
    let gone = false;
    for (let i = 0; i < 20 && !gone; i++) {
      w2.stepShip(1, idle);
      w2.step();
      w2.drain();
      gone = !w2.asteroids.has(rk.id);
    }
    assert(gone, 'warping ship smashes the rock');
    assert.equal(c.hp + c.shield, hp, 'no damage from plowing through');
    assert(c.warpDist > 500, 'distance kept');
    assert.deepEqual([c.kx, c.ky], [0, 0], 'no knockback');
  }
  // Turrets hold fire in warp.
  {
    const w = emptyWorld();
    w.tune.ship.minSpeed = 0;
    const a = placeShip(w, 1, 1000, 1000, 0);
    a.lockdown = 0;
    a.turrets = 2;
    rock(w, 0, 1000, 1200, 0, 0, 1e6);
    w.stepShip(1, { ...idle, warp: true });
    let fired = 0;
    for (let i = 0; i < 60; i++) {
      w.stepShip(1, idle);
      w.step();
      fired += w.drain().shots.length;
    }
    assert.equal(fired, 0, 'no turret fire while warping');
  }
  // A late input makes the server guess steps by repeating the last input: one-shot presses must not
  // repeat (the warp would toggle back off, a missile would fire again).
  {
    class Sock extends EventTarget { sent = []; send(v) { this.sent.push(v); } close() {} }
    const room = new S.Room(1);
    room.setBots(false);
    room.join(new Sock(), 'Lag');
    room.stop();
    const [p] = [...room.players.values()];
    p.started = true; p.ship.arrival = 0; // Post-arrival gameplay fixture.

    p.ship.lockdown = 0;
    p.ship.missileTier = 2;
    p.ship.missileCharges = 2;
    p.queue.push({ ...idle, seq: 1, missile: true });
    room.step();
    for (let i = 0; i < 4; i++) room.step(); // no inputs arrive: guessed steps
    assert.equal(p.ship.missileShots, 1, 'one missile, not one per guessed step');
    p.queue.push({ ...idle, seq: 2, warp: true });
    room.step();
    for (let i = 0; i < 4; i++) room.step();
    assert.equal(p.ship.warping, true, 'warp stays on through guessed steps');
  }
  // Extraction through the room: the pilot gets a result, the connection closes with EXTRACTED,
  // everyone else sees the warp-out, and the ship is gone from the planet.
  {
    class Sock extends EventTarget { sent = []; closed = 0; send(v) { this.sent.push(v); } close(code) { this.closed = code; this.dispatchEvent(new Event('close')); } }
    const room = new S.Room(1);
    room.setBots(false);
    const s1 = new Sock();
    const s2 = new Sock();
    room.join(s1, 'Runner');
    room.join(s2, 'Watcher');
    room.stop();
    const [p1, p2] = [...room.players.values()];
    const id = p1.id;
    // Keep the watcher well away: two ships spawned on top of each other would bump, and any hit
    // resets a warp run (random spawns made this flaky once ship bumps arrived).
    p2.ship.x = (p1.ship.x + tune.world.width / 2) % tune.world.width;
    p1.started = true; p1.ship.arrival = 0; // Post-arrival gameplay fixture.
 // as if its client had sent inputs
    p1.ship.lockdown = 0;
    p1.ship.warping = true;
    p1.ship.warpDist = wt.distance - 1;
    for (let i = 0; i < 3 && !s1.sent.some((m) => typeof m === 'string' && m.includes('"extracted"')); i++) room.step();
    // The room closes the connection once the bank has answered (no bank here: at once, asynchronously).
    for (let i = 0; i < 20 && s1.closed === 0; i++) await new Promise((r) => setTimeout(r, 5));
    assert.equal(s1.closed, S.CLOSE.EXTRACTED, 'pilot closed as extracted');
    const res = s1.sent.filter((m) => typeof m === 'string').map((m) => JSON.parse(m)).find((m) => m.type === 'extracted');
    assert(res && res.power === Math.round(S.mineralBalance(p1.ship,tune)), 'result reports carried minerals without the legacy hull baseline');
    const seen = s2.sent.filter((m) => typeof m === 'string').map((m) => JSON.parse(m)).find((m) => m.type === 'warpouts');
    assert(seen && seen.ships.some((x) => x.id === id), 'others see the warp-out');
    assert(!room.world.ships.has(id), 'ship left the planet');
    assert.equal(s2.closed, 0, 'others stay');
  }
}

// --- Salvage (BRIEF.md Bank and unlocks): mined minerals add salvage, ship spills do not; a destroyed
// ship drops its salvage plus a share of its power as gold; repeat kills pay less; bots never earn
// salvage and drop less; the hot zone doubles mined salvage and moves. ---
{
  const sv = tune.salvage;
  const hz = tune.hotZone;
  const settle = (w, n = 3) => { for (let i = 0; i < n; i++) { w.step(); } return w.drain(); };
  // Mining: an asteroid's minerals carry salvage; picking them up adds it (outside the hot zone).
  {
    const w = emptyWorld();
    w.tune.ship.minSpeed = 0;
    const a = placeShip(w, 1, 1000, 1000, 0);
    a.speed = 0;
    w.hotZone = { x: 3000, y: 3000, r: hz.radius, until: 1e9 };
    const r = rock(w, 2, 1000, 1000 + 200, 0, 0, 1); // smallest rock, one hit kills
    // Shoot it from below by pointing the ship at it.
    a.heading = Math.PI / 2;
    for (let i = 0; i < 30 && w.asteroids.has(r.id); i++) { w.stepShip(1, { ...idle, thrust: -1, fire: true }); w.step(); w.drain(); }
    assert(!w.asteroids.has(r.id), 'rock mined');
    const minerals = [...w.pickups.values()].filter((k) => k.kind === 'mineral');
    const total = minerals.reduce((n, k) => n + k.value, 0);
    // One currency (owner, 19 November 2026): off clan home planets mining leaves minerals only.
    assert.equal([...w.pickups.values()].filter(k=>k.kind==='salvage'||k.kind==='fuel').length,0,'no separate cargo off home planets');
    near(total,tune.asteroid.mineralYield[r.size]*tune.asteroid.miningMineralFactor,1e-6,'the rock yields its minerals');
    for (const k of minerals) { k.x = a.x; k.y = a.y; }
    settle(w, 2);
    near(a.salvage,0,1e-9,'minerals pay no hidden salvage');
  }
  // Hot zone: double salvage for rock mined inside; it moves after moveSeconds.
  {
    const w = emptyWorld();
    w.tune.ship.minSpeed = 0;
    const a = placeShip(w, 1, 1000, 1000, Math.PI / 2);
    a.speed = 0;
    w.hotZone = { x: 1000, y: 1200, r: hz.radius, until: w.tick + 60 };
    const r = rock(w, 2, 1000, 1200, 0, 0, 1);
    for (let i = 0; i < 30 && w.asteroids.has(r.id); i++) { w.stepShip(1, { ...idle, thrust: -1, fire: true }); w.step(); }
    w.drain();
    const minerals = [...w.pickups.values()].filter((k) => k.kind === 'mineral');
    const total = minerals.reduce((n, k) => n + k.value, 0);
    near(total,tune.asteroid.mineralYield[r.size]*tune.asteroid.miningMineralFactor*hz.mineralMultiplier,1e-6,'hot zone multiplies the minerals');
    let ev = null;
    for (let i = 0; i < 70 && !ev; i++) { w.step(); ev = w.drain().hotZone ? w.hotZone : null; }
    ev = ev && { hotZone: ev };
    assert(ev.hotZone && (ev.hotZone.x !== 1000 || ev.hotZone.y !== 1200), 'hot zone moved when its time ran out');
    near(ev.hotZone.until - w.tick, hz.moveSeconds * tune.net.tickHz, 31, 'next move after moveSeconds');
  }
  // Ship spills (hits) carry no salvage; death drops carried salvage + share of power above start as gold.
  {
    const w = emptyWorld();
    w.tune.ship.minSpeed = 0;
    const a = placeShip(w, 1, 1000, 1000, 0);
    const b = placeShip(w, 2, 1300, 1000, 0);
    a.speed = b.speed = 0;
    b.hullMax = b.hp = 250;
    b.shield = 0;
    b.salvage = 40;
    // One hit that does not kill: spilled minerals carry nothing.
    a.heading = 0;
    let hitOnce = false;
    for (let i = 0; i < 30 && !hitOnce; i++) { b.x = 1300; b.y = 1000; w.stepShip(1, { ...idle, thrust: -1, fire: true }); w.step(); hitOnce = b.hp < 250; }
    w.drain();
    assert(hitOnce, 'b was hit');
    assert([...w.pickups.values()].filter((k) => k.kind === 'mineral').every((k) => !('salvage' in k)), 'minerals spilled by a hit carry no salvage');
    const powerAbove = b.hullMax - tune.ship.maxHp;
    b.hp = 1; b.shield = 0;
    for (let i = 0; i < 30 && b.hp > 0; i++) { b.x = 1300; b.y = 1000; w.stepShip(1, { ...idle, thrust: -1, fire: true }); w.step(); }
    w.drain();
    assert.equal(b.hp, 0, 'b destroyed');
    const gold = [...w.pickups.values()].filter((k) => k.kind === 'salvage');
    near(gold.reduce((n, k) => n + k.value, 0), 40 + sv.killPowerShare * powerAbove, 0.6, 'gold = carried salvage + kill share of power above start');
    assert(gold.length <= sv.goldChunksMax, 'gold in a few chunks');
    // Collecting gold adds salvage only, not power.
    const pw = a.hullMax;
    for (const k of gold) { k.x = a.x; k.y = a.y; }
    settle(w, 2);
    near(a.salvage, 40 + sv.killPowerShare * powerAbove, 0.6, 'gold collected as salvage');
    assert.equal(a.hullMax, pw, 'gold adds no power');
  }
  // Guards: a fresh ship drops no power gold; repeat kills (room, by name) pay half each time; bots never
  // earn salvage from mining and drop botDropFactor of the share.
  {
    const w = emptyWorld();
    const s = w.addShip(5);
    s.hullMax = s.hp = 200; s.shield = 0; s.salvage = 10;
    w['damageShip'](5, s, 1e6, 0, s.x, s.y);
    const gold = [...w.pickups.values()].filter((k) => k.kind === 'salvage').reduce((n, k) => n + k.value, 0);
    near(gold, 10, 0.2, 'fresh ship: only its carried salvage, no power gold');
    const wb = emptyWorld();
    const bot = placeShip(wb, 7, 1000, 1000, 0);
    wb.botIds.add(7);
    bot.hullMax = bot.hp = 250; bot.shield = 0;
    wb['damageShip'](7, bot, 1e6, 0, bot.x, bot.y);
    const bg = [...wb.pickups.values()].filter((k) => k.kind === 'salvage').reduce((n, k) => n + k.value, 0);
    near(bg, sv.killPowerShare * 200 * sv.botDropFactor, 0.6, 'bot drop reduced by botDropFactor');
    // Room: same killer and victim names, the payout halves per repeat within the window.
    const room = new S.Room();
    room.setBots(false);
    class Sock extends EventTarget { sent = []; send(v) { this.sent.push(v); } close() {} }
    room.join(new Sock(), 'Hunter');
    room.join(new Sock(), 'Prey');
    room.stop();
    const [h, p] = [...room.players.values()];
    assert.deepEqual([1, 2, 3].map(() => room.world.payoutFactor(p.id, h.id)), [1, 0.5, 0.25], 'repeat kills pay half each time');
    assert.equal(room.world.payoutFactor(h.id, p.id), 1, 'the other way round is a separate count');
  }
  // Extraction reports the salvage carried out.
  {
    class Sock extends EventTarget { sent = []; closed = 0; send(v) { this.sent.push(v); } close(c) { this.closed = c; } }
    const room = new S.Room(1);
    room.setBots(false);
    const sock = new Sock();
    room.join(sock, 'Banker');
    room.stop();
    const [p] = [...room.players.values()];
    p.started = true; p.ship.arrival = 0; // Post-arrival gameplay fixture.

    // One currency: the minerals carried out bank (whole minerals, ordinary planet rate 1).
    Object.assign(p.ship, { lockdown: 0, warping: true, warpDist: tune.warp.distance - 1, hullMax: tune.ship.maxHp + 123.7, salvage: 0 });
    // Five minutes into the run: the haul bonus adds 20% to what banks.
    room.world.spawnedAt.set(p.id, room.world.tick - 300 * tune.net.tickHz);
    for (let i = 0; i < 3 && !sock.closed; i++) room.step();
    const res = sock.sent.filter((m) => typeof m === 'string').map((m) => JSON.parse(m)).find((m) => m.type === 'extracted');
    assert.equal(res.salvage, 148, 'minerals carried out bank with the haul bonus (123.7 x 1.2)');
    const hz0 = sock.sent.filter((m) => typeof m === 'string').map((m) => JSON.parse(m)).find((m) => m.type === 'hotzone');
    assert(hz0 && hz0.r === hz.radius, 'joiners hear where the hot zone is');
  }
}

// --- Ship types: Interceptor (faster, nimbler, weaker shield and guns) and Battlecruiser (big, slow,
// heavy shield, four cannons, two escort turrets) by tune factors; evolving needs upgrades, power and
// minerals, keeps upgrades, and cannot happen twice. ---
{
  const ti = tune.interceptor;
  assert(ti.maxSpeed<tune.ship.maxSpeed,'Bat trades top speed below Falcon for turning');
  assert(ti.turnRate>=tune.ship.turnRate*1.5,'Bat turns substantially faster than Falcon');
  for(const heading of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
    const s=falcon(1000,1000,heading,tune.ship.minSpeed);s.chassis=S.BATTLECRUISER;
    const positions=[0,1,2,3].map(i=>S.turretPosition(s,i,tune));
    assert.equal(new Set(positions.map(p=>p.x.toFixed(6)+','+p.y.toFixed(6))).size,4,'four distinct capital deck mounts');
    positions.forEach(p=>assert(Math.hypot(p.x-s.x,p.y-s.y)<50,'capital turrets sit on deck instead of outboard'));
  }
  const tb = tune.battlecruiser;
  const ship = (chassis) => { const s = falcon(0, 0, 0, tune.ship.cruiseSpeed); s.hp = s.hullMax = tune.ship.maxHp; s.chassis = chassis; return s; };
  const [sc, it, bc] = [0, 1, 2].map(ship);
  near(S.topSpeed(it.hullMax, tune, 1), ti.maxSpeed, 1e-9, 'interceptor has its own top speed');
  near(S.topSpeed(bc.hullMax, tune, 2), tb.maxSpeed, 1e-9, 'battlecruiser has its own top speed');
  assert.deepEqual([0, 1, 2].map((c) => S.shipRadius(50, tune, c)), [tune.ship.radius, ti.radius, tb.radius], 'radius per ship');
  near(S.maxShield(it, tune), (tune.ship.maxShield + tune.ship.fighterShieldBonus) * ti.shieldFactor, 1e-9, 'interceptor shield');
  near(S.maxShield(bc, tune), tune.ship.maxShield * tb.shieldFactor, 1e-9, 'battlecruiser shield');
  near(S.damageScale(bc, tune), tb.damageFactor, 1e-9, 'battlecruiser damage');
  // Turning: one step of full turn input.
  // Corner speed is the same rule for all; take it out to compare the chassis turn factors.
  const corner = [sc, it, bc].map((s) => S.cornerFactor(s, tune));
  for (const s of [sc, it, bc]) S.stepShip(s, { ...idle, turn: 1 }, dt, tune);
  near(it.heading / corner[1] / (sc.heading / corner[0]), ti.turnRate / tune.ship.turnRate, 1e-9, 'interceptor turns at its own rate');
  near(bc.heading / corner[2] / (sc.heading / corner[0]), tb.turnRate / tune.ship.turnRate, 1e-9, 'battlecruiser turns at its own rate');
  // Corner speed is a share of each ship's own top speed: a Battlecruiser at its own cruise turns at full rate.
  const bcAtCruise = ship(2); bcAtCruise.speed = tb.cruiseSpeed;
  near(S.cornerFactor(bcAtCruise, tune), 1, 1e-9, 'battlecruiser turns best at its own cruise speed');
  // Guns: the battlecruiser's four cannons fire in turn from their mounts, every fireIntervalSteps.
  const g = ship(2);
  const sides = [];
  let firstGap = null;
  let last = 0;
  for (let i = 0; i < 40; i++) {
    const before = g.shots;
    S.stepShip(g, { ...idle, fire: true }, dt, tune);
    if (g.shots !== before) {
      const shot = S.muzzleShot(g, tune);
      sides.push(shot.side);
      if (sides.length === 2) firstGap = i - last;
      last = i;
      if (sides.length === 1) near(Math.hypot(shot.x - g.x, shot.y - g.y), Math.hypot(S.GUNS[2][1].forward, S.GUNS[2][1].right), 1e-6, 'cannon fires from its mount');
    }
  }
  assert.deepEqual(sides.slice(0, 4).sort((x, y) => x - y), [-2, -1, 1, 2], 'all four cannons fire in turn');
  assert.equal(firstGap, tb.fireIntervalSteps, 'battlecruiser fire interval');
  assert.equal(S.turretCount(ship(2), tune), tb.baseTurrets, 'battlecruiser escort turrets');
  assert.equal(S.turretCount(ship(0), tune), 0, 'fighters start without turrets');
  // Evolve: needs upgrades + floor + cost; keeps upgrades; shield refills, hull gains the capital's extra; not twice.
  const w = emptyWorld();
  const a = placeShip(w, 1, 1000, 1000, 0);
  a.hullMax = a.hp = tb.powerFloor + 50;
  a.turrets = 2; a.shieldTier = 2; a.damageTier = 3; a.missileTier = 1; // Enough total levels, but Guns4 is missing
  assert.equal(w.buy(1, S.EVOLVE_ITEM, 0), false, 'Guns4 missing: no evolve');
  a.damageTier = 4;
  a.turrets = 1;
  assert.equal(w.buy(1, S.EVOLVE_ITEM, 0), false, 'second turret missing: no evolve');
  a.turrets = 2;
  a.hullMax = tb.powerFloor - 1; a.hp = a.hullMax;
  assert.equal(w.buy(1, S.EVOLVE_ITEM, 0), false, 'below the power floor: no evolve');
  a.hullMax = a.hp = tb.powerFloor + 50;
  a.shield = S.maxShield(a, tune) / 2;
  a.salvage = 33;
  const upgrades = S.upgradeTotal(a);
  assert.equal(w.buy(1, S.EVOLVE_ITEM, 0), true, 'evolved');
  assert.equal(a.chassis, 2);
  assert.equal(a.hullMax, tb.powerFloor + 50 - tb.cost, 'paid from power');
  assert.equal(S.upgradeTotal(a), upgrades, 'upgrades kept');
  assert.equal(a.salvage, 33, 'salvage kept');
  near(a.shield, S.maxShield(a, tune), 1e-9, 'shield refills on evolving');
  assert.equal(S.hullCapacity(a, tune), tb.hull, 'the Battlecruiser has its own hull');
  assert.equal(w.buy(1, S.EVOLVE_ITEM, 0), false, 'cannot evolve twice');
  assert.equal(a.hullMax, tb.powerFloor + 50 - tb.cost, 'a repeat tap costs nothing');
  assert.equal(w.buy(1, S.EVOLVE_ITEM, 1), false, 'wrong tier refused');
  // Evolving keeps the damage already taken but adds the extra hull (owner, 17 December 2026).
  {
    const s = S.newShip(0, 0, 0);
    Object.assign(s, { hp: tune.ship.maxHp - 20, turrets: 4, damageTier: 4, missileTier: 2, mineTier: 2 });
    assert(S.levels.applyCard(s, 10, tune));
    assert.equal(s.hp, tb.hull - 20, 'Battlecruiser hull keeps the 20 damage taken');
    const m = S.newShip(0, 0, 0);
    Object.assign(m, { hp: tune.ship.maxHp, missileTier: 4, mineTier: 2, turrets: 1 });
    assert(S.levels.applyCard(m, 11, tune));
    assert.equal(m.hp, tune.missileCruiser.hull, 'Missile Cruiser starts on its own full hull');
    near(m.shield, S.maxShield(m, tune), 1e-9, 'and a full shield');
  }
  // Evolve grace: no hull damage of any kind for ship.evolveGraceSeconds after evolving.
  {
    const g = emptyWorld();
    const e = placeShip(g, 1, 1000, 1000, 0);
    e.hullMax = e.hp = tb.powerFloor + 50;
    Object.assign(e, { turrets: 2, shieldTier: 2, damageTier: 4, missileTier: 1 });
    assert(g.buy(1, S.EVOLVE_ITEM, 0));
    const full = e.hp;
    e.shield = 0;
    g.damageShip(1, e, 40, 0, e.x, e.y, 'hull');
    assert.equal(e.hp, full, 'a ram right after evolving leaves the hull alone');
    for (let i = 0; i < tune.ship.evolveGraceSeconds * tune.net.tickHz + 1; i++) g.step();
    g.damageShip(1, e, 40, 0, e.x, e.y, 'hull');
    near(full - e.hp, 40, 1e-9, 'after the grace, hull damage lands again');
  }
  // The snapshot carries the ship type.
  const back = S.decodeServer(S.encodeSnapshot(1, 0, [{ id: 1, ...S.copyShip(a) }]));
  assert.equal(back.ships[0].chassis, 2, 'chassis on the wire');
}

// --- Asteroid colour families: fragments keep the parent's family (owner art rule). ---
{
  const w = emptyWorld();
  w.tune.asteroid.targetMass = 56;
  for (let i = 0; i < 40; i++) w.step();
  const fams = new Set([...w.asteroids.values()].map((a) => a.family));
  assert(fams.size >= 2 && [...fams].every((f) => f >= 0 && f <= 2), 'new rocks come in several families');
  const parent = { id: 7, size: 0, x: 100, y: 100, vx: 0, vy: 0, t0: 0, hp: 1, family: 2 };
  let n = 900;
  const kids = S.splitAsteroid(parent, { x: 100, y: 100 }, 1, 0, 10, 0, () => n++, rng(3), tune);
  assert(kids.length === 2 && kids.every((k) => k.family === 2), 'fragments keep the family');
}


// Sparrow: the starter shares Falcon movement/defence, a centred muzzle and 80% cold burst ammo.
{
  const spawn=()=>S.newShip(1000,1000,0,tune.ship.cruiseSpeed);
  assert.equal(spawn().chassis,S.SPARROW,'new pilots start with Sparrow');
  assert.deepEqual(S.shipMotion(S.SPARROW,tune),S.shipMotion(S.FALCON,tune),'Sparrow shares all Falcon movement values');
  const a=S.chassisStats(S.FALCON,tune),b=S.chassisStats(S.SPARROW,tune);
  for(const key of ['radius','shield','damage','baseTurrets'])assert.equal(a[key],b[key],key);
  assert(b.fireIntervalSteps>a.fireIntervalSteps && b.fireIntervalSteps<a.fireIntervalSteps*2,'cadence between one Falcon barrel and both');
  const burst=(chassis,tier)=>{const s=spawn();s.chassis=chassis;s.damageTier=tier;let n=0;
    for(let i=0;i<20000&&!s.overheated;i++){const old=s.shots;S.stepShip(s,{...idle,fire:true},dt,tune);if(old!==s.shots)n++;}
    return s.overheated?n:Infinity;
  };
  const counts=[];
  for(let tier=0;tier<=4;tier++){const f=burst(S.FALCON,tier),p=burst(S.SPARROW,tier);counts.push({tier,falcon:f,sparrow:p});
    assert.equal(p,Number.isFinite(f)?Math.max(1,Math.round(f*tune.sparrow.ammoRatio)):Infinity,'ammo ratio including cooling tier '+tier);
  }
  const s=spawn();const dirs=[];
  for(let n=1;n<=20;n++){s.shots=n;const shot=S.muzzleShot(s,tune,[{x:1600,y:1000,ship:true}]);
    near(shot.x-s.x,tune.sparrow.muzzleForward,1e-8,'centre muzzle forward');near(shot.y,s.y,1e-8,'centre muzzle sideways');assert.equal(shot.side,0);
    const wire=S.decodeServer(S.encodeShots(1,[{...shot,owner:99}]));assert.equal(wire.shots[0].side,0,'centre recoil side survives wire');
    assert.deepEqual(S.muzzleShot(S.copyShip(s),tune,[{x:1600,y:1000,ship:true}]),shot,'prediction agrees with authority');
    dirs.push(Math.atan2(shot.vy,shot.vx));
  }
  assert(Math.max(...dirs)>0 && Math.min(...dirs)<0,'drift goes both ways');
  assert(Math.max(...dirs.map(Math.abs))<=tune.sparrow.driftDeg*Math.PI/180+1e-8,'bounded drift');
  assert(Math.tan(Math.max(...dirs))*650>26 && Math.tan(Math.max(...dirs))*150<10,'close aim remains forgiving, distant shots drift outside hull');
  const snap=S.decodeServer(S.encodeSnapshot(1,0,[{...s,id:99} ]));assert.equal(snap.ships[0].chassis,S.SPARROW,'Sparrow survives snapshot');
  console.log('Sparrow cold-burst ammo:',JSON.stringify(counts));
}


// Owner18 November: neutral cruise, deliberate pad descent and unrestricted peaceful home extraction.
{
 const t=JSON.parse(readFileSync(path.join(root,'prototypes/steroids-alpha/tune.json'),'utf8'));t.warp.arrivalSeconds=0;t.asteroid.targetMass=0;
 for(const planet of ['crimson','azure','beta','warzone']){
  const w=new S.World(t,rng(701));w.setPlanet(planet);const a=w.addShip(1);a.lockdown=999;a.arrival=0;
  if(planet==='warzone')w.startWar();w.stepShip(1,{...idle,warp:true});
  assert.equal(a.warping,planet==='crimson'||planet==='azure','home-only peace warp bypasses cooldown');
 }
 const w=new S.World(t,rng(702));w.setPlanet('crimson');const p=w.layout.pads[0],a=w.addShip(1);w.clanOf.set(1,1);
 Object.assign(a,{x:p.x,y:p.y,speed:t.ship.minSpeed,arrival:0,lockdown:999});w.stepShip(1,idle);assert(a.speed>t.ship.minSpeed&&!w.docked(1),'neutral never lands at minimum');
 for(let i=0;i<90;i++){a.x=p.x;a.y=p.y;w.stepShip(1,{...idle,thrust:-1});}assert.equal(a.speed,0);assert(w.docked(1),'holding brake over pad lands');
 for(let i=0;i<20;i++){a.x=p.x;a.y=p.y;w.stepShip(1,idle);}assert(a.speed>t.base.dockSpeed&&!w.docked(1),'release takes off toward cruise');
 a.arrival=1;a.warping=false;w.stepShip(1,{...idle,warp:true});assert(!a.warping,'arrival still prevents premature warp');
 console.log('PASS neutral cruise, hold-brake pad landing/release and home peace warp versus ordinary/war/arrival locks');
}

console.log('Steroids-Alpha sim rules: throttle, guns, asteroid splits, contact, deaths, population, wire format, planet lighting, thrusters, dash, shield, power, hull max, minerals, spills, turret shop, overheat, gun heat upgrades, aim assist, dash charge and boost, dash ram, bots, ramming, health boosts, kill credit, missiles, mines, bounty, lockdown, warp-out, salvage, hot zone, ship types, evolving and settings upgrade all pass.');
await import('./test-steroids-ram-tutorial.mjs');

// Both existing release workflows invoke this runner. Keep grip/state/stat regressions in that gate.
await import('./test-steroids-live-grip.mjs');

await import('./test-steroids-capital-evolution.mjs');

await import('./test-steroids-progression-balance.mjs');

await import('./test-steroids-bot-survival.mjs');

await import('./test-steroids-pickups.mjs');
