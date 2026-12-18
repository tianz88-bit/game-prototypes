// Space Tavern station (owner, 18 December 2026: "a 3D model made by you, scrappy, but still
// functional. It rotates as a centre piece. In the warp screen it's a static floating model").
// Built in code from boxes and prisms like the nexus and towers (buildings3d.ts): cel bands, navy
// ink outline, unlit glow for windows and lamps, drawn through a Phaser Extern on the shared WebGL2
// context. The station takes the place of the planet surface in Tavern flight.
// Model space: x along the docking pier, z up, world units at scale 1.
import Phaser from 'phaser';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { bands, outlineMaterial, threeFor } from './rocks3d';
import { buildings3dAvailable } from './buildings3d';
import { TUNE } from '../../sim/tune';

/** Where the station sits in the Tavern (world units): the middle of the map. */
export const STATION_AT = { x: TUNE.world.width / 2, y: TUNE.world.height / 2 };
/** Rough screen radius of the model at scale 1 (dock included), for culling and labels. */
export const STATION_REACH = 420;

const STEEL = 0x74838d, PALE = 0xc0ab8d, DARK = 0x374552, RUST = 0xa45738;
const GOLD = 0xc79048, GLASS = 0x263e49, PANEL = 0x315a70, INK = 0x0e1728;
const WARM = 0xffd890, NEON = 0xffac59, CYAN = 0x86e4ed;

type Point = readonly [number, number];
const SPINE: Point[] = [[-316, -54], [-264, -106], [64, -106], [167, -63], [168, 75], [80, 124], [-231, 124], [-316, 58]];
const LOWER_DOCK: Point[] = [[99, -73], [314, -73], [393, -47], [393, -16], [287, -12], [96, -27]];
const UPPER_DOCK: Point[] = [[123, 48], [288, 82], [317, 108], [289, 137], [99, 101]];
const LOUNGE: Point[] = [[-176, -107], [-145, -163], [50, -163], [111, -116], [83, -47], [-147, -47]];
const SOLAR: Point[] = [[-272, 235], [-106, 235], [-127, 329], [-228, 329], [-275, 287]];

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
/** Box placed by its bottom centre on the deck grid. */
function box(lx: number, ly: number, lz: number, x: number, y: number, z0: number): THREE.BufferGeometry {
  return polarBox(lx, ly, lz, 0, 0, z0).translate(x, y, 0);
}

function slab(points: Point[], z0: number, z1: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(shape, { depth: z1 - z0, bevelEnabled: false }).translate(0, 0, z0);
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
  // Armoured spine and staggered pier jaws frame an open approach lane.
  add(slab(SPINE, -42, 25), STEEL);
  add(slab(SPINE.map(([x, y]) => [x * .94, y * 1.05]), -15, 5), DARK);
  add(slab(LOWER_DOCK, -26, 26), RUST);
  add(slab(UPPER_DOCK, -22, 23), STEEL);
  add(box(43, 61, 72, 359, -43, -42), PALE);
  add(box(45, 61, 59, 280, 102, -30), GOLD);
  add(box(25, 105, 40, 159, 8, -22), GLASS);
  for (const x of [211, 251, 291]) {
    light(box(22, 7, 3, x, -32 + (x - 211) * .08, 26), NEON);
    light(box(22, 7, 3, x, -32 + (x - 211) * .08, -29), NEON);
  }
  light(box(6, 28, 8, 383, -44, 22), CYAN);
  light(box(7, 28, 7, 299, 105, 24), CYAN);
  light(box(8, 50, 10, 173, 8, -5), WARM);

  // The lounge overhangs the public side. Dark window mullions divide the warm glass.
  add(slab(LOUNGE, 17, 84), GLASS);
  add(slab(LOUNGE, 84, 101), PALE);
  add(box(211, 24, 12, -51, -151, 21), RUST);
  for (const x of [-120, -82, -44, -6, 32]) {
    light(box(29, 4, 37, x, -164, 42), WARM);
  }
  light(polarBox(4, 43, 22, 0, -.91, 49, true).translate(82, -141, 0), NEON);
  add(box(175, 56, 9, -48, -112, 101), GLASS);
  for (const x of [-107, -68, -29, 10]) light(box(28, 40, 3, x, -112, 110), WARM);
  // Amber fascia and a small sign, visible from the top and from the dock.
  add(box(94, 18, 15, -49, -164, 84), RUST);
  light(box(78, 5, 7, -49, -174, 88), NEON);
  light(box(78, 5, 2, -49, -169, 99), NEON);

  // An exposed airlock and utility cabinets tie the public deck to the dock.
  add(box(62, 64, 34, 89, 48, 24), PALE);
  add(box(37, 39, 12, 91, 48, 58), DARK);
  light(box(32, 7, 3, 91, 48, 70), WARM);
  add(box(9, 44, 24, 121, 48, 28), GLASS, false);
  light(box(3, 31, 5, 126, 48, 47), NEON);
  for (const x of [-118, -82, -46]) {
    add(box(27, 45, 14, x, 79, 25), x === -82 ? RUST : DARK);
    add(box(13, 30, 4, x, 79, 39), STEEL, false);
  }

  // Stepped service tower with a short dish mast and a salvaged freight rack.
  add(prism(6, 53, 49, 23, 102).translate(-203, 37, 0), RUST);
  add(prism(6, 56, 45, 102, 124).translate(-203, 37, 0), PALE);
  add(prism(6, 9, 5, 122, 172).translate(-214, 42, 0), DARK);
  add(box(25, 13, 34, -171, 44, 113), DARK);
  add(prism(8, 14, 29, 0, 11).rotateY(-.45).translate(-162, 44, 136), STEEL);
  light(box(8, 8, 8, -214, 42, 172), NEON);
  light(box(4, 30, 9, -249, 36, 84), WARM);
  for (const [x, y, z, c] of [[-266, -35, 51, GOLD], [-222, -47, 64, STEEL], [-247, -81, 47, RUST]]) {
    add(box(39, 30, z - 24, x, y, 24), c);
    add(box(6, 31, z - 28, x - 9, y, 28), DARK, false);
  }

  // Offset solar wing with exposed outriggers and stripes on both faces.
  for (const x of [-201, -151]) add(box(18, 164, 19, x, 174, -8), DARK);
  add(slab(SOLAR, -9, 8), PANEL);
  for (const y of [249, 271, 293, 315]) {
    const left = y > 293 ? -250 : -267;
    const right = -112 - (y - 249) * .24;
    for (const z of [-11, 8]) add(box(right - left, 4, 2, (left + right) / 2, y, z), STEEL, false);
  }
  add(box(85, 25, 19, -187, 318, -11), DARK);
  light(box(14, 8, 9, -190, 332, -3), CYAN);

  // Belly service module, heat exchanger, and recessed amber machinery on a dropped keel.
  add(box(185, 94, 42, -35, -5, -77), DARK);
  add(prism(6, 45, 67, -136, -68).translate(-51, -11, 0), RUST);
  add(prism(6, 36, 38, -143, -132).translate(-51, -11, 0), PALE);
  light(prism(6, 23, 23, -145, -140).translate(-51, -11, 0), WARM);
  add(box(109, 79, 46, -199, -10, -79), RUST);
  add(box(108, 69, 8, -199, -10, -85), PANEL);
  for (const y of [-45, 49]) {
    add(prism(6, 13, 20, -106, -65).translate(-119, y, 0), STEEL);
    light(box(14, 14, 4, -119, y, -109), CYAN);
  }
  add(box(140, 24, 18, 219, 65, -36), DARK);
  add(box(137, 24, 18, 240, -55, -41), DARK);
  for (const x of [-238, -216, -194, -172, -150]) add(box(7, 73, 14, x, -10, -92), PALE);
  for (const y of [-43, 33]) {
    add(box(113, 16, 38, 56, y, -70), STEEL);
    light(box(90, 6, 6, 56, y, -73), NEON);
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

/** Top-view stand-in using the same hull, dock gap and offset solar wing. */
export function drawFlatStation(g: Phaser.GameObjects.Graphics, x: number, y: number, k: number, spin: number): void {
  const c = Math.cos(spin) * k, s = Math.sin(spin) * k;
  const polygon = (points: Point[], colour: number, ink = true): void => {
    const screen = points.map(([dx, dy]) => ({ x: x + dx * c + dy * s, y: y + dx * s - dy * c }));
    g.fillStyle(colour, 1).fillPoints(screen, true);
    if (ink) g.lineStyle(Math.max(1, 3 * k), INK, 1).strokePoints(screen, true);
  };
  const plate = (dx: number, dy: number, w: number, h: number, colour: number, ink = true): void =>
    polygon([[dx, dy], [dx + w, dy], [dx + w, dy + h], [dx, dy + h]], colour, ink);

  plate(-210, 98, 18, 149, DARK);
  plate(-160, 98, 18, 149, DARK);
  polygon(SOLAR, PANEL);
  for (const y of [249, 271, 293, 315]) {
    const left = y > 293 ? -250 : -267;
    plate(left, y, -112 - (y - 249) * .24 - left, 4, STEEL, false);
  }
  plate(-230, 306, 85, 25, DARK);
  plate(-197, 329, 14, 8, CYAN, false);

  polygon(SPINE, STEEL);
  polygon(UPPER_DOCK, STEEL);
  polygon(LOWER_DOCK, RUST);
  plate(257, 72, 45, 61, GOLD);
  plate(338, -73, 43, 61, PALE);
  plate(146, -44, 25, 99, GLASS);
  for (const dx of [211, 251, 291]) plate(dx - 11, -35 + (dx - 211) * .08, 22, 7, NEON, false);
  plate(377, -58, 9, 28, CYAN, false);
  plate(296, 91, 7, 28, CYAN, false);

  plate(58, 16, 62, 64, PALE);
  plate(73, 28, 37, 39, DARK);
  plate(75, 45, 32, 6, WARM, false);
  for (const dx of [-118, -82, -46]) plate(dx - 13, 56, 27, 45, dx === -82 ? RUST : DARK);
  plate(-285, -50, 39, 30, GOLD);
  plate(-241, -62, 39, 30, DARK);
  plate(-266, -96, 39, 30, RUST);
  polygon(Array.from({ length: 6 }, (_, i): Point => [
    -203 + Math.cos(i * Math.PI / 3 - Math.PI / 2) * 51,
    37 + Math.sin(i * Math.PI / 3 - Math.PI / 2) * 51,
  ]), PALE);
  plate(-223, 35, 18, 14, RUST);
  plate(-218, 38, 8, 8, NEON, false);

  polygon(LOUNGE, PALE);
  plate(-135, -140, 175, 56, GLASS);
  for (const dx of [-107, -68, -29, 10]) plate(dx - 14, -132, 28, 40, WARM, false);
  plate(-96, -173, 94, 18, RUST);
  plate(-88, -172, 78, 5, NEON, false);
}
