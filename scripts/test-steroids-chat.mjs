// Text chat and Space Tavern test for Steroids-Alpha (sim/chat.ts, server/src/room.ts say/report,
// server/src/chatReports.ts, sim/world.ts peaceful, sim/planets.ts chatPlanet).
// Checks: lines are cleaned and filtered; the room relays typed lines only on chat planets, rate-limits
// them, keeps a bounded history sent on join; reports copy the relayed line and are limited; the
// Tavern world takes no damage and has no rocks; migration 0006 stores a report; live config checks.
// Run: node scripts/test-steroids-chat.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const proto = path.join(root, 'prototypes/steroids-alpha');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'steroids-chat-'));
const entry = `export { Room } from ${JSON.stringify(path.join(proto, 'server/src/room.ts'))};
export * from ${JSON.stringify(path.join(proto, 'sim/chat.ts'))};
export * from ${JSON.stringify(path.join(proto, 'sim/planets.ts'))};
export { World } from ${JSON.stringify(path.join(proto, 'sim/world.ts'))};
export { storeChatReport, listChatReports } from ${JSON.stringify(path.join(proto, 'server/src/chatReports.ts'))};
export { validateConfig, defaultConfig } from ${JSON.stringify(path.join(proto, 'sim/liveConfig.ts'))};`;
await build({ stdin: { contents: entry, resolveDir: proto, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: path.join(tmp, 'c.mjs'), logLevel: 'silent' });
const C = await import(pathToFileURL(path.join(tmp, 'c.mjs')).href);
rmSync(tmp, { recursive: true, force: true });
const tune = C.defaultConfig().tune;

// Cleaning and the word filter.
assert.equal(C.cleanChat('  hi\u0000 \u200b there \n\n pilot  ', 120), 'hi there pilot');
assert.equal(Array.from(C.cleanChat('x'.repeat(500), tune.chat.maxChars)).length, tune.chat.maxChars);
assert.equal(C.cleanChat(42, 120), '');
assert.notEqual(C.filterChat('you are a f4gg0t'), 'you are a f4gg0t', 'leetspeak slur is masked');
assert.equal(C.filterChat('nice shot, see you at the tavern'), 'nice shot, see you at the tavern', 'clean text unchanged');

// Which planets have typed chat.
assert.equal(C.chatPlanet('tavern'), true);
assert.equal(C.chatPlanet('crimson'), true);
assert.equal(C.chatPlanet('azure'), true);
for (const p of ['alpha', 'beta', 'warzone', 'arena', 'tutorial']) assert.equal(C.chatPlanet(p), false, p);
assert.equal(C.WARZONE.id, 'warzone', 'the Tavern did not shift the Warzone slot');

class Sock extends EventTarget { sent = []; closed = 0; send(v) { this.sent.push(v); } close(c) { this.closed = c; } }
const msgs = (s, type) => s.sent.filter((m) => typeof m === 'string').map((m) => JSON.parse(m)).filter((m) => m.type === type);
const say = (text) => JSON.stringify({ type: 'say', text });

// Relay, rate limit, history, reports.
{
  const room = new C.Room(1, () => {});
  room.setPlanet('tavern');
  room.setBots(false);
  const reports = [];
  room.onReport = (r) => reports.push(r);
  const a = new Sock(), b = new Sock();
  room.join(a, 'Ann');
  room.join(b, 'Bob');
  room.stop();
  const [pa, pb] = [...room.players.values()];
  // Arrivals start a little way out from the station at the map centre, facing it.
  for (const pl of [pa, pb]) {
    const ship = room.world.ships.get(pl.id), cx = tune.world.width / 2, cy = tune.world.height / 2;
    const d = Math.hypot(ship.x - cx, ship.y - cy);
    const want = Math.min(1400, tune.warp.arrivalSeconds * (tune.ship.maxSpeed + tune.ship.cruiseSpeed) / 2 * 0.9);
    assert.ok(Math.abs(d - want) < 70, 'spawn distance ' + d);
    const toward = Math.atan2(cy - ship.y, cx - ship.x), off = Math.abs(Math.atan2(Math.sin(ship.heading - toward), Math.cos(ship.heading - toward)));
    assert.ok(off < 0.01, 'spawn faces the station');
  }
  room.onMessage(pa, say('  Hello   tavern  '));
  const [heard] = msgs(b, 'chat');
  assert.equal(heard.line.text, 'Hello tavern');
  assert.equal(heard.line.name, 'Ann');
  assert.equal(heard.line.id, pa.id);
  assert.equal(msgs(a, 'chat').length, 1, 'speaker sees their own line');
  for (let i = 0; i < tune.chat.burst + 2; i++) room.onMessage(pa, say('spam ' + i));
  assert.equal(msgs(b, 'chat').length, tune.chat.burst, 'lines past the burst are dropped');
  assert.ok(msgs(a, 'chatSlow').length >= 1, 'the speaker is told to slow down');
  assert.equal(a.closed, 0, 'chat frames do not close the socket');
  // Reports: of another pilot's line only, copied from the room's own history.
  room.onMessage(pa, JSON.stringify({ type: 'report', mid: heard.line.mid }));
  assert.equal(reports.length, 0, 'a pilot cannot report their own line');
  room.onMessage(pb, JSON.stringify({ type: 'report', mid: heard.line.mid, reason: 'rude' }));
  assert.equal(reports.length, 1);
  assert.equal(reports[0].line.text, 'Hello tavern');
  assert.equal(reports[0].reporter, 'Bob');
  assert.equal(reports[0].planet, 'tavern');
  assert.deepEqual(msgs(b, 'reported').map((m) => m.mid), [heard.line.mid]);
  room.onMessage(pb, JSON.stringify({ type: 'report', mid: 99999 }));
  assert.equal(reports.length, 1, 'an unknown line is not reported');
  for (let i = 0; i < tune.chat.reportsPerMinute + 2; i++) room.onMessage(pb, JSON.stringify({ type: 'report', mid: heard.line.mid }));
  assert.equal(reports.length, tune.chat.reportsPerMinute, 'reports are limited per minute');
  // History for a pilot who joins later.
  const c = new Sock();
  room.join(c, 'Cy');
  room.stop();
  const [log] = msgs(c, 'chatlog');
  assert.ok(log && log.lines.length >= 1 && log.lines.length <= tune.chat.historyLines);
  assert.equal(log.lines[0].text, 'Hello tavern');
}

// No typed chat on a planet without it; the frame is ignored, not fatal.
{
  const room = new C.Room(1, () => {});
  room.setPlanet('beta');
  room.setBots(false);
  const a = new Sock(), b = new Sock();
  room.join(a, 'Ann');
  room.join(b, 'Bob');
  room.stop();
  const [pa] = [...room.players.values()];
  room.onMessage(pa, say('hello'));
  assert.equal(msgs(b, 'chat').length, 0, 'no typed chat on Satellite B');
  assert.equal(msgs(b, 'chatlog').length, 0);
  assert.equal(a.closed, 0);
}

// The Tavern world: no rocks, no hot zone, no damage, weapons held.
{
  const w = new C.World(tune);
  w.setPlanet('tavern');
  assert.equal(w.peaceful, true);
  assert.equal(w.asteroids.size, 0, 'no rocks in the Tavern');
  const s = w.addShip(1);
  const hp = s.hp;
  w.damageShip(1, s, 50, 2, s.x, s.y);
  assert.equal(s.hp, hp, 'no damage in the Tavern');
  const other = new C.World(tune);
  other.setPlanet('beta');
  assert.equal(other.peaceful, false);
}

// Migration 0006 and the report store, with SQLite standing in for D1.
{
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(path.join(proto, 'server/migrations/0006_chat_reports.sql'), 'utf8'));
  const db = { prepare: (q) => { let v = []; const s = { bind: (...a) => { v = a; return s; }, run: async () => sql.prepare(q).run(...v), all: async () => ({ results: sql.prepare(q).all(...v) }), first: async () => sql.prepare(q).get(...v) ?? null }; return s; }, batch: async () => [] };
  await C.storeChatReport(db, { planet: 'tavern', line: { mid: 1, id: 3, name: 'Ann', text: 'x'.repeat(400), at: 123 }, reporter: 'Bob', reason: 'rude' });
  const rows = await C.listChatReports(db, 7);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].pilot, 'Ann');
  assert.equal(rows[0].message.length, 300, 'stored text is bounded');
  assert.equal(rows[0].said_at, 123);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['at', 'id', 'message', 'pilot', 'planet', 'reason', 'reporter', 'said_at'], 'no account or address column');
}

// Live config range check.
{
  const c = C.defaultConfig();
  C.validateConfig(c);
  c.tune.chat.burst = 0;
  assert.throws(() => C.validateConfig(c), /Chat/);
}

console.log('chat: ok');
