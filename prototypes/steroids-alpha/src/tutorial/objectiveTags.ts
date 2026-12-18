// Objective tags (owner, 17 December 2026): one short line during flight saying what to do on this
// planet or in this mode right now. On by default; Settings > Controls turns them off. Display only:
// nothing here reads input or changes a rule. Pure, so the test script can check every mode.
import { clanName, isArenaPlanet, isWarPlanet, planetClan, TUTORIAL } from '../../sim/planets';

export interface ObjectiveInput {
  planet: string;
  /** The pilot's clan (0: none). */
  clan: number;
  /** Minerals carried, fuel carried, warp lock seconds left, warping now, docked on a pad. */
  minerals: number;
  fuel: number;
  lockdown: number;
  warping: boolean;
  docked: boolean;
  siege?: { phase: string; turrets: number[]; broken: boolean } | null;
  arena?: { phase: string } | null;
}

export interface ObjectiveTag {
  /** Mode name, drawn in the accent colour. */
  mode: string;
  /** What to do now. */
  goal: string;
  /** The same goal for narrow screens. */
  short: string;
}

export function objectiveTag(o: ObjectiveInput): ObjectiveTag | null {
  if (o.planet === TUTORIAL) return null; // the lesson guide already says what to do
  if (o.planet === 'tavern') return { mode: 'SPACE TAVERN', goal: 'No weapons here. Chat with pilots: Enter or CHAT', short: 'No weapons · CHAT to talk' };
  if (isArenaPlanet(o.planet)) {
    const phase = o.arena?.phase;
    if (phase === 'over' || phase === 'closed') return null;
    if (phase === 'waiting' || phase === 'countdown') return { mode: 'ARENA', goal: 'Team deathmatch starts soon. Most kills wins', short: 'Most kills wins' };
    return { mode: 'ARENA', goal: 'Get kills for your team. Most kills at the end wins', short: 'Most kills wins' };
  }
  if (isWarPlanet(o.planet)) {
    const s = o.siege;
    if (!s || s.phase === 'over') return null;
    const defend = o.clan === planetClan(o.planet), towers = s.turrets.filter((hp) => hp > 0).length;
    const mode = defend ? 'DEFEND' : 'ATTACK';
    if (s.phase === 'peace' || s.phase === 'countdown') {
      return defend
        ? { mode, goal: 'Get ready to guard the towers and the Nexus', short: 'Guard the Nexus' }
        : { mode, goal: 'Get ready: towers first, then the shield, then the Nexus', short: 'Towers, shield, Nexus' };
    }
    if (defend) {
      if (s.broken) return { mode, goal: 'The shield is down. Keep the Nexus alive', short: 'Save the Nexus' };
      return { mode, goal: `Keep the towers up (${towers} left) and hold until time runs out`, short: `Hold · ${towers} towers` };
    }
    if (towers > 0 && !s.broken) return { mode, goal: `Destroy the towers (${towers} left) to stop the shield healing`, short: `Towers · ${towers} left` };
    if (!s.broken) return { mode, goal: 'Break the shield over the Nexus', short: 'Break the shield' };
    return { mode, goal: 'The shield is down. Destroy the Nexus', short: 'Destroy the Nexus' };
  }
  const home = planetClan(o.planet);
  if (home) {
    const owner = clanName(home).toUpperCase();
    if (o.clan !== home) return { mode: `${owner} TERRITORY`, goal: 'Their turrets fire on sight. Warp out when you are done', short: 'Turrets fire on sight' };
    if (o.docked) return { mode: 'HOME', goal: 'Docked: repairing and unloading fuel', short: 'Docked' };
    if (o.fuel > 0) return { mode: 'HOME', goal: `Dock on a pad to unload ${Math.floor(o.fuel)} fuel into the Nexus`, short: `Dock: ${Math.floor(o.fuel)} fuel` };
    return { mode: 'HOME', goal: 'Mine rocks for fuel, then dock on a pad', short: 'Mine fuel, dock' };
  }
  const mode = o.planet === 'alpha' ? 'LAWLESS' : 'SATELLITE';
  if (o.warping) return { mode, goal: 'Warping out. Stay alive to bank your haul', short: 'Warping out' };
  if (o.minerals > 0 && o.lockdown <= 0) return { mode, goal: `Warp out to bank ${Math.floor(o.minerals)} minerals, or keep mining`, short: `Warp to bank ${Math.floor(o.minerals)}` };
  return o.planet === 'alpha'
    ? { mode, goal: 'Mine rocks and fight the bots, then warp out to bank', short: 'Mine, fight, warp out' }
    : { mode, goal: 'Players only. Mine and fight, then warp out to bank', short: 'Mine, fight, warp out' };
}
