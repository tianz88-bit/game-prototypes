// Toon art kit, following the Chimera Reels pipeline (prototypes/chimera-reels/src/render/toon.ts):
// a stepped light ramp, inverted-hull outlines built from smoothed normals, and chamfered
// primitives. Warfield draws far more objects at once than Chimera Reels, so this version is built
// for batching: parts are painted with vertex colours and merged into one geometry per vehicle
// piece, the ramp is three.js's MeshToonMaterial (it keeps shadows and instancing for free), and the
// outline shader also works on InstancedMesh. All art is generated in code; nothing is an asset file.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { MARKS_KEY, marksHook } from './groundMarks';

/**
 * A three-band light ramp with soft steps (lighting pass, 8 Dec 2026): the bands stay where the old
 * three-texel ramps put them (thirds of three.js's dot(N,L)*0.5+0.5), but each step blends over a
 * short width with linear filtering, so curved parts shade in bands without hard pixel stairs.
 */
function softRamp(levels: [number, number, number], soft = 0.035): THREE.DataTexture {
  const N = 64, px = new Uint8Array(N * 4);
  const step = (x: number, e: number) => Math.min(1, Math.max(0, (x - e + soft) / (2 * soft)));
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) / N;
    const a = step(x, 1 / 3), b = step(x, 2 / 3);
    const v = Math.round(levels[0] + (levels[1] - levels[0]) * a + (levels[2] - levels[1]) * b);
    px.set([v, v, v, 255], i * 4);
  }
  const t = new THREE.DataTexture(px, N, 1, THREE.RGBAFormat);
  t.minFilter = THREE.LinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}

/** Unit ramp: distinct undercarriage, side and roof values. */
export const RAMP = softRamp([96, 176, 255]);

/** Flatter ramp for the world (ground, buildings, props, trees): less light-to-shadow contrast,
 *  so the units, lit with the full RAMP, are the punchiest things on screen. */
export const ENV_RAMP = softRamp([150, 200, 238]);

export function toonMat(o: { color?: THREE.ColorRepresentation; vertexColors?: boolean; map?: THREE.Texture; transparent?: boolean; opacity?: number; env?: boolean } = {}) {
  const m = new THREE.MeshToonMaterial({
    color: o.color ?? '#ffffff', vertexColors: o.vertexColors ?? false, map: o.map ?? null, gradientMap: o.env ? ENV_RAMP : RAMP,
    transparent: o.transparent ?? false, opacity: o.opacity ?? 1,
  });
  // World surfaces also carry the round's ground marks (craters, tracks; groundMarks.ts).
  if (o.env) { m.onBeforeCompile = marksHook(wallBounce); m.customProgramCacheKey = () => `bounce-${MARKS_KEY}`; }
  return m;
}

/** Share of the surface colour added back onto vertical faces (see wallBounce). Shared by every
 *  world material; set per graphics quality (WarScene.setQuality). */
export const WALL_BOUNCE = { value: 0.38 };
/** Bounce strength with sun shadows on (High) and off (Low: walls facing away from the sun are not
 *  shadowed there, so they already sit close to their roofs and need none). */
export const WALL_BOUNCE_HIGH = 0.38, WALL_BOUNCE_LOW = 0;

/**
 * Bounce light for the world (lighting pass, 8 Dec 2026): vertical faces pick up light reflected off
 * the pale streets, so a shaded facade sits close to its sunlit roof (codex's direction: roof about
 * 20% brighter on screen than its shaded facade) instead of dropping to near-black. Roofs, ground
 * and cast shadows on the ground are unchanged, so shadows still read; units don't get it, so they
 * keep their stronger roof, side and undercarriage separation. Chain it after any other hook.
 */
export function wallBounce(sh: { fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) {
  sh.uniforms.uWallBounce = WALL_BOUNCE;
  sh.fragmentShader = 'uniform float uWallBounce;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `
    {
      vec3 upView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
      float wall = 1.0 - abs(dot(normal, upView));
      outgoingLight += diffuseColor.rgb * vec3(1.1, 1.0, 0.84) * wall * uWallBounce; // warm: off sunlit pavement
    }
    #include <opaque_fragment>`);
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

/**
 * Broad bevel highlight for units (lighting pass, 8 Dec 2026): faces turning away from the camera
 * but toward the sun pick up a soft lift, so turret domes and hull edges read as rounded shapes
 * from above. One extra term in the toon shader; no textures, no extra draw calls.
 */
export function withBevel<M extends THREE.MeshToonMaterial>(m: M, k = 0.4): M {
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `
      #if NUM_DIR_LIGHTS > 0
        float bevelEdge = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.0);
        float bevelSun = clamp(dot(normal, directionalLights[0].direction), 0.0, 1.0);
        outgoingLight += diffuseColor.rgb * bevelEdge * bevelSun * ${k.toFixed(3)};
      #endif
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `bevel${k}`;
  return m;
}

/**
 * Masked edge highlight for vehicles (codex d5c1cbca, 8 Dec 2026): a thin light shell just outside
 * the dark outline, kept only on the side facing away from the sun, where a shaded hull would
 * otherwise merge into the asphalt. Thickness is the dark outline's plus about one CSS pixel at
 * phone scale; the dark shell, drawn nearer, covers everything inside it, so only a hairline shows.
 */
export function edgeRimMat(color: THREE.ColorRepresentation, thick: number, sunDir: THREE.Vector3): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: `
      attribute vec3 smoothNormal;
      uniform float uThick;
      varying vec3 vN;
      void main(){
        mat4 m = modelMatrix;
        vN = normalize(mat3(m) * smoothNormal);
        vec4 w = m * vec4(position, 1.0);
        w.xyz += vN * uThick;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform vec3 uSun;
      varying vec3 vN;
      void main(){
        // Shadow side only, and only edges that face sideways (silhouette as seen from above).
        vec3 n = normalize(vN);
        if (dot(n, uSun) > -0.1 || abs(n.y) > 0.8) discard;
        gl_FragColor = linearToOutputTexel(vec4(uColor, 1.0));
      }`,
    side: THREE.BackSide,
    uniforms: { uThick: { value: thick }, uColor: { value: new THREE.Color(color) }, uSun: { value: sunDir.clone().normalize() } },
  });
}
