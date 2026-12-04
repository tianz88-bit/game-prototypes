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

/** Model for a vehicle in its team colours; `skin` picks the shape (0 standard, 1 and 2 the
 *  alternates unlocked by progression). Shapes are looks only: the sim body is the same. */
export function vehicleModel(type: VehicleType, side: Side, skin = 0): VehicleModel {
  const key = `${type}${side}:${skin}`;
  let m = cache.get(key);
  if (!m) {
    const t = TEAM[side];
    m = (skin === 1 ? buildAlt1(type, t) : skin === 2 ? buildAlt2(type, t) : null) ?? build(type, t);
    cache.set(key, m);
  }
  return m;
}

type Colours = { body: string; accent: string; light: string };

/** Skin 1: Bulwark tank, Tracked IFV, Viper heli, Quad Gun AA. */
function buildAlt1(type: VehicleType, t: Colours): VehicleModel {
  if (type === 'tank') {
    // Bulwark: squat and wide, armour skirts over the tracks, a boxy turret and a short thick gun.
    return {
      hull: mergeParts([
        ...tracks(5.6, 1.5, 5),
        { g: cbox(5.4, 0.7, 0.35, 0.1), c: t.accent, p: [0, 1.0, -1.95] },
        { g: cbox(5.4, 0.7, 0.35, 0.1), c: t.accent, p: [0, 1.0, 1.95] },
        { g: cbox(5.0, 0.8, 3.0, 0.2), c: t.body, p: [-0.1, 1.3, 0] },
        { g: cbox(1.1, 0.55, 2.9, 0.15), c: t.accent, p: [2.4, 1.15, 0], r: [0, 0, -0.5] },
        { g: cbox(0.8, 0.5, 2.6, 0.1), c: METAL, p: [-2.5, 1.5, 0] },
      ]),
      turret: mergeParts([
        { g: cbox(2.9, 1.0, 2.7, 0.15), c: t.body, p: [-0.3, 0.5, 0] },
        { g: cbox(1.2, 0.8, 2.3, 0.12), c: t.accent, p: [-2.1, 0.45, 0] },
        { g: tubeX(0.24, 2.4), c: METAL, p: [2.3, 0.5, 0] },
        { g: cbox(0.5, 0.5, 0.7, 0.08), c: METAL, p: [3.6, 0.5, 0] },
        { g: cbox(0.6, 0.35, 0.6, 0.1), c: t.light, p: [-0.6, 1.15, 0.6] },
      ]),
      turretY: 1.7, muzzle: [3.85, 0.5], spin: null, spinAt: [0, 0, 0], lift: 0,
    };
  }
  if (type === 'apc') {
    // Tracked IFV: tracks, an angular hull and a turret with a missile box.
    return {
      hull: mergeParts([
        ...tracks(5.6, 1.3, 5),
        { g: cbox(5.6, 1.0, 2.5, 0.15), c: t.body, p: [-0.1, 1.45, 0] },
        { g: cbox(1.4, 0.8, 2.4, 0.12), c: t.body, p: [2.45, 1.3, 0], r: [0, 0, -0.6] },
        { g: cbox(1.4, 0.14, 2.2, 0.04), c: t.accent, p: [-1.8, 2.0, 0] },
      ]),
      turret: mergeParts([
        { g: cbox(1.9, 0.7, 1.7, 0.12), c: t.accent, p: [0, 0.35, 0], r: [0, 0, -0.05] },
        { g: cbox(1.1, 0.5, 0.45, 0.08), c: t.light, p: [-0.1, 0.65, 1.05] },
        { g: tubeX(0.11, 2.4), c: METAL, p: [2.1, 0.35, 0] },
      ]),
      turretY: 1.98, muzzle: [3.3, 0.35], spin: null, spinAt: [0, 0, 0], lift: 0,
    };
  }
  if (type === 'aa') {
    // Quad Gun: an open mount with four barrels and a small dish.
    const barrels: Part[] = [];
    for (const z of [-0.85, -0.45, 0.45, 0.85]) barrels.push({ g: tubeX(0.09, 2.4), c: METAL, p: [1.2, 1.15, z], r: [0, 0, 0.6] });
    return {
      hull: mergeParts([
        ...tracks(5.0, 1.35, 4),
        { g: cbox(4.4, 0.7, 2.5, 0.15), c: t.body, p: [0, 1.2, 0] },
        { g: cbox(1.2, 0.5, 2.4, 0.12), c: t.accent, p: [-1.8, 1.7, 0] },
      ]),
      turret: mergeParts([
        { g: cyl(1.1, 1.2, 0.5, 12), c: t.accent, p: [0, 0.25, 0] },
        { g: cbox(1.0, 1.0, 1.4, 0.1), c: t.body, p: [0.1, 0.9, 0] },
        { g: cbox(0.5, 0.6, 0.12, 0.04), c: GLASS, p: [-0.4, 1.1, 0.7] },
        ...barrels,
      ]),
      turretY: 1.55, muzzle: [2.3, 1.9],
      spin: mergeParts([{ g: cyl(0.55, 0.2, 0.15, 10), c: t.light, p: [0, 0, 0], r: [0, 0, 0.9] }]),
      spinAt: [-1.8, 2.3, 0], lift: 0,
    };
  }
  // Viper: a slim tandem-seat gunship with long wings and four pods.
  const alt = stats('heli').altitude ?? 14;
  return {
    hull: mergeParts([
      { g: ball(1.0, 12, 8), c: t.body, p: [0.2, alt, 0], s: [2.8, 0.85, 0.7] },
      { g: ball(0.5, 10, 7), c: GLASS, p: [1.6, alt + 0.45, 0], s: [1.1, 0.8, 0.9] },
      { g: ball(0.5, 10, 7), c: GLASS, p: [0.6, alt + 0.6, 0], s: [1.1, 0.8, 0.9] },
      { g: tubeX(0.25, 4.8, 8), c: t.body, p: [-3.6, alt + 0.2, 0] },
      { g: cbox(1.0, 1.6, 0.16, 0.06), c: t.accent, p: [-5.9, alt + 0.9, 0], r: [0, 0, 0.4] },
      { g: cbox(0.9, 0.14, 4.6, 0.05), c: t.accent, p: [0, alt - 0.15, 0] },
      ...[-2.1, -1.4, 1.4, 2.1].map((z): Part => ({ g: tubeX(0.2, 1.1), c: METAL, p: [0.05, alt - 0.4, z] })),
      { g: cyl(0.22, 0.28, 0.6, 8), c: METAL, p: [0.3, alt + 0.85, 0] },
    ]),
    turret: mergeParts([
      { g: ball(0.28, 8, 6), c: METAL, p: [0, 0, 0] },
      { g: tubeX(0.06, 1.4, 6), c: METAL, p: [0.75, -0.05, 0] },
    ]),
    turretY: alt - 0.7, muzzle: [1.45, -0.05],
    spin: mergeParts([
      { g: cbox(11, 0.1, 0.45, 0.04), c: TRACK, p: [0, 0, 0] },
      { g: cbox(0.45, 0.1, 11, 0.04), c: TRACK, p: [0, 0, 0] },
    ]),
    spinAt: [0.3, alt + 1.2, 0], lift: alt,
  };
}

/** Skin 2: Lancer tank, Strider APC, Hornet heli, Skyguard AA. */
function buildAlt2(type: VehicleType, t: Colours): VehicleModel {
  if (type === 'tank') {
    // Lancer: long and low, a wedge turret set forward and a very long gun.
    return {
      hull: mergeParts([
        ...tracks(6.2, 1.35, 6),
        { g: cbox(5.6, 0.6, 2.4, 0.2), c: t.body, p: [-0.2, 1.15, 0] },
        { g: cbox(1.5, 0.4, 2.3, 0.14), c: t.accent, p: [2.6, 1.05, 0], r: [0, 0, -0.32] },
        { g: cbox(1.6, 0.4, 2.0, 0.1), c: t.accent, p: [-2.4, 1.5, 0] },
      ]),
      turret: mergeParts([
        { g: cbox(2.4, 0.6, 2.0, 0.2), c: t.body, p: [0.1, 0.3, 0] },
        { g: cbox(1.0, 0.45, 1.7, 0.15), c: t.accent, p: [1.3, 0.25, 0], r: [0, 0, -0.35] },
        { g: tubeX(0.13, 4.6), c: METAL, p: [3.7, 0.32, 0] },
        { g: tubeX(0.2, 0.4), c: METAL, p: [6.0, 0.32, 0] },
        { g: cbox(0.5, 0.3, 0.5, 0.08), c: t.light, p: [-0.5, 0.75, 0.5] },
      ]),
      turretY: 1.5, muzzle: [6.2, 0.32], spin: null, spinAt: [0, 0, 0], lift: 0,
    };
  }
  if (type === 'apc') {
    // Strider: six big wheels, a raised body and a ring-mounted gun.
    const wheels: Part[] = [];
    for (const x of [-1.9, 0, 1.9]) for (const s of [-1, 1]) wheels.push({ g: wheelZ(0.75, 0.6, 12), c: TRACK, p: [x, 0.75, s * 1.35] }, { g: wheelZ(0.32, 0.62, 8), c: WHEEL, p: [x, 0.75, s * 1.37] });
    return {
      hull: mergeParts([
        ...wheels,
        { g: cbox(5.4, 1.1, 2.3, 0.3), c: t.body, p: [-0.1, 1.85, 0] },
        { g: cbox(1.2, 0.8, 2.2, 0.2), c: t.accent, p: [2.4, 1.7, 0], r: [0, 0, -0.55] },
        { g: cbox(0.5, 0.6, 2.4, 0.08), c: t.accent, p: [-2.7, 1.7, 0] },
      ]),
      turret: mergeParts([
        { g: cyl(0.75, 0.8, 0.35, 12), c: t.accent, p: [0, 0.18, 0] },
        { g: cbox(0.6, 0.5, 0.15, 0.04), c: METAL, p: [0.4, 0.55, 0] },
        { g: tubeX(0.09, 2.0), c: METAL, p: [1.4, 0.55, 0] },
      ]),
      turretY: 2.4, muzzle: [2.4, 0.55], spin: null, spinAt: [0, 0, 0], lift: 0,
    };
  }
  if (type === 'aa') {
    // Skyguard: box missile launchers either side and a tall rotating dish.
    return {
      hull: mergeParts([
        ...tracks(5.4, 1.35, 4),
        { g: cbox(4.8, 0.9, 2.5, 0.2), c: t.body, p: [0, 1.3, 0] },
        { g: cbox(1.0, 0.45, 2.4, 0.15), c: t.accent, p: [2.2, 1.1, 0], r: [0, 0, -0.4] },
      ]),
      turret: mergeParts([
        { g: cbox(1.8, 0.9, 1.4, 0.2), c: t.body, p: [0, 0.45, 0] },
        { g: cbox(1.8, 0.9, 0.7, 0.1), c: t.accent, p: [0.6, 1.2, -1.1], r: [0, 0, 0.45] },
        { g: cbox(1.8, 0.9, 0.7, 0.1), c: t.accent, p: [0.6, 1.2, 1.1], r: [0, 0, 0.45] },
        { g: cyl(0.12, 0.12, 1.4, 6), c: METAL, p: [-0.6, 1.4, 0] },
      ]),
      turretY: 1.75, muzzle: [1.6, 1.6],
      spin: mergeParts([{ g: cyl(0.9, 0.3, 0.2, 12), c: t.light, p: [0, 0, 0], r: [0, 0, 1.1] }]),
      spinAt: [-0.6, 2.4, 0], lift: 0,
    };
  }
  // Hornet: a stubby armoured body, twin tail fins and a stacked rotor.
  const alt = stats('heli').altitude ?? 14;
  return {
    hull: mergeParts([
      { g: cbox(3.6, 1.7, 2.0, 0.6), c: t.body, p: [0.2, alt, 0] },
      { g: cbox(1.0, 0.9, 1.6, 0.35), c: GLASS, p: [1.95, alt + 0.2, 0], r: [0, 0, -0.35] },
      { g: cbox(3.6, 0.5, 0.5, 0.15), c: t.body, p: [-3.0, alt + 0.2, 0] },
      { g: cbox(0.9, 1.4, 0.16, 0.05), c: t.accent, p: [-4.6, alt + 0.7, -0.9] },
      { g: cbox(0.9, 1.4, 0.16, 0.05), c: t.accent, p: [-4.6, alt + 0.7, 0.9] },
      { g: cbox(0.4, 0.12, 2.0, 0.04), c: t.accent, p: [-4.6, alt + 0.2, 0] },
      { g: cbox(1.2, 0.5, 0.5, 0.12), c: METAL, p: [0.2, alt - 0.3, -1.3] },
      { g: cbox(1.2, 0.5, 0.5, 0.12), c: METAL, p: [0.2, alt - 0.3, 1.3] },
      { g: cyl(0.3, 0.35, 1.0, 8), c: METAL, p: [0.2, alt + 1.2, 0] },
    ]),
    turret: mergeParts([
      { g: cbox(0.6, 0.4, 0.6, 0.1), c: METAL, p: [0, 0, 0] },
      { g: tubeX(0.08, 1.0, 6), c: METAL, p: [0.6, 0, -0.15] },
      { g: tubeX(0.08, 1.0, 6), c: METAL, p: [0.6, 0, 0.15] },
    ]),
    turretY: alt - 1.0, muzzle: [1.1, 0],
    spin: mergeParts([
      { g: cbox(9.5, 0.1, 0.55, 0.04), c: TRACK, p: [0, 0, 0] },
      { g: cbox(0.55, 0.1, 9.5, 0.04), c: TRACK, p: [0, 0, 0] },
      { g: cbox(9.5, 0.1, 0.55, 0.04), c: TRACK, p: [0, 0.45, 0], r: [0, Math.PI / 4, 0] },
      { g: cbox(0.55, 0.1, 9.5, 0.04), c: TRACK, p: [0, 0.45, 0], r: [0, Math.PI / 4, 0] },
    ]),
    spinAt: [0.2, alt + 1.75, 0], lift: alt,
  };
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

function build(type: VehicleType, t: Colours): VehicleModel {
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
        { g: cyl(0.42, 0.42, 0.18, 10), c: t.light, p: [-0.5, 0.94, -0.45] },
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
        { g: cbox(0.5, 0.35, 0.5, 0.08), c: t.light, p: [-2.4, 2.2, -0.75] },
        { g: cbox(0.5, 0.35, 0.5, 0.08), c: t.light, p: [-2.4, 2.2, 0.75] },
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
      spin: mergeParts([{ g: cbox(0.18, 0.9, 1.6, 0.06), c: t.light, p: [0, 0, 0], r: [0, 0, -0.25] }]),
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
