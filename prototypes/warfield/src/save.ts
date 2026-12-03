// One versioned localStorage key (repo rule). Only the last vehicle picked is remembered.
import { VEHICLE_TYPES, type VehicleType } from '../sim/tune';

const KEY = 'warfield:save:v1';

export function loadChoice(): VehicleType {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}').choice;
    return VEHICLE_TYPES.includes(v) ? v : 'tank';
  } catch {
    return 'tank';
  }
}

export function saveChoice(choice: VehicleType) {
  try { localStorage.setItem(KEY, JSON.stringify({ choice })); } catch { /* storage unavailable: nothing to keep */ }
}
