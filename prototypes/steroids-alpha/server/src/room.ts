import { ARENA, chatPlanet, isClanId, isWarPlanet,TUTORIAL } from '../../sim/planets';
import { bundledRecord } from '../../sim/liveConfig';
import type { ConfigRecord } from '../../sim/liveConfig';
// One running planet room: the authority for every ship on that planet.
// Players drop in and out at any time; the tick loop runs only while someone is connected.
import { TUNE, stepSeconds } from '../../sim/tune';
import type { Tune } from '../../sim/tune';
import { xpForLevel } from '../../sim/levels';
import { bankedMinerals, copyShip, maxShield, hullCapacity, mineralBalance, stepShip } from '../../sim/ship';
import {EVOLVE_ITEM} from '../../sim/shop';
import { wingFrame } from '../../sim/wingFrame';
import { SPARROW } from '../../sim/chassis';
import type { ShipInput, ShipState } from '../../sim/ship';
import { selectedFighter, cleanLook, evolutionBuild, equippedBuilds } from '../../sim/unlocks';
import type { Look } from '../../sim/unlocks';
import { World } from '../../sim/world';
import { MapCells } from '../../sim/mapCells';
import type { Ordnance, WorldEvents } from '../../sim/world';
import { TURRET_SIDE } from '../../sim/turrets';
import { BOT_NAMES, botThink, newBrain, tutorialBotThink } from '../../sim/bots';
import type { TutorialBotKind } from '../../sim/bots';
import type { BotBrain } from '../../sim/bots';
import { levelsEarned } from '../../sim/levels';
import { cleanChat, filterChat } from '../../sim/chat';
import type { ChatLine } from '../../sim/chat';
import { BUY_BYTES, QUICK_BYTES, INPUT_BYTES, PING_BYTES, PING_LAG_BYTES, CLOSE, MSG, SERVER_RESTARTED, cleanName, decodeClient, encodeAsteroids, encodeGone, encodePing, encodeShots, encodeSnapshot, encodeWelcome, encodeOrdnance } from '../../sim/protocol';
import type { OrdnanceView } from '../../sim/protocol';
import type { SnapshotShip } from '../../sim/protocol';
import { angleDelta, wrap, wrapDelta, wrapDist2 } from '../../sim/wrap';

/** A Cloudflare server-side socket: accepted in this object, not hibernated (the room ticks continuously). */
export interface CfSocket extends WebSocket {
  accept(): void;
}

/** Accept a server-side socket and ask for binary frames as ArrayBuffer (the runtime default can be Blob). */
export function acceptBinary(ws: CfSocket): void {
  ws.accept();
  try {
    ws.binaryType = 'arraybuffer';
  } catch {
    // Older runtimes without settable binaryType: onMessage falls back to reading Blobs in order.
  }
}

/**
 * Steps a pilot's ship flew on a guessed input because the real one had not arrived (owner, 19
 * December 2026: "we need a solution for the twitching and freezing"). Slots startSeq .. startSeq +
 * length - 1 stand in for those inputs. The snapshot acknowledges them all, so the client never
 * replays them on top. Late inputs fill their slots as they arrive. While the run is within
 * net.rewindSteps the ship is then flown again with the real inputs (see Room.rewind), so a short
 * stall loses no steering; a longer one keeps the guesses and the late inputs are dropped.
 */
interface GuessRun {
  startSeq: number;
  length: number;
  /** Slots a late input has filled. */
  filled: number;
  /** Tick the first late input arrived, or -1. Fills that keep trickling in mean a slow sender (forgiven). */
  firstFill: number;
  /** The ship before the first guessed step and each slot's guessed and real input; null once past net.rewindSteps. */
  replay: { base: ShipState; guesses: ShipInput[]; real: (ShipInput | undefined)[]; dirty: boolean } | null;
}

/** Average client messages a second (30 inputs plus pings, buys and chat leave plenty of room). */
const MESSAGE_RATE = 120;
/** Messages a recovering upload may land at once: a 5 s stall is 150 inputs plus its pings. */
const MESSAGE_BURST = 240;

/** One-shot presses never replay: a dropped or late one is owed to the next live step instead. */
const steering = (i: ShipInput): ShipInput => ({ ...i, dash: false, missile: false, mine: false, warp: false });

interface Player {
  id: number;
  ws: CfSocket;
  ship: ShipState;
  /** Inputs received and not yet applied, oldest first. */
  queue: ShipInput[];
  /** Last applied input, repeated (without dash) when the queue runs dry. */
  last: ShipInput;
  /** Steps flown on a guess since the pilot's inputs stopped arriving (see GuessRun), or null. */
  run: GuessRun | null;
  /** An input arrived since the last tick (a late one or a current one). */
  heard?: boolean;
  /** Fewest inputs waiting at a step since the last snapshot (the client refills its cushion from this). */
  queuedLow?: number;
  /** A dash from a dropped late input, applied on the next step. */
  owedDash: boolean;
  owedMissile: boolean;
  owedMine: boolean;
  /** A warp press from a dropped (late) input, applied on the next step. */
  owedWarp: boolean;
  /** Keeps incoming messages in arrival order when any must be read asynchronously. */
  reading: Promise<void>;
  /** False until the first input arrives. */
  started: boolean;
  /** Ticks since this pilot's last real input; past net.silentInputIdleSeconds the ship goes hands-off. */
  silentTicks?: number;
  budgetAt:number;
  /** Tick of this pilot's last quick-chat line (tune.json quickChat.cooldownSeconds apart). */
  quickAt?: number;
  /** Ticks of this pilot's recent chat lines and reports (rate limits, tune.json chat). */
  chatTicks?: number[];
  reportTicks?: number[];
  packets:number;
  /** Message token bucket (see onMessage) and the start of the current one-second flood count. */
  tokens?: number;
  floodAt?: number;
  /** Set on reconnect: the next input's seq starts the count afresh (a new tab counts from 1). */
  reseq?: boolean;
  /** Shown under the ship and on the leaderboard. */
  name: string;
  /** Ships this player has destroyed since they last dropped in. Resets on death (a new life). */
  kills: number;
  /** Unique id of this run (this drop-in): the bank credits each run at most once. */
  runId: string;
  /** Account secret from the client's one 'auth' message, checked by the bank only when crediting. */
  secret: string | null;
  /** Cosmetics worn: what the client asked for, kept only where the account owns it. */
  look: Look;
  /** Only an auth initiated before the first binary intent may equip this run. */
  loadoutOpen:boolean;
  sawWings?:boolean;
  /** Evolutions owned and equipped (0 Battlecruiser, 1 Missile Cruiser): offered as level cards once ready. */
  evolutions?: number[];
  /** The level card offer last sent to this pilot, so it is resent only when it changes. */
  cardsKey?: string;
  /** Room tick at drop-in: the chosen ship type applies only within its first moments. */
  joinedAt: number;
  /** Clan chosen in the menu (0: none). Trusted from the client in the Clan planets v0 demo. */
  clan: number;
  /** Secret the client presents (?resume=) to take this ship back after a dropped connection. */
  resume: string;
  /**
   * Connection lost (owner, 15 November 2026: reconnect grace): the ship stays on the planet, flying
   * on idle input, until this tick; the pilot can resume it before then. -1 while connected.
   */
  awayUntil: number;
  sentEmptyOrdnance?: boolean;
  /** Room tick the connection dropped (-1 while connected). */
  droppedAt?: number;
  /** Hit in the moments before dropping: the ship stays exposed for net.disconnectSafeSeconds. */
  hotDrop?: boolean;
  /** Warzone: destroyed at war and waiting to respawn in place until this tick (-1: flying). */
  down: number;
}

/** Arena match flow (owner, 29 November 2026). */
export type ArenaPhase = 'waiting' | 'countdown' | 'live' | 'over' | 'closed';
/** One pilot's Arena record (bots included). */
export interface ArenaPilot { id: number; name: string; side: number; kills: number; deaths: number; damage: number; bot: boolean }

/** Warzone round flow (owner, 16 November 2026). */
export type SiegePhase = 'peace' | 'countdown' | 'war' | 'release' | 'over' | 'cooldown';

/**
 * Banks an extraction (server/src/bank.ts creditExtraction, through D1): returns the new balance,
 * or null if the secret is unknown. Absent when the room runs without a bank (tests, local runs).
 */
export type BankCredit = (secret: string, amount: number, runId: string) => Promise<number | null>;
/** The unlocks an account owns (null for an unknown secret): what its pilot may wear. */
export type BankOwned = (secret: string) => Promise<string[] | null>;


const IDLE_INPUT: ShipInput = { seq: 0, turn: 0, aim: NaN, thrust: 0, dash: false, fire: false, missile: false, mine: false, warp: false };
/**
 * Leaderboard level: the level earned from XP, as the pilot's own HUD shows it (Codex playtest,
 * 12 December 2026: the board counted upgrades taken, so unpicked cards made the two disagree).
 */
const upgradeCount = (s: ShipState, tune: Tune): number => levelsEarned(s.xp ?? 0, tune);

export class Room {
  private players = new Map<number, Player>();
  private nextId = 1;
  /** Game rules for this planet: ships, bullets, asteroids. Its tick is the room's clock. */
  private world: World;
  private readonly shipCells = new MapCells<{id:number;ship:ShipState;down?:number}>(TUNE.world.width,TUNE.world.height,8);
  private readonly itemCells = new MapCells<Ordnance>(TUNE.world.width,TUNE.world.height,8);

  /** shipHp (any value) makes ships take no damage, for local test runs only (see TEST_SHIP_HP in index.ts). */
  private config:ConfigRecord=bundledRecord();
  private tune=structuredClone(TUNE);
  constructor(private shipHp?: number, private refreshConfig:()=>void=()=>{}, private bank?: BankCredit, private owned?: BankOwned) {
    this.world = new World(this.tune);
    if(shipHp)this.world.invulnerable=true;
    this.world.payoutFactor = (victim, killer) => this.repeatKillFactor(victim, killer);
    this.world.moveHotZone(); // in place before the first pilot joins
    this.world.drain();
  }
  /** Called between fixed ticks. Announce a complete version before its new snapshots. */
  applyConfig(record:ConfigRecord):void{
    if(record.version===this.config.version)return;
    const ships=[...this.players.values(),...this.bots.values()].map(p=>p.ship);
    const wallets=ships.map(s=>mineralBalance(s,this.tune));
    this.config=record;
    for(const group of ['arena','grip','ship','weapon','turret','shop','missile','mine','bots','warp','salvage','hotZone','sparrow','interceptor','battlecruiser','missileCruiser','ciws','heavyTower','asteroid','planet','base'] as const)Object.assign(this.tune[group],structuredClone(record.data.tune[group]));
    ships.forEach((s,i)=>{s.hullMax=this.tune.ship.maxHp+Math.min(wallets[i],Math.max(0,this.tune.ship.powerCap-this.tune.ship.maxHp));s.hp=Math.min(hullCapacity(s,this.tune),s.hp);s.shield=Math.min(maxShield(s,this.tune),s.shield);});
    for(const p of this.players.values()){
      p.ship.speed=Math.max(this.tune.ship.minSpeed,Math.min(this.tune.ship.maxSpeed,p.ship.speed));
      if(p.queue.length)p.last=p.queue[p.queue.length-1];p.queue=[];p.run=null;p.owedDash=false;p.owedMissile=false;p.owedMine=false;p.owedWarp=false;p.started=false;
      this.send(p,JSON.stringify({type:'config',record,lagComp:1}));this.send(p,this.snapshotFor(p));
    }
  }

  private get tick(): number {
    return this.world.tick;
  }
  /** This run of the room: resume tokens carry it, so one from before a restart is recognised. */
  private readonly instance = crypto.randomUUID().slice(0, 8);
  private timer: ReturnType<typeof setInterval> | null = null;
  private lastStepAt = 0;
  private readonly dt = stepSeconds(TUNE);
  private readonly snapshotEvery = Math.max(1, Math.round(TUNE.net.tickHz / TUNE.net.snapshotHz));

  get playerCount(): number {
    return this.players.size;
  }

  /**
   * AI pilots (owner: Planet A only). They exist only while at least one real player is on the
   * planet: they join when someone does, respawn after respawnSeconds, and all leave with the last
   * player. A destroyed player is still "on the planet" for bots.lingerSeconds (owner, 15 November
   * 2026: bots go only when players leave, not when one is destroyed), so a respawn finds them.
   * Set once from the planet the room serves.
   */
  private botsEnabled = false;
  /** Tick until which the bots stay after the last player was destroyed (-1: not lingering). */
  private lingerUntil = -1;
  private bots = new Map<number, { id: number; name: string; kills: number; brain: BotBrain; ship: ShipState }>();
  private botRespawnAt: number[] = [];
  /** Clan home planets: the clan treasury (persisted by the Durable Object through onTreasury). */
  treasury = 0;
  onTreasury: ((total: number) => void) | null = null;
  setTreasury(total: number): void {
    this.treasury = Math.max(0, Math.floor(Number(total) || 0));
  }

  // --- Text chat (owner, 18 December 2026): the Space Tavern and the clan home planets ---
  private planetId = '';
  /** Free text chat is on in this room. */
  chatOn = false;
  private chatLines: ChatLine[] = [];
  private chatMid = 0;
  /** A pilot reported a chat line: stored for the owner (index.ts writes it to D1). */
  onReport: ((r: { planet: string; line: ChatLine; reporter: string; reason: string }) => void) | null = null;

  /** Inside a sliding window of `seconds`, at most `limit` events: records this one if allowed. */
  private allow(list: number[], limit: number, seconds: number): boolean {
    const since = this.tick - seconds * this.tune.net.tickHz;
    while (list.length && list[0] <= since) list.shift();
    if (list.length >= limit) return false;
    list.push(this.tick);
    return true;
  }

  private say(player: Player, raw: unknown): void {
    const c = this.tune.chat;
    if (!this.chatOn) return;
    const text = filterChat(cleanChat(raw, c.maxChars));
    if (!text) return;
    if (!this.allow((player.chatTicks ??= []), c.burst, c.windowSeconds)) {
      this.send(player, JSON.stringify({ type: 'chatSlow' }));
      return;
    }
    const line: ChatLine = { mid: ++this.chatMid, id: player.id, name: player.name, text, at: Date.now() };
    this.chatLines.push(line);
    while (this.chatLines.length > Math.max(1, c.historyLines)) this.chatLines.shift();
    this.broadcast(JSON.stringify({ type: 'chat', line }));
  }

  private report(player: Player, mid: unknown, reason: unknown): void {
    if (!this.chatOn || typeof mid !== 'number') return;
    const line = this.chatLines.find((l) => l.mid === mid);
    if (!line || line.id === player.id) return;
    if (!this.allow((player.reportTicks ??= []), this.tune.chat.reportsPerMinute, 60)) return;
    this.onReport?.({ planet: this.planetId, line, reporter: player.name, reason: cleanChat(reason, 60) });
    this.send(player, JSON.stringify({ type: 'reported', mid }));
  }

  /**
   * Space Tavern arrivals (owner, 18 December 2026): out from the station at the map's centre,
   * facing it, so the arrival flight (about warp.arrivalSeconds at top speed) ends over the station.
   */
  private tavernSpawn(id: number) {
    const t = this.tune, a = Math.random() * Math.PI * 2, d = Math.min(1400, t.warp.arrivalSeconds * (t.ship.maxSpeed + t.ship.cruiseSpeed) / 2 * 0.9), W = this.tune.world.width, H = this.tune.world.height;
    const ship = this.world.addShipNear(id, W / 2 + Math.cos(a) * d, H / 2 + Math.sin(a) * d, 60);
    ship.heading = ship.travelHeading = Math.atan2(H / 2 - ship.y, W / 2 - ship.x);
    return ship;
  }

  /** The planet this room serves: clan home planets get the base layout (sim/clanBase.ts). */
  setPlanet(planet: string): void {
    if (this.planetSet) return;
    this.planetSet = true;
    this.tutorial=planet===TUTORIAL;
    this.planetId = planet;
    this.chatOn = chatPlanet(planet);
    this.world.setPlanet(planet);
    if (isWarPlanet(planet) && this.world.siege) {
      this.war = true;
      this.manualBots = true;
    }
  }

  // --- Warzone (siege v0, owner 16 November 2026) ---
  /** This room serves the Warzone. */
  private war = false;
  siegePhase: SiegePhase = 'peace';
  /** Tick the current countdown (start, release, round over) ends. */
  private phaseUntil = 0;
  private siegeKey = '';
  /** Wall-clock end of the post-round cooldown (Date.now ms). */
  private cooldownUntilMs = 0;

  /** Phase and seconds left, for the planet list (stellar map): works while the room is idle too. */
  siegeStatus(): { phase: SiegePhase; left: number } | null {
    if (!this.war) return null;
    if (this.siegePhase === 'cooldown') {
      const left = Math.ceil((this.cooldownUntilMs - Date.now()) / 1000);
      return left > 0 ? { phase: 'cooldown', left } : { phase: 'peace', left: 0 };
    }
    const f = this.siegeFrame();
    return { phase: f.phase, left: f.left };
  }

  /**
   * End of a session (owner, 17 November 2026): every pilot goes back to the menu with the result,
   * the base resets, and the Warzone stays closed for siege.cooldownSeconds.
   */
  private closeSession(result: string): void {
    for (const p of [...this.players.values()]) {
      this.send(p, JSON.stringify({ type: 'roundEnd', result }));
      const ws = p.ws;
      this.leave(p.id);
      try {
        ws.close(CLOSE.ROUND_OVER, result);
      } catch {
        // Already closed.
      }
    }
    this.endWar();
    this.cooldownUntilMs = Date.now() + this.tune.siege.cooldownSeconds * 1000;
    this.setPhase('cooldown');
  }
  /** War bots waiting to come back: their clan and the tick. */
  private warBotRespawns: { clan: number; at: number }[] = [];

  private humans(clan: number): number {
    let n = 0;
    for (const p of this.players.values()) if (p.clan === clan && p.awayUntil < 0) n++;
    return n;
  }

  /** Round summary (owner, 28 November 2026): kills per side, the top pilot and the round length. */
  private warStats = { kills: [0, 0, 0], pilots: new Map<number, { name: string; kills: number }>(), startTick: 0, endTick: 0 };

  private setPhase(phase: SiegePhase, seconds = 0): void {
    this.siegePhase = phase;
    this.phaseUntil = this.tick + Math.round(seconds * this.tune.net.tickHz);
  }

  /** Where a pilot of this clan (re)enters the Warzone: defenders by the pads, attackers at the gate. */
  private warSpawn(id: number, clan: number): ShipState {
    const base = this.world.layout!;
    if (clan === base.clan) {
      const pad = base.pads[Math.floor(Math.random() * base.pads.length)];
      return this.world.addShipNear(id, pad.x, pad.y, 20);
    }
    return this.world.addShipNear(id, base.gate.x, base.gate.y, 120);
  }

  private addWarBot(clan: number): void {
    const id = this.allocateId();
    const used = new Set([...this.bots.values()].map((b) => b.name));
    const name = `BOT ${BOT_NAMES.find((n) => !used.has(`BOT ${n}`)) ?? id}`;
    const ship = this.warSpawn(id, clan);
    this.world.botIds.add(id);
    this.world.clanOf.set(id, clan);
    this.bots.set(id, { id, name, kills: 0, brain: { ...newBrain(Math.random), bornAt: this.tick }, ship });
    this.broadcastRoster();
  }

  /** Everyone back to their side's spawn, fresh structures, fresh war bots. */
  private beginWar(): void {
    const sg = this.tune.siege;
    this.world.startWar();
    for (const b of [...this.bots.keys()]) this.removeBot(b);
    this.warBotRespawns = [];
    for (const p of this.players.values()) {
      if (p.down >= 0) this.respawnInWar(p);
      else {
        const at = this.warSpawn(p.id, p.clan);
        p.ship.x = at.x;
        p.ship.y = at.y;
        this.world.ships.set(p.id, p.ship);
        this.world.clanOf.set(p.id, p.clan);
      }
    }
    // A fair start: everyone at their side's spawn with full hull and shield.
    for (const p of this.players.values()) if (p.down < 0) { p.ship.hp = hullCapacity(p.ship, this.tune); p.ship.shield = maxShield(p.ship, this.tune); }
    for (const clan of [1, 2]) for (let i = 0; i < sg.botsPerSide; i++) this.addWarBot(clan);
    this.warStats = { kills: [0, 0, 0], pilots: new Map(), startTick: this.tick, endTick: 0 };
    this.setPhase('war');
  }

  /** Back to peace: structures restored, war bots gone, the planet open again. */
  private endWar(): void {
    this.world.endPeace();
    for (const b of [...this.bots.keys()]) this.removeBot(b);
    this.warBotRespawns = [];
    for (const p of this.players.values()) if (p.down >= 0) this.respawnInWar(p);
    this.setPhase('peace');
  }

  /** A pilot destroyed at war stays connected and comes back at its side's spawn. */
  private downInWar(p: Player): void {
    const defender = p.clan === this.world.layout!.clan;
    const seconds = defender ? this.tune.siege.defenderRespawnSeconds : 0;
    this.world.removeShip(p.id);
    p.down = this.tick + Math.max(1, Math.round(seconds * this.tune.net.tickHz));
    this.send(p, JSON.stringify({ type: 'warDown', seconds }));
  }

  private respawnInWar(p: Player): void {
    p.ship = this.warSpawn(p.id, p.clan);
    this.world.clanOf.set(p.id, p.clan);
    p.down = -1;
    p.queue = [];
    this.send(p, JSON.stringify({ type: 'warUp' }));
  }

  private stepSiege(): void {
    if (!this.war) return;
    const sg = this.world.siege!;
    const both = this.humans(1) > 0 && this.humans(2) > 0;
    const t = this.tune.siege;
    for (const p of this.players.values()) if (p.down >= 0 && this.tick >= p.down) this.respawnInWar(p);
    if (this.siegePhase === 'peace' || this.siegePhase === 'countdown') this.warBotRespawns = [];
    else
      this.warBotRespawns = this.warBotRespawns.filter((r) => {
        if (this.tick < r.at) return true;
        this.addWarBot(r.clan);
        return false;
      });
    switch (this.siegePhase) {
      case 'peace':
        if (both) this.setPhase('countdown', t.startCountdownSeconds);
        break;
      case 'countdown':
        if (!both) this.setPhase('peace');
        else if (this.tick >= this.phaseUntil) this.beginWar();
        break;
      case 'war':
        if (sg.phase === 'over') { this.warStats.endTick = this.tick; this.setPhase('over', t.overSeconds); }
        else if (!both) this.setPhase('release', t.endCountdownSeconds);
        break;
      case 'release':
        // A side with no pilots left: the session ends after the release countdown (owner).
        if (sg.phase === 'over') { this.warStats.endTick = this.tick; this.setPhase('over', t.overSeconds); }
        else if (both) this.siegePhase = 'war';
        else if (this.tick >= this.phaseUntil) this.closeSession('A side left the war: no winner');
        break;
      case 'over':
        if (this.tick >= this.phaseUntil) {
          const who = sg.winner === 1 ? 'Crimson' : 'Azure';
          const why = sg.reason === 'treasury' ? 'Nexus destroyed' : sg.reason === 'tickets' ? 'attackers out of tickets' : 'the defence held until time ran out';
          this.closeSession(`${who} wins: ${why}`);
        }
        break;
      case 'cooldown':
        break;
    }
    // Siege state for the HUD: on any change, and a few times a second while it runs.
    const frame = this.siegeFrame();
    const key = JSON.stringify(frame);
    if (key !== this.siegeKey && (this.tick % 8 === 0 || frame.phase !== JSON.parse(this.siegeKey || '{}').phase)) {
      this.siegeKey = key;
      this.broadcast(key);
    }
  }

  private siegeFrame(): { type: 'siege'; phase: SiegePhase; left: number; tickets: number; turrets: number[]; shield: number; broken: boolean; treasury: number; winner: number; reason: string; crimson: number; azure: number; kills: number[]; mvp: string; mvpKills: number; seconds: number } {
    const sg = this.world.siege!;
    const hz = this.tune.net.tickHz;
    const until = this.siegePhase === 'war' || this.siegePhase === 'release' ? sg.endsAt : this.phaseUntil;
    const ws = this.warStats, top = [...ws.pilots.values()].sort((a, b) => b.kills - a.kills)[0];
    const seconds = ws.startTick ? Math.round(((ws.endTick || this.tick) - ws.startTick) / hz) : 0;
    return { type: 'siege', phase: this.siegePhase, left: Math.max(0, Math.ceil((until - this.tick) / hz)), tickets: sg.tickets, turrets: sg.turretHp.map((v) => Math.round(v)), shield: Math.round(sg.shield), broken: sg.shieldBroken, treasury: Math.round(sg.treasury), winner: sg.winner, reason: sg.reason, crimson: this.humans(1), azure: this.humans(2), kills: [ws.kills[1], ws.kills[2]], mvp: top?.name ?? '', mvpKills: top?.kills ?? 0, seconds };
  }

  // --- Arena (owner, 29 November 2026): 5v5 team deathmatch, one room per match ---
  // The lobby (arenaLobby.ts) picks the sides and hands this room one seat ticket per pilot. The match
  // waits for its pilots (arena.waitSeconds at most), fills empty seats with bots when the host asked,
  // counts down, then runs arena.roundSeconds: the side with more kills wins, equal kills is a draw.
  // Pilots respawn at their side's spawn keeping level and cards; carried minerals drop on death and
  // nothing banks. After the summary everyone goes back to the lobby and the room closes for good.
  private arena: { match: string; seats: Map<string, { name: string; side: number }>; bots: boolean } | null = null;
  arenaPhase: ArenaPhase = 'waiting';
  private arenaUntil = -1;
  private arenaKills = [0, 0, 0];
  private arenaStats = new Map<number, ArenaPilot>();
  private arenaKey = '';
  private arenaBotRespawns: { side: number; name: string; at: number }[] = [];
  private arenaSeconds = 0;
  /** Progression a destroyed Arena pilot keeps for the respawn (level, cards, chassis). */
  private arenaKeep = new Map<number, Partial<ShipState>>();

  /** Called once when a match ends (the Durable Object saves it). */
  onArenaResult: ((r: { match: string; seconds: number; winner: number; kills: number[]; mvp: string; pilots: { name: string; side: number; kills: number; deaths: number; damage: number; bot: boolean }[] }) => void) | null = null;

  get isArena(): boolean {
    return !!this.arena;
  }

  /** Called once by the Durable Object before any pilot connects. False if already set up. */
  setupArena(match: string, seats: { ticket: string; name: string; side: number }[], bots: boolean): boolean {
    if (this.arena) return false;
    this.setPlanet(ARENA);
    this.manualBots = true;
    this.world.teamMode = true;
    this.arena = { match, bots, seats: new Map(seats.filter((x) => x.side === 1 || x.side === 2).map((x) => [String(x.ticket), { name: cleanName(x.name) || 'Pilot', side: x.side }])) };
    this.arenaPhase = 'waiting';
    this.arenaUntil = -1;
    return true;
  }

  /** Where a pilot of this side (re)enters the Arena: two spawns facing each other across the centre. */
  private arenaSpawn(id: number, side: number): ShipState {
    const W = this.tune.world.width, H = this.tune.world.height, d = this.tune.arena.spawnSpread;
    const s = this.world.addShipNear(id, W / 2 + (side === 1 ? -d : d), H / 2, 120);
    s.heading = s.travelHeading = side === 1 ? 0 : Math.PI;
    return s;
  }

  private arenaRecord(id: number, name: string, side: number, bot: boolean): ArenaPilot {
    let r = this.arenaStats.get(id);
    if (!r) this.arenaStats.set(id, (r = { id, name, side, kills: 0, deaths: 0, damage: 0, bot }));
    return r;
  }

  private addArenaBot(side: number, name?: string): void {
    const id = this.allocateId();
    const used = new Set([...this.bots.values()].map((b) => b.name));
    const botName = name ?? `BOT ${BOT_NAMES.find((n) => !used.has(`BOT ${n}`)) ?? id}`;
    const ship = this.arenaSpawn(id, side);
    this.world.botIds.add(id);
    this.world.clanOf.set(id, side);
    this.bots.set(id, { id, name: botName, kills: 0, brain: { ...newBrain(Math.random), bornAt: this.tick }, ship });
    this.arenaRecord(id, botName, side, true);
    this.broadcastRoster();
  }

  /** Host's choice: bots bring the smaller side up to the bigger one (at least one each). */
  private fillArenaBots(): void {
    if (!this.arena?.bots) return;
    const count = (side: number) => [...this.players.values()].filter((p) => p.clan === side).length + [...this.bots.keys()].filter((id) => this.world.clanOf.get(id) === side).length;
    const target = Math.min(this.tune.arena.teamSize, Math.max(1, count(1), count(2)));
    for (const side of [1, 2]) for (let n = count(side); n < target; n++) this.addArenaBot(side);
  }

  private setArenaPhase(phase: ArenaPhase, seconds = 0): void {
    this.arenaPhase = phase;
    this.arenaUntil = this.tick + Math.round(seconds * this.tune.net.tickHz);
  }

  /** Every ship protected and holding fire (before the start and during the summary). */
  private holdArenaFire(on: boolean): void {
    for (const [id, s] of this.world.ships) {
      if (on) { s.arrival = Math.max(s.arrival ?? 0, 0.5); this.world.quiet.add(id); }
      else { s.arrival = 0; this.world.quiet.delete(id); }
    }
  }

  /** The round starts: everyone at their spawn with full hull and shield, scores at zero. */
  private beginArena(): void {
    this.holdArenaFire(false);
    for (const p of this.players.values()) {
      if (p.down >= 0) { this.arenaRespawn(p); continue; }
      const at = this.arenaSpawn(p.id, p.clan);
      Object.assign(p.ship, { x: at.x, y: at.y, heading: at.heading, travelHeading: at.heading, kx: 0, ky: 0 });
      this.world.ships.set(p.id, p.ship);
      p.ship.hp = hullCapacity(p.ship, this.tune);
      p.ship.shield = maxShield(p.ship, this.tune);
      p.ship.arrival = 0;
      p.kills = 0;
    }
    for (const b of this.bots.values()) b.kills = 0;
    this.arenaKills = [0, 0, 0];
    for (const r of this.arenaStats.values()) Object.assign(r, { kills: 0, deaths: 0, damage: 0 });
    this.arenaSeconds = 0;
    this.setArenaPhase('live', this.tune.arena.roundSeconds);
    this.broadcastRoster();
  }

  private endArena(): void {
    this.arenaSeconds = this.tune.arena.roundSeconds;
    this.holdArenaFire(true);
    this.setArenaPhase('over', this.tune.arena.overSeconds);
    const f = this.arenaFrame();
    this.onArenaResult?.({ match: this.arena?.match ?? '', seconds: f.seconds, winner: f.winner, kills: f.kills, mvp: f.pilots.find((p) => p.id === f.mvp)?.name ?? '', pilots: f.pilots.map(({ name, side, kills, deaths, damage, bot }) => ({ name, side, kills, deaths, damage, bot })) });
  }

  /** The match is done: everyone back to the lobby, the room closes and takes no one else. */
  private closeArena(result: string): void {
    this.arenaPhase = 'closed';
    for (const p of [...this.players.values()]) {
      this.send(p, JSON.stringify({ type: 'arenaEnd', result }));
      const ws = p.ws;
      this.leave(p.id);
      try { ws.close(CLOSE.ARENA_OVER, result); } catch { /* already closed */ }
    }
    for (const b of [...this.bots.keys()]) this.removeBot(b);
    this.arenaBotRespawns = [];
    this.stop();
  }

  /** A destroyed Arena pilot waits arena.respawnSeconds, then comes back at their side's spawn. */
  private arenaDown(p: Player): void {
    const s = p.ship;
    this.arenaKeep.set(p.id, { chassis: s.chassis, turrets: s.turrets, shieldTier: s.shieldTier, damageTier: s.damageTier, missileTier: s.missileTier, mineTier: s.mineTier, xp: s.xp, picks: s.picks, missileCharges: s.missileCharges, mineCharges: s.mineCharges });
    this.world.removeShip(p.id);
    const seconds = this.tune.arena.respawnSeconds;
    p.down = this.tick + Math.max(1, Math.round(seconds * this.tune.net.tickHz));
    this.send(p, JSON.stringify({ type: 'warDown', seconds }));
  }

  private arenaRespawn(p: Player): void {
    p.ship = this.arenaSpawn(p.id, p.clan);
    Object.assign(p.ship, this.arenaKeep.get(p.id) ?? {});
    p.ship.hp = hullCapacity(p.ship, this.tune);
    p.ship.shield = maxShield(p.ship, this.tune);
    this.world.clanOf.set(p.id, p.clan);
    if (this.arenaPhase !== 'live') { p.ship.arrival = 0.5; this.world.quiet.add(p.id); }
    p.down = -1;
    p.queue = [];
    p.cardsKey = undefined;
    this.send(p, JSON.stringify({ type: 'warUp' }));
  }

  /** Kills, deaths and damage dealt to the other side, from one tick's events. */
  private scoreArena(ev: WorldEvents): void {
    if (!this.arena || this.arenaPhase !== 'live') return;
    const side = (id: number) => this.world.clanOf.get(id) ?? this.players.get(id)?.clan ?? 0;
    for (const h of ev.hits) {
      if (!h.by || !h.dmg || side(h.by) === side(h.id)) continue;
      const r = this.arenaStats.get(h.by);
      if (r) r.damage += h.dmg;
    }
    for (const d of ev.deaths) {
      const victim = this.arenaStats.get(d.id), vs = victim?.side ?? side(d.id);
      if (victim) victim.deaths++;
      const killer = d.killer ? this.arenaStats.get(d.killer) : undefined;
      if (killer && killer.side !== vs && (killer.side === 1 || killer.side === 2)) {
        killer.kills++;
        this.arenaKills[killer.side]++;
      }
    }
  }

  /** Most kills, then most damage, then fewest deaths. Nobody until someone has a kill. */
  private arenaMvp(): ArenaPilot | null {
    const top = [...this.arenaStats.values()].sort((a, b) => b.kills - a.kills || b.damage - a.damage || a.deaths - b.deaths || a.id - b.id)[0];
    return top && top.kills > 0 ? top : null;
  }

  private stepArena(): void {
    if (!this.arena || this.arenaPhase === 'closed') return;
    const a = this.tune.arena, hz = this.tune.net.tickHz;
    for (const p of this.players.values()) if (p.down >= 0 && this.tick >= p.down) this.arenaRespawn(p);
    this.arenaBotRespawns = this.arenaBotRespawns.filter((r) => {
      if (this.tick < r.at) return true;
      if (this.arenaPhase === 'live') this.addArenaBot(r.side, r.name);
      return false;
    });
    switch (this.arenaPhase) {
      case 'waiting':
        if (this.arenaUntil < 0) this.arenaUntil = this.tick + Math.round(a.waitSeconds * hz);
        this.holdArenaFire(true);
        if (this.arena.seats.size === 0 || this.tick >= this.arenaUntil) {
          this.fillArenaBots();
          this.holdArenaFire(true);
          this.setArenaPhase('countdown', a.startCountdownSeconds);
        }
        break;
      case 'countdown':
        this.holdArenaFire(true);
        if (this.tick >= this.arenaUntil) this.beginArena();
        break;
      case 'live':
        this.arenaSeconds = Math.min(a.roundSeconds, a.roundSeconds - (this.arenaUntil - this.tick) / hz);
        if (this.tick >= this.arenaUntil) this.endArena();
        break;
      case 'over':
        this.holdArenaFire(true);
        if (this.tick >= this.arenaUntil) {
          const k = this.arenaKills;
          this.closeArena(k[1] === k[2] ? `Draw ${k[1]}-${k[2]}` : `${k[1] > k[2] ? 'Crimson' : 'Azure'} wins ${Math.max(k[1], k[2])}-${Math.min(k[1], k[2])}`);
        }
        break;
    }
    const frame = this.arenaFrame();
    const key = JSON.stringify(frame);
    if (key !== this.arenaKey && (this.tick % 8 === 0 || frame.phase !== JSON.parse(this.arenaKey || '{}').phase)) {
      this.arenaKey = key;
      this.broadcast(key);
    }
  }

  arenaFrame(): { type: 'arena'; phase: ArenaPhase; left: number; kills: number[]; winner: number; mvp: number; seconds: number; pilots: ArenaPilot[] } {
    const hz = this.tune.net.tickHz, k = this.arenaKills, mvp = this.arenaMvp();
    const over = this.arenaPhase === 'over' || this.arenaPhase === 'closed';
    return {
      type: 'arena', phase: this.arenaPhase,
      left: Math.max(0, Math.ceil((this.arenaUntil - this.tick) / hz)),
      kills: [k[1], k[2]],
      winner: !over ? 0 : k[1] === k[2] ? 0 : k[1] > k[2] ? 1 : 2,
      mvp: mvp?.id ?? 0,
      seconds: Math.round(this.arenaSeconds),
      pilots: [...this.arenaStats.values()].map((r) => ({ ...r, damage: Math.round(r.damage) })),
    };
  }
  private planetSet = false;

  setBots(enabled: boolean): void {
    this.botsEnabled = enabled;
  }

  /**
   * Tutorial planet (owner, 16 November 2026): the room runs in the player's browser and the tutorial
   * script places bots itself. No automatic bots, no respawns; direct access to the world.
   */
  private manualBots = false;
  private tutorial=false;
  /** Local Survival only. Hosted rooms never install a pilot controller. */
  localPilot?: (id:number,ship:ShipState)=>ShipInput;
  onTutorialTick?: (id: number, ship: ShipState, events: WorldEvents) => void;
  private tutorialShop=false;
  private tutorialFire=true;
  private tutorialWarp=false;
  /** Only the in-page tutorial guide can change these; online rooms ignore them. */
  setTutorialRules(rules:{shop:boolean;fire:boolean;minerals:boolean;warp?:boolean}):void {
    if(!this.tutorial)return;
    this.tutorialShop=rules.shop;this.tutorialFire=rules.fire;
    this.tutorialWarp=rules.warp??true;
    for(const p of this.players.values()){
      if(rules.fire)this.world.quiet.delete(p.id);else this.world.quiet.add(p.id);
      if(!this.tutorialWarp){p.last={...p.last,warp:false};p.queue=p.queue.map(i=>({...i,warp:false}));p.owedWarp=false;}
    }
    this.world.setTutorialMinerals(rules.minerals);
    if(!rules.shop)this.buys=[];
    if(!rules.fire){
      for(const p of this.players.values()){
        p.owedMissile = false;
        p.owedMine = false;
        p.last={...p.last,fire:false,missile:false,mine:false};
        p.queue=p.queue.map(i=>({...i,fire:false,missile:false,mine:false}));
      }
      this.world.clearTutorialShots();
    }
  }
  get sim(): World {
    return this.world;
  }
  get tutorialBots(): number[] {
    return [...this.bots.keys()];
  }
  setManualBots(on: boolean): void {
    this.manualBots = on;
  }
  /**
   * Lockstep (tutorial only): the room steps once per input its single pilot sends, instead of by
   * the wall clock, so the in-page room keeps exact pace with the client on any device speed.
   */
  private lockstep = false;
  setLockstep(on: boolean): void {
    this.lockstep = on;
  }
  addTutorialBot(kind: TutorialBotKind, x: number, y: number, name: string): number {
    const id = this.allocateId();
    const ship = this.world.addShipNear(id, x, y, 0);
    this.world.botIds.add(id);
    if (kind !== 'noob') this.world.quiet.add(id);
    ship.arrival = 0;
    this.bots.set(id, { id, name, kills: 0, brain: { ...newBrain(Math.random), bornAt: this.tick, tutorial: kind }, ship });
    this.broadcastRoster();
    return id;
  }
  removeTutorialBot(id: number): void {
    this.removeBot(id);
  }

  private stepBots(): void {
    if (this.manualBots) {
      const brains = [...this.bots.values()].map((x) => x.brain);
      for (const b of this.bots.values()) {
        if(b.brain.tutorial==='target'){b.ship.speed=0;continue;}
        if (b.brain.tutorial) {
          this.world.stepShip(b.id, this.localPilot?.(b.id,b.ship) ?? tutorialBotThink(b.id, b.ship, this.world, b.brain, this.tune, Math.random));
          continue;
        }
        // Warzone bots: the ordinary bot brain, which fights the other clan at war (sim/bots.ts).
        const { input, buy } = botThink(b.id, b.ship, this.world, b.brain, this.tune, Math.random, brains);
        if (buy) this.world.buy(b.id, buy.item, buy.tier);
        this.world.stepShip(b.id, this.arena ? { ...input, warp: false } : input);
      }
      return;
    }
    // Lawless threat (owner, 7 December 2026): bots sharpen with the strongest pilot here (sim/world.ts).
    this.world.updateBotThreat(1 / this.tune.net.tickHz, this.botsEnabled);
    const present = this.players.size > 0 || this.tick < this.lingerUntil;
    const want = this.botsEnabled && present ? Math.max(0, Math.min(this.tune.bots.count, TUNE.net.maxPlayersPerRoom - this.players.size)) : 0;
    // Too many (players joined, or the last player left): the newest go first.
    while (this.bots.size > want) {
      const last = [...this.bots.keys()].pop() as number;
      this.removeBot(last);
    }
    // Too few: one at a time, once their respawn delay is over.
    this.botRespawnAt = this.botRespawnAt.filter((t) => t > this.tick);
    if (this.bots.size + this.botRespawnAt.length < want) this.addBot();
    const brains = [...this.bots.values()].map((x) => x.brain);
    for (const b of this.bots.values()) {
      const { input, buy } = botThink(b.id, b.ship, this.world, b.brain, this.tune, Math.random, brains);
      if (buy) this.world.buy(b.id, buy.item, buy.tier);
      this.world.stepShip(b.id, input);
    }
  }

  private addBot(): void {
    const id = this.allocateId();
    const used = new Set([...this.bots.values()].map((b) => b.name));
    const name = `BOT ${BOT_NAMES.find((n) => !used.has(`BOT ${n}`)) ?? id}`;
    const ship = this.world.addShip(id, true); // spread out, away from players
    // Under a threat a fresh bot starts levelled (a share of the top pilot's level); it picks its
    // cards at once like any bot. With no threat it starts at level 0 as before.
    const th = this.world.botThreat, level = Math.floor(th.topLevel * this.tune.botThreat.spawnLevelShare * th.level);
    if (level > 0) ship.xp = xpForLevel(level, this.tune);
    this.world.botIds.add(id);
    this.bots.set(id, { id, name, kills: 0, brain: { ...newBrain(Math.random), bornAt: this.tick }, ship });
    this.broadcastRoster();
  }

  private removeBot(id: number): void {
    if (!this.bots.delete(id)) return;
    this.world.removeShip(id);
    this.broadcastRoster();
  }

  /** Attach a freshly accepted socket. Returns false (and closes it) when the room is full. */
  join(ws: CfSocket, requestedName?: string | null, resume?: string | null, requestedClan?: string | number | null, ticket?: string | null): boolean {
    if (resume) {
      const back = [...this.players.values()].find((p) => p.resume === resume);
      if (!back) {
        // Lost while away (the client offers Respawn), or issued by an earlier run of this room: the
        // planet restarted for a server update, and the client goes back to the hangar saying so.
        ws.close(CLOSE.RESUME_LOST, resume.startsWith(`${this.instance}.`) ? 'ship lost' : SERVER_RESTARTED);
        return false;
      }
      this.reattach(back, ws);
      return true;
    }
    if (this.players.size >= TUNE.net.maxPlayersPerRoom) {
      ws.close(CLOSE.ROOM_FULL, 'room full');
      return false;
    }
    // Arena: only the pilots the lobby seated, each once, and not after the match.
    let seat: { name: string; side: number } | undefined;
    if (this.arena) {
      seat = ticket ? this.arena.seats.get(ticket) : undefined;
      if (!seat || this.arenaPhase === 'over' || this.arenaPhase === 'closed') {
        ws.close(CLOSE.ARENA_TICKET, 'no seat in this match');
        return false;
      }
      this.arena.seats.delete(ticket!);
      requestedName = seat.name;
    }
    const clan = seat ? seat.side : isClanId(Number(requestedClan)) ? Number(requestedClan) : 0;
    // Warzone: clan pilots only, and nobody new once the war has begun (owner: lockdown).
    if (this.war) {
      if (!clan) {
        ws.close(CLOSE.NEED_CLAN, 'pick a clan to fight in the Warzone');
        return false;
      }
      // After a round the Warzone resets for siege.cooldownSeconds (wall clock: the room may be idle).
      if (this.siegePhase === 'cooldown') {
        const left = Math.ceil((this.cooldownUntilMs - Date.now()) / 1000);
        if (left > 0) {
          ws.close(CLOSE.WAR_RESETTING, String(left));
          return false;
        }
        this.setPhase('peace');
      }
      if (this.siegePhase === 'war' || this.siegePhase === 'release' || this.siegePhase === 'over') {
        ws.close(CLOSE.WAR_LOCKED, 'a war is on: try again when it ends');
        return false;
      }
    }
    const id = this.allocateId();
    // Clan home planets (owner): members drop in by the landing pads, everyone else at the gate.
    const base = this.world.layout;
    // Warzone arrivals start where they fight from (owner, 28 November 2026): a pad, or the gate.
    const spawn = seat ? this.arenaSpawn(id, clan) : !base ? (this.planetId === 'tavern' ? this.tavernSpawn(id) : this.world.addShip(id)) : this.war ? this.warSpawn(id, clan) : clan === base.clan ? this.world.addShipNear(id, base.treasury.x, base.treasury.y, this.tune.base.padRing) : this.world.addShipNear(id, base.gate.x, base.gate.y, 120);
    this.world.clanOf.set(id, clan);
    const player: Player = { id, ws, ship: spawn, queue: [], last: { ...IDLE_INPUT }, run: null, owedDash: false, owedMissile: false, owedMine: false, owedWarp: false, reading: Promise.resolve(), started: false, budgetAt:Date.now(), packets:0, name: cleanName(requestedName) || `Pilot ${id}`, kills: 0, runId: crypto.randomUUID(), secret: null, look: {},loadoutOpen:true, joinedAt: this.tick, resume: `${this.instance}.${crypto.randomUUID()}`, awayUntil: -1, clan, down: -1 };
    this.players.set(id, player);
    if (seat) {
      this.arenaRecord(id, player.name, clan, false);
      if (this.arenaPhase !== 'live') { spawn.arrival = 0.5; this.world.quiet.add(id); }
    }
    this.lingerUntil = -1;
    this.attach(player, ws);
    return true;
  }

  /** A dropped pilot is back within the grace period: same ship, same id, a fresh socket. */
  private reattach(player: Player, ws: CfSocket): void {
    const old = player.ws;
    player.ws = ws;
    player.awayUntil = -1;
    player.droppedAt = -1;
    player.ship.arrival = 0; // back at the controls: the disconnect safety ends at once
    player.queue = [];
    player.reseq = true;
    player.run = null;
    player.started = false;
    player.budgetAt = Date.now();
    player.packets = 0;
    player.tokens = undefined;
    player.floodAt = undefined;
    // If the server had not noticed the old socket was gone, retire it quietly.
    // Or another tab of the same browser took this run over: that tab shows it continued elsewhere.
    if (old !== ws) try { old.close(CLOSE.SUPERSEDED, 'continued elsewhere'); } catch { /* already closed */ }
    this.attach(player, ws);
  }

  /** Wire a socket to its player and send the state a client starts from. */
  private attach(player: Player, ws: CfSocket): void {
    ws.addEventListener('message', (e: MessageEvent) => { if (player.ws === ws) this.onMessage(player, e.data); });
    ws.addEventListener('close', () => this.dropped(player, ws));
    ws.addEventListener('error', () => this.dropped(player, ws));

    this.send(player,JSON.stringify({type:'config',record:this.config,lagComp:1}));
    player.sentEmptyOrdnance = false;
    this.send(player, encodeWelcome(player.id, this.tick));
    this.send(player, encodeAsteroids([...this.world.asteroids.values()]));
    this.send(player, JSON.stringify({ type: 'pickups', add: [...this.world.pickups.values()].map(({ id, x, y, kind, value, mined }) => ({ id, x, y, kind, value, mined })), remove: [] }));
    this.send(player, this.hotZoneFrame());
    this.send(player, this.snapshotFor(player));
    this.send(player, JSON.stringify({ type: 'resume', token: player.resume, seconds: this.tune.net.reconnectGraceSeconds }));
    if (this.world.layout) this.send(player, JSON.stringify({ type: 'treasury', clan: this.world.layout.clan, total: this.treasury }));
    if (this.chatOn) this.send(player, JSON.stringify({ type: 'chatlog', lines: this.chatLines }));
    this.broadcastRoster();
    this.start();
  }

  /** The socket closed without the room closing it: keep the ship for the grace period. */
  private dropped(player: Player, ws: CfSocket): void {
    if (player.ws !== ws || !this.players.has(player.id) || player.awayUntil >= 0) return;
    const grace = Math.round(this.tune.net.reconnectGraceSeconds * this.tune.net.tickHz);
    // The in-page tutorial has no network to drop: a closed socket means the lesson ended.
    if (grace <= 0 || this.tutorial) return this.leave(player.id);
    player.awayUntil = this.tick + grace;
    player.droppedAt = this.tick;
    player.hotDrop = this.world.hitWithin(player.id, this.tune.net.disconnectHitWindowSeconds);
    // Nobody at the controls: the ship flies on with nothing pressed (it eases to minimum speed).
    player.queue = [];
    player.last = { ...IDLE_INPUT, seq: player.last.seq };
    player.run = null;
    player.owedDash = false;
    player.owedMissile = false;
    player.owedMine = false;
    player.owedWarp = false;
  }

  /** The hot zone for clients: centre, radius and seconds until it moves. */
  private hotZoneFrame(): string {
    const z = this.world.hotZone;
    return JSON.stringify({ type: 'hotzone', x: Math.round(z.x), y: Math.round(z.y), r: z.r, seconds: Math.max(0, (z.until - this.tick) / this.tune.net.tickHz) });
  }

  /**
   * Repeat-kill guard (BRIEF.md): the kill payout halves for each repeat kill of the same pilot by
   * the same killer within salvage.repeatKillWindowSeconds. Pilots are matched by name until
   * accounts exist (bank milestone), since a respawn is a new ship id.
   */
  private killLog = new Map<string, { n: number; at: number }>();
  private repeatKillFactor(victim: number, killer: number): number {
    const name = (id: number): string => this.players.get(id)?.name ?? this.bots.get(id)?.name ?? '';
    if (!killer) return 1;
    const key = `${name(killer)}\u0000${name(victim)}`;
    const window = this.tune.salvage.repeatKillWindowSeconds * this.tune.net.tickHz;
    const prev = this.killLog.get(key);
    const n = prev && this.tick - prev.at <= window ? prev.n + 1 : 1;
    this.killLog.set(key, { n, at: this.tick });
    if (this.killLog.size > 500) for (const [k, v] of this.killLog) if (this.tick - v.at > window) this.killLog.delete(k);
    return Math.pow(0.5, n - 1);
  }

  private allocateId(): number {
    // u16 ids, skipping any still in use.
    for (;;) {
      const id = this.nextId;
      this.nextId = this.nextId >= 0xffff ? 1 : this.nextId + 1;
      if (!this.players.has(id) && !this.bots.has(id)) return id;
    }
  }

  private onMessage(player: Player, data: unknown): void {
    // A stalled upload flushes its backlog all at once when it recovers: that burst is let through (the
    // late inputs are flown in, server GuessRun), not punished (owner, 19 December 2026: one network
    // hiccup closed the socket and booted the pilot). A token bucket: 120 messages a second on average,
    // with room for a whole stall's backlog (up to the client's 5 s dead-link limit) at once. Past that,
    // messages are dropped; only a flood no honest client can send (over 1000 in a second) closes it.
    const now = Date.now();
    player.tokens = Math.min(MESSAGE_BURST, (player.tokens ?? MESSAGE_BURST) + (now - player.budgetAt) * MESSAGE_RATE / 1000);
    player.budgetAt = now;
    if (now - (player.floodAt ?? 0) >= 1000) { player.floodAt = now; player.packets = 0; }
    if (++player.packets > 1000) { player.ws.close(1008, 'input rate exceeded'); return; }
    if (player.tokens < 1) return;
    player.tokens--;
    // Chat text frames (owner, 18 December 2026): {type:'say', text} and {type:'report', mid, reason}.
    if (typeof data === 'string' && data.length <= 800 && (data.includes('"say"') || data.includes('"report"'))) {
      try {
        const m = JSON.parse(data) as { type?: unknown; text?: unknown; mid?: unknown; reason?: unknown };
        if (m.type === 'say') { this.say(player, m.text); return; }
        if (m.type === 'report') { this.report(player, m.mid, m.reason); return; }
      } catch {
        // Falls through to the auth check and the binary-only close.
      }
    }
    // One text frame is allowed, first: {type:'auth', secret} naming the pilot's bank account. It is
    // only stored here; the bank checks it when crediting an extraction.
    if (typeof data === 'string' && player.secret === null && data.length <= 600) {
      try {
        const m = JSON.parse(data) as { type?: unknown; secret?: unknown; look?: unknown; disabledEvolutions?: unknown };
        if (m.type === 'auth' && typeof m.secret === 'string' && /^[A-Za-z0-9_-]{40,64}$/.test(m.secret)) {
          const preMission=player.loadoutOpen&&this.tick-player.joinedAt<=3*this.tune.net.tickHz;player.loadoutOpen=false;
          player.secret = m.secret;
          // One live ship per account in a room (owner, 12 December 2026): a second connection with the
          // same account retires the older one, which keeps its ship only for the reconnect grace.
          for (const other of this.players.values()) if (other !== player && other.secret === m.secret && other.awayUntil < 0) { try { other.ws.close(CLOSE.SUPERSEDED, 'continued elsewhere'); } catch { /* already closed */ } }
          // Cosmetics: worn only once the bank confirms they are owned; everyone hears via the roster.
          if (this.owned) {
            this.owned(m.secret)
              .then((ids) => {
                if (this.players.get(player.id)!==player) return;
                player.look = cleanLook(m.look, ids ?? []);
                // The client can opt out, never grant itself an unlock.
                player.evolutions ??= equippedBuilds(ids ?? [], m.disabledEvolutions);
                if(!preMission)delete player.look.evolution;
                // Ship chosen in the menu (owner design): an owned fighter replaces the starter,
                // only right after drop-in so nobody swaps ship mid-run.
                const s = player.ship;
                if (s.chassis === SPARROW && this.tick - player.joinedAt <= 3 * this.tune.net.tickHz) {
                  s.chassis = selectedFighter(player.look, ids ?? []).index!;
                  s.hp+=hullCapacity(s,this.tune)-this.tune.ship.maxHp;
                  s.shield = maxShield(s, this.tune);
                }
                this.broadcastRoster();
              })
              .catch(() => {
                // Bank unreachable: fly without cosmetics.
              });
          }
          return;
        }
      } catch {
        // Falls through to the binary-only close.
      }
    }
    player.loadoutOpen=false;
    const bytes=data instanceof ArrayBuffer?data.byteLength:data instanceof Blob?data.size:0;
    if(bytes!==PING_BYTES&&bytes!==PING_LAG_BYTES&&bytes!==INPUT_BYTES&&bytes!==BUY_BYTES&&bytes!==QUICK_BYTES){player.ws.close(CLOSE.BAD_PROTOCOL,'invalid input size');return;}
    if (typeof data === 'string' || data === null || typeof data !== 'object') {
      player.ws.close(CLOSE.BAD_PROTOCOL, 'binary only');
      return;
    }
    // binaryType is set to arraybuffer on accept. If a runtime still hands over a Blob, read it
    // asynchronously but in arrival order, so inputs are never reordered.
    if (typeof (data as Blob).arrayBuffer === 'function' && !(data as ArrayBuffer).byteLength) {
      player.reading = player.reading.then(async () => { try { this.handleBuffer(player, await (data as Blob).arrayBuffer()); } catch { /* dropped */ } });
      return;
    }
    // One message that fails must not leave the chain rejected: every later input would be skipped.
    player.reading = player.reading.then(() => { try { this.handleBuffer(player, data as ArrayBuffer); } catch { /* dropped */ } });
  }

  private handleBuffer(player: Player, buf: ArrayBuffer): void {
    if (!this.players.has(player.id)) return;
    let msg;
    try {
      msg = decodeClient(buf);
    } catch {
      msg = null;
    }
    if (!msg) return;
    if (msg.type === MSG.PING) {
      if (msg.viewLagMs !== undefined) this.world.viewLagTicks.set(player.id, Math.round(Math.min(msg.viewLagMs, this.tune.net.lagCompMaxMs) / 1000 * this.tune.net.tickHz));
      this.send(player, encodePing(MSG.PONG, msg.clientTime));
      return;
    }
    // Quick chat (owner, 18 December 2026): preset entries only, one per cooldown, relayed to the room.
    if (msg.type === MSG.QUICK) {
      // A little slack under the client's own cooldown, so network jitter never drops an honest line.
      const gap = Math.floor(this.tune.quickChat.cooldownSeconds * this.tune.net.tickHz * 0.8);
      if (player.quickAt !== undefined && this.tick - player.quickAt < gap) return;
      player.quickAt = this.tick;
      this.broadcast(JSON.stringify({ type: 'quick', id: player.id, entry: msg.entry }));
      return;
    }
    // Shop purchases wait for the next tick, so they land between whole steps like everything else.
    if (msg.type === MSG.BUY) {
      if(this.tutorial&&!this.tutorialShop)return;
      if (this.buys.length < 64) this.buys.push({ id: player.id, item: msg.item, tier: msg.tier });
      return;
    }
    // After a reconnect the sender may be a fresh page (another tab took the run over) whose inputs
    // count from 1 again: take its first input as the new start, or every input below the old count
    // would be ignored and the ship fly on hands-off for minutes.
    if (player.reseq) { player.reseq = false; player.queue = []; player.last = { ...player.last, seq: msg.input.seq - 1 }; }
    // Ignore replays and out-of-order inputs.
    const newest = player.queue.length ? player.queue[player.queue.length - 1].seq : player.last.seq;
    if (msg.input.seq <= newest || msg.input.seq > newest + 512) return;
    let input=msg.input;
    if(this.tutorial&&!this.tutorialFire)input={...input,fire:false,missile:false,mine:false};
    if(this.tutorial&&!this.tutorialWarp)input={...input,warp:false};
    player.heard = true;
    // A late input fills the guessed slot it stands for instead of queueing behind newer ones.
    const run = player.run;
    if (run && input.seq < run.startSeq + run.length) { this.fillLate(player, run, input); return; }
    // A current input: the guesses are final (flown again with what arrived, if within the window).
    if (run) this.closeRun(player);
    player.queue.push(input);
    while (player.queue.length > TUNE.net.maxQueuedInputs) {
      const dropped = player.queue.shift()!;
      player.owedMissile ||= dropped.missile;
      player.owedMine ||= dropped.mine;
    }
    if (this.lockstep) this.step();
  }

  private leave(id: number, destroyed = false): void {
    if (!this.players.delete(id)) return;
    this.world.removeShip(id);
    // The last human left an Arena match: it ends there (bots never play on alone).
    if (this.arena && this.players.size === 0 && this.arenaPhase !== 'closed') this.closeArena('Everyone left');
    // Destroyed with nobody else here: keep the planet (and its bots) running for a respawn.
    if (this.players.size === 0 && destroyed && this.botsEnabled && this.bots.size > 0) this.lingerUntil = this.tick + Math.round(this.tune.bots.lingerSeconds * this.tune.net.tickHz);
    if (this.players.size === 0 && this.tick >= this.lingerUntil) this.empty();
    this.broadcastRoster();
  }

  /** The last player is gone for good: the bots leave and the planet stops. */
  private empty(): void {
    this.lingerUntil = -1;
    for (const b of [...this.bots.keys()]) this.removeBot(b);
    this.stop();
  }

  private start(): void {
    if (this.timer || this.lockstep) return;
    this.lastStepAt = Date.now();
    this.timer = setInterval(() => this.pump(), 1000 / TUNE.net.tickHz / 2);
  }

  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Run as many fixed steps as real time calls for (at most a few, so a stall does not spiral). */
  private pump(): void {
    this.refreshConfig();
    const now = Date.now();
    const stepMs = this.dt * 1000;
    let steps = 0;
    while (now - this.lastStepAt >= stepMs && steps < 4) {
      this.step();
      this.lastStepAt += stepMs;
      steps++;
    }
    if (now - this.lastStepAt > stepMs * 4) this.lastStepAt = now;
  }

  private buys: { id: number; item: number; tier: number }[] = [];
  private pickupMoves=new Map<number,{id:number;x:number;y:number;value:number}>();
  private step(): void {
    for (const b of this.buys.splice(0)){const p=this.players.get(b.id);if(!p)continue;
      // Run levels: BUY carries a level card, and tier must equal the pilot's pick count, so a
      // repeated tap cannot pick twice. The old shop path stays for levelUp 0.
      if(this.tune.shop.levelUp){if(b.tier===p.ship.picks)this.world.pick(b.id,b.item);continue;}
      if(b.item!==EVOLVE_ITEM||(p.evolutions?.includes(b.tier) && evolutionBuild(p.look)===b.tier))this.world.buy(b.id,b.item,b.tier);}
    for (const p of this.players.values()) this.world.evolutionsOwned.set(p.id, p.evolutions ?? []);
    // Pilots away longer than the grace period lose their ship.
    // Disconnects (owner, 21 November 2026): a dropped ship is safe at once (it uses the arrival
    // protection), but one hit in the disconnectHitWindowSeconds before dropping stays exposed for
    // disconnectSafeSeconds, so unplugging never saves a fight. If the window runs out after the warp
    // lock, disconnectBankShare of the cargo banks instead of all being lost.
    const net = this.tune.net, hz = net.tickHz;
    for (const p of [...this.players.values()]) {
      if (p.awayUntil < 0 || p.droppedAt === undefined || p.droppedAt < 0) continue;
      if (this.tick >= p.awayUntil) {
        const home = !!this.world.layout && !this.world.siege;
        const share = p.ship.lockdown <= 0 && !this.world.siege && !this.arena ? Math.floor(bankedMinerals(p.ship, this.tune, home, 0) * net.disconnectBankShare) : 0;
        if (share > 0) void this.bankRun(p, share);
        this.leave(p.id);
        continue;
      }
      const away = (this.tick - p.droppedAt) / hz;
      if (away >= (p.hotDrop ? net.disconnectSafeSeconds : 0)) p.ship.arrival = Math.max(p.ship.arrival ?? 0, 0.5);
    }
    this.stepSiege();
    this.stepArena();
    for (const p of this.players.values()) if (p.down < 0) this.stepPlayer(p);
    this.stepBots();
    if (this.players.size === 0) {
      // Only a lingering planet ticks with nobody on it; it empties when the linger runs out.
      if (this.tick >= this.lingerUntil) return this.empty();
    }
    this.world.step();
    // Level cards on offer go to their pilot as a small text frame, only when the offer changes.
    if (this.tune.shop.levelUp) for (const p of this.players.values()) {
      const cards = this.world.cards.get(p.id) ?? [], key = cards.join(',') + '/' + p.ship.picks;
      if (key === p.cardsKey) continue;
      p.cardsKey = key;
      this.send(p, JSON.stringify({ type: 'cards', cards, picks: p.ship.picks }));
    }
    const ev = this.world.drain();
    this.scoreArena(ev);
    if (this.tutorial && this.onTutorialTick) {
      for (const p of this.players.values()) this.onTutorialTick(p.id, p.ship, ev);
    }
    if (ev.asteroids.length) this.broadcast(encodeAsteroids(ev.asteroids));
    if (ev.gone.length) this.broadcast(encodeGone(ev.gone));
    if (ev.shots.length) {
      // Each player hears every shot but their own main-gun shots, which they drew when they fired.
      // Turret shots are the server's decision, so their owner hears those too.
      for (const p of this.players.values()) {
        const others = ev.shots.filter((s) => s.owner !== p.id || s.side >= TURRET_SIDE);
        if (others.length) this.send(p, encodeShots(this.tick, others));
      }
    }
    if (ev.hits.length) this.broadcast(JSON.stringify({ type: 'hits', hits: ev.hits }));
    // Docked members unloaded salvage into the clan treasury (owner, Clan planets v0).
    if (ev.deposits.length && this.world.layout) {
      for (const d of ev.deposits) {
        this.treasury += d.amount;
        const p = this.players.get(d.id);
        if (p) this.send(p, JSON.stringify({ type: 'deposited', amount: d.amount }));
      }
      this.onTreasury?.(this.treasury);
      this.broadcast(JSON.stringify({ type: 'treasury', clan: this.world.layout.clan, total: this.treasury }));
    }
    if (ev.rams.length) this.broadcast(JSON.stringify({ type: 'rams', rams: ev.rams }));
    if (ev.hotZone) this.broadcast(this.hotZoneFrame());
    if (ev.blasts.length) this.broadcast(JSON.stringify({ type: 'blasts', blasts: ev.blasts }));
    // Slot weapons (owner, 13 December 2026): lightning arcs and gravity wells are drawn by every client.
    if (ev.zaps.length) this.broadcast(JSON.stringify({ type: 'zaps', zaps: ev.zaps }));
    if (ev.wells.length) this.broadcast(JSON.stringify({ type: 'wells', wells: ev.wells }));
    for(const p of ev.pickupsMoved)this.pickupMoves.set(p.id,p);
    for(const p of ev.pickupsGone)this.pickupMoves.delete(p.id);
    const moveTick=this.tick%Math.max(1,Math.round(this.tune.net.tickHz/this.tune.net.snapshotHz))===0;
    if(ev.pickups.length||ev.pickupsGone.length||(moveTick&&this.pickupMoves.size)){
      this.broadcast(JSON.stringify({type:'pickups',add:ev.pickups,remove:ev.pickupsGone,move:[...this.pickupMoves.values()]}));this.pickupMoves.clear();
    }
    const dead = new Set(ev.deaths.map((d) => d.id));
    if (ev.deaths.length) {
      // Everyone sees the explosion; whoever fired the killing shot scores.
      this.broadcast(JSON.stringify({ type: 'deaths', deaths: ev.deaths }));
      for (const d of ev.deaths) {
        const killer = d.killer ? (this.players.get(d.killer) ?? this.bots.get(d.killer)) : undefined;
        if (killer && !dead.has(killer.id)) killer.kills++;
        if (killer && this.war && (this.siegePhase === 'war' || this.siegePhase === 'release')) {
          const side = this.world.clanOf.get(killer.id) ?? 0;
          if (side === 1 || side === 2) this.warStats.kills[side]++;
          const rec = this.warStats.pilots.get(killer.id) ?? { name: killer.name, kills: 0 };
          rec.kills++;
          this.warStats.pilots.set(killer.id, rec);
        }
      }
    }
    // Power changes all the time; the leaderboard hears about it twice a second at most.
    if (this.tick % Math.max(1, Math.round(this.tune.net.tickHz / 2)) === 0) {
      const key = [...this.players.values(), ...this.bots.values()].map((p) => `${p.id}:${Math.floor(mineralBalance(p.ship,this.tune))}:${p.kills}:${upgradeCount(p.ship, this.tune)}`).join(',');
      if (key !== this.rosterKey) this.broadcastRoster();
      this.broadcastBounty();
    }
    if (this.tick % this.snapshotEvery === 0 || dead.size) {
      const full = this.tick % this.snapshotEvery === 0;
      // Build once per fan-out, after this tick's movement, never on join or config updates.
      const ships = [...this.players.values(), ...this.bots.values()];
      const indexed = full && this.players.size >= 6;
      const shipGrid = indexed && ships.length >= 48;
      const itemGrid = indexed && this.world.ordnance.size >= 48;
      this.shipCells.clear();
      this.itemCells.clear();
      if (shipGrid) for (const o of ships) this.shipCells.add(o,o.ship.x,o.ship.y);
      if (itemGrid) for (const o of this.world.ordnance.values()) this.itemCells.add(o,o.x,o.y);
      for (const p of this.players.values()) {
        if (p.awayUntil >= 0 || (!full && !dead.has(p.id))) continue;
        const {x,y} = p.ship, r = TUNE.net.interestRadius;
        this.send(p, this.snapshotFor(p, shipGrid ? this.shipCells.near(x,y,r) : ships));
        if(!this.tutorial&&(this.world.wings.size||p.sawWings)){
          const craft=wingFrame(this.world.wings,x,y,this.tune);
          if(craft.byteLength>1||p.sawWings)this.send(p,craft);
          p.sawWings=craft.byteLength>1;
        }
        const frame = this.ordnanceFor(p, itemGrid ? this.itemCells.near(x,y,r) : this.world.ordnance.values());
        if (frame) this.send(p,frame);
      }
    }
    // A destroyed bot leaves too and a new one comes after respawnSeconds.
    for (const id of dead) {
      if (!this.bots.has(id)) continue;
      const warClan = this.war ? this.world.clanOf.get(id) ?? 0 : 0;
      if (this.arena) {
        const side = this.world.clanOf.get(id) ?? 0, name = this.bots.get(id)!.name;
        this.removeBot(id);
        this.arenaBotRespawns.push({ side, name, at: this.tick + Math.max(1, Math.round(this.tune.arena.respawnSeconds * this.tune.net.tickHz)) });
        continue;
      }
      this.removeBot(id);
      if (warClan) this.warBotRespawns.push({ clan: warClan, at: this.tick + Math.max(1, Math.round((warClan === this.world.layout!.clan ? this.tune.siege.defenderRespawnSeconds : 0) * this.tune.net.tickHz)) });
      if (!this.manualBots) this.botRespawnAt.push(this.tick + Math.round(this.tune.bots.respawnSeconds * this.tune.net.tickHz));
    }
    // A destroyed ship leaves the planet. (Wrecks and loot come with the stash milestone.)
    for (const id of dead) {
      const p = this.players.get(id);
      if (!p) continue;
      if (this.war && (this.siegePhase === 'war' || this.siegePhase === 'release')) {
        this.downInWar(p);
        continue;
      }
      if (this.arena) {
        this.arenaDown(p);
        continue;
      }
      this.leave(id, true);
      try {
        p.ws.close(CLOSE.DESTROYED, 'destroyed');
      } catch {
        // Already closed.
      }
    }
    // Extracted: the warp run is complete and the ship launches off the planet. Everyone sees it
    // go; the pilot gets a result frame, the salvage carried out is banked (the room's own count,
    // once per run), the pilot hears the result, then the room closes their connection.
    const out = ev.extracted.filter((x) => this.players.has(x.id) && !dead.has(x.id));
    // Bots warp out too (owner): everyone sees them go, and a fresh bot follows after respawnSeconds.
    const botsOut = ev.extracted.filter((x) => this.bots.has(x.id) && !dead.has(x.id));
    if (out.length || botsOut.length) this.broadcast(JSON.stringify({ type: 'warpouts', ships: [...out, ...botsOut] }));
    for (const x of botsOut) {
      this.removeBot(x.id);
      this.botRespawnAt.push(this.tick + Math.round(this.tune.bots.respawnSeconds * this.tune.net.tickHz));
    }
    for (const x of out) {
      const p = this.players.get(x.id)!;
      // One currency (owner, 19 November 2026): the minerals carried out bank as credits, at this
      // planet's bank rate (none from the safe clan home planets, so they cannot be farmed).
      const salvage = bankedMinerals(p.ship, this.tune, !!this.world.layout && !this.world.siege, this.world.runSeconds(p.id));
      this.send(p, JSON.stringify({ type: 'extracted', power: Math.floor(mineralBalance(p.ship,this.tune)), kills: p.kills, salvage }));
      this.leave(x.id);
      void this.bankRun(p, salvage).then((result) => {
        this.send(p, JSON.stringify({ type: 'banked', ...result }));
        try {
          p.ws.close(CLOSE.EXTRACTED, 'extracted');
        } catch {
          // Already closed.
        }
      });
    }
  }

  /** Credit an extraction to the pilot's account, giving up after a few seconds. */
  private async bankRun(p: Player, salvage: number): Promise<{ amount: number; balance: number | null; error?: string }> {
    if (!this.bank) return { amount: 0, balance: null, error: 'no bank' };
    if (!p.secret) return { amount: 0, balance: null, error: 'no account' };
    try {
      const balance = await Promise.race([
        this.bank(p.secret, salvage, p.runId),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
      ]);
      return balance === null ? { amount: 0, balance: null, error: 'unknown account' } : { amount: salvage, balance };
    } catch {
      return { amount: 0, balance: null, error: 'bank unavailable' };
    }
  }

  /** Names, kills and power (hull, i.e. minerals carried) for the leaderboard and name tags. */
  private rosterKey = '';
  private broadcastRoster(): void {
    const players = [...this.players.values(), ...this.bots.values()];
    this.rosterKey = players.map((p) => `${p.id}:${Math.floor(mineralBalance(p.ship,this.tune))}:${p.kills}:${upgradeCount(p.ship, this.tune)}`).join(',');
    this.broadcast(JSON.stringify({ type: 'roster', players: players.map((p) => ({ id: p.id, name: p.name, kills: p.kills, power: Math.floor(mineralBalance(p.ship,this.tune)), level: upgradeCount(p.ship, this.tune), bot: this.bots.has(p.id), look: (p as Partial<Player>).look ?? {}, clan: (p as Partial<Player>).clan ?? this.world.clanOf.get(p.id) ?? 0 })) }));
  }

  /**
   * Bounty (owner design): a marker on the strongest real player (bots never carry it), with
   * their position, so everyone else can track them from anywhere on the planet. Needs at least
   * two players. The holder keeps it on a tie, so it does not flicker between equals.
   */
  private bountyId = 0;
  private broadcastBounty(): void {
    // No bounty in the Space Tavern: nobody can be hunted there.
    if (this.world.peaceful) return;
    const humans = [...this.players.values()].filter((p) => p.ship.hp > 0);
    let leader = 0;
    // Arena: the marker follows the current MVP (bots included), so the other side knows who to hunt.
    if (this.arena) {
      const mvp = this.arenaPhase === 'live' ? this.arenaMvp() : null;
      leader = mvp && this.world.ships.get(mvp.id) ? mvp.id : 0;
      this.bountyId = leader;
      const ms = this.world.ships.get(leader);
      this.broadcast(JSON.stringify({ type: 'bounty', id: leader, x: ms ? Math.round(ms.x) : 0, y: ms ? Math.round(ms.y) : 0 }));
      return;
    }
    if (humans.length >= 2) {
      const top = Math.max(...humans.map((p) => p.ship.hullMax));
      const holder = this.players.get(this.bountyId);
      leader = holder && holder.ship.hp > 0 && holder.ship.hullMax >= top ? holder.id : humans.find((p) => p.ship.hullMax === top)!.id;
    }
    this.bountyId = leader;
    const s = this.players.get(leader)?.ship;
    this.broadcast(JSON.stringify({ type: 'bounty', id: leader, x: s ? Math.round(s.x) : 0, y: s ? Math.round(s.y) : 0 }));
  }

  private broadcast(buf: ArrayBuffer | string): void {
    for (const p of this.players.values()) this.send(p, buf);
  }

  /** A late input arrived for guessed slot seq: it is acknowledged, and flown in if the run is still replayable. */
  private fillLate(p: Player, run: GuessRun, late: ShipInput): void {
    p.owedDash ||= late.dash;
    p.owedMissile ||= late.missile;
    p.owedMine ||= late.mine;
    p.owedWarp = p.owedWarp !== late.warp; // two dropped presses cancel out
    p.last = late;
    run.filled++;
    if (run.firstFill < 0) run.firstFill = this.tick;
    const slot = late.seq - run.startSeq;
    if (run.replay && slot >= 0 && slot < run.replay.guesses.length) {
      run.replay.real[slot] = steering(late);
      run.replay.dirty = true;
    }
  }

  /** The guesses are final: fly in whatever late inputs arrived, then forget the run. */
  private closeRun(p: Player): void {
    if (p.run?.replay?.dirty) this.rewind(p, p.run);
    p.run = null;
  }

  /**
   * Fly the run again from its start twice, once on the guesses and once with the real inputs that
   * have arrived, and move the live ship by the difference. Only the input's effect changes: hits,
   * knockback and collisions the world applied meanwhile stay. The client predicted the real inputs
   * all along, so after this its ship and the server's agree and nothing snaps.
   */
  private rewind(p: Player, run: GuessRun): void {
    const r = run.replay;
    if (!r) return;
    r.dirty = false;
    if (p.ship.hp <= 0 || !this.world.ships.has(p.id)) return;
    const guessed = copyShip(r.base), real = copyShip(r.base), dt = stepSeconds(this.tune);
    const n = r.guesses.length;
    let gFired = 0, rFired = 0;
    for (let k = 0; k < n; k++) {
      const gShots = guessed.shots, rShots = real.shots;
      stepShip(guessed, r.guesses[k], dt, this.tune, this.world.motionFloor(p.id, guessed), false);
      stepShip(real, r.real[k] ?? r.guesses[k], dt, this.tune, this.world.motionFloor(p.id, real), false);
      if (guessed.shots !== gShots) gFired++;
      // A shot the pilot really fired in a stalled step, beyond those the guess already fired: fire it
      // now, from where the ship really was then and flown on by the steps since (late shot replay).
      if (real.shots !== rShots && ++rFired > gFired) this.world.fireLate(p.id, real, n - k);
    }
    // The steps just flown again are no longer guesses: a later fill in the same run moves the ship
    // only by what that fill changes, never again by what this one did.
    for (let k = 0; k < n; k++) if (r.real[k]) r.guesses[k] = r.real[k]!;
    const W = this.tune.world.width, H = this.tune.world.height, s = p.ship;
    s.x = wrap(s.x + wrapDelta(real.x, guessed.x, W), W);
    s.y = wrap(s.y + wrapDelta(real.y, guessed.y, H), H);
    s.heading = angleDelta(s.heading + angleDelta(real.heading, guessed.heading), 0);
    s.travelHeading = angleDelta((s.travelHeading ?? s.heading) + angleDelta(real.travelHeading ?? real.heading, guessed.travelHeading ?? guessed.heading), 0);
    s.speed = Math.max(0, s.speed + real.speed - guessed.speed);
    // The guns' heat follows the shots really fired, so a stall neither gives free shots nor locks them.
    s.heat = Math.min(1, Math.max(0, s.heat + real.heat - guessed.heat));
    if (s.heat >= 1 - 1e-10) s.overheated = true; else if (s.overheated && s.heat <= this.tune.weapon.unlockHeat) s.overheated = false;
  }

  /**
   * One simulation step per tick, each consuming one client input, so the server and the
   * client's prediction take the same number of steps. Ships always fly forward, so a late
   * input cannot simply be waited for: the step runs with the last input repeated (a GuessRun),
   * and the late input, when it arrives, fills that guessed slot and is flown in by rewind().
   */
  private stepPlayer(p: Player): void {
    // The ship waits at its spawn until a small buffer of inputs has arrived (jitter buffer). Input 1
    // then fills the first step, and a client whose frames are uneven never runs the queue dry.
    // Starting with an empty queue would put the server permanently ahead of the input stream.
    if (!p.started) {
      if (p.queue.length < TUNE.net.inputBufferSteps) return;
      p.started = true;
    }
    // Late inputs that arrived since the last tick are flown in now; a slow sender (fills that keep
    // trickling in, never catching up) is forgiven: its guesses stand and later inputs count as current.
    if (p.run?.replay?.dirty) this.rewind(p, p.run);
    if (p.run && p.run.firstFill >= 0 && this.tick - p.run.firstFill > TUNE.net.forgiveGuessAfterTicks) this.closeRun(p);
    const steps = 1; // Server clock is authoritative, even when a client floods the queue
    for (let i = 0; i < steps; i++) {
      p.queuedLow = Math.min(p.queuedLow ?? 0xff, p.queue.length);
      const input = p.queue.shift();
      if (input) p.last = input;
      // A short gap (jitter, a long frame) repeats the last input; a pilot gone quiet (a hidden tab, a
      // frozen page) must not keep thrusting and firing on it, so the ship goes hands-off (owner, 12 December 2026).
      p.silentTicks = input || p.heard ? 0 : (p.silentTicks ?? 0) + 1;
      p.heard = false;
      if (p.silentTicks > Math.round(this.tune.net.silentInputIdleSeconds * this.tune.net.tickHz)) p.last = { ...IDLE_INPUT, seq: p.last.seq };
      if (!input) {
        const run = p.run ??= { startSeq: p.last.seq + 1, length: 0, filled: 0, firstFill: -1, replay: { base: copyShip(p.ship), guesses: [], real: [], dirty: false } };
        run.length++;
        if (run.replay && run.length > TUNE.net.rewindSteps) run.replay = null;
        run.replay?.guesses.push(steering(p.last));
      }
      // A guessed step repeats the last input without its one-shot presses (dash, missile, mine,
      // warp): repeating them would fire twice or toggle the warp back off. A dash or warp owed
      // from a dropped input applies now.
      const dash = (input ? input.dash : false) || p.owedDash;
      const warp = (input ? input.warp : false) !== p.owedWarp;
      p.owedDash = false;
      p.owedWarp = false;
      const missile = (input?.missile ?? false) || p.owedMissile;
      const mine = (input?.mine ?? false) || p.owedMine;
      p.owedMissile = false;
      p.owedMine = false;
      this.world.stepShip(p.id, { ...p.last, dash, warp: warp && !this.arena, missile, mine });
    }
  }

  /** Everything near this player, using wrapped distance. Their own ship always comes first. */
  private snapshotFor(p: Player, candidates: readonly {id:number;ship:ShipState;down?:number}[] = [...this.players.values(), ...this.bots.values()]): ArrayBuffer {
    const r2 = TUNE.net.interestRadius * TUNE.net.interestRadius;
    const ships: SnapshotShip[] = [{ id: p.id, ...copyShip(p.ship) }];
    for (const o of candidates) {
      // A destroyed ship is never sent as a live one; its death went out in 'deaths' and plays locally.
      if (o.id === p.id || (o.down ?? -1) >= 0 || o.ship.hp <= 0) continue;
      if (wrapDist2(o.ship.x, o.ship.y, p.ship.x, p.ship.y, TUNE.world.width, TUNE.world.height) > r2) continue;
      ships.push({ id: o.id, ...copyShip(o.ship) });
    }
    // Acknowledge the guessed slots too: the ship already includes those steps, so the client must not
    // replay its own inputs for them on top. The snapshot also says how many are still guesses and
    // whether the server will still fly them again (GuessRun), so the client knows to keep its own path.
    // queued: how many inputs were waiting at this pilot's leanest step since the last snapshot. Its
    // client runs its clock a little fast or slow to keep this at net.inputBufferSteps (Overwatch's
    // buffer refill), so after a stall the cushion comes back instead of every step being a guess.
    const run = p.run, queued = p.queuedLow ?? p.queue.length;
    p.queuedLow = undefined;
    return encodeSnapshot(this.tick, run ? run.startSeq - 1 + run.length : p.last.seq, ships, run ? run.length - run.filled : 0, !!run?.replay, queued);
  }

  /** Missiles and mines near this player. */
  private ordnanceFor(p: Player, candidates: Iterable<Ordnance>): ArrayBuffer | null {
    const r2 = TUNE.net.interestRadius * TUNE.net.interestRadius;
    const items: OrdnanceView[] = [];
    for (const o of candidates) {
      if (wrapDist2(o.x, o.y, p.ship.x, p.ship.y, TUNE.world.width, TUNE.world.height) > r2) continue;
      const max = o.kind === 'missile' ? this.tune.missile.hp : this.tune.mine.hp;
      items.push({ id: o.id, kind: o.kind === 'missile' ? o.heavy?2:0 : 1, owner: o.owner, target: Math.max(0,o.target), x: o.x, y: o.y, heading: o.heading, hp: o.hp / max, armed: this.tick >= o.armAt });
    }
    // Reliable ordered socket: send the first empty list (including after reconnect)
    // and each transition back to empty, then suppress identical clears.
    if (!items.length && p.sentEmptyOrdnance) return null;
    p.sentEmptyOrdnance = items.length === 0;
    return encodeOrdnance(items);
  }

  private send(p: Player, buf: ArrayBuffer|string): void {
    if (p.awayUntil >= 0) return;
    try {
      p.ws.send(buf);
    } catch {
      this.leave(p.id);
    }
  }
}
