// The offline war: the full World runs in this tab with bots in every other seat. Used when the
// server cannot be reached (or with ?offline=1), so a player is always fighting within seconds.
import type { Side } from '../sim/map';
import { TUNE, type VehicleType } from '../sim/tune';
import { World, type PlayerInput, type WorldEvent } from '../sim/world';
import { lockOf } from '../sim/protocol';
import { SnapshotBuffer, type GameSource, type GameState, type Loadout, type MapReset, type Snapshot } from './view';
import type { Campaign } from '../sim/campaign';

export class LocalGame implements GameSource {
  readonly world: World;
  private readonly playerId: number;
  private readonly buf = new SnapshotBuffer();
  private simMs = 0;
  private lastNow = -1;
  private events: WorldEvent[] = [];
  private reset: MapReset | null = null;
  /** True while the landing menu is up: the war holds still behind it (owner, 10 Dec 2026). */
  paused = false;

  /** The tutorial's practice ground: no bots, no infantry waves, and a round that never ends. */
  readonly tutorial: boolean;

  constructor(seed: number, choice: Loadout, campaign: Campaign, onCampaign: (c: Campaign) => void, opts: { tutorial?: boolean } = {}) {
    this.tutorial = !!opts.tutorial;
    this.world = new World(seed, campaign, TUNE.net.offlineTickHz);
    this.world.onCampaign = onCampaign;
    if (this.tutorial) {
      this.world.botsOn = false;
      this.world.wavesOn = false;
      this.world.tickets = { 1: 9999, 2: 9999 };
    }
    this.world.fillBots();
    // The war is already happening when the player arrives.
    if (!this.tutorial) this.world.warmUp(TUNE.round.warmupSeconds);
    const p = this.world.addPlayer('You', false, this.tutorial ? 1 : undefined);
    p.choice = choice.type; p.perk = choice.perk; p.skin = choice.skin; p.commander = choice.commander; p.alt = choice.alt;
    this.playerId = p.id;
    this.reset = buildingState(this.world);
    this.buf.push(this.snapshot(0));
  }

  /** Tutorial: a still enemy vehicle to shoot at; returns its player id. */
  addTarget(type: Loadout['type'], x: number, y: number, heading: number, hp: number): number {
    return this.world.addDummy(type, 2, x, y, heading, hp);
  }

  removeTarget(player: number) { this.world.removePlayer(player); }

  /** Debug panel: destroy your own vehicle (to check the death and redeploy flow). */
  selfDestruct() {
    const p = this.world.players.get(this.playerId);
    const v = p ? this.world.vehicles.get(p.vehicle) : undefined;
    if (v) this.world.damageVehicle(v, v.hp + 1, 0, undefined, undefined, true); // works in the home yard too
  }

  /** Simulated milliseconds so far (tests check the war holds still behind the landing). */
  get simTime(): number { return this.simMs; }

  get tickMs(): number { return 1000 / this.world.hz; }

  update(nowMs: number, input: PlayerInput) {
    if (this.paused) { this.lastNow = nowMs; return; }
    if (this.lastNow < 0) this.lastNow = nowMs;
    const dt = Math.min(250, nowMs - this.lastNow);
    this.lastNow = nowMs;
    this.simMs += dt;
    this.world.setInput(this.playerId, input);
    const wasRound = this.world.round;
    while (this.buf.latest()!.t + this.tickMs <= this.simMs) {
      const t = this.buf.latest()!.t + this.tickMs;
      this.world.step();
      this.events.push(...this.world.takeEvents());
      if (this.world.round !== wasRound) this.reset = buildingState(this.world);
      this.buf.push(this.snapshot(t));
    }
  }

  private snapshot(t: number): Snapshot {
    const w = this.world;
    return {
      t,
      vehicles: [...w.vehicles.values()].map((v) => ({ id: v.id, side: v.side, type: v.type, player: v.player, x: v.x, y: v.y, heading: v.heading, turret: v.turret, hp: v.hp / v.maxHp, perk: v.perk, skin: v.skin, cmd: v.cmd, active: v.abilityLeft > 0 })),
      creeps: [...w.creeps.values()].map((c) => ({ id: c.id, side: c.side, x: c.x, y: c.y, heading: c.heading, moving: c.moving })),
      mines: w.mines.map((m) => ({ id: m.id, side: m.side, x: m.x, y: m.y, armed: w.tick >= m.armAt })),
      smokes: w.smokes.map((m) => ({ id: m.id, side: m.side, x: m.x, y: m.y, left: (m.until - w.tick) / w.hz })),
    };
  }

  ability() {
    this.world.useAbility(this.playerId);
  }

  trigger(slot: 0 | 1) {
    this.world.trigger(this.playerId, slot);
  }

  choose(l: Loadout) {
    const p = this.world.players.get(this.playerId);
    if (p) { p.choice = l.type; p.perk = l.perk; p.skin = l.skin; p.commander = l.commander; p.alt = l.alt; }
  }

  sample(): Snapshot | null {
    return this.buf.sample(this.simMs - this.tickMs);
  }

  state(): GameState {
    const w = this.world;
    const p = w.players.get(this.playerId)!;
    const humans: Record<Side, number> = { 1: 0, 2: 0 };
    for (const q of w.players.values()) if (!q.bot) humans[q.side]++;
    const mine = p.vehicle ? w.vehicles.get(p.vehicle) : undefined;
    return {
      points: w.points.map((x) => ({ ...x })),
      tickets: { ...w.tickets },
      phase: w.phase,
      winner: w.winner,
      round: w.round,
      overLeft: w.phase === 'over' ? Math.max(0, (w.phaseUntil - w.tick) / w.hz) : 0,
      mode: w.mode,
      timeLeft: w.timeLeft,
      me: { player: p.id, side: p.side, vehicle: p.vehicle, choice: p.choice, respawnIn: p.vehicle ? 0 : Math.max(0, (p.respawnAt - w.tick) / w.hz), kills: p.kills, deaths: p.deaths, commander: p.commander, abilityCd: mine?.abilityCd ?? 0, abilityLeft: mine?.abilityLeft ?? 0, ammo: [mine?.ws[0].ammo ?? 0, mine?.ws[1].ammo ?? 0], alt: p.alt, ...(mine ? lockOf(mine) : { lock: 0, lockT: 0 }) },
      humans,
      online: false,
      campaign: w.campaign,
      result: w.phase === 'over' ? w.result : null,
    };
  }

  takeEvents(): WorldEvent[] {
    return this.events.splice(0, this.events.length);
  }

  takeMapReset() {
    const r = this.reset;
    this.reset = null;
    return r;
  }

  dispose() {}
}

export function buildingState(w: World): MapReset {
  return { campaign: { ...w.campaign, tally: { ...w.campaign.tally } }, arena: w.map.arena, hp: w.buildings.map((b) => b.hp / b.maxHp), dir: w.buildings.map((b) => (b.collapsed ? b.dir : -1)) };
}
