// In-game feedback (owner, 18 December 2026): runs the real migration and route against Node's built-in
// SQLite standing in for D1. Checks a note is stored bounded with its context, bad notes are refused,
// one connection is limited per hour, and the list reads newest first with a kind filter.
// Run: node scripts/test-steroids-feedback.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { build } from 'esbuild';
const out = await build({ stdin: { contents: `export * from ${JSON.stringify(path.resolve('prototypes/steroids-alpha/server/src/feedback.ts'))};`, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent' });
const F = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const sql = new DatabaseSync(':memory:');
sql.exec(fs.readFileSync('prototypes/steroids-alpha/server/migrations/0005_feedback.sql', 'utf8'));
const db = { prepare: (q) => { let v = []; const s = { bind: (...a) => { v = a; return s; }, run: async () => sql.prepare(q).run(...v), all: async () => ({ results: sql.prepare(q).all(...v) }), first: async () => sql.prepare(q).get(...v) ?? null }; return s; }, batch: async () => [] };
const post = (body, ip = '203.0.113.7') => new Request('https://x/feedback', { method: 'POST', headers: { 'CF-Connecting-IP': ip }, body: typeof body === 'string' ? body : JSON.stringify(body) });

const note = { kind: 'bug', message: '  Ship stuck after warp.\nTwice.  ', pilot: 'Ann', version: '181226r0172', scene: 'flight', planet: 'alpha', device: 'touch', platform: 'mobile safari', screen: '844x390@2', fps: 58.6 };
assert.equal((await F.feedbackRoute(post(note), db)).status, 204);
const [row] = sql.prepare('SELECT * FROM feedback').all();
assert.equal(row.message, 'Ship stuck after warp.\nTwice.'); assert.equal(row.kind, 'bug'); assert.equal(row.pilot, 'Ann'); assert.equal(row.fps, 59); assert.equal(row.planet, 'alpha');
assert.ok(!row.ip_day.includes('203.0.113.7') && row.ip_day.length === 24, 'only a salted hash of the address is kept');

// Refused: unknown kind, too short, not JSON, oversize; a long message is cut to FEEDBACK_MAX.
assert.equal((await F.feedbackRoute(post({ kind: 'rant', message: 'hello there' }, '198.51.100.1'), db)).status, 400);
assert.equal((await F.feedbackRoute(post({ kind: 'idea', message: ' a ' }, '198.51.100.1'), db)).status, 400);
assert.equal((await F.feedbackRoute(post('not json', '198.51.100.1'), db)).status, 400);
assert.equal((await F.feedbackRoute(post('x'.repeat(7000), '198.51.100.1'), db)).status, 413);
assert.equal((await F.feedbackRoute(post({ kind: 'idea', message: 'y'.repeat(5000) }, '198.51.100.2'), db)).status, 204);
assert.equal(sql.prepare("SELECT length(message) AS n FROM feedback WHERE kind='idea'").get().n, F.FEEDBACK_MAX);
assert.equal((await F.feedbackRoute(new Request('https://x/feedback'), db)).status, 405, 'the public route never lists notes');

// One connection: FEEDBACK_PER_HOUR notes, then 429; another connection is unaffected.
for (let i = 1; i < F.FEEDBACK_PER_HOUR; i++) assert.equal((await F.feedbackRoute(post({ kind: 'other', message: `note ${i}` }), db)).status, 204);
assert.equal((await F.feedbackRoute(post({ kind: 'other', message: 'one too many' }), db)).status, 429);
assert.equal((await F.feedbackRoute(post({ kind: 'other', message: 'from elsewhere' }, '192.0.2.9'), db)).status, 204);

const all = await F.listFeedback(db, 7);
assert.equal(all.length, 2 + F.FEEDBACK_PER_HOUR);
assert.ok(all.every((r, i) => i === 0 || all[i - 1].at >= r.at), 'newest first');
assert.ok(!('ip_day' in all[0]), 'the owner list leaves out the address hash');
assert.deepEqual((await F.listFeedback(db, 7, 'bug')).map((r) => r.pilot), ['Ann']);
console.log('PASS feedback: notes stored bounded with context, bad notes refused, per-connection hourly limit, owner list newest first with kind filter');
