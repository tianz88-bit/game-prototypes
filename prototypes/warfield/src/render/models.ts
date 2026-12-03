// Low-poly toy-army models for the four vehicles and the creep soldier, built from chamfered
// primitives in code. Each vehicle is a few merged, vertex-coloured pieces (hull, turret, rotor)
// so a vehicle costs a handful of draw calls whatever its detail. Local frame: +x forward, y up.
import * as THREE from 'three';
import type { Side } from '../../sim/map';
import { stats, type VehicleType } from '../../sim/tune';
import { ball, cbox, cyl, mergeParts, tubeX, wheelZ, type Part } from './toon';

export const TEAM: Record<Side, { body: string; accent: string; light: string }> = {
  1: { body: '#4f86d9', accent: '#2f5aa0', light: '#a9c8f2' },
  2: { body: '#d9573f', accent: '#97321f', light: '#f2b2a0' },
};
const METAL = '#3b4048';
const TRACK = '#2a2d33';
const WHEEL = '#4a4f57';
const SAND = '#d9cfb6';
const GLASS = '#a8dcff';

export interface VehicleModel {
  hull: THREE.BufferGeometry;
  turret: THREE.BufferGeometry;
  /** Turret mount height (on the hull, or the heli's chin). */
  turretY: number;
  /** Muzzle position on the turret (local x, y). */
  muzzle: [number, number];
  /** Spinning part: heli rotor or AA radar. */
  spin: THREE.BufferGeometry | null;
  spinAt: [number, number, number];
  /** Flight height of the body (heli only). */
  lift: number;
}

const cache = new Map<string, VehicleModel>();

export function vehicleModel(type: VehicleType, side: Side): VehicleModel {
  const key = `${type}${side}`;
  let m = cache.get(key);
  if (!m) { m = build(type, TEAM[side]); cache.set(key, m); }
  return m;
}

function tracks(len: number, z: number, wheels: number): Part[] {
  const out: Part[] = [];
  for (const s of [-1, 1]) {
    out.push({ g: cbox(len, 1.05, 1.0, 0.35), c: TRACK, p: [0, 0.55, s * z] });
    for (let i = 0; i < wheels; i++) {
      const x = -len / 2 + 0.7 + (i * (len - 1.4)) / (wheels - 1);
      out.push({ g: wheelZ(0.36, 1.06), c: WHEEL, p: [x, 0.5, s * z] });
    }
  }
  return out;
}

function build(type: VehicleType, t: { body: string; accent: string; light: string }): VehicleModel {
  if (type === 'tank') {
    return {
      hull: mergeParts([
        ...tracks(5.8, 1.45, 5),
        { g: cbox(5.0, 0.75, 2.6, 0.25), c: t.body, p: [-0.1, 1.25, 0] },
        { g: cbox(1.3, 0.5, 2.5, 0.18), c: t.accent, p: [2.35, 1.1, 0], r: [0, 0, -0.42] },
        { g: cbox(0.9, 0.35, 2.3, 0.1), c: t.accent, p: [-2.45, 1.45, 0] },
        { g: cbox(1.2, 0.18, 0.95, 0.06), c: t.accent, p: [-1.7, 1.66, 0.75] },
      ]),
      turret: mergeParts([
        { g: cbox(2.7, 0.85, 2.25, 0.35), c: t.body, p: [-0.15, 0.42, 0] },
        { g: cbox(0.7, 0.62, 1.0, 0.15), c: t.accent, p: [1.3, 0.4, 0] },
        { g: tubeX(0.16, 3.4), c: METAL, p: [3.2, 0.42, 0] },
        { g: tubeX(0.25, 0.55), c: METAL, p: [4.75, 0.42, 0] },
        { g: cyl(0.42, 0.42, 0.18, 10), c: SAND, p: [-0.5, 0.94, -0.45] },
        { g: tubeX(0.06, 0.9), c: METAL, p: [-0.1, 1.08, -0.45] },
        { g: cbox(0.8, 0.5, 1.9, 0.12), c: t.accent, p: [-1.65, 0.38, 0] },
      ]),
      turretY: 1.62, muzzle: [5.0, 0.42], spin: null, spinAt: [0, 0, 0], lift: 0,
    };
  }
  if (type === 'apc') {
    const wheels: Part[] = [];
    for (const x of [-1.9, -0.65, 0.65, 1.9]) for (const s of [-1, 1]) wheels.push({ g: wheelZ(0.58, 0.55, 12), c: TRACK, p: [x, 0.58, s * 1.3] }, { g: wheelZ(0.26, 0.58, 8), c: WHEEL, p: [x, 0.58, s * 1.32] });
    return {
      hull: mergeParts([
        ...wheels,
        { g: cbox(5.6, 1.25, 2.4, 0.3), c: t.body, p: [-0.15, 1.45, 0] },
        { g: cbox(1.3, 0.85, 2.3, 0.22), c: t.body, p: [2.45, 1.25, 0], r: [0, 0, -0.5] },
        { g: cbox(1.0, 0.12, 2.0, 0.04), c: t.accent, p: [-1.6, 2.12, 0] },
        { g: cbox(0.5, 0.35, 0.5, 0.08), c: SAND, p: [-2.4, 2.2, -0.75] },
        { g: cbox(0.5, 0.35, 0.5, 0.08), c: SAND, p: [-2.4, 2.2, 0.75] },
      ]),
      turret: mergeParts([
        { g: cbox(1.6, 0.6, 1.4, 0.22), c: t.accent, p: [0.1, 0.3, 0] },
        { g: tubeX(0.1, 2.3), c: METAL, p: [1.95, 0.32, 0] },
        { g: tubeX(0.16, 0.5), c: METAL, p: [3.05, 0.32, 0] },
        { g: cbox(0.4, 0.4, 0.3, 0.08), c: METAL, p: [-0.3, 0.45, 0.8] },
      ]),
      turretY: 2.08, muzzle: [3.3, 0.32], spin: null, spinAt: [0, 0, 0], lift: 0,
    };
  }
  if (type === 'aa') {
    const barrels: Part[] = [];
    for (const z of [-0.62, 0.62]) barrels.push({ g: tubeX(0.11, 2.6), c: METAL, p: [1.35, 1.3, z], r: [0, 0, 0.55] }, { g: tubeX(0.17, 0.45), c: METAL, p: [2.35, 1.95, z], r: [0, 0, 0.55] });
    return {
      hull: mergeParts([
        ...tracks(5.4, 1.35, 4),
        { g: cbox(4.7, 0.8, 2.5, 0.25), c: t.body, p: [0, 1.25, 0] },
        { g: cbox(1.1, 0.45, 2.4, 0.15), c: t.accent, p: [2.15, 1.1, 0], r: [0, 0, -0.4] },
      ]),
      turret: mergeParts([
        { g: cbox(2.0, 1.2, 2.1, 0.3), c: t.body, p: [0, 0.6, 0] },
        { g: cbox(0.9, 0.7, 0.5, 0.12), c: t.accent, p: [0.5, 1.0, -1.05] },
        { g: cbox(0.9, 0.7, 0.5, 0.12), c: t.accent, p: [0.5, 1.0, 1.05] },
        { g: cyl(0.12, 0.12, 0.8, 6), c: METAL, p: [-0.75, 1.55, 0] },
        ...barrels,
      ]),
      turretY: 1.65, muzzle: [2.7, 2.1],
      spin: mergeParts([{ g: cbox(0.18, 0.9, 1.6, 0.06), c: SAND, p: [0, 0, 0], r: [0, 0, -0.25] }]),
      spinAt: [-0.75, 2.05, 0], lift: 0,
    };
  }
  // Attack helicopter: the hull is the airframe at flight height; the rotor spins on top.
  const alt = stats('heli').altitude ?? 14;
  return {
    hull: mergeParts([
      { g: ball(1.0, 12, 8), c: t.body, p: [0.4, alt, 0], s: [2.3, 1.0, 1.0] },
      { g: ball(0.75, 10, 7), c: GLASS, p: [1.75, alt + 0.35, 0], s: [1.1, 0.8, 0.7] },
      { g: tubeX(0.32, 4.4, 8), c: t.body, p: [-3.3, alt + 0.25, 0] },
      { g: cbox(1.2, 1.4, 0.18, 0.08), c: t.accent, p: [-5.35, alt + 0.8, 0], r: [0, 0, 0.3] },
      { g: cbox(0.5, 0.12, 2.0, 0.04), c: t.accent, p: [-5.3, alt + 0.3, 0] },
      { g: cbox(1.1, 0.16, 3.6, 0.06), c: t.accent, p: [0.1, alt - 0.1, 0] },
      { g: tubeX(0.26, 1.3), c: METAL, p: [0.2, alt - 0.35, -1.65] },
      { g: tubeX(0.26, 1.3), c: METAL, p: [0.2, alt - 0.35, 1.65] },
      { g: tubeX(0.08, 3.4, 6), c: METAL, p: [0.3, alt - 1.15, -0.8] },
      { g: tubeX(0.08, 3.4, 6), c: METAL, p: [0.3, alt - 1.15, 0.8] },
      { g: cyl(0.25, 0.3, 0.6, 8), c: METAL, p: [0.3, alt + 1.0, 0] },
    ]),
    turret: mergeParts([
      { g: ball(0.3, 8, 6), c: METAL, p: [0, 0, 0] },
      { g: tubeX(0.07, 1.2, 6), c: METAL, p: [0.65, -0.05, 0] },
    ]),
    turretY: alt - 0.75, muzzle: [1.25, -0.05],
    spin: mergeParts([
      { g: cbox(10.5, 0.1, 0.55, 0.04), c: TRACK, p: [0, 0, 0] },
      { g: cbox(0.55, 0.1, 10.5, 0.04), c: TRACK, p: [0, 0, 0] },
    ]),
    spinAt: [0.3, alt + 1.35, 0], lift: alt,
  };
}

/** The creep soldier: chunky toy-soldier proportions so it reads from the top-down camera. White
 *  parts take the team colour from the instance colour; dark parts stay dark. */
export function creepModel(): THREE.BufferGeometry {
  return mergeParts([
    { g: cbox(0.42, 0.75, 0.62, 0.1), c: '#4a4a4a', p: [0, 0.38, 0] },
    { g: cbox(0.55, 0.78, 0.86, 0.14), c: '#ffffff', p: [0, 1.12, 0] },
    { g: cbox(0.36, 0.5, 0.6, 0.1), c: '#8a8a8a', p: [-0.38, 1.18, 0] },
    { g: ball(0.34, 10, 7), c: '#ffffff', p: [0.02, 1.72, 0], s: [1, 0.8, 1] },
    { g: cbox(1.05, 0.14, 0.14, 0.03), c: '#2a2a2a', p: [0.45, 1.25, 0.3] },
  ]);
}
