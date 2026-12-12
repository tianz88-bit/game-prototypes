// One multiplayer room. It opens as a lobby (owner, 10 Dec 2026): everyone who joins is listed with
// their team, the first in is the host, players can swap teams, and the host picks the mode
// (Conquest or TDM) and whether bots fill the seats humans do not take, then starts the war. From
// then on it is a World ticking at TUNE.net.tickHz while anyone is connected; later joiners go
// straight into the war. The first player's `?bots=` is the lobby's starting bots setting. The round
// in progress lives in memory; the campaign, bots and mode are stored in Durable Object storage. When
// the last human leaves, the war pauses and an alarm fires 30 s later: if nobody came back, the room
// deletes its storage and drops the war, so the next use of that code starts a new room.
import { PROTOCOL_VERSION, compactEvents, encodeSnapshot, parseChoice, parseInput } from '../../sim/protocol';
import { TUNE } from '../../sim/tune';
import { World, type GameMode } from '../../sim/world';
import { TDM_ARENAS, type Side } from '../../sim/map';
import { parseCampaign, type Campaign } from '../../sim/campaign';

/** A Cloudflare server-side socket (accepted here, not hibernated: the war ticks continuously). */
interface CfSocket extends WebSocket { accept(): void }
declare const WebSocketPair: { new (): { 0: CfSocket; 1: CfSocket } };

/** A connection: in the lobby `player` is 0 and `side` and `loadout` wait for the start. */
interface Conn { ws: CfSocket; id: number; player: number; name: string; side: Side; loadout: ReturnType<typeof parseChoice> }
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
  private mode: GameMode = 'conquest';
  /** TDM: the last round's scoreboard, shown in the lobby afterwards. */
  private board: BoardRow[] | null = null;
  /** TDM: the arena district the host picked (one of TDM_ARENAS). */
  private arena = TDM_ARENAS[0];
  /** 'lobby' until the host starts the war. */
  private stage: 'lobby' | 'war' = 'lobby';
  /** The lobby host's connection id (the first in; passed on if they leave). */
  private host = 0;
  private nextConn = 1;

  /** TEST_TICKETS: testing only (a `--var` on `wrangler dev`), short rounds so a round end can be checked. Unset in production. */
  /** TEST_TDM_SEC likewise: a short TDM clock. */
  constructor(private state: { storage: Storage }, env: { TEST_TICKETS?: string; TEST_TDM_SEC?: string }) {
    const t = Number(env.TEST_TICKETS);
    if (Number.isFinite(t) && t > 0) { TUNE.round.tickets = t; TUNE.tdm.tickets = t; }
    const s = Number(env.TEST_TDM_SEC);
    if (Number.isFinite(s) && s > 0) TUNE.tdm.timeSec = s;
  }

  private async load(): Promise<void> {
    if (this.campaign) return;
    this.campaign = parseCampaign(await this.state.storage.get<Campaign>('campaign'));
    const b = await this.state.storage.get<boolean>('bots');
    this.bots = typeof b === 'boolean' ? b : null;
    this.mode = (await this.state.storage.get<GameMode>('mode')) === 'tdm' ? 'tdm' : 'conquest';
    const a = await this.state.storage.get<number>('arena');
    this.arena = a !== undefined && TDM_ARENAS.includes(a) ? a : TDM_ARENAS[0];
  }

  /** The empty-room alarm: shut the room down unless a human came back. */
  async alarm(): Promise<void> {
    if (this.conns.size) return;
    this.stop();
    this.world = null;
    this.campaign = null;
    this.bots = null;
    this.mode = 'conquest';
    this.arena = TDM_ARENAS[0];
    this.stage = 'lobby';
    this.host = 0;
    await this.state.storage.deleteAll();
  }

  private war(): World {
    if (!this.world) {
      const w = new World((Date.now() & 0x7fffffff) >>> 0, this.campaign ?? undefined, TUNE.net.tickHz, this.mode, this.arena);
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
      return Response.json({ players: this.conns.size, stage: this.stage, mode: this.mode, round: w?.round ?? 0, tickets: w ? [Math.ceil(w.tickets[1]), Math.ceil(w.tickets[2])] : null, campaign: w?.campaign ?? this.campaign, bots: this.bots }, { headers: { 'Access-Control-Allow-Origin': '*' } });
    }
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('expected websocket', { status: 426 });
    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    server.accept();
    if (Number(url.searchParams.get('v')) !== PROTOCOL_VERSION) server.close(4002, 'protocol version');
    else if (this.conns.size >= this.seats * 2) server.close(4001, 'room full');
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
      this.connect(server, q.get('name') ?? 'Player', parseChoice({ v: q.get('c'), p: Number(q.get('p')), s: Number(q.get('s')), k: Number(q.get('k')), a: Number(q.get('a')) }));
    }
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }

  /** Seats per side for the room's mode (3 in TDM, owner 10 Dec 2026). */
  private get seats(): number { return this.mode === 'tdm' ? TUNE.tdm.perSide : TUNE.bots.vehiclesPerSide; }

  /** A new connection: into the lobby, or straight into the war once it has started. */
  private connect(ws: CfSocket, rawName: string, loadout: ReturnType<typeof parseChoice>) {
    const id = this.nextConn++;
    const name = rawName.replace(/[^\w .-]/g, '').slice(0, 16) || 'Player';
    const count = (s: Side) => [...this.conns].filter((c) => c.side === s).length;
    const conn: Conn = { ws, id, player: 0, name: name === 'Player' ? `Player ${id}` : name, side: count(1) <= count(2) ? 1 : 2, loadout };
    this.conns.add(conn);
    if (!this.host) this.host = id;
    ws.addEventListener('message', (e: MessageEvent) => this.onMessage(conn, e.data));
    const leave = () => {
      if (!this.conns.delete(conn)) return;
      if (conn.player) this.world?.removePlayer(conn.player);
      if (this.host === id) this.host = [...this.conns][0]?.id ?? 0;
      if (!this.conns.size) {
        // Nobody left: pause the war and give everyone EMPTY_ROOM_MS to come back.
        this.stop();
        void this.state.storage.setAlarm(Date.now() + EMPTY_ROOM_MS);
      } else if (this.stage === 'lobby') this.sendLobby();
    };
    ws.addEventListener('close', leave);
    ws.addEventListener('error', leave);
    if (this.stage === 'war') this.enterWar(conn);
    else this.sendLobby();
  }

  /** The lobby as everyone sees it (`you` differs per connection). */
  private sendLobby() {
    const players = [...this.conns].map((c) => ({ id: c.id, name: c.name, side: c.side }));
    for (const c of this.conns) {
      try { c.ws.send(JSON.stringify({ t: 'lobby', you: c.id, host: this.host, mode: this.mode, arena: this.arena, bots: this.bots !== false, perSide: this.seats, players, last: this.board })); } catch { /* closing */ }
    }
  }

  /** Puts a connection's player into the running war and welcomes them. */
  private enterWar(conn: Conn) {
    const w = this.war();
    const p = w.addPlayer(conn.name, false, conn.side);
    const l = conn.loadout;
    if (l) { p.choice = l.type; p.perk = l.perk; p.skin = l.skin; p.commander = l.commander; p.alt = l.alt; }
    conn.player = p.id;
    conn.side = p.side;
    conn.ws.send(JSON.stringify({ t: 'welcome', proto: PROTOCOL_VERSION, player: p.id, tickHz: TUNE.net.tickHz, c: w.campaign, r: w.phase === 'over' ? w.result : null, b: buildings(w), bots: w.botsOn, mode: w.mode, a: w.map.arena }));
    this.startTicking();
  }

  /** Lobby messages: anyone may change team (if that team has a free seat); the host sets the
   *  mode and bots and starts the war. */
  private onLobby(conn: Conn, m: Record<string, unknown>) {
    const host = conn.id === this.host;
    if (m.t === 'team') {
      const s: Side = m.s === 2 ? 2 : 1;
      if (s === conn.side || [...this.conns].filter((c) => c.side === s).length >= this.seats) return;
      conn.side = s;
    } else if (m.t === 'mode' && host) {
      const want: GameMode = m.m === 'tdm' ? 'tdm' : 'conquest';
      // TDM is 3v3: refused while more are in the room; a side over 3 moves its newest across.
      if (want === 'tdm' && this.conns.size > TUNE.tdm.perSide * 2) { this.sendLobby(); return; }
      this.mode = want;
      if (want === 'tdm') {
        for (const s of [1, 2] as Side[]) {
          const team = [...this.conns].filter((c) => c.side === s);
          for (const c of team.slice(TUNE.tdm.perSide)) c.side = s === 1 ? 2 : 1;
        }
      }
      void this.state.storage.put('mode', this.mode);
    } else if (m.t === 'map' && host) {
      // The TDM arena: only districts that passed the fairness soak (owner, 10 Dec 2026).
      const d = Number(m.d);
      if (!TDM_ARENAS.includes(d)) return;
      this.arena = d;
      void this.state.storage.put('arena', d);
    } else if (m.t === 'bots' && host) {
      this.bots = m.b !== 0 && m.b !== false;
      void this.state.storage.put('bots', this.bots);
    } else if (m.t === 'start' && host) {
      this.stage = 'war';
      this.world = null;
      for (const c of this.conns) this.enterWar(c);
      return;
    } else if (m.t === 'c') {
      conn.loadout = parseChoice(m) ?? conn.loadout;
      return;
    } else return;
    this.sendLobby();
  }

  private onMessage(conn: Conn, data: unknown) {
    if (typeof data !== 'string' || data.length > 512) return;
    let m: Record<string, unknown>;
    try { m = JSON.parse(data); } catch { return; }
    if (this.stage === 'lobby') { this.onLobby(conn, m); return; }
    if (!this.world || !conn.player) return;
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

  /** TDM round over: everyone returns to the lobby on the same teams. */
  private backToLobby() {
    this.stop();
    this.world = null;
    this.stage = 'lobby';
    this.sendLobby();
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
    // TDM (owner, 12 Dec 2026): after the round-over pause the room goes back to its lobby, teams
    // kept and last round's scoreboard shown; the host starts a rematch or changes map or mode.
    if (w.mode === 'tdm' && w.round !== this.round) { this.backToLobby(); return; }
    if (w.round !== this.round) {
      this.round = w.round;
      this.broadcast(JSON.stringify({ t: 'reset', c: w.campaign, b: buildings(w), a: w.map.arena }));
    }
    if (events.some((e) => e.k === 'round')) {
      this.broadcast(JSON.stringify({ t: 'campaign', c: w.campaign, r: w.result }));
      if (w.mode === 'tdm') { this.board = scoreboard(w, this.conns); this.broadcast(JSON.stringify({ t: 'board', p: this.board })); }
    }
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

type BoardRow = { id: number; c: number; n: string; s: Side; k: number; d: number; b: boolean };
/** Per-player kills and deaths this round, best first; `c` is a human's lobby connection id. */
function scoreboard(w: World, conns: Iterable<{ id: number; player: number }>): BoardRow[] {
  const conn = new Map([...conns].map((c) => [c.player, c.id]));
  return [...w.players.values()].filter((p) => !p.dummy)
    .map((p) => ({ id: p.id, c: conn.get(p.id) ?? 0, n: p.name, s: p.side, k: p.kills, d: p.deaths, b: p.bot }))
    .sort((a, b) => b.k - a.k || a.d - b.d);
}

function buildings(w: World): { hp: number[]; dir: number[] } {
  return { hp: w.buildings.map((b) => Math.round((b.hp / b.maxHp) * 1000) / 1000), dir: w.buildings.map((b) => (b.collapsed ? b.dir : -1)) };
}
