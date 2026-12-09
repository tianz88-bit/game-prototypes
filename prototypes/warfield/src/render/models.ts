// Low-poly toy-army models for the four vehicles and the creep soldier, built from chamfered
// primitives in code. Each vehicle is a few merged, vertex-coloured pieces (hull, turret, rotor)
// so a vehicle costs a handful of draw calls whatever its detail. Local frame: +x forward, y up.
import * as THREE from 'three';
import { build as kitBuild } from './kit';
import { mergeKit } from './kitGeo';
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

const PAD = '#34383f';
const DARK = '#22252a';

// Shapes follow codex's revised concept sheets (Warfield thread, 2026-12-06): chunky toy armour,
// segmented track pads, faceted bodies, rocket pods with visible tube ends.

/** A track run each side: a dark belt, a row of raised pads along it and small hubs on the face. */
function tracks(len: number, z: number, hubs: number, h = 1.05): Part[] {
  const out: Part[] = [];
  const pads = Math.max(4, Math.round(len / 0.62));
  const step = len / pads;
  for (const s of [-1, 1]) {
    out.push({ g: cbox(len, h * 0.9, 0.95, 0.3), c: TRACK, p: [0, h * 0.5, s * z] });
    for (let i = 0; i < pads; i++) out.push({ g: cbox(step * 0.78, h, 1.02, 0.08), c: PAD, p: [-len / 2 + step * (i + 0.5), h * 0.5, s * z] });
    for (let i = 0; i < hubs; i++) {
      const x = -len / 2 + 0.75 + (i * (len - 1.5)) / Math.max(1, hubs - 1);
      out.push({ g: wheelZ(0.22, 1.08, 8), c: WHEEL, p: [x, h * 0.45, s * z] });
    }
  }
  return out;
}

/** Big rubber wheels with grey hubs, `xs` along each side at half-width `z`. */
function wheels(xs: number[], z: number, r: number, w: number): Part[] {
  const out: Part[] = [];
  for (const x of xs) for (const s of [-1, 1]) out.push(
    { g: wheelZ(r, w, 14), c: TRACK, p: [x, r, s * z] },
    { g: wheelZ(r * 0.48, w + 0.04, 10), c: WHEEL, p: [x, r, s * (z + 0.02)] },
  );
  return out;
}

/** A rocket or missile box facing +x, with a 2x2 cluster of dark tube mouths on its front face. */
function pod(c: string, at: [number, number, number], len = 1.2, size = 0.62, tilt = 0): Part[] {
  const [x, y, z] = at;
  const out: Part[] = [{ g: cbox(len, size, size, 0.1), c, p: [x, y, z], r: [0, 0, tilt] }];
  const d = size * 0.22, fx = len / 2;
  for (const dy of [-d, d]) for (const dz of [-d, d]) {
    out.push({ g: tubeX(size * 0.16, 0.08, 8), c: DARK, p: [x + fx * Math.cos(tilt) - dy * Math.sin(tilt), y + fx * Math.sin(tilt) + dy * Math.cos(tilt), z + dz], r: [0, 0, tilt] });
  }
  return out;
}

/** A tilted gun barrel pitched up by `pitch` from (x, y, z) at its breech. */
function barrel(r: number, len: number, at: [number, number, number], pitch: number, c = METAL): Part {
  return { g: tubeX(r, len, 8), c, p: [at[0] + (Math.cos(pitch) * len) / 2, at[1] + (Math.sin(pitch) * len) / 2, at[2]], r: [0, 0, pitch] };
}

/** Rear door with a handle: a dark panel on the hull's back face. */
function rearDoor(x: number, y: number, h: number, w: number): Part[] {
  return [
    { g: cbox(0.14, h, w, 0.05), c: METAL, p: [x, y, 0] },
    { g: cbox(0.08, 0.12, w * 0.45, 0.03), c: DARK, p: [x - 0.08, y + h * 0.22, 0] },
  ];
}

function helicopter(t: Colours, o: { slim: number; pods: number; coax: boolean; twinFin: boolean }): VehicleModel {
  const alt = stats('heli').altitude ?? 14;
  const w = 1.6 - o.slim * 0.4;
  const hull: Part[] = [
    // Faceted cabin: a block body, a bevelled nose and a raised spine.
    { g: cbox(3.4, 1.5, w, 0.45), c: t.body, p: [0.1, alt, 0] },
    { g: cbox(1.3, 1.0, w * 0.86, 0.35), c: t.body, p: [2.0, alt - 0.15, 0], r: [0, 0, -0.25] },
    { g: cbox(0.5, 0.3, 0.4, 0.1), c: DARK, p: [2.7, alt - 0.45, 0] },
    { g: cbox(2.0, 0.5, w * 0.7, 0.2), c: t.accent, p: [-0.3, alt + 0.85, 0] },
    { g: cyl(0.3, 0.38, 0.6, 10), c: METAL, p: [0.1, alt + 1.2, 0] },
    // Tail boom and stabiliser.
    { g: cbox(3.8, 0.55, 0.5, 0.2), c: t.body, p: [-3.3, alt + 0.3, 0] },
    { g: cbox(0.5, 0.14, 2.2, 0.05), c: t.accent, p: [-4.9, alt + 0.3, 0] },
    // Skids on struts.
    ...[-1, 1].flatMap((s): Part[] => [
      { g: tubeX(0.11, 3.4, 6), c: DARK, p: [0.3, alt - 1.25, s * (w * 0.5 + 0.25)] },
      { g: cyl(0.07, 0.07, 0.6, 6), c: DARK, p: [1.0, alt - 0.95, s * (w * 0.5 + 0.15)] },
      { g: cyl(0.07, 0.07, 0.6, 6), c: DARK, p: [-0.5, alt - 0.95, s * (w * 0.5 + 0.15)] },
    ]),
    // Stub wings.
    { g: cbox(0.9, 0.16, w + 2.4, 0.06), c: t.accent, p: [0.1, alt - 0.25, 0] },
  ];
  // Canopy: tandem panes on the slim gunship, one wide pane otherwise.
  if (o.slim) {
    hull.push({ g: cbox(0.9, 0.55, w * 0.8, 0.12), c: GLASS, p: [1.75, alt + 0.45, 0], r: [0, 0, -0.35] });
    hull.push({ g: cbox(0.9, 0.55, w * 0.8, 0.12), c: GLASS, p: [0.75, alt + 0.75, 0], r: [0, 0, -0.2] });
  } else {
    hull.push({ g: cbox(1.0, 0.75, w * 0.9, 0.15), c: GLASS, p: [1.75, alt + 0.4, 0], r: [0, 0, -0.45] });
  }
  if (o.twinFin) {
    for (const s of [-1, 1]) hull.push({ g: cbox(0.9, 1.6, 0.18, 0.06), c: t.accent, p: [-4.7, alt + 0.9, s * 1.05], r: [0, 0, 0.3] });
    hull.push({ g: cbox(0.6, 0.5, 0.6, 0.12), c: METAL, p: [-5.25, alt + 0.3, 0] });
  } else {
    hull.push({ g: cbox(1.1, 1.7, 0.2, 0.08), c: t.accent, p: [-5.1, alt + 1.0, 0], r: [0, 0, 0.35] });
  }
  // Rocket pods hang under the stub wings, one or two each side.
  const half = (w + 2.4) / 2;
  const zs = o.pods === 2 ? [half - 0.35, half - 1.15] : [half - 0.5];
  for (const z of zs) for (const s of [-1, 1]) hull.push(...pod(METAL, [0.3, alt - 0.6, s * z], 1.2, 0.6));
  const blade = (len: number, y: number, a: number): Part[] => [
    { g: cbox(len, 0.1, 0.5, 0.04), c: TRACK, p: [0, y, 0], r: [0, a, 0] },
    { g: cbox(0.5, 0.1, len, 0.04), c: TRACK, p: [0, y, 0], r: [0, a, 0] },
  ];
  const spin = mergeParts(o.coax
    ? [...blade(9.4, 0, 0), ...blade(9.4, 0.55, Math.PI / 4), { g: cyl(0.25, 0.25, 0.7, 8), c: METAL, p: [0, 0.25, 0] }, { g: cyl(0.4, 0.4, 0.2, 10), c: METAL, p: [0, 0.55, 0] }]
    : [...blade(10.5, 0, 0), { g: cyl(0.42, 0.42, 0.22, 10), c: METAL, p: [0, 0.05, 0] }]);
  return {
    hull: mergeParts(hull),
    // Chin turret: a ball mount with a short cannon (kept separate so it tracks the aim).
    turret: mergeParts([
      { g: ball(0.32, 8, 6), c: METAL, p: [0, 0, 0] },
      { g: tubeX(0.08, 1.3, 6), c: DARK, p: [0.7, -0.05, 0] },
    ]),
    turretY: alt - 0.8, muzzle: [1.35, -0.05],
    spin, spinAt: [0.1, alt + 1.55, 0], lift: alt,
  };
}

function build(type: VehicleType, t: Colours): VehicleModel {
  if (type === 'tank') {
    // Standard: a round turret with a cupola, a medium gun with a mantlet, mudguards over chunky tracks.
    return {
      hull: mergeParts([
        ...tracks(5.8, 1.45, 4),
        { g: cbox(5.0, 0.7, 2.5, 0.22), c: t.body, p: [-0.1, 1.3, 0] },
        { g: cbox(1.2, 0.45, 2.45, 0.15), c: t.accent, p: [2.35, 1.12, 0], r: [0, 0, -0.42] },
        ...[-1, 1].map((s): Part => ({ g: cbox(5.9, 0.16, 1.05, 0.05), c: t.body, p: [0, 1.12, s * 1.45] })),
        ...[-1, 1].map((s): Part => ({ g: cbox(0.9, 0.4, 0.5, 0.1), c: t.accent, p: [2.55, 1.35, s * 0.95] })),
        { g: cbox(0.8, 0.35, 2.2, 0.1), c: t.accent, p: [-2.45, 1.55, 0] },
      ]),
      turret: mergeParts([
        { g: cyl(1.2, 1.35, 0.85, 12), c: t.body, p: [-0.2, 0.42, 0] },
        { g: cyl(0.55, 0.6, 0.35, 10), c: t.accent, p: [-0.45, 1.0, -0.2] },
        { g: cbox(0.5, 0.18, 0.5, 0.06), c: t.accent, p: [-0.2, 0.9, 0.75] },
        { g: cbox(0.75, 0.6, 0.85, 0.12), c: METAL, p: [1.15, 0.42, 0] },
        { g: tubeX(0.16, 3.1, 10), c: METAL, p: [2.95, 0.42, 0] },
        { g: tubeX(0.24, 0.5, 10), c: DARK, p: [4.4, 0.42, 0] },
      ]),
      turretY: 1.65, muzzle: [4.7, 0.42], spin: null, spinAt: [0, 0, 0], lift: 0,
    };
  }
  if (type === 'apc') {
    // Standard: eight big wheels, a sloped nose, a small turret with a thin gun, roof boxes and a rear door.
    return {
      hull: mergeParts([
        ...wheels([-2.0, -0.7, 0.6, 1.9], 1.28, 0.62, 0.6),
        { g: cbox(5.6, 1.15, 2.4, 0.3), c: t.body, p: [-0.15, 1.6, 0] },
        { g: cbox(1.4, 0.8, 2.3, 0.22), c: t.body, p: [2.45, 1.4, 0], r: [0, 0, -0.5] },
        { g: cbox(0.9, 0.35, 1.6, 0.08), c: t.accent, p: [2.3, 1.55, 0], r: [0, 0, -0.5] },
        { g: cbox(5.4, 0.3, 0.3, 0.08), c: METAL, p: [-0.2, 1.0, -1.15] },
        { g: cbox(5.4, 0.3, 0.3, 0.08), c: METAL, p: [-0.2, 1.0, 1.15] },
        { g: cbox(0.7, 0.35, 0.6, 0.08), c: t.accent, p: [-2.2, 2.33, -0.65] },
        ...rearDoor(-2.97, 1.55, 0.95, 1.3),
      ]),
      turret: mergeParts([
        { g: cbox(1.5, 0.55, 1.3, 0.22), c: t.accent, p: [0.1, 0.28, 0] },
        { g: cbox(0.6, 0.3, 0.5, 0.08), c: t.body, p: [-0.2, 0.68, 0.2] },
        { g: tubeX(0.09, 2.2, 8), c: METAL, p: [1.95, 0.3, 0] },
      ]),
      turretY: 2.18, muzzle: [3.05, 0.3], spin: null, spinAt: [0, 0, 0], lift: 0,
    };
  }
  if (type === 'aa') {
    // Standard: tracked, twin guns from twin dark mounts, a flat radar panel on a post, and side pods.
    return {
      hull: mergeParts([
        ...tracks(5.3, 1.35, 4),
        { g: cbox(4.7, 0.8, 2.5, 0.25), c: t.body, p: [0, 1.3, 0] },
        { g: cbox(1.1, 0.45, 2.4, 0.15), c: t.accent, p: [2.15, 1.15, 0], r: [0, 0, -0.4] },
        { g: cbox(0.25, 1.4, 0.25, 0.05), c: DARK, p: [-1.4, 3.1, 0] },
      ]),
      turret: mergeParts([
        { g: cbox(2.2, 1.1, 2.0, 0.3), c: t.body, p: [-0.2, 0.55, 0] },
        ...[-1, 1].flatMap((s): Part[] => [
          { g: cbox(0.8, 0.8, 0.5, 0.12), c: DARK, p: [0.6, 0.95, s * 0.5] },
          barrel(0.1, 2.4, [0.6, 1.1, s * 0.5], 0.75),
          { g: cbox(0.8, 0.75, 0.45, 0.12), c: t.accent, p: [-0.4, 0.75, s * 1.15] },
        ]),
      ]),
      turretY: 1.7, muzzle: [2.3, 2.85],
      spin: mergeParts([{ g: cbox(0.25, 1.0, 1.9, 0.1), c: t.accent, p: [0, 0, 0], r: [0, 0, -0.2] }]),
      spinAt: [-1.4, 4.0, 0], lift: 0,
    };
  }
  return helicopter(t, { slim: 0, pods: 1, coax: false, twinFin: false });
}

/** Skin 1: Bulwark tank, Tracked IFV, Viper heli, Quad Gun AA. */
function buildAlt1(type: VehicleType, t: Colours): VehicleModel {
  if (type === 'tank') {
    // Bulwark: a wide armoured hull with skirts, a tall box turret with a roof plate, a short thick gun.
    return {
      hull: mergeParts([
        ...tracks(5.6, 1.5, 4, 0.95),
        { g: cbox(5.4, 0.9, 3.5, 0.2), c: t.body, p: [-0.05, 1.35, 0] },
        { g: cbox(1.1, 0.7, 3.3, 0.15), c: t.body, p: [2.55, 1.15, 0], r: [0, 0, -0.55] },
        { g: cbox(1.4, 0.55, 1.6, 0.1), c: METAL, p: [2.75, 0.75, 0] },
        ...[-1, 1].map((s): Part => ({ g: cbox(5.6, 0.75, 0.25, 0.08), c: t.accent, p: [0, 1.05, s * 1.88] })),
        { g: cbox(0.6, 0.5, 2.8, 0.1), c: t.accent, p: [-2.6, 1.7, 0] },
      ]),
      turret: mergeParts([
        { g: cbox(2.6, 1.35, 2.5, 0.35), c: t.body, p: [-0.35, 0.68, 0] },
        { g: cbox(1.2, 0.22, 1.1, 0.06), c: t.accent, p: [-0.5, 1.45, 0] },
        { g: cbox(0.9, 0.85, 1.1, 0.12), c: METAL, p: [1.25, 0.6, 0] },
        { g: tubeX(0.32, 1.4, 10), c: METAL, p: [2.25, 0.6, 0] },
        { g: tubeX(0.36, 0.3, 10), c: DARK, p: [3.0, 0.6, 0] },
      ]),
      turretY: 1.8, muzzle: [3.15, 0.6], spin: null, spinAt: [0, 0, 0], lift: 0,
    };
  }
  if (type === 'apc') {
    // Tracked IFV: tracks, a sloped hull with a rear door, a turret with a thin gun and a quad missile box.
    return {
      hull: mergeParts([
        ...tracks(5.6, 1.3, 5),
        { g: cbox(5.4, 1.0, 2.5, 0.2), c: t.body, p: [-0.15, 1.45, 0] },
        { g: cbox(1.4, 0.8, 2.4, 0.15), c: t.body, p: [2.45, 1.3, 0], r: [0, 0, -0.6] },
        { g: cbox(1.0, 0.3, 1.6, 0.08), c: t.accent, p: [2.25, 1.5, 0], r: [0, 0, -0.6] },
        ...rearDoor(-2.9, 1.45, 0.85, 1.4),
      ]),
      turret: mergeParts([
        { g: cbox(1.7, 0.7, 1.5, 0.25), c: t.accent, p: [0, 0.35, 0] },
        { g: cbox(0.7, 0.3, 0.6, 0.08), c: t.body, p: [-0.15, 0.82, 0] },
        { g: cbox(0.25, 0.25, 0.5, 0.06), c: METAL, p: [-0.1, 0.4, 0.9] },
        ...pod(t.body, [0, 0.55, 1.4], 1.3, 0.8),
        { g: tubeX(0.09, 2.4, 8), c: METAL, p: [2.0, 0.38, -0.15] },
      ]),
      turretY: 1.98, muzzle: [3.2, 0.38], spin: null, spinAt: [0, 0, 0], lift: 0,
    };
  }
  if (type === 'aa') {
    // Quad Gun: two dark twin mounts with four barrels in total, and a dish on a post.
    return {
      hull: mergeParts([
        ...tracks(5.0, 1.35, 4),
        { g: cbox(4.4, 0.75, 2.5, 0.2), c: t.body, p: [0, 1.25, 0] },
        { g: cbox(1.0, 0.45, 2.4, 0.15), c: t.accent, p: [2.0, 1.1, 0], r: [0, 0, -0.4] },
        { g: cbox(0.3, 1.6, 0.3, 0.06), c: DARK, p: [-1.5, 2.3, 0] },
      ]),
      turret: mergeParts([
        { g: cbox(1.8, 0.65, 2.0, 0.2), c: t.body, p: [-0.3, 0.33, 0] },
        { g: cbox(0.8, 0.9, 0.9, 0.15), c: t.accent, p: [-0.9, 0.9, 0.25] },
        ...[-1, 1].flatMap((s): Part[] => [
          { g: cbox(0.8, 0.85, 0.75, 0.12), c: DARK, p: [0.45, 0.95, s * 0.55] },
          barrel(0.08, 2.3, [0.5, 1.15, s * 0.75], 0.8),
          barrel(0.08, 2.3, [0.5, 1.15, s * 0.35], 0.8),
        ]),
      ]),
      turretY: 1.6, muzzle: [2.1, 2.9],
      spin: mergeParts([
        { g: cyl(0.8, 0.2, 0.22, 14), c: DARK, p: [0, 0, 0], r: [0, 0, -1.0] },
        { g: cyl(0.06, 0.06, 0.6, 6), c: METAL, p: [0.25, 0.2, 0], r: [0, 0, -1.0] },
      ]),
      spinAt: [-1.5, 3.3, 0], lift: 0,
    };
  }
  return helicopter(t, { slim: 1, pods: 2, coax: false, twinFin: false });
}

/** Skin 2: Lancer tank, Strider APC, Hornet heli, Skyguard AA. */
function buildAlt2(type: VehicleType, t: Colours): VehicleModel {
  if (type === 'tank') {
    // Lancer: long and low, a wedge turret and a very long gun.
    return {
      hull: mergeParts([
        ...tracks(6.2, 1.35, 5, 1.0),
        { g: cbox(5.6, 0.55, 2.4, 0.2), c: t.body, p: [-0.2, 1.2, 0] },
        { g: cbox(1.5, 0.4, 2.3, 0.14), c: t.accent, p: [2.6, 1.05, 0], r: [0, 0, -0.32] },
        ...[-1, 1].map((s): Part => ({ g: cbox(6.3, 0.14, 1.0, 0.05), c: t.body, p: [0, 1.06, s * 1.35] })),
        { g: cbox(1.4, 0.4, 1.9, 0.1), c: t.accent, p: [-2.5, 1.55, 0] },
      ]),
      turret: mergeParts([
        { g: cbox(2.6, 0.6, 1.9, 0.2), c: t.body, p: [-0.2, 0.3, 0] },
        { g: cbox(1.3, 0.5, 1.6, 0.15), c: t.body, p: [1.2, 0.22, 0], r: [0, 0, -0.32] },
        { g: cbox(1.0, 0.32, 1.1, 0.1), c: t.accent, p: [-0.5, 0.72, 0] },
        { g: cbox(0.5, 0.45, 0.6, 0.1), c: METAL, p: [1.85, 0.3, 0] },
        { g: tubeX(0.12, 4.8, 8), c: METAL, p: [4.4, 0.32, 0] },
        { g: tubeX(0.18, 0.35, 8), c: DARK, p: [6.8, 0.32, 0] },
      ]),
      turretY: 1.48, muzzle: [7.0, 0.32], spin: null, spinAt: [0, 0, 0], lift: 0,
    };
  }
  if (type === 'apc') {
    // Strider: six big wheels, a tall cab with dark windows, a rear door and a ring mount with a small gun.
    return {
      hull: mergeParts([
        ...wheels([-1.85, 0.05, 1.85], 1.35, 0.8, 0.7),
        { g: cbox(5.2, 1.4, 2.4, 0.35), c: t.body, p: [-0.15, 2.0, 0] },
        { g: cbox(1.3, 1.1, 2.3, 0.25), c: t.body, p: [2.3, 1.75, 0], r: [0, 0, -0.45] },
        { g: cbox(0.6, 0.7, 1.8, 0.1), c: DARK, p: [2.5, 2.05, 0], r: [0, 0, -0.45] },
        ...[-1, 1].map((s): Part => ({ g: cbox(1.0, 0.55, 0.08, 0.03), c: DARK, p: [1.6, 2.25, s * 1.21] })),
        { g: cbox(5.0, 0.3, 0.25, 0.08), c: METAL, p: [-0.2, 1.35, -1.22] },
        { g: cbox(5.0, 0.3, 0.25, 0.08), c: METAL, p: [-0.2, 1.35, 1.22] },
        ...rearDoor(-2.78, 1.85, 1.0, 1.4),
      ]),
      turret: mergeParts([
        { g: cyl(0.85, 0.9, 0.35, 14), c: t.body, p: [0, 0.18, 0] },
        { g: cyl(0.55, 0.55, 0.37, 12), c: t.accent, p: [0, 0.2, 0] },
        { g: cbox(0.6, 0.5, 0.5, 0.08), c: METAL, p: [0.1, 0.65, 0] },
        { g: tubeX(0.08, 1.8, 8), c: METAL, p: [1.3, 0.68, 0] },
      ]),
      turretY: 2.72, muzzle: [2.2, 0.68], spin: null, spinAt: [0, 0, 0], lift: 0,
    };
  }
  if (type === 'aa') {
    // Skyguard: two quad missile boxes on posts either side, a dish on a tall mast between them.
    return {
      hull: mergeParts([
        ...tracks(5.2, 1.35, 4),
        { g: cbox(4.6, 0.85, 2.5, 0.2), c: t.body, p: [0, 1.3, 0] },
        { g: cbox(1.0, 0.45, 2.4, 0.15), c: t.accent, p: [2.1, 1.12, 0], r: [0, 0, -0.4] },
        { g: cyl(0.16, 0.3, 2.2, 8), c: DARK, p: [-0.3, 2.85, 0] },
      ]),
      turret: mergeParts([
        { g: cbox(1.8, 0.7, 1.4, 0.2), c: t.body, p: [-0.1, 0.35, 0] },
        ...[-1, 1].flatMap((s): Part[] => [
          { g: cbox(0.35, 0.9, 0.3, 0.06), c: DARK, p: [0, 0.9, s * 0.95] },
          ...pod(t.body, [0.2, 1.55, s * 1.2], 1.6, 1.0, 0.35),
        ]),
      ]),
      turretY: 1.72, muzzle: [1.2, 1.9],
      spin: mergeParts([
        { g: cyl(1.0, 0.25, 0.25, 16), c: DARK, p: [0, 0, 0], r: [0, 0, -1.1] },
        { g: cyl(0.07, 0.07, 0.7, 6), c: METAL, p: [0.3, 0.2, 0], r: [0, 0, -1.1] },
      ]),
      spinAt: [-0.3, 4.1, 0], lift: 0,
    };
  }
  return helicopter(t, { slim: 0, pods: 1, coax: true, twinFin: true });
}

/** The creep soldier, after codex's sheet 62: boots, a team-paint coat, a helmet and an abstract
 *  carried prop, facing +x. White parts take the team colour from the instance colour. */
/** Infantry poses: 'carry' on the move, 'aim' with the rifle shouldered forward, 'kneel' with a
 *  javelin launcher over the shoulder. Local +X faces the soldier's heading. */
export type CreepPose = 'carry' | 'aim' | 'kneel';

export function creepModel(pose: CreepPose = 'carry'): THREE.BufferGeometry {
  let P = kitBuild('soldier', 0.82, 0.9, 1.8).map((p) => (p.label === 'coat' ? { ...p, c: '#ffffff' } : p));
  if (pose === 'carry') return mergeKit(P);
  const gun = P.find((p) => p.label === 'carried toy prop')!;
  P = P.filter((p) => p !== gun);
  if (pose === 'aim') {
    // Rifle shouldered and pointed along the heading, off the right shoulder.
    P.push({ ...gun, x: 0.5, y: -0.2, z: 1.08, w: 0.95, d: 0.13, h: 0.13 });
    P.push({ ...gun, label: 'stock', x: 0.08, y: -0.2, z: 1.06, w: 0.2, d: 0.16, h: 0.16 });
    return mergeKit(P);
  }
  // Kneeling: the body sinks, the launcher tube rides the right shoulder, the sight box beside it.
  P = P.map((p) => ({ ...p, z: p.z * 0.68, h: p.h * (p.label === 'boot' ? 0.6 : 0.8) }));
  P.push({ ...gun, t: 'chamfer', label: 'launcher', x: 0.05, y: -0.24, z: 0.86, w: 1.35, d: 0.26, h: 0.26, c: '#6e7258' });
  P.push({ ...gun, label: 'sight', x: 0.22, y: -0.02, z: 0.9, w: 0.26, d: 0.2, h: 0.18, c: '#3d4034' });
  return mergeKit(P);
}
