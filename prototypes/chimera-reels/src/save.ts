// Run persistence (repo rule: one versioned localStorage key holding one
// JSON blob, saved on every state change). Saved at safe points only: the
// prefight, result, loot and level-up screens. Rewards are settled before the
// result screen shows, so reopening there (or on loot or level-up) shows the
// same choices and cannot pay twice. Leaving mid-fight resumes at that
// floor's prefight with the gold from before the entry bet.
import type { MonsterSpec, PartId, TileId } from './sim/content';
import { newRun, type Run, type Screen } from './sim/run';
import type { Rng } from './sim/rng';

const KEY = 'chimera-reels:save:v1';
const SAFE: Screen[] = ['prefight', 'result', 'loot', 'levelup'];

interface SavedRun {
  screen: Screen;
  monster: MonsterSpec;
  gold: number;
  floor: number;
  level: number;
  streak: number;
  enemy: MonsterSpec | null;
  offers: TileId[];
  drop: PartId | null;
  /** Outcome shown on the result screen (saved since the result screen became a safe point). */
  last?: Run['last'];
}

interface SaveBlob {
  best: number;
  run: SavedRun | null;
  /** Auto-attack setting (on unless the player turned it off). */
  auto?: boolean;
  /** The first-fight Auto hint has been dismissed. */
  hintDone?: boolean;
  /** Reduced motion (no shake, flashing or camera punch). Unset: follow the OS setting. */
  reducedMotion?: boolean;
}

function read(): SaveBlob {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { best: 0, run: null };
    const b = JSON.parse(raw) as SaveBlob;
    const auto = typeof b.auto === 'boolean' ? b.auto : undefined;
    const hintDone = b.hintDone === true ? true : undefined;
    const reducedMotion = typeof b.reducedMotion === 'boolean' ? b.reducedMotion : undefined;
    return { best: Number(b.best) || 0, run: b.run && b.run.monster && SAFE.includes(b.run.screen) ? b.run : null, auto, hintDone, reducedMotion };
  } catch {
    return { best: 0, run: null };
  }
}

function write(b: SaveBlob) {
  if (b.auto === undefined) b.auto = autoSetting;
  const prev = settings();
  if (b.hintDone === undefined) b.hintDone = prev.hintDone;
  if (b.reducedMotion === undefined) b.reducedMotion = prev.reducedMotion;
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    // Storage blocked (private mode): play continues without saving.
  }
}

let autoSetting = read().auto;
let cachedSettings: { hintDone?: boolean; reducedMotion?: boolean } | null = null;
function settings() {
  if (!cachedSettings) {
    const b = read();
    cachedSettings = { hintDone: b.hintDone, reducedMotion: b.reducedMotion };
  }
  return cachedSettings;
}

/** Whether the first-fight Auto hint was already dismissed. */
export function savedHintDone(): boolean {
  return settings().hintDone === true;
}

export function saveHintDone() {
  settings().hintDone = true;
  write(read());
}

/** Reduced motion: the saved choice, else the OS preference. */
export function savedReducedMotion(): boolean {
  const s = settings().reducedMotion;
  if (typeof s === 'boolean') return s;
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
}

export function saveReducedMotion(on: boolean) {
  settings().reducedMotion = on;
  write(read());
}

/** Auto-attack setting (on by default). */
export function savedAuto(): boolean {
  return autoSetting ?? true;
}

export function saveAuto(on: boolean) {
  autoSetting = on;
  write({ ...read(), auto: on });
}

export function hasSavedRun(): boolean {
  return read().run !== null;
}

export function savedBest(): number {
  return read().best;
}

/** Save the run if it is at a safe point; always keep the best streak. */
export function saveRun(run: Run) {
  const prev = read();
  const best = Math.max(prev.best, run.bestStreak);
  if (run.screen === 'gameover') return write({ best, run: null });
  if (!SAFE.includes(run.screen) || !run.monster) return write({ best, run: prev.run });
  write({
    best,
    run: {
      screen: run.screen, monster: run.monster, gold: run.gold, floor: run.floor, level: run.level,
      streak: run.streak, enemy: run.enemy, offers: run.offers, drop: run.drop, last: run.last,
    },
  });
}

export function clearRun() {
  write({ best: read().best, run: null });
}

/** Rebuild a Run from the save, or a fresh one if there is nothing to continue. */
export function loadRun(rng: Rng): Run {
  const b = read();
  const run = newRun(rng);
  run.bestStreak = b.best;
  if (!b.run) return run;
  Object.assign(run, {
    screen: b.run.screen, monster: b.run.monster, gold: b.run.gold, floor: b.run.floor, level: b.run.level,
    streak: b.run.streak, enemy: b.run.enemy, offers: b.run.offers ?? [], drop: b.run.drop ?? null, last: b.run.last ?? null,
  });
  // A result save without its outcome (should not happen) falls back to the prefight.
  if (run.screen === 'result' && !run.last) run.screen = 'prefight';
  return run;
}
