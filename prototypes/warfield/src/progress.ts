// Progression (BRIEF.md v5 scope step 3): XP and levels unlock vehicle perks, shape skins and a
// sidegrade alternate weapon per vehicle (owner, 6 Dec 2026).
// No accounts (out of scope), so progress lives in this browser, in the prototype's one save key.
// XP comes from what the player did, read from the same world events everyone receives: vehicle
// and infantry kills, points captured while on them, and the round result.
import { ALTS_PER_VEHICLE, MAX_ALT, TDM_ALTS, TUNE, slotKey, VEHICLE_NAMES, VEHICLE_TYPES, perkDef, stats, weapon, type VehicleType, type WeaponKey } from '../sim/tune';
import { TDM_COMMANDERS } from '../sim/commanders';
import type { Loadout } from './view';
import type { PointDef, Side } from '../sim/map';
import type { WorldEvent } from '../sim/world';

export const SKIN_NAMES: Record<VehicleType, string[]> = {
  tank: ['Standard', 'Bulwark', 'Lancer'],
  apc: ['Standard', 'Tracked IFV', 'Strider'],
  heli: ['Standard', 'Viper', 'Hornet'],
  aa: ['Standard', 'Quad Gun', 'Skyguard'],
};

export type UnlockKind = 'perk' | 'skin' | 'alt';
export interface Unlock { level: number; type: VehicleType; kind: UnlockKind; index: number }

/** The unlock track: level 2 onward, one unlock per level, cycling through the vehicles. */
export const UNLOCKS: Unlock[] = (() => {
  const out: Unlock[] = [];
  let level = 2;
  // The sidegrade alternate weapons come third, at levels 10 to 13.
  const steps: [Unlock['kind'], number][] = [['perk', 1], ['skin', 1], ['alt', 1], ['perk', 2], ['skin', 2], ['perk', 3]];
  for (const [kind, index] of steps) for (const type of VEHICLE_TYPES) out.push({ level: level++, type, kind, index });
  return out;
})();
export const MAX_LEVEL = UNLOCKS[UNLOCKS.length - 1].level;

/** XP needed to go from `level` to the next one. */
export const levelCost = (level: number) => TUNE.progress.levelBase + TUNE.progress.levelStep * (level - 1);

export function levelOf(xp: number): { level: number; into: number; need: number } {
  let level = 1, left = xp;
  while (level < MAX_LEVEL && left >= levelCost(level)) { left -= levelCost(level); level++; }
  return { level, into: level >= MAX_LEVEL ? 0 : left, need: level >= MAX_LEVEL ? 0 : levelCost(level) };
}

export function unlockLevel(type: VehicleType, kind: UnlockKind, index: number): number {
  if (index === 0) return 1;
  return UNLOCKS.find((u) => u.type === type && u.kind === kind && u.index === index)?.level ?? Infinity;
}

export function unlockName(u: Unlock): string {
  if (u.kind === 'alt') return `${VEHICLE_NAMES[u.type]} weapon: ${altName(u.type, u.index)}`;
  return u.kind === 'perk'
    ? `${VEHICLE_NAMES[u.type]} perk: ${perkDef(u.type, u.index)?.name ?? '?'}`
    : `${VEHICLE_NAMES[u.type]} shape: ${SKIN_NAMES[u.type][u.index]}`;
}

/** A vehicle's alternate weapon key: 0 the standard one, 1 the sidegrade, 2+ the TDM extras. */
export function altKey(type: VehicleType, alt: number): WeaponKey {
  return slotKey(stats(type), 1, alt);
}
export function altName(type: VehicleType, alt: number): string {
  return weapon(altKey(type, alt)).name;
}
/** One line on what each alternate weapon does, for the loadout screen. */
export const ALT_BLURB: Partial<Record<WeaponKey, string>> = {
  hmg: 'Bursts vs infantry, helis',
  smoke: 'Allies inside take less damage',
  atm: 'Heavy missile vs armour',
  squaddrop: '4 infantry to nearest point',
  rockets: 'Area salvo vs ground',
  aamissile: 'Quick lock, short, vs helis',
  mines: 'AT mines behind you',
  sam: 'Slow lock, long, vs helis',
};

/** "+20% armour, -12% speed" for a perk. */
export function perkSummary(type: VehicleType, perk: number): string {
  const p = perkDef(type, perk);
  if (!p) return 'No perk: standard stats';
  const words: Record<string, [string, boolean]> = {
    hp: ['armour', true], speed: ['speed', true], accel: ['acceleration', true], turnRate: ['turning', true],
    turretRate: ['turret speed', true], damage: ['damage', true], reloadSec: ['reload time', false], range: ['range', true],
  };
  const parts: string[] = [];
  for (const [k, [word]] of Object.entries(words)) {
    const m = (p as Record<string, unknown>)[k];
    if (typeof m !== 'number') continue;
    const pct = Math.round((m - 1) * 100);
    parts.push(`${pct > 0 ? '+' : ''}${pct}% ${word}`);
  }
  return parts.join(', ');
}

/** Lifetime career numbers for the Career page (owner, 10 Dec 2026). */
export interface CareerStats { kills: number; infantry: number; deaths: number; captures: number; rounds: number; wins: number }
export const CAREER_KEYS: (keyof CareerStats)[] = ['kills', 'infantry', 'deaths', 'captures', 'rounds', 'wins'];

/** TDM picks (owner, 10 Dec 2026): tank only, a free alternate of three and a combat commander. */
export interface TdmPicks { alt: number; commander: number }
export interface ProgressState { xp: number; loadouts: Record<VehicleType, { perk: number; skin: number; alt: number }>; tdm: TdmPicks; stats: CareerStats }

export function defaultProgress(): ProgressState {
  const lo = () => ({ perk: 0, skin: 0, alt: 0 });
  return { xp: 0, loadouts: { tank: lo(), apc: lo(), heli: lo(), aa: lo() }, tdm: { alt: TDM_ALTS[0], commander: TDM_COMMANDERS[0] }, stats: { kills: 0, infantry: 0, deaths: 0, captures: 0, rounds: 0, wins: 0 } };
}

/** What one world event adds to your career numbers, or null. Same rules as the XP. */
export function careerFor(e: WorldEvent, me: { player: number; side: Side }, pos: { x: number; y: number } | null, points: PointDef[] | null): keyof CareerStats | (keyof CareerStats)[] | null {
  if (e.k === 'kill') {
    if (e.killer === me.player && e.side !== me.side) return e.type === 'creep' ? 'infantry' : 'kills';
    if (e.type !== 'creep' && e.victim === me.player) return 'deaths';
    return null;
  }
  if (e.k === 'point' && e.owner === me.side && pos && points) {
    const p = points[e.id];
    return p && Math.hypot(p.x - pos.x, p.y - pos.y) <= TUNE.capture.radius + 2 ? 'captures' : null;
  }
  if (e.k === 'round') return e.winner === me.side ? ['rounds', 'wins'] : 'rounds';
  return null;
}

/** Clean a stored progress blob: unknown or locked picks fall back to the standard loadout. */
export function parseProgress(raw: unknown): ProgressState {
  const out = defaultProgress();
  if (!raw || typeof raw !== 'object') return out;
  const r = raw as Record<string, unknown>;
  out.xp = typeof r.xp === 'number' && Number.isFinite(r.xp) && r.xp > 0 ? Math.floor(r.xp) : 0;
  const st = (r.stats ?? {}) as Record<string, unknown>;
  for (const k of CAREER_KEYS) { const v = Number(st[k]); if (Number.isFinite(v) && v > 0) out.stats[k] = Math.floor(v); }
  const level = levelOf(out.xp).level;
  const lo = (r.loadouts ?? {}) as Record<string, { perk?: unknown; skin?: unknown; alt?: unknown }>;
  for (const t of VEHICLE_TYPES) {
    const perk = Number(lo[t]?.perk), skin = Number(lo[t]?.skin), alt = Number(lo[t]?.alt);
    if (Number.isInteger(perk) && unlockLevel(t, 'perk', perk) <= level) out.loadouts[t].perk = perk;
    if (Number.isInteger(skin) && unlockLevel(t, 'skin', skin) <= level) out.loadouts[t].skin = skin;
    if (Number.isInteger(alt) && alt < ALTS_PER_VEHICLE && unlockLevel(t, 'alt', alt) <= level) out.loadouts[t].alt = alt;
  }
  const tdm = (r.tdm ?? {}) as Record<string, unknown>;
  const ta = Number(tdm.alt), tc = Number(tdm.commander);
  if (TDM_ALTS.includes(ta) && ta <= MAX_ALT) out.tdm.alt = ta;
  if (TDM_COMMANDERS.includes(tc)) out.tdm.commander = tc;
  return out;
}

export function loadoutFor(p: ProgressState, type: VehicleType, commander: number, tdm = false): Loadout {
  if (tdm) return { type: 'tank', perk: p.loadouts.tank.perk, skin: p.loadouts.tank.skin, commander: p.tdm.commander, alt: p.tdm.alt };
  return { type, perk: p.loadouts[type].perk, skin: p.loadouts[type].skin, commander, alt: p.loadouts[type].alt };
}

export interface XpGain { xp: number; reason: string }

/**
 * XP for one world event, from the player's side of it. `pos` is your vehicle (null when you have
 * none), `points` the map's points. Kills count when you are the killer; a capture counts when your
 * vehicle is on the point as it turns; the round result counts for everyone on a side.
 */
export function xpFor(
  e: WorldEvent, me: { player: number; side: Side }, pos: { x: number; y: number } | null, points: PointDef[] | null,
): XpGain | null {
  const P = TUNE.progress;
  if (e.k === 'kill' && e.killer === me.player && e.side !== me.side) {
    return e.type === 'creep' ? { xp: P.xpCreep, reason: 'Infantry' } : { xp: P.xpKill, reason: `${VEHICLE_NAMES[e.type]} destroyed` };
  }
  if (e.k === 'point' && e.owner === me.side && pos && points) {
    const p = points[e.id];
    if (p && Math.hypot(p.x - pos.x, p.y - pos.y) <= TUNE.capture.radius + 2) return { xp: P.xpCapture, reason: `${p.name} captured` };
  }
  if (e.k === 'round') return e.winner === me.side ? { xp: P.xpWin, reason: 'Victory' } : { xp: P.xpLoss, reason: 'Round played' };
  return null;
}
