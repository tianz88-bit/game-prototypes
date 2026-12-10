import raw from '../tune.json';

export type Tune = typeof raw;
export type VehicleType = keyof Tune['vehicles'];
export type VehicleStats = Tune['vehicles']['tank'] & { altitude?: number };
export type WeaponKey = keyof Tune['weapons'];
export type WeaponStats = Tune['weapons']['cannon'];
/** Weapon slots: 0 the main weapon, 1 the alternate. */
export type Slot = 0 | 1;
export const VEHICLE_TYPES: VehicleType[] = ['tank', 'apc', 'heli', 'aa'];
export const VEHICLE_NAMES: Record<VehicleType, string> = { tank: 'Tank', apc: 'APC', heli: 'Attack heli', aa: 'Mobile AA' };

/**
 * Live, mutable copy of tune.json. The debug panel edits it in place; the sim reads it every tick.
 * Online, the server's copy is the one that counts.
 */
export const TUNE: Tune = JSON.parse(JSON.stringify(raw));

export function stats(type: VehicleType): VehicleStats {
  return TUNE.vehicles[type] as VehicleStats;
}

export function weapon(key: WeaponKey): WeaponStats {
  return TUNE.weapons[key];
}

/** A vehicle's weapon in a slot, with the vehicle's multipliers (perk, commander) applied:
 *  damage, refill time (reloadSec) and range. `alt` picks the alternate weapon: 0 the standard
 *  one, 1 the unlockable sidegrade (`alt2`). */
/** Alternates past a vehicle's own two (alt 2 and up), for Team Deathmatch tanks (owner, 10 Dec
 *  2026: tank vs tank makes the heavy MG useless, so a TDM tank picks one of three). */
export const EXTRA_ALTS: WeaponKey[] = ['atm', 'mines'];
/** The alternates a TDM tank may carry, as `alt` values: AT missile, mines, smoke. */
export const TDM_ALTS = [2, 3, 1];
/** The highest `alt` value anywhere. */
export const MAX_ALT = 1 + EXTRA_ALTS.length;

/** The weapon key in a slot: the main weapon, the vehicle's own alternates (alt 0 and 1), or an
 *  extra one (alt 2 and up). */
export function slotKey(st: { main: string; alt: string; alt2: string }, slot: Slot, alt = 0): WeaponKey {
  return (slot === 0 ? st.main : alt >= 2 ? EXTRA_ALTS[alt - 2] ?? st.alt : alt === 1 ? st.alt2 : st.alt) as WeaponKey;
}

export function weaponOf(st: VehicleStats, slot: Slot, alt = 0): WeaponStats & { key: WeaponKey } {
  const key = slotKey(st, slot, alt);
  const w = weapon(key);
  return { ...w, key, damage: w.damage * st.damage, refillSec: w.refillSec * st.reloadSec, range: w.range * st.range };
}

/** Alternate weapons a vehicle can carry: 0 standard, 1 the sidegrade. */
export const ALTS_PER_VEHICLE = 2;

/** Weapons that are not aimed: mines, smoke and the squad drop act where the vehicle is. */
export function unaimed(w: WeaponStats): boolean {
  return !!(w.mine || w.smoke || w.squad);
}

/** Damage one ammo pip can do against a target class: what bots weigh and the HUD compares. */
export function pipDamage(w: WeaponStats, vs: 'vsGround' | 'vsAir' | 'vsCreep'): number {
  return w[vs] * w.damage * w.burst * w.pellets;
}

/** Perk slot: 0 is none, 1..3 pick a sidegrade from tune.json `perks` (each trades one stat for another). */
export const PERKS_PER_VEHICLE = 3;
/** Shape skins per vehicle (0 is the standard model); purely cosmetic. */
export const SKINS_PER_VEHICLE = 3;
type StatKey = 'hp' | 'speed' | 'accel' | 'turnRate' | 'turretRate' | 'damage' | 'reloadSec' | 'range';
export type PerkDef = { name: string } & Partial<Record<StatKey, number>>;

export function perkDef(type: VehicleType, perk: number): PerkDef | null {
  return perk >= 1 && perk <= PERKS_PER_VEHICLE ? ((TUNE.perks[type] as PerkDef[])[perk - 1] ?? null) : null;
}

/** A vehicle type's stats with a perk applied (multipliers). */
export function perkStats(type: VehicleType, perk: number): VehicleStats {
  const base = stats(type);
  const p = perkDef(type, perk);
  if (!p) return base;
  const out = { ...base };
  for (const k of ['hp', 'speed', 'accel', 'turnRate', 'turretRate', 'damage', 'reloadSec', 'range'] as StatKey[]) {
    const m = p[k];
    if (typeof m === 'number') out[k] = base[k] * m;
  }
  return out;
}
