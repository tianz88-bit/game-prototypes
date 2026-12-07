// Lawless bot threat (owner, 7 December 2026): a scripted pilot against the 4 Lawless bots, with the
// threat system off and on. The numbers are a
// relative comparison, not a prediction of how a human plays. The pilot flies the sharp brain
// (threat 1 settings, no gang), since the ordinary bot brain is far weaker than a person.
// Usage: node scripts/measure-steroids-bot-threat.mjs [seconds] [seeds]
import { build } from 'esbuild';
const bundled = await build({ stdin: { contents: "export * from './prototypes/steroids-alpha/sim/bots';export * from './prototypes/steroids-alpha/sim/ship';export * from './prototypes/steroids-alpha/sim/chassis';export * from './prototypes/steroids-alpha/sim/levels';export {wrapDelta} from './prototypes/steroids-alpha/sim/wrap';export {World} from './prototypes/steroids-alpha/sim/world';export {TUNE} from './prototypes/steroids-alpha/sim/tune';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false });
const S = await import('data:text/javascript;base64,' + Buffer.from(bundled.outputFiles[0].text).toString('base64'));
const SECONDS = Number(process.argv[2] ?? 120), SEEDS = Number(process.argv[3] ?? 8);
function rng(seed) { return () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; }; }

export function run({ seed, threatOn, level, evolved }) {
  const t = structuredClone(S.TUNE); t.botThreat.enabled = threatOn ? 1 : 0; Object.assign(t.botThreat, JSON.parse(process.env.THREAT ?? '{}'));
  const r = rng(seed), w = new S.World(t, r), hz = t.net.tickHz, ME = 1;
  const me = w.addShip(ME, true);
  const outfit = () => {
    me.xp = S.xpForLevel(level, t);
    for (let i = 0; i < 60; i++) { w.step(); const offer = w.cards.get(ME); if (offer) w.pick(ME, offer[0]); }
    if (evolved) me.chassis = S.BATTLECRUISER;
    me.hp = S.hullCapacity(me, t); me.shield = S.maxShield(me, t); me.arrival = 0;
  };
  const brains = new Map(); let nextId = 10; const respawnAt = [];
  const addBot = () => {
    const id = nextId++, s = w.addShip(id, true), th = w.botThreat;
    const lv = Math.floor(th.topLevel * t.botThreat.spawnLevelShare * th.level);
    if (lv > 0) s.xp = S.xpForLevel(lv, t);
    s.arrival = 0; w.botIds.add(id); brains.set(id, { ...S.newBrain(r), bornAt: w.tick });
  };
  outfit();
  const myBrain = S.newBrain(r);
  const stats = { deaths: 0, kills: 0, damageTaken: 0, near: 0, hunters: 0, threat: 0, frames: 0, botLevel: 0, botSamples: 0 };
  let lastHp = me.hp + me.shield;
  for (let tick = 0; tick < SECONDS * hz; tick++) {
    w.updateBotThreat(1 / hz, true);
    while (brains.size + respawnAt.length < t.bots.count) respawnAt.push(tick + 1);
    for (let i = respawnAt.length - 1; i >= 0; i--) if (respawnAt[i] <= tick) { respawnAt.splice(i, 1); addBot(); }
    const all = [...brains.values()];
    for (const [id, b] of brains) { const s = w.ships.get(id); if (!s) continue; const { input, buy } = S.botThink(id, s, w, b, t, r, all); if (buy) w.buy(id, buy.item, buy.tier); w.stepShip(id, { ...input, warp: false }); }
    // The pilot: the bot brain at its sharpest settings (closer to a competent human than an ordinary bot).
    const saved = w.botThreat.level; w.botThreat.level = 1;
    const mine = S.botThink(ME, me, w, myBrain, t, r, []).input; w.botThreat.level = saved;
    w.stepShip(ME, { ...mine, warp: false });
    w.step();
    const now = me.hp + me.shield; if (now < lastHp) stats.damageTaken += lastHp - now; lastHp = now;
    for (const [id] of brains) { const s = w.ships.get(id); if (!s || s.hp <= 0) { if (s) w.removeShip(id); brains.delete(id); stats.kills++; respawnAt.push(tick + Math.round(t.bots.respawnSeconds * hz)); } }
    if (me.hp <= 0) { stats.deaths++; const at = w.addShip(99, true); me.x = at.x; me.y = at.y; w.removeShip(99); outfit(); lastHp = me.hp + me.shield; }
    for (const [id] of brains) { const s = w.ships.get(id); if (s && Math.hypot(S.wrapDelta(s.x, me.x, t.world.width), S.wrapDelta(s.y, me.y, t.world.height)) < 700) stats.near++; if (s) { stats.botLevel += S.levelsFromXp(s.xp, t); stats.botSamples++; } }
    stats.hunters += w.botThreat.hunters.size; stats.threat += w.botThreat.level; stats.frames++;
  }
  const min = SECONDS / 60;
  return { deathsPerMin: stats.deaths / min, killsPerMin: stats.kills / min, damagePerMin: stats.damageTaken / min, botsNear: stats.near / stats.frames, hunters: stats.hunters / stats.frames, threat: stats.threat / stats.frames, botLevel: stats.botLevel / Math.max(1, stats.botSamples) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const avg = (rows) => Object.fromEntries(Object.keys(rows[0]).map((k) => [k, Math.round(rows.reduce((a, r) => a + r[k], 0) / rows.length * 100) / 100]));
  for (const [label, level, evolved] of (process.env.ONLY_EVOLVED ? [['level 15 evolved', 15, true]] : [['level 3 fighter', 3, false], ['level 10 fighter', 10, false], ['level 15 evolved', 15, true]])) for (const threatOn of (process.env.ONLY_EVOLVED ? [true] : [false, true])) {
    const rows = []; for (let seed = 1; seed <= SEEDS; seed++) rows.push(run({ seed, threatOn, level, evolved }));
    console.log(label.padEnd(17), threatOn ? 'threat ON ' : 'threat OFF', JSON.stringify(avg(rows)));
  }
}
