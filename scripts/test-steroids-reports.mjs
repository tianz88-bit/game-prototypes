// Error reports and Arena results (owner, 6 December 2026): runs the real migration and routes against
// Node's built-in SQLite standing in for D1. Run: node scripts/test-steroids-reports.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';
const out = await build({ stdin: { contents: `export * from ${JSON.stringify(path.resolve('prototypes/steroids-alpha/server/src/reports.ts'))};`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent' });
const R = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync('prototypes/steroids-alpha/server/migrations/0003_errors_arena.sql', 'utf8'));
const db = { prepare: (q) => { let v = []; const s = { bind: (...a) => { v = a; return s; }, run: async () => sql.prepare(q).run(...v), all: async () => ({ results: sql.prepare(q).all(...v) }), first: async () => sql.prepare(q).get(...v) ?? null }; return s; }, batch: async () => [] };
const post = (u, body) => new Request(u, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

// Errors: stored bounded, grouped by message, oversize refused.
for (let i = 0; i < 3; i++) assert.equal((await R.errorsRoute(post('https://x/errors', { message: 'TypeError: boom', stack: 'at a\nat b', version: '061226r0130', scene: 'flight', platform: 'mobile chrome' }), db)).status, 204);
await R.errorsRoute(post('https://x/errors', { message: 'Other', stack: '' }), db);
assert.equal((await R.errorsRoute(post('https://x/errors', 'x'.repeat(5000)), db)).status, 413);
assert.equal((await R.errorsRoute(post('https://x/errors', { stack: 'no message' }), db)).status, 400);
const errs = await (await R.errorsRoute(new Request('https://x/errors?hours=2'), db)).json();
assert.equal(errs.errors[0].message, 'TypeError: boom'); assert.equal(errs.errors[0].count, 3); assert.equal(errs.errors.length, 2);

// Arena: two matches, then tonight's leaderboard (humans only; wins, then kills).
await R.saveArenaResult(db, { match: 'm1', seconds: 300, winner: 1, kills: [5, 3], mvp: 'Ann', pilots: [{ name: 'Ann', side: 1, kills: 4, deaths: 1, damage: 300, bot: false }, { name: 'Bo', side: 2, kills: 3, deaths: 4, damage: 250, bot: false }, { name: 'BOT Vega', side: 1, kills: 1, deaths: 2, damage: 90, bot: true }] });
await R.saveArenaResult(db, { match: 'm2', seconds: 300, winner: 2, kills: [2, 6], mvp: 'Bo', pilots: [{ name: 'Ann', side: 1, kills: 2, deaths: 3, damage: 200, bot: false }, { name: 'Bo', side: 2, kills: 6, deaths: 1, damage: 500, bot: false }] });
const res = await (await R.arenaResultsRoute(new Request('https://x/arena/results'), db)).json();
assert.equal(res.matches, 2); assert.equal(res.latest.length, 2); assert.ok(!('pilots' in res.latest[0]), 'latest rows omit the pilot list');
assert.deepEqual(res.leaders.map((p) => [p.name, p.wins, p.kills, p.mvps]), [['Bo', 1, 9, 1], ['Ann', 1, 6, 1]]);
assert.ok(!res.leaders.some((p) => p.name.startsWith('BOT')), 'bots are not on the leaderboard');
console.log('PASS reports: error reports stored, grouped and bounded; Arena results saved; tonight leaderboard by wins then kills, humans only');
