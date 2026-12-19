import type {PickupKind} from '../../sim/pickups';
import { announceRun, endRun } from './tabRun';
import {applyServerConfig} from '../liveConfig';
import { BASE_TURRET_SIDE, baseLayout, isDocked, speedFloor, freeHomeWarp } from '../../sim/clanBase';
import type { BaseLayout } from '../../sim/clanBase';
// Connection to a planet room, with the client half of the netcode:
//  - own ship: predicted every fixed step from local input, then reconciled against
//    the server (rewind to the server state, replay unacknowledged inputs), with the
//    visual error smoothed out over a few frames instead of snapping;
//  - other ships: buffered snapshots, drawn a little in the past and interpolated. The delay adapts
//    to how late snapshots actually arrive (owner, 6 December 2026: other ships froze and jumped when
//    one was late), and a ship whose next snapshot is overdue keeps moving for a moment.
import { TUNE, stepSeconds } from '../../sim/tune';
import { copyShip, stepShip, shipVelocity } from '../../sim/ship';
import { primaryLife } from '../../sim/ship';
import { muzzleVolley, weaponIn } from '../../sim/weapons';
import { MapCells } from '../../sim/mapCells';
import { asteroidPos, asteroidRadius } from '../../sim/asteroids';
import { richCrystalHit } from '../render/crystalChipMotion';
import type { CrystalChipEvent } from '../render/crystalChipMotion';
import type { Asteroid } from '../../sim/asteroids';
import type { ShipInput, ShipState } from '../../sim/ship';

import { loadSave } from '../save';
import { CLOSE, MSG, PROTOCOL_VERSION, SERVER_RESTARTED, decodeServer, encodeBuy, encodeInput, encodePing, encodeQuick } from '../../sim/protocol';
import { quickText } from '../../sim/quickChat';
import { cleanChat } from '../../sim/chat';
import type { ChatLine } from '../../sim/chat';
import { NetStats } from './netStats';
import { TUTORIAL, isArenaPlanet } from '../../sim/planets';
import type { OrdnanceView, RosterEntry, ServerMessage, SnapshotShip } from '../../sim/protocol';
import { angleDelta, wrap, wrapDelta } from '../../sim/wrap';
import { KILL_WEAPONS } from '../../sim/killWeapons';
import type { KillWeapon } from '../../sim/killWeapons';
import { readWings } from '../../sim/wingFrame';
import { ESCORT_SIDE, TURRET_SIDE } from '../../sim/turrets';
import type { PlanetId } from '../../sim/planets';
import { clientTune } from '../clientTune';
import { SIM_LAG_MS, serverOrigin } from '../base';

/** Warzone round state, as the room broadcasts it (server/src/room.ts siegeFrame). */
export interface SiegeView {
  phase: 'peace' | 'countdown' | 'war' | 'release' | 'over';
  /** Seconds left in the countdown, release or round. */
  left: number;
  tickets: number;
  turrets: number[];
  shield: number;
  broken: boolean;
  treasury: number;
  winner: number;
  reason: string;
  crimson: number;
  azure: number;
  /** Round summary (owner, 28 November 2026): kills by Crimson and Azure, the top pilot, round length. */
  kills?: number[];
  mvp?: string;
  mvpKills?: number;
  seconds?: number;
}

/** Arena match state (server/src/room.ts arenaFrame). */
export interface ArenaPilotView { id: number; name: string; side: number; kills: number; deaths: number; damage: number; bot: boolean }
export interface ArenaView {
  phase: 'waiting' | 'countdown' | 'live' | 'over' | 'closed';
  /** Seconds left in the wait, countdown, round or summary. */
  left: number;
  /** Kills by Crimson and Azure. */
  kills: number[];
  /** 0 until the round ends; then 1 or 2, or 0 for a draw. */
  winner: number;
  /** Current MVP ship id (0: nobody has a kill yet). */
  mvp: number;
  seconds: number;
  pilots: ArenaPilotView[];
}

/**
 * restarted: the planet came back from a server update without our ship (the room says so on resume).
 * outdated: the server now speaks a newer protocol than this page; it has to be reloaded.
 */
export type NetStatus = 'connecting' | 'open' | 'reconnecting' | 'lost' | 'full' | 'closed' | 'destroyed' | 'extracted' | 'restarted' | 'outdated';

/** Why a connection closed, in words for the Disconnected screen (owner: show the reason). */
export function closeReason(code: number, reason: string): string {
  const known: Record<number, string> = {
    1000: 'closed',
    1001: 'server going away (update)',
    1006: 'connection dropped',
    1008: 'too many inputs',
    1011: 'server error',
    1012: 'server restarting (update)',
    [CLOSE.BAD_PROTOCOL]: 'game version mismatch, reload the page',
    [CLOSE.RESUME_LOST]: 'away too long, or the server was updated',
    [CLOSE.WAR_LOCKED]: 'a war is on in the Warzone: try again when it ends',
    [CLOSE.NEED_CLAN]: 'pick Crimson or Azure in the menu to fight in the Warzone',
    [CLOSE.ROUND_OVER]: 'the Warzone round is over',
    [CLOSE.WAR_RESETTING]: 'the Warzone is resetting',
    [CLOSE.ARENA_OVER]: 'the Arena match is over',
    [CLOSE.ARENA_TICKET]: 'no seat in this Arena match'
  };
  const words = known[code] ?? 'unknown';
  return `${words} · code ${code}${reason && !words.includes(reason) && reason !== 'ship lost' ? ` · ${reason}` : ''}`;
}

/** A bullet as drawn. Damage is decided by the server; this is only what the player sees. */
export interface VisualBullet {
  tier?: number;
  spread?: boolean;
  rail?: boolean;
  /** Visual-only tower origin/parity: never changes the server projectile. */
  tower?:{x:number;y:number;lateral:number;duration:number};
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Milliseconds left. */
  life: number;
  mine: boolean;
  /** A turret shot: drawn smaller. */
  small?: boolean;
  /** Cosmetic gun family, fixed when the shot is created. */
  look?: number;
}

/** Things the scene should show once: a gun firing, an asteroid breaking, a bullet striking. */
export type NetFx =
  | { kind: 'shot'; id: number; side: number }
  /** A turret on ship id fired at angle (radians, world). */
  | { kind: 'turret'; id: number; index: number; angle: number }
  /** A clan base turret (index in the layout) fired at angle. */
  | { kind: 'baseTurret'; index: number; angle: number; barrel:number }
  | { kind: 'burst'; x: number; y: number; size: number }
  | ({kind:'crystal'}&CrystalChipEvent)
  | { kind: 'spark'; x: number; y: number; angle?: number }
  | { kind: 'explosion'; id:number;ship?:ShipState;x: number; y: number; killer: number }
  | { kind: 'heal'; x: number; y: number }
  /** A dash ram landed here. */
  | { kind: 'ram'; id:number; x: number; y: number }
  /** A missile or mine went off (r = blast radius); shot: it was shot down. */
  | { kind: 'warpout'; x: number; y: number }
  | { kind: 'gold'; x: number; y: number }
  | { kind: 'fuel'; x: number; y: number }
  | { kind: 'blast'; x: number; y: number; r: number; ordnance: 'missile' | 'mine'; shot: boolean }
  /** Slot weapons: a chain lightning arc through these points, and a gravity well on ship id. */
  | { kind: 'zap'; owner: number; points: { x: number; y: number }[] }
  | { kind: 'well'; id: number; seconds: number }
  | { kind: 'mineral'; x: number; y: number }
  | { kind: 'shield'; id: number; x: number; y: number; dmg?: number }
  /** A drawn shot that reached the end of its range without hitting anything (visual only). */
  | { kind: 'fizzle'; x: number; y: number; angle: number; mine: boolean; small: boolean; spread: boolean; tower: boolean; look: number }
  | { kind: 'shieldBreak'; id: number; x: number; y: number }
  | { kind: 'hull'; id: number; x: number; y: number }
  /** Sound only: one of our shots hit another ship / we picked something up. */
  /** One of our shots hit ship `id`; hull: it got through to the hull; broke: it broke the shield. */
  | { kind: 'landed'; id: number; x: number; y: number; hull: boolean; broke: boolean; dmg?: number }
  | { kind: 'collected'; pickup?: PickupKind; value?: number; x?: number; y?: number };

interface Timed {
  t: number;
  s: ShipState;
}

interface Remote {
  buf: Timed[];
  lastSeen: number;
}

const W = TUNE.world.width;
const H = TUNE.world.height;
const STEP_MS = stepSeconds(TUNE) * 1000;
/** A step longer than this (px) is a jump (warp, respawn, docking snap), not flight: no carry-on. */
const RENDER_AHEAD_MAX_STEP = 80;
/**
 * Gun shot look (owner, 15 November 2026): both guns fire the standard bolt; from the
 * heavyShotGunTier-th GUNS upgrade on, both fire the heavy pulse (the "power wave").
 */
/** Damage a server hit reports (absorbed + hull); undefined from servers that do not send it. */
const hitDamage = (h: unknown): number | undefined => { const d = Number((h as { dmg?: unknown }).dmg); return Number.isFinite(d) ? d : undefined; };
const shotLook = (damageTier: number): number => (damageTier >= clientTune.render.heavyShotGunTier ? 1 : 0);

export class NetClient {
  status: NetStatus = 'connecting';
  myId = 0;
  wings:ReadonlyMap<number,import('../../sim/strikeWing').StrikeWing>=new Map();
  /** Predicted own ship (simulation state). */
  predicted: ShipState | null = null;
  /** Visual-only offset that decays to zero, hiding reconciliation corrections. */
  private visualError = { x: 0, y: 0, heading: 0 };
  private pending: ShipInput[] = [];
  private seq = 0;
  private accumulator = 0;
  private remotes = new Map<number, Remote>();
  /**
   * Ships the server said were destroyed, and when (performance.now()). Death is synced once; the
   * collapse plays locally. A snapshot sent in the same tick (or arriving late) must not bring the
   * dead ship back as a live remote drawn over its own wreck (owner bug report, 10 December 2026).
   */
  private recentlyDead = new Map<number, number>();
  /** Estimated (server time - local time) in ms. */
  /** The server checks our shots where we saw targets and accepts the view lag in PING (it says so in its config message). */
  private serverLagComp = false;
  private clockOffset: number | null = null;
  private ws: WebSocket | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  /**
   * Reconnect grace (owner, 15 November 2026): the room keeps our ship for a while after the
   * connection drops; this token takes it back. Null until the room sends it.
   */
  private resumeToken: string | null = null;
  /** Offer this run to other tabs of the browser (src/net/tabRun.ts); off for the tutorial and Arena. */
  shareRun = false;
  private graceSeconds = 0;
  /** performance.now() after which we stop trying to resume. */
  private resumeDeadline = 0;
  private leaving = false;
  /** How the last connection closed (shown on the Disconnected screen). */
  closeInfo: { code: number; reason: string } | null = null;
  /**
   * Ships we have hit and when (performance.now ms): their health bar shows for a while after our
   * last hit (owner, 15 November 2026).
   */
  readonly engaged = new Map<number, number>();
  /** Times our ship was resumed after a dropped connection (test hook). */
  resumes = 0;
  private resuming = false;

  /** Names and kills of everyone on the planet, by id. */
  roster = new Map<number, RosterEntry>();
  /** Health boosts lying on the planet. */
  readonly pickups = new Map<number, { id: number; x: number; y: number; kind: PickupKind; value: number;mined?:boolean;fromX?:number;fromY?:number;movedAt?:number }>();
  /** The hot zone (server): centre, radius, and when it moves (performance.now() ms). */
  hotZone: { x: number; y: number; r: number; movesAt: number } | null = null;
  /** Set when our own ship is destroyed: where, and who did it (0 = an asteroid). */
  death: { x: number; y: number; killer: number; killerName: string } | null = null;
  /** Warzone state from the room (null elsewhere). */
  siege: SiegeView | null = null;
  /** Arena match state (null elsewhere), and the result line when the match closed. */
  arena: ArenaView | null = null;
  /** Recent kills for the kill feed (killer '' when a rock or crash did it). */
  killFeed: { killerId: number; killer: string; killerSide: number; victimId: number; victim: string; victimSide: number; weapon: KillWeapon; at: number }[] = [];
  arenaResult: string | null = null;
  /** Quick-chat lines heard in this room, oldest first (bubbles and the feed read these). */
  quickChats: { id: number; name: string; entry: number; at: number }[] = [];
  /** Text chat (Space Tavern and clan home planets): lines heard, oldest first, with performance.now() arrival. */
  chatLines: (ChatLine & { heard: number })[] = [];
  /** performance.now() when the server last said we are typing too fast. */
  chatSlowAt = -Infinity;
  /** Lines we reported (by mid), so the popup can say so. */
  reportedLines = new Set<number>();
  /** performance.now() of our last quick-chat send, for the local cooldown. */
  quickSentAt = -Infinity;
  /** Warzone: destroyed at war; back at our side's spawn at this time (performance.now ms). */
  warDown: { until: number } | null = null;
  /** Set when our warp run completed and we left the planet: what we carried out. */
  extracted: { power: number; kills: number; salvage: number } | null = null;
  /** After an extraction: what the bank credited and the new balance (or why it could not). */
  banked: { amount: number; balance: number | null; error: string } | null = null;
  /** Every asteroid on the planet, by id. */
  readonly asteroids = new Map<number, Asteroid>();
  private readonly rockCells = new MapCells<Asteroid>(W,H,16);
  private indexedTick = -Infinity;
  private maxRockSpeed = 0;

  // Keep the full deterministic asteroid stream. Inflate the query by the maximum
  // possible drift since indexing so fast split fragments never pop at a cell edge.
  private nearbyRocks(x:number, y:number, radius:number, tick:number): readonly Asteroid[] {
    if (tick < this.indexedTick || tick-this.indexedTick >= TUNE.net.tickHz/4) {
      this.indexedTick = tick;
      this.rockCells.clear();
      this.maxRockSpeed = 0;
      for (const a of this.asteroids.values()) {
        const p = asteroidPos(a,tick,TUNE);
        this.rockCells.add(a,p.x,p.y);
        this.maxRockSpeed = Math.max(this.maxRockSpeed,Math.abs(a.vx),Math.abs(a.vy));
      }
    }
    return this.rockCells.near(x,y,radius + this.maxRockSpeed*(tick-this.indexedTick)/TUNE.net.tickHz);
  }
  /** When each asteroid was last hit (performance.now), for the hit flash. */
  readonly asteroidHitAt = new Map<number, number>();
  bullets: VisualBullet[] = [];
  private baseBarrels:number[]=[];
  private fx: NetFx[] = [];
  private rttSmooth = 0;
  /** Asteroids destroyed that split into pieces (test hook). */
  splits = 0;

  // Debug stats.
  rttMs = 0;
  serverTick = 0;
  lastAck = 0;
  get inputSeq(): number {
    return this.seq;
  }
  lastCorrection = 0;
  /** Own-ship snapshots, how many needed a visible correction (>1px), and the largest one. Reset by the test hook. */
  corrections = { snapshots: 0, count: 0, max: 0 };
  bytesIn = 0;
  snapshots = 0;
  /** Anonymous connection health for /netstats (not the in-page tutorial). */
  private readonly stats = new NetStats();
  private statsTimer: ReturnType<typeof setInterval> | null = null;
  /**
   * Link watchdog (owner, 19 December 2026: "the server froze again on laggy internet"). A mobile
   * link can stall with the socket still open, so nothing says it is gone for a long time: the
   * world stops while our ship flies on alone. When nothing has arrived for net.weakLinkMs the
   * flight scene shows a weak-connection pill; after net.deadLinkMs the socket is dropped here and
   * the ship is taken back on a fresh one (the server retires the stalled socket).
   */
  private watchTimer: ReturnType<typeof setInterval> | null = null;
  private lastHeardAt = 0;
  /**
   * From the last snapshot: how many of our acknowledged steps the server flew on a guess (our inputs
   * had not arrived), and whether it will still fly them again with those inputs (server GuessRun,
   * up to net.rewindSteps). Inside that window we keep our own path; past it we fly as the server does.
   */
  serverGuessed = 0;
  serverReplay = false;
  /**
   * Buffer refill (Overwatch, GDC 2017): the server reports the fewest of our inputs it had waiting at a
   * step. If it ran dry within the last clientTune.net.bufferWindowSnapshots snapshots, our input clock
   * runs bufferCatchUp faster until the cushion is back; if it always held more than net.inputBufferSteps,
   * bufferEaseOff slower, trimming the extra delay. clockRate scales the step period (1 = normal).
   */
  clockRate = 1;
  private queuedSamples: number[] = [];
  private lastWatchAt = 0;
  private connectedAt = 0;
  private statsSent = false;

  /** Report this run's connection health (partial every 2 minutes, final when the run ends). */
  reportStats(final = false): void {
    if (this.planet === TUTORIAL || this.statsSent) return;
    if (final) { this.statsSent = true; if (this.statsTimer) clearInterval(this.statsTimer); }
    this.stats.send(this.stats.summary({ planet: this.planet, corrections: this.corrections.count, maxCorrection: this.corrections.max, resumes: this.resumes, kBytes: this.bytesIn / 1024, close: this.closeInfo?.code ?? 0, touch: 'ontouchstart' in globalThis }));
  }

  /** Clan home planet layout (null on open planets): docking is predicted like the server's. */
  readonly layout: BaseLayout | null;
  constructor(
    readonly planet: PlanetId,
    private readonly name = '',
    /** Our demo clan (0: none). Sent on joining; the room trusts it in Clan planets v0. */
    readonly clan = 0,
    /** How to open the connection (the tutorial planet uses a local in-page room). */
    private readonly transport: (url: string) => WebSocket = (url) => new WebSocket(url),
    /** Arena: the match room and our one-use seat ticket from the lobby. */
    private readonly seat: { match: string; ticket: string } | null = null,
  ) {
    this.layout = baseLayout(planet, TUNE);
  }
  /** Clan treasury of this home planet, as last heard; and our last unload into it. */
  treasury: { clan: number; total: number } | null = null;
  deposited: { amount: number; at: number } | null = null;
  /** Our ship is docked on one of our clan's pads (predicted). */
  get docked(): boolean {
    return !!this.predicted && isDocked(this.layout, this.clan, this.predicted, TUNE);
  }
  /** Lowest speed our ship may slow to right now (0 over our clan's landing pad). */
  get speedFloorNow(): number {
    return this.predicted ? this.floor(this.predicted) : TUNE.ship.minSpeed;
  }
  get freeWarp():boolean{return (this.planet==='crimson'||this.planet==='azure')&&freeHomeWarp(this.layout,!!this.siege,false);}
  private predictStep(s:ShipState,input:ShipInput):void{
    if(this.freeWarp)s.lockdown=0;
    stepShip(s,input,stepSeconds(TUNE),TUNE,this.floor(s));
  }
  private floor(s: ShipState): number {
    return speedFloor(this.layout, this.clan, s, TUNE);
  }

  /** Server-cleaned roster freezes the equipped evolution for this run. */
  get equippedEvolution():0|1|null{return this.cards.includes(10)?0:this.cards.includes(11)?1:null;}
  private readonly disabledEvolutions = loadSave().disabledEvolutions;
  private readonly runLook=structuredClone(loadSave().look??{});
  connect(resume = false): void {
    const url = `${serverOrigin()}/ws/${this.planet}?v=${PROTOCOL_VERSION}${this.name ? `&name=${encodeURIComponent(this.name)}` : ''}${resume && this.resumeToken ? `&resume=${encodeURIComponent(this.resumeToken)}` : ''}${this.clan ? `&clan=${this.clan}` : ''}${this.seat ? `&match=${encodeURIComponent(this.seat.match)}&ticket=${encodeURIComponent(this.seat.ticket)}` : ''}`;
    const ws = this.transport(url);
    this.connectedAt = performance.now();
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    let opened = false;
    ws.addEventListener('open', () => {
      if (this.ws !== ws) return;
      opened = true;
      this.status = 'open';
      if (resume) {
        // Same ship: whatever was predicted while away is stale; the next snapshot is the truth.
        this.pending = [];
        this.accumulator = 0;
        this.visualError = { x: 0, y: 0, heading: 0 };
        this.lastStep = { x: 0, y: 0, heading: 0, travel: 0 };
        this.resuming = true;
      } else {
        // Name our bank account first, so the room can credit an extraction to it.
        const secret = loadSave().account?.secret;
        if (secret) ws.send(JSON.stringify({ type: 'auth', secret, look: this.runLook, disabledEvolutions: this.disabledEvolutions }));
      }
      this.ping();
      this.pingTimer = setInterval(() => this.ping(), clientTune.net.pingIntervalMs);
      this.lastHeardAt = this.lastWatchAt = performance.now();
      this.serverGuessed = 0;
      this.serverReplay = false;
      this.clockRate = 1;
      this.queuedSamples = [];
      if (this.planet !== TUTORIAL) this.watchTimer ??= setInterval(() => this.watch(), 250);
      this.statsTimer ??= setInterval(() => this.reportStats(), 120000);
    });
    ws.addEventListener('message', (e) => {
      // A stalled socket we already gave up on can still deliver late; only the current one counts.
      if (this.ws !== ws) return;
      this.lastHeardAt = performance.now();
      const data=e.data;
      const receive=():void=>{
        if(typeof data==='string'){
          try{const msg=JSON.parse(data);if(msg.type==='config')this.serverLagComp=msg.lagComp===1;if(msg.type==='config'&&applyServerConfig(msg.record)){this.pending=[];this.accumulator=0;this.visualError={x:0,y:0,heading:0};this.lastStep={x:0,y:0,heading:0,travel:0};}else this.handleText(msg);}
          catch{ws.close(CLOSE.BAD_PROTOCOL,'invalid server settings');}return;
        }
        if(data instanceof ArrayBuffer)this.receive(data);
      };
      // Preserve config/snapshot ordering even in the artificial-lag test mode.
      if(SIM_LAG_MS>0)setTimeout(receive,SIM_LAG_MS);else receive();
    });
    ws.addEventListener('close', (e) => {
      if (this.ws !== ws) return;
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = null;
      this.closeInfo = { code: e.code, reason: e.reason };
      const final: Partial<Record<number, NetStatus>> = { [CLOSE.ROOM_FULL]: 'full', [CLOSE.DESTROYED]: 'destroyed', [CLOSE.EXTRACTED]: 'extracted', [CLOSE.RESUME_LOST]: 'lost', [CLOSE.BAD_PROTOCOL]: 'closed', 1008: 'closed' , [CLOSE.WAR_LOCKED]: 'closed', [CLOSE.NEED_CLAN]: 'closed', [CLOSE.ROUND_OVER]: 'closed', [CLOSE.WAR_RESETTING]: 'closed', [CLOSE.ARENA_OVER]: 'closed', [CLOSE.ARENA_TICKET]: 'closed', [CLOSE.SUPERSEDED]: 'closed' };
      const now = performance.now();
      // A server update restarts the room: our ship is gone and the room says why (server/src/room.ts).
      if (e.code === CLOSE.RESUME_LOST && e.reason === SERVER_RESTARTED) {
        endRun(this.resumeToken);
        this.status = 'restarted';
        this.reportStats(true);
        return;
      }
      // Refused before it opened: the server may have moved to a newer protocol (it answers 409).
      if (!opened && !this.leaving && this.planet !== TUTORIAL) void this.checkOutdated();
      if (final[e.code] || this.leaving || !this.resumeToken) {
        endRun(this.resumeToken);
        this.status = final[e.code] ?? 'closed';
        this.reportStats(true);
        return;
      }
      this.retake(1000);
    });
  }

  /** Dropped: try to take the ship back until the room's grace period runs out. */
  private retake(afterMs: number): void {
    const now = performance.now();
    this.stats.drops++;
    this.stats.resetGap();
    if (this.status !== 'reconnecting') this.resumeDeadline = now + this.graceSeconds * 1000;
    if (now >= this.resumeDeadline) {
      this.status = 'closed';
      return;
    }
    this.status = 'reconnecting';
    setTimeout(() => { if (!this.leaving && this.status === 'reconnecting') this.connect(true); }, afterMs);
  }

  /** Watchdog tick (see watchTimer): give up on a socket that has gone silent. */
  private watch(): void {
    const now = performance.now();
    // A throttled or frozen page (background tab, a long hitch) runs this late: queued messages have
    // not been read yet, so the silence is ours, not the link's. Start counting again.
    if (now - this.lastWatchAt > 1000) this.lastHeardAt = Math.max(this.lastHeardAt, now - 250);
    this.lastWatchAt = now;
    const ws = this.ws, dead = clientTune.net.deadLinkMs;
    if (!ws || this.leaving || !this.resumeToken) return;
    // A retake that hangs while connecting (the link is still down) is tried again, not waited on.
    const hung = this.status === 'reconnecting' && ws.readyState === WebSocket.CONNECTING && now - this.connectedAt > dead;
    // Silent both ways, or only our way: snapshots still come but the server has been guessing our inputs.
    const silent = now - this.lastHeardAt >= dead || this.serverGuessed * STEP_MS >= dead;
    if (!hung && (this.status !== 'open' || !silent)) return;
    this.ws = null;
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = null;
    try { ws.close(1000, 'link stalled'); } catch { /* already closing */ }
    this.retake(0);
  }

  /**
   * Whether the link looks stalled right now: nothing heard from the server for net.weakLinkMs, or
   * the server has been flying our ship on guesses for that long (our inputs are not reaching it).
   */
  get weakLink(): boolean {
    if (this.status !== 'open' || this.planet === TUTORIAL || this.lastHeardAt === 0) return false;
    const weak = clientTune.net.weakLinkMs;
    return performance.now() - this.lastHeardAt > weak || this.serverGuessed * STEP_MS > weak;
  }

  /**
   * Past the server's replay window with our inputs still missing, the server flies the ship
   * hands-off (net.silentInputIdleSeconds). We fly it the same way, so the two agree and nothing
   * snaps when the link comes back; the WEAK CONNECTION pill says why the controls are not answering.
   */
  get handsOff(): boolean {
    return this.status === 'open' && !this.serverReplay && this.serverGuessed > Math.round(TUNE.net.silentInputIdleSeconds * TUNE.net.tickHz);
  }
  private steer(input: ShipInput): ShipInput {
    return this.handsOff ? { ...input, turn: 0, aim: NaN, thrust: 0, fire: false, dash: false, missile: false, mine: false, warp: false } : input;
  }

  /** Ask the server which protocol it speaks; a different one means this page is out of date. */
  private checkingOutdated = false;
  private async checkOutdated(): Promise<void> {
    if (this.checkingOutdated || this.status === 'outdated') return;
    this.checkingOutdated = true;
    try {
      const r = await fetch(`${serverOrigin().replace(/^ws/, 'http')}/health`, { cache: 'no-store' });
      const protocol = Number(((await r.json()) as { protocol?: unknown }).protocol);
      if (Number.isFinite(protocol) && protocol !== PROTOCOL_VERSION && !this.leaving && this.status !== 'open') {
        endRun(this.resumeToken);
        this.leaving = true;
        this.status = 'outdated';
        this.ws?.close();
      }
    } catch {
      // Unreachable or an older server without CORS on /health: keep the usual reconnect.
    } finally {
      this.checkingOutdated = false;
    }
  }

  /** Seconds left to take the ship back while reconnecting. */
  get resumeSecondsLeft(): number {
    return Math.max(0, Math.ceil((this.resumeDeadline - performance.now()) / 1000));
  }

  close(): void {
    this.reportStats(true);
    this.leaving = true;
    endRun(this.resumeToken);
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.watchTimer) clearInterval(this.watchTimer);
    this.watchTimer = null;
    this.ws?.close();
  }

  /** Take over a run another tab of this browser is flying (same ship, same haul). */
  takeOver(token: string): void {
    this.resumeToken = token;
    this.resumeDeadline = performance.now() + Math.max(1, this.graceSeconds || 10) * 1000;
    this.connect(true);
  }

  private send(buf: ArrayBuffer | string): void {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (SIM_LAG_MS > 0) setTimeout(() => ws.readyState === WebSocket.OPEN && ws.send(buf), SIM_LAG_MS);
    else ws.send(buf);
  }

  private ping(): void {
    // The view lag lets the server check our shots where we saw the targets (lag compensation).
    this.send(encodePing(MSG.PING, performance.now(), this.clockOffset === null || !this.serverLagComp ? undefined : this.viewLagMs()));
  }

  /** Roster, deaths and pickups arrive as JSON text frames. */
  /** Smooth authoritative pickup movement over one snapshot interval; no client reward simulation. */
  pickupPosition(k:{x:number;y:number;fromX?:number;fromY?:number;movedAt?:number},now=performance.now()):{x:number;y:number}{
    if(k.movedAt===undefined)return{x:k.x,y:k.y};
    const f=Math.max(0,Math.min(1,(now-k.movedAt)/(1000/TUNE.net.snapshotHz)));
    return{x:wrap((k.fromX??k.x)+wrapDelta(k.x,k.fromX??k.x,TUNE.world.width)*f,TUNE.world.width),y:wrap((k.fromY??k.y)+wrapDelta(k.y,k.fromY??k.y,TUNE.world.height)*f,TUNE.world.height)};
  }

  private handleText(msg: { type?: string; id?: number; power?: number; kills?: number; ships?: { id: number; x: number; y: number }[]; x?: number; y?: number; blasts?: { x: number; y: number; r: number; kind: 'missile' | 'mine'; shot: boolean }[]; zaps?: { owner: number; points: { x: number; y: number }[] }[]; wells?: { id: number; seconds: number }[]; rams?: { id: number; target: number; x: number; y: number }[]; hits?: { id: number; x: number; y: number; shielded: boolean; hull?: boolean; broke?: boolean }[]; players?: RosterEntry[]; deaths?: { id: number; x: number; y: number; killer: number; by?: string }[]; add?: { id: number; x: number; y: number; kind: PickupKind; value: number;mined?:boolean }[];move?:{id:number;x:number;y:number;value:number}[]; r?: number; seconds?: number; salvage?: number; amount?: number; balance?: number | null; error?: string; remove?: { id: number; by: number }[] }): void {
    if (msg.type === 'siege') {
      this.siege = msg as unknown as SiegeView;
      return;
    }
    if (msg.type === 'arena') {
      this.arena = msg as unknown as ArenaView;
      return;
    }
    if (msg.type === 'arenaEnd') {
      this.arenaResult = String((msg as { result?: unknown }).result ?? '');
      return;
    }
    if (msg.type === 'warDown') {
      this.warDown = { until: performance.now() + (Number(msg.seconds) || 0) * 1000 };
      return;
    }
    if (msg.type === 'warUp') {
      // A new ship at our side's spawn: the next snapshot is the truth.
      this.warDown = null;
      this.pending = [];
      this.accumulator = 0;
      this.visualError = { x: 0, y: 0, heading: 0 };
      this.lastStep = { x: 0, y: 0, heading: 0, travel: 0 };
      this.resuming = true;
      return;
    }
    if (msg.type === 'treasury') {
      this.treasury = { clan: Number((msg as { clan?: unknown }).clan) || 0, total: Number((msg as { total?: unknown }).total) || 0 };
    } else if (msg.type === 'deposited') {
      this.deposited = { amount: Number(msg.amount) || 0, at: performance.now() };
    } else if (msg.type === 'resume' && typeof (msg as { token?: unknown }).token === 'string') {
      this.resumeToken = (msg as { token: string }).token;
      this.graceSeconds = Number(msg.seconds) || 0;
      if (this.shareRun) announceRun({ planet: this.planet, token: this.resumeToken });
    } else if (msg.type === 'roster' && Array.isArray(msg.players)) {
      this.roster = new Map(msg.players.map((p) => [p.id, p]));
    } else if (msg.type === 'cards' && Array.isArray((msg as { cards?: unknown }).cards)) {
      // Run levels: the level cards on offer now (empty when none), and the pick count they answer.
      this.cards = ((msg as { cards: unknown[] }).cards).map(Number).filter((c) => Number.isInteger(c)).slice(0, 3);
      this.cardPicks = Number((msg as { picks?: unknown }).picks) || 0;
    } else if (msg.type === 'extracted') {
      this.extracted = { power: Number(msg.power) || 0, kills: Number(msg.kills) || 0, salvage: Number(msg.salvage) || 0 };
    } else if (msg.type === 'banked') {
      this.banked = { amount: Number(msg.amount) || 0, balance: typeof msg.balance === 'number' ? msg.balance : null, error: typeof msg.error === 'string' ? msg.error : '' };
    } else if (msg.type === 'hotzone') {
      this.hotZone = { x: Number(msg.x) || 0, y: Number(msg.y) || 0, r: Number(msg.r) || 0, movesAt: performance.now() + (Number(msg.seconds) || 0) * 1000 };
    } else if (msg.type === 'warpouts' && Array.isArray(msg.ships)) {
      for (const w of msg.ships) {
        this.fx.push({ kind: 'warpout', x: w.x, y: w.y });
        this.remotes.delete(w.id);
      }
    } else if (msg.type === 'bounty' && typeof msg.id === 'number') {
      this.bounty = msg.id ? { id: msg.id, x: Number(msg.x) || 0, y: Number(msg.y) || 0 } : null;
    } else if (msg.type === 'deaths' && Array.isArray(msg.deaths)) {
      for (const d of msg.deaths) {
        // Kill feed (owner, 4 December 2026): who destroyed whom, newest last, a few seconds each.
        const victim = this.roster.get(d.id), killer = d.killer ? this.roster.get(d.killer) : undefined;
        // The weapon (owner, 17 December 2026: who killed who with what); older servers send none.
        const weapon = KILL_WEAPONS.includes(d.by as KillWeapon) ? d.by as KillWeapon : d.killer ? 'gun' : 'rock';
        if (victim) this.killFeed = [...this.killFeed, { killerId: d.killer, killer: killer?.name ?? '', killerSide: killer?.clan ?? 0, victimId: d.id, victim: victim.name, victimSide: victim.clan ?? 0, weapon, at: performance.now() }].slice(-5);
        this.recentlyDead.set(d.id, performance.now());
        const buf=this.remotes.get(d.id)?.buf;
        const state=d.id===this.myId?this.predicted:buf?.[buf.length-1]?.s;
        this.fx.push({ kind: 'explosion',id:d.id,ship:state?copyShip(state):undefined, x: d.x, y: d.y, killer: d.killer });
        this.remotes.delete(d.id);
        // At war (Warzone) and in the Arena the pilot keeps the seat and respawns: no death screen.
        // The Arena sends no siege state, so it once fell through to the death screen, whose RESPAWN
        // asked for a seat the match had already used up (owner, 19 December 2026: "I died once on
        // arena and I got booted"). The server's warDown, sent the same tick, sets the real countdown.
        const atWar = this.siege?.phase === 'war' || this.siege?.phase === 'release';
        const respawns = atWar || isArenaPlanet(this.planet);
        if (d.id === this.myId && respawns) this.warDown ??= { until: performance.now() + (atWar ? 15000 : TUNE.arena.respawnSeconds * 1000) };
        else if (d.id === this.myId) this.death = { x: d.x, y: d.y, killer: d.killer, killerName: this.roster.get(d.killer)?.name ?? '' };
      }
    } else if (msg.type === 'hits' && Array.isArray(msg.hits)) {
      for (const h of msg.hits) {
        if ((h as { by?: number }).by === this.myId && h.id !== this.myId) { this.engaged.set(h.id, performance.now()); this.fx.push({ kind: 'landed', id: h.id, x: h.x, y: h.y, hull: h.hull === true || (h.hull === undefined && !h.shielded), broke: !!h.broke, dmg: hitDamage(h) }); }
        if (h.shielded) this.fx.push({ kind: 'shield', id: h.id, x: h.x, y: h.y, dmg: hitDamage(h) });
        if (h.broke) this.fx.push({ kind: 'shieldBreak', id: h.id, x: h.x, y: h.y });
        if (h.hull===true || (h.hull===undefined && !h.shielded)) this.fx.push({ kind: 'hull', id: h.id, x: h.x, y: h.y });
      }
    } else if (msg.type === 'zaps' && Array.isArray(msg.zaps)) {
      for (const z of msg.zaps) if (Array.isArray(z.points)) this.fx.push({ kind: 'zap', owner: Number(z.owner) || 0, points: z.points.slice(0, 12).map((p) => ({ x: Number(p.x) || 0, y: Number(p.y) || 0 })) });
    } else if (msg.type === 'wells' && Array.isArray(msg.wells)) {
      for (const w of msg.wells) this.fx.push({ kind: 'well', id: Number(w.id) || 0, seconds: Math.min(30, Number(w.seconds) || 0) });
    } else if (msg.type === 'blasts' && Array.isArray(msg.blasts)) {
      for (const b of msg.blasts) this.fx.push({ kind: 'blast', x: b.x, y: b.y, r: b.r, ordnance: b.kind, shot: b.shot });
    } else if (msg.type === 'chat' || msg.type === 'chatlog') {
      const raw = msg as { line?: ChatLine; lines?: ChatLine[] };
      const add = (msg.type === 'chat' ? [raw.line] : raw.lines ?? []).filter((l): l is ChatLine => !!l && typeof l.mid === 'number' && typeof l.text === 'string');
      const heard = performance.now();
      // History sent on joining counts as already old, so it shows in the open log but does not pop up.
      const lines = add.map((l) => ({ ...l, name: cleanChat(l.name, 16), text: cleanChat(l.text, 300), heard: msg.type === 'chat' ? heard : -Infinity }));
      // A rejoin sends the history again: keep each line once.
      const have = new Set(this.chatLines.map((l) => l.mid));
      this.chatLines = [...this.chatLines, ...lines.filter((l) => !have.has(l.mid))].slice(-60);
    } else if (msg.type === 'chatSlow') {
      this.chatSlowAt = performance.now();
    } else if (msg.type === 'reported') {
      const mid = (msg as { mid?: unknown }).mid;
      if (typeof mid === 'number') this.reportedLines.add(mid);
    } else if (msg.type === 'quick') {
      const q = msg as { id?: unknown; entry?: unknown };
      if (typeof q.id === 'number' && typeof q.entry === 'number' && quickText(q.entry) !== null) {
        const name = this.roster.get(q.id)?.name ?? '';
        this.quickChats = [...this.quickChats, { id: q.id, name, entry: q.entry, at: performance.now() }].slice(-12);
      }
    } else if (msg.type === 'rams' && Array.isArray(msg.rams)) {
      for (const r of msg.rams) this.fx.push({ kind: 'ram', id:r.id, x: r.x, y: r.y });
    } else if (msg.type === 'pickups') {
      for (const k of msg.add ?? []) this.pickups.set(k.id, k);
      for(const m of msg.move??[]){const k=this.pickups.get(m.id);if(!k)continue;const now=performance.now(),p=this.pickupPosition(k,now);k.fromX=p.x;k.fromY=p.y;k.movedAt=now;k.x=m.x;k.y=m.y;k.value=m.value;}
      for (const g of msg.remove ?? []) {
        const k = this.pickups.get(g.id);
        this.pickups.delete(g.id);
        if (k && g.by === this.myId) this.fx.push({ kind: 'collected', pickup: k.kind, value: k.value, x: k.x, y: k.y });
        if (k && g.by) this.fx.push({ kind: k.kind === 'mineral' ? 'mineral' : k.kind === 'salvage' ? 'gold' : k.kind==='fuel'?'fuel':'heal', x: k.x, y: k.y });
      }
    }
  }

  private receive(data: ArrayBuffer): void {
    this.bytesIn += data.byteLength;
    if(data.byteLength&&new DataView(data).getUint8(0)===MSG.WINGS){
      this.wings=readWings(data,this.wings);return;
    }
    const msg = decodeServer(data);
    if (msg) this.handle(msg);
  }

  private handle(msg: ServerMessage): void {
    if (msg.type === MSG.PONG) {
      this.rttMs = performance.now() - msg.clientTime;
      this.stats.addRtt(this.rttMs);
      this.rttSmooth = this.rttSmooth ? this.rttSmooth + (this.rttMs - this.rttSmooth) * 0.2 : this.rttMs;
      return;
    }
    if (msg.type === MSG.ASTEROIDS) {
      for (const a of msg.asteroids) {
        const old = this.asteroids.get(a.id);
        if (old && a.hp < old.hp) this.asteroidHitAt.set(a.id, performance.now());
        if(richCrystalHit(old,a)){
          const p=asteroidPos(a,this.asteroidTick(),TUNE);
          this.fx.push({kind:'crystal',mode:'hit',id:a.id,size:a.size,x:p.x,y:p.y,vx:a.vx,vy:a.vy});
        }
        this.indexedTick = -Infinity;
        this.asteroids.set(a.id, a);
      }
      return;
    }
    if (msg.type === MSG.GONE) {
      for (const g of msg.gone) {
        const a = this.asteroids.get(g.id);
        if (!a) continue;
        this.indexedTick = -Infinity;
        this.asteroids.delete(g.id);
        this.asteroidHitAt.delete(g.id);
        this.fx.push({ kind: 'burst', x: g.x, y: g.y, size: a.size });
        if(a.rich)this.fx.push({kind:'crystal',mode:'split',id:a.id,size:a.size,x:g.x,y:g.y,vx:a.vx,vy:a.vy});
        if (a.size < 2) this.splits++;
      }
      return;
    }
    if (msg.type === MSG.SHOTS) {
      for (const s of msg.shots) {
        if (s.side >= BASE_TURRET_SIDE) {
          // Clan base turret (owner, Clan planets v0): a heavy bolt, and the turret turns to fire.
          const life = ((TUNE.heavyTower.range + 60) / TUNE.heavyTower.speed) * 1000;
          const index=s.side-BASE_TURRET_SIDE,barrel=1-(this.baseBarrels[index]??0);this.baseBarrels[index]=barrel;
          this.bullets.push({ x: s.x, y: s.y, vx: s.vx, vy: s.vy, life, mine: false, look: 1,tower:{x:s.x,y:s.y,lateral:barrel===0?-8:8,duration:life} });
          this.fx.push({ kind: 'baseTurret', index: s.side - BASE_TURRET_SIDE, angle: Math.atan2(s.vy, s.vx),barrel });
          continue;
        }
        if (s.side >= TURRET_SIDE) {
          const life = ((Math.max(TUNE.turret.range,TUNE.ciws.range)+60)/Math.max(1,Math.hypot(s.vx,s.vy))) * 1000;
          this.bullets.push({ x: s.x, y: s.y, vx: s.vx, vy: s.vy, life, mine: s.owner === this.myId, small: true });
          if(s.side<ESCORT_SIDE)this.fx.push({ kind: 'turret', id: s.owner, index: s.side - TURRET_SIDE, angle: Math.atan2(s.vy, s.vx) });
          continue;
        }
        const buf = this.remotes.get(s.owner)?.buf;
        const shooter = buf && buf.length ? buf[buf.length - 1].s : null;
        this.bullets.push({ x: s.x, y: s.y, vx: s.vx, vy: s.vy, life: primaryLife(shooter?.chassis,TUNE,shooter?.loadout ?? 0) * STEP_MS, mine: false, spread: !!shooter && weaponIn(shooter, 0)===1,rail:!!shooter&&weaponIn(shooter,0)===2, tier:shooter?.damageTier, look: shotLook(shooter?.damageTier ?? 0) });
        this.fx.push({ kind: 'shot', id: s.owner, side: s.side });
      }
      return;
    }
    if (msg.type === MSG.WELCOME) {
      if (this.resuming && msg.id === this.myId) this.resumes++;
      this.resuming = false;
      this.wings=new Map();
      this.myId = msg.id;
      return;
    }
    if (msg.type === MSG.ORDNANCE) {
      // Missiles and mines near us; each list replaces the last. Kept with the arrival time so the
      // scene can carry missiles forward between snapshots.
      const now = performance.now();
      this.ordnance = new Map(msg.items.map((o) => [o.id, { ...o, at: now }]));
      return;
    }
    this.snapshots++;
    this.stats.addSnapshot(performance.now());
    this.serverTick = msg.tick;
    const now = performance.now();
    this.lastAck = msg.ackSeq;
    this.serverGuessed = msg.guessed;
    this.serverReplay = msg.replay;
    this.noteQueued(msg.queued);
    const serverMs = msg.tick * STEP_MS;
    // The smallest observed (server - local) is the least delayed sample; drift slowly toward newer ones.
    const sample = serverMs - now;
    if (this.clockOffset === null || sample > this.clockOffset) this.clockOffset = sample;
    else this.clockOffset += (sample - this.clockOffset) * 0.02;
    this.adaptDelay(this.clockOffset - sample);

    const seen = new Set<number>();
    for (const s of msg.ships) {
      seen.add(s.id);
      if (s.id === this.myId) this.reconcile(s, msg.ackSeq);
      else this.bufferRemote(s, serverMs, now);
    }
  }

  private noteQueued(queued: number): void {
    const t = clientTune.net, window = Math.max(1, Math.round(t.bufferWindowSnapshots));
    this.queuedSamples.push(queued);
    while (this.queuedSamples.length > window) this.queuedSamples.shift();
    // Mid-stall the reading says nothing about the cushion (nothing is arriving), and running fast then
    // would only pile inputs up for the moment the link comes back: hold the normal rate.
    if (this.queuedSamples.length < window || this.serverGuessed > TUNE.net.maxQueuedInputs) { this.clockRate = 1; return; }
    const low = Math.min(...this.queuedSamples);
    this.clockRate = low < 1 ? 1 - t.bufferCatchUp : low > TUNE.net.inputBufferSteps ? 1 + t.bufferEaseOff : 1;
  }

  private reconcile(auth: SnapshotShip, ackSeq: number): void {
    this.pending = this.pending.filter((i) => i.seq > ackSeq);
    const replay = copyShip(auth);
    for (const input of this.pending) this.predictStep(replay,this.steer(input));
    if (!this.predicted) {
      this.predicted = replay;
      return;
    }
    if (this.serverGuessed > 0 && this.serverReplay) {
      // The server is guessing our inputs and will fly them again once they arrive (server GuessRun):
      // its ship is a stand-in, so keep where we flew. Everything else (hull, heat, charges) is the server's.
      const p = this.predicted;
      Object.assign(replay, { x: p.x, y: p.y, heading: p.heading, speed: p.speed, travelHeading: p.travelHeading });
      this.lastCorrection = 0;
      this.corrections.snapshots++;
      this.predicted = replay;
      return;
    }
    const ex = wrapDelta(this.predicted.x, replay.x, W);
    const ey = wrapDelta(this.predicted.y, replay.y, H);
    const eh = angleDelta(this.predicted.heading, replay.heading);
    this.lastCorrection = Math.hypot(ex, ey);
    this.corrections.snapshots++;
    if (this.lastCorrection > 1) this.corrections.count++;
    this.corrections.max = Math.max(this.corrections.max, this.lastCorrection);
    if (this.lastCorrection > clientTune.net.snapCorrectionAbove) {
      this.visualError = { x: 0, y: 0, heading: 0 };
      this.lastStep = { x: 0, y: 0, heading: 0, travel: 0 };
    } else {
      this.visualError.x += ex;
      this.visualError.y += ey;
      this.visualError.heading += eh;
    }
    this.predicted = replay;
  }

  /** How far in the past other ships are drawn (ms); adapts to snapshot lateness. */
  interpDelay = clientTune.net.interpDelayMs;
  private lateness: number[] = [];
  /**
   * Keep the delay just above how late snapshots arrive (95th percentile of the last 90, plus one
   * snapshot interval and a margin), so the next snapshot is nearly always there when it is needed.
   * Moves gradually, so other ships never visibly speed up or slow down.
   */
  private adaptDelay(late: number): void {
    const n = clientTune.net;
    this.lateness.push(Math.max(0, late));
    if (this.lateness.length > 90) this.lateness.shift();
    const sorted = [...this.lateness].sort((a, b) => a - b);
    const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    const want = Math.max(n.interpDelayMs, Math.min(n.interpDelayMaxMs, 1000 / TUNE.net.snapshotHz + p95 + n.interpMarginMs));
    this.interpDelay += (want - this.interpDelay) * (want > this.interpDelay ? 0.2 : 0.02);
  }

  /**
   * How far behind the present other ships are drawn, as our shots see it (ms): the interpolation
   * delay, plus the round trip and the server's input buffer before a shot fired now exists. Sent
   * with each ping; the server checks our gun shots against ships that many ms ago (capped).
   */
  viewLagMs(): number {
    return Math.min(400, this.interpDelay + this.rttSmooth + TUNE.net.inputBufferSteps * STEP_MS);
  }

  private bufferRemote(s: SnapshotShip, serverMs: number, now: number): void {
    if (s.hp <= 0) return;
    const died = this.recentlyDead.get(s.id);
    if (died !== undefined) {
      if (now - died < clientTune.net.deadIgnoreMs) return;
      this.recentlyDead.delete(s.id);
    }
    let r = this.remotes.get(s.id);
    if (!r) {
      r = { buf: [], lastSeen: now };
      this.remotes.set(s.id, r);
    }
    r.lastSeen = now;
    r.buf.push({ t: serverMs, s: copyShip(s) });
    if (r.buf.length > 30) r.buf.shift();
  }

  private lastFrameAt = 0;

  /**
   * Advance the local fixed-step prediction. Call once per frame. Uses the real clock, not the
   * engine's frame delta: Phaser smooths its delta and under-reports time when the frame rate drops,
   * which made a 37 fps client send 22 inputs a second to a server consuming 30.
   */
  holdLocalFrame():void { this.lastFrameAt=performance.now(); }

  update(input: { turn: number; aim: number; thrust: number; dash: boolean; fire: boolean; missile: boolean; mine: boolean; warp: boolean }): void {
    const now = performance.now();
    const deltaMs = this.lastFrameAt ? now - this.lastFrameAt : 0;
    this.lastFrameAt = now;
    // A dash pressed between two fixed steps is kept for the next step.
    this.dashQueued ||= input.dash;
    this.missileQueued ||= input.missile;
    this.mineQueued ||= input.mine;
    this.warpQueued ||= input.warp;
    if (this.predicted && this.status === 'open' && !this.death && !this.extracted) {
      this.accumulator += Math.min(deltaMs, 250);
      const period = STEP_MS * this.clockRate;
      while (this.accumulator >= period) {
        this.accumulator -= period;
        // Round to the 32-bit floats that go on the wire, so prediction uses exactly what the server gets.
        const cmd: ShipInput = { seq: ++this.seq, turn: Math.fround(input.turn), aim: Math.fround(input.aim), thrust: Math.fround(input.thrust), dash: this.dashQueued, fire: input.fire, missile: this.missileQueued, mine: this.mineQueued, warp: this.warpQueued };
        this.dashQueued = false;
        this.missileQueued = false;
        this.mineQueued = false;
        this.warpQueued = false;
        this.pending.push(cmd);
        if (this.pending.length > 120) this.pending.shift();
        this.send(encodeInput(cmd));
        const shots = this.predicted.shots;
        const was = { x: this.predicted.x, y: this.predicted.y, heading: this.predicted.heading, travel: this.predicted.travelHeading ?? this.predicted.heading };
        this.predictStep(this.predicted,this.steer(cmd));
        this.noteStep(was, this.predicted);
        // Our own bullets keep the gun's own rhythm. A snapshot rebuilds the prediction from the
        // server's ship, and while our inputs are not reaching the server (a stalled upload) that ship
        // is not firing, so its cooldown reads ready every step: without this gate every step drew a
        // shot (owner, 19 December 2026: "it can shoot without CD for a while").
        const gunReady = this.seq >= this.nextLocalShot;
        if (this.predicted.shots !== shots && gunReady) this.nextLocalShot = this.seq + Math.max(1, this.predicted.fireCd);
        if (this.predicted.shots !== shots && gunReady) {
          // Our own bullet appears at once; the server fires its real one when this input arrives.
          // Same aim assist as the server, against where this client sees the targets.
          // Ships where we see them: the server checks our shots there too (lag compensation).
          const targets = [
            ...this.remoteRender().map((r) => ({ x: r.s.x, y: r.s.y, ship: true, ...shipVelocity(r.s) })),
            ...this.asteroidRender().map((r) => ({ x: r.x, y: r.y, ship: false, vx: r.a.vx, vy: r.a.vy })),
          ];
          // Spread shot (Primary slot weapon) predicts its whole fan, as the server fires it.
          const volley = muzzleVolley(this.predicted, TUNE, targets);
          for (const shot of volley) this.bullets.push({ x: shot.x, y: shot.y, vx: shot.vx, vy: shot.vy, life: primaryLife(this.predicted.chassis,TUNE,this.predicted.loadout ?? 0) * STEP_MS, mine: true, spread: volley.length > 1,rail:weaponIn(this.predicted,0)===2, tier:this.predicted.damageTier, look: shotLook(this.predicted.damageTier) });
          this.fx.push({ kind: 'shot', id: this.myId, side: volley[0].side });
        }
      }
    }
    this.stepBullets(deltaMs);
    const k = Math.pow(1 - clientTune.net.correctionDecay, deltaMs / 16.67);
    this.visualError.x *= k;
    this.visualError.y *= k;
    this.visualError.heading *= k;
    for (const [id, r] of this.remotes) if (now - r.lastSeen > clientTune.net.remoteTimeoutMs) this.remotes.delete(id);
    for (const [id, at] of this.recentlyDead) if (now - at > clientTune.net.deadIgnoreMs) this.recentlyDead.delete(id);
  }

  /** The first input step at which our own predicted gun may draw another shot. */
  private nextLocalShot = 0;
  private dashQueued = false;
  private missileQueued = false;
  private mineQueued = false;
  private warpQueued = false;
  /** Missiles and mines near us (server's view), with when each list arrived. */
  ordnance = new Map<number, OrdnanceView & { at: number }>();
  /** The strongest real player carries the bounty (server, twice a second); null when nobody does. */
  bounty: { id: number; x: number; y: number } | null = null;

  /** Level cards offered by the server (sim/levels.ts card numbers) and the pick count they answer. */
  cards: number[] = [];
  cardPicks = 0;

  private pickedAt = -Infinity;
  private pickedFor = -1;
  /** Cards to show: hidden briefly after a pick until the server's answer (a new offer) arrives. */
  get shownCards(): number[] {
    return this.pickedFor === this.cardPicks && performance.now() - this.pickedAt < 1500 ? [] : this.cards;
  }

  /** Pick level card index i (sent once per offer; the pick count stops a double tap picking twice). */
  pickCard(i: number): void {
    const card = this.shownCards[i];
    if (card === undefined) return;
    this.buy(card, this.cardPicks);
    this.pickedFor = this.cardPicks;
    this.pickedAt = performance.now();
  }

  /**
   * Send a quick-chat line or emote (sim/quickChat.ts). The server relays it to the room, at most one
   * per tune.json quickChat.cooldownSeconds; returns false while that cooldown runs here.
   */
  sendQuick(entry: number): boolean {
    if (quickText(entry) === null || this.status !== 'open' || this.death) return false;
    const now = performance.now();
    if (now - this.quickSentAt < TUNE.quickChat.cooldownSeconds * 1000) return false;
    this.quickSentAt = now;
    this.send(encodeQuick(entry));
    return true;
  }

  /** Send a text chat line (the server cleans, filters and rate-limits it). */
  sendChat(text: string): boolean {
    const clean = cleanChat(text, TUNE.chat.maxChars);
    if (!clean || this.status !== 'open') return false;
    this.send(JSON.stringify({ type: 'say', text: clean }));
    return true;
  }

  /** Report a chat line to the owner (the room stores the line it relayed). */
  reportChat(mid: number, reason = ''): void {
    if (this.status === 'open') this.send(JSON.stringify({ type: 'report', mid, reason }));
  }

  /** Ask the server for a shop purchase (it decides); tier is the one on offer, so a double tap buys once. */
  buy(item: number, tier: number): void {
    if (this.status === 'open' && !this.death) this.send(encodeBuy(item, tier));
  }

  /** Move the drawn bullets; one that reaches an asteroid or another ship stops there with a spark. */
  private stepBullets(deltaMs: number): void {
    if (!this.bullets.length) return;
    const dt = deltaMs / 1000;
    const tick = this.asteroidTick();
    const radius = Math.max(...TUNE.asteroid.radius)*Math.max(1,TUNE.asteroid.richRadiusFactor);
    const ships = this.remoteRender().map((r) => r.s);
    this.bullets = this.bullets.filter((b) => {
      b.x = wrap(b.x + b.vx * dt, W);
      b.y = wrap(b.y + b.vy * dt, H);
      b.life -= deltaMs;
      if (b.life <= 0) { this.fx.push({ kind: 'fizzle', x: b.x, y: b.y, angle: Math.atan2(b.vy, b.vx), mine: b.mine, small: !!b.small, spread: !!b.spread, tower: !!b.tower, look: b.look ?? 0 }); return false; }
      const near = (x: number, y: number, r: number): boolean => wrapDelta(b.x, x, W) ** 2 + wrapDelta(b.y, y, H) ** 2 <= r * r;
      const struck = this.nearbyRocks(b.x,b.y,radius,tick).some(a => {
        const pos = asteroidPos(a,tick,TUNE);
        return near(pos.x,pos.y,asteroidRadius(a,TUNE));
      }) || (b.mine && ships.some((s) => near(s.x, s.y, TUNE.ship.radius)));
      if (struck) this.fx.push({ kind: 'spark', x: b.x, y: b.y, angle: Math.atan2(-b.vy,-b.vx) });
      return !struck;
    });
  }

  /**
   * The tick at which to draw asteroids: the server's time when the input we are sending now will
   * be applied (one way trip plus the server's input buffer), so rocks appear where they will be
   * when our steering and shots take effect.
   */
  asteroidTick(): number {
    if (this.clockOffset === null) return 0;
    const ms = performance.now() + this.clockOffset + this.rttSmooth + TUNE.net.inputBufferSteps * STEP_MS;
    return ms / STEP_MS;
  }

  /** Asteroids with their current positions. */
  asteroidRender(view?: {x:number;y:number;radius:number}): { a: Asteroid; x: number; y: number }[] {
    const tick = this.asteroidTick();
    const out: { a: Asteroid; x: number; y: number }[] = [];
    const rocks = view ? this.nearbyRocks(view.x,view.y,view.radius,tick) : this.asteroids.values();
    for (const a of rocks) {
      const p = asteroidPos(a, tick, TUNE);
      if (view && wrapDelta(p.x,view.x,W)**2 + wrapDelta(p.y,view.y,H)**2 > view.radius**2) continue;
      out.push({ a, x: p.x, y: p.y });
    }
    return out;
  }

  drainFx(): NetFx[] {
    const out = this.fx;
    this.fx = [];
    return out;
  }

  /**
   * How far the last fixed step moved our ship. Prediction runs at the 30 Hz tick, so the ship only
   * changed position every 33 ms and the view (centred on it) stepped on 60 Hz and faster screens while
   * rocks and other ships moved every frame (owner, 17 December 2026: delays to the ship's position).
   * ownRender carries the ship on along this step for the time since it, so it moves every frame without
   * drawing it in the past. Cleared on a snap, a respawn or a jump (warp, docking).
   */
  private lastStep = { x: 0, y: 0, heading: 0, travel: 0 };
  private noteStep(was: { x: number; y: number; heading: number; travel: number }, now: ShipState): void {
    const x = wrapDelta(now.x, was.x, W), y = wrapDelta(now.y, was.y, H);
    const far = Math.hypot(x, y) > RENDER_AHEAD_MAX_STEP;
    this.lastStep = far ? { x: 0, y: 0, heading: 0, travel: 0 } : { x, y, heading: angleDelta(now.heading, was.heading), travel: angleDelta(now.travelHeading ?? now.heading, was.travel) };
  }

  /** Share of a fixed step since the last one (0 just after a step, nearly 1 just before the next). */
  private stepShare(): number {
    if (!this.predicted || this.status !== 'open' || this.death || this.extracted) return 0;
    return Math.max(0, Math.min(1, this.accumulator / (STEP_MS * this.clockRate)));
  }

  /** Own ship as it should be drawn: prediction, carried on into the current step, plus the decaying correction. */
  ownRender(): ShipState | null {
    const p = this.predicted;
    if (!p || this.death) return null;
    const k = this.stepShare(), d = this.lastStep;
    return {
      ...p,
      x: wrap(p.x + d.x * k + this.visualError.x, W),
      y: wrap(p.y + d.y * k + this.visualError.y, H),
      heading: p.heading + d.heading * k + this.visualError.heading,
      ...(p.travelHeading !== undefined ? { travelHeading: p.travelHeading + d.travel * k } : {}),
    };
  }

  /** Other ships interpolated at (server now - interpolation delay). */
  remoteRender(): { id: number; s: ShipState }[] {
    if (this.clockOffset === null) return [];
    const t = performance.now() + this.clockOffset - this.interpDelay;
    const out: { id: number; s: ShipState }[] = [];
    for (const [id, r] of this.remotes) {
      const b = r.buf;
      if (!b.length) continue;
      while (b.length >= 3 && b[1].t <= t) b.shift();
      const last = b[b.length - 1];
      if (t >= last.t) {
        // The next snapshot is late: keep the ship moving along its velocity for a moment.
        const dt = Math.min(t - last.t, clientTune.net.extrapolateMs) / 1000, v = shipVelocity(last.s);
        out.push({ id, s: dt > 0 ? { ...last.s, x: wrap(last.s.x + v.vx * dt, W), y: wrap(last.s.y + v.vy * dt, H) } : last.s });
        continue;
      }
      const a = b[0];
      const c = b[1];
      if (!c || t <= a.t) {
        out.push({ id, s: a.s });
        continue;
      }
      const f = Math.min(1, (t - a.t) / Math.max(1, c.t - a.t));
      out.push({
        id,
        s: {
          ...c.s,
          x: wrap(a.s.x + wrapDelta(c.s.x, a.s.x, W) * f, W),
          y: wrap(a.s.y + wrapDelta(c.s.y, a.s.y, H) * f, H),
          heading: a.s.heading + angleDelta(c.s.heading, a.s.heading) * f,
          travelHeading:(a.s.travelHeading??a.s.heading)+angleDelta(c.s.travelHeading??c.s.heading,a.s.travelHeading??a.s.heading)*f,
          arrival: Math.max(0, (a.s.arrival ?? 0) + ((c.s.arrival ?? 0) - (a.s.arrival ?? 0)) * f),
        },
      });
    }
    return out;
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  get remoteCount(): number {
    return this.remotes.size;
  }
}
