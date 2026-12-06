// Room test for the Warfield server: run it against `wrangler dev` (see prototypes/warfield/server).
//   node scripts/test-warfield-rooms.mjs http://127.0.0.1:8787
// Checks: a room is created by its first player with their bots choice and later joiners keep it;
// a humans-only room has no bot vehicles, a bots room fills every seat; rooms are separate; an empty
// room shuts itself down (state deleted) about 30 s after its last human leaves, not before.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const base = (process.argv[2] ?? 'http://127.0.0.1:8787').replace(/\/$/, '');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'warfield-rooms-'));
const out = path.join(tmp, 'p.mjs');
await build({ entryPoints: [path.join(root, 'prototypes/warfield/sim/protocol.ts')], bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'warning' });
const { PROTOCOL_VERSION, MAX_HUMANS, decodeSnapshot } = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });

const wsBase = base.replace(/^http/, 'ws');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const code = (p) => p + String.fromCharCode(65 + Math.floor(Math.random() * 26), 65 + Math.floor(Math.random() * 26), 65 + Math.floor(Math.random() * 26));
const status = async (room) => (await fetch(`${base}/room/${room}/status`)).json();

/** Connects, waits for the welcome and one snapshot; resolves { ws, welcome, snap }. */
function join(room, bots) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBase}/room/${room}/ws?name=T&v=${PROTOCOL_VERSION}&bots=${bots}&c=tank&p=0&s=0&k=0`);
    ws.binaryType = 'arraybuffer';
    let welcome = null;
    const t = setTimeout(() => reject(new Error('no welcome/snapshot')), 8000);
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') { const m = JSON.parse(e.data); if (m.t === 'welcome') welcome = m; return; }
      const snap = decodeSnapshot(e.data);
      if (welcome && snap && snap.vehicles.length >= 0) { clearTimeout(t); ws.onmessage = null; resolve({ ws, welcome, snap }); }
    };
    ws.onerror = () => reject(new Error('socket error'));
  });
}
/** The vehicle count after the world has had time to deploy everyone. */
function vehiclesAfter(ws, ms) {
  return new Promise((resolve) => {
    let n = 0;
    ws.onmessage = (e) => { if (typeof e.data !== 'string') { const s = decodeSnapshot(e.data); if (s) n = s.vehicles.length; } };
    setTimeout(() => resolve(n), ms);
  });
}

let failures = 0;
async function test(name, fn) {
  try { const r = await fn(); console.log(`ok  ${name}${r ? ` (${r})` : ''}`); } catch (e) { failures++; console.log(`FAIL ${name}: ${e.message}`); }
}

const solo = code('H'), botsRoom = code('B'), idle = code('E');
await test('humans-only room: the creator sets it, a later bots=1 joiner keeps it, no bots drive', async () => {
  const a = await join(solo, 0);
  assert.equal(a.welcome.bots, false);
  const b = await join(solo, 1);
  assert.equal(b.welcome.bots, false, 'joiner keeps the room setting');
  const n = await vehiclesAfter(a.ws, 6000);
  assert.ok(n <= 2, `only the two humans drive (${n})`);
  const s = await status(solo);
  assert.equal(s.players, 2); assert.equal(s.bots, false);
  a.ws.close(); b.ws.close();
  return `${n} vehicles`;
});
await test('bots room fills both sides', async () => {
  const a = await join(botsRoom, 1);
  assert.equal(a.welcome.bots, true);
  const n = await vehiclesAfter(a.ws, 4000);
  assert.equal(n, MAX_HUMANS, `bots fill every seat (${n})`);
  a.ws.close();
  return `${n} vehicles`;
});
await test('coming back within 30 s keeps the room', async () => {
  await sleep(1000);
  const a = await join(botsRoom, 0);
  assert.equal(a.welcome.bots, true, 'same room, same setting');
  a.ws.close();
});
await test('an empty room waits about 30 s for a human, then deletes itself', async () => {
  const a = await join(idle, 0);
  a.ws.close();
  await sleep(1500);
  let s = await status(idle);
  assert.equal(s.players, 0);
  assert.equal(s.bots, false, 'still there right after everyone left');
  await sleep(20000);
  s = await status(idle);
  assert.equal(s.bots, false, 'still there after 20 s');
  await sleep(12000);
  s = await status(idle);
  assert.equal(s.bots, null, 'bots setting gone');
  assert.equal(s.tickets, null, 'no war running');
  // The next player with that code creates a new room with their own choice.
  const c = await join(idle, 1);
  assert.equal(c.welcome.bots, true, 'a fresh room takes the new choice');
  c.ws.close();
});

if (failures) { console.error(`${failures} test(s) failed`); process.exit(1); }
console.log('Warfield rooms: all tests passed');
