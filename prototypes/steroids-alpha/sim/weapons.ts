// Slot weapons (owner, 13 December 2026). Upgrades are grouped into four coloured slots, each with a
// level (the existing upgrade tiers) and a weapon. A level card upgrades the slot; a weapon card swaps
// the slot to its other weapon and still adds a level, so switching never costs power: the level is
// the power, the weapon is the flavour. Evolutions still follow slot levels (sim/levels.ts).
// Pure rules shared by the server (which decides) and the client (which shows and predicts).
import type { Tune } from './tune';
import type { ShipState, Shot, AssistTarget } from './ship';
import { muzzleShot } from './ship';
import { isCapital, SPARROW, FALCON, BAT, KESTREL, PUFFIN } from './chassis';

export interface Slot {
  key: 'primary' | 'alt' | 'defense' | 'deploy';
  label: string;
  /** Card / track number of the slot's level (sim/shop.ts SHOP_ITEMS order). */
  track: number;
  colour: number;
  /** Weapon 0 is the original; weapon 1 the alternative a weapon card swaps to. */
  weapons: readonly [string, string, string];
  blurbs: readonly [string, string, string];
}

/** Slots by loadout bit. */
export const SLOTS: readonly Slot[] = [
  { key: 'primary', label: 'PRIMARY', track: 2, colour: 0xff9a3c, weapons: ['TWIN GUNS', 'SPREAD SHOT', 'RAIL LANCE'], blurbs: ['Fast twin shots', '3 pellets, half damage each', 'Fast armour bolt'] },
  { key: 'alt', label: 'ALT', track: 3, colour: 0xb07bff, weapons: ['MISSILES', 'CHAIN LIGHTNING', 'TORPEDO'], blurbs: ['Homing missiles', 'Arcs between targets', 'Slow, double damage'] },
  { key: 'defense', label: 'DEFENSE', track: 0, colour: 0x4fb4ff, weapons: ['GUN DRONES', 'REPAIR DRONES', 'AEGIS'], blurbs: ['Drones shoot for you', 'Drones repair hull', 'Recharge shields'] },
  { key: 'deploy', label: 'DEPLOY', track: 4, colour: 0x5fe08a, weapons: ['MINES', 'GRAVITY WELL', 'MINE FAN'], blurbs: ['Mines behind you', 'Pulls minerals in', '3 smaller mines'] },
];

/** Weapon cards are WEAPON_CARD + slot index (evolutions are 10 through 12). */
export const WEAPON_CARD = 20;
export const isWeaponCard = (card: number): boolean => card >= WEAPON_CARD && card < WEAPON_CARD + 2*SLOTS.length;
export const isEvolveCard = (card: number): boolean => card >= 10 && card <=12;

// Low nibble holds the original four alternatives, high nibble the new set.
// Existing ships and snapshots retain their values and packet length.
export function weaponIn(s: Pick<ShipState, 'loadout'>,slot:number):0|1|2 {
  const bits=s.loadout??0;
  return bits&(16<<slot)?2:bits&(1<<slot)?1:0;
}
export const cardSlot=(card:number)=>(card-WEAPON_CARD)%4;
export function offeredVariant(card:number,active:number):0|1|2{
  return card>=24?(active===2?1:2):(active?0:1);
}

/** Slot index whose level is this track, or -1 (shield has no slot: it grows passively). */
export function slotOfTrack(track: number): number {
  return SLOTS.findIndex((s) => s.track === track);
}

/**
 * Weapon cards by fighter (owner, 19 December 2026: "peg card drops to fighter types to give more
 * variety"): each fighter is offered only its own two alternate weapons, as [slot, weapon] pairs
 * (weapon 1 or 2 of SLOTS[slot].weapons). Picking the fighter shapes the run.
 */
export const FIGHTER_WEAPONS: Readonly<Record<number, readonly (readonly [number, 1 | 2])[]>> = {
  [SPARROW]: [[0, 1], [3, 1]], // Spread Shot, Gravity Well
  [FALCON]: [[2, 1], [2, 2]], // Repair Drones, Aegis
  [BAT]: [[1, 1], [3, 2]], // Chain Lightning, Mine Fan
  [KESTREL]: [[0, 2], [1, 2]], // Rail Lance, Torpedo
  [PUFFIN]: [[0, 1], [1, 1]], // Spread Shot, Chain Lightning
};

/**
 * The weapon cards this ship can be offered now: for each of its fighter's weapons not already in its
 * slot, the card that swaps to it; and back to the slot's first weapon from weapon 1 (cards 20+slot
 * swap 0 and 1, cards 24+slot reach weapon 2; see offeredVariant).
 */
export function weaponCardsFor(s: ShipState): number[] {
  const out: number[] = [];
  for (const [slot, want] of FIGHTER_WEAPONS[s.chassis] ?? []) {
    if (!canSwap(s, slot)) continue;
    const now = weaponIn(s, slot);
    if (now === want) { if (now === 1 && !out.includes(WEAPON_CARD + slot)) out.push(WEAPON_CARD + slot); continue; }
    const card = want === 2 ? WEAPON_CARD + slot + 4 : now === 0 ? WEAPON_CARD + slot : WEAPON_CARD + slot + 4;
    if (!out.includes(card)) out.push(card);
  }
  return out;
}

/** Whether the slot's weapon can be swapped: only fighters can change weapons. */
export function canSwap(s: ShipState, slot: number): boolean {
  return !!SLOTS[slot] && !isCapital(s.chassis);
}

export function swapWeapon(s:ShipState,slot:number,card=WEAPON_CARD+slot):void{
  const next=offeredVariant(card,weaponIn(s,slot));
  s.loadout=((s.loadout??0)&~(17<<slot))|((next===2?16:next)<<slot);
}

/**
 * One trigger pull's bullets. Twin guns: the usual single shot. Spread shot: weapons.spreadCount shots
 * fanned weapons.spreadDeg apart around it (each weaker, see primaryShotDamage).
 */
export function muzzleVolley(s: ShipState, tune: Tune, targets: readonly AssistTarget[] = []): Shot[] {
  const shot = muzzleShot(s, tune, targets);
  if(weaponIn(s,0)===2)return [{...shot,vx:shot.vx*1.55,vy:shot.vy*1.55}];
  if (weaponIn(s, 0) !== 1) return [shot];
  const w = tune.weapons, n = Math.max(1, Math.round(w.spreadCount)), speed = Math.hypot(shot.vx, shot.vy), dir = Math.atan2(shot.vy, shot.vx);
  return Array.from({ length: n }, (_, i) => {
    const a = dir + (i - (n - 1) / 2) * w.spreadDeg * Math.PI / 180;
    return { ...shot, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed };
  });
}

/** Damage factor on each primary bullet for the ship's weapon (spread bullets are weaker). */
export function primaryShotFactor(s: Pick<ShipState, 'loadout'>, tune: Tune): number {
  return weaponIn(s,0)===2?1.18:weaponIn(s, 0) === 1 ? tune.weapons.spreadDamageFactor : 1;
}
