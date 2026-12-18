// The planets in the menu. Names are placeholders until the owner names them.
// bots: AI pilots while real players are there. clan: the clan whose home this is (0: none).
// Owner, 15 November 2026 (Clan planets v0): Planet A is lawless (bots hunt you), Planet B is the
// farming satellite (players only), and each demo clan has a home planet.
export const PLANETS = [
  { id: 'alpha', label: 'Lawless A', colour: 0x2a3d66, bots: true, clan: 0 },
  { id: 'beta', label: 'Satellite B', colour: 0x4a2a55, bots: false, clan: 0 },
  { id: 'crimson', label: 'Crimson Home', colour: 0x7a2a34, bots: false, clan: 1 },
  { id: 'azure', label: 'Azure Home', colour: 0x24507a, bots: false, clan: 2 },
  // Siege v0 (owner, 16 November 2026): Azure defends a base here, Crimson attacks.
  { id: 'warzone', label: 'Warzone', colour: 0x6a3a1c, bots: false, clan: 2 },
  // Arena (owner, 29 November 2026): 5v5 team deathmatch. A lobby, then a fresh room per match.
  { id: 'arena', label: 'Arena', colour: 0x4a2e66, bots: false, clan: 0 },
  // Space Tavern (owner, 18 December 2026): a no-combat social station with text chat.
  { id: 'tavern', label: 'Space Tavern', colour: 0x5a4220, bots: false, clan: 0 },
] as const;

/** Siege v0 (owner, 16 November 2026): the Warzone planet, a clan base defended by Azure (clan 2). */
export const WARZONE = PLANETS[4];
export const isWarPlanet = (planet: string): boolean => planet === WARZONE.id;
/** Arena (owner, 29 November 2026): team deathmatch; reached through its lobby, never joined directly. */
export const ARENA = 'arena';
export const isArenaPlanet = (planet: string): boolean => planet === ARENA;
/** Space Tavern (owner, 18 December 2026): no firing, no damage, no rocks, no lockdown. */
export const TAVERN = 'tavern';
export const isTavern = (planet: string): boolean => planet === TAVERN;
/** Text chat (owner, 18 December 2026) works in the Tavern and on the clan home planets. */
export const chatPlanet = (planet: string): boolean => isTavern(planet) || PLANETS.some((p) => p.id === planet && p.clan !== 0 && p.id !== 'warzone');
/** Sides fight (allies, friendly fire off): the Warzone and the Arena. */
export const isTeamPlanet = (planet: string): boolean => isWarPlanet(planet) || isArenaPlanet(planet);

/**
 * Tutorial planet (owner, 16 November 2026): single player, runs entirely in the browser (a local
 * room, src/tutorial). Reached from the menu only; the server never serves it.
 */
export const TUTORIAL = 'tutorial';

export type PlanetId = (typeof PLANETS)[number]['id'] | typeof TUTORIAL;

export function isPlanetId(v: string | null | undefined): v is PlanetId {
  return PLANETS.some((p) => p.id === v);
}

/** The two demo clans (owner: pick one in the menu; no creation or invites yet). */
export const CLANS = [
  { id: 1, name: 'Crimson', colour: 0xe0566a },
  { id: 2, name: 'Azure', colour: 0x5aa8ff },
] as const;

export const clanName = (id: number): string => CLANS.find((c) => c.id === id)?.name ?? '';
export const planetClan = (planet: string): number => PLANETS.find((p) => p.id === planet)?.clan ?? 0;
export const isClanId = (n: number): boolean => CLANS.some((c) => c.id === n);
