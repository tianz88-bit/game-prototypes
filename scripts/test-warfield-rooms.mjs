// Room test for the Warfield server: run it against `wrangler dev` (see prototypes/warfield/server).
//   node scripts/test-warfield-rooms.mjs http://127.0.0.1:8787
// Checks: a new room opens as a lobby (players listed by team, team swaps, the host sets the mode
// and bots and starts; TDM reaches the snapshots); a room is created by its first player with
// their bots choice and later joiners keep it;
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

const url = (room, bots) => `${wsBase}/room/${room}/ws?name=T&v=${PROTOCOL_VERSION}&bots=${bots}&c=tank&p=0&s=0&k=0`;

/** Connects, waits for the welcome and one snapshot; resolves { ws, welcome, snap }. A host who
 *  lands in a lobby starts the war at once. */
function join(room, bots) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url(room, bots));
    ws.binaryType = 'arraybuffer';
    let welcome = null;
    const t = setTimeout(() => reject(new Error('no welcome/snapshot')), 8000);
    ws.onmessage = (e) => {
      if (typeof e.data === 'string') {
        const m = JSON.parse(e.data);
        if (m.t === 'welcome') welcome = m;
        if (m.t === 'lobby' && m.you === m.host) ws.send(JSON.stringify({ t: 'start' }));
        return;
      }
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

/** A lobby client: every text message is kept; `next(pred)` waits for one that matches. */
function lobbyClient(room, bots) {
  const ws = new WebSocket(url(room, bots));
  ws.binaryType = 'arraybuffer';
  const msgs = [], snaps = [];
  let waiters = [];
  ws.onmessage = (e) => {
    if (typeof e.data === 'string') msgs.push(JSON.parse(e.data)); else { const sn = decodeSnapshot(e.data); if (sn) snaps.push(sn); }
    waiters = waiters.filter((w) => !w());
  };
  const next = (pred, what) => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timed out waiting for ${what}`)), 8000);
    const check = () => { const m = msgs.find(pred); if (m) { clearTimeout(t); resolve(m); return true; } return false; };
    if (!check()) waiters.push(check);
  });
  const send = (m) => ws.send(JSON.stringify(m));
  return { ws, msgs, snaps, next, send, clear: () => { msgs.length = 0; } };
}

const lob = code('L');
await test('lobby: players listed by team, team swap, host picks TDM and starts, TDM reaches snapshots', async () => {
  const a = lobbyClient(lob, 1);
  const la = await a.next((m) => m.t === 'lobby', 'host lobby');
  assert.equal(la.host, la.you, 'first in is the host');
  assert.equal(la.mode, 'conquest');
  const b = lobbyClient(lob, 1);
  const lb = await b.next((m) => m.t === 'lobby' && m.players.length === 2, 'second lobby');
  assert.notEqual(lb.you, lb.host, 'second is not host');
  const sideB = lb.players.find((p) => p.id === lb.you).side;
  assert.notEqual(sideB, lb.players.find((p) => p.id === lb.host).side, 'teams balanced');
  // Not the host: mode and start are ignored.
  b.send({ t: 'mode', m: 'tdm' }); b.send({ t: 'start' });
  await sleep(500);
  let s = await status(lob);
  assert.equal(s.stage, 'lobby'); assert.equal(s.mode, 'conquest');
  // Anyone may swap team.
  a.clear();
  b.send({ t: 'team', s: sideB });
  b.send({ t: 'team', s: sideB === 1 ? 2 : 1 });
  await a.next((m) => m.t === 'lobby' && m.players.filter((p) => p.side === (sideB === 1 ? 2 : 1)).length === 2, 'both on one team');
  // The host sets TDM, humans only, and starts.
  a.send({ t: 'mode', m: 'tdm' });
  a.send({ t: 'bots', b: 0 });
  await a.next((m) => m.t === 'lobby' && m.mode === 'tdm' && m.bots === false, 'lobby shows TDM, no bots');
  // The host picks the arena: only a district that passed the fairness soak; guests cannot.
  b.send({ t: 'map', d: 4 });
  a.send({ t: 'map', d: 6 });
  a.send({ t: 'map', d: 7 });
  const lm = await a.next((m) => m.t === 'lobby' && m.arena === 7, 'arena 7 picked');
  assert.ok(!a.msgs.some((m) => m.t === 'lobby' && (m.arena === 4 || m.arena === 6)), 'guest pick and an unoffered district ignored');
  assert.equal(lm.mode, 'tdm');
  a.send({ t: 'start' });
  const wa = await a.next((m) => m.t === 'welcome', 'host welcome');
  const wb = await b.next((m) => m.t === 'welcome', 'joiner welcome');
  assert.equal(wa.mode, 'tdm'); assert.equal(wb.mode, 'tdm'); assert.equal(wa.bots, false);
  assert.equal(wa.a, 7, 'welcome carries the arena'); assert.equal(wb.a, 7);
  await sleep(1500);
  const sn = a.snaps.at(-1);
  assert.equal(sn.mode, 'tdm');
  assert.ok(sn.timeLeft > 0, `round clock ${sn.timeLeft}`);
  assert.equal(sn.me.side, sideB === 1 ? 2 : 1, 'swapped team kept');
  assert.equal(b.snaps.at(-1).me.side, sideB === 1 ? 2 : 1);
  assert.ok(sn.creeps.length === 0, 'no infantry waves');
  assert.equal(sn.points.length, 3, 'an arena has 3 points');
  s = await status(lob);
  assert.equal(s.stage, 'war');
  // A late joiner goes straight into the war.
  const c = await join(lob, 1);
  assert.equal(c.welcome.mode, 'tdm');
  a.ws.close(); b.ws.close(); c.ws.close();
  return `clock ${sn.timeLeft.toFixed(1)} s`;
});

// With the Worker started as `wrangler dev --var TEST_TDM_SEC:3` and SHORT_TDM=1 here: a TDM round
// ends, everyone gets the scoreboard, the room returns to its lobby with it, and the host's Start
// begins a rematch (owner, 12 Dec 2026).
if (process.env.SHORT_TDM) await test('tdm round end: scoreboard, back to the lobby, rematch', async () => {
  const room = code('R');
  const a = lobbyClient(room, 1);
  await a.next((m) => m.t === 'lobby', 'host lobby');
  const b = lobbyClient(room, 1);
  await b.next((m) => m.t === 'lobby' && m.players.length === 2, 'second in lobby');
  a.send({ t: 'mode', m: 'tdm' });
  await a.next((m) => m.t === 'lobby' && m.mode === 'tdm', 'tdm');
  a.send({ t: 'start' });
  await a.next((m) => m.t === 'welcome', 'welcome');
  a.clear(); b.clear();
  const board = await waitLong(a, (m) => m.t === 'board', 'scoreboard', 20000);
  assert.ok(Array.isArray(board.p) && board.p.length === 6, `six rows (${board.p?.length})`);
  for (const r of board.p) assert.ok(Number.isInteger(r.k) && Number.isInteger(r.d) && (r.s === 1 || r.s === 2), JSON.stringify(r));
  assert.equal(board.p.filter((r) => !r.b).length, 2, 'two humans');
  assert.ok(board.p.filter((r) => !r.b).every((r) => r.c > 0), 'humans carry their lobby id');
  const back = await waitLong(a, (m) => m.t === 'lobby', 'back in the lobby', 20000);
  assert.deepEqual(back.last, board.p, 'the lobby shows last round');
  assert.equal(back.mode, 'tdm');
  assert.equal((await status(room)).stage, 'lobby');
  assert.equal(back.players.length, 2, 'both still in');
  const sides = back.players.map((p) => p.side).sort().join();
  a.clear();
  a.send({ t: 'start' });
  await a.next((m) => m.t === 'welcome', 'rematch welcome');
  await b.next((m) => m.t === 'welcome', 'rematch welcome (guest)');
  assert.equal((await status(room)).stage, 'war');
  assert.equal(sides, back.players.map((p) => p.side).sort().join(), 'teams kept');
  a.ws.close(); b.ws.close();
  return `${board.p.reduce((n, r) => n + r.k, 0)} kills on the board`;
});
function waitLong(cl, pred, what, ms) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    const poll = () => { const m = cl.msgs.find(pred); if (m) return resolve(m); if (Date.now() - t0 > ms) return reject(new Error(`timed out waiting for ${what}`)); setTimeout(poll, 100); };
    poll();
  });
}

const tdm3 = code('T'), tdmFull = code('F');
await test('tdm: 3v3 seats, a crowded side moves across, bots fill tanks only', async () => {
  const cs = [];
  for (let i = 0; i < 4; i++) { const k = lobbyClient(tdm3, 1); await k.next((m) => m.t === 'lobby' && m.players.length === i + 1, `lobby of ${i + 1}`); cs.push(k); }
  // All four on side 1.
  for (const k of cs) { const l = k.msgs.filter((m) => m.t === 'lobby').at(-1); if (l.players.find((p) => p.id === l.you).side !== 1) k.send({ t: 'team', s: 1 }); }
  await cs[0].next((m) => m.t === 'lobby' && m.players.filter((p) => p.side === 1).length === 4, 'four on side 1');
  cs[0].send({ t: 'mode', m: 'tdm' });
  const l = await cs[0].next((m) => m.t === 'lobby' && m.mode === 'tdm', 'tdm lobby');
  assert.equal(l.perSide, 3, 'TDM lobby is 3 a side');
  assert.equal(l.players.filter((p) => p.side === 1).length, 3, 'one moved across');
  cs[0].send({ t: 'start' });
  await cs[0].next((m) => m.t === 'welcome', 'welcome');
  await sleep(2500);
  const sn = cs[0].snaps.at(-1);
  const vs = sn.vehicles;
  assert.equal(vs.length, 6, `six tanks (${vs.length})`);
  assert.ok(vs.every((v) => v.type === 'tank'), `types ${vs.map((v) => v.type)}`);
  for (const k of cs) k.ws.close();
  return `${vs.length} tanks`;
});

await test('tdm: refused with more than 6 in the lobby', async () => {
  const cs = [];
  for (let i = 0; i < 7; i++) { const k = lobbyClient(tdmFull, 1); await k.next((m) => m.t === 'lobby' && m.players.length === i + 1, `lobby of ${i + 1}`); cs.push(k); }
  cs[0].clear();
  cs[0].send({ t: 'mode', m: 'tdm' });
  const l = await cs[0].next((m) => m.t === 'lobby', 'lobby after refusal');
  assert.equal(l.mode, 'conquest');
  assert.equal((await status(tdmFull)).mode, 'conquest');
  for (const k of cs) k.ws.close();
});

const solo = code('H'), botsRoom = code('B'), idle = code('E');
const hand = code('K');
await test('lobby: when the host leaves, the next player becomes host and can start', async () => {
  const a = lobbyClient(hand, 1);
  await a.next((m) => m.t === 'lobby', 'host lobby');
  const b = lobbyClient(hand, 1);
  const lb = await b.next((m) => m.t === 'lobby' && m.players.length === 2, 'second lobby');
  b.clear();
  a.ws.close();
  const after = await b.next((m) => m.t === 'lobby' && m.players.length === 1, 'lobby after the host left');
  assert.equal(after.host, lb.you, 'the remaining player is host');
  b.send({ t: 'start' });
  const w = await b.next((m) => m.t === 'welcome', 'welcome');
  assert.equal(w.mode, 'conquest');
  b.ws.close();
});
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
