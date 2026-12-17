// Objective tags (owner, 17 December 2026): every planet and mode says what to do, tracks the state
// it depends on, and stays short enough for the top of a phone screen.
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const r = await build({ stdin: { contents: "export * from './prototypes/steroids-alpha/src/tutorial/objectiveTags';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false });
const { objectiveTag } = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));

const base = { clan: 1, minerals: 0, fuel: 0, lockdown: 60, warping: false, docked: false, siege: null, arena: null };
const tag = (o) => objectiveTag({ ...base, ...o });
const all = [];
const keep = (t) => { if (t) all.push(t); return t; };

assert.equal(tag({ planet: 'tutorial' }), null, 'the tutorial guide covers its own objectives');
assert.equal(keep(tag({ planet: 'alpha' })).mode, 'LAWLESS');
assert.match(keep(tag({ planet: 'alpha', minerals: 120, lockdown: 0 })).goal, /Warp out to bank 120/);
assert.match(keep(tag({ planet: 'alpha', minerals: 120, lockdown: 30 })).goal, /Mine rocks/, 'locked warp keeps the mining goal');
assert.match(keep(tag({ planet: 'beta', warping: true })).goal, /Warping out/);
assert.equal(keep(tag({ planet: 'beta' })).mode, 'SATELLITE');
assert.equal(keep(tag({ planet: 'crimson' })).mode, 'HOME');
assert.match(keep(tag({ planet: 'crimson', fuel: 42.7 })).goal, /unload 42 fuel/);
assert.match(keep(tag({ planet: 'crimson', fuel: 42, docked: true })).goal, /Docked/);
assert.equal(keep(tag({ planet: 'azure' })).mode, 'AZURE TERRITORY', 'visitors see whose home it is');

const siege = (phase, turrets, broken) => ({ phase, turrets, broken });
assert.equal(keep(tag({ planet: 'warzone', clan: 1, siege: siege('war', [5, 0, 5], false) })).goal, 'Destroy the towers (2 left) to stop the shield healing');
assert.match(keep(tag({ planet: 'warzone', clan: 1, siege: siege('war', [0, 0, 0], false) })).goal, /Break the shield/);
assert.match(keep(tag({ planet: 'warzone', clan: 1, siege: siege('war', [5, 5], true) })).goal, /Destroy the Nexus/);
assert.equal(keep(tag({ planet: 'warzone', clan: 2, siege: siege('war', [5, 5], false) })).mode, 'DEFEND');
assert.match(keep(tag({ planet: 'warzone', clan: 2, siege: siege('war', [5], true) })).goal, /Keep the Nexus alive/);
assert.match(keep(tag({ planet: 'warzone', clan: 1, siege: siege('countdown', [5], false) })).goal, /Get ready/);
assert.equal(tag({ planet: 'warzone', siege: siege('over', [5], false) }), null, 'the outcome summary replaces it');
assert.equal(tag({ planet: 'warzone', siege: null }), null);

assert.match(keep(tag({ planet: 'arena', arena: { phase: 'live' } })).goal, /Most kills/);
assert.match(keep(tag({ planet: 'arena', arena: { phase: 'waiting' } })).goal, /starts soon/);
assert.equal(tag({ planet: 'arena', arena: { phase: 'over' } }), null);

for (const t of all) {
  assert(t.goal.length <= 64, `goal fits one line: ${t.goal}`);
  assert(t.short.length <= 24, `short goal fits a phone: ${t.short}`);
  assert(!/[\u2013\u2014]/.test(t.goal + t.short), 'no dashes in player text');
}
console.log(`objective tags: ${all.length} cases ok`);
