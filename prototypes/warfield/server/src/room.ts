// One multiplayer room: a World ticking at TUNE.net.tickHz while anyone is connected. The player
// who creates the room picks whether bots fill the seats humans do not take (`?bots=1`) or the room
// is humans only (`?bots=0`); later joiners get the room as it was set up. The round in progress
// lives in memory; the room's campaign and bots setting are stored in Durable Object storage. When
// the last human leaves, the war pauses and an alarm fires 30 s later: if nobody came back, the room
// deletes its storage and drops the war, so the next use of that code starts a new room.
import { MAX_HUMANS, PROTOCOL_VERSION, compactEvents, encodeSnapshot, parseChoice, parseInput } from '../../sim/protocol';
import { TUNE } from '../../sim/tune';
import { World } from '../../sim/world';
import { parseCampaign, type Campaign } from '../../sim/campaign';

/** A Cloudflare server-side socket (accepted here, not hibernated: the war ticks continuously). */
interface CfSocket extends WebSocket { accept(): void }
declare const WebSocketPair: { new (): { 0: CfSocket; 1: CfSocket } };

interface Conn { ws: CfSocket; player: number }
interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  deleteAll(): Promise<void>;
  setAlarm(at: number): Promise<void>;
  deleteAlarm(): Promise<void>;
}

/** How long an empty room waits for a human before it shuts itself down (owner, 6 Dec 2026). */
export const EMPTY_ROOM_MS = 30_000;

export class WarRoom {
  private world: World | null = null;
  private conns = new Set<Conn>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private round = 0;
  private readonly snapEvery = Math.max(1, Math.round(TUNE.net.tickHz / TUNE.net.snapshotHz));

  private campaign: Campaign | null = null;
  /** Bots fill empty seats; null until the room is created. */
  private bots: boolean | null = null;

  /** TEST_TICKETS: testing only (a `--var` on `wrangler dev`), short rounds so a round end can be checked. Unset in production. */
  constructor(private state: { storage: Storage }, env: { TEST_TICKETS?: string }) {
    const t = Number(env.TEST_TICKETS);
    if (Number.isFinite(t) && t > 0) TUNE.round.tickets = t;
  }

  private async load(): Promise<void> {
    if (this.campaign) return;
    this.campaign = parseCampaign(await this.state.storage.get<Campaign>('campaign'));
    const b = await this.state.storage.get<boolean>('bots');
    this.bots = typeof b === 'boolean' ? b : null;
  }

  /** The empty-room alarm: shut the room down unless a human came back. */
  async alarm(): Promise<void> {
    if (this.conns.size) return;
    this.stop();
    this.world = null;
    this.campaign = null;
    this.bots = null;
    await this.state.storage.deleteAll();
  }

  private war(): World {
    if (!this.world) {
      const w = new World((Date.now() & 0x7fffffff) >>> 0, this.campaign ?? undefined);
      w.lagComp = true;
      w.onCampaign = (c) => void this.state.storage.put('campaign', c);
      w.botsOn = this.bots !== false;
      w.fillBots();
      this.world = w;
      this.round = w.round;
    }
    return this.world;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    await this.load();
    if (url.pathname.endsWith('/status')) {
      const w = this.world;
      return Response.json({ players: this.conns.size, round: w?.round ?? 0, tickets: w ? [Math.ceil(w.tickets[1]), Math.ceil(w.tickets[2])] : null, campaign: w?.campaign ?? this.campaign, bots: this.bots }, { headers: { 'Access-Control-Allow-Origin': '*' } });
    }
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('expected websocket', { status: 426 });
    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    server.accept();
    if (Number(url.searchParams.get('v')) !== PROTOCOL_VERSION) server.close(4002, 'protocol version');
    else if (this.conns.size >= MAX_HUMANS) server.close(4001, 'room full');
    else {
      // The loadout rides on the connect URL so the first vehicle (spawned on the next tick, before
      // any message could arrive) already has it.
      const q = url.searchParams;
      // The first player in creates the room and sets its bots option; it then stays as set.
      if (this.bots === null) {
        this.bots = q.get('bots') !== '0';
        await this.state.storage.put('bots', this.bots);
      }
      await this.state.storage.deleteAlarm();
      this.join(server, q.get('name') ?? 'Player', parseChoice({ v: q.get('c'), p: Number(q.get('p')), s: Number(q.get('s')), k: Number(q.get('k')), a: Number(q.get('a')) }));
    }
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }

  private join(ws: CfSocket, rawName: string, loadout: ReturnType<typeof parseChoice>) {
    const w = this.war();
    const name = rawName.replace(/[^\w .-]/g, '').slice(0, 16) || 'Player';
    const p = w.addPlayer(name, false);
    if (loadout) { p.choice = loadout.type; p.perk = loadout.perk; p.skin = loadout.skin; p.commander = loadout.commander; p.alt = loadout.alt; }
    const conn: Conn = { ws, player: p.id };
    this.conns.add(conn);
    ws.send(JSON.stringify({ t: 'welcome', proto: PROTOCOL_VERSION, player: p.id, tickHz: TUNE.net.tickHz, c: w.campaign, r: w.phase === 'over' ? w.result : null, b: buildings(w), bots: w.botsOn }));
    ws.addEventListener('message', (e: MessageEvent) => this.onMessage(conn, e.data));
    const leave = () => {
      if (!this.conns.delete(conn)) return;
      this.world?.removePlayer(conn.player);
      if (!this.conns.size) {
        // Nobody left: pause the war and give everyone EMPTY_ROOM_MS to come back.
        this.stop();
        void this.state.storage.setAlarm(Date.now() + EMPTY_ROOM_MS);
      }
    };
    ws.addEventListener('close', leave);
    ws.addEventListener('error', leave);
    this.startTicking();
  }

  private onMessage(conn: Conn, data: unknown) {
    if (typeof data !== 'string' || data.length > 512 || !this.world) return;
    let m: Record<string, unknown>;
    try { m = JSON.parse(data); } catch { return; }
    if (m.t === 'i') {
      // A movement command (seq q, optional trigger r) is applied once, in order; the client
      // predicts its own vehicle by replaying the ones the server has not acknowledged yet.
      const q = m.q;
      if (typeof q === 'number' && Number.isInteger(q) && q >= 0) this.world.queueCmd(conn.player, parseInput(m), q, m.r === 0 ? 0 : m.r === 1 ? 1 : -1);
      else this.world.setInput(conn.player, parseInput(m));
    }
    else if (m.t === 'c') {
      // Unlocks live in the player's browser (no accounts, per BRIEF.md), so the server takes the
      // loadout as sent. Perks are sidegrades, so a forged unlock buys a trade-off, not an edge.
      const c = parseChoice(m);
      const p = this.world.players.get(conn.player);
      if (c && p) { p.choice = c.type; p.perk = c.perk; p.skin = c.skin; p.commander = c.commander; p.alt = c.alt; }
    } else if (m.t === 'a') {
      this.world.useAbility(conn.player);
    } else if (m.t === 'f') {
      this.world.trigger(conn.player, m.s === 1 ? 1 : 0);
    }
  }

  private startTicking() {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), 1000 / TUNE.net.tickHz);
  }

  private stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private tick() {
    const w = this.world;
    if (!w) return;
    w.step();
    const events = w.takeEvents();
    if (w.round !== this.round) {
      this.round = w.round;
      this.broadcast(JSON.stringify({ t: 'reset', c: w.campaign, b: buildings(w) }));
    }
    if (events.some((e) => e.k === 'round')) this.broadcast(JSON.stringify({ t: 'campaign', c: w.campaign, r: w.result }));
    if (events.length) this.broadcast(JSON.stringify({ t: 'ev', k: w.tick, e: compactEvents(events) }));
    if (w.tick % this.snapEvery !== 0) return;
    for (const c of this.conns) {
      try { c.ws.send(encodeSnapshot(w, c.player)); } catch { /* closing: the close handler cleans up */ }
    }
  }

  private broadcast(text: string) {
    for (const c of this.conns) {
      try { c.ws.send(text); } catch { /* closing */ }
    }
  }
}

function buildings(w: World): { hp: number[]; dir: number[] } {
  return { hp: w.buildings.map((b) => Math.round((b.hp / b.maxHp) * 1000) / 1000), dir: w.buildings.map((b) => (b.collapsed ? b.dir : -1)) };
}
