// The live war: one World ticking at TUNE.net.tickHz while anyone is connected. Bots fill every
// seat a human does not take. The war keeps its state between visits while this object stays in
// memory; a fresh object starts a new war and runs it forward first, so nobody joins at minute zero.
import { MAX_HUMANS, PROTOCOL_VERSION, compactEvents, encodeSnapshot, parseInput } from '../../sim/protocol';
import { TUNE, VEHICLE_TYPES, type VehicleType } from '../../sim/tune';
import { World } from '../../sim/world';

/** A Cloudflare server-side socket (accepted here, not hibernated: the war ticks continuously). */
interface CfSocket extends WebSocket { accept(): void }
declare const WebSocketPair: { new (): { 0: CfSocket; 1: CfSocket } };

interface Conn { ws: CfSocket; player: number }

export class WarRoom {
  private world: World | null = null;
  private conns = new Set<Conn>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private round = 0;
  private readonly snapEvery = Math.max(1, Math.round(TUNE.net.tickHz / TUNE.net.snapshotHz));

  constructor(_state: unknown, _env: unknown) {}

  private war(): World {
    if (!this.world) {
      const w = new World((Date.now() & 0x7fffffff) >>> 0);
      w.fillBots();
      w.warmUp(TUNE.round.warmupSeconds);
      this.world = w;
      this.round = w.round;
    }
    return this.world;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/status') {
      const w = this.world;
      return Response.json({ players: this.conns.size, humans: this.conns.size, round: w?.round ?? 0, tickets: w ? [Math.ceil(w.tickets[1]), Math.ceil(w.tickets[2])] : null }, { headers: { 'Access-Control-Allow-Origin': '*' } });
    }
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('expected websocket', { status: 426 });
    const pair = new WebSocketPair();
    const client = pair[0], server = pair[1];
    server.accept();
    if (Number(url.searchParams.get('v')) !== PROTOCOL_VERSION) server.close(4002, 'protocol version');
    else if (this.conns.size >= MAX_HUMANS) server.close(4001, 'war full');
    else this.join(server, url.searchParams.get('name') ?? 'Player');
    return new Response(null, { status: 101, webSocket: client } as ResponseInit);
  }

  private join(ws: CfSocket, rawName: string) {
    const w = this.war();
    const name = rawName.replace(/[^\w .-]/g, '').slice(0, 16) || 'Player';
    const p = w.addPlayer(name, false);
    const conn: Conn = { ws, player: p.id };
    this.conns.add(conn);
    ws.send(JSON.stringify({ t: 'welcome', proto: PROTOCOL_VERSION, player: p.id, tickHz: TUNE.net.tickHz, b: buildings(w) }));
    ws.addEventListener('message', (e: MessageEvent) => this.onMessage(conn, e.data));
    const leave = () => {
      if (!this.conns.delete(conn)) return;
      this.world?.removePlayer(conn.player);
      if (!this.conns.size) this.stop();
    };
    ws.addEventListener('close', leave);
    ws.addEventListener('error', leave);
    this.startTicking();
  }

  private onMessage(conn: Conn, data: unknown) {
    if (typeof data !== 'string' || data.length > 512 || !this.world) return;
    let m: Record<string, unknown>;
    try { m = JSON.parse(data); } catch { return; }
    if (m.t === 'i') this.world.setInput(conn.player, parseInput(m));
    else if (m.t === 'c' && VEHICLE_TYPES.includes(m.v as VehicleType)) {
      const p = this.world.players.get(conn.player);
      if (p) p.choice = m.v as VehicleType;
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
      this.broadcast(JSON.stringify({ t: 'reset', b: buildings(w) }));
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

function buildings(w: World): { hp: number[]; dir: number[] } {
  return { hp: w.buildings.map((b) => Math.round((b.hp / b.maxHp) * 1000) / 1000), dir: w.buildings.map((b) => (b.collapsed ? b.dir : -1)) };
}
