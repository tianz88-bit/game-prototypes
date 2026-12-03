// One versioned localStorage key (repo rule). Only the last vehicle picked is remembered.
import { VEHICLE_TYPES, type VehicleType } from '../sim/tune';

import { newCampaign, parseCampaign, type Campaign } from '../sim/campaign';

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
