import type { Look } from './unlocks';
import { quickText } from './quickChat';
// Protocol v33: binary game frames are little-endian. The server also sends JSON text frames:
//   {type:'config',record:ConfigRecord}            before welcome/cutover snapshots
//   {type:'roster',players:[{id,name,kills,power}]} on join/leave, and when anyone's power changes (2 Hz max)
//   {type:'deaths',deaths:[{id,x,y,killer,by?}]}   ships destroyed (killer 0 = an asteroid; by = weapon)
//   {type:'rams',rams:[{id,target,x,y}]}            dash rams (rammer, rammed, where)
//   {type:'hits',hits:[{id,x,y,shielded}]}         where ships were hit, and whether the shield took it
//   {type:'pickups',add:[{id,x,y,kind,value}],remove:[{id,by}]} health boosts and minerals dropped, taken (by = ship id) or expired (by 0)
// Clients never send configuration; their socket accepts only bounded intent/ping frames.
//
// Client -> server
//   INPUT     u8 type, u32 seq, f32 turn, f32 aim, f32 thrust, u8 flags (bit0 dash, bit1 fire, bit2 missile, bit3 mine, bit4 warp), f32 reserved (was the dash aim; written as NaN, ignored)
//   BUY       u8 type, u8 item, u8 tier. With run levels (shop.levelUp): item is the level card picked (sim/levels.ts:
//             0-4 an upgrade track, 10 + build an evolution) and tier is the pick count it answers, so a repeated tap cannot pick twice.
//             Text frame {type:'cards', cards:number[], picks:number} tells the pilot its current card offer.
//   PING      u8 type, f64 clientTimeMs [, u16 viewLagMs: how far behind other ships are drawn]
//   QUICK     u8 type, u8 entry (v39): a quick-chat line or emote (sim/quickChat.ts). The server relays
//             it as text frame {type:'quick', id, entry} to everyone in the room, at most one per
//             tune.json quickChat.cooldownSeconds per pilot.
// Server -> client
//   WELCOME   u8 type, u16 yourId, u32 tick
//   SNAPSHOT  u8 type, u32 tick, u32 ackSeq, u16 count, u16 guessed, u8 replay (v40), u8 queued (v41), one full SHIP (the receiver's own), then count-1 compact
//             quantized records for other ships (COMPACT below). Full SHIP:
//             SHIP = u16 id, f32 x, f32 y, f32 heading, f32 speed, f32 dashTime, f32 dashCd,
//                    f32 hp, f32 shield, f32 kx, f32 ky, u8 fireCd, u16 shots, f32 heat, u8 overheated, u8 turrets, u8 shieldTier, u8 damageTier, f32 dashCharge, f32 hullMax,
//                    u8 missileTier, u8 mineTier, u8 missileCharges, u8 mineCharges, f32 missileCd, f32 mineCd,
//                    u16 missileShots, u16 mineShots, f32 lockdown, u8 warping, f32 warpDist, f32 salvage, u8 chassis, f32 shieldCd, f32 fuel, f32 arrival, f32 travelHeading, u16 missileFireCd, f32 xp, u8 picks, u8 loadout
//   ORDNANCE  u8 type, u16 count, count x (u16 id, u8 kind 0 missile / 1 mine / 2 heavy missile, u16 owner, f32 x, f32 y,
//             f32 heading, u8 hp percent, u8 armed, u16 target): missiles and mines near you, every snapshot
//   PONG      u8 type, f64 clientTimeMs
//   ASTEROIDS u8 type, u16 count, count x (u16 id, u8 size, f32 x, f32 y, f32 vx, f32 vy, u32 t0, f32 hp, u8 family | 0x80 if mineral-rich)
//             New asteroids, or ones whose hp changed. Sent in full to a client when it joins.
//   GONE      u8 type, u16 count, count x (u16 id, f32 x, f32 y)   asteroids destroyed, and where
//   SHOTS     u8 type, u32 tick, u16 count, count x (u16 owner, f32 x, f32 y, f32 vx, f32 vy, i8 side)
//             side: 0 Sparrow centre, -1/1 twin guns, -2/2 capital outer guns, 10+i turret i, 20+i escort i (sim/turrets.ts)
import type { ShipInput, ShipState } from './ship';
import type { Asteroid } from './asteroids';
import type { ShotEvent } from './world';

export const PROTOCOL_VERSION = 41;
/** Snapshot header bytes before the first ship. */
const SNAPSHOT_HEAD = 15;

export const MSG = {
  INPUT: 1,
  PING: 2,
  BUY: 3,
  QUICK: 4,
  WELCOME: 10,
  SNAPSHOT: 11,
  PONG: 12,
  ASTEROIDS: 13,
  GONE: 14,
  SHOTS: 15,
  ORDNANCE: 16,
  WINGS: 17, // optional nearby craft, decoded separately by wingFrame
} as const;

/** WebSocket close codes the room uses. */
/**
 * RESUME_LOST reason when the room was restarted (a server update) since the token was issued, so the
 * client can say why and go back to the hangar. Older clients still read RESUME_LOST as a lost ship.
 */
export const SERVER_RESTARTED = 'server restarted';

export const CLOSE = {
  ROOM_FULL: 4001,
  BAD_PROTOCOL: 4002,
  DESTROYED: 4003,
  /** The ship completed its warp run and left the planet. */
  EXTRACTED: 4004,
  /** A resume token the room no longer knows: the ship was lost while away (or the server restarted). */
  RESUME_LOST: 4005,
  /** Warzone (siege v0): a war is on and the planet is locked to newcomers. */
  WAR_LOCKED: 4006,
  /** Warzone: only clan pilots (Crimson or Azure) can join. */
  NEED_CLAN: 4007,
  /** Warzone: the round ended (or a side left); everyone goes back to the menu. Reason: the result. */
  ROUND_OVER: 4008,
  /** Warzone: resetting after a round; reason: seconds until it opens. */
  WAR_RESETTING: 4009,
  /** Arena: the match ended; everyone goes back to the Arena lobby. Reason: the result. */
  ARENA_OVER: 4010,
  /** Arena: no seat in this match (no ticket, a used ticket, or the match is over). */
  ARENA_TICKET: 4011,
  /** The same run continued on a newer connection (another tab of this browser took it over). */
  SUPERSEDED: 4012,
} as const;

export interface SnapshotShip extends ShipState {
  id: number;
}

/** Text frames from the server (besides config). */
export interface RosterEntry {
  id: number;
  name: string;
  kills: number;
  /** Mineral balance / hull maximum. Legacy wire name retained; rank is level, kills, then minerals. */
  power: number;
  /** Current upgrades across all five shop categories; absent on older servers. */
  level?: number;
  /** Authoritative roster metadata; names never determine bot identity. Absent on older servers. */
  bot?: boolean;
  /** Cosmetics worn (owned unlocks only, checked by the server). */
  look?: Look;
  /** Clan id (0 or absent: none), for the clan tag. */
  clan?: number;
}

/** Player names: trimmed, printable, at most 16 characters; empty means none given. */
export function cleanName(raw: string | null | undefined): string {
  return Array.from((raw ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, '').replace(/\s+/g, ' ').trim()).slice(0, 16).join('');
}

export interface GoneAsteroid {
  id: number;
  x: number;
  y: number;
}

export type ServerMessage =
  | { type: typeof MSG.WELCOME; id: number; tick: number }
  | { type: typeof MSG.SNAPSHOT; tick: number; ackSeq: number; guessed: number; replay: boolean; queued: number; ships: SnapshotShip[] }
  | { type: typeof MSG.PONG; clientTime: number }
  | { type: typeof MSG.ASTEROIDS; asteroids: Asteroid[] }
  | { type: typeof MSG.GONE; gone: GoneAsteroid[] }
  | { type: typeof MSG.SHOTS; tick: number; shots: ShotEvent[] }
  | { type: typeof MSG.ORDNANCE; items: OrdnanceView[] };

/** A missile or mine as clients see it. */
export interface OrdnanceView {
  id: number;
  kind: 0 | 1 | 2;
  owner: number;
  /** Ship a missile is locked on (0: none; always 0 for mines). */
  target: number;
  x: number;
  y: number;
  heading: number;
  /** 0..1 */
  hp: number;
  armed: boolean;
}

export type ClientMessage =
  | { type: typeof MSG.INPUT; input: ShipInput }
  | { type: typeof MSG.PING; clientTime: number; viewLagMs?: number }
  | { type: typeof MSG.BUY; item: number; tier: number }
  | { type: typeof MSG.QUICK; entry: number };


export function encodeBuy(item: number, tier: number): ArrayBuffer {
  const buf = new ArrayBuffer(3);
  const v = new DataView(buf);
  v.setUint8(0, MSG.BUY);
  v.setUint8(1, item);
  v.setUint8(2, tier);
  return buf;
}

/** The only client frame sizes the server accepts: ping, input, buy. */
export const INPUT_BYTES = 22;
export const PING_BYTES = 9;
/** A PING that also carries the pilot's view lag (servers that announce lagComp in the config message). */
export const PING_LAG_BYTES = 11;
export const BUY_BYTES = 3;
export const QUICK_BYTES = 2;

export function encodeQuick(entry: number): ArrayBuffer {
  const b = new ArrayBuffer(QUICK_BYTES);
  const v = new DataView(b);
  v.setUint8(0, MSG.QUICK);
  v.setUint8(1, entry);
  return b;
}
const SHIP_BYTES = 2 + 2 + 4 * 10 + 1 + 2 + 4 + 1 + 3 + 8 + 4 + 8 + 4 + 9 + 4 + 1 + 4 + 4 + 4 + 4 + 5 + 1;
const ASTEROID_BYTES = 2 + 1 + 4 * 4 + 4 + 4 + 1;
const GONE_BYTES = 2 + 4 * 2;
const SHOT_BYTES = 2 + 4 * 4 + 1;
const ORDNANCE_BYTES = 2 + 1 + 2 + 4 * 3 + 1 + 1 + 2;

export function encodeInput(input: ShipInput): ArrayBuffer {
  const buf = new ArrayBuffer(INPUT_BYTES);
  const v = new DataView(buf);
  v.setUint8(0, MSG.INPUT);
  v.setUint32(1, input.seq >>> 0, true);
  v.setFloat32(5, input.turn, true);
  v.setFloat32(9, input.aim, true);
  v.setFloat32(13, input.thrust, true);
  v.setUint8(17, (input.dash ? 1 : 0) | (input.fire ? 2 : 0) | (input.missile ? 4 : 0) | (input.mine ? 8 : 0) | (input.warp ? 16 : 0));
  v.setFloat32(18, NaN, true); // reserved: dashes always go straight
  return buf;
}

export function encodePing(type: typeof MSG.PING | typeof MSG.PONG, clientTime: number, viewLagMs?: number): ArrayBuffer {
  const buf = new ArrayBuffer(viewLagMs === undefined ? 9 : 11);
  const v = new DataView(buf);
  v.setUint8(0, type);
  v.setFloat64(1, clientTime, true);
  if (viewLagMs !== undefined) v.setUint16(9, Math.max(0, Math.min(65535, Math.round(viewLagMs))), true);
  return buf;
}

export function encodeWelcome(id: number, tick: number): ArrayBuffer {
  const buf = new ArrayBuffer(7);
  const v = new DataView(buf);
  v.setUint8(0, MSG.WELCOME);
  v.setUint16(1, id, true);
  v.setUint32(3, tick >>> 0, true);
  return buf;
}

/**
 * Compact record for other ships (owner, 28 November 2026: smaller snapshots for mobile). The first
 * ship in a snapshot is the receiver's own and stays full precision, because prediction replays from
 * it; everyone else is drawn, not predicted, so their fields are quantized: [field, type, scale].
 */
type Q = 'u8' | 'u16' | 'i16' | 'ang';
const COMPACT: readonly [keyof ShipState | 'id' | 'flags', Q, number][] = [
  ['id', 'u16', 1], ['x', 'u16', 16], ['y', 'u16', 16], ['heading', 'ang', 1], ['travelHeading', 'ang', 1],
  ['speed', 'i16', 16], ['dashTime', 'u8', 200], ['dashCd', 'u8', 10], ['dashCharge', 'u8', 200],
  ['hp', 'u16', 10], ['shield', 'u16', 10], ['hullMax', 'u16', 10], ['kx', 'i16', 32], ['ky', 'i16', 32],
  ['fireCd', 'u8', 1], ['shots', 'u16', 1], ['heat', 'u8', 200], ['flags', 'u8', 1],
  ['turrets', 'u8', 1], ['shieldTier', 'u8', 1], ['damageTier', 'u8', 1], ['missileTier', 'u8', 1], ['mineTier', 'u8', 1],
  ['missileCharges', 'u8', 1], ['mineCharges', 'u8', 1], ['chassis', 'u8', 1], ['picks', 'u8', 1],
  ['missileCd', 'u8', 10], ['mineCd', 'u8', 10], ['missileShots', 'u16', 1], ['mineShots', 'u16', 1],
  ['lockdown', 'u16', 10], ['warpDist', 'u16', 10], ['salvage', 'u16', 1], ['shieldCd', 'u8', 10],
  ['fuel', 'u16', 10], ['arrival', 'u8', 50], ['missileFireCd', 'u16', 1], ['xp', 'u16', 1],
];
const Q_BYTES: Record<Q, number> = { u8: 1, u16: 2, i16: 2, ang: 2 };
export const COMPACT_SHIP_BYTES = COMPACT.reduce((n, [, q]) => n + Q_BYTES[q], 0);
export { SHIP_BYTES as FULL_SHIP_BYTES };

function writeCompact(v: DataView, o: number, s: SnapshotShip): void {
  for (const [key, q, scale] of COMPACT) {
    const raw = key === 'flags' ? (s.overheated ? 1 : 0) | (s.warping ? 2 : 0)
      // Remote primary and drone visuals need both variants. Reuse spare bits.
      | (((s.loadout??0)&5)<<2) | (((s.loadout??0)&80)<<1) : Number((s as unknown as Record<string, unknown>)[key] ?? (key === 'travelHeading' ? s.heading : 0));
    if (q === 'ang') v.setInt16(o, Math.round((Math.atan2(Math.sin(raw), Math.cos(raw)) / Math.PI) * 32767), true);
    else {
      const n = Math.round(raw * scale);
      if (q === 'u8') v.setUint8(o, Math.max(0, Math.min(255, n)));
      else if (q === 'u16') v.setUint16(o, Math.max(0, Math.min(65535, n)), true);
      else v.setInt16(o, Math.max(-32768, Math.min(32767, n)), true);
    }
    o += Q_BYTES[q];
  }
}

function readCompact(v: DataView, o: number): SnapshotShip {
  const out: Record<string, unknown> = {};
  for (const [key, q, scale] of COMPACT) {
    const n = q === 'u8' ? v.getUint8(o) : q === 'u16' ? v.getUint16(o, true) : v.getInt16(o, true);
    if (key === 'flags') { out.overheated = (n & 1) === 1; out.warping = (n & 2) === 2; out.loadout=((n>>2)&5)|((n>>1)&80); }
    else out[key] = q === 'ang' ? (n / 32767) * Math.PI : n / scale;
    o += Q_BYTES[q];
  }
  out.chassis = Math.min(8, out.chassis as number);
  return out as unknown as SnapshotShip;
}

/**
 * guessed: of the acknowledged steps, how many the server flew on a guess because our inputs had not
 * arrived. replay: whether it will still fly them again with those inputs when they come. queued: the
 * fewest of our inputs the server had waiting at a step since its last snapshot (its jitter cushion).
 */
export function encodeSnapshot(tick: number, ackSeq: number, ships: SnapshotShip[], guessed = 0, replay = false, queued = 0): ArrayBuffer {
  const buf = new ArrayBuffer(SNAPSHOT_HEAD + (ships.length ? SHIP_BYTES + (ships.length - 1) * COMPACT_SHIP_BYTES : 0));
  const v = new DataView(buf);
  v.setUint8(0, MSG.SNAPSHOT);
  v.setUint32(1, tick >>> 0, true);
  v.setUint32(5, ackSeq >>> 0, true);
  v.setUint16(9, ships.length, true);
  v.setUint16(11, Math.min(0xffff, Math.max(0, Math.round(guessed))), true);
  v.setUint8(13, replay ? 1 : 0);
  v.setUint8(14, Math.min(0xff, Math.max(0, Math.round(queued))));
  let o = SNAPSHOT_HEAD;
  for (const s of ships) {
    v.setUint16(o, s.id, true);
    v.setFloat32(o + 2, s.x, true);
    v.setFloat32(o + 6, s.y, true);
    v.setFloat32(o + 10, s.heading, true);
    v.setFloat32(o + 14, s.speed, true);
    v.setFloat32(o + 18, s.dashTime, true);
    v.setFloat32(o + 22, s.dashCd, true);
    v.setFloat32(o + 26, s.hp, true);
    v.setFloat32(o + 30, s.shield, true);
    v.setFloat32(o + 34, s.kx, true);
    v.setFloat32(o + 38, s.ky, true);
    v.setUint8(o + 42, s.fireCd);
    v.setUint16(o + 43, s.shots, true);
    v.setFloat32(o + 45, s.heat, true);
    v.setUint8(o + 49, s.overheated ? 1 : 0);
    v.setUint8(o + 50, s.turrets);
    v.setUint8(o + 51, s.shieldTier);
    v.setUint8(o + 52, s.damageTier);
    v.setFloat32(o + 53, s.dashCharge, true);
    v.setFloat32(o + 57, s.hullMax, true);
    v.setUint8(o + 61, s.missileTier);
    v.setUint8(o + 62, s.mineTier);
    v.setUint8(o + 63, s.missileCharges);
    v.setUint8(o + 64, s.mineCharges);
    v.setFloat32(o + 65, s.missileCd, true);
    v.setFloat32(o + 69, s.mineCd, true);
    v.setUint16(o + 73, s.missileShots, true);
    v.setUint16(o + 75, s.mineShots, true);
    v.setFloat32(o + 77, s.lockdown, true);
    v.setUint8(o + 81, s.warping ? 1 : 0);
    v.setFloat32(o + 82, s.warpDist, true);
    v.setFloat32(o + 86, s.salvage, true);
    v.setUint8(o + 90, s.chassis);
    v.setFloat32(o + 91, s.shieldCd, true);
    v.setFloat32(o + 95, s.fuel, true);
    v.setFloat32(o + 99, s.arrival ?? 0, true);
    v.setFloat32(o + 103, s.travelHeading ?? s.heading, true);
    v.setUint16(o + 107, s.missileFireCd, true);
    v.setFloat32(o + 109, s.xp ?? 0, true);
    v.setUint8(o + 113, Math.min(255, s.picks ?? 0));
    v.setUint8(o + 114, (s.loadout ?? 0) & 255);
    o += SHIP_BYTES;
    break; // only the receiver's own ship is full precision
  }
  for (const s of ships.slice(1)) { writeCompact(v, o, s); o += COMPACT_SHIP_BYTES; }
  return buf;
}

export function encodeAsteroids(list: Asteroid[]): ArrayBuffer {
  const buf = new ArrayBuffer(3 + list.length * ASTEROID_BYTES);
  const v = new DataView(buf);
  v.setUint8(0, MSG.ASTEROIDS);
  v.setUint16(1, list.length, true);
  let o = 3;
  for (const a of list) {
    v.setUint16(o, a.id, true);
    v.setUint8(o + 2, a.size);
    v.setFloat32(o + 3, a.x, true);
    v.setFloat32(o + 7, a.y, true);
    v.setFloat32(o + 11, a.vx, true);
    v.setFloat32(o + 15, a.vy, true);
    v.setUint32(o + 19, a.t0 >>> 0, true);
    v.setFloat32(o + 23, a.hp, true);
    v.setUint8(o + 27, (a.family ?? 0) | (a.rich ? 0x80 : 0));
    o += ASTEROID_BYTES;
  }
  return buf;
}

export function encodeGone(list: GoneAsteroid[]): ArrayBuffer {
  const buf = new ArrayBuffer(3 + list.length * GONE_BYTES);
  const v = new DataView(buf);
  v.setUint8(0, MSG.GONE);
  v.setUint16(1, list.length, true);
  let o = 3;
  for (const g of list) {
    v.setUint16(o, g.id, true);
    v.setFloat32(o + 2, g.x, true);
    v.setFloat32(o + 6, g.y, true);
    o += GONE_BYTES;
  }
  return buf;
}

export function encodeOrdnance(items: OrdnanceView[]): ArrayBuffer {
  const buf = new ArrayBuffer(3 + items.length * ORDNANCE_BYTES);
  const v = new DataView(buf);
  v.setUint8(0, MSG.ORDNANCE);
  v.setUint16(1, items.length, true);
  let o = 3;
  for (const it of items) {
    v.setUint16(o, it.id, true);
    v.setUint8(o + 2, it.kind);
    v.setUint16(o + 3, it.owner, true);
    v.setFloat32(o + 5, it.x, true);
    v.setFloat32(o + 9, it.y, true);
    v.setFloat32(o + 13, it.heading, true);
    v.setUint8(o + 17, Math.max(0, Math.min(100, Math.round(it.hp * 100))));
    v.setUint8(o + 18, it.armed ? 1 : 0);
    v.setUint16(o + 19, it.target, true);
    o += ORDNANCE_BYTES;
  }
  return buf;
}

export function encodeShots(tick: number, list: ShotEvent[]): ArrayBuffer {
  const buf = new ArrayBuffer(7 + list.length * SHOT_BYTES);
  const v = new DataView(buf);
  v.setUint8(0, MSG.SHOTS);
  v.setUint32(1, tick >>> 0, true);
  v.setUint16(5, list.length, true);
  let o = 7;
  for (const s of list) {
    v.setUint16(o, s.owner, true);
    v.setFloat32(o + 2, s.x, true);
    v.setFloat32(o + 6, s.y, true);
    v.setFloat32(o + 10, s.vx, true);
    v.setFloat32(o + 14, s.vy, true);
    v.setInt8(o + 18, s.side);
    o += SHOT_BYTES;
  }
  return buf;
}

export function decodeClient(buf: ArrayBuffer): ClientMessage | null {
  const v = new DataView(buf);
  if (v.byteLength < 1) return null;
  const type = v.getUint8(0);
  if (type === MSG.INPUT && v.byteLength === INPUT_BYTES) {
    const turn = v.getFloat32(5, true);
    const aim = v.getFloat32(9, true);
    const thrust = v.getFloat32(13, true);
    const flags = v.getUint8(17);
    return {
      type,
      input: {
        seq: v.getUint32(1, true),
        // Never trust a client float: clamp steering, and drop anything that is not a real angle.
        turn: Number.isFinite(turn) ? Math.max(-1, Math.min(1, turn)) : 0,
        aim: Number.isFinite(aim) && Math.abs(aim) <= Math.PI * 2 ? aim : NaN,
        thrust: Number.isFinite(thrust) ? Math.max(-1, Math.min(1, thrust)) : 0,
        dash: (flags & 1) === 1,
        fire: (flags & 2) === 2,
        missile: (flags & 4) === 4,
        mine: (flags & 8) === 8,
        warp: (flags & 16) === 16,
      },
    };
  }
  if (type === MSG.BUY && v.byteLength === 3) return { type, item: v.getUint8(1), tier: v.getUint8(2) };
  if (type === MSG.QUICK && v.byteLength === QUICK_BYTES) { const entry = v.getUint8(1); return quickText(entry) === null ? null : { type, entry }; }
  if (type === MSG.PING && v.byteLength === 9) return { type, clientTime: v.getFloat64(1, true) };
  // Clients since 7 December 2026 add their view lag; older ones send the short form.
  if (type === MSG.PING && v.byteLength === 11) return { type, clientTime: v.getFloat64(1, true), viewLagMs: v.getUint16(9, true) };
  return null;
}

export function decodeServer(buf: ArrayBuffer): ServerMessage | null {
  const v = new DataView(buf);
  if (v.byteLength < 1) return null;
  const type = v.getUint8(0);
  if (type === MSG.WELCOME && v.byteLength === 7) return { type, id: v.getUint16(1, true), tick: v.getUint32(3, true) };
  if (type === MSG.PONG && v.byteLength === 9) return { type, clientTime: v.getFloat64(1, true) };
  if (type === MSG.SNAPSHOT && v.byteLength >= SNAPSHOT_HEAD) {
    const count = v.getUint16(9, true);
    if (v.byteLength !== SNAPSHOT_HEAD + (count ? SHIP_BYTES + (count - 1) * COMPACT_SHIP_BYTES : 0)) return null;
    const ships: SnapshotShip[] = [];
    let o = SNAPSHOT_HEAD;
    for (let i = 0; i < Math.min(1, count); i++) {
      ships.push({
        id: v.getUint16(o, true),
        x: v.getFloat32(o + 2, true),
        y: v.getFloat32(o + 6, true),
        heading: v.getFloat32(o + 10, true),
        speed: v.getFloat32(o + 14, true),
        dashTime: v.getFloat32(o + 18, true),
        dashCd: v.getFloat32(o + 22, true),
        hp: v.getFloat32(o + 26, true),
        shield: v.getFloat32(o + 30, true),
        kx: v.getFloat32(o + 34, true),
        ky: v.getFloat32(o + 38, true),
        fireCd: v.getUint8(o + 42),
        shots: v.getUint16(o + 43, true),
        heat: v.getFloat32(o + 45, true),
        overheated: v.getUint8(o + 49) === 1,
        turrets: v.getUint8(o + 50),
        shieldTier: v.getUint8(o + 51),
        damageTier: v.getUint8(o + 52),
        dashCharge: v.getFloat32(o + 53, true),
        hullMax: v.getFloat32(o + 57, true),
        missileTier: v.getUint8(o + 61),
        mineTier: v.getUint8(o + 62),
        missileCharges: v.getUint8(o + 63),
        mineCharges: v.getUint8(o + 64),
        missileCd: v.getFloat32(o + 65, true),
        mineCd: v.getFloat32(o + 69, true),
        missileShots: v.getUint16(o + 73, true),
        mineShots: v.getUint16(o + 75, true),
        lockdown: v.getFloat32(o + 77, true),
        warping: v.getUint8(o + 81) === 1,
        warpDist: v.getFloat32(o + 82, true),
        salvage: v.getFloat32(o + 86, true),
        chassis: Math.min(8, v.getUint8(o + 90)),
        shieldCd: v.getFloat32(o + 91, true),
        fuel: v.getFloat32(o + 95, true),
        arrival: v.getFloat32(o + 99, true),
        travelHeading: v.getFloat32(o + 103, true),
        missileFireCd: v.getUint16(o + 107, true),
        xp: v.getFloat32(o + 109, true),
        picks: v.getUint8(o + 113),
        loadout: v.getUint8(o + 114),
      });
      o += SHIP_BYTES;
    }
    for (let i = 1; i < count; i++) { ships.push(readCompact(v, o)); o += COMPACT_SHIP_BYTES; }
    return { type, tick: v.getUint32(1, true), ackSeq: v.getUint32(5, true), guessed: v.getUint16(11, true), replay: v.getUint8(13) === 1, queued: v.getUint8(14), ships };
  }
  if (type === MSG.ASTEROIDS && v.byteLength >= 3) {
    const count = v.getUint16(1, true);
    if (v.byteLength !== 3 + count * ASTEROID_BYTES) return null;
    const asteroids: Asteroid[] = [];
    let o = 3;
    for (let i = 0; i < count; i++) {
      asteroids.push({
        id: v.getUint16(o, true),
        size: v.getUint8(o + 2),
        x: v.getFloat32(o + 3, true),
        y: v.getFloat32(o + 7, true),
        vx: v.getFloat32(o + 11, true),
        vy: v.getFloat32(o + 15, true),
        t0: v.getUint32(o + 19, true),
        hp: v.getFloat32(o + 23, true),
        family: Math.min(2, v.getUint8(o + 27) & 0x7f),
        ...((v.getUint8(o + 27) & 0x80) !== 0 ? { rich: true } : {}),
      });
      o += ASTEROID_BYTES;
    }
    return { type, asteroids };
  }
  if (type === MSG.GONE && v.byteLength >= 3) {
    const count = v.getUint16(1, true);
    if (v.byteLength !== 3 + count * GONE_BYTES) return null;
    const gone: GoneAsteroid[] = [];
    let o = 3;
    for (let i = 0; i < count; i++) {
      gone.push({ id: v.getUint16(o, true), x: v.getFloat32(o + 2, true), y: v.getFloat32(o + 6, true) });
      o += GONE_BYTES;
    }
    return { type, gone };
  }
  if (type === MSG.ORDNANCE && v.byteLength >= 3) {
    const count = v.getUint16(1, true);
    if (v.byteLength !== 3 + count * ORDNANCE_BYTES) return null;
    const items: OrdnanceView[] = [];
    let o = 3;
    for (let i = 0; i < count; i++) {
      items.push({
        id: v.getUint16(o, true),
        kind: v.getUint8(o + 2) === 1 ? 1 : v.getUint8(o + 2)===2?2:0,
        owner: v.getUint16(o + 3, true),
        x: v.getFloat32(o + 5, true),
        y: v.getFloat32(o + 9, true),
        heading: v.getFloat32(o + 13, true),
        hp: v.getUint8(o + 17) / 100,
        armed: v.getUint8(o + 18) === 1,
        target: v.getUint16(o + 19, true),
      });
      o += ORDNANCE_BYTES;
    }
    return { type, items };
  }
  if (type === MSG.SHOTS && v.byteLength >= 7) {
    const count = v.getUint16(5, true);
    if (v.byteLength !== 7 + count * SHOT_BYTES) return null;
    const shots: ShotEvent[] = [];
    let o = 7;
    for (let i = 0; i < count; i++) {
      shots.push({
        owner: v.getUint16(o, true),
        x: v.getFloat32(o + 2, true),
        y: v.getFloat32(o + 6, true),
        vx: v.getFloat32(o + 10, true),
        vy: v.getFloat32(o + 14, true),
        side: v.getInt8(o + 18),
      });
      o += SHOT_BYTES;
    }
    return { type, tick: v.getUint32(1, true), shots };
  }
  return null;
}
