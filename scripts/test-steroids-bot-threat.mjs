// Lawless bot threat (owner, 7 December 2026): bots sharpen with the strongest human, gang up on it
// (2, 3, then 4 bots by its level, evolved or not: owner, 9 December 2026), and calm down again when that pilot is gone. Off (threat 0) they act exactly as before.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const bundled = await build({ stdin: { contents: "export * from './prototypes/steroids-alpha/sim/bots';export * from './prototypes/steroids-alpha/sim/ship';export * from './prototypes/steroids-alpha/sim/chassis';export * from './prototypes/steroids-alpha/sim/levels';export * from './prototypes/steroids-alpha/sim/liveConfig';export {World} from './prototypes/steroids-alpha/sim/world';export {TUNE} from './prototypes/steroids-alpha/sim/tune';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false });
const S = await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const t = structuredClone(S.TUNE), T = t.botThreat, hz = t.net.tickHz, fixed = () => .5;

// xpForLevel inverts levelsFromXp.
for (const n of [0, 1, 5, 15, 20]) assert.equal(S.levelsFromXp(S.xpForLevel(n, t), t), n);

function world() {
  const w = new S.World(t, fixed); w.asteroids.clear();
  const me = w.addShip(1); Object.assign(me, { x: 1000, y: 1000, arrival: 0 });
  const bots = [10, 11, 12, 13].map((id, i) => { const s = w.addShip(id); Object.assign(s, { x: 1000 + 900 + i * 150, y: 1000, arrival: 0 }); w.botIds.add(id); return s; });
  return { w, me, bots };
}
const settle = (w, seconds, on = true) => { for (let i = 0; i < seconds * hz; i++) w.updateBotThreat(1 / hz, on); };

// No threat from a fresh pilot; a levelled fighter raises it partway; it rises over riseSeconds.
{ const { w, me } = world(); settle(w, 1); assert.equal(w.botThreat.level, 0);
  me.xp = S.xpForLevel(T.levelFull, t); settle(w, T.riseSeconds / 2); assert(w.botThreat.level > 0.2 && w.botThreat.level < T.preEvolveMax, 'threat rises gradually');
  settle(w, T.riseSeconds); assert(Math.abs(w.botThreat.level - T.preEvolveMax) < 1e-6, 'an unevolved pilot caps at preEvolveMax');
  assert.equal(w.botThreat.hunters.size, 3, 'an unevolved level-15 pilot draws a gang of 3'); }

// The gang grows with the top pilot's level: none below the first step, then 2, 3 and 4 bots.
for (const [lv, size] of [[T.gangLevels[0] - 1, 0], [T.gangLevels[0], 2], [T.gangLevels[1], 3], [T.gangLevels[2], 4]]) {
  const { w, me } = world(); me.xp = S.xpForLevel(lv, t); settle(w, 1);
  assert.equal(w.botThreat.hunters.size, size, `level ${lv}: gang of ${size}`);
  assert.equal(new Set(w.botThreat.hunters.values()).size, size, 'each hunter has its own side');
}

// Evolving brings full threat; at level 15 the nearest 3 bots hunt on distinct flank slots.
{ const { w, me } = world(); me.chassis = S.BATTLECRUISER; me.xp = S.xpForLevel(15, t); settle(w, T.riseSeconds + 1);
  assert.equal(w.botThreat.level, 1); assert.equal(w.botThreat.hunters.size, 3);
  assert(!w.botThreat.hunters.has(13), 'the farthest bot keeps roaming');
  assert.equal(new Set(w.botThreat.hunters.values()).size, 3, 'each hunter has its own side');
  // A hunter goes for the evolved pilot even far outside its sight range; the roamer does not.
  const far = w.ships.get(12); far.x = 1000 + 1800; const brain = S.newBrain(fixed), others = [brain];
  S.botThink(12, far, w, brain, t, fixed, others); assert.equal(brain.target, 1);
  const roam = S.newBrain(fixed); w.ships.get(13).x = 1000 + 1900; S.botThink(13, w.ships.get(13), w, roam, t, fixed, [roam]); assert.notEqual(roam.target, 1, "the roamer does not see the pilot from afar");
  // The pilot dies: the gang breaks up at once and the threat fades over fadeSeconds, not instantly.
  me.hp = 0; settle(w, 1); assert.equal(w.botThreat.hunters.size, 0); assert(w.botThreat.level > 0.8);
  settle(w, T.fadeSeconds); assert.equal(w.botThreat.level, 0, 'fully calm after fadeSeconds'); }

// Off (Arena, Warzone, tutorial and other rooms never call it with on) the threat stays 0, and a bot
// at threat 0 acts exactly as before: same reaction delay as the ordinary settings.
{ const { w, me } = world(); me.chassis = S.BATTLECRUISER; settle(w, 5, false); assert.equal(w.botThreat.level, 0); assert.equal(w.botThreat.hunters.size, 0);
  const b = w.ships.get(10); b.x = 1300; const brain = S.newBrain(fixed); S.botThink(10, b, w, brain, t, fixed, [brain]);
  assert.equal(brain.reactAt - w.tick, Math.round(t.bots.reactionSeconds * hz), 'ordinary reaction at threat 0');
  w.botThreat.level = 1; const sharp = S.newBrain(fixed); S.botThink(11, w.ships.get(11), w, sharp, t, fixed, [sharp]);
  w.ships.get(11).x = 1300; const sharp2 = S.newBrain(fixed); S.botThink(11, w.ships.get(11), w, sharp2, t, fixed, [sharp2]);
  assert.equal(sharp2.reactAt - w.tick, Math.round(T.reactionSecondsMin * hz), 'sharp reaction at threat 1'); }

// Live settings: the group validates and rejects out-of-range values.
{ const c = S.defaultConfig(); S.validateConfig(c); c.tune.botThreat.gangLevels = [12, 8, 16]; assert.throws(() => S.validateConfig(c)); }
{ const c = S.defaultConfig(); delete c.tune.botThreat.gangLevels; c.tune.botThreat.gangSize = 3; c.tune.botThreat.gangThreat = .8; const u = S.upgradeConfig(c); assert.deepEqual(u.tune.botThreat.gangLevels, T.gangLevels, 'old live records gain gangLevels'); assert.equal(u.tune.botThreat.gangSize, undefined); S.validateConfig(u); }
console.log('PASS bot threat: rises with the top pilot, caps before evolving, gang of 2/3/4 at levels', T.gangLevels.join('/'), 'evolved or not, on distinct sides, hunters ignore sight range, fades over', T.fadeSeconds, 's, inert when off');
