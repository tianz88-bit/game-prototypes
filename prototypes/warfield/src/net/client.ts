// Online war: one WebSocket to a room on the Warfield Worker (/room/<CODE>/ws). Snapshots are drawn TUNE.net.interpDelayMs in
// the past (server clock), interpolated. If the socket does not open and welcome us within
// TUNE.net.connectTimeoutMs, or drops, `onFail` hands the player to the offline war.
import { PROTOCOL_VERSION, decodeSnapshot, parseInput, type SnapshotMsg } from '../../sim/protocol';
import { TUNE, type VehicleType } from '../../sim/tune';
import type { GameMode, PlayerInput, WorldEvent } from '../../sim/world';
import type { Side } from '../../sim/map';
import { SnapshotBuffer, type BoardRow, type GameSource, type GameState, type Loadout, type MapReset, type Snapshot } from '../view';
import { Predictor } from './predict';
import { newCampaign, parseCampaign, type Campaign, type RoundResult } from '../../sim/campaign';

/** The server address: ?server=ws://... for local testing, else the one baked in at build time. */
export function serverUrl(): string {
  const q = new URLSearchParams(location.search).get('server');
  if (q) return q;
  return (import.meta.env.VITE_WARFIELD_SERVER as string | undefined) ?? '';
}

/** Room codes: 4 letters, without I and O (they read as 1 and 0). */
export const ROOM_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

/** A new random room code. */
export function newRoomCode(): string {
  let s = '';
  for (let i = 0; i < 4; i++) s += ROOM_LETTERS[Math.floor(Math.random() * ROOM_LETTERS.length)];
  return s;
}

/** A valid room code from user text (a link or typed letters), upper-cased, or null. */
export function parseRoomCode(t: string | null): string | null {
  const c = (t ?? '').trim().toUpperCase();
  return /^[A-Z]{4}$/.test(c) ? c : null;
}

/** A private room's lobby, as the server sends it (see room.ts). */
export interface LobbyState { you: number; host: number; mode: GameMode; arena: number; bots: boolean; perSide: number; players: { id: number; name: string; side: Side }[]; last?: BoardRow[] | null }

export class NetGame implements GameSource {
  /** The lobby while the room waits for its host to start; null once the war is on. */
  lobby: LobbyState | null = null;
  /** The room's mode (from the welcome). */
  mode: GameMode = 'conquest';
  /** Whether this room fills empty seats with bots (from the server's welcome). */
  bots = true;
  private ws: WebSocket;
  private buf = new SnapshotBuffer();
  private last: SnapshotMsg | null = null;
  /** Events waiting for the render clock to reach their tick, so shots leave the barrel as drawn. */
  private events: { t: number; e: WorldEvent[] }[] = [];
  private renderT = -Infinity;
  private reset: MapReset | null = null;
  private campaign: Campaign = newCampaign();
  private result: RoundResult | null = null;
  private board: BoardRow[] | null = null;
  private welcomed = false;
  /** True once the server has put us in the war (welcomed). */
  get started(): boolean { return this.welcomed; }
  private failed = false;
  /** Server ms minus local ms, smoothed. */
  private offset = NaN;
  /** Own-vehicle prediction, stepped once per client tick (TUNE.net.tickHz), one command each. */
  private pred = new Predictor();
  private acc = 0;
  private lastUpdate = NaN;
  /** Lag-compensated events (human shots and their impacts): drawn as they arrive, not delayed. */
  private nowEvents: WorldEvent[] = [];
  private timer: ReturnType<typeof setTimeout>;

  /** `bots` only matters if this connection creates the room; an existing room keeps its own. */
  constructor(url: string, readonly room: string, bots: boolean, private choice: Loadout, private onFail: (reason: string) => void) {
    const name = 'Player';
    this.ws = new WebSocket(`${url.replace(/\/$/, '')}/room/${room}/ws?name=${encodeURIComponent(name)}&v=${PROTOCOL_VERSION}&bots=${bots ? 1 : 0}&c=${choice.type}&p=${choice.perk}&s=${choice.skin}&k=${choice.commander}&a=${choice.alt}`);
    this.ws.binaryType = 'arraybuffer';
    this.timer = setTimeout(() => { if (!this.welcomed && !this.lobby) this.fail('timeout'); }, TUNE.net.connectTimeoutMs);
    this.ws.onmessage = (e) => this.onMessage(e.data);
    this.ws.onclose = (e) => this.fail(e.code === 4002 ? 'version mismatch' : e.code === 4001 ? 'room full' : this.welcomed || this.lobby ? 'disconnected' : 'unreachable');
    this.ws.onerror = () => this.fail('unreachable');
  }

  private fail(reason: string) {
    if (this.failed) return;
    this.failed = true;
    clearTimeout(this.timer);
    try { this.ws.close(); } catch { /* already closed */ }
    this.onFail(reason);
  }

  private onMessage(data: unknown) {
    if (data instanceof ArrayBuffer) {
      const s = decodeSnapshot(data);
      if (!s) return;
      const serverMs = s.tick * (1000 / TUNE.net.tickHz);
      const now = performance.now();
      const off = serverMs - now;
      // Track the fastest-arriving packets: the offset only ratchets up quickly, and drifts down slowly.
      this.offset = Number.isNaN(this.offset) || off > this.offset ? off : this.offset + (off - this.offset) * 0.02;
      this.last = s;
      this.pred.reconcile(s.me, s.vehicles.find((v) => v.id === s.me.vehicle), this.acc * TUNE.net.tickHz / 1000);
      const snap: Snapshot = { t: serverMs, vehicles: s.vehicles, creeps: s.creeps, mines: s.mines, smokes: s.smokes };
      this.buf.push(snap);
      return;
    }
    if (typeof data !== 'string') return;
    let m: { t?: string; [k: string]: unknown };
    try { m = JSON.parse(data); } catch { return; }
    if (m.t === 'lobby') {
      clearTimeout(this.timer);
      // A TDM room returns to its lobby after each round (owner, 12 Dec 2026).
      if (this.welcomed) { this.welcomed = false; this.buf = new SnapshotBuffer(); this.last = null; this.events = []; }
      this.lobby = m as unknown as LobbyState;
      this.bots = this.lobby.bots;
    } else if (m.t === 'welcome') {
      this.welcomed = true;
      this.lobby = null;
      this.board = null;
      clearTimeout(this.timer);
      this.bots = m.bots !== false;
      this.mode = m.mode === 'tdm' ? 'tdm' : 'conquest';
      this.campaign = parseCampaign(m.c);
      this.result = (m.r as RoundResult | null) ?? null;
      this.reset = { campaign: this.campaign, arena: Number.isInteger(m.a) ? Number(m.a) : -1, ...(m.b as { hp: number[]; dir: number[] }) };
      this.pred.reset(this.reset);
      this.send({ t: 'c', v: this.choice.type, p: this.choice.perk, s: this.choice.skin, k: this.choice.commander, a: this.choice.alt });
    } else if (m.t === 'reset') {
      this.campaign = parseCampaign(m.c);
      this.result = null;
      this.reset = { campaign: this.campaign, arena: Number.isInteger(m.a) ? Number(m.a) : -1, ...(m.b as { hp: number[]; dir: number[] }) };
      this.pred.reset(this.reset);
    } else if (m.t === 'board') {
      this.board = Array.isArray(m.p) ? (m.p as BoardRow[]) : null;
    } else if (m.t === 'campaign') {
      this.campaign = parseCampaign(m.c);
      this.result = (m.r as RoundResult | null) ?? null;
    } else if (m.t === 'ev') {
      const all = m.e as WorldEvent[], later: WorldEvent[] = [];
      for (const e of all) {
        if (e.k === 'collapse') this.pred.collapse(e.id, e.dir);
        if ((e.k === 'shot' || e.k === 'boom') && e.lc) this.nowEvents.push(e); else later.push(e);
      }
      if (later.length) this.events.push({ t: Number(m.k) * (1000 / TUNE.net.tickHz), e: later });
    }
  }

  private send(m: object) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  /** One command per client tick, at the server's tick rate: the server applies each exactly once,
   *  so replaying the unacknowledged ones reproduces its movement. */
  update(nowMs: number, input: PlayerInput) {
    const tickMs = 1000 / TUNE.net.tickHz;
    const dt = Number.isNaN(this.lastUpdate) ? 0 : Math.min(250, nowMs - this.lastUpdate);
    this.lastUpdate = nowMs;
    this.pred.decay(dt / 1000);
    if (!this.welcomed) return;
    this.acc += dt;
    const r = (v: number) => Math.round(v * 100) / 100;
    while (this.acc >= tickMs) {
      this.acc -= tickMs;
      // The command carries exactly what the prediction moves with (rounded as sent).
      const m: Record<string, unknown> = { t: 'i', mx: r(input.mx), my: r(input.my), ax: r(input.ax), ay: r(input.ay), f: input.fire ? 1 : 0, g: input.alt ? 1 : 0 };
      m.q = this.pred.step(parseInput(m));
      if (this.pendingTrigger >= 0) { m.r = this.pendingTrigger; this.pendingTrigger = -1; }
      this.send(m);
    }
  }

  choose(l: Loadout) {
    this.choice = l;
    this.send({ t: 'c', v: l.type, p: l.perk, s: l.skin, k: l.commander, a: l.alt });
  }

  ability() {
    this.send({ t: 'a' });
  }

  /** Lobby: swap team; host only: set the mode or bots, start the war. */
  lobbyTeam(s: Side) { this.send({ t: 'team', s }); }
  lobbyMode(m: GameMode) { this.send({ t: 'mode', m }); }
  lobbyMap(d: number) { this.send({ t: 'map', d }); }
  lobbyBots(b: boolean) { this.send({ t: 'bots', b: b ? 1 : 0 }); }
  lobbyStart() { this.send({ t: 'start' }); }

  /** Sends the latest input first, so the trigger fires at the aim the player released on. */
  trigger(slot: 0 | 1) {
    this.pendingTrigger = slot;
  }
  private pendingTrigger: 0 | 1 | -1 = -1;

  sample(nowMs: number): Snapshot | null {
    if (Number.isNaN(this.offset)) return null;
    this.renderT = nowMs + this.offset - TUNE.net.interpDelayMs;
    const snap = this.buf.sample(this.renderT);
    // The own vehicle is drawn where the prediction has it, not 110 ms in the past.
    if (!snap || !this.pred.active) return snap;
    const p = this.pred.draw(this.acc * TUNE.net.tickHz / 1000);
    return { ...snap, vehicles: snap.vehicles.map((v) => (v.id === p.id ? { ...v, x: p.x, y: p.y, heading: p.heading, turret: p.turret } : v)) };
  }

  state(): GameState | null {
    const s = this.last;
    if (!s) return null;
    return { points: s.points, tickets: s.tickets, phase: s.phase, winner: s.winner, round: s.round, overLeft: s.overLeft, mode: s.mode, timeLeft: s.timeLeft, me: s.me, humans: s.humans, online: true, campaign: this.campaign, result: s.phase === 'over' ? this.result : null, board: s.phase === 'over' ? this.board : null };
  }

  takeEvents(): WorldEvent[] {
    let n = 0;
    while (n < this.events.length && this.events[n].t <= this.renderT) n++;
    return [...this.nowEvents.splice(0), ...this.events.splice(0, n).flatMap((x) => x.e)];
  }

  takeMapReset() {
    const r = this.reset;
    this.reset = null;
    return r;
  }

  dispose() {
    this.failed = true;
    clearTimeout(this.timer);
    try { this.ws.close(); } catch { /* already closed */ }
  }
}
