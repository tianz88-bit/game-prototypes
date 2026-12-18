// Space Tavern station (owner, 18 December 2026: "a 3D model made by you, scrappy, but still
// functional. It rotates as a centre piece. In the warp screen it's a static floating model").
// Built in code from boxes and prisms like the nexus and towers (buildings3d.ts): cel bands, navy
// ink outline, unlit glow for windows and lamps, drawn through a Phaser Extern on the shared WebGL2
// context. The station takes the place of the planet surface in Tavern flight.
// Model space: z up, world units at scale 1; the habitat ring is 230 units out.
import Phaser from 'phaser';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bands, outlineMaterial, threeFor } from './rocks3d';
import { buildings3dAvailable } from './buildings3d';
import { TUNE } from '../../sim/tune';

/** Where the station sits in the Tavern (world units): the middle of the map. */
export const STATION_AT = { x: TUNE.world.width / 2, y: TUNE.world.height / 2 };
/** Rough screen radius of the model at scale 1 (solar arms included), for culling and labels. */
export const STATION_REACH = 420;

const STEEL = 0x8d96a3, PALE = 0xb7bcc4, DARK = 0x4f5866, RUST = 0x8a5a44, PANEL = 0x24406e;
const WARM = 0xffcf7a, NEON = 0xffa940, CYAN = 0x6fe6ff, RED = 0xff4a3a;

interface Model { body: THREE.BufferGeometry; hull: THREE.BufferGeometry; glow: THREE.BufferGeometry }

function paint(g: THREE.BufferGeometry, colour: number): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g.clone();
  for (const name of ['normal', 'uv']) if (out.getAttribute(name)) out.deleteAttribute(name);
  const n = out.attributes.position.count, arr = new Float32Array(n * 3), c = new THREE.Color(colour);
  for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return out;
}
/** Upright prism between two lifts. */
function prism(sides: number, r0: number, r1: number, z0: number, z1: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r1, r0, Math.max(0.01, z1 - z0), sides, 1);
  g.rotateX(Math.PI / 2);
  g.translate(0, 0, (z0 + z1) / 2);
  return g;
}
/** Box placed by its bottom centre at polar (radius, angle), its long side along the angle. */
function polarBox(lx: number, ly: number, lz: number, radius: number, angle: number, z0: number, tangent = false): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(lx, ly, lz);
  g.translate(0, 0, lz / 2);
  g.rotateZ(angle + (tangent ? Math.PI / 2 : 0));
  g.translate(Math.cos(angle) * radius, Math.sin(angle) * radius, z0);
  return g;
}
function rng(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

function stationModel(): Model {
  const body: THREE.BufferGeometry[] = [], hull: THREE.BufferGeometry[] = [], glow: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, colour: number, ink = true): void => {
    body.push(paint(g, colour));
    if (ink) {
      const h = g.clone();
      for (const name of ['normal', 'uv']) if (h.getAttribute(name)) h.deleteAttribute(name);
      const m = mergeVertices(h, 1e-3);
      m.computeVertexNormals();
      hull.push(m);
    }
  };
  const light = (g: THREE.BufferGeometry, colour: number): void => { glow.push(paint(g, colour)); };
  const r = rng(4242);

  // Hub: an octagonal drum, a collar, a top deck and a glass dome (the tavern itself).
  add(prism(8, 80, 72, 0, 46), STEEL);
  add(prism(8, 88, 88, 18, 27), DARK);
  add(prism(8, 64, 58, 46, 54), PALE);
  const dome = new THREE.SphereGeometry(40, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.rotateX(Math.PI / 2);
  dome.translate(0, 0, 54);
  add(dome, 0x31475e);
  for (let i = 0; i < 8; i++) light(polarBox(4, 18, 6, 66, (i + 0.5) * Math.PI / 4, 34, true), WARM);
  // Neon sign over the main dock, and a ring of lamps round the dome.
  light(polarBox(10, 60, 9, 92, -Math.PI / 2, 30, true), NEON);
  for (let i = 0; i < 6; i++) light(polarBox(5, 5, 4, 44, i * Math.PI / 3, 56), CYAN);
  // Scrap on the deck: crates and a patched plate.
  for (let i = 0; i < 4; i++) add(polarBox(12 + r() * 10, 10 + r() * 8, 6 + r() * 6, 48 + r() * 8, r() * Math.PI * 2, 54), [RUST, DARK, PALE][i % 3]);

  // Mast with a dish and a red beacon.
  add(prism(6, 6, 4, 54, 150), PALE);
  const dish = new THREE.ConeGeometry(18, 10, 10, 1, true);
  dish.rotateX(-Math.PI / 2);
  dish.translate(10, 0, 118);
  add(dish, STEEL);
  light(polarBox(8, 8, 8, 0, 0, 150), RED);

  // Spokes out to the habitat ring.
  for (let i = 0; i < 4; i++) add(polarBox(140, 14, 12, 150, i * Math.PI / 2 + Math.PI / 4, 18), DARK);

  // Habitat ring: 20 mismatched segments, most with lit windows, a few dark or patched.
  const seg = 20, ring = 230;
  for (let i = 0; i < seg; i++) {
    const a = i * Math.PI * 2 / seg, roll = r();
    const colour = roll < 0.12 ? RUST : i % 2 ? STEEL : PALE, h = 24 + (roll > 0.85 ? 8 : 0);
    add(polarBox(36, 2 * Math.PI * ring / seg - 3, h, ring, a, 12), colour);
    if (roll > 0.18) light(polarBox(3, 40, 5, ring + 19, a, 22, true), WARM);
    if (roll > 0.7) add(polarBox(14, 16, 8, ring - 4, a + 0.04, 12 + h), roll > 0.9 ? RUST : DARK);
  }

  // Solar arms: a truss each way and three panels per side.
  for (const a of [0, Math.PI]) {
    add(polarBox(170, 10, 8, 335, a, 20), DARK);
    for (let j = 0; j < 3; j++) {
      const d = 285 + j * 50;
      add(polarBox(40, 80, 3, d, a, 26), PANEL);
      light(polarBox(2, 80, 1, d, a, 29.2), 0x5d84c4);
    }
  }
  // Docking arms with cyan tip lamps and amber approach lights on the tops of the docking collars.
  for (const a of [1.05, 2.6, 4.3]) {
    add(polarBox(70, 20, 14, 285, a, 16), STEEL);
    add(polarBox(16, 28, 18, 322, a, 14), DARK);
    light(polarBox(6, 6, 6, 334, a, 32), CYAN);
    for (const offset of [-.026, .026]) {
      light(polarBox(10, 3, 1, 322, a + offset, 32), NEON);
    }
  }

  const b = mergeGeometries(body)!;
  b.computeVertexNormals();
  return { body: b, hull: mergeGeometries(hull)!, glow: mergeGeometries(glow)! };
}
let shared: Model | null = null;

/** How the station is placed this frame. */
export interface StationPose {
  at: { x: number; y: number; scale: number; visible: boolean };
  /** Turn about its own axis (radians, screen direction). */
  spin: number;
  /** Lean back toward the viewer (radians): 0 in flight (top-down), about 0.9 on the Warp map. */
  tilt?: number;
  /** Screen-space outward lean per unit height (flight), as for the buildings. */
  lean?: { x: number; y: number };
  sun?: { x: number; y: number; z: number };
  daylight?: number;
  brightness?: number;
  /** Use the rolled orientation (see roll) in place of tilt and spin: the Tavern's "planet" in flight. */
  rolled?: boolean;
}

export class Station3D {
  private readonly scene3 = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(0, 1, 0, -1, -4000, 4000);
  private readonly sun = new THREE.DirectionalLight('#fff3dc', 3);
  private readonly ambient = new THREE.AmbientLight('#8796c4', 1.2);
  private readonly bodyMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: bands });
  private readonly glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  private readonly ink = outlineMaterial(2);
  private readonly group = new THREE.Group();
  private readonly extern: Phaser.GameObjects.Extern;
  private readonly three: THREE.WebGLRenderer;
  private shown = false;
  private sunAt = { x: -0.6, y: -0.5, z: 0.6 };
  private daylight = 1;
  private brightness = 1;
  /** Orientation built up by roll(): the station turns under the pilot like a planet's surface. */
  private readonly orient = new THREE.Quaternion();

  /** Null where the 3D buildings cannot run (Canvas, WebGL1, ?buildings3d=0): callers draw a flat stand-in. */
  static create(scene: Phaser.Scene, depth: number): Station3D | null {
    if (!buildings3dAvailable(scene)) return null;
    const r = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
    return new Station3D(scene, threeFor(r.gl as WebGL2RenderingContext, scene.game.canvas), depth);
  }

  private constructor(scene: Phaser.Scene, three: THREE.WebGLRenderer, depth: number) {
    this.three = three;
    this.cam.position.z = 2000;
    shared ??= stationModel();
    const body = new THREE.Mesh(shared.body, this.bodyMat);
    body.add(new THREE.Mesh(shared.hull, this.ink));
    this.group.add(body, new THREE.Mesh(shared.glow, this.glowMat));
    this.group.matrixAutoUpdate = false;
    this.scene3.add(this.sun, this.sun.target, this.ambient, this.group);
    const ext = scene.add.extern().setDepth(depth) as Phaser.GameObjects.Extern & { render: (r: Phaser.Renderer.WebGL.WebGLRenderer, c: Phaser.Cameras.Scene2D.Camera) => void };
    ext.render = (r, c) => this.render(r, c);
    this.extern = ext;
  }

  draw(p: StationPose): void {
    this.shown = p.at.visible && p.at.scale > 0.005;
    if (!this.shown) return;
    const k = p.at.scale, lean = p.lean ?? { x: 0, y: 0 };
    // Screen y is down and three's is up: place, shear by height (lean), tilt back, then spin.
    const place = new THREE.Matrix4().set(
      k, 0, k * lean.x, p.at.x,
      0, k, -k * lean.y, -p.at.y,
      0, 0, k, 0,
      0, 0, 0, 1);
    if (p.rolled) this.group.matrix.copy(place.multiply(new THREE.Matrix4().makeRotationFromQuaternion(this.orient)).multiply(new THREE.Matrix4().makeRotationZ(-p.spin)));
    else {
      const tilt = new THREE.Matrix4().makeRotationX(-(p.tilt ?? 0));
      const spin = new THREE.Matrix4().makeRotationZ(-p.spin);
      this.group.matrix.copy(place.multiply(tilt).multiply(spin));
    }
    this.group.matrixWorldNeedsUpdate = true;
    if (p.sun) this.sunAt = p.sun;
    this.daylight = Math.max(0, Math.min(1, p.daylight ?? 1));
    this.brightness = Math.max(0.3, Math.min(1.2, p.brightness ?? 1));
  }

  /**
   * Roll the station as if it were a globe under the viewer: (sx, sy) is the screen direction the
   * surface facing the viewer moves in (y down), `angle` the turn in radians (ground distance / radius).
   */
  roll(sx: number, sy: number, angle: number): void {
    const l = Math.hypot(sx, sy);
    if (!(l > 1e-6) || !(Math.abs(angle) > 1e-7)) return;
    // Three's y is up. The front point (0, 0, 1) moves along (sx, -sy, 0): axis = z x motion.
    const axis = new THREE.Vector3(sy / l, sx / l, 0);
    this.orient.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, angle)).normalize();
  }

  /** Screen angle of the station's own x axis after rolling (flat fallback and tests). */
  rolledFacing(): number {
    const v = new THREE.Vector3(1, 0, 0).applyQuaternion(this.orient);
    return Math.atan2(-v.y, v.x);
  }

  /** The orientation as [x, y, z, w] (test hook). */
  orientation(): number[] { return this.orient.toArray() as number[]; }

  hide(): void { this.shown = false; }
  visible(): boolean { return this.shown; }

  destroy(): void {
    this.extern.destroy();
    this.bodyMat.dispose(); this.glowMat.dispose(); this.ink.dispose();
  }

  private render(renderer: Phaser.Renderer.WebGL.WebGLRenderer, camera: Phaser.Cameras.Scene2D.Camera): void {
    if (!this.shown) return;
    // Lit like the buildings, but the station keeps its own lights on at night.
    const s = this.sunAt, hl = Math.hypot(s.x, s.y) || 1, elev = 0.7;
    this.sun.position.set((s.x / hl) * Math.cos(elev), (-s.y / hl) * Math.cos(elev), Math.sin(elev)).multiplyScalar(500);
    this.sun.intensity = 2.6 * Math.max(0.35, this.daylight) * this.brightness;
    this.ambient.intensity = 1.3 * this.brightness;
    const wv = camera.worldView;
    this.cam.left = wv.x; this.cam.right = wv.right; this.cam.top = -wv.y; this.cam.bottom = -wv.bottom;
    this.cam.updateProjectionMatrix();
    renderer.pipelines.clear();
    const t = this.three;
    t.resetState();
    t.setViewport(camera.x, renderer.height - camera.y - camera.height, camera.width, camera.height);
    t.clearDepth();
    t.render(this.scene3, this.cam);
    t.resetState();
    renderer.pipelines.rebind();
  }
}

/** Flat stand-in where 3D cannot run: a ring, spokes and a hub, turning. */
export function drawFlatStation(g: Phaser.GameObjects.Graphics, x: number, y: number, k: number, spin: number): void {
  g.lineStyle(Math.max(2, 18 * k), STEEL, 1).strokeCircle(x, y, 230 * k);
  for (let i = 0; i < 4; i++) {
    const a = spin + i * Math.PI / 2 + Math.PI / 4;
    g.lineStyle(Math.max(1, 8 * k), DARK, 1).lineBetween(x + Math.cos(a) * 80 * k, y + Math.sin(a) * 80 * k, x + Math.cos(a) * 220 * k, y + Math.sin(a) * 220 * k);
  }
  for (const a of [spin, spin + Math.PI]) {
    g.lineStyle(Math.max(1, 6 * k), DARK, 1).lineBetween(x + Math.cos(a) * 240 * k, y + Math.sin(a) * 240 * k, x + Math.cos(a) * 410 * k, y + Math.sin(a) * 410 * k);
  }
  g.fillStyle(STEEL, 1).fillCircle(x, y, 78 * k);
  g.fillStyle(0x31475e, 1).fillCircle(x, y, 40 * k);
  g.fillStyle(NEON, 1).fillRect(x - 30 * k, y + 86 * k, 60 * k, 8 * k);
}
