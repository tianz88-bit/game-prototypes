// Arena rules (owner, 29 November 2026): lobby sides, host bots choice, countdown, balancing, seat
// tickets, a match room with bot fill, kills, deaths, damage, MVP, respawn keeping level, no warp,
// and the close back to the lobby. Run: node scripts/test-steroids-arena.mjs
import assert from 'node:assert/strict';
import path from 'node:path';
import { build } from 'esbuild';
const files = { room: 'server/src/room', lobby: 'server/src/arenaLobby', tune: 'sim/tune', protocol: 'sim/protocol', ship: 'sim/ship' };
const contents = Object.entries(files).map(([n, f]) => `export * as ${n} from ${JSON.stringify(path.resolve('prototypes/steroids-alpha', f + '.ts'))};`).join('\n');
const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false, logLevel: 'silent' });
const S = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
const TUNE = S.tune.TUNE, A = TUNE.arena, hz = TUNE.net.tickHz;

class Sock {
  sent = []; closed = null; handlers = {};
  accept() {} send(x) { this.sent.push(x); } close(code, reason) { this.closed = { code, reason }; (this.handlers.close ?? []).forEach((f) => f()); }
  addEventListener(k, f) { (this.handlers[k] ??= []).push(f); }
  msg(o) { (this.handlers.message ?? []).forEach((f) => f({ data: JSON.stringify(o) })); }
  last(type) { return this.sent.filter((x) => typeof x === 'string').map((x) => JSON.parse(x)).filter((m) => m.type === type).at(-1); }
}

// --- Lobby ---
let now = 0, created = [];
const lobby = new S.lobby.ArenaLobby(async (seats, bots) => { created.push({ seats, bots }); return 'match00000001'; }, TUNE, () => now);
const a = new Sock(), b = new Sock(), c = new Sock();
lobby.join(a, 'Ann', 1); lobby.join(b, 'Bob', 1); lobby.join(c, 'Cat', 1);
let f = a.last('lobby');
assert.equal(f.host, f.you, 'first pilot hosts');
assert.equal(f.pilots.filter((p) => p.side === 1).length, 3);
assert.equal(f.left, -1, 'no countdown with one side empty and bots off');
b.msg({ type: 'bots', on: true });
assert.equal(a.last('lobby').bots, false, 'only the host sets bots');
c.msg({ type: 'side', side: 2 });
f = a.last('lobby');
assert.equal(f.left, A.lobbyCountdownSeconds, 'countdown starts with a pilot on each side');
const extra = [];
for (let i = 0; i < 2 * A.teamSize - 3; i++) { const s = new Sock(); extra.push(s); lobby.join(s, 'P' + i, 1); }
assert.equal(a.last('lobby').pilots.length, 2 * A.teamSize);
const late = new Sock(); lobby.join(late, 'Late', 1);
assert.equal(late.closed?.code, S.protocol.CLOSE.ROOM_FULL, 'eleventh pilot is refused');
assert.ok(a.last('lobby').left <= A.fullLobbySeconds, 'a full lobby starts early');
now += A.fullLobbySeconds * 1000 + 10; lobby.update(); await new Promise((r) => setTimeout(r, 0));
assert.equal(created.length, 1);
const sides = created[0].seats.map((s) => s.side);
assert.ok(Math.abs(sides.filter((x) => x === 1).length - sides.filter((x) => x === 2).length) <= 1, 'balanced sides');
assert.ok(a.last('match')?.ticket && a.last('match').match === 'match00000001', 'pilots get their match and ticket');
assert.equal(lobby.count, 0, 'the lobby empties into the match');
// Balance moves the latest joiners.
const lb = new S.lobby.ArenaLobby(async () => null, TUNE, () => 0);
const socks = [0, 1, 2, 3].map(() => new Sock());
socks.forEach((s, i) => lb.join(s, 'S' + i, 1));
const solo = new Sock(); lb.join(solo, 'Solo', 2);
lb.balance();
const bf = solo.last('lobby');
lb.update();
const after = solo.last('lobby').pilots;
assert.equal(after.filter((p) => p.side === 1).length, 3); assert.equal(after.find((p) => p.name === 'S3').side, 2, 'latest joiner moved');
void bf;
// Host bots: one pilot can start.
const lc = new S.lobby.ArenaLobby(async () => 'match00000002', TUNE, () => 0);
const h = new Sock(); lc.join(h, 'Host', 2); h.msg({ type: 'bots', on: true });
assert.equal(h.last('lobby').bots, true); assert.equal(h.last('lobby').left, A.lobbyCountdownSeconds, 'bots on: one pilot is enough');

// --- Match room ---
const room = new S.room.Room();
room.setLockstep(true);
assert.ok(room.setupArena('match00000001', [{ ticket: 't1', name: 'Ann', side: 1 }, { ticket: 't2', name: 'Cat', side: 2 }], true));
const bad = new Sock(); room.join(bad, 'x', null, null, 'nope');
assert.equal(bad.closed?.code, S.protocol.CLOSE.ARENA_TICKET, 'no ticket, no seat');
const p1 = new Sock(); room.join(p1, 'ignored', null, null, 't1');
const reuse = new Sock(); room.join(reuse, 'x', null, null, 't1');
assert.equal(reuse.closed?.code, S.protocol.CLOSE.ARENA_TICKET, 'a ticket works once');
const R = room, W = room.sim;
const step = (n = 1) => { for (let i = 0; i < n; i++) R.step(); };
step(1);
assert.equal(R.arenaPhase, 'waiting', 'waits for the second seat');
step(Math.round(A.waitSeconds * hz) + 1);
assert.equal(R.arenaPhase, 'countdown', 'starts without a no-show after waitSeconds');
const botIds = [...W.botIds];
assert.equal(botIds.length, 1, 'one bot fills the empty side');
assert.equal(W.clanOf.get(botIds[0]), 2);
const me = [...R.players.values()][0];
assert.equal(me.clan, 1); assert.equal(me.name, 'Ann', 'name from the seat');
step(Math.round(A.startCountdownSeconds * hz) + 1);
assert.equal(R.arenaPhase, 'live');
// Allies never hurt each other; enemies do, and a kill scores.
const bot = W.ships.get(botIds[0]);
W.damageShip(botIds[0], bot, 9999, me.id, bot.x, bot.y, 'hull');
step(1);
let fr = R.arenaFrame();
assert.deepEqual(fr.kills, [1, 0], 'Crimson scores the kill');
assert.equal(fr.mvp, me.id, 'the killer is MVP');
assert.ok(fr.pilots.find((p) => p.id === me.id).damage > 0, 'damage counted');
assert.equal(fr.pilots.find((p) => p.id === botIds[0]).deaths, 1);
step(Math.round(A.respawnSeconds * hz) + 2);
assert.equal(W.botIds.size, 1, 'the bot respawns');
// The pilot dies, keeps level and cards, and comes back after respawnSeconds.
Object.assign(me.ship, { xp: 123, picks: 2, damageTier: 2 });
const enemy = [...W.botIds][0];
W.damageShip(me.id, me.ship, 9999, enemy, me.ship.x, me.ship.y, 'hull');
step(1);
assert.ok(me.down >= 0, 'down after death'); assert.equal(p1.last('warDown').seconds, A.respawnSeconds);
step(Math.round(A.respawnSeconds * hz) + 1);
assert.equal(me.down, -1); assert.equal(me.ship.xp, 123); assert.equal(me.ship.picks, 2); assert.equal(me.ship.damageTier, 2, 'level and cards kept');
assert.equal(me.ship.hp, S.ship.hullCapacity(me.ship, TUNE));
fr = R.arenaFrame(); assert.deepEqual(fr.kills, [1, 1]);
// Warp presses do nothing in the Arena.
me.last = { ...me.last, warp: true }; me.queue = [{ ...me.last, seq: 999, warp: true }];
step(1); assert.equal(me.ship.warping, false, 'no warp in the Arena');
// Time runs out: a 1-1 draw, the summary, then back to the lobby.
let saved = null; R.onArenaResult = (r) => { saved = r; };
R.arenaUntil = W.tick + 1; step(2);
assert.ok(saved && saved.match === 'match00000001' && saved.winner === 0 && saved.kills.join() === '1,1' && saved.pilots.some((p) => p.name === 'Ann' && !p.bot) && saved.pilots.some((p) => p.bot), 'the result is handed over once the round ends');
fr = R.arenaFrame();
assert.equal(R.arenaPhase, 'over'); assert.equal(fr.winner, 0, 'equal kills is a draw');
step(Math.round(A.overSeconds * hz) + 2);
assert.equal(R.arenaPhase, 'closed');
assert.equal(p1.closed?.code, S.protocol.CLOSE.ARENA_OVER, 'pilots go back to the lobby');
assert.equal(W.botIds.size, 0, 'bots leave with the match');
const after2 = new Sock(); room.join(after2, 'x', null, null, 't2');
assert.equal(after2.closed?.code, S.protocol.CLOSE.ARENA_TICKET, 'a closed match takes nobody');
console.log('PASS: Arena lobby sides, host bots, countdown, full start, balancing, tickets; match wait, bot fill, scoring, MVP, respawn with level, no warp, draw, close');
process.exit(0); // the lobbies' 250 ms timers would keep the process alive
