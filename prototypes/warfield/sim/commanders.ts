// Commanders (BRIEF.md v6): 8 named operators, free pick, on both sides. A commander rides with the
// player into any vehicle and brings one active ability (on a cooldown) and one passive. Numbers
// live in tune.json `commanders`; this file holds who they are and the rules that need no World
// internals (passive stat changes, when bots use their ability).
import { TUNE, perkStats, type VehicleStats, type VehicleType } from './tune';

export const COMMANDER_KEYS = ['blitz', 'wrench', 'lifeline', 'ghost', 'flak', 'breaker', 'rush', 'ace'] as const;
export type CommanderKey = (typeof COMMANDER_KEYS)[number];
export const COMMANDER_COUNT = COMMANDER_KEYS.length;

export interface CommanderDef {
  key: CommanderKey;
  name: string;
  role: string;
  active: string;
  activeText: string;
  passive: string;
  /** Placeholder portrait colour (portraits are 2D art chosen later). */
  color: string;
}

export const COMMANDERS: CommanderDef[] = [
  { key: 'blitz', name: 'Blitz', role: 'Assault', active: 'Overdrive', activeText: 'brief speed and damage boost', passive: '+damage', color: '#e0823a' },
  { key: 'wrench', name: 'Wrench', role: 'Engineer', active: 'Field repair', activeText: 'restore vehicle armour', passive: 'slow self-repair', color: '#5fae5a' },
  { key: 'lifeline', name: 'Lifeline', role: 'Support', active: 'Resupply', activeText: 'instant reload, then fast reloads', passive: 'nearby troops capture faster', color: '#e2c64a' },
  { key: 'ghost', name: 'Ghost', role: 'Recon', active: 'Spotting pulse', activeText: 'reveal enemies around you', passive: 'longer vision range', color: '#8a8fd8' },
  { key: 'flak', name: 'Flak', role: 'Anti-air', active: 'Lock-on burst', activeText: 'shots home on aircraft, faster fire', passive: '+damage vs air', color: '#4fb6c9' },
  { key: 'breaker', name: 'Breaker', role: 'Demolition', active: 'Breaching charge', activeText: 'shots wreck buildings', passive: '+damage to buildings', color: '#c4584a' },
  { key: 'rush', name: 'Rush', role: 'Vanguard', active: 'Ram shield', activeText: 'brief invulnerability, ram damage', passive: '+speed', color: '#d65f9c' },
  { key: 'ace', name: 'Ace', role: 'Pilot', active: 'Flares', activeText: 'break missile locks, dodge flak', passive: 'better air handling', color: '#9fd0f0' },
];

export const commanderKey = (i: number): CommanderKey => COMMANDER_KEYS[i] ?? 'blitz';
/** Commanders allowed in Team Deathmatch, by index: the ones that matter tank against tank
 *  (owner, 10 Dec 2026: Blitz, Wrench, Rush, Ghost; no air, building or capture specialists). */
export const TDM_COMMANDERS = (['blitz', 'wrench', 'rush', 'ghost'] as CommanderKey[]).map((k) => COMMANDER_KEYS.indexOf(k));

/** Cooldown and active duration (s) of a commander's ability (0 duration = instant). */
export function abilityTimes(cmd: number): { cooldown: number; duration: number } {
  const c = TUNE.commanders[commanderKey(cmd)] as { cooldownSec: number; durationSec?: number };
  return { cooldown: c.cooldownSec, duration: c.durationSec ?? 0 };
}

/** A vehicle's stats with its perk and its commander's passive applied. */
export function loadoutStats(type: VehicleType, perk: number, cmd: number): VehicleStats {
  const st = { ...perkStats(type, perk) };
  const C = TUNE.commanders;
  switch (commanderKey(cmd)) {
    case 'blitz': st.damage *= C.blitz.passiveDamage; break;
    case 'rush': st.speed *= C.rush.passiveSpeed; break;
    case 'ace':
      if (type === 'heli') { st.speed *= C.ace.passiveHandling; st.accel *= C.ace.passiveHandling; st.turnRate *= C.ace.passiveHandling; }
      break;
    default: break;
  }
  return st;
}

/** How far a vehicle sees for the minimap (Ghost sees further). */
export function visionRange(cmd: number): number {
  const C = TUNE.commanders;
  return C.visionRange * (commanderKey(cmd) === 'ghost' ? C.ghost.passiveVision : 1);
}
