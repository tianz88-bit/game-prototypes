// One versioned localStorage key (repo rule). Only the last vehicle picked is remembered.
import { VEHICLE_TYPES, type VehicleType } from '../sim/tune';

import { newCampaign, parseCampaign, type Campaign } from '../sim/campaign';
import { parseProgress, type ProgressState } from './progress';
import { COMMANDER_COUNT } from '../sim/commanders';

const KEY = 'warfield:save:v1';

function read(): Record<string, unknown> {
  try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; }
}
function write(patch: Record<string, unknown>) {
  try { localStorage.setItem(KEY, JSON.stringify({ ...read(), ...patch })); } catch { /* storage unavailable: nothing to keep */ }
}

/** The offline war's own campaign (the online one lives on the server). */
export function loadOfflineCampaign(): Campaign {
  const c = read().campaign;
  return c ? parseCampaign(c) : newCampaign();
}

export function saveOfflineCampaign(c: Campaign) {
  write({ campaign: c });
}

export function loadChoice(): VehicleType {
  const v = read().choice as VehicleType;
  return VEHICLE_TYPES.includes(v) ? v : 'tank';
}

export function saveChoice(choice: VehicleType) {
  write({ choice });
}

export interface Settings { sound: boolean; quality: 'high' | 'low' }

/** Sound defaults on; graphics default to low on touch-first devices (phones), high elsewhere. */
export function loadSettings(): Settings {
  const r = read();
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return {
    sound: r.sound !== false,
    quality: r.quality === 'high' || r.quality === 'low' ? r.quality : coarse ? 'low' : 'high',
  };
}

export function saveSettings(s: Settings) {
  write({ sound: s.sound, quality: s.quality });
}

export function loadProgress(): ProgressState {
  return parseProgress(read().progress);
}

export function saveProgress(p: ProgressState) {
  write({ progress: p });
}

/** The commander picked (free pick, BRIEF.md v6), 0..7. */
export function loadCommander(): number {
  const k = Number(read().commander);
  return Number.isInteger(k) && k >= 0 && k < COMMANDER_COUNT ? k : 0;
}

export function saveCommander(k: number) {
  write({ commander: k });
}

/** Whether the controls hint has been shown once (it shows in the first game only). */
export function loadHinted(): boolean {
  return read().hinted === true;
}

export function saveHinted() {
  write({ hinted: true });
}
