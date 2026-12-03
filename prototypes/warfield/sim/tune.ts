import raw from '../tune.json';

export type Tune = typeof raw;
export type VehicleType = keyof Tune['vehicles'];
export type VehicleStats = Tune['vehicles']['tank'] & { altitude?: number; proximity?: number };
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
