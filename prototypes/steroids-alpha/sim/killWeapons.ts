// Kill feed weapons (owner, 17 December 2026: "who killed who with what"). The server sends one with
// each death (sim/world.ts DeathEvent.by); older servers send none and the client shows a gun or a rock.

export const KILL_WEAPONS = ['gun', 'missile', 'mine', 'chain', 'ram', 'rock', 'turret'] as const;
export type KillWeapon = (typeof KILL_WEAPONS)[number];
