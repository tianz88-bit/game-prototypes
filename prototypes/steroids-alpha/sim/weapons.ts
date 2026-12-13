// Slot weapons (owner, 13 December 2026). Upgrades are grouped into four coloured slots, each with a
// level (the existing upgrade tiers) and a weapon. A level card upgrades the slot; a weapon card swaps
// the slot to its other weapon and still adds a level, so switching never costs power: the level is
// the power, the weapon is the flavour. Evolutions still follow slot levels (sim/levels.ts).
// Pure rules shared by the server (which decides) and the client (which shows and predicts).
import type { Tune } from './tune';
import type { ShipState, Shot, AssistTarget } from './ship';
import { muzzleShot } from './ship';
import { isCapital } from './chassis';

export interface Slot {
  key: 'primary' | 'alt' | 'defense' | 'deploy';
  label: string;
  /** Card / track number of the slot's level (sim/shop.ts SHOP_ITEMS order). */
  track: number;
  colour: number;
  /** Weapon 0 is the original; weapon 1 the alternative a weapon card swaps to. */
  weapons: readonly [string, string];
  blurbs: readonly [string, string];
}

/** Slots by loadout bit. */
export const SLOTS: readonly Slot[] = [
  { key: 'primary', label: 'PRIMARY', track: 2, colour: 0xff9a3c, weapons: ['TWIN GUNS', 'SPREAD SHOT'], blurbs: ['Fast twin shots', '3 shots in a fan'] },
  { key: 'alt', label: 'ALT', track: 3, colour: 0xb07bff, weapons: ['MISSILES', 'CHAIN LIGHTNING'], blurbs: ['Homing missiles', 'Arcs between targets'] },
  { key: 'defense', label: 'DEFENSE', track: 0, colour: 0x4fb4ff, weapons: ['GUN DRONES', 'REPAIR DRONES'], blurbs: ['Drones shoot for you', 'Drones repair hull'] },
  { key: 'deploy', label: 'DEPLOY', track: 4, colour: 0x5fe08a, weapons: ['MINES', 'GRAVITY WELL'], blurbs: ['Mines behind you', 'Pulls minerals in'] },
];

/** Weapon cards are WEAPON_CARD + slot index (evolutions are 10 and 11). */
export const WEAPON_CARD = 20;
export const isWeaponCard = (card: number): boolean => card >= WEAPON_CARD && card < WEAPON_CARD + SLOTS.length;
export const isEvolveCard = (card: number): boolean => card >= 10 && card < WEAPON_CARD;

/** Which weapon the ship has in slot i (0 original, 1 alternative). */
export function weaponIn(s: Pick<ShipState, 'loadout'>, slot: number): 0 | 1 {
  return (((s.loadout ?? 0) >> slot) & 1) as 0 | 1;
}

/** Slot index whose level is this track, or -1 (shield has no slot: it grows passively). */
export function slotOfTrack(track: number): number {
  return SLOTS.findIndex((s) => s.track === track);
}

/** Whether the slot's weapon can be swapped: capitals keep their deck guns (CIWS) on Defense. */
export function canSwap(s: ShipState, slot: number): boolean {
  return !(SLOTS[slot]?.key === 'defense' && isCapital(s.chassis));
}

/** Swap slot to its other weapon. */
export function swapWeapon(s: ShipState, slot: number): void {
  s.loadout = (s.loadout ?? 0) ^ (1 << slot);
}

/**
 * One trigger pull's bullets. Twin guns: the usual single shot. Spread shot: weapons.spreadCount shots
 * fanned weapons.spreadDeg apart around it (each weaker, see primaryShotDamage).
 */
export function muzzleVolley(s: ShipState, tune: Tune, targets: readonly AssistTarget[] = []): Shot[] {
  const shot = muzzleShot(s, tune, targets);
  if (weaponIn(s, 0) !== 1) return [shot];
  const w = tune.weapons, n = Math.max(1, Math.round(w.spreadCount)), speed = Math.hypot(shot.vx, shot.vy), dir = Math.atan2(shot.vy, shot.vx);
  return Array.from({ length: n }, (_, i) => {
    const a = dir + (i - (n - 1) / 2) * w.spreadDeg * Math.PI / 180;
    return { ...shot, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed };
  });
}

/** Damage factor on each primary bullet for the ship's weapon (spread bullets are weaker). */
export function primaryShotFactor(s: Pick<ShipState, 'loadout'>, tune: Tune): number {
  return weaponIn(s, 0) === 1 ? tune.weapons.spreadDamageFactor : 1;
}
