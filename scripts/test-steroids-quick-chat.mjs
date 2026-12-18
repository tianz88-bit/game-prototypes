// Quick chat test for Steroids-Alpha (sim/quickChat.ts, sim/protocol.ts QUICK, server/src/room.ts):
// entries encode and decode, unknown entries are refused, the room relays a line to everyone and
// drops lines sent faster than tune.json quickChat.cooldownSeconds, and live config checks the values.
// Run: node scripts/test-steroids-quick-chat.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const proto = path.join(root, 'prototypes/steroids-alpha');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'steroids-quick-'));
const entry = `export { Room } from ${JSON.stringify(path.join(proto, 'server/src/room.ts'))};
export * from ${JSON.stringify(path.join(proto, 'sim/protocol.ts'))};
export * from ${JSON.stringify(path.join(proto, 'sim/quickChat.ts'))};
export { validateConfig, defaultConfig } from ${JSON.stringify(path.join(proto, 'sim/liveConfig.ts'))};`;
await build({ stdin: { contents: entry, resolveDir: proto, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: path.join(tmp, 'q.mjs'), logLevel: 'silent' });
const Q = await import(pathToFileURL(path.join(tmp, 'q.mjs')).href);
rmSync(tmp, { recursive: true, force: true });

// Protocol.
assert.equal(Q.QUICK_COUNT, 18);
for (let i = 0; i < Q.QUICK_COUNT; i++) assert.deepEqual(Q.decodeClient(Q.encodeQuick(i)), { type: Q.MSG.QUICK, entry: i });
assert.equal(Q.decodeClient(Q.encodeQuick(Q.QUICK_COUNT)), null, 'unknown entry refused');
assert.equal(Q.decodeClient(Q.encodeQuick(255)), null);
assert.equal(Q.quickText(0), 'Help!');
assert.equal(Q.isQuickEmote(12), true);
assert.equal(Q.isQuickEmote(11), false);

// Room relay and cooldown.
{
  class Sock extends EventTarget { sent = []; closed = 0; send(v) { this.sent.push(v); } close(c) { this.closed = c; } }
  const quick = (s) => s.sent.filter((m) => typeof m === 'string').map((m) => JSON.parse(m)).filter((m) => m.type === 'quick');
  const room = new Q.Room(1, () => {});
  room.setBots(false);
  const a = new Sock(), b = new Sock();
  room.join(a, 'Ann');
  room.join(b, 'Bob');
  room.stop();
  const [pa] = [...room.players.values()];
  const say = async (p, e) => { room.onMessage(p, Q.encodeQuick(e)); await p.reading; };
  await say(pa, 4);
  assert.deepEqual(quick(b).map((m) => [m.id, m.entry]), [[pa.id, 4]], 'other pilot hears the line');
  assert.equal(quick(a).length, 1, 'speaker sees their own line');
  await say(pa, 5);
  assert.equal(quick(b).length, 1, 'a second line inside the cooldown is dropped');
  const ticks = Math.ceil(Q.defaultConfig().tune.quickChat.cooldownSeconds * Q.defaultConfig().tune.net.tickHz);
  for (let i = 0; i < ticks; i++) room.step();
  await say(pa, 5);
  assert.equal(quick(b).length, 2, 'a line after the cooldown is relayed');
  room.onMessage(pa, new Uint8Array([Q.MSG.QUICK, 200]).buffer);
  await pa.reading;
  assert.equal(quick(b).length, 2, 'an unknown entry is ignored');
  assert.equal(a.closed, 0, 'the socket stays open');
}

// Live config range check.
{
  const c = Q.defaultConfig();
  Q.validateConfig(c);
  c.tune.quickChat.cooldownSeconds = 0;
  assert.throws(() => Q.validateConfig(c), /Quick chat/);
}

console.log('quick chat: ok');
