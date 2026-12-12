// What the renderer and HUD draw, whatever runs the game (the offline World in this tab, or the
// server). Positions arrive as timed snapshots and are drawn slightly in the past, interpolated,
// so motion is smooth at any frame rate. One-off things (shots, booms, collapses) arrive as events.
import type { Side } from '../sim/map';
import type { Campaign, RoundResult } from '../sim/campaign';
import type { VehicleType } from '../sim/tune';
import type { GameMode, Phase, PlayerInput, PointState, WorldEvent } from '../sim/world';

export interface VVehicle { id: number; side: Side; type: VehicleType; player: number; x: number; y: number; heading: number; turret: number; hp: number; perk: number; skin: number; cmd: number; active: boolean }

/** The next spawn: vehicle type, perk (0 none, 1..3), shape skin (0..2), commander (0..7) and
 *  alternate weapon (0 standard, 1 the sidegrade). */
export interface Loadout { type: VehicleType; perk: number; skin: number; commander: number; alt: number }
export interface VCreep { id: number; side: Side; x: number; y: number; heading: number; moving: boolean }
export interface VMine { id: number; side: Side; x: number; y: number; armed: boolean }
/** A smoke screen: `left` seconds until it clears. */
export interface VSmoke { id: number; side: Side; x: number; y: number; left: number }
export interface Snapshot { t: number; vehicles: VVehicle[]; creeps: VCreep[]; mines: VMine[]; smokes: VSmoke[] }

export interface GameState {
  points: PointState[];
  tickets: Record<Side, number>;
  phase: Phase;
  winner: 0 | Side;
  round: number;
  /** Seconds left in the round-over pause. */
  overLeft: number;
  /** 'tdm': no capture points; tickets fall by one a death and the round has a clock. */
  mode: GameMode;
  /** TDM: seconds left on the round clock. */
  timeLeft: number;
  me: { player: number; side: Side; vehicle: number; choice: VehicleType; respawnIn: number; kills: number; deaths: number; commander: number; abilityCd: number; abilityLeft: number; ammo: [number, number]; alt: number; lock: number; lockT: number };
  humans: Record<Side, number>;
  online: boolean;
  campaign: Campaign;
  /** The round just won (while the round is over), else null. */
  result: RoundResult | null;
  /** TDM: the round's scoreboard once it is over (online only). */
  board?: BoardRow[] | null;
}

/** A (new) round map: the campaign it belongs to and the buildings as they stand. */
/** `arena`: a TDM arena's district, or -1 for a two-district Conquest map. */
/** One TDM scoreboard row: player id, lobby connection id (humans), name, side, kills, deaths, bot. */
export interface BoardRow { id: number; c: number; n: string; s: Side; k: number; d: number; b: boolean }

export interface MapReset { campaign: Campaign; arena: number; hp: number[]; dir: number[] }

/** A running game: the offline World or the server connection. */
export interface GameSource {
  /** Advance by real time; the latest input is sent / applied. */
  update(nowMs: number, input: PlayerInput): void;
  choose(l: Loadout): void;
  /** Use the commander ability (if ready). */
  ability(): void;
  /** Pull a weapon's trigger once: main (0) or alternate (1). */
  trigger(slot: 0 | 1): void;
  /** Interpolated units at the time the renderer should draw now. */
  sample(nowMs: number): Snapshot | null;
  state(): GameState | null;
  takeEvents(): WorldEvent[];
  /** On join and on every new round: the map to build and its buildings' state. */
  takeMapReset(): MapReset | null;
  dispose(): void;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpAngle = (a: number, b: number, t: number) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

export class SnapshotBuffer {
  private snaps: Snapshot[] = [];

  push(s: Snapshot) {
    this.snaps.push(s);
    if (this.snaps.length > 40) this.snaps.shift();
  }

  clear() { this.snaps = []; }

  latest(): Snapshot | null { return this.snaps[this.snaps.length - 1] ?? null; }

  sample(t: number): Snapshot | null {
    const s = this.snaps;
    if (!s.length) return null;
    if (t <= s[0].t) return s[0];
    let i = s.length - 1;
    while (i > 0 && s[i - 1].t > t) i--;
    if (i === 0 || t >= s[s.length - 1].t) return s[s.length - 1];
    const a = s[i - 1], b = s[i];
    const k = (t - a.t) / Math.max(1, b.t - a.t);
    const prevV = new Map(a.vehicles.map((v) => [v.id, v]));
    const prevC = new Map(a.creeps.map((c) => [c.id, c]));
    return {
      t,
      vehicles: b.vehicles.map((v) => {
        const p = prevV.get(v.id);
        if (!p) return v;
        return { ...v, x: lerp(p.x, v.x, k), y: lerp(p.y, v.y, k), heading: lerpAngle(p.heading, v.heading, k), turret: lerpAngle(p.turret, v.turret, k) };
      }),
      creeps: b.creeps.map((c) => {
        const p = prevC.get(c.id);
        if (!p) return c;
        return { ...c, x: lerp(p.x, c.x, k), y: lerp(p.y, c.y, k), heading: lerpAngle(p.heading, c.heading, k) };
      }),
      mines: b.mines,
      smokes: b.smokes,
    };
  }
}
