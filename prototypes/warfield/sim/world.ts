// Warfield game rules. One World runs a round on the Downtown + Civic Plaza map: vehicles (human
// or bot driven, through the same input), creep infantry waves, shots, capture points, tickets and
// building destruction. It is authoritative on the server and runs as-is in the browser for the
// offline match. Fixed tick (World.hz); everything that clients draw is also emitted as an
// event (shots, booms, collapses), so the network layer only forwards them.
import {
  KIND_RULES, TDM_ARENAS, baseOf, MAP_H, MAP_W, YARD, buildMap, inYard, cardinal, inRect, isTower, pushOut, segRect, spillRect,
  type Building, type GameMap, type Side,
} from './map';
import { applyRound, newCampaign, roundPair, type Campaign, type RoundResult } from './campaign';
import { Nav } from './nav';
import { RectGrid } from './grid';
import { makeRng } from './rng';
import {
  ALTS_PER_VEHICLE, PERKS_PER_VEHICLE, TDM_ALTS, SKINS_PER_VEHICLE, TUNE, stats, unaimed, weapon, weaponOf,
  type Slot, type VehicleStats, type VehicleType, type WeaponKey, type WeaponStats,
} from './tune';
import { COMMANDER_COUNT, TDM_COMMANDERS, abilityTimes, commanderKey, loadoutStats } from './commanders';
import { botInput, newBrain, pickVehicle, type Brain } from './bots';

export interface PlayerInput {
  /** Move direction in world space, length 0..1. */
  mx: number;
  my: number;
  /** Aim point in world space. */
  ax: number;
  ay: number;
  /** Main weapon held (fires each ammo pip as it is ready). */
  fire: boolean;
  /** Alternate weapon held. */
  alt?: boolean;
}

/** One weapon slot's state: ammo pips (fractional while refilling), the gap before the next pip,
 *  the rounds left in the burst being fired, a queued trigger (ticks it stays queued), and for a
 *  lock-on missile the aircraft it is locking (0 none) and how long it has held it (s). */
export interface WeaponState { ammo: number; gap: number; burst: number; burstT: number; queued: number; lock: number; lockT: number }

/** A tank's smoke screen: friendly vehicles inside take less damage, and enemy tap-targeting
 *  does not lock into it. */
export interface Smoke { id: number; side: Side; x: number; y: number; until: number }

export interface Mine { id: number; side: Side; owner: number; player: number; x: number; y: number; armAt: number; until: number }

export interface Vehicle {
  id: number;
  side: Side;
  type: VehicleType;
  player: number;
  x: number;
  y: number;
  /** Velocity (m/s), for lead and rendering. */
  vx: number;
  vy: number;
  /** Forward speed for ground vehicles (negative when reversing). */
  speed: number;
  heading: number;
  turret: number;
  hp: number;
  maxHp: number;
  /** Main (0) and alternate (1) weapons: stats with the loadout applied, and their state. */
  wpn: [WeaponStats & { key: WeaponKey }, WeaponStats & { key: WeaponKey }];
  ws: [WeaponState, WeaponState];
  /** Last tick this vehicle fired or was hit (out-of-combat regeneration waits on it). */
  combatAt: number;
  /** Perk (0 none, 1..3) and shape skin (0..2), chosen by the driver. */
  perk: number;
  skin: number;
  /** This vehicle's stats: its type's, with the perk and the commander's passive applied. */
  st: VehicleStats;
  /** The driver's commander (0..7, see commanders.ts), ability cooldown and active time left (s). */
  cmd: number;
  abilityCd: number;
  abilityLeft: number;
  /** Enemy vehicles already rammed during this Ram shield. */
  rammed: number[];
  /** Alternate weapon picked (0 standard, 1 the sidegrade), and the squad an APC last dropped. */
  alt: number;
  squadId: number;
}

export interface Creep {
  id: number;
  /** Seconds until this soldier can fire another javelin at a ground vehicle. */
  jav: number;
  side: Side;
  x: number;
  y: number;
  hp: number;
  heading: number;
  reload: number;
  goal: number;
  think: number;
  moving: boolean;
  /** Squad id: a wave spawns as squads of `creeps.squadSize` that share a goal and keep together. */
  squad: number;
  /** A dropped squad heads for this point (index) until it holds it; -1 for wave infantry. */
  pin: number;
}

export interface Shot {
  id: number;
  side: Side;
  weapon: WeaponKey;
  /** Fired from a heli: comes down from above, so buildings do not stop it on the way. */
  air: boolean;
  owner: number;
  x: number;
  y: number;
  dx: number;
  dy: number;
  left: number;
  /** Damage at impact (the firing vehicle's, perk and commander included). */
  dmg: number;
  /** Multipliers from the firer's commander: vs buildings, vs aircraft. */
  bmult: number;
  airMult: number;
  /** Vehicle id this shot homes on (Flak's lock-on burst), or 0. */
  homing: number;
  /** Lag compensation: ticks back in time the shot tests targets at (what its human shooter saw). */
  rewind?: number;
}

export interface Player {
  id: number;
  name: string;
  side: Side;
  bot: boolean;
  /** A tutorial practice target: stands still and never respawns. */
  dummy?: boolean;
  vehicle: number;
  choice: VehicleType;
  /** Loadout for the chosen vehicle: perk (0 none, 1..3), shape skin (0..2) and alternate
   *  weapon (0 standard, 1 the sidegrade). */
  perk: number;
  skin: number;
  alt: number;
  /** Commander (0..7), applied from the next deploy, and a pending ability press. */
  commander: number;
  wantAbility: boolean;
  /** Tick the player respawns (when vehicle is 0). */
  respawnAt: number;
  diedX: number;
  diedY: number;
  input: PlayerInput;
  /** Online humans: movement commands queued from the client, one per client tick, each moved
   *  once (so the client's prediction replays exactly), and the last one applied (ack). */
  cmds?: { input: PlayerInput; seq: number; trig: -1 | Slot }[];
  ack?: number;
  brain: Brain | null;
  kills: number;
  deaths: number;
}

export interface PointState { owner: 0 | Side; /** -1 (Blue) .. 1 (Red) */ progress: number; contested: boolean }

export type WorldEvent =
  | { k: 'shot'; id: number; weapon: WeaponKey; side: Side; x: number; y: number; dx: number; dy: number; dist: number; home?: number; /** Lag-compensated: draw on arrival. */ lc?: 1 }
  | { k: 'rear'; x: number; y: number; by: number }
  | { k: 'ability'; v: number; c: number; side: Side; x: number; y: number }
  | { k: 'tracer'; side: Side; x0: number; y0: number; x1: number; y1: number; j?: 1 }
  | { k: 'squad'; side: Side; x: number; y: number }
  | { k: 'swap'; player: number; v: number; x: number; y: number }
  | { k: 'smoke'; side: Side; x: number; y: number }
  | { k: 'boom'; x: number; y: number; size: number; air: boolean; cannon?: true; armorAngle?: number; /** The shot that ended here, so the drawn round stops at this point. */ shot?: number; lc?: 1 }
  | { k: 'kill'; x: number; y: number; side: Side; type: VehicleType | 'creep'; victim: number; killer: number }
  | { k: 'bhit'; id: number; hp: number }
  | { k: 'collapse'; id: number; dir: number }
  | { k: 'point'; id: number; owner: 0 | Side }
  /** winner 0: a TDM draw. taken -1: no district changed hands (TDM). */
  | { k: 'round'; winner: 0 | Side; taken: number; campaignWon: boolean };

export type Phase = 'battle' | 'over';
export type GameMode = 'conquest' | 'tdm';

const TAU = Math.PI * 2;
export const wrapAngle = (a: number): number => {
  a = (a + Math.PI) % TAU;
  if (a < 0) a += TAU;
  return a - Math.PI;
};

/** Online command queue: at most this many held, and applied per server tick (catching up after a
 *  gap without letting a client move faster than the clock). */
const MAX_CMD_QUEUE = 8;
const MAX_CMDS_PER_TICK = 3;
/** Commands a player may be behind before the server applies more than one a tick. */
const CMD_BACKLOG = 2;
/** Lag compensation reaches at most this far back (0.4 s at 20 Hz). */
const MAX_REWIND_TICKS = 8;

export class World {
  tick = 0;
  phase: Phase = 'battle';
  phaseUntil = 0;
  winner: 0 | Side = 0;
  /** 'conquest': points, tickets, creep waves; the winner takes a district. 'tdm': vehicles only,
   *  a death costs one ticket, the round ends at zero tickets or when the clock runs out, and the
   *  campaign does not move. Takes effect at the next resetRound(). */
  mode: GameMode = 'conquest';
  /** TDM: the arena's district (the host's pick, one of TDM_ARENAS), or -1 for the first. Takes
   *  effect at the next resetRound(). */
  arena = -1;
  /** TDM: the tick the round's clock runs out. */
  endsAt = 0;
  round = 1;
  tickets: Record<Side, number> = { 1: TUNE.round.tickets, 2: TUNE.round.tickets };
  buildings: Building[] = [];
  /** Spatial index over `buildings` (see grid.ts); rebuilt with the map. */
  private grid = new RectGrid([], 1, 1);
  map!: GameMap;
  campaign: Campaign;
  /** The last round's result, shown while the round is over. */
  result: RoundResult | null = null;
  /** Called whenever the campaign changes (the server stores it). */
  onCampaign: (c: Campaign) => void = () => {};
  readonly nav = new Nav();
  points: PointState[] = [];
  vehicles = new Map<number, Vehicle>();
  creeps = new Map<number, Creep>();
  shots: Shot[] = [];
  /** Server only: human shots test targets where that player saw them (TUNE.net.interpDelayMs ago). */
  lagComp = false;
  /** Recent positions for lag compensation, newest last: vehicles [x, y, heading], creeps [x, y]. */
  private hist: { tick: number; v: Map<number, [number, number, number]>; c: Map<number, [number, number]> }[] = [];
  /** Javelins in flight: the damage lands when the missile does (owner, 9 Dec 2026). */
  javelins: { target: number; left: number; x: number; y: number }[] = [];
  mines: Mine[] = [];
  smokes: Smoke[] = [];
  players = new Map<number, Player>();
  events: WorldEvent[] = [];
  /** Ticks until each side's next creep wave. */
  private waveIn: Record<Side, number> = { 1: 0, 2: 0 };
  private nextId = 1;
  /** Props fell since the last flow-field rebuild; rebuilt at most every TUNE.props.navRebuildSec. */
  private navDirty = false;
  private navAt = 0;
  private nextPlayer = 1;
  readonly rng: () => number;

  /** Ticks a second: TUNE.net.tickHz on the server, TUNE.net.offlineTickHz in the offline war
   *  (faster, so your own vehicle answers the controls sooner). Fixed for the World's life. */
  readonly hz: number;

  constructor(seed = 1, campaign: Campaign = newCampaign(), hz = TUNE.net.tickHz, mode: GameMode = 'conquest', arena = -1) {
    this.hz = hz;
    this.mode = mode;
    this.arena = arena;
    this.rng = makeRng(seed);
    this.campaign = campaign;
    this.resetRound();
  }


  get dt(): number { return 1 / this.hz; }
  sec(s: number): number { return Math.round(s * this.hz); }

  private id(): number {
    const id = this.nextId;
    this.nextId = this.nextId >= 60000 ? 1 : this.nextId + 1;
    return id;
  }

  // ------------------------------------------------------------------ round

  resetRound() {
    const [left, right] = roundPair(this.campaign);
    // TDM is fought in a one-district arena the host picks (owner, 10 Dec 2026); by default the
    // first one offered.
    this.map = this.mode === 'tdm' ? buildMap(TDM_ARENAS.includes(this.arena) ? this.arena : TDM_ARENAS[0], -1) : buildMap(left, right);
    this.buildings = this.map.buildings;
    this.grid = new RectGrid(this.buildings, MAP_W, MAP_H);
    // Old Town starts with some buildings already down: rubble cover from earlier fighting.
    for (const b of this.buildings) {
      if (!b.ruin) continue;
      b.collapsed = true; b.hp = 0; b.dir = b.ruinDir; b.spill = spillRect(b, b.dir);
    }
    this.rebuildNav();
    this.result = null;
    const tdm = this.mode === 'tdm';
    // TDM points are neutral and never change hands: bots still use them as places to fight over.
    this.points = this.map.points.map((p) => (tdm ? { owner: 0, progress: 0, contested: false } : { owner: p.start, progress: p.start === 1 ? -1 : p.start === 2 ? 1 : 0, contested: false }));
    const t = tdm ? TUNE.tdm.tickets : TUNE.round.tickets;
    this.tickets = { 1: t, 2: t };
    this.endsAt = this.tick + this.sec(TUNE.tdm.timeSec);
    this.vehicles.clear();
    this.creeps.clear();
    this.shots = [];
    this.javelins = [];
    this.mines = [];
    this.smokes = [];
    this.phase = 'battle';
    this.winner = 0;
    this.waveIn = { 1: 0, 2: this.sec(TUNE.creeps.waveIntervalSec / 2) };
    for (const p of this.players.values()) {
      p.vehicle = 0;
      p.respawnAt = this.tick;
      // TDM keeps a per-round scoreboard (owner, 12 Dec 2026); Conquest's tally runs on.
      if (this.mode === 'tdm') { p.kills = 0; p.deaths = 0; }
      p.diedX = baseOf(p.side, this.map.w).x;
      p.diedY = baseOf(p.side, this.map.w).y;
    }
  }

  /** Run the battle forward without anyone watching, so a new war starts mid-battle. */
  warmUp(seconds: number) {
    const n = this.sec(seconds);
    for (let i = 0; i < n; i++) { this.step(); this.events.length = 0; }
  }

  // ------------------------------------------------------------------ players

  addPlayer(name: string, bot: boolean, side?: Side): Player {
    const humans = (s: Side) => [...this.players.values()].filter((p) => p.side === s && !p.bot).length;
    const s: Side = side ?? (humans(1) <= humans(2) ? 1 : 2);
    const p: Player = {
      id: this.nextPlayer++, name, side: s, bot, vehicle: 0, choice: 'tank', perk: 0, skin: 0, alt: 0, commander: 0, wantAbility: false, respawnAt: this.tick,
      diedX: NaN, diedY: NaN, input: { mx: 0, my: 0, ax: 0, ay: 0, fire: false, alt: false }, brain: bot ? newBrain() : null, kills: 0, deaths: 0,
    };
    this.players.set(p.id, p);
    if (!bot) this.trimBots(s);
    return p;
  }

  removePlayer(id: number) {
    const p = this.players.get(id);
    if (!p) return;
    if (p.vehicle) this.vehicles.delete(p.vehicle);
    this.players.delete(id);
    this.fillBots();
  }

  /** False for a humans-only multiplayer room: no bots drive, and empty seats stay empty. */
  botsOn = true;
  /** False in the tutorial: no infantry waves. */
  wavesOn = true;

  /** Tutorial: a still, unmanned enemy vehicle of `type` at (x, y) with `hp`. Returns its player id. */
  addDummy(type: VehicleType, side: Side, x: number, y: number, heading: number, hp: number): number {
    const p = this.addPlayer('Target', false, side);
    p.dummy = true;
    p.choice = type;
    const v = this.newVehicle(p, x, y, heading);
    v.hp = Math.min(v.maxHp, hp);
    this.collideStatic(v, v.st.radius, true);
    return p.id;
  }

  /** Keep each side at `perSide` drivers: bots fill empty seats (unless bots are off). */
  fillBots() {
    if (!this.botsOn) {
      for (const p of [...this.players.values()]) if (p.bot) { if (p.vehicle) this.vehicles.delete(p.vehicle); this.players.delete(p.id); }
      return;
    }
    for (const s of [1, 2] as Side[]) {
      let n = [...this.players.values()].filter((p) => p.side === s).length;
      while (n < this.perSide) {
        this.addPlayer(`Bot ${this.nextPlayer}`, true, s);
        n++;
      }
      this.trimBots(s);
    }
  }

  /** A human took a seat: drop a bot on that side, preferring one waiting to respawn. */
  private trimBots(s: Side) {
    const side = [...this.players.values()].filter((p) => p.side === s);
    let extra = side.length - this.perSide;
    const bots = side.filter((p) => p.bot).sort((a, b) => Number(!!a.vehicle) - Number(!!b.vehicle));
    for (const b of bots) {
      if (extra <= 0) break;
      if (b.vehicle) this.vehicles.delete(b.vehicle);
      this.players.delete(b.id);
      extra--;
    }
  }

  /** A trigger pull (a released aim stick, a tap, a click): fires one ammo pip of the slot as soon
   *  as it is loaded and the turret is on target, if that happens within 2 s (time for the turret to come round). */
  trigger(playerId: number, slot: Slot): boolean {
    const p = this.players.get(playerId);
    const v = p?.vehicle ? this.vehicles.get(p.vehicle) : undefined;
    // An empty weapon ignores the pull (it used to stay queued and fire on its own once a pip
    // refilled). It returns false so the client can play a dry click.
    if (!v || v.ws[slot].ammo < 1) return false;
    // A lock-on missile waits for its lock: the pull stays queued for the lock time and a bit more.
    v.ws[slot].queued = this.sec(Math.max(2, v.wpn[slot].lockSec + 1));
    return true;
  }

  /** The ability key or button: used on the next tick if the vehicle's ability is ready. */
  useAbility(playerId: number) {
    const p = this.players.get(playerId);
    if (p) p.wantAbility = true;
  }

  setInput(playerId: number, input: PlayerInput) {
    const p = this.players.get(playerId);
    if (p && !p.bot) p.input = input;
  }

  /** An online client's movement command (seq counts up by one per client tick). */
  queueCmd(playerId: number, input: PlayerInput, seq: number, trig: -1 | Slot = -1) {
    const p = this.players.get(playerId);
    if (!p || p.bot) return;
    p.cmds ??= [];
    p.cmds.push({ input, seq, trig });
    if (p.cmds.length > MAX_CMD_QUEUE) p.cmds.splice(0, p.cmds.length - MAX_CMD_QUEUE);
  }

  /** True when a building that stops shots stands between (x0, y0) and (x1, y1). */
  private coverBetween(x0: number, y0: number, x1: number, y1: number, air: boolean): boolean {
    for (const i of this.grid.query(x0, y0, x1, y1)) {
      const b = this.buildings[i];
      if (b.collapsed || !KIND_RULES[b.kind].shots || (air && !isTower(b))) continue;
      if (segRect(x0, y0, x1, y1, b) >= 0) return true;
    }
    return false;
  }

  /** Apply queued commands: each moves the vehicle one client tick. One a tick, so a burst that
   *  arrived together still moves the vehicle evenly for everyone watching (owner, 12 Dec 2026:
   *  other players saw it step); more only when the queue has fallen behind (a jitter buffer). */
  private runCmds(p: Player, v: Vehicle | undefined, dt: number) {
    const q = p.cmds!.length;
    const cmds = p.cmds!.splice(0, q > CMD_BACKLOG * 2 ? MAX_CMDS_PER_TICK : q > CMD_BACKLOG ? 2 : 1);
    for (const c of cmds) {
      p.input = c.input;
      p.ack = c.seq;
      if (!v || !this.vehicles.has(v.id)) continue;
      if (c.trig !== -1) this.trigger(p.id, c.trig);
      this.moveVehicle(v, c.input, dt);
    }
  }

  // ------------------------------------------------------------------ step

  step() {
    this.tick++;
    const dt = this.dt;
    if (this.phase === 'over') {
      if (this.tick >= this.phaseUntil) { this.round++; this.resetRound(); }
      return;
    }
    this.spawnPlayers();
    this.spawnWaves();
    for (const p of this.players.values()) {
      const v = p.vehicle ? this.vehicles.get(p.vehicle) : undefined;
      if (!v) { if (p.cmds) this.runCmds(p, undefined, dt); continue; }
      if (p.bot && p.brain) p.input = botInput(this, p, v, p.brain);
      if (!p.bot && this.swapAtHome(p, v)) { if (p.cmds) this.runCmds(p, undefined, dt); continue; }
      this.stepAbility(p, v, dt);
      this.stepRepair(v, dt);
      if (p.cmds) {
        // Online: movement per command (none this tick if none arrived), weapons per tick.
        this.runCmds(p, v, dt);
        this.stepWeapons(v, p.input, dt);
      } else this.driveVehicle(v, p.input, dt);
    }
    this.separateVehicles();
    this.stepCreeps(dt);
    if (this.lagComp) this.record();
    this.stepShots(dt);
    this.stepMines();
    if (this.smokes.length) this.smokes = this.smokes.filter((m) => this.tick < m.until);
    if (this.mode === 'tdm') this.stepTdm();
    else {
      this.stepPoints(dt);
      this.stepTickets(dt);
    }
    if (this.navDirty && this.tick - this.navAt >= this.sec(TUNE.props.navRebuildSec)) this.rebuildNav(false);
    this.nav.work(1);
  }

  private spawnPlayers() {
    const tdm = this.mode === 'tdm';
    for (const p of this.players.values()) {
      if (p.vehicle || this.tick < p.respawnAt || p.dummy) continue;
      if (p.bot) {
        const pick = <T>(a: T[]) => a[Math.floor(this.rng() * a.length)];
        p.choice = tdm ? 'tank' : pickVehicle(this, p.side);
        // Bots run varied loadouts too, so the battlefield shows every perk and shape.
        p.perk = Math.floor(this.rng() * (PERKS_PER_VEHICLE + 1));
        p.skin = Math.floor(this.rng() * SKINS_PER_VEHICLE);
        p.alt = tdm ? pick(TDM_ALTS) : Math.floor(this.rng() * ALTS_PER_VEHICLE);
        p.commander = tdm ? pick(TDM_COMMANDERS) : Math.floor(this.rng() * COMMANDER_COUNT);
      }
      this.legalLoadout(p);
      const at = this.spawnSpot(p);
      this.newVehicle(p, at.x, at.y, p.side === 1 ? 0 : Math.PI);
      if (p.brain) p.brain.goal = -1;
    }
  }

  /** A fresh vehicle for the player's current loadout at (x, y): full health and ammo. */
  private newVehicle(p: Player, x: number, y: number, heading: number): Vehicle {
    const st = loadoutStats(p.choice, p.perk, p.commander);
    const v: Vehicle = {
      id: this.id(), side: p.side, type: p.choice, player: p.id, x, y, vx: 0, vy: 0, speed: 0,
      heading, turret: heading, hp: st.hp, maxHp: st.hp,
      wpn: [weaponOf(st, 0), weaponOf(st, 1, p.alt)], ws: [newWeaponState(st, 0, 0), newWeaponState(st, 1, p.alt)], combatAt: -9999,
      perk: p.perk, skin: p.skin, st, cmd: p.commander, abilityCd: 0, abilityLeft: 0, rammed: [], alt: p.alt, squadId: 0,
    };
    this.vehicles.set(v.id, v);
    p.vehicle = v.id;
    return v;
  }

  /** In the home yard a changed loadout takes effect at once (owner, 6 Dec 2026): the vehicle is
   *  rebuilt where it stands with full health and ammo. The ability cooldown carries over. */
  private swapAtHome(p: Player, v: Vehicle): boolean {
    if (!inYard(p.side, v.x, this.map.w)) return false;
    this.legalLoadout(p);
    if (p.choice === v.type && p.perk === v.perk && p.skin === v.skin && p.alt === v.alt && p.commander === v.cmd) return false;
    this.vehicles.delete(v.id);
    const n = this.newVehicle(p, v.x, v.y, v.heading);
    n.abilityCd = v.abilityCd;
    this.collideStatic(n, n.st.radius, true);
    this.events.push({ k: 'swap', player: p.id, v: n.id, x: n.x, y: n.y });
    return true;
  }

  /** Holds a loadout to the mode's rules (the server's word, whatever a client sends). TDM: tanks
   *  only, one of the TDM alternates (default the AT missile), a TDM commander. Conquest: only a
   *  vehicle's own two alternates. */
  legalLoadout(p: Player) {
    if (this.mode === 'tdm') {
      p.choice = 'tank';
      if (!TDM_ALTS.includes(p.alt)) p.alt = TDM_ALTS[0];
      if (!TDM_COMMANDERS.includes(p.commander)) p.commander = TDM_COMMANDERS[0];
    } else if (p.alt >= ALTS_PER_VEHICLE) p.alt = 0;
  }

  /** Seats per side: TUNE.tdm.perSide in TDM (3v3, owner 10 Dec 2026), else TUNE.bots.vehiclesPerSide. */
  get perSide(): number { return this.mode === 'tdm' ? TUNE.tdm.perSide : TUNE.bots.vehiclesPerSide; }

  /** The enemy cannot enter a side's home yard: push a body of `side` back out of the other's. */
  keepOut(p: { x: number; y: number }, side: Side, rad: number) {
    if (side === 1) { if (p.x > this.map.w - YARD - rad) p.x = this.map.w - YARD - rad; }
    else if (p.x < YARD + rad) p.x = YARD + rad;
  }

  /** Every deploy is at your base (owner, 6 Dec 2026: the map is small enough). */
  private spawnSpot(p: Player): { x: number; y: number } {
    const at = baseOf(p.side, this.map.w);
    const a = this.rng() * TAU, r = 3 + this.rng() * 6;
    const spot = { x: at.x + Math.cos(a) * r, y: at.y + Math.sin(a) * r };
    this.collideStatic(spot, 3, true);
    return spot;
  }

  /** Enemy ground units near a point: no spawning there, so a point can actually be taken. */
  underAttack(i: number, side: Side): boolean {
    const pt = this.map.points[i], r = TUNE.capture.radius * 2;
    for (const k of this.creeps.values()) if (k.side !== side && Math.hypot(k.x - pt.x, k.y - pt.y) < r) return true;
    for (const v of this.vehicles.values()) if (v.side !== side && v.type !== 'heli' && Math.hypot(v.x - pt.x, v.y - pt.y) < r) return true;
    return false;
  }

  private spawnWaves() {
    if (!this.wavesOn || this.mode === 'tdm') return;
    const c = TUNE.creeps;
    for (const s of [1, 2] as Side[]) {
      if (--this.waveIn[s] > 0) continue;
      this.waveIn[s] = this.sec(c.waveIntervalSec);
      let count = 0;
      for (const k of this.creeps.values()) if (k.side === s) count++;
      const base = baseOf(s, this.map.w);
      let squad = 0;
      for (let i = 0; i < c.waveSize && count < c.maxPerSide; i++, count++) {
        if (i % c.squadSize === 0) squad = this.id();
        const k: Creep = {
          id: this.id(), side: s, x: base.x + (this.rng() - 0.5) * 8, y: base.y + (i - c.waveSize / 2) * 2.2,
          hp: c.hp, heading: s === 1 ? 0 : Math.PI, reload: this.rng() * c.reloadSec, goal: -1, think: 0, moving: true, squad, pin: -1, jav: this.rng() * c.javelinReloadSec,
        };
        this.creeps.set(k.id, k);
      }
    }
  }

  // ------------------------------------------------------------------ vehicles

  /** Apply one tick of input to a vehicle: movement, turret, fire. Shared by humans and bots. */
  driveVehicle(v: Vehicle, input: PlayerInput, dt: number) {
    this.moveVehicle(v, input, dt);
    this.stepWeapons(v, input, dt);
  }

  /** Movement only: the part an online client predicts for its own vehicle. */
  moveVehicle(v: Vehicle, input: PlayerInput, dt: number) {
    const st = v.st;
    const spd = st.speed * (this.active(v, 'blitz') ? TUNE.commanders.blitz.speedMult : 1);
    const mag = Math.min(1, Math.hypot(input.mx, input.my));
    const aimA = Math.atan2(input.ay - v.y, input.ax - v.x);
    if (v.type === 'heli') {
      const tvx = mag > 0.05 ? (input.mx / Math.max(mag, 1e-6)) * mag * spd : 0;
      const tvy = mag > 0.05 ? (input.my / Math.max(mag, 1e-6)) * mag * spd : 0;
      const k = Math.min(1, (st.accel / spd) * dt * 2);
      v.vx += (tvx - v.vx) * k;
      v.vy += (tvy - v.vy) * k;
      v.x = clamp(v.x + v.vx * dt, 4, this.map.w - 4);
      v.y = clamp(v.y + v.vy * dt, 4, MAP_H - 4);
      this.keepOut(v, v.side, st.radius);
      // Towers taller than the flight height are walls to a heli: it slides along them.
      const px = v.x, py = v.y;
      for (const b of this.buildings) if (isTower(b) && inRect(b, v.x, v.y, st.radius)) pushOut(v, st.radius, b);
      if (px !== v.x || py !== v.y) { const k = Math.pow(0.5, dt * 20); v.vx *= k; v.vy *= k; }
      v.heading = turnToward(v.heading, aimA, st.turnRate * dt);
      v.turret = v.heading;
    } else {
      let target = 0;
      if (mag > 0.1) {
        let want = Math.atan2(input.my, input.mx);
        let dir = 1;
        if (Math.abs(wrapAngle(want - v.heading)) > 2.2) { want = wrapAngle(want + Math.PI); dir = -1; }
        v.heading = turnToward(v.heading, want, st.turnRate * dt);
        // Keep turnCarry of the speed through a turn so the vehicle arcs instead of stopping to pivot.
        const align = Math.cos(wrapAngle(want - v.heading)), carry = st.turnCarry ?? 0;
        target = dir * mag * spd * (carry + (1 - carry) * Math.max(0, align)) * (dir < 0 ? 0.6 : 1);
      }
      // Rubble, spills and props: ground vehicles cross at rubbleSpeedMult (half speed).
      if (this.nav.slow('veh', v.x, v.y) || this.onObstacle(v.x, v.y, st.radius * 0.6)) target *= TUNE.buildings.rubbleSpeedMult;
      const ds = st.accel * dt;
      v.speed += clamp(target - v.speed, -ds * 1.5, ds);
      const ox = v.x, oy = v.y;
      v.x += Math.cos(v.heading) * v.speed * dt;
      v.y += Math.sin(v.heading) * v.speed * dt;
      // Scraping a wall bleeds speed: 0.85 per 1/20 s, the same at any tick rate.
      if (this.collideStatic(v, st.radius, true)) v.speed *= Math.pow(0.85, dt * 20);
      const kx = v.x;
      this.keepOut(v, v.side, st.radius);
      if (kx !== v.x) v.speed *= Math.pow(0.85, dt * 20);
      this.crushProps(v);
      this.crushInfantry(v);
      v.vx = (v.x - ox) / dt;
      v.vy = (v.y - oy) / dt;
      v.turret = turnToward(v.turret, aimA, st.turretRate * dt);
    }
  }

  private stepWeapons(v: Vehicle, input: PlayerInput, dt: number) {
    const aimA = Math.atan2(input.ay - v.y, input.ax - v.x);
    // The gun only fires once it points at the aim (within TUNE.aim.fireCone); see fireRound.
    const onTarget = Math.abs(wrapAngle(aimA - v.turret)) < TUNE.aim.fireCone;
    // Weapons are safe inside your home yard (you are invulnerable there, so no firing out of it).
    const home = inYard(v.side, v.x, this.map.w);
    this.stepWeapon(v, 0, input.fire && !home, onTarget, input, dt, home);
    this.stepWeapon(v, 1, !!input.alt && !home, onTarget, input, dt, home);
  }

  /** Refill ammo, run a burst, and start a new pip when held or triggered. */
  private stepWeapon(v: Vehicle, slot: Slot, held: boolean, onTarget: boolean, input: PlayerInput, dt: number, safe = false) {
    const W = v.wpn[slot], s = v.ws[slot], C = TUNE.commanders;
    const fast = this.active(v, 'lifeline') ? C.lifeline.reloadMult : this.active(v, 'flak') ? C.flak.reloadMult : 1;
    if (s.ammo < W.mag) s.ammo = Math.min(W.mag, s.ammo + dt / (W.refillSec * fast));
    s.gap = Math.max(0, s.gap - dt);
    if (s.queued > 0) s.queued--;
    if (safe) { s.queued = 0; s.burst = 0; s.lock = 0; s.lockT = 0; return; }
    if (W.lockSec > 0) this.stepLock(v, W, s, input, dt);
    if (s.burst > 0) {
      s.burstT -= dt;
      while (s.burst > 0 && s.burstT <= 1e-6) { this.fireRound(v, W, input); s.burst--; s.burstT += W.burstGap; }
      return;
    }
    if (!(held || s.queued > 0) || s.ammo < 1 || s.gap > 0) return;
    // A lock-on missile needs its lock; it launches up and turns, so the turret need not be on it.
    if (W.lockSec > 0) { if (!s.lock || s.lockT < W.lockSec) return; }
    // Mines, smoke and squads act where the vehicle is; everything else waits for the turret.
    else if (!unaimed(W) && !onTarget) return;
    // One dropped squad alive per APC at a time.
    if (W.squad && v.squadId) for (const k of this.creeps.values()) if (k.squad === v.squadId) return;
    s.ammo -= 1;
    s.queued = 0;
    s.burst = W.burst;
    s.burstT = 0;
    s.gap = W.pipGap + W.burst * W.burstGap;
    while (s.burst > 0 && s.burstT <= 1e-6) { this.fireRound(v, W, input); s.burst--; s.burstT += W.burstGap; }
  }

  /** Lock-on: the enemy aircraft nearest the aim line, in range and in front of the aim. Holding the
   *  same one builds the lock; a new one, or none, starts it again. Ace's flares break it. */
  private stepLock(v: Vehicle, W: WeaponStats, s: WeaponState, input: PlayerInput, dt: number) {
    const aimA = Math.atan2(input.ay - v.y, input.ax - v.x);
    const ax = Math.cos(aimA), ay = Math.sin(aimA);
    let best = 0, bs = -Infinity;
    for (const o of this.vehicles.values()) {
      if (o.side === v.side || o.type !== 'heli' || this.active(o, 'ace')) continue;
      const dx = o.x - v.x, dy = o.y - v.y, d = Math.hypot(dx, dy);
      if (d > W.range || d < 1e-3) continue;
      const cos = (dx * ax + dy * ay) / d;
      if (cos < TUNE.aim.lockCos) continue;
      const score = cos - d / W.range * 0.3 + (o.id === s.lock ? 0.2 : 0);
      if (score > bs) { bs = score; best = o.id; }
    }
    if (best && best === s.lock) s.lockT += dt;
    else { s.lock = best; s.lockT = 0; }
  }

  /** True over a standing prop or a rubble spill (the nav grid cells are coarse). */
  private onObstacle(x: number, y: number, r: number): boolean {
    for (const b of this.buildings) {
      if (!b.collapsed) { if (b.kind !== 'building' && inRect(b, x, y, r)) return true; }
      else if (inRect(b, x, y) || (b.spill && inRect(b.spill, x, y, r))) return true;
    }
    return false;
  }

  /** A moving ground vehicle runs over enemy infantry in its path (owner, 8 Dec 2026). */
  private crushInfantry(v: Vehicle) {
    if (Math.abs(v.speed) < TUNE.creeps.crushMinSpeed) return;
    const reach = v.st.radius + TUNE.creeps.radius;
    for (const c of [...this.creeps.values()]) {
      if (c.side === v.side) continue;
      if ((c.x - v.x) ** 2 + (c.y - v.y) ** 2 < reach * reach) this.damageCreep(c, 999, v.id);
    }
  }

  /** A ground vehicle driving into a car or fence flattens it (and loses a little speed). */
  private crushProps(v: Vehicle) {
    const r = v.st.radius * 0.8;
    for (const i of [...this.near(v.x, v.y, r)]) { // a copy: a collapse below may query again
      const b = this.buildings[i];
      if (b.collapsed || !KIND_RULES[b.kind].crush || !inRect(b, v.x, v.y, r)) continue;
      this.damageBuilding(b, b.hp + 1, Math.cos(v.heading), Math.sin(v.heading));
      v.speed *= TUNE.props.crushSlow;
    }
  }

  /** Keep a ground body out of buildings (and spills, for vehicles) and inside the map. Vehicles
   *  pass into crushable props (crushProps flattens them); infantry never do. */
  collideStatic(p: { x: number; y: number }, rad: number, vehicle: boolean): boolean {
    let hit = false;
    for (const w of this.map.water) if (inRect(w, p.x, p.y, rad) && pushOut(p, rad, w)) hit = true;
    // A push can carry the body a little way, so look a margin past its radius.
    for (const i of this.near(p.x, p.y, rad + 3)) {
      const b = this.buildings[i];
      if (!b.collapsed) {
        if (vehicle && b.kind !== 'building') continue; // props are slow ground, not walls, to vehicles
        if (inRect(b, p.x, p.y, rad) && pushOut(p, rad, b)) hit = true;
      }
    }
    const cx = clamp(p.x, rad, this.map.w - rad), cy = clamp(p.y, rad, MAP_H - rad);
    if (cx !== p.x || cy !== p.y) { p.x = cx; p.y = cy; hit = true; }
    return hit;
  }

  private separateVehicles() {
    const vs = [...this.vehicles.values()];
    for (let i = 0; i < vs.length; i++) {
      for (let j = i + 1; j < vs.length; j++) {
        const a = vs[i], b = vs[j];
        if ((a.type === 'heli') !== (b.type === 'heli')) continue;
        const ra = stats(a.type).radius, rb = stats(b.type).radius;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy), min = ra + rb;
        if (d >= min || d < 1e-4) continue;
        const push = (min - d) / 2;
        if (a.side !== b.side && a.type !== 'heli') { this.ram(a, b); this.ram(b, a); }
        a.x -= (dx / d) * push; a.y -= (dy / d) * push;
        b.x += (dx / d) * push; b.y += (dy / d) * push;
      }
    }
  }

  /** Rush's ram shield: touching an enemy vehicle hurts it once per activation. */
  private ram(r: Vehicle, o: Vehicle) {
    if (!this.active(r, 'rush') || r.rammed.includes(o.id)) return;
    r.rammed.push(o.id);
    this.damageVehicle(o, TUNE.commanders.rush.ramDamage, r.id);
  }

  /** One round of a weapon (every pellet of it), or one mine. */
  private fireRound(v: Vehicle, W: WeaponStats & { key: WeaponKey }, input: PlayerInput) {
    const C = TUNE.commanders;
    v.combatAt = this.tick;
    if (W.mine) { this.dropMine(v); return; }
    if (W.smoke) { this.dropSmoke(v); return; }
    if (W.squad) { this.dropSquad(v); return; }
    const key = commanderKey(v.cmd);
    const dmg = W.damage * (this.active(v, 'blitz') ? C.blitz.damageMult : 1);
    const bmult = key === 'breaker' ? C.breaker.passiveBuildingMult * (this.active(v, 'breaker') ? C.breaker.buildingMult : 1) : 1;
    const airMult = key === 'flak' ? C.flak.passiveAirDamage : 1;
    const aimDist = clamp(Math.hypot(input.ax - v.x, input.ay - v.y), 6, W.range);
    // A round leaves along the aim line itself when the turret is within the fire cone of it, so a
    // shot goes where the player aimed rather than up to a few degrees off.
    const aimA = Math.atan2(input.ay - v.y, input.ax - v.x);
    let base = Math.abs(wrapAngle(aimA - v.turret)) < TUNE.aim.fireCone ? aimA : v.turret;
    // A locked missile leaves toward its target.
    const locked = W.lockSec > 0 ? this.vehicles.get(v.ws[1].lock) : undefined;
    if (locked) base = Math.atan2(locked.y - v.y, locked.x - v.x);
    for (let i = 0; i < W.pellets; i++) {
      const a = base + (W.spread ? (this.rng() - 0.5) * 2 * W.spread : 0);
      const dx = Math.cos(a), dy = Math.sin(a);
      let dist = W.toAimPoint ? aimDist * (1 + (W.scatter ? (this.rng() - 0.5) * 2 * W.scatter : 0)) : W.range;
      // Flak's lock-on burst: anti-air rounds home on the nearest enemy aircraft in front.
      let homing = locked ? locked.id : 0;
      if (locked) dist = W.range * 1.4;
      else if (this.active(v, 'flak') && W.vsAir > 0) {
        let bd = C.flak.lockRange;
        for (const o of this.vehicles.values()) {
          if (o.side === v.side || o.type !== 'heli' || this.active(o, 'ace')) continue;
          const d = Math.hypot(o.x - v.x, o.y - v.y);
          if (d < bd && ((o.x - v.x) * dx + (o.y - v.y) * dy) / Math.max(d, 1e-6) > 0.3) { bd = d; homing = o.id; }
        }
        if (homing) dist = W.range * 1.3;
      }
      const x = v.x + dx * v.st.radius, y = v.y + dy * v.st.radius;
      // A lock-on missile climbs after its aircraft, so (like a heli's rounds) only towers stop it.
      const s: Shot = { id: this.id(), side: v.side, weapon: W.key, air: v.type === 'heli' || W.lockSec > 0, owner: v.id, x, y, dx, dy, left: dist, dmg, bmult, airMult, homing };
      if (this.lagComp && !this.players.get(v.player)?.bot) s.rewind = Math.min(this.hist.length - 1, TUNE.net.interpDelayMs / 1000 * this.hz);
      this.shots.push(s);
      const lc = s.rewind ? { lc: 1 as const } : {};
      this.events.push(homing ? { k: 'shot', id: s.id, weapon: W.key, side: v.side, x, y, dx, dy, dist, home: homing, ...lc } : { k: 'shot', id: s.id, weapon: W.key, side: v.side, x, y, dx, dy, dist, ...lc });
    }
  }

  /** An AT mine behind the vehicle. A player keeps at most TUNE.mines.maxPerPlayer across all their
   *  lives (respawning does not reset the count); laying one more removes their oldest. */
  private dropMine(v: Vehicle) {
    const M = TUNE.mines;
    const back = v.st.radius + 1.2;
    const m: Mine = {
      id: this.id(), side: v.side, owner: v.id, player: v.player, x: v.x - Math.cos(v.heading) * back, y: v.y - Math.sin(v.heading) * back,
      armAt: this.tick + this.sec(M.armSec), until: this.tick + this.sec(M.lifeSec),
    };
    this.collideStatic(m, 0.5, false);
    this.mines.push(m);
    const own = this.mines.filter((o) => o.player === v.player);
    for (let i = 0; i < own.length - M.maxPerPlayer; i++) this.mines.splice(this.mines.indexOf(own[i]), 1);
  }

  /** A smoke cloud where the tank stands (TUNE.smoke). */
  private dropSmoke(v: Vehicle) {
    this.smokes.push({ id: this.id(), side: v.side, x: v.x, y: v.y, until: this.tick + this.sec(TUNE.smoke.lifeSec) });
    this.events.push({ k: 'smoke', side: v.side, x: v.x, y: v.y });
  }

  /** True when a vehicle of `side` at (x, y) is inside one of its side's smoke clouds. */
  inSmoke(side: Side, x: number, y: number): boolean {
    const r = TUNE.smoke.radius;
    for (const m of this.smokes) if (m.side === side && Math.hypot(m.x - x, m.y - y) < r) return true;
    return false;
  }

  /** An APC drops a squad behind it, sent to the point nearest the APC (owner, 6 Dec 2026). */
  private dropSquad(v: Vehicle) {
    const c = TUNE.creeps;
    let pin = 0, bd = Infinity;
    for (let i = 0; i < this.map.points.length; i++) {
      const pt = this.map.points[i], d = Math.hypot(pt.x - v.x, pt.y - v.y);
      if (d < bd) { bd = d; pin = i; }
    }
    const squad = this.id();
    v.squadId = squad;
    const back = v.st.radius + 1.5, bx = v.x - Math.cos(v.heading) * back, by = v.y - Math.sin(v.heading) * back;
    for (let i = 0; i < TUNE.squadDrop.size; i++) {
      const a = v.heading + Math.PI + (i - (TUNE.squadDrop.size - 1) / 2) * 0.5;
      const k: Creep = {
        id: this.id(), side: v.side, x: bx + Math.cos(a) * 1.2, y: by + Math.sin(a) * 1.2, hp: c.hp, heading: v.heading + Math.PI,
        reload: this.rng() * c.reloadSec, goal: pin, think: this.sec(1), moving: true, squad, pin, jav: this.rng() * c.javelinReloadSec,
      };
      this.collideStatic(k, c.radius, false);
      this.creeps.set(k.id, k);
    }
    this.events.push({ k: 'squad', side: v.side, x: bx, y: by });
  }

  /** Armed mines go off under enemy ground vehicles. */
  private stepMines() {
    if (!this.mines.length) return;
    const W = weapon('mines'), M = TUNE.mines;
    this.mines = this.mines.filter((m) => {
      if (this.tick >= m.until) return false;
      if (this.tick < m.armAt) return true;
      for (const v of this.vehicles.values()) {
        if (v.side === m.side || v.type === 'heli') continue;
        if (Math.hypot(v.x - m.x, v.y - m.y) > M.triggerRadius + v.st.radius * 0.5) continue;
        this.damageVehicle(v, W.damage * W.vsGround, m.owner);
        // The blast also hits other enemy ground vehicles (half) and infantry within the splash.
        for (const o of [...this.vehicles.values()]) {
          if (o === v || o.side === m.side || o.type === 'heli') continue;
          const d = Math.hypot(o.x - m.x, o.y - m.y);
          if (d < W.splash + o.st.radius) this.damageVehicle(o, W.damage * W.vsGround * 0.5, m.owner, (o.x - m.x) / (d || 1), (o.y - m.y) / (d || 1));
        }
        for (const c of [...this.creeps.values()]) {
          if (c.side === m.side) continue;
          const d = Math.hypot(c.x - m.x, c.y - m.y);
          if (d < W.splash) this.damageCreep(c, W.damage * W.vsCreep * (1 - d / W.splash * 0.5), m.owner);
        }
        this.events.push({ k: 'boom', x: m.x, y: m.y, size: W.splash, air: false });
        return false;
      }
      return true;
    });
  }

  /** Slow regeneration out of combat (Wrench: faster and sooner), and repair at a held point. */
  private stepRepair(v: Vehicle, dt: number) {
    if (v.hp >= v.maxHp) return;
    const R = TUNE.repair, wr = commanderKey(v.cmd) === 'wrench' ? TUNE.commanders.wrench : null;
    let rate = 0;
    if (this.tick - v.combatAt >= this.sec(R.delaySec * (wr ? wr.passiveDelayMult : 1))) rate += R.regenPerSec * (wr ? wr.passiveRegenMult : 1);
    for (let i = 0; i < this.map.points.length; i++) {
      const pt = this.map.points[i], ps = this.points[i];
      if (ps.owner !== v.side || ps.contested) continue;
      if (Math.hypot(pt.x - v.x, pt.y - v.y) < TUNE.capture.radius) { rate += R.pointPerSec; break; }
    }
    if (rate > 0) v.hp = Math.min(v.maxHp, v.hp + v.maxHp * rate * dt);
  }

  // ------------------------------------------------------------------ commanders

  /** True while the vehicle's commander ability `key` is running. */
  active(v: Vehicle, key: string): boolean {
    return v.abilityLeft > 0 && commanderKey(v.cmd) === key;
  }

  /** Timers, passives over time, and using the ability (a human's press, or a bot's choice). */
  private stepAbility(p: Player, v: Vehicle, dt: number) {
    v.abilityCd = Math.max(0, v.abilityCd - dt);
    if (v.abilityLeft > 0) { v.abilityLeft = Math.max(0, v.abilityLeft - dt); if (v.abilityLeft === 0) v.rammed.length = 0; }
    const want = p.bot ? v.abilityCd <= 0 && this.botWantsAbility(v) : p.wantAbility;
    p.wantAbility = false;
    if (want) this.activateAbility(v);
  }

  activateAbility(v: Vehicle): boolean {
    if (v.abilityCd > 0 || !this.vehicles.has(v.id)) return false;
    const { cooldown, duration } = abilityTimes(v.cmd);
    v.abilityCd = cooldown;
    v.abilityLeft = duration;
    v.rammed.length = 0;
    const C = TUNE.commanders;
    switch (commanderKey(v.cmd)) {
      case 'wrench': v.hp = Math.min(v.maxHp, v.hp + v.maxHp * C.wrench.repairFrac); break;
      case 'lifeline': for (const i of [0, 1] as Slot[]) v.ws[i].ammo = v.wpn[i].mag; break;
      case 'ace': for (const s of this.shots) if (s.homing === v.id) s.homing = 0; break;
      default: break;
    }
    this.events.push({ k: 'ability', v: v.id, c: v.cmd, side: v.side, x: v.x, y: v.y });
    return true;
  }

  /** Simple bot judgement: use the ability when it would help right now. */
  private botWantsAbility(v: Vehicle): boolean {
    let foe = Infinity, foeHeli = Infinity, foeGround = Infinity, foeAA = Infinity;
    for (const o of this.vehicles.values()) {
      if (o.side === v.side) continue;
      const d = Math.hypot(o.x - v.x, o.y - v.y);
      foe = Math.min(foe, d);
      if (o.type === 'heli') foeHeli = Math.min(foeHeli, d); else foeGround = Math.min(foeGround, d);
      if (o.type === 'aa') foeAA = Math.min(foeAA, d);
    }
    const hp = v.hp / v.maxHp, range = v.wpn[0].range;
    switch (commanderKey(v.cmd)) {
      case 'blitz': case 'lifeline': return foe < range;
      case 'wrench': return hp < 0.5;
      case 'ghost': return foe < TUNE.commanders.ghost.pulseRadius * 0.7;
      case 'flak': return v.wpn[0].vsAir > 0 && foeHeli < range;
      case 'breaker': return foeGround < range;
      case 'rush': return foeGround < 14 || hp < 0.35;
      case 'ace': return v.type === 'heli' ? foeAA < weapon('aagun').range || this.shots.some((s) => s.homing === v.id) : hp < 0.4;
      default: return false;
    }
  }

  // ------------------------------------------------------------------ shots

  /** Store this tick's positions for lag compensation (a short window, MAX_REWIND_TICKS + 1). */
  private record() {
    const v = new Map<number, [number, number, number]>(), c = new Map<number, [number, number]>();
    for (const o of this.vehicles.values()) v.set(o.id, [o.x, o.y, o.heading]);
    for (const o of this.creeps.values()) c.set(o.id, [o.x, o.y]);
    this.hist.push({ tick: this.tick, v, c });
    if (this.hist.length > MAX_REWIND_TICKS + 1) this.hist.shift();
  }

  /** Interpolated history entry `ago` ticks back (fractional): [older, newer, blend]. */
  private past(ago: number) {
    const h = this.hist, at = h.length - 1 - ago;
    if (at <= 0) return { a: h[0], b: h[0], k: 0 };
    const i = Math.floor(at);
    return { a: h[i], b: h[Math.min(h.length - 1, i + 1)], k: at - i };
  }

  private pastVehicle(v: Vehicle, ago: number): [number, number, number] {
    const { a, b, k } = this.past(ago);
    const p = a?.v.get(v.id), q = b?.v.get(v.id);
    if (!p || !q) return [v.x, v.y, v.heading];
    return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k, p[2] + wrapAngle(q[2] - p[2]) * k];
  }

  private pastCreep(c: Creep, ago: number): [number, number] {
    const { a, b, k } = this.past(ago);
    const p = a?.c.get(c.id), q = b?.c.get(c.id);
    if (!p || !q) return [c.x, c.y];
    return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
  }

  private stepShots(dt: number) {
    const keep: Shot[] = [];
    for (const s of this.shots) {
      const st = weapon(s.weapon);
      if (s.homing) {
        const t = this.vehicles.get(s.homing);
        if (!t || this.active(t, 'ace')) s.homing = 0;
        else {
          const want = Math.atan2(t.y - s.y, t.x - s.x);
          const a = turnToward(Math.atan2(s.dy, s.dx), want, (st.turn || TUNE.commanders.flak.missileTurn) * dt);
          s.dx = Math.cos(a); s.dy = Math.sin(a);
        }
      }
      let step = Math.min(s.left, st.shotSpeed * dt);
      // Nothing flies into the enemy's home yard: a shot ends at its edge.
      const edge = s.side === 1 ? this.map.w - YARD : YARD;
      let stopped = false;
      if (s.dx !== 0 && (s.side === 1 ? s.x + s.dx * step > edge : s.x + s.dx * step < edge)) {
        step = Math.max(0, (edge - s.x) / s.dx); stopped = true;
      }
      const x1 = s.x + s.dx * step, y1 = s.y + s.dy * step;
      let best = 1.01;
      let hitV: Vehicle | null = null, hitC: Creep | null = null, hitB: Building | null = null;
      // Buildings stop shots fired from the ground. A heli's rounds come down from above, so only
      // towers taller than its flight height stop them.
      {
        for (const i of this.grid.query(s.x, s.y, x1, y1)) {
          const b = this.buildings[i];
          if (b.collapsed || !KIND_RULES[b.kind].shots || (s.air && !isTower(b))) continue;
          const t = segRect(s.x, s.y, x1, y1, b);
          if (t >= 0 && t < best) { best = t; hitB = b; }
        }
      }
      for (const v of this.vehicles.values()) {
        if (v.side === s.side) continue;
        const air = v.type === 'heli';
        if (air ? st.vsAir <= 0 : st.vsGround <= 0) continue;
        // Flares (Ace) spoof proximity fuses: only a direct hit counts.
        const vs = stats(v.type);
        const r = vs.radius + (air && st.proximity && !this.active(v, 'ace') ? st.proximity : 0);
        // The drawn hull is longer than the movement circle: shots test the hull's box too, so a
        // shell crossing the nose, tail or a corner hits (owner, 9 Dec 2026).
        const [vx, vy, vh] = s.rewind ? this.pastVehicle(v, s.rewind) : [v.x, v.y, v.heading];
        const tc = segCircle(s.x, s.y, x1, y1, vx, vy, r);
        const tb = segHull(s.x, s.y, x1, y1, vx, vy, vh, vs.hullFront, vs.hullBack, vs.hullHalf);
        const t = tc < 0 ? tb : tb < 0 ? tc : Math.min(tc, tb);
        // Lag compensation hits the target where the shooter saw it, but not once it has reached
        // cover since (owner, 12 Dec 2026): a shell that would have to pass a standing building
        // to reach where the target is now misses.
        if (t >= 0 && t < best && s.rewind && this.coverBetween(s.x, s.y, v.x, v.y, s.air)) continue;
        if (t >= 0 && t < best) { best = t; hitV = v; hitB = null; }
      }
      if (st.vsCreep > 0) {
        for (const c of this.creeps.values()) {
          if (c.side === s.side) continue;
          const [cx, cy] = s.rewind ? this.pastCreep(c, s.rewind) : [c.x, c.y];
          const t = segCircle(s.x, s.y, x1, y1, cx, cy, TUNE.creeps.radius + 0.4);
          if (t >= 0 && t < best) { best = t; hitC = c; hitV = null; hitB = null; }
        }
      }
      if (best <= 1) {
        const hx = s.x + (x1 - s.x) * best, hy = s.y + (y1 - s.y) * best;
        this.impact(s, hx, hy, hitV, hitC, hitB);
        continue;
      }
      s.x = x1; s.y = y1; s.left -= step;
      if (stopped) { this.events.push({ k: 'boom', x: s.x, y: s.y, size: 1, air: s.air, shot: s.id, ...(s.rewind ? { lc: 1 as const } : {}) }); continue; }
      if (s.left <= 0.01) {
        // End of flight: aimed weapons burst at the aim point (and can hit the roof below).
        if (st.toAimPoint) {
          const b = s.air ? this.buildings.find((q) => !q.collapsed && inRect(q, s.x, s.y)) ?? null : null;
          this.impact(s, s.x, s.y, null, null, b);
        }
        continue;
      }
      keep.push(s);
    }
    this.shots = keep;
  }

  private impact(s: Shot, x: number, y: number, v: Vehicle | null, c: Creep | null, b: Building | null) {
    const st = weapon(s.weapon);
    const dmg = s.dmg;
    if (v) this.damageVehicle(v, dmg * (v.type === 'heli' ? st.vsAir * s.airMult : st.vsGround), s.owner, s.dx, s.dy);
    if (c) this.damageCreep(c, dmg * st.vsCreep, s.owner);
    if (b) this.damageBuilding(b, dmg * st.buildingMult * s.bmult, s.dx, s.dy);
    if (st.splash > 0) {
      for (const o of [...this.vehicles.values()]) {
        if (o === v || o.side === s.side || o.type === 'heli') continue;
        const d = Math.hypot(o.x - x, o.y - y);
        if (d < st.splash + stats(o.type).radius) this.damageVehicle(o, dmg * st.vsGround * 0.5, s.owner, (o.x - x) / (d || 1), (o.y - y) / (d || 1));
      }
      for (const o of [...this.creeps.values()]) {
        if (o === c || o.side === s.side) continue;
        const d = Math.hypot(o.x - x, o.y - y);
        if (d < st.splash) this.damageCreep(o, dmg * st.vsCreep * (1 - d / st.splash * 0.5), s.owner);
      }
      // Blast damage chips nearby props (walls, sandbags, cars), so explosions clear cover.
      for (const pb of this.buildings) {
        if (pb === b || pb.collapsed || pb.kind === 'building') continue;
        if (inRect(pb, x, y, st.splash)) this.damageBuilding(pb, dmg * st.buildingMult * 0.5, pb.x0 + pb.x1 - 2 * x, pb.y0 + pb.y1 - 2 * y);
      }
    }
    const air = !!v && v.type === 'heli';
    this.events.push({ k: 'boom', x, y, size: st.splash > 0 ? st.splash : 1, air, shot: s.id, ...(s.rewind ? { lc: 1 as const } : {}), ...(s.weapon === 'cannon' ? { cannon: true as const } : {}),
      ...(s.weapon === 'cannon' && v && !air ? { armorAngle: Math.atan2(y - v.y, x - v.x) } : {}) });
  }

  /** Damage a vehicle. (dx, dy) is the direction the hit travels: ground vehicles take less from
   *  the front and more from the rear (TUNE.armor). `force` (debug only) ignores yard and rush. */
  damageVehicle(v: Vehicle, dmg: number, by: number, dx?: number, dy?: number, force = false) {
    if (dmg <= 0 || !this.vehicles.has(v.id)) return;
    if (!force && (this.active(v, 'rush') || inYard(v.side, v.x, this.map.w))) return;
    v.combatAt = this.tick;
    if (dx !== undefined && dy !== undefined && v.type !== 'heli') {
      const A = TUNE.armor;
      const c = -(Math.cos(v.heading) * dx + Math.sin(v.heading) * dy);
      if (c > A.frontCos) dmg *= A.front;
      else if (c < A.rearCos) {
        dmg *= A.rear;
        const kv = this.vehicles.get(by);
        if (kv && !this.players.get(kv.player)?.bot) this.events.push({ k: 'rear', x: v.x, y: v.y, by: kv.player });
      } else dmg *= A.side;
    }
    if (this.smokes.length && this.inSmoke(v.side, v.x, v.y)) dmg *= TUNE.smoke.damageMult;
    v.hp -= dmg;
    if (v.hp > 0) return;
    this.vehicles.delete(v.id);
    const p = this.players.get(v.player);
    const killer = this.vehicles.get(by);
    const kp = killer ? this.players.get(killer.player) : undefined;
    if (kp) kp.kills++;
    if (p) {
      p.vehicle = 0;
      p.deaths++;
      p.diedX = v.x; p.diedY = v.y;
      p.respawnAt = this.tick + this.sec(TUNE.round.respawnSeconds);
    }
    this.tickets[v.side] -= this.mode === 'tdm' ? 1 : TUNE.round.vehicleDeathCost;
    this.events.push({ k: 'kill', x: v.x, y: v.y, side: v.side, type: v.type, victim: v.player, killer: kp?.id ?? 0 });
    this.events.push({ k: 'boom', x: v.x, y: v.y, size: 5, air: v.type === 'heli' });
  }

  damageCreep(c: Creep, dmg: number, by: number) {
    if (dmg <= 0 || !this.creeps.has(c.id) || inYard(c.side, c.x, this.map.w)) return;
    if (this.inRubble(c.x, c.y) || this.inCover(c.x, c.y)) dmg *= 1 - TUNE.creeps.rubbleCover;
    c.hp -= dmg;
    if (c.hp > 0) return;
    this.creeps.delete(c.id);
    if (this.mode !== 'tdm') this.tickets[c.side] -= TUNE.round.creepDeathCost;
    const killer = this.vehicles.get(by);
    this.events.push({ k: 'kill', x: c.x, y: c.y, side: c.side, type: 'creep', victim: 0, killer: killer?.player ?? 0 });
  }

  /** Client prediction: copy a collapse the server reported (no damage, no events). */
  mirrorCollapse(id: number, dir: number) {
    const b = this.buildings[id];
    if (!b || b.collapsed) return;
    b.hp = 0; b.collapsed = true; b.dir = dir;
    if (b.kind === 'building') b.spill = spillRect(b, b.dir);
    this.rebuildNav(false);
  }

  damageBuilding(b: Building, dmg: number, dx: number, dy: number) {
    if (b.collapsed || dmg <= 0) return;
    b.hp -= dmg;
    if (b.hp > 0) { this.events.push({ k: 'bhit', id: b.id, hp: b.hp / b.maxHp }); return; }
    b.hp = 0;
    b.collapsed = true;
    b.dir = cardinal(dx, dy);
    if (b.kind !== 'building') {
      // A prop: rubble on its own footprint, no crush zone. Lanes update on the next batched rebuild.
      this.events.push({ k: 'collapse', id: b.id, dir: b.dir });
      this.navDirty = true;
      return;
    }
    b.spill = spillRect(b, b.dir);
    this.events.push({ k: 'collapse', id: b.id, dir: b.dir });
    // Anything standing in the fall zone is crushed.
    for (const v of [...this.vehicles.values()]) {
      if (v.type !== 'heli' && inRect(b.spill, v.x, v.y, 1)) this.damageVehicle(v, v.maxHp * 0.5, 0);
    }
    for (const c of [...this.creeps.values()]) if (inRect(b.spill, c.x, c.y) || inRect(b, c.x, c.y)) this.damageCreep(c, 999, 0);
    this.rebuildNav(false);
    // Vehicles caught inside the new spill are pushed out.
    for (const v of this.vehicles.values()) if (v.type !== 'heli') this.collideStatic(v, stats(v.type).radius, true);
  }

  inRubble(x: number, y: number): boolean {
    return this.nav.slow('inf', x, y);
  }

  /** Infantry hugging a standing wall or sandbag line take less fire. */
  inCover(x: number, y: number): boolean {
    for (const i of this.near(x, y, 2.2)) {
      const b = this.buildings[i];
      if (!b.collapsed && (b.kind === 'wall' || b.kind === 'sandbag') && inRect(b, x, y, 2.2)) return true;
    }
    return false;
  }

  /** True when no standing building blocks the line between two ground points. Props are low:
   *  troops see and fire over them (and the props give cover instead, see inCover). */
  lineOfSight(x0: number, y0: number, x1: number, y1: number): boolean {
    for (const i of this.grid.query(x0, y0, x1, y1)) {
      const b = this.buildings[i];
      if (!b.collapsed && b.kind === 'building' && segRect(x0, y0, x1, y1, b) >= 0) return false;
    }
    return true;
  }

  /** Buildings and props whose box comes within `r` of a point (ascending, as a full scan). */
  private near(x: number, y: number, r: number): readonly number[] {
    return this.grid.query(x - r, y - r, x + r, y + r);
  }

  /** Rebuild the flow fields: all at once on a new round, else spread over the next ticks (a
   *  building fell now, or props fell since the last batch, see step). */
  private rebuildNav(sync = true) {
    this.nav.rebuild(this.buildings, this.map.water, this.map.points, sync, this.map.w);
    this.navDirty = false;
    this.navAt = this.tick;
  }

  // ------------------------------------------------------------------ creeps

  private stepCreeps(dt: number) {
    const c = TUNE.creeps;
    // Javelins land: the damage is dealt on impact, from the launch side, if the target still lives.
    if (this.javelins.length) {
      this.javelins = this.javelins.filter((j) => {
        j.left -= dt;
        if (j.left > 0) return true;
        const v = this.vehicles.get(j.target);
        if (v && !inYard(v.side, v.x, this.map.w)) {
          const d = Math.hypot(v.x - j.x, v.y - j.y) || 1;
          this.damageVehicle(v, c.javelinDamage, 0, (v.x - j.x) / d, (v.y - j.y) / d);
        }
        return false;
      });
    }
    const all = [...this.creeps.values()];
    // Squad centres and goals: a squad shares its first thinker's goal and closes up while moving.
    const sq = new Map<number, { x: number; y: number; n: number; goal: number }>();
    for (const k of all) {
      const q = sq.get(k.squad);
      if (q) { q.x += k.x; q.y += k.y; q.n++; } else sq.set(k.squad, { x: k.x, y: k.y, n: 1, goal: -1 });
    }
    for (const q of sq.values()) { q.x /= q.n; q.y /= q.n; }
    for (const k of all) {
      if (!this.creeps.has(k.id)) continue;
      k.reload = Math.max(0, k.reload - dt);
      const q = sq.get(k.squad)!;
      if (--k.think <= 0) {
        k.think = this.sec(1) + (k.id % 7);
        // A dropped squad holds its point until its side owns it, then fights on like a wave.
        if (k.pin >= 0) {
          const ps = this.points[k.pin];
          if (ps && ps.owner === k.side && !ps.contested) k.pin = -1;
        }
        k.goal = k.pin >= 0 ? k.pin : q.goal >= 0 ? q.goal : this.creepGoal(k);
      }
      if (q.goal < 0 && k.goal >= 0) q.goal = k.goal;
      // Engage the nearest visible enemy in range.
      let tx = 0, ty = 0, tgt: Creep | Vehicle | null = null, best2 = c.range * c.range;
      for (const o of all) {
        if (o.side === k.side) continue;
        const dx = o.x - k.x, dy = o.y - k.y, d2 = dx * dx + dy * dy;
        if (d2 >= best2 || !this.creeps.has(o.id) || inYard(o.side, o.x, this.map.w)) continue;
        best2 = d2; tgt = o; tx = o.x; ty = o.y;
      }
      for (const v of this.vehicles.values()) {
        if (v.side === k.side || inYard(v.side, v.x, this.map.w)) continue;
        const dx = v.x - k.x, dy = v.y - k.y, d2 = dx * dx + dy * dy;
        if (d2 < best2) { best2 = d2; tgt = v; tx = v.x; ty = v.y; }
      }
      const best = Math.sqrt(best2);
      if (tgt && !this.lineOfSight(k.x, k.y, tx, ty)) tgt = null;
      k.moving = !tgt;
      if (k.jav > 0) k.jav -= dt;
      if (tgt) {
        k.heading = Math.atan2(ty - k.y, tx - k.x);
        // A ground vehicle in range: a small javelin missile when one is ready (flat damage, no
        // group bonus; owner, 6 Dec 2026). Rifles still chip at vehicles in between.
        if ('type' in tgt && tgt.type !== 'heli' && k.jav <= 0) {
          k.jav = c.javelinReloadSec * (0.85 + this.rng() * 0.3);
          this.events.push({ k: 'tracer', side: k.side, x0: k.x, y0: k.y, x1: tx, y1: ty, j: 1 });
          this.javelins.push({ target: tgt.id, left: c.javelinFlightSec, x: k.x, y: k.y });
          continue;
        }
        if (k.reload <= 0) {
          k.reload = c.reloadSec * (0.8 + this.rng() * 0.4);
          this.events.push({ k: 'tracer', side: k.side, x0: k.x, y0: k.y, x1: tx, y1: ty });
          if ('type' in tgt) this.damageVehicle(tgt, c.damage * (tgt.type === 'heli' ? c.vsAir : c.vsVehicle), 0, (tx - k.x) / best, (ty - k.y) / best);
          else this.damageCreep(tgt, c.damage, 0);
        }
        continue;
      }
      if (k.goal < 0) continue;
      const pt = this.map.points[k.goal];
      const atPoint = Math.hypot(pt.x - k.x, pt.y - k.y) < TUNE.capture.radius * 0.55;
      if (atPoint) { k.moving = false; continue; }
      const d = this.nav.dir('inf', k.goal, k.x, k.y);
      if (!d) continue;
      let sp = c.speed * (this.nav.slow('inf', k.x, k.y) ? 0.7 : 1);
      // Light separation so a wave spreads into a squad.
      let sx = 0, sy = 0;
      for (const o of all) {
        if (o === k || o.side !== k.side) continue;
        const ox = k.x - o.x, oy = k.y - o.y, d2 = ox * ox + oy * oy;
        if (d2 < 2.2 && d2 > 1e-4) { sx += ox / d2; sy += oy / d2; }
      }
      // Keep the squad together: a straggler steers back toward the squad's centre.
      const gx = q.x - k.x, gy = q.y - k.y, gd = Math.hypot(gx, gy);
      if (gd > 4) { sx += (gx / gd) * 0.8; sy += (gy / gd) * 0.8; }
      const mx = d.x + sx * 0.4, my = d.y + sy * 0.4, ml = Math.hypot(mx, my) || 1;
      k.x += (mx / ml) * sp * dt;
      k.y += (my / ml) * sp * dt;
      k.heading = Math.atan2(my, mx);
      this.collideStatic(k, c.radius, false);
      this.keepOut(k, k.side, c.radius);
    }
  }

  /** The nearest point the creep's side does not hold; else the held point nearest the enemy base. */
  private creepGoal(k: Creep): number {
    let best = -1, bd = Infinity;
    for (let i = 0; i < this.map.points.length; i++) {
      const ps = this.points[i];
      if (ps.owner === k.side && !ps.contested) continue;
      const d = this.nav.dist('inf', i, k.x, k.y);
      if (d < bd) { bd = d; best = i; }
    }
    if (best >= 0) return best;
    return frontPoint(this, k.side);
  }

  // ------------------------------------------------------------------ points and tickets

  private stepPoints(dt: number) {
    const cap = TUNE.capture;
    for (let i = 0; i < this.map.points.length; i++) {
      const pt = this.map.points[i], ps = this.points[i];
      const n: Record<Side, number> = { 1: 0, 2: 0 };
      for (const k of this.creeps.values()) if (Math.hypot(k.x - pt.x, k.y - pt.y) < cap.radius) n[k.side]++;
      // Helis capture too, at half a ground unit's rate (cap.heliWeight).
      for (const v of this.vehicles.values()) if (Math.hypot(v.x - pt.x, v.y - pt.y) < cap.radius) n[v.side] += v.type === 'heli' ? cap.heliWeight : 1;
      ps.contested = n[1] > 0 && n[2] > 0;
      if (ps.contested || (n[1] === 0 && n[2] === 0)) continue;
      const s: Side = n[1] > 0 ? 1 : 2;
      const sign = s === 1 ? -1 : 1;
      // Lifeline's passive: troops near a friendly Lifeline capture faster.
      const L = TUNE.commanders.lifeline;
      let boost = 1;
      for (const v of this.vehicles.values()) {
        if (v.side === s && commanderKey(v.cmd) === 'lifeline' && Math.hypot(v.x - pt.x, v.y - pt.y) < L.passiveCaptureRadius) { boost = L.passiveCaptureMult; break; }
      }
      ps.progress = clamp(ps.progress + sign * cap.ratePerSec * Math.min(n[s], cap.maxCounted) * boost * dt, -1, 1);
      // The holder loses the point once the bar is pulled back to neutral.
      if (ps.owner !== 0 && ps.owner !== s && ps.progress * sign >= 0) {
        this.tickets[ps.owner] -= TUNE.round.pointLostCost;
        ps.owner = 0;
        this.events.push({ k: 'point', id: i, owner: 0 });
      }
      if (ps.owner === 0 && Math.abs(ps.progress) >= 1) {
        ps.owner = s;
        this.events.push({ k: 'point', id: i, owner: s });
      }
    }
  }

  private stepTickets(dt: number) {
    const held: Record<Side, number> = { 1: 0, 2: 0 };
    for (const ps of this.points) if (ps.owner) held[ps.owner]++;
    const diff = held[1] - held[2];
    if (diff > 0) this.tickets[2] -= diff * TUNE.round.bleedPerPointPerSec * dt;
    else if (diff < 0) this.tickets[1] -= -diff * TUNE.round.bleedPerPointPerSec * dt;
    for (const s of [1, 2] as Side[]) {
      if (this.tickets[s] > 0) continue;
      this.tickets[s] = 0;
      this.winner = s === 1 ? 2 : 1;
      this.phase = 'over';
      this.phaseUntil = this.tick + this.sec(TUNE.round.overSeconds);
      this.result = applyRound(this.campaign, this.winner);
      this.onCampaign(this.campaign);
      this.events.push({ k: 'round', winner: this.winner, taken: this.result.taken, campaignWon: this.result.campaignWon });
      break;
    }
  }

  /** TDM: a side at zero tickets loses; when the clock runs out, more tickets wins (equal: a draw). */
  private stepTdm() {
    const t = this.tickets, out = t[1] <= 0 || t[2] <= 0;
    if (!out && this.tick < this.endsAt) return;
    t[1] = Math.max(0, t[1]); t[2] = Math.max(0, t[2]);
    this.winner = t[1] > t[2] ? 1 : t[2] > t[1] ? 2 : 0;
    this.phase = 'over';
    this.phaseUntil = this.tick + this.sec(TUNE.round.overSeconds);
    this.result = null;
    this.events.push({ k: 'round', winner: this.winner, taken: -1, campaignWon: false });
  }

  /** TDM: seconds left on the round clock (0 in Conquest or once the round is over). */
  get timeLeft(): number {
    return this.mode === 'tdm' && this.phase === 'battle' ? Math.max(0, (this.endsAt - this.tick) / this.hz) : 0;
  }

  takeEvents(): WorldEvent[] {
    return this.events.splice(0, this.events.length);
  }
}

/** The held point closest to the enemy base (where a side holds the line). */
export function frontPoint(w: World, side: Side): number {
  let best = -1, bx = side === 1 ? -Infinity : Infinity;
  for (let i = 0; i < w.map.points.length; i++) {
    if (w.points[i].owner !== side) continue;
    const x = w.map.points[i].x;
    if (side === 1 ? x > bx : x < bx) { bx = x; best = i; }
  }
  return best < 0 ? 2 : best;
}

function newWeaponState(st: VehicleStats, slot: Slot, alt: number): WeaponState {
  return { ammo: weaponOf(st, slot, alt).mag, gap: 0, burst: 0, burstT: 0, queued: 0, lock: 0, lockT: 0 };
}

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export function turnToward(a: number, target: number, maxStep: number): number {
  const d = wrapAngle(target - a);
  if (Math.abs(d) <= maxStep) return wrapAngle(target);
  return wrapAngle(a + Math.sign(d) * maxStep);
}

/** Segment against a circle: entry fraction 0..1 or -1. */
/** Where a segment first enters a vehicle's hull box (front/back along the heading, half-width
 *  across), as a fraction of the segment; 0 if it starts inside; -1 if it misses. */
export function segHull(x0: number, y0: number, x1: number, y1: number, cx: number, cy: number, heading: number,
  front: number, back: number, half: number): number {
  const c = Math.cos(heading), sn = Math.sin(heading);
  const lx = (x: number, y: number) => (x - cx) * c + (y - cy) * sn;
  const ly = (x: number, y: number) => -(x - cx) * sn + (y - cy) * c;
  const ax = lx(x0, y0), ay = ly(x0, y0), dx = lx(x1, y1) - ax, dy = ly(x1, y1) - ay;
  let t0 = 0, t1 = 1;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  if (!clip(-dx, ax + back) || !clip(dx, front - ax) || !clip(-dy, ay + half) || !clip(dy, half - ay)) return -1;
  return t0 <= t1 ? t0 : -1;
}

export function segCircle(x0: number, y0: number, x1: number, y1: number, cx: number, cy: number, r: number): number {
  const dx = x1 - x0, dy = y1 - y0;
  const fx = x0 - cx, fy = y0 - cy;
  const a = dx * dx + dy * dy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  if (a < 1e-9) return -1;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : -1;
}

