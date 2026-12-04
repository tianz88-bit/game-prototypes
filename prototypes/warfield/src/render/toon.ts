// Toon art kit, following the Chimera Reels pipeline (prototypes/chimera-reels/src/render/toon.ts):
// a stepped light ramp, inverted-hull outlines built from smoothed normals, and chamfered
// primitives. Warfield draws far more objects at once than Chimera Reels, so this version is built
// for batching: parts are painted with vertex colours and merged into one geometry per vehicle
// piece, the ramp is three.js's MeshToonMaterial (it keeps shadows and instancing for free), and the
// outline shader also works on InstancedMesh. All art is generated in code; nothing is an asset file.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Three-step light ramp shared by every toon material. */
export const RAMP = (() => {
  const t = new THREE.DataTexture(new Uint8Array([96, 96, 96, 255, 176, 176, 176, 255, 255, 255, 255, 255]), 3, 1, THREE.RGBAFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();

/** Flatter ramp for the world (ground, buildings, props, trees): less light-to-shadow contrast,
 *  so the units, lit with the full RAMP, are the punchiest things on screen. */
export const ENV_RAMP = (() => {
  const t = new THREE.DataTexture(new Uint8Array([150, 150, 150, 255, 200, 200, 200, 255, 238, 238, 238, 255]), 3, 1, THREE.RGBAFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
})();

export function toonMat(o: { color?: THREE.ColorRepresentation; vertexColors?: boolean; map?: THREE.Texture; transparent?: boolean; opacity?: number; env?: boolean } = {}) {
  return new THREE.MeshToonMaterial({
    color: o.color ?? '#ffffff', vertexColors: o.vertexColors ?? false, map: o.map ?? null, gradientMap: o.env ? ENV_RAMP : RAMP,
    transparent: o.transparent ?? false, opacity: o.opacity ?? 1,
  });
}

// Muted-diorama palette: the world sits in a narrow, low-saturation, mid-to-light range, and only
// units, capture points and effects use full colour. Every environment colour goes through mute().
const ENV_SAT = 0.2, ENV_LO = 0.26, ENV_HI = 0.84;
const muteTmp = new THREE.Color();
const muteHsl = { h: 0, s: 0, l: 0 };
/** An environment colour pulled into the world's range: saturation capped, lightness compressed. */
export function mute(c: THREE.ColorRepresentation, sat = ENV_SAT): string {
  muteTmp.set(c).getHSL(muteHsl, THREE.SRGBColorSpace);
  muteTmp.setHSL(muteHsl.h, Math.min(muteHsl.s, sat), ENV_LO + muteHsl.l * (ENV_HI - ENV_LO), THREE.SRGBColorSpace);
  return `#${muteTmp.getHexString()}`;
}
/** Outline colour for the environment: a warm dark grey, lighter than the units' near-black. */
export const ENV_LINE = '#4e4a44';

const OUTLINE_VS = `
attribute vec3 smoothNormal;
uniform float uThick;
void main(){
  mat4 m = modelMatrix;
  #ifdef USE_INSTANCING
  m = m * instanceMatrix;
  #endif
  vec4 w = m * vec4(position, 1.0);
  w.xyz += normalize(mat3(m) * smoothNormal) * uThick;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const OUTLINE_FS = `uniform vec3 uColor; void main(){ gl_FragColor = linearToOutputTexel(vec4(uColor, 1.0)); }`;

/** Outline shell material: thickness in world metres (the camera distance barely changes). */
export function outlineMat(color: THREE.ColorRepresentation, thick = 0.16): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: OUTLINE_VS,
    fragmentShader: OUTLINE_FS,
    side: THREE.BackSide,
    uniforms: { uThick: { value: thick }, uColor: { value: new THREE.Color(color) } },
  });
}

/** Adds the averaged-normal attribute the outline pushes along, so shells have no cracks at corners. */
export function withSmoothNormals<T extends THREE.BufferGeometry>(g: T): T {
  if (g.attributes.smoothNormal) return g;
  if (!g.attributes.normal) g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal;
  const sums = new Map<string, number[]>();
  const keys: string[] = [];
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) * 1e3)},${Math.round(p.getY(i) * 1e3)},${Math.round(p.getZ(i) * 1e3)}`;
    keys.push(k);
    const a = sums.get(k) ?? [0, 0, 0];
    a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i);
    sums.set(k, a);
  }
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const a = sums.get(keys[i])!;
    const l = Math.hypot(a[0], a[1], a[2]) || 1;
    out[i * 3] = a[0] / l; out[i * 3 + 1] = a[1] / l; out[i * 3 + 2] = a[2] / l;
  }
  g.setAttribute('smoothNormal', new THREE.BufferAttribute(out, 3));
  return g;
}

// ------------------------------------------------------------ geometry

/** Box with chamfered vertical edges (the Chimera Reels look), centred on the origin. */
export function cbox(w: number, h: number, d: number, b = 0.12): THREE.BufferGeometry {
  b = Math.max(0.001, Math.min(b, w / 2 - 0.002, h / 2 - 0.002));
  const s = new THREE.Shape();
  const x = w / 2 - b, y = h / 2 - b;
  s.moveTo(-x, -h / 2); s.lineTo(x, -h / 2); s.lineTo(w / 2, -y); s.lineTo(w / 2, y);
  s.lineTo(x, h / 2); s.lineTo(-x, h / 2); s.lineTo(-w / 2, y); s.lineTo(-w / 2, -y); s.closePath();
  const dd = Math.max(0.001, d - 2 * b);
  const g = new THREE.ExtrudeGeometry(s, { depth: dd, bevelEnabled: true, bevelThickness: b, bevelSize: 0.0001, bevelSegments: 1 });
  g.translate(0, 0, -dd / 2);
  return g;
}

/** A part to merge: geometry, colour and placement. */
export interface Part { g: THREE.BufferGeometry; c: THREE.ColorRepresentation; p?: [number, number, number]; r?: [number, number, number]; s?: [number, number, number] }

const tmpColor = new THREE.Color();
/** Paints, places and merges parts into one vertex-coloured geometry (one draw call). */
export function mergeParts(parts: Part[]): THREE.BufferGeometry {
  const geos = parts.map((pt) => {
    let g = pt.g.index ? pt.g.toNonIndexed() : pt.g.clone();
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(pt.p ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(pt.r ?? [0, 0, 0]))),
      new THREE.Vector3(...(pt.s ?? [1, 1, 1])),
    );
    g.applyMatrix4(m);
    tmpColor.set(pt.c);
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) { col[i] = tmpColor.r; col[i + 1] = tmpColor.g; col[i + 2] = tmpColor.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g = g as THREE.BufferGeometry;
    return g;
  });
  const out = mergeGeometries(geos, false)!;
  for (const g of geos) g.dispose();
  return withSmoothNormals(out);
}

export const cyl = (rt: number, rb: number, h: number, seg = 10) => new THREE.CylinderGeometry(rt, rb, h, seg);
export const ball = (r: number, ws = 10, hs = 7) => new THREE.SphereGeometry(r, ws, hs);
/** Cylinder lying along x (barrels, booms). */
export const tubeX = (r: number, len: number, seg = 8): THREE.BufferGeometry => cyl(r, r, len, seg).rotateZ(Math.PI / 2);
/** Cylinder lying along z (wheels). */
export const wheelZ = (r: number, w: number, seg = 10): THREE.BufferGeometry => cyl(r, r, w, seg).rotateX(Math.PI / 2);
