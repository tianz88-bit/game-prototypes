import { netstatsRoute } from './netstats';
import { arenaResultsRoute, errorsRoute, saveArenaResult } from './reports';
import { feedbackRoute } from './feedback';
import { authorizePublisher, readBounded } from './configAuth';
import { parseRecord } from '../../sim/liveConfig';
import {adminResponse} from './admin';
import type {AdminEnv} from './adminAuth';
export { PlanetConfig } from './configStore';
// Steroids-Alpha server: a Worker that routes /ws/<planet> to that planet's room.
// v1 runs one room per planet; the matchmaker (more rooms when full) comes later.
import { PROTOCOL_VERSION } from '../../sim/protocol';
import { storeChatReport } from './chatReports';
import { ARENA, PLANETS, isPlanetId } from '../../sim/planets';

/** Arena rooms: one lobby, and one room per match named by a random match id. */
const ARENA_LOBBY = 'arena-lobby';
const MATCH_ID = /^[a-z0-9]{12}$/;
const arenaRoom = (match: string): string => `arena-${match}`;
import { Room, acceptBinary } from './room';
import { ArenaLobby } from './arenaLobby';
import type { ArenaSeat } from './arenaLobby';
import { accountFor, balanceOf, crystalsOf, buyUnlock, createAccount, creditExtraction, ownedUnlocks, recoverAccount } from './bank';
import { claimMarker, effectiveOwned, unclaimedLegacy, unlockById, unlockPrice } from '../../sim/unlocks';
import { TUNE } from '../../sim/tune';
import type { D1Like } from './bank';
import type { CfSocket } from './room';

// The few Cloudflare runtime types used here, declared locally so the repo does
// not need @cloudflare/workers-types. Module-scoped to avoid clashing with other Workers' declarations.
declare const WebSocketPair: { new (): { 0: CfSocket; 1: CfSocket } };

interface RoomStub {
  fetch(request: Request): Promise<Response>;
}

interface RoomNamespace {
  idFromName(name: string): unknown;
  get(id: unknown, options?: { locationHint?: string }): RoomStub;
}

/**
 * Room placement (owner, 28 November 2026): players are in Singapore for now, so every planet room
 * runs in Asia-Pacific. A Durable Object stays where it was first created, so the rooms take a new
 * name to move; the old ':1' rooms only hand over their clan treasury (see PlanetRoom).
 */
const ROOM_REGION = 'apac';
const ROOM_SUFFIX = 'sg';
const LEGACY_SUFFIX = '1';
function roomStub(env: Env, planet: string): RoomStub {
  return env.PLANET_ROOMS.get(env.PLANET_ROOMS.idFromName(`${planet}:${ROOM_SUFFIX}`), { locationHint: ROOM_REGION });
}

interface Env extends AdminEnv {
  PLANET_ROOMS: RoomNamespace;
  PLANET_CONFIG: RoomNamespace;
  /** Testing only (a `--var` on `wrangler dev`): when set, ships take no damage, so the browser check can fly freely. Unset in production. */
  TEST_SHIP_HP?: string;
  /** The bank: D1 database steroids-alpha-stash (migrations in server/migrations). */
  STASH?: D1Like;
}

/** The game page runs on another origin (itch.io); accounts use a bearer secret, never cookies. */
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Cache-Control': 'no-store' };
const json = (body: unknown, status = 200): Response => Response.json(body, { status, headers: CORS });

/**
 * Accounts (BRIEF.md Bank and unlocks):
 *   POST /account          -> { secret, recovery, balance }  a new anonymous account
 *   GET  /account          -> { balance, unlocks }           Authorization: Bearer <secret>
 *   POST /account/buy      -> { ok, balance, unlocks }       body { unlock }; price from the server's catalogue
 *   POST /account/recover  -> { secret, recovery, balance }  body { code }; the old secret stops working
 */
async function accountRoute(request: Request, env: Env, path: string): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const db = env.STASH;
  if (!db) return json({ error: 'bank unavailable' }, 503);
  try {
    if (path === '/account' && request.method === 'POST') return json(await createAccount(db));
    if (path === '/account' && request.method === 'GET') {
      const secret = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
      const account = await accountFor(db, secret);
      return account ? json({ balance: await balanceOf(db, account), crystals: await crystalsOf(db,account), unlocks: await ownedUnlocks(db, account) }) : json({ error: 'unknown account' }, 401);
    }
    if (path === '/account/buy' && request.method === 'POST') {
      const secret = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
      const body = (await readBounded(request, 1024)) as { unlock?: unknown; expectedPrice?: unknown; currency?: unknown };
      const u = unlockById(body?.unlock);
      // Price from the server's catalogue. Palettes converted from tints count as owned; a gold or ice
      // tint may be exchanged for any one palette free.
      const r = await buyUnlock(db, secret, u?.id, (owned) => {
        if (!u) return null;
        if (effectiveOwned(owned).has(u.id)) return 'owned';
        if (u.crystalPrice !== undefined) return {price:u.crystalPrice,currency:'crystals'};
        const legacy = u.slot === 'palette' ? unclaimedLegacy(owned) : null;
        if (legacy) return { price: 0, grant: claimMarker(legacy) };
        const price = unlockPrice(u, TUNE, owned);
        return price === null ? null : { price };
      }, body.expectedPrice, body.currency);
      return json(r, r.ok ? 200 : r.error === 'unknown account' ? 401 : 409);
    }
    if (path === '/account/recover' && request.method === 'POST') {
      const body = (await readBounded(request, 1024)) as { code?: unknown };
      const r = await recoverAccount(db, body?.code);
      return r ? json(r) : json({ error: 'code not found' }, 404);
    }
  } catch {
    return json({ error: 'bank unavailable' }, 503);
  }
  return json({ error: 'not found' }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if(url.pathname==='/manage'||url.pathname.startsWith('/manage/'))return adminResponse(request,env);

    if (url.pathname === '/config' && request.method==='GET') {
      const r=await env.PLANET_CONFIG.get(env.PLANET_CONFIG.idFromName('active')).fetch(new Request('https://internal/config'));
      return new Response(r.body,{status:r.status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','Access-Control-Allow-Origin':'*'}});
    }
    if (url.pathname === '/admin/config' && request.method==='POST') {
      let actor;try{actor=await authorizePublisher(request.headers.get('Authorization'));}catch{return Response.json({error:'Publisher authentication failed'},{status:401});}
      if(!request.headers.get('Content-Type')?.startsWith('application/json'))return new Response('JSON required',{status:415});
      try{const body=await readBounded(request) as {expectedVersion:string;data:unknown};
        return env.PLANET_CONFIG.get(env.PLANET_CONFIG.idFromName('active')).fetch(new Request('https://internal/config',{method:'POST',body:JSON.stringify({...body,actor})}));
      }catch(e){return Response.json({error:(e as Error).message},{status:400});}
    }
    // Pilots on each planet, for the planet select screen.
    if (url.pathname === '/planets' && request.method === 'GET') {
      const counts: Record<string, number> = {};
      // Warzone round state for the stellar map (owner, 17 November 2026).
      const status: Record<string, { phase: string; left: number }> = {};
      // Which Cloudflare data centre each room runs in, so placement can be checked from outside.
      const colos: Record<string, string> = {};
      await Promise.all(
        PLANETS.map(async (p) => {
          try {
            if (p.id === ARENA) {
              // The Arena's count is the pilots waiting in its lobby.
              const r = await roomStub(env, ARENA_LOBBY).fetch(new Request('https://internal/arena/count'));
              counts[p.id] = ((await r.json()) as { players: number }).players;
              return;
            }
            const r = await roomStub(env, p.id).fetch(new Request(`https://internal/count?planet=${p.id}`));
            const j = (await r.json()) as { players: number; siege?: { phase: string; left: number } | null; colo?: string };
            counts[p.id] = j.players;
            if (j.colo) colos[p.id] = j.colo;
            if (j.siege) status[p.id] = j.siege;
          } catch {
            counts[p.id] = -1;
          }
        }),
      );
      return Response.json({ planets: counts, status, colos }, { headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
    }
    if (url.pathname === '/account' || url.pathname === '/account/recover' || url.pathname === '/account/buy') return accountRoute(request, env, url.pathname);
    if (url.pathname === '/netstats') return netstatsRoute(request, env.STASH, PLANETS.map((p) => p.id));
    if (url.pathname === '/errors') return errorsRoute(request, env.STASH);
    if (url.pathname === '/feedback') return feedbackRoute(request, env.STASH);
    if (url.pathname === '/arena/results') return arenaResultsRoute(request, env.STASH);
    if (url.pathname === '/health') {
      return Response.json({ ok: true, service: 'steroids-alpha-server', protocol: PROTOCOL_VERSION }, { headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
    }

    const arenaLobby = url.pathname === '/arena/lobby';
    const planet = arenaLobby ? ARENA : url.pathname.match(/^\/ws\/([a-z]+)$/)?.[1];
    if (!isPlanetId(planet)) return new Response('Not found', { status: 404 });
    if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket upgrade', { status: 426 });
    }
    if (url.searchParams.get('v') !== String(PROTOCOL_VERSION)) {
      return new Response('Client out of date, reload the page', { status: 409 });
    }
    // Arena: the lobby, or a match room by its id (seat tickets are checked by the room).
    if (arenaLobby) return roomStub(env, ARENA_LOBBY).fetch(request);
    if (planet === ARENA) {
      const match = url.searchParams.get('match') ?? '';
      if (!MATCH_ID.test(match)) return new Response('Not found', { status: 404 });
      return roomStub(env, arenaRoom(match)).fetch(request);
    }
    return roomStub(env, planet).fetch(request);
  },
};

/** Durable Object: one per running planet room. */
export class PlanetRoom {
  private room: Room;
  private refreshAt=0;
  private refreshing:Promise<void>|null=null;
  private async refreshConfig():Promise<void>{
    if(this.refreshing)return this.refreshing;if(Date.now()<this.refreshAt)return;this.refreshAt=Date.now()+15000;
    this.refreshing=(async()=>{try{const r=await this.env.PLANET_CONFIG.get(this.env.PLANET_CONFIG.idFromName('active')).fetch(new Request('https://internal/config'));if(r.ok)this.room.applyConfig(parseRecord(await r.json()));}catch{/* Keep last known-good settings on temporary failure. */}})().finally(()=>{this.refreshing=null;});return this.refreshing;
  }

  private loaded = false;
  private planetId = '';
  private coloName: string | null = null;
  /** The data centre this room runs in (Cloudflare's trace answers from where the request leaves). */
  private async colo(): Promise<string> {
    if (this.coloName !== null) return this.coloName;
    try {
      const text = await (await fetch('https://www.cloudflare.com/cdn-cgi/trace')).text();
      this.coloName = /^colo=(\w+)$/m.exec(text)?.[1] ?? '';
    } catch { this.coloName = ''; }
    return this.coloName;
  }
  constructor(private state: { storage: { get<T>(key: string): Promise<T | undefined>; put(key: string, value: unknown): Promise<void> } }, private env: Env) {
    const hp = Number(env.TEST_SHIP_HP);
    const db = env.STASH;
    this.room = new Room(Number.isFinite(hp) && hp > 0 ? hp : undefined,()=>void this.refreshConfig(), db ? (secret, amount, runId) => creditExtraction(db, secret, amount, runId) : undefined, db ? async (secret) => { const a = await accountFor(db, secret); return a ? ownedUnlocks(db, a) : null; } : undefined);
    // Chat reports (owner, 18 December 2026) go to D1 for the owner page /manage/chat.
    if (db) this.room.onReport = (r) => { storeChatReport(db, r).catch(() => { /* a lost report is not worth a crash */ }); };
  }

  /** The Arena lobby, when this object is it (created by its first visitor). */
  private lobby: ArenaLobby | null = null;
  private arenaLobby(): ArenaLobby {
    return (this.lobby ??= new ArenaLobby(async (seats: ArenaSeat[], bots: boolean) => {
      const match = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
      const r = await roomStub(this.env, arenaRoom(match)).fetch(new Request('https://internal/arena/setup', { method: 'POST', body: JSON.stringify({ match, seats, bots }) }));
      return r.ok ? match : null;
    }));
  }

  async fetch(request: Request): Promise<Response> {
    await this.refreshConfig();
    const path0 = new URL(request.url).pathname;
    if (path0 === '/arena/count') return Response.json({ players: this.lobby?.count ?? 0 });
    if (path0 === '/arena/setup' && request.method === 'POST') {
      // A new match room: seats from the lobby (an internal call; the public Worker never routes here).
      const body = (await request.json()) as { match?: unknown; seats?: unknown; bots?: unknown };
      const seats = Array.isArray(body.seats) ? (body.seats as ArenaSeat[]).slice(0, 2 * TUNE.arena.teamSize) : [];
      this.room.setBots(false);
      const db = this.env.STASH;
      // Every finished match is kept for the lobby's recent results and tonight's leaderboard.
      if (db) this.room.onArenaResult = (r) => { void saveArenaResult(db, r).catch(() => {}); };
      return this.room.setupArena(String(body.match ?? ''), seats, body.bots === true) ? Response.json({ ok: true }) : Response.json({ ok: false }, { status: 409 });
    }
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      // The planet list asks every room; a room that has not served a pilot yet learns its planet here.
      const asked = PLANETS.find((p) => p.id === new URL(request.url).searchParams.get('planet'));
      const path = new URL(request.url).pathname;
      // A retired ':1' room hands its clan treasury to its Singapore successor once.
      if (path === '/treasury') return Response.json({ treasury: (await this.state.storage.get<number>('treasury')) ?? 0 });
      if (asked) {
        this.room.setBots(asked.bots);
        this.room.setPlanet(asked.id);
        this.planetId = asked.id;
      }
      return Response.json({ players: this.room.playerCount, siege: this.room.siegeStatus(), colo: await this.colo() });
    }
    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    acceptBinary(server);
    const url = new URL(request.url);
    if (url.pathname === '/arena/lobby') {
      this.arenaLobby().join(server, url.searchParams.get('name'), url.searchParams.get('clan'));
      return new Response(null, { status: 101, webSocket: client } as ResponseInit);
    }
    if (url.pathname === `/ws/${ARENA}`) {
      // Only a match room set up by the lobby seats pilots; anything else is refused.
      if (!this.room.isArena) server.close(4011, 'no seat in this match');
      else this.room.join(server, url.searchParams.get('name'), url.searchParams.get('resume'), url.searchParams.get('clan'), url.searchParams.get('ticket'));
      return new Response(null, { status: 101, webSocket: client } as ResponseInit);
    }
    // The planet this room serves (from /ws/<planet>): Planet A has bots, Planet B does not.
    const planet = PLANETS.find((p) => url.pathname === `/ws/${p.id}`);
    if (planet) {
      this.room.setBots(planet.bots);
      this.room.setPlanet(planet.id);
    }
    // Clan home planets keep their treasury across restarts (Durable Object storage).
    if (!this.loaded) {
      this.loaded = true;
      let treasury = await this.state.storage.get<number>('treasury');
      if (treasury === undefined && planet) {
        // First start of a moved room: take over the old room's treasury, then keep it here.
        try {
          const r = await this.env.PLANET_ROOMS.get(this.env.PLANET_ROOMS.idFromName(`${planet.id}:${LEGACY_SUFFIX}`)).fetch(new Request('https://internal/treasury'));
          treasury = Number(((await r.json()) as { treasury?: number }).treasury) || 0;
        } catch { treasury = 0; }
        await this.state.storage.put('treasury', treasury);
      }
      this.room.setTreasury(treasury ?? 0);
      this.room.onTreasury = (total) => void this.state.storage.put('treasury', total);
    }
    this.room.join(server, url.searchParams.get('name'), url.searchParams.get('resume'), url.searchParams.get('clan'));
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }
}
