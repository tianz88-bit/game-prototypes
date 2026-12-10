// Warfield wire protocol (shared by the Worker and the browser client).
//
// Client -> server, JSON text frames:
//   {t:'i', mx, my, ax, ay, f, g}  input (move vector, aim point, main fire held 0/1, alt held 0/1), every client tick
//   {t:'f', s:0|1}               trigger: fire one ammo pip of the main (0) or alternate (1) weapon
//   {t:'c', v:'tank'|'apc'|'heli'|'aa', p:0..3, s:0..2, k:0..7, a:0..1}   next spawn: vehicle, perk, shape skin, commander, alternate weapon
//   {t:'a'}                      use the commander ability now
//   (the connect URL carries the same loadout as c, p, s, k, a, so the first vehicle has it)
// Server -> client:
//   JSON {t:'welcome', proto, player, tickHz, c:Campaign, r:RoundResult|null, b:{hp[],dir[]}}  on join
//        (the campaign gives the round map: the two territories at the front; b = buildings as they stand)
//   JSON {t:'campaign', c:Campaign, r:RoundResult}            a round was won; the front moved
//   JSON {t:'reset', c:Campaign, b:{hp[],dir[]}}              the next round started on the new map
//   JSON {t:'ev', k:tick, e:WorldEvent[]}                     one tick's events (shots, booms, collapses...)
//   binary SNAPSHOT (little-endian), TUNE.net.snapshotHz:
//     u8 kind=1, u32 tick, u8 phase (bit0: over, bit1: TDM), u8 winner, u16 round, f32 tickets1, f32 tickets2,
//       u16 clock*10 (over: seconds to the next round; TDM battle: seconds left on the round clock)
//     me: u16 player, u8 side, u16 vehicle, u8 choice, u16 respawnIn*10, u16 kills, u16 deaths,
//         u8 commander, u16 abilityCooldown*10, u16 abilityActive*10, u16 mainAmmo*100, u16 altAmmo*100 (of your vehicle),
//         u8 alt weapon picked, u16 lock-on target (0 none), u8 lock progress*255
//     u8 humans1, u8 humans2
//     u8 nPoints (5, or 3 in a TDM arena), n x point: u8 owner, i8 progress*127, u8 contested
//     u16 nVehicles, n x (u16 id, u8 side | type<<2, u16 player, u16 x*100, u16 y*100, u8 heading, u8 turret, u8 hp*255,
//                   u8 perk | skin<<2 | commander<<4 | abilityActive<<7)
//     u16 nCreeps,   n x (u16 id, u8 side | moving<<2, u16 x*100, u16 y*100, u8 heading)
//     u16 nMines,    n x (u16 id, u8 side | armed<<2, u16 x*100, u16 y*100)
//     u16 nSmokes,   n x (u16 id, u8 side, u16 x*100, u16 y*100, u8 secondsLeft*10)
import { type Side } from './map';
import { MAX_ALT, PERKS_PER_VEHICLE, SKINS_PER_VEHICLE, TUNE, VEHICLE_TYPES, type VehicleType } from './tune';
import { COMMANDER_COUNT } from './commanders';
import type { GameMode, Phase, PlayerInput, PointState, Vehicle, World } from './world';

export const PROTOCOL_VERSION = 15; // v15: TDM arenas (one district: welcome and reset carry the arena district, snapshots carry the point count, lobby `map` message). v14: private room lobby (lobby/start/mode/team messages) and TDM (mode bit and round clock in snapshots). v13: own-vehicle prediction (input commands with seq, exact own state + ack in snapshots) and lag-compensated human shots. v12: v12: diagonal avenues and turned buildings in Downtown, Civic Plaza, Suburbs and Airfield (client and server must build the same map)
export const SNAPSHOT = 1;
/** One human per seat: both sides full. */
export const MAX_HUMANS = TUNE.bots.vehiclesPerSide * 2;

export interface SnapshotMsg {
  tick: number;
  phase: Phase;
  winner: 0 | Side;
  round: number;
  tickets: Record<Side, number>;
  overLeft: number;
  mode: GameMode;
  /** TDM: seconds left on the round clock while the battle is on, else 0. */
  timeLeft: number;
  me: { player: number; side: Side; vehicle: number; choice: VehicleType; respawnIn: number; kills: number; deaths: number; commander: number; abilityCd: number; abilityLeft: number; ammo: [number, number]; alt: number; lock: number; lockT: number;
    /** Last movement command the server applied, and the own vehicle's exact movement state then. */
    ack: number; own: { x: number; y: number; heading: number; turret: number; speed: number; vx: number; vy: number } | null };
  humans: Record<Side, number>;
  points: PointState[];
  vehicles: { id: number; side: Side; type: VehicleType; player: number; x: number; y: number; heading: number; turret: number; hp: number; perk: number; skin: number; cmd: number; active: boolean }[];
  creeps: { id: number; side: Side; x: number; y: number; heading: number; moving: boolean }[];
  mines: { id: number; side: Side; x: number; y: number; armed: boolean }[];
  smokes: { id: number; side: Side; x: number; y: number; left: number }[];
}

const A = (a: number) => Math.round(((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2) * 256) & 255;
const unA = (b: number) => (b / 256) * Math.PI * 2;
const P = (v: number) => Math.max(0, Math.min(65535, Math.round(v * 100)));

export function encodeSnapshot(w: World, playerId: number): ArrayBuffer {
  const p = w.players.get(playerId);
  const nV = w.vehicles.size, nC = w.creeps.size, nM = w.mines.length, nS = w.smokes.length;
  const size = 1 + 4 + 1 + 1 + 2 + 4 + 4 + 2 + 2 + 1 + 2 + 1 + 2 + 2 + 2 + 2 + 4 + 4 + 5 + 5 + 28 + 1 + w.points.length * 3 + 2 + nV * 14 + 2 + nC * 8 + 2 + nM * 7 + 2 + nS * 8;
  const buf = new ArrayBuffer(size);
  const d = new DataView(buf);
  let o = 0;
  const u8 = (v: number) => { d.setUint8(o, v); o += 1; };
  const i8 = (v: number) => { d.setInt8(o, v); o += 1; };
  const u16 = (v: number) => { d.setUint16(o, Math.max(0, Math.min(65535, Math.round(v))), true); o += 2; };
  const u32 = (v: number) => { d.setUint32(o, v, true); o += 4; };
  const f32 = (v: number) => { d.setFloat32(o, v, true); o += 4; };
  u8(SNAPSHOT); u32(w.tick); u8((w.phase === 'over' ? 1 : 0) | (w.mode === 'tdm' ? 2 : 0)); u8(w.winner); u16(w.round);
  f32(w.tickets[1]); f32(w.tickets[2]);
  u16((w.phase === 'over' ? Math.max(0, (w.phaseUntil - w.tick) / TUNE.net.tickHz) : w.timeLeft) * 10);
  u16(p?.id ?? 0); u8(p?.side ?? 1); u16(p?.vehicle ?? 0); u8(VEHICLE_TYPES.indexOf(p?.choice ?? 'tank'));
  u16(p && !p.vehicle ? Math.max(0, (p.respawnAt - w.tick) / TUNE.net.tickHz) * 10 : 0);
  u16(p?.kills ?? 0); u16(p?.deaths ?? 0);
  const mine = p?.vehicle ? w.vehicles.get(p.vehicle) : undefined;
  u8(p?.commander ?? 0); u16((mine?.abilityCd ?? 0) * 10); u16((mine?.abilityLeft ?? 0) * 10);
  u16((mine?.ws[0].ammo ?? 0) * 100); u16((mine?.ws[1].ammo ?? 0) * 100);
  const lk = mine ? lockOf(mine) : { lock: 0, lockT: 0 };
  u8(p?.alt ?? 0); u16(lk.lock); u8(lk.lockT * 255);
  u32(p?.ack ?? 0); u8(mine ? 1 : 0);
  for (const f of mine ? [mine.x, mine.y, mine.heading, mine.turret, mine.speed, mine.vx, mine.vy] : [0, 0, 0, 0, 0, 0, 0]) f32(f);
  let h1 = 0, h2 = 0;
  for (const q of w.players.values()) if (!q.bot) { if (q.side === 1) h1++; else h2++; }
  u8(h1); u8(h2);
  u8(w.points.length);
  for (const ps of w.points) { u8(ps.owner); i8(Math.round(ps.progress * 127)); u8(ps.contested ? 1 : 0); }
  u16(nV);
  for (const v of w.vehicles.values()) {
    u16(v.id); u8(v.side | (VEHICLE_TYPES.indexOf(v.type) << 2)); u16(v.player);
    u16(P(v.x)); u16(P(v.y)); u8(A(v.heading)); u8(A(v.turret));
    u8(Math.round(Math.max(0, Math.min(1, v.hp / v.maxHp)) * 255));
    u8((v.perk & 3) | ((v.skin & 3) << 2) | ((v.cmd & 7) << 4) | (v.abilityLeft > 0 ? 128 : 0));
  }
  u16(nC);
  for (const c of w.creeps.values()) {
    u16(c.id); u8(c.side | (c.moving ? 4 : 0)); u16(P(c.x)); u16(P(c.y)); u8(A(c.heading));
  }
  u16(nM);
  for (const m of w.mines) { u16(m.id); u8(m.side | (w.tick >= m.armAt ? 4 : 0)); u16(P(m.x)); u16(P(m.y)); }
  u16(nS);
  for (const m of w.smokes) { u16(m.id); u8(m.side); u16(P(m.x)); u16(P(m.y)); u8(Math.min(255, ((m.until - w.tick) / w.hz) * 10)); }
  return buf;
}

export function decodeSnapshot(buf: ArrayBuffer): SnapshotMsg | null {
  const d = new DataView(buf);
  if (d.byteLength < 1 || d.getUint8(0) !== SNAPSHOT) return null;
  let o = 1;
  const u8 = () => d.getUint8(o++);
  const i8 = () => d.getInt8(o++);
  const u16 = () => { const v = d.getUint16(o, true); o += 2; return v; };
  const u32 = () => { const v = d.getUint32(o, true); o += 4; return v; };
  const f32 = () => { const v = d.getFloat32(o, true); o += 4; return v; };
  const tick = u32();
  const pm = u8();
  const phase: Phase = pm & 1 ? 'over' : 'battle';
  const mode: GameMode = pm & 2 ? 'tdm' : 'conquest';
  const winner = u8() as 0 | Side;
  const round = u16();
  const tickets = { 1: f32(), 2: f32() } as Record<Side, number>;
  const clock = u16() / 10;
  const overLeft = phase === 'over' ? clock : 0, timeLeft = phase === 'over' ? 0 : clock;
  const me = { player: u16(), side: u8() as Side, vehicle: u16(), choice: VEHICLE_TYPES[u8()] ?? 'tank', respawnIn: u16() / 10, kills: u16(), deaths: u16(), commander: u8(), abilityCd: u16() / 10, abilityLeft: u16() / 10, ammo: [u16() / 100, u16() / 100] as [number, number], alt: u8(), lock: u16(), lockT: u8() / 255, ack: 0, own: null as SnapshotMsg['me']['own'] };
  me.ack = u32();
  const hasOwn = u8() === 1;
  const own = { x: f32(), y: f32(), heading: f32(), turret: f32(), speed: f32(), vx: f32(), vy: f32() };
  me.own = hasOwn ? own : null;
  const humans = { 1: u8(), 2: u8() } as Record<Side, number>;
  const points: PointState[] = Array.from({ length: u8() }, () => ({ owner: u8() as 0 | Side, progress: i8() / 127, contested: u8() === 1 }));
  const vehicles: SnapshotMsg['vehicles'] = [];
  for (let n = u16(); n > 0; n--) {
    const id = u16(), st = u8(), player = u16(), x = u16() / 100, y = u16() / 100, heading = unA(u8()), turret = unA(u8()), hp = u8() / 255, ps = u8();
    vehicles.push({ id, side: (st & 3) as Side, type: VEHICLE_TYPES[st >> 2] ?? 'tank', player, x, y, heading, turret, hp, perk: ps & 3, skin: (ps >> 2) & 3, cmd: (ps >> 4) & 7, active: (ps & 128) !== 0 });
  }
  const creeps: SnapshotMsg['creeps'] = [];
  for (let n = u16(); n > 0; n--) {
    const id = u16(), st = u8(), x = u16() / 100, y = u16() / 100, heading = unA(u8());
    creeps.push({ id, side: (st & 3) as Side, x, y, heading, moving: (st & 4) !== 0 });
  }
  const mines: SnapshotMsg['mines'] = [];
  for (let n = u16(); n > 0; n--) {
    const id = u16(), st = u8(), x = u16() / 100, y = u16() / 100;
    mines.push({ id, side: (st & 3) as Side, x, y, armed: (st & 4) !== 0 });
  }
  const smokes: SnapshotMsg['smokes'] = [];
  for (let n = u16(); n > 0; n--) smokes.push({ id: u16(), side: (u8() & 3) as Side, x: u16() / 100, y: u16() / 100, left: u8() / 10 });
  return { tick, phase, winner, round, tickets, overLeft, mode, timeLeft, me, humans, points, vehicles, creeps, mines, smokes };
}

/** Validate a client input frame; anything malformed becomes a neutral input. */
export function parseInput(m: Record<string, unknown>): PlayerInput {
  const n = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);
  let mx = n(m.mx, -1, 1), my = n(m.my, -1, 1);
  const l = Math.hypot(mx, my);
  if (l > 1) { mx /= l; my /= l; }
  return { mx, my, ax: n(m.ax, -50, 400), ay: n(m.ay, -50, 300), fire: m.f === 1 || m.f === true, alt: m.g === 1 || m.g === true };
}

/** Events rounded for the wire (positions to 0.1 m, directions to 3 decimals). */
export function compactEvents<T extends object>(events: T[]): T[] {
  return events.map((e) => {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(e)) o[k] = typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v;
    return o as T;
  });
}

/** A vehicle's lock-on state for the HUD: the aircraft its missile is locking, and progress 0..1. */
export function lockOf(v: Vehicle): { lock: number; lockT: number } {
  const W = v.wpn[1], s = v.ws[1];
  return W.lockSec > 0 && s.lock ? { lock: s.lock, lockT: Math.min(1, s.lockT / W.lockSec) } : { lock: 0, lockT: 0 };
}

/** Validate a vehicle choice frame: type, perk, skin, commander and alternate weapon, or null if malformed. */
export function parseChoice(m: Record<string, unknown>): { type: VehicleType; perk: number; skin: number; commander: number; alt: number } | null {
  if (!VEHICLE_TYPES.includes(m.v as VehicleType)) return null;
  const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max ? v : 0);
  return { type: m.v as VehicleType, perk: int(m.p, PERKS_PER_VEHICLE), skin: int(m.s, SKINS_PER_VEHICLE - 1), commander: int(m.k, COMMANDER_COUNT - 1), alt: int(m.a, MAX_ALT) };
}
