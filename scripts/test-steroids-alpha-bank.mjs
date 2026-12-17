// Bank test for Steroids-Alpha (server/src/bank.ts + server/migrations): accounts, recovery codes and
// idempotent extraction credits, run against the real migration SQL on an in-memory SQLite database
// shaped like Cloudflare D1. Also the room's side: the auth message and banking on extraction.
// Run: node scripts/test-steroids-alpha-bank.mjs
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const server = path.join(root, 'prototypes/steroids-alpha/server');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'steroids-bank-'));
const entry = `export * from ${JSON.stringify(path.join(server, 'src/bank.ts'))};
export { Room } from ${JSON.stringify(path.join(server, 'src/room.ts'))};
export * from ${JSON.stringify(path.join(root, 'prototypes/steroids-alpha/sim/protocol.ts'))};
export * from ${JSON.stringify(path.join(root, 'prototypes/steroids-alpha/sim/unlocks.ts'))};`;
await build({ stdin: { contents: entry, resolveDir: server, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', outfile: path.join(tmp, 'bank.mjs'), logLevel: 'silent' });
const B = await import(pathToFileURL(path.join(tmp, 'bank.mjs')).href);
rmSync(tmp, { recursive: true, force: true });

/** A D1-shaped wrapper over node:sqlite, with every migration applied in order. */
function d1() {
  const db = new DatabaseSync(':memory:');
  const dir = path.join(server, 'migrations');
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) db.exec(readFileSync(path.join(dir, f), 'utf8'));
  const stmt = (sql, args = []) => ({
    bind: (...v) => stmt(sql, v),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => db.prepare(sql).run(...args),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
  });
  // D1 runs a batch as one transaction.
  return {
    raw: db,
    prepare: (sql) => stmt(sql),
    batch: async (list) => {
      db.exec('BEGIN');
      try {
        const out = [];
        for (const st of list) out.push(await st.run());
        db.exec('COMMIT');
        return out;
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

// Separate currency, including stale 800 CR builds and retries.
{
  const db=d1(), a=await B.createAccount(db), id=await B.accountFor(db,a.secret);
  const item=B.unlockById('flame.prismatic');
  assert.equal(item.crystalPrice,100);
  const quote=()=>({price:item.crystalPrice,currency:'crystals'});
  const buy=(price,currency)=>B.buyUnlock(db,a.secret,item.id,quote,price,currency);
  await B.creditExtraction(db,a.secret,1100,'premium-test');
  assert.equal(await B.crystalsOf(db,id),0);
  assert.equal((await buy(100,'crystals')).error,'not enough crystals');
  db.raw.prepare("INSERT INTO crystal_ledger VALUES ('grant-test',?,'grant',125,1)").run(id);
  for(const args of [[800],[100],[100,'credits'],[99,'crystals'],[undefined,'crystals']]){
    assert.equal((await buy(...args)).error,'price changed');
  }
  assert.equal((await buy(100,'crystals')).crystals,25);
  assert.equal((await buy(100,'crystals')).error,'owned');
  assert.equal(await B.crystalsOf(db,id),25);
  assert.equal(await B.balanceOf(db,id),1100);
  const moved=await B.recoverAccount(db,a.recovery);
  assert.equal(await B.crystalsOf(db,await B.accountFor(db,moved.secret)),25);
}

// Codes and secrets.
{
  const code = B.newRecoveryCode();
  assert.match(code, /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/, 'recovery code shape');
  assert.equal(B.normalizeCode(code.toLowerCase().replace(/-/g, ' ')), code, 'any case, spaces instead of dashes');
  assert.equal(B.normalizeCode('oooo-iiii-llll'), '0000-1111-1111', 'look-alikes map to digits');
  assert.equal(B.normalizeCode('ABCD-EFGH-JKM'), null, 'too short');
  assert.equal(B.normalizeCode('ABCD-EFGH-JKMU'), null, 'U is not in the alphabet');
  assert.equal(B.normalizeCode(42), null, 'not a string');
  const s = B.newSecret();
  assert(B.validSecret(s) && s.length === 43, 'secret: 32 bytes base64url');
  assert.notEqual(B.newSecret(), s, 'secrets differ');
}

// Accounts: only hashes stored; balance from the ledger; credits idempotent per run; recovery moves the account.
{
  const db = d1();
  const a = await B.createAccount(db);
  assert.equal(a.balance, 0, 'new account starts at 0');
  const row = db.raw.prepare('SELECT * FROM accounts').get();
  assert(row.secret_hash !== a.secret && row.secret_hash.length === 64, 'secret stored only as a hash');
  assert(row.recovery_hash !== a.recovery && row.recovery_hash.length === 64, 'recovery code stored only as a hash');
  assert.equal(await B.accountFor(db, a.secret), row.id, 'secret finds its account');
  assert.equal(await B.accountFor(db, B.newSecret()), null, 'unknown secret finds nothing');
  assert.equal(await B.accountFor(db, "x' OR 1=1 --"), null, 'malformed secret rejected before any query');

  assert.equal(await B.creditExtraction(db, a.secret, 84.9, 'run-1'), 84, 'credit whole salvage');
  assert.equal(await B.creditExtraction(db, a.secret, 84.9, 'run-1'), 84, 'same run again: no second payout');
  assert.equal(await B.creditExtraction(db, a.secret, 16, 'run-2'), 100, 'another run adds up');
  assert.equal(await B.creditExtraction(db, a.secret, 0, 'run-3'), 100, 'nothing carried: nothing credited');
  assert.equal(await B.creditExtraction(db, a.secret, 1e9, 'run-4'), 100 + B.MAX_CREDIT, 'one extraction is capped');
  assert.equal(await B.creditExtraction(db, B.newSecret(), 50, 'run-5'), null, 'unknown account: no credit');
  assert.equal(db.raw.prepare('SELECT COUNT(*) AS n FROM ledger').get().n, 3, 'one ledger row per paying run');

  const moved = await B.recoverAccount(db, a.recovery.toLowerCase());
  assert(moved && moved.balance === 100 + B.MAX_CREDIT && moved.recovery === a.recovery, 'recovery code restores the account and balance');
  assert.equal(await B.accountFor(db, a.secret), null, 'the old secret stops working');
  assert.equal(await B.accountFor(db, moved.secret), row.id, 'the new secret works');
  assert.equal(await B.recoverAccount(db, B.newRecoveryCode()), null, 'unknown code: nothing');
  assert.equal(await B.recoverAccount(db, 'nonsense'), null, 'malformed code: nothing');
  const b = await B.createAccount(db);
  await B.creditExtraction(db, b.secret, 7, 'run-b');
  assert.equal(await B.balanceOf(db, await B.accountFor(db, b.secret)), 7, 'accounts are separate');
}

// Room: the one auth message names the account; extraction credits the room's own salvage count for
// this run, reports it, then closes the connection.
{
  const tune = JSON.parse(readFileSync(path.join(root, 'prototypes/steroids-alpha/tune.json'), 'utf8'));
  class Sock extends EventTarget { sent = []; closed = 0; send(v) { this.sent.push(v); } close(c) { this.closed = c; } }
  const frames = (s) => s.sent.filter((m) => typeof m === 'string').map((m) => JSON.parse(m));
  const extract = async (room, sock, salvage) => {
    const [p] = [...room.players.values()];
    p.started = true; p.ship.arrival = 0; // Post-arrival gameplay fixture.

    // One currency (owner, 19 November 2026): the minerals carried out are what banks.
    Object.assign(p.ship, { lockdown: 0, warping: true, warpDist: tune.warp.distance - 1, hullMax: tune.ship.maxHp + salvage, salvage: 0 });
    for (let i = 0; i < 3 && !frames(sock).some((m) => m.type === 'extracted'); i++) room.step();
    for (let i = 0; i < 20 && !sock.closed; i++) await new Promise((r) => setTimeout(r, 5));
    return { p, banked: frames(sock).find((m) => m.type === 'banked') };
  };
  const db = d1();
  const acct = await B.createAccount(db);
  const calls = [];
  const bank = async (secret, amount, runId) => { calls.push({ secret, amount, runId }); return B.creditExtraction(db, secret, amount, runId); };

  const room = new B.Room(1, () => {}, bank);
  room.setBots(false);
  const sock = new Sock();
  room.join(sock, 'Banker');
  room.stop();
  const [player] = [...room.players.values()];
  room.onMessage(player, JSON.stringify({ type: 'auth', secret: acct.secret }));
  assert.equal(player.secret, acct.secret, 'auth message stores the secret');
  assert.equal(sock.closed, 0, 'auth message accepted');
  const { p, banked } = await extract(room, sock, 57.8);
  assert.deepEqual(calls.map((c) => c.amount), [57], 'the room banks the whole minerals carried out');
  assert.equal(calls[0].runId, p.runId, 'keyed by this run');
  assert.deepEqual(banked, { type: 'banked', amount: 57, balance: 57 }, 'pilot hears the new balance');
  assert.equal(sock.closed, B.CLOSE.EXTRACTED, 'closed as extracted after banking');

  // Without an account: nothing banked, told why. A second auth or any other text closes the socket.
  const room2 = new B.Room(1, () => {}, bank);
  room2.setBots(false);
  const s2 = new Sock();
  room2.join(s2, 'NoAcct');
  room2.stop();
  const r2 = await extract(room2, s2, 30);
  assert.deepEqual(r2.banked, { type: 'banked', amount: 0, balance: null, error: 'no account' }, 'no account: not banked');
  const room3 = new B.Room(1, () => {}, bank);
  const s3 = new Sock();
  room3.join(s3, 'Spam');
  room3.stop();
  const [p3] = [...room3.players.values()];
  room3.onMessage(p3, JSON.stringify({ type: 'auth', secret: acct.secret }));
  room3.onMessage(p3, JSON.stringify({ type: 'auth', secret: acct.secret }));
  assert.equal(s3.closed, B.CLOSE.BAD_PROTOCOL, 'only one auth message');
  const room4 = new B.Room(1, () => {}, async () => { throw new Error('D1 down'); });
  room4.setBots(false);
  const s4 = new Sock();
  room4.join(s4, 'Down');
  room4.stop();
  room4.onMessage([...room4.players.values()][0], JSON.stringify({ type: 'auth', secret: acct.secret }));
  const r4 = await extract(room4, s4, 30);
  assert.equal(r4.banked.error, 'bank unavailable', 'bank failure reported, run still ends');
  assert.equal(s4.closed, B.CLOSE.EXTRACTED);
}

// Unlocks: buying charges the server's price once, needs the credits, cannot buy twice; looks are worn
// only when owned. Tints are no longer sold: matching palettes come with them, gold/ice give a free claim.
{
  const tune = JSON.parse(readFileSync(path.join(root, 'prototypes/steroids-alpha/tune.json'), 'utf8'));
  // The same quote the Worker route uses (server/src/index.ts).
  const quoteFor = (id) => (owned) => {
    const u = B.unlockById(id);
    if (!u) return null;
    if (B.effectiveOwned(owned).has(u.id)) return 'owned';
    const legacy = u.slot === 'palette' ? B.unclaimedLegacy(owned) : null;
    if (legacy) return { price: 0, grant: B.claimMarker(legacy) };
    const price = B.unlockPrice(u, tune);
    return price === null ? null : { price };
  };
  const db = d1();
  const a = await B.createAccount(db);
  await B.creditExtraction(db, a.secret, 9000, 'r1');
  for (const price of [800, undefined]) {
    assert.equal((await B.buyUnlock(db,a.secret,'flame.prismatic',quoteFor('flame.prismatic'),price)).error,'not for sale');
  }
  const pal = tune.unlockPrices.palette;
  assert.deepEqual(await B.buyUnlock(db, a.secret, 'palette.1', quoteFor('palette.1'),pal-1), {ok:false,error:'price changed'}, 'stale displayed price cannot debit credits');
  assert.deepEqual(await B.buyUnlock(db, a.secret, 'palette.1', quoteFor('palette.1'),pal), { ok: true, balance: 9000 - pal, unlocks: ['palette.1'] }, 'palette bought at the server price');
  assert.deepEqual(await B.buyUnlock(db, a.secret, 'palette.1', quoteFor('palette.1')), { ok: false, error: 'owned', balance: 9000 - pal }, 'cannot buy twice');
  assert.equal((await B.buyUnlock(db, a.secret, 'ship.interceptor', quoteFor('ship.interceptor'))).balance, 9000 - pal - tune.unlockPrices.ship, 'interceptor bought');
  assert.equal((await B.buyUnlock(db, a.secret, 'tint.gold', quoteFor('tint.gold'))).error, 'not for sale', 'tints no longer sold');
  assert.equal((await B.buyUnlock(db, a.secret, 'palette.0', quoteFor('palette.0'))).error, 'owned', 'default palette is free and owned');
  assert.equal((await B.buyUnlock(db, a.secret, 'ship.sparrow', quoteFor('ship.sparrow'))).error, 'owned', 'starter ship is owned');
  const poor = await B.createAccount(db);
  assert.equal((await B.buyUnlock(db, poor.secret, 'palette.2', quoteFor('palette.2'))).error, 'not enough credits', 'needs the credits');
  assert.equal((await B.buyUnlock(db, B.newSecret(), 'palette.2', quoteFor('palette.2'))).error, 'unknown account');
  assert.equal((await B.buyUnlock(db, a.secret, 'free.everything', quoteFor('free.everything'))).error, 'not for sale');
  // Every item for sale is priced; nothing sold is a stat.
  for (const u of B.UNLOCKS) if (!u.free && !u.legacy && !u.crystalPrice) assert(B.unlockPrice(u, tune) > 0, `${u.id} priced`);
  assert(B.UNLOCKS.every((u) => ['ship', 'palette', 'tint', 'flame', 'shield', 'killfx', 'badge', 'tag', 'evolution', 'qol'].includes(u.slot)), 'cosmetic, ship-choice, evolution-loadout and QoL slots only');

  // Legacy tints: crimson owners own the crimson palette; a gold owner claims any one palette free, once.
  const t = await B.createAccount(db);
  const tid = await B.accountFor(db, t.secret);
  for (const id of ['tint.crimson', 'tint.gold']) db.raw.prepare('INSERT INTO unlocks (account_id, unlock_id, created_at) VALUES (?, ?, 0)').run(tid, id);
  assert.equal((await B.buyUnlock(db, t.secret, 'palette.2', quoteFor('palette.2'))).error, 'owned', 'crimson tint gives the crimson palette');
  const claim = await B.buyUnlock(db, t.secret, 'palette.3', quoteFor('palette.3'));
  assert(claim.ok && claim.balance === 0 && claim.unlocks.includes('claimed.tint.gold'), 'gold tint: one palette free');
  assert.equal((await B.buyUnlock(db, t.secret, 'palette.1', quoteFor('palette.1'))).error, 'not enough credits', 'the claim is used up');
  assert.deepEqual(B.cleanLook({ palette: 'palette.2', tint: 'tint.crimson' }, ['tint.crimson']), { palette: 'palette.2' }, 'tints are not worn; their palette is');

  // cleanLook keeps owned, slot-matching items only.
  assert.deepEqual(B.cleanLook({ ship: 'ship.interceptor', palette: 'palette.1', flame: 'flame.red', badge: 'palette.1', qol: 'runlog' }, ['palette.1', 'runlog']), { palette: 'palette.1' }, 'unowned interceptor and flame dropped');
  assert.deepEqual(B.cleanLook({ ship: 'ship.sparrow', palette: 'palette.0' }, []), { ship: 'ship.sparrow', palette: 'palette.0' }, 'free items always allowed');
  assert.deepEqual(B.cleanLook('nonsense', ['palette.1']), {});

  // The room shows a pilot's look once the bank confirms ownership, and an owned Interceptor
  // replaces the starter right after drop-in.
  class Sock extends EventTarget { sent = []; closed = 0; send(v) { this.sent.push(v); } close(c) { this.closed = c; } }
  const owned = async (secret) => { const id = await B.accountFor(db, secret); return id ? B.ownedUnlocks(db, id) : null; };
  const room = new B.Room(1, () => {}, undefined, owned);
  room.setBots(false);
  const sock = new Sock();
  room.join(sock, 'Shiny');
  room.stop();
  const [p] = [...room.players.values()];
  room.onMessage(p, JSON.stringify({ type: 'auth', secret: a.secret, look: { ship: 'ship.interceptor', palette: 'palette.1', flame: 'flame.red' } }));
  for (let i = 0; i < 20 && !p.look.palette; i++) await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(p.look, { ship: 'ship.interceptor', palette: 'palette.1' }, 'owned ship and palette worn, unowned flame dropped');
  assert.equal(p.ship.chassis, 1, 'interceptor flies');
  const roster = sock.sent.filter((m) => typeof m === 'string').map((m) => JSON.parse(m)).filter((m) => m.type === 'roster').pop();
  assert.deepEqual(roster.players.find((x) => x.id === p.id).look, { ship: 'ship.interceptor', palette: 'palette.1' }, 'everyone hears the look');
  // Without the unlock: still the starter.
  const room2 = new B.Room(1, () => {}, undefined, owned);
  room2.setBots(false);
  room2.join(new Sock(), 'Poor');
  room2.stop();
  const [p2] = [...room2.players.values()];
  room2.onMessage(p2, JSON.stringify({ type: 'auth', secret: poor.secret, look: { ship: 'ship.interceptor' } }));
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(p2.ship.chassis, 3, 'no interceptor without the unlock');
  const room3=new B.Room(1,()=>{},undefined,owned);room3.setBots(false);room3.join(new Sock(),'LockedFalcon');room3.stop();
  const [p3]=room3.players.values();room3.onMessage(p3,JSON.stringify({type:'auth',secret:poor.secret,look:{ship:'ship.scrappy'}}));
  await new Promise(r=>setTimeout(r,30));assert.equal(p3.ship.chassis,3,'forged locked Falcon stays Sparrow');
  await B.creditExtraction(db,a.secret,tune.unlockPrices.ship,'falcon-fixture-funds');
  const before=await B.balanceOf(db,await B.accountFor(db,a.secret));
  const bought=await B.buyUnlock(db,a.secret,'ship.scrappy',quoteFor('ship.scrappy'));assert.equal(bought.ok,true);assert.equal(bought.balance,before-tune.unlockPrices.ship,'Falcon sidegrade charges existing ship price');
  assert.equal((await B.buyUnlock(db,a.secret,'ship.scrappy',quoteFor('ship.scrappy'))).error,'owned','Falcon cannot be purchased twice');
  const room4=new B.Room(1,()=>{},undefined,owned);room4.setBots(false);room4.join(new Sock(),'Falcon');room4.stop();
  const [p4]=room4.players.values();room4.onMessage(p4,JSON.stringify({type:'auth',secret:a.secret,look:{ship:'ship.scrappy'}}));
  for(let i=0;i<30&&p4.ship.chassis===3;i++)await new Promise(r=>setTimeout(r,5));assert.equal(p4.ship.chassis,0,'owned stable Falcon ID selects original chassis');
  assert.equal(B.selectedFighter({ship:'ship.scrappy'},[]).id,'ship.sparrow','stale or unowned saved ship resolves to starter');

}

// Room bots (owner, 15 November 2026): they stay when the only player is destroyed, so a respawn finds
// them, and leave when the planet has been empty for bots.lingerSeconds or a player disconnects.
{
  const tune = JSON.parse(readFileSync(path.join(root, 'prototypes/steroids-alpha/tune.json'), 'utf8'));
  class Sock extends EventTarget { sent = []; closed = 0; reason = ''; send(v) { this.sent.push(v); } close(c, r = '') { this.closed = c; this.reason = r; this.dispatchEvent(new Event('close')); } }
  const room = new B.Room(undefined, () => {}); // ships take damage here (no test shipHp)
  room.setBots(true);
  room.join(new Sock(), 'Solo');
  room.stop();
  for (let i = 0; i < 30 && room.bots.size < tune.bots.count; i++) room.step();
  assert.equal(room.bots.size, tune.bots.count, 'bots join the player');
  // Destroy a player inside the next step (after the world steps, before the room reads its events).
  const destroy = (pl) => {
    const step = room.world.step.bind(room.world);
    room.world.step = () => { step(); pl.ship.arrival = 0; pl.ship.shield = 0; room.world.damageShip(pl.id, pl.ship, 1e6, 0, pl.ship.x, pl.ship.y); room.world.step = step; };
    room.step();
  };
  const [p] = [...room.players.values()];
  destroy(p);
  assert.equal(room.players.size, 0, 'the destroyed player has left');
  assert.equal(room.bots.size, tune.bots.count, 'bots stay after the only player is destroyed');
  for (let i = 0; i < 5 * tune.net.tickHz; i++) room.step();
  assert.equal(room.bots.size, tune.bots.count, 'still there a few seconds later');
  room.join(new Sock(), 'Back');
  room.stop();
  const [q] = [...room.players.values()];
  assert.ok(q, 'respawn joined');
  // This interval checks bot presence with a living pilot, not random combat survival.
  // Use the world's existing test switch only here; explicit deaths below still take damage.
  room.world.invulnerable = true;
  for (let i = 0; i < (tune.bots.lingerSeconds + 2) * tune.net.tickHz; i++) room.step();
  room.world.invulnerable = false;
  assert.ok(room.players.has(q.id), 'pilot stays alive for the presence check');
  assert.equal(room.bots.size, tune.bots.count, 'a respawn keeps them for as long as it stays');
  // The respawned player's connection drops: the ship (and the bots) stay for the reconnect grace.
  const token = q.resume;
  q.ws.close(1006);
  room.step();
  assert(room.players.has(q.id) && q.awayUntil > 0, 'a dropped pilot keeps the ship');
  assert.equal(room.bots.size, tune.bots.count, 'bots stay while the pilot may come back');
  // Back within the grace: same ship, same id, new socket, told its resume token again.
  const back = new Sock();
  room.join(back, 'Back', token);
  room.stop();
  assert.equal(q.ws, back, 'resumed onto the new socket');
  assert.equal(q.awayUntil, -1, 'no longer away');
  assert(back.sent.some((m) => typeof m === 'string' && JSON.parse(m).type === 'resume' && JSON.parse(m).token === token), 'resume token sent again');
  // An unknown token (ship lost, or the server restarted) is refused with RESUME_LOST.
  const stale = new Sock();
  room.join(stale, 'Stale', 'not-a-token');
  assert.equal(stale.closed, B.CLOSE.RESUME_LOST, 'unknown resume token: ship lost');
  assert.equal(stale.reason, B.SERVER_RESTARTED, 'a token from another room instance: the server restarted');
  const lost = new Sock();
  room.join(lost, 'Lost', `${token.split('.')[0]}.not-a-ship`);
  assert.equal(lost.closed, B.CLOSE.RESUME_LOST, 'this instance, ship gone: RESUME_LOST');
  assert.equal(lost.reason, 'ship lost', 'and the reason says the ship was lost');
  // Dropped and never back: the ship goes when the grace runs out, and the bots with it.
  q.ws.close(1006);
  room.world.invulnerable = true;
  for (let i = 0; i < tune.net.reconnectGraceSeconds * tune.net.tickHz + 2 && room.players.size; i++) room.step();
  room.world.invulnerable = false;
  assert.equal(room.players.size, 0, 'the ship is lost after the grace');
  assert.equal(room.bots.size, 0, 'and the bots leave with the last player');
  // Destroyed and never back: they go when the linger runs out.
  room.join(new Sock(), 'Gone');
  room.stop();
  for (let i = 0; i < 30 && room.bots.size < tune.bots.count; i++) room.step();
  const [r] = [...room.players.values()];
  destroy(r);
  assert.equal(room.bots.size, tune.bots.count, 'bots linger again');
  for (let i = 0; i < tune.bots.lingerSeconds * tune.net.tickHz + 2 && room.bots.size; i++) room.step();
  assert.equal(room.bots.size, 0, 'and leave when the linger runs out');
  room.stop();
}

// Clan home planet room (owner, Clan planets v0): members drop in by the pads, others at the gate;
// docking unloads salvage into the treasury, which the room reports and hands to storage.
{
  const tune = JSON.parse(readFileSync(path.join(root, 'prototypes/steroids-alpha/tune.json'), 'utf8'));
  class Sock extends EventTarget { sent = []; closed = 0; send(v) { this.sent.push(v); } close(c) { this.closed = c; } }
  const room = new B.Room(undefined, () => {});
  room.setBots(false);
  room.setPlanet('crimson');
  room.setTreasury(100);
  const saved = [];
  room.onTreasury = (t) => saved.push(t);
  const ms = new Sock();
  const xs = new Sock();
  room.join(ms, 'Member', null, '1');
  room.join(xs, 'Raider', null, '2');
  room.stop();
  const [m, x] = [...room.players.values()];
  const L = room.world.layout;
  const d = (p, q) => Math.hypot(((p.x - q.x + tune.world.width * 1.5) % tune.world.width) - tune.world.width / 2, ((p.y - q.y + tune.world.height * 1.5) % tune.world.height) - tune.world.height / 2);
  assert(d(m.ship, L.treasury) <= tune.base.padRing + 1, 'a member drops in by the pads');
  assert(d(x.ship, L.gate) <= 121, 'a non-member arrives at the gate');
  assert.equal(m.clan, 1);
  assert.equal(x.clan, 2);
  const frames = (s) => s.sent.filter((v) => typeof v === 'string').map((v) => JSON.parse(v));
  assert(frames(ms).some((f) => f.type === 'treasury' && f.total === 100), 'joiners hear the treasury');
  // Dock the member on a pad with salvage aboard.
  Object.assign(m.ship, { x: L.pads[0].x, y: L.pads[0].y, speed: 0, fuel: 42 });
  m.started = true; m.ship.arrival = 0; // Post-arrival gameplay fixture.

  room.step();
  assert.equal(room.treasury, 142, 'docking unloads salvage into the treasury');
  assert.deepEqual(saved, [142], 'and the new total goes to storage');
  assert(frames(ms).some((f) => f.type === 'deposited' && f.amount === 42), 'the pilot hears the deposit');
  assert(frames(xs).some((f) => f.type === 'treasury' && f.total === 142), 'everyone hears the new total');
  const roster = frames(ms).filter((f) => f.type === 'roster').pop();
  assert(roster.players.some((r) => r.clan === 1) && roster.players.some((r) => r.clan === 2), 'roster carries clans');
  // A made-up clan id is ignored.
  const odd = new Sock();
  room.join(odd, 'Odd', null, '9');
  room.stop();
  assert.equal([...room.players.values()].find((p) => p.name === 'Odd').clan, 0, 'unknown clan ids count as no clan');
}

console.log('Steroids-Alpha bank: codes, hashed accounts, idempotent capped credits, recovery, room auth, banking on extraction, unlock purchases, palettes from tints, ship choice, owned looks, lingering bots, reconnect grace and clan home rooms all pass.');

// Permanent evolution purchases and authoritative pre-mission equipment, owner18 Nov2026.
{
 const tune=JSON.parse(readFileSync(path.join(root,'prototypes/steroids-alpha/tune.json'),'utf8')),db=d1(),acct=await B.createAccount(db);
 assert.equal(B.unlockPrice(B.unlockById('flame.prismatic'),tune),null);
 assert.deepEqual(B.cleanLook({flame:'flame.prismatic'},[]),{});
 assert.deepEqual(B.cleanLook({flame:'flame.prismatic'},['flame.prismatic']),{flame:'flame.prismatic'});
 const quote=id=>owned=>{const u=B.unlockById(id);return B.effectiveOwned(owned).has(id)?'owned':u?{price:B.unlockPrice(u,tune)}:null;};
 assert.equal(B.unlockPrice(B.unlockById('evolution.battlecruiser'),tune),4500);assert.equal(B.unlockPrice(B.unlockById('evolution.missile-cruiser'),tune),4500);
 assert(!B.effectiveOwned([]).has('evolution.battlecruiser'));assert.deepEqual(B.cleanLook({evolution:'evolution.missile-cruiser'},[]),{});
 assert.equal((await B.buyUnlock(db,acct.secret,'evolution.battlecruiser',quote('evolution.battlecruiser'))).error,'not enough credits');
 await B.creditExtraction(db,acct.secret,tune.unlockPrices.evolution-1,'evo-credit-short');
 assert.equal((await B.buyUnlock(db,acct.secret,'evolution.battlecruiser',quote('evolution.battlecruiser'))).error,'not enough credits');
 await B.creditExtraction(db,acct.secret,tune.unlockPrices.evolution+1,'evo-credit');
 const first=await B.buyUnlock(db,acct.secret,'evolution.battlecruiser',quote('evolution.battlecruiser'));assert(first.ok);assert.equal(first.balance,tune.unlockPrices.evolution);
 const duplicate=await B.buyUnlock(db,acct.secret,'evolution.battlecruiser',quote('evolution.battlecruiser'));assert.equal(duplicate.error,'owned');
 const second=await B.buyUnlock(db,acct.secret,'evolution.missile-cruiser',quote('evolution.missile-cruiser'));assert(second.ok);assert.equal(second.balance,0);
 assert.deepEqual(B.cleanLook({evolution:'evolution.missile-cruiser'},second.unlocks),{evolution:'evolution.missile-cruiser'});
 class Sock extends EventTarget{sent=[];closed=0;send(v){this.sent.push(v);}close(c){this.closed=c;}}
 const flush=()=>new Promise(r=>setImmediate(r));
 async function player(owned,look,late=false){const room=new B.Room(undefined,()=>{},undefined,async()=>owned);room.setBots(false);const ws=new Sock();room.join(ws,'Loadout');room.stop();const p=[...room.players.values()][0];if(late===true)room.onMessage(p,B.encodePing(0));if(late==='silent')room.world.tick+=4*tune.net.tickHz;room.onMessage(p,JSON.stringify({type:'auth',secret:acct.secret,look}));await flush();Object.assign(p.ship,{hp:500,hullMax:500,arrival:0,damageTier:4,turrets:2,missileTier:4,mineTier:2});return{room,p,ws};}
 // Run levels (owner, 19-20 November 2026): every owned evolution becomes a level card once its
 // requirements are met; a BUY carries the card and the pick count it answers; evolving costs nothing.
 const cardsOf=ws=>ws.sent.filter(m=>typeof m==='string').map(m=>JSON.parse(m)).filter(m=>m.type==='cards').pop();
 async function pick(fixture,card,picks=fixture.p.ship.picks){const{room,p}=fixture;room.onMessage(p,B.encodeBuy(card,picks));await p.reading;room.step();}
 async function ready(owned){const f=await player(owned,{});Object.assign(f.p.ship,{xp:1000,picks:6});f.room.step();return f;}
 {const f=await ready([]);assert(!cardsOf(f.ws).cards.some(c=>c>=10),'no evolution card without owning one');await pick(f,11);assert.equal(f.p.ship.chassis,3,'an unowned evolution cannot be picked');f.room.stop();}
 {const f=await ready(second.unlocks);const c=cardsOf(f.ws);assert(c.cards.includes(10)&&c.cards.includes(11),'both owned evolutions are guaranteed cards');assert.equal(c.picks,6);
  await pick(f,11,5);assert.equal(f.p.ship.chassis,3,'a stale pick count is ignored');
  await pick(f,11);assert.equal(f.p.ship.chassis,4);assert.equal(f.p.ship.hullMax,500,'evolving costs no minerals');assert.equal(f.p.ship.picks,7);
  await pick(f,10);assert.equal(f.p.ship.chassis,4,'one evolution per run');
  const replacement=new Sock();assert(f.room.join(replacement,'Resumed',f.p.resume));f.room.stop();assert.equal(f.p.ship.chassis,4,'resume keeps the evolved ship');
  f.room.onMessage(f.p,JSON.stringify({type:'auth',secret:acct.secret,look:{}}));assert.equal(replacement.closed,B.CLOSE.BAD_PROTOCOL,'a second auth is refused');f.room.stop();}
 console.log('PASS evolution unlocks: 4500 credits each, permanent/insufficient/idempotent purchases, owned clean look, owned evolutions offered as level cards, stale/unowned/second picks refused, free evolving and resume kept.');
}
