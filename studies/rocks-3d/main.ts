// Rocks 3D study (owner, 28 November 2026). Exploratory only, not part of the game.
// Question: can Steroids-Alpha keep Phaser and swap only the asteroid art for real 3D rocks drawn by
// Three.js, and does the game's moving sun light them well? The approach under test is a Phaser
// Extern object: Three.js shares Phaser's WebGL context and draws at the Extern's place in Phaser's
// display list, so the rocks sit above the Phaser ground and below Phaser ships, bullets and HUD.
// Light comes from the game's own planetFrame() and sunState(), so day, dusk and night match the game.
// Rocks are built in code (no committed art), sized by tune asteroid.radius, and follow the painted
// rule: the body silhouette never shows smaller than the hitbox. Rich rocks carry separate geode pieces
// and gold veins in a shimmer material (owner, 29 November 2026).
import Phaser from 'phaser';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lightingRadius, planetFrame, shipShadow, sunState } from '../../prototypes/steroids-alpha/src/render/planet';
import type { PlanetFrame } from '../../prototypes/steroids-alpha/src/render/planet';
import { TUNE } from '../../prototypes/steroids-alpha/sim/tune';

const DPR = Math.min(window.devicePixelRatio || 1, 2); // DPR rule: sharp on phones, capped
// One belt stone for every rock (owner, 29 November 2026): the gold ore carries the colour. The
// family index stays so fragments and variants keep their identity in data.
const STONE = '#8b847c';
const FAMILIES = [{ name: 'ochre', color: STONE }, { name: 'lavender', color: STONE }, { name: 'teal', color: STONE }];
const GOLD = new THREE.Color('#f5c331');
const LEMON = new THREE.Color('#ffe066');
const CREAM = new THREE.Color('#fff6c8');
const NAVY = new THREE.Color('#0b1530');
const OUTLINE_PX = 3;
const SUN_FIXED = sunState(TUNE.planet.sunAzimuthDeg, TUNE.planet.sunElevationDeg);
const LIGHT_R = lightingRadius(TUNE.world.width);

// --- One WebGL2 context for both engines (three r187 needs WebGL2; Phaser accepts a given context) ---
const canvas = document.createElement('canvas');
document.body.prepend(canvas);
const gl = canvas.getContext('webgl2', { antialias: true, depth: true, stencil: true, alpha: false, premultipliedAlpha: true, preserveDrawingBuffer: false })!;
const three = new THREE.WebGLRenderer({ canvas, context: gl });
three.autoClear = false;
three.outputColorSpace = THREE.SRGBColorSpace;
three.setPixelRatio(1);

// --- Three scene: an orthographic top-down camera in Phaser's logical pixels (x right, y down) ----------
const scene = new THREE.Scene();
const cam = new THREE.OrthographicCamera(0, 1, 0, -1, -2000, 2000);
cam.position.z = 1000;
const sun = new THREE.DirectionalLight('#fff3dc', 3.2);
const ambient = new THREE.AmbientLight('#8796c4', 1);
scene.add(sun, sun.target, ambient);
const bands = new THREE.DataTexture(new Uint8Array([70, 120, 170, 215, 255]), 5, 1, THREE.RedFormat);
bands.minFilter = bands.magFilter = THREE.NearestFilter;
bands.needsUpdate = true;
// Outline: a back-facing copy pushed out along smoothed normals by a fixed number of screen pixels.
const outlineMat = new THREE.ShaderMaterial({
  uniforms: { px: { value: OUTLINE_PX }, ink: { value: NAVY } },
  vertexShader: 'uniform float px; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal); mv.xy += normalize(n.xy + 1e-5) * px; gl_Position = projectionMatrix * mv; }',
  fragmentShader: 'uniform vec3 ink; void main(){ gl_FragColor = vec4(ink, 1.0); }',
  side: THREE.BackSide,
});
// Crystals get a thinner line so small points keep their colour instead of reading as ink.
const fineOutlineMat = outlineMat.clone();
fineOutlineMat.uniforms.px.value = 1.3;
const outlineMeshes: THREE.Mesh[] = [];

// --- Procedural rocks ------------------------------------------------------------------------------
function rng(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const randDir = (r: () => number) => new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize();

// Shimmer for ore (gold veins, geode crystals): toon shading plus hard sun glints on facets that face
// the half-vector between the sun and the top-down view (they flash as the rock tumbles), and a
// per-facet twinkle that keeps going at night so ore stays readable in the dark.
// Stone: toon shading with a painted grain (stepped blotches and pale specks from 3D value noise in
// the object's own space, so the pattern sticks to the rock as it tumbles) on top of the facet colours.
const NOISE = `
  float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float vnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`;
function stoneMaterial(): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: bands, emissive: '#ffffff', emissiveIntensity: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float n = vnoise(vObj * 4.5) * 0.6 + vnoise(vObj * 12.0) * 0.4;
        diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.6, 0.63, n) + 0.1 * (1.0 - smoothstep(0.32, 0.35, n));`);
  };
  m.customProgramCacheKey = () => 'stone';
  return m;
}

/** Slight per-facet colour drift, so flat faces of the same stone are not all one swatch. */
function varyFaces(body: THREE.BufferGeometry, r: () => number, amount: number): void {
  const c = body.attributes.color as THREE.BufferAttribute;
  for (let f = 0; f < c.count; f += 3) {
    const k = 1 + (r() - 0.5) * 2 * amount, warm = (r() - 0.5) * amount * 0.5;
    for (let v = 0; v < 3; v++) c.setXYZ(f + v, c.getX(f + v) * k * (1 + warm), c.getY(f + v) * k, c.getZ(f + v) * k * (1 - warm));
  }
}

const shimmerUniforms = { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 0, 1) }, uDay: { value: 1 } };
function shimmerMaterial(): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: bands, emissive: '#ffffff', emissiveIntensity: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shimmerUniforms);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform vec3 uSun;\nuniform float uDay;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 hv = normalize(uSun + vec3(0.0, 0.0, 1.0));
        float glint = smoothstep(0.9, 0.95, dot(normal, hv)) * uDay;
        float seed = fract(sin(dot(floor(normal * 7.0 + 0.5), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float twinkle = pow(max(0.0, sin(uTime * (1.6 + seed * 2.4) + seed * 40.0)), 18.0);
        totalEmissiveRadiance += diffuseColor.rgb * (glint * 1.1 + twinkle * (0.45 + 1.1 * (1.0 - uDay)) + 0.3 * (1.0 - uDay)) + vec3(glint * 0.55);`);
  };
  m.customProgramCacheKey = () => 'shimmer';
  return m;
}

interface Part { body: THREE.BufferGeometry; hull: THREE.BufferGeometry; }
interface GeodeSpot { geode: Part & { ore: Part }; position: THREE.Vector3; quaternion: THREE.Quaternion; scale: number; }
interface RockModel { rock: Part; veins: Part | null; geodes: GeodeSpot[]; }

function colored(geo: THREE.BufferGeometry, col: THREE.Color): THREE.BufferGeometry {
  const n = geo.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.toArray(arr, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

/** Flat-faceted toon geometry plus a smooth copy for the outline hull. */
function facetAndHull(g: THREE.BufferGeometry): Part {
  const body = g.toNonIndexed();
  body.computeVertexNormals();
  const h = g.clone();
  for (const name of ['normal', 'uv', 'color']) if (h.getAttribute(name)) h.deleteAttribute(name);
  const hull = mergeVertices(h, 1e-4);
  hull.computeVertexNormals();
  return { body, hull };
}

/** A low-poly blob: jittered icosahedron shaved by random planes into broad angular facets. */
function chiselled(r: () => number, cuts: number, cutDepth: number): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 1);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const planes = Array.from({ length: cuts }, () => ({ n: randDir(r), d: cutDepth + r() * 0.18 }));
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).multiplyScalar(0.88 + r() * 0.24);
    for (const c of planes) { const over = v.dot(c.n) - c.d; if (over > 0) v.addScaledVector(c.n, -over); }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

const CRUST = new THREE.Color('#efe4cc'), CAVITY = new THREE.Color('#3b2446');
/**
 * A cracked-open geode (separate piece, attaches to any rock): an angular lump whose top (+y) is
 * cut flat, a pale crust ring round a dark cavity, and a fan of shimmering crystal points.
 */
function geodeModel(seed: number, shell: THREE.Color): Part & { ore: Part } {
  const r = rng(seed * 104729 + 17);
  const g = chiselled(r, 5, 0.72);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.3) p.setY(i, 0.3); // the broken-open face
  const { body, hull } = facetAndHull(g);
  const bp = body.attributes.position as THREE.BufferAttribute, colors = new Float32Array(bp.count * 3);
  for (let f = 0; f < bp.count; f += 3) {
    let cy = 0, cx = 0, cz = 0;
    for (let k = 0; k < 3; k++) { cx += bp.getX(f + k) / 3; cy += bp.getY(f + k) / 3; cz += bp.getZ(f + k) / 3; }
    const top = cy > 0.299, col = top ? (Math.hypot(cx, cz) < 0.5 ? CAVITY : CRUST) : shell;
    for (let k = 0; k < 3; k++) col.toArray(colors, (f + k) * 3);
  }
  body.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const parts: THREE.BufferGeometry[] = [];
  const count = 3 + Math.floor(r() * 3); // 3 to 5 big crystals per cluster
  for (let k = 0; k < count; k++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.28, x = Math.cos(a) * d, z = Math.sin(a) * d;
    const h = 0.6 + r() * 0.9 - d * 0.3, w = 0.17 + r() * 0.08; // chunky, from short to long
    const prism = new THREE.CylinderGeometry(w, w * 1.1, h * 0.55, 5, 1);
    prism.translate(0, h * 0.275, 0);
    const tip = new THREE.ConeGeometry(w, h * 0.45, 5, 1);
    tip.translate(0, h * 0.55 + h * 0.225, 0);
    const one = mergeGeometries([colored(prism, r() < 0.35 ? LEMON : GOLD), colored(tip, CREAM)])!;
    one.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(z * 1.1 + (r() - 0.5) * 0.3, 0, -x * 1.1 + (r() - 0.5) * 0.3)));
    one.translate(x, 0.26, z);
    parts.push(one);
  }
  return { body, hull, ore: facetAndHull(mergeGeometries(parts)!) };
}

/** An angular rock of unit hitbox radius; rich rocks add raised gold veins and geode sockets. */
function rockModel(seed: number, stage: number, family: number, rich: boolean): RockModel {
  const r = rng(seed * 7919 + stage * 31 + family * 3 + (rich ? 101 : 0));
  const stretch = 1 + r() * 0.18, squash = 0.74 + r() * 0.12, turn = r() * Math.PI, up = new THREE.Vector3(0, 0, 1);
  const g = chiselled(r, stage === 2 ? 6 : 10, 0.66);
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).set(v.x * stretch, v.y, v.z * squash).applyAxisAngle(up, turn); p.setXYZ(i, v.x, v.y, v.z); }
  // Hitbox rule: in every top-down direction the silhouette reaches at least 1.04 hitbox radii.
  let reach = Infinity;
  for (let k = 0; k < 64; k++) {
    const cx = Math.cos((k / 64) * Math.PI * 2), cy = Math.sin((k / 64) * Math.PI * 2);
    let m = 0;
    for (let i = 0; i < p.count; i++) m = Math.max(m, p.getX(i) * cx + p.getY(i) * cy);
    reach = Math.min(reach, m);
  }
  // Mineral rocks show a smaller stone core (owner); their geodes ring the rim and carry the
  // silhouette out to the hitbox instead.
  const fit = (rich ? 0.8 : 1.04) / reach;
  g.scale(fit, fit, fit);
  // Surface point along a direction: the furthest vertex reach there (good enough on a convex-ish rock).
  const surf = (d: THREE.Vector3): THREE.Vector3 => {
    const u = d.clone().normalize();
    let m = 0;
    for (let i = 0; i < p.count; i++) m = Math.max(m, v.fromBufferAttribute(p, i).dot(u));
    return u.multiplyScalar(m);
  };
  colored(g, new THREE.Color(FAMILIES[family].color));
  const rock = facetAndHull(g);
  varyFaces(rock.body, r, 0.07);
  if (!rich) return { rock, veins: null, geodes: [] };
  const grow = stage === 0 ? 1 : stage === 1 ? 1.25 : 1.5; // small fragments carry proportionally bigger ore
  // Gold veins: jagged cracks walked over the upper surface from one start, as thick shimmering tubes.
  const tubes: THREE.BufferGeometry[] = [];
  const start = new THREE.Vector3(r() - 0.5, r() - 0.5, 1).normalize();
  for (let k = 0; k < (stage === 0 ? 3 : 2); k++) {
    let d = start.clone(), heading = new THREE.Vector3().crossVectors(d, randDir(r)).normalize();
    const path = new THREE.CurvePath<THREE.Vector3>(), steps = stage === 2 ? 3 : 4 + Math.floor(r() * 2);
    let prev = surf(d).multiplyScalar(0.99);
    for (let i = 0; i < steps; i++) {
      heading.applyAxisAngle(d, (r() - 0.5) * 1.6);
      d = d.clone().applyAxisAngle(heading, 0.22 + r() * 0.12).normalize();
      heading = new THREE.Vector3().crossVectors(d, new THREE.Vector3().crossVectors(heading, d)).normalize();
      const next = surf(d).multiplyScalar(0.99);
      path.add(new THREE.LineCurve3(prev, next));
      prev = next;
    }
    tubes.push(colored(new THREE.TubeGeometry(path, steps * 3, (k ? 0.055 : 0.075) * grow, 5, false), GOLD));
  }
  // Geodes: separate pieces sunk into the rock near its rim, opened face pointing outward.
  const shell = new THREE.Color(FAMILIES[family].color).multiplyScalar(0.8);
  const geodes: GeodeSpot[] = [];
  const n = stage === 0 ? 3 : 2, a0 = r() * Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const a = a0 + (k / n) * Math.PI * 2 + (r() - 0.5) * 0.5, dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.25 + r() * 0.3).normalize();
    geodes.push({
      geode: geodeModel(seed * 10 + k + family * 1000 + stage * 100, shell),
      position: surf(dir).multiplyScalar(0.85),
      quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir),
      scale: [0.5, 0.56, 0.62][stage],
    });
  }
  return { rock, veins: facetAndHull(mergeGeometries(tubes)!), geodes };
}

interface Rock { group: THREE.Group; spin: THREE.Group; shadow: THREE.Mesh; mats: THREE.MeshToonMaterial[]; x: number; y: number; vx: number; vy: number; radius: number; spinRate: number; tumbleRate: number; wobble: number; phase: number; flash: number; }
const rocks: Rock[] = [];
const shadowMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.32, depthWrite: false });
const shadowGeo = new THREE.CircleGeometry(1, 28);
function addPart(parent: THREE.Object3D, part: Part, mat: THREE.Material, line: THREE.Material = outlineMat): THREE.Mesh {
  const mesh = new THREE.Mesh(part.body, mat), hull = new THREE.Mesh(part.hull, line);
  mesh.add(hull);
  outlineMeshes.push(hull);
  parent.add(mesh);
  return mesh;
}
/** Tumble speed by size (owner): small fragments spin fastest, parents slowest. */
const TUMBLE = [0.5, 1, 1.9];
function addRock(seed: number, stage: number, family: number, rich: boolean, x: number, y: number): void {
  const m = rockModel(seed, stage, family, rich), radius = TUNE.asteroid.radius[stage];
  const stone = stoneMaterial();
  const ore = shimmerMaterial();
  const group = new THREE.Group(), spin = new THREE.Group();
  group.add(spin);
  group.scale.setScalar(radius);
  addPart(spin, m.rock, stone);
  if (m.veins) addPart(spin, m.veins, ore);
  for (const spot of m.geodes) {
    const geode = addPart(spin, spot.geode, stone);
    geode.position.copy(spot.position);
    geode.quaternion.copy(spot.quaternion);
    geode.scale.setScalar(spot.scale);
    addPart(geode, spot.geode.ore, ore, fineOutlineMat);
  }
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.renderOrder = -1;
  scene.add(group, shadow);
  const r = rng(seed * 13 + 5), a = r() * Math.PI * 2, speed = TUNE.asteroid.speedMin + r() * (TUNE.asteroid.speedMax - TUNE.asteroid.speedMin);
  rocks.push({ group, spin, shadow, mats: [stone, ore], x, y, vx: Math.cos(a) * speed * 0.5, vy: Math.sin(a) * speed * 0.5, radius, spinRate: (r() < 0.5 ? -1 : 1) * (0.25 + r() * 0.25) * TUMBLE[stage], tumbleRate: TUMBLE[stage], wobble: 0.12 + r() * 0.14, phase: r() * 6, flash: 0 });
}

// --- Phaser scene: ground below, Extern (Three rocks) in the middle, ship and labels above ----------
let W = innerWidth, H = innerHeight;
let showShadows = true, tumble = true;
type SunMode = 'cycle' | 'noon' | 'dusk' | 'night';
let sunMode: SunMode = 'cycle';
let rotationDeg = 0;
let frame: PlanetFrame = planetFrame(0, 0, 0, LIGHT_R, SUN_FIXED);
/** Planet rotation (degrees) whose sun height is closest to z, searching where the sun rises. */
function rotationFor(target: number | 'max' | 'min'): number {
  let best = 0, score = Infinity;
  for (let d = 0; d < 360; d += 0.5) {
    const z = planetFrame(0, 0, d, LIGHT_R, SUN_FIXED).sun.z, rising = planetFrame(0, 0, d + 1, LIGHT_R, SUN_FIXED).sun.z > z;
    const s = target === 'max' ? -z : target === 'min' ? z : Math.abs(z - target) + (rising ? 0 : 1);
    if (s < score) { score = s; best = d; }
  }
  return best;
}
const PRESET: Record<Exclude<SunMode, 'cycle'>, number> = { noon: rotationFor('max'), dusk: rotationFor(0.12), night: rotationFor('min') };

class RocksScene extends Phaser.Scene {
  private ground!: Phaser.GameObjects.TileSprite;
  private ship!: Phaser.GameObjects.Graphics;
  private shipShadow!: Phaser.GameObjects.Graphics;
  private label!: Phaser.GameObjects.Text;
  private t = 0;
  create(): void {
    const g = this.add.graphics();
    g.fillStyle(0x4a3a40).fillRect(0, 0, 256, 256);
    const r = rng(42);
    for (let i = 0; i < 90; i++) { // speckles drawn with their wrapped copies so the tile has no seams
      const x = r() * 256, y = r() * 256, rad = 2 + r() * 9;
      g.fillStyle(r() < 0.5 ? 0x5a4549 : 0x3c2f37, 0.8);
      for (const ox of [-256, 0, 256]) for (const oy of [-256, 0, 256]) g.fillCircle(x + ox, y + oy, rad);
    }
    g.generateTexture('ground', 256, 256);
    g.destroy();
    this.ground = this.add.tileSprite(0, 0, W, H, 'ground').setOrigin(0);
    const ext = this.add.extern() as Phaser.GameObjects.Extern & { render: (r: Phaser.Renderer.WebGL.WebGLRenderer) => void };
    ext.render = (renderer) => {
      renderer.pipelines.clear(); // flush Phaser's batch and hand the GL state over
      three.resetState();
      three.clearDepth();
      three.render(scene, cam);
      three.resetState();
      renderer.pipelines.rebind(); // Phaser takes its state back for everything drawn after
    };
    this.shipShadow = this.add.graphics();
    this.ship = this.add.graphics();
    for (const [gfx, color, alpha] of [[this.shipShadow, 0x000000, 0.3], [this.ship, 0x2f7bff, 1]] as const) {
      gfx.fillStyle(color, alpha).fillTriangle(22, 0, -14, -14, -14, 14);
      if (gfx === this.ship) gfx.lineStyle(2, 0x0b1530).strokeTriangle(22, 0, -14, -14, -14, 14).fillStyle(0xff8700).fillCircle(0, 0, 5);
    }
    this.label = this.add.text(0, 0, '2D Phaser ship (drawn after the 3D rocks)', { fontFamily: 'system-ui, sans-serif', fontSize: '12px', color: '#e8f0ff', backgroundColor: '#0a1426cc', padding: { x: 5, y: 3 }, resolution: DPR }).setOrigin(0.5, 0);
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      let best: Rock | null = null, bd = Infinity;
      for (const rock of rocks) { const d = Math.hypot(rock.x - p.worldX, rock.y - p.worldY); if (d < rock.radius * 1.2 && d < bd) { bd = d; best = rock; } }
      if (best) best.flash = 1;
    });
    this.layout();
  }
  layout(): void {
    if (!this.ground) return; // a resize can arrive before create()
    const camera = this.cameras.main;
    camera.setZoom(DPR);
    camera.centerOn(W / 2, H / 2);
    this.ground.setSize(W, H);
    cam.left = 0; cam.right = W; cam.top = 0; cam.bottom = -H;
    cam.updateProjectionMatrix();
    three.setSize(W * DPR, H * DPR, false);
  }
  update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    this.t += dt;
    if (sunMode === 'cycle') rotationDeg = (rotationDeg + dt * 18) % 360;
    else rotationDeg += (((PRESET[sunMode] - rotationDeg + 540) % 360) - 180) * Math.min(1, dt * 4);
    frame = planetFrame(0, 0, rotationDeg, LIGHT_R, SUN_FIXED);
    const s = frame.sun;
    // Game convention: x right, y down the screen, z up out of the ground. Three here: y up the screen.
    // Keep the sun's compass direction, but cap how overhead it gets for the rocks (a noon sun straight
    // down flattens every facet into one band); the game's day and night still come from daylight.
    const hl = Math.hypot(s.x, s.y) || 1, elev = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(s.z, -1, 1)), 0.3, 0.8);
    sun.position.set((s.x / hl) * Math.cos(elev), (-s.y / hl) * Math.cos(elev), Math.sin(elev)).multiplyScalar(500);
    sun.intensity = 3.2 * frame.daylight;
    shimmerUniforms.uTime.value = this.t;
    shimmerUniforms.uSun.value.copy(sun.position).normalize();
    shimmerUniforms.uDay.value = frame.daylight;
    ambient.intensity = 0.5 + 0.35 * frame.brightness; // low fill so facets keep their contrast
    const tint = Math.round(255 * frame.brightness);
    this.ground.setTint(Phaser.Display.Color.GetColor(tint, tint, Math.min(255, tint + 20)));
    this.ground.tilePositionX += dt * 12;
    const off = shipShadow(s, 1);
    for (const rock of rocks) {
      rock.x += rock.vx * dt; rock.y += rock.vy * dt;
      const m = rock.radius * 1.6;
      if (rock.x < -m) rock.x += W + 2 * m; else if (rock.x > W + m) rock.x -= W + 2 * m;
      if (rock.y < -m) rock.y += H + 2 * m; else if (rock.y > H + m) rock.y -= H + 2 * m;
      rock.group.position.set(rock.x, -rock.y, 0);
      if (tumble) {
        rock.phase += dt * rock.tumbleRate;
        rock.spin.rotation.set(Math.sin(rock.phase * 0.7) * rock.wobble, Math.cos(rock.phase * 0.5) * rock.wobble, rock.spin.rotation.z + rock.spinRate * dt);
      }
      rock.flash = Math.max(0, rock.flash - dt * 6);
      for (const m of rock.mats) m.emissiveIntensity = rock.flash > 0.5 ? 0.85 : 0;
      rock.shadow.visible = showShadows && frame.daylight > 0.02;
      rock.shadow.position.set(rock.x + off.x * rock.radius * 0.55, -(rock.y + off.y * rock.radius * 0.55), -rock.radius * 3);
      rock.shadow.scale.set(rock.radius * 0.95, rock.radius * 0.8, 1);
    }
    shadowMat.opacity = 0.32 * frame.daylight;
    const a = this.t * 0.35, sx = W / 2 + Math.cos(a) * W * 0.3, sy = H / 2 + Math.sin(a) * H * 0.28, so = shipShadow(s, 18);
    this.ship.setPosition(sx, sy).setRotation(a + Math.PI / 2);
    this.shipShadow.setPosition(sx + so.x, sy + so.y).setRotation(a + Math.PI / 2).setAlpha(frame.daylight);
    this.label.setPosition(sx, sy + 26);
  }
}

const phaserScene = new RocksScene('rocks');
const game = new Phaser.Game({
  type: Phaser.WEBGL,
  canvas,
  context: gl as unknown as CanvasRenderingContext2D, // Phaser types this as 2D, but passes a WebGL context through
  width: W * DPR,
  height: H * DPR,
  backgroundColor: '#050b16',
  scale: { mode: Phaser.Scale.NONE },
  scene: phaserScene,
});
canvas.style.width = `${W}px`;
canvas.style.height = `${H}px`;

// Showcase layout: each family as a parent, a medium and a small, plain then rich.
function populate(): void {
  const cols = 6, rows = 3, stages = [0, 1, 2];
  let seed = 1;
  for (let fi = 0; fi < 3; fi++) for (let c = 0; c < cols; c++) {
    const rich = c >= 3, stage = stages[c % 3];
    addRock(seed++, stage, fi, rich, (W * (c + 0.5)) / cols, (H * (fi + 0.6)) / (rows + 0.2));
  }
}
populate();

addEventListener('resize', () => {
  W = innerWidth; H = innerHeight;
  game.scale.resize(W * DPR, H * DPR);
  canvas.style.width = `${W}px`;
  canvas.style.height = `${H}px`;
  phaserScene.layout();
});

// --- Panel -------------------------------------------------------------------------------------------
const btn = (id: string) => document.getElementById(id) as HTMLButtonElement;
btn('outline').onclick = () => { const on = !outlineMeshes[0].visible; outlineMeshes.forEach((o) => (o.visible = on)); btn('outline').classList.toggle('on', on); };
btn('shadow').onclick = () => { showShadows = !showShadows; btn('shadow').classList.toggle('on', showShadows); };
btn('tumble').onclick = () => { tumble = !tumble; btn('tumble').classList.toggle('on', tumble); };
const MODES: SunMode[] = ['cycle', 'noon', 'dusk', 'night'];
const setSun = (m: SunMode) => { sunMode = m; btn('sun').textContent = `Sun: ${m}`; };
btn('sun').onclick = () => setSun(MODES[(MODES.indexOf(sunMode) + 1) % MODES.length]);
const stats = document.getElementById('stats')!;
let fps = 60, last = performance.now();
(function tick(now: number) {
  fps += (1000 / Math.max(1, now - last) - fps) * 0.05;
  last = now;
  const info = three.info.render;
  stats.textContent = `${Math.round(fps)} fps · ${info.calls} three draws · ${(info.triangles / 1000).toFixed(1)}k tris\nsun height ${frame.sun.z.toFixed(2)} · daylight ${frame.daylight.toFixed(2)}`;
  requestAnimationFrame(tick);
})(performance.now());

// Handle for the Playwright check.
Object.assign(window, { __rocks: { coverage: () => rocks.map((rk) => { rk.group.updateMatrixWorld(true); const box = new THREE.Box3(); let min = Infinity; const pts: THREE.Vector3[] = []; rk.spin.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || m.material === outlineMat || m.material === fineOutlineMat) return; const pos = m.geometry.attributes.position; for (let i = 0; i + 2 < pos.count; i += 3) { const t = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, i + k).applyMatrix4(m.matrixWorld)); for (let e = 0; e < 3; e++) for (let q = 0; q <= 8; q++) pts.push(t[e].clone().lerp(t[(e + 1) % 3], q / 8)); } }); const bins = new Array(36).fill(0); for (const p of pts) { const dx = p.x - rk.group.position.x, dy = p.y - rk.group.position.y, b = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (Math.PI * 2)) * 36) % 36; bins[b] = Math.max(bins[b], Math.hypot(dx, dy)); } min = Math.min(...bins); void box; /* drawn reach per 10 degree slice, as a share of the hitbox radius */ return +(min / rk.radius).toFixed(2); }), setSun, fps: () => Math.round(fps), info: () => ({ ...three.info.render }), frame: () => frame } });
