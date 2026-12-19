import type { Look } from '../sim/unlocks';
// The one saved blob for this prototype (repo rule: one versioned localStorage key). Every write
// merges, so the steering choice and the pilot name never overwrite each other.
const SAVE_KEY = 'steroids-alpha:save:v1';

export interface Save {
  disabledEvolutions?: string[];
  /** Legacy single-build preference. */
  evolution?:0|1;
  /** One-time contextual gameplay hints already displayed. */
  tipsSeen?: string[];
  steer?: 'marker' | 'craft';
  mobileSteer?: 'marker' | 'craft';
  musicVolume?: number;
  sfxVolume?: number;
  musicMuted?: boolean;
  sfxMuted?: boolean;
  /** Master mute, also toggled with M in flight. */
  muted?: boolean;
  /** The "what's new" card last shown (owner, 6 December 2026): shown once per update. */
  newsSeen?: string;
  /** Tutorial lessons finished (indexes 0-4), ticked in the lesson list (owner, 6 December 2026). */
  lessonsDone?: number[];
  /** Phone FIRE button (owner, 6 December 2026): hold (default), toggle on/off, or auto when aim help has a target. */
  fireMode?: 'hold' | 'toggle' | 'auto';
  /** Gamepad layout in flight (owner, 17 December 2026): tank (default), racing or twin. */
  padLayout?: 'direct' | 'tank' | 'racing' | 'twin';
  /** PC key hints in the bottom-left corner during flight (default on). */
  keyHints?: boolean;
  /** Objective tags during flight (owner, 17 December 2026): what to do on this planet or mode. Default on. */
  objectiveTags?: boolean;
  /** Level-up cards this browser has picked, so the first few get a nudge (owner, 19 December 2026). */
  levelPicks?: number;
  /** Text chat in the Space Tavern and on clan home planets (owner, 18 December 2026). Default on. */
  chat?: boolean;
  /** Pilot names whose chat lines are hidden here (mute is per browser). */
  mutedPilots?: string[];
  name?: string;
  /** Stand-in name for a pilot who never typed one, made once so it stays the same across respawns. */
  autoName?: string;
  /**
   * Bank account (BRIEF.md Bank and unlocks): the secret the server checks and the recovery code to
   * show the player. Losing both this storage and the code loses the account.
   */
  account?: { secret: string; recovery: string };
  /** Cosmetics equipped (unlock id per slot); the server only shows what the account owns. */
  look?: Look;
  /** Demo clan chosen in the menu (Clan planets v0): 1 or 2. Absent until the player picks. */
  clan?: number;
  /** Recent runs, newest first (at most 10), for the Run history unlock. Always recorded. */
  runs?: RunRecord[];
}

export interface RunRecord {
  /** When the run ended (ms since 1970). */
  at: number;
  planet: string;
  outcome: 'extracted' | 'destroyed';
  salvage: number;
  kills: number;
  seconds: number;
  /** Level reached and best leaderboard place (added 13 December 2026; older runs lack them). */
  level?: number;
  rank?: number;
}

/** Add a finished run to the history (kept to the newest 10). */
export function recordRun(run: RunRecord): void {
  writeSave({ runs: [run, ...(loadSave().runs ?? [])].slice(0, 10) });
}

export function loadSave(): Save {
  try {
    const v = JSON.parse(localStorage.getItem(SAVE_KEY) ?? '{}') as Save;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

export function writeSave(patch: Save): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({ ...loadSave(), ...patch }));
  } catch {
    // Private mode or blocked storage: it just lasts for this visit.
  }
}

/**
 * The name to fly under: the typed one, else this browser's one stand-in. The server's fallback was
 * "Pilot <join id>", which counted up on every respawn (owner bug report, 10 December 2026).
 */
export function pilotName(): string {
  const save = loadSave(), typed = (save.name ?? '').trim();
  if (typed) return typed;
  if (save.autoName) return save.autoName;
  const autoName = `Pilot ${1000 + Math.floor(Math.random() * 9000)}`;
  writeSave({ autoName });
  // Storage can be blocked: then keep it for this page at least.
  fallbackName ??= autoName;
  return loadSave().autoName ?? fallbackName;
}
let fallbackName: string | undefined;
