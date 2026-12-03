import raw from '../tune.json';

export type Tune = typeof raw;
export type VehicleType = keyof Tune['vehicles'];
export type VehicleStats = Tune['vehicles']['tank'] & { altitude?: number; proximity?: number };
export const VEHICLE_TYPES: VehicleType[] = ['tank', 'apc', 'heli', 'aa'];
export const VEHICLE_NAMES: Record<VehicleType, string> = { tank: 'Tank', apc: 'APC', heli: 'Attack heli', aa: 'Mobile AA' };

/**
 * Live, mutable copy of tune.json. The debug panel edits it in place; the sim reads it every tick.
 * Online, the server's copy is the one that counts.
 */
export const TUNE: Tune = JSON.parse(JSON.stringify(raw));

export function stats(type: VehicleType): VehicleStats {
  return TUNE.vehicles[type] as VehicleStats;
}
