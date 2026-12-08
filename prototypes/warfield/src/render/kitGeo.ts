// Unit geometries for the kit's primitives (kit.ts), and a merge of a whole part list into one
// vertex-coloured geometry. Every unit shape spans -0.5..0.5 on each axis; profile shapes (gable,
// vault, wedge, saw) are drawn across x and run along z, which is the kit's y (north is -z).
import * as THREE from 'three';
import { mergeParts, withSmoothNormals } from './toon';
import type { Part, Shape } from './kit';

const PROFILES: Partial<Record<Shape, [number, number][]>> = {
  gable: [[-0.5, 0], [0.5, 0], [0, 1]],
  vault: Array.from({ length: 9 }, (_, i) => [-0.5 + 0.5 * (1 - Math.cos((i * Math.PI) / 8)), Math.sin((i * Math.PI) / 8)] as [number, number]),
  wedge: [[-0.5, 0], [0.5, 0], [0.3, 1], [-0.3, 1]],
  saw: [[-0.5, 0], [0.5, 0], [0.5, 1]],
};
/** Lathe outlines (radius 0..1 of the half width, height 0..1) for the round shapes. */
const LATHES: Partial<Record<Shape, [number, number][]>> = {
  dome: [[0, 0], [1, 0], [0.86, 0.52], [0.53, 0.85], [0.08, 1], [0, 1]],
  ball: [[0, 0], [0.35, 0], [0.9, 0.25], [1, 0.59], [0.68, 0.88], [0.16, 1], [0, 1]],
};

/** Every vertex samples the same plain texel (see buildings.ts' wall texture). */
function plainUv(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.attributes.position.count, uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { uv[i * 2] = 0.75; uv[i * 2 + 1] = 0.5; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.clearGroups();
  return g;
}

function extrude(points: [number, number][]): THREE.BufferGeometry {
  const s = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y - 0.5)));
  const g = new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false });
  g.translate(0, 0, -0.5);
  return g;
}

const cache = new Map<Shape, THREE.BufferGeometry>();

/** The unit geometry of a primitive (box excluded: buildings.ts keeps its windowed box). */
export function unitGeo(t: Shape): THREE.BufferGeometry {
  const hit = cache.get(t);
  if (hit) return hit;
  let g: THREE.BufferGeometry;
  const profile = PROFILES[t], lathe = LATHES[t];
  if (profile) g = extrude(profile);
  else if (lathe) g = new THREE.LatheGeometry(lathe.map(([r, y]) => new THREE.Vector2(r * 0.5, y - 0.5)), 12);
  else if (t === 'chamfer') g = extrude([[-0.43, -0.5], [0.43, -0.5], [0.5, -0.42], [0.5, 0.42], [0.43, 0.5], [-0.43, 0.5], [-0.5, 0.42], [-0.5, -0.42]].map(([x, z]) => [x, z + 0.5] as [number, number])).rotateX(-Math.PI / 2);
  else if (t === 'cyl') g = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  else if (t === 'cone') g = new THREE.CylinderGeometry(0.015, 0.5, 1, 12);
  else if (t === 'ring') g = new THREE.RingGeometry(0.465, 0.5, 48).rotateX(-Math.PI / 2);
  else g = new THREE.BoxGeometry(1, 1, 1);
  g = plainUv(g.index ? g.toNonIndexed() : g);
  g.computeVertexNormals();
  withSmoothNormals(g);
  cache.set(t, g);
  return g;
}

/**
 * A part list as one vertex-coloured geometry in three.js space (x east, y up, z south), centred
 * on the model's footprint, turned by `yaw`. Used for props and markers (one draw call each).
 */
export function mergeKit(parts: Part[], yaw = 0, colour: (hex: string) => THREE.ColorRepresentation = (h) => h): THREE.BufferGeometry {
  return mergeParts(parts.map((p) => ({
    g: unitGeo(p.t),
    c: colour(p.c),
    p: rotXZ(p.x, -p.y, yaw, p.z + p.h / 2),
    r: [0, yaw, 0] as [number, number, number],
    s: [p.w, p.h, p.d] as [number, number, number],
  })));
}

/** Kit (x, three z) turned by yaw about y, the way three.js turns an object. */
export function rotXZ(x: number, z: number, yaw: number, y = 0): [number, number, number] {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return [x * c + z * s, y, -x * s + z * c];
}
