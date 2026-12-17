// 3D nexus and tower models (owner, 17 December 2026: "3D models you build them").
// Built in code like the rocks (rocks3d.ts): cel bands, navy ink outline, the game's sun, drawn
// through a Phaser Extern on the shared WebGL2 context at the painted rig's depth. The painted
// BuildingRigs stays the fallback for Canvas and WebGL1 and keeps the ground shadows, health bar,
// muzzle flashes and destruction debris, so this file only replaces the raised parts.
// Same pose contract as the painted rig: foundation point, scale, ground basis, foreshortening and
// the radial stack lean, so lifts, barrel tips and bounds line up with towerMuzzle().
import Phaser from 'phaser';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clientTune } from '../clientTune';
import { bands, outlineMaterial } from './rocks3d';
import { clanArtColours } from './buildingMaterials';
import { TOWER_BARREL_LIFT, TOWER_HEAD_LIFT } from './buildingGeometry';
import type { BuildingRigPose } from './buildingGeometry';

export type BuildingStage = 'healthy' | 'damaged' | 'critical' | 'destroyed';
type Kind = 'nexus' | 'turret';
const DEPTH = 16;
const CREAM = 0xf0ddbc;
const BARREL = 0xeadfbd;
const SCORCH = 0x241d26;
const EMBER = 0xff8a4a;
const WRECK = { base: 0x3b3a42, deck: 0x4a4851, dark: 0x2a2930, metal: 0x5c5a60 };

/** True when the 3D buildings can run: WebGL2, the live switch on, and no ?buildings3d=0 override. */
export function buildings3dAvailable(scene: Phaser.Scene): boolean {
  const r = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  if (scene.game.renderer.type !== Phaser.WEBGL || typeof WebGL2RenderingContext === 'undefined' || !(r.gl instanceof WebGL2RenderingContext)) return false;
  const q = new URLSearchParams(location.search);
  if (q.get('buildings3d') === '0' || q.get('rocks3d') === '0') return false;
  return clientTune.render.buildings3d === 1;
}

// --- Geometry kit ----------------------------------------------------------------------------------
// Model space: x forward (aim), y left, z up, in world units at scale 1. Lifts match buildingGeometry.
interface Model { body: THREE.BufferGeometry; hull: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null }
class Kit {
  private body: THREE.BufferGeometry[] = [];
  private hull: THREE.BufferGeometry[] = [];
  private glow: THREE.BufferGeometry[] = [];
  /** A solid part; ink=false for flat decals (scorch, trim) that should not get their own outline. */
  add(g: THREE.BufferGeometry, colour: number, ink = true): this {
    this.body.push(prep(g, colour));
    if (ink) {
      const h = g.clone();
      for (const name of ['normal', 'uv', 'color']) if (h.getAttribute(name)) h.deleteAttribute(name);
      const merged = mergeVertices(h, 1e-3);
      merged.computeVertexNormals();
      this.hull.push(merged);
    }
    return this;
  }
  light(g: THREE.BufferGeometry, colour: number): this { this.glow.push(prep(g, colour)); return this; }
  build(): Model {
    const body = mergeGeometries(this.body)!;
    body.computeVertexNormals();
    return { body, hull: this.hull.length ? mergeGeometries(this.hull)! : null, glow: this.glow.length ? mergeGeometries(this.glow)! : null };
  }
}
function prep(g: THREE.BufferGeometry, colour: number): THREE.BufferGeometry {
  const out = g.index ? g.toNonIndexed() : g.clone();
  for (const name of ['normal', 'uv']) if (out.getAttribute(name)) out.deleteAttribute(name);
  const n = out.attributes.position.count, arr = new Float32Array(n * 3), c = new THREE.Color(colour);
  for (let i = 0; i < n; i++) c.toArray(arr, i * 3);
  out.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return out;
}
/** Upright prism (z axis) between two lifts; corners at multiples of 2π/sides (a hex points forward). */
function prism(sides: number, rBottom: number, rTop: number, z0: number, z1: number, turn = Math.PI / 2): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rTop, rBottom, Math.max(0.01, z1 - z0), sides, 1);
  g.rotateX(Math.PI / 2);
  g.rotateZ(turn);
  g.translate(0, 0, (z0 + z1) / 2);
  return g;
}
/** Box lx (forward) x ly x lz, placed by its bottom centre, turned about z, optionally tipped. */
function block(lx: number, ly: number, lz: number, x: number, y: number, z0: number, turn = 0, tipX = 0, tipY = 0): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(lx, ly, lz);
  g.translate(0, 0, lz / 2);
  if (tipX) g.rotateX(tipX);
  if (tipY) g.rotateY(tipY);
  g.rotateZ(turn);
  g.translate(x, y, z0);
  return g;
}
/** Flat polygon (model xy) extruded between two lifts. */
function slab(points: [number, number][], z0: number, z1: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.01, z1 - z0), bevelEnabled: false });
  g.translate(0, 0, z0);
  return g;
}
/** Horizontal tube along x (barrels), from x0 to x1 at lift z and lateral y. */
function tube(r: number, x0: number, x1: number, y: number, z: number, sides = 8): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, x1 - x0, sides, 1);
  g.rotateZ(-Math.PI / 2);
  g.translate((x0 + x1) / 2, y, z);
  return g;
}
/** Thin strips along the edges of a regular polygon (cream bevels on decks). */
function edgeTrim(kit: Kit, sides: number, apothem: number, z: number, width: number, colour: number, turn = 0): void {
  const r = apothem / Math.cos(Math.PI / sides), length = 2 * r * Math.sin(Math.PI / sides) * 0.92;
  for (let i = 0; i < sides; i++) {
    const a = turn + (i + 0.5) * (Math.PI * 2 / sides);
    kit.add(block(width, length, 1.6, Math.cos(a) * (apothem - width / 2), Math.sin(a) * (apothem - width / 2), z, a), colour, false);
  }
}
function rng(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
/** Irregular dark scorch plates resting on a deck. */
function scorch(kit: Kit, r: () => number, count: number, reach: number, z: number, size: number): void {
  for (let i = 0; i < count; i++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * reach, s = size * (0.6 + r() * 0.8);
    kit.add(block(s, s * (0.5 + r() * 0.6), 0.8, Math.cos(a) * d, Math.sin(a) * d, z, r() * Math.PI), SCORCH, false);
  }
}

// --- Nexus: a stepped hex plinth, a reactor drum, a tall core and a crown with a floating core ----
function nexusModel(clan: number, stage: BuildingStage): Model {
  const c = clanArtColours(clan), kit = new Kit(), r = rng(clan * 31 + stage.length * 7);
  if (stage === 'destroyed') {
    const w = rng(99);
    kit.add(prism(6, 130, 126, 0, 10), WRECK.base).add(prism(6, 116, 108, 10, 15), WRECK.deck);
    kit.add(prism(8, 78, 70, 15, 26), WRECK.dark);
    for (let i = 0; i < 9; i++) {
      const a = w() * Math.PI * 2, d = 30 + w() * 70;
      kit.add(block(22 + w() * 34, 12 + w() * 20, 6 + w() * 12, Math.cos(a) * d, Math.sin(a) * d, 13, w() * Math.PI, (w() - 0.5) * 0.7, (w() - 0.5) * 0.7), i % 3 ? WRECK.metal : WRECK.dark);
    }
    for (let i = 0; i < 4; i++) { const a = i * 1.7 + 0.4; kit.add(block(10, 26, 30 - i * 5, Math.cos(a) * 52, Math.sin(a) * 52, 24, a, 0.5, -0.4), WRECK.deck); }
    scorch(kit, w, 10, 110, 15, 24);
    for (let i = 0; i < 5; i++) { const a = w() * Math.PI * 2, d = w() * 60; kit.light(block(4, 4, 2, Math.cos(a) * d, Math.sin(a) * d, 26), EMBER); }
    return kit.build();
  }
  const hurt = stage !== 'healthy', critical = stage === 'critical';
  // Plinth (lift 0): base step, enamel deck, cream bevel and six corner pylons with lamps.
  kit.add(prism(6, 130, 126, 0, 10), c.shade).add(prism(6, 118, 112, 10, 20), c.hull);
  edgeTrim(kit, 6, 96, 20, 6, CREAM);
  kit.add(prism(6, 88, 88, 20, 21.5), c.dark, false);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3;
    kit.add(block(16, 16, 30, Math.cos(a) * 120, Math.sin(a) * 120, 0, a), c.structure);
    kit.light(block(7, 7, 2, Math.cos(a) * 120, Math.sin(a) * 120, 30, a), c.glow);
  }
  // Reactor (lift 45): structural drum, enamel ring and side vents.
  kit.add(prism(8, 78, 76, 20, 40), c.structure);
  kit.add(prism(6, 95, 88, 40, 54), c.mid).add(prism(6, 80, 80, 54, 56), c.hull);
  edgeTrim(kit, 6, 74, 56, 4, CREAM);
  for (let i = 0; i < 6; i++) {
    const a = i * Math.PI / 3 + Math.PI / 6;
    kit.light(block(3, 22, 6, Math.cos(a) * 82, Math.sin(a) * 82, 44, a), critical && i % 2 ? EMBER : c.glow);
  }
  // Core column (to lift 100) with dark collars and light strips.
  kit.add(prism(8, 40, 40, 56, 90), c.structure);
  kit.add(prism(8, 44, 44, 62, 65), c.dark).add(prism(8, 44, 44, 80, 83), c.dark);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 8; kit.light(block(2, 5, 14, Math.cos(a) * 40, Math.sin(a) * 40, 66, a), c.glow); }
  // Crown (lift 100): flared dish, enamel ring, housing and three cream fins.
  kit.add(prism(6, 58, 90, 88, 100), c.hull).add(prism(6, 74, 72, 100, 104), c.mid);
  kit.add(prism(6, 30, 26, 100, 109), c.dark);
  const fins = critical ? 1 : hurt ? 2 : 3;
  for (let i = 0; i < fins; i++) { const a = i * Math.PI * 2 / 3 + Math.PI / 2; kit.add(block(30, 8, 12, Math.cos(a) * 52, Math.sin(a) * 52, 100, a), CREAM); }
  if (!critical) {
    const core = new THREE.IcosahedronGeometry(hurt ? 14 : 18, 0);
    core.translate(0, 0, 126);
    kit.light(core, hurt ? 0xffb36b : c.light);
    kit.light(prism(6, 10, 10, 109, 111), c.glow);
  } else kit.light(prism(6, 12, 12, 109, 111), EMBER);
  if (hurt) {
    scorch(kit, r, critical ? 12 : 6, 100, 21.6, 22);
    scorch(kit, r, critical ? 5 : 2, 64, 104.1, 16);
    if (critical) kit.add(block(26, 18, 8, -50, 34, 104, 0.6, 0.4, 0.3), c.shade);
  }
  return kit.build();
}

// --- Tower: hex foundation, two-stage column, rotating head with twin barrels ----------------------
function towerBase(clan: number, stage: BuildingStage): Model {
  const c = clanArtColours(clan), kit = new Kit();
  if (stage === 'destroyed') {
    const w = rng(7);
    kit.add(prism(6, 22, 21, 0, 6), WRECK.base).add(prism(6, 19, 17, 6, 9), WRECK.deck);
    kit.add(block(14, 14, 12, 1, -1, 8, 0.3, 0.35, -0.2), WRECK.dark);
    kit.add(block(30, 20, 7, 14, 10, 4, 0.9, 0.5, 0.25), WRECK.metal);
    for (let i = 0; i < 3; i++) kit.add(block(5, 14, 3, -10 + i * 8, -12 + i * 6, 8, w() * 3, 0.4, 0.4), WRECK.metal);
    kit.light(block(3, 3, 1.5, -4, 6, 9), EMBER);
    return kit.build();
  }
  kit.add(prism(6, 22, 21, 0, 6), c.shade).add(prism(6, 20, 18, 6, 10), c.hull);
  edgeTrim(kit, 6, 16, 10, 2.5, CREAM);
  kit.add(prism(8, 9.5, 9.5, 10, 20), c.structure);
  kit.add(prism(8, 14.5, 12, 20, 26), c.mid);
  kit.add(prism(8, 10, 10, 26, 54), c.structure);
  kit.add(prism(8, 11, 11, 32, 34), c.dark).add(prism(8, 11, 11, 46, 48), c.dark);
  kit.add(prism(8, 13, 13, 52, 55), c.dark);
  for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3 + Math.PI / 6; kit.light(block(3, 3, 1.4, Math.cos(a) * 17, Math.sin(a) * 17, 10, a), c.glow); }
  if (stage !== 'healthy') scorch(kit, rng(clan + 3), stage === 'critical' ? 5 : 2, 15, 10.1, 7);
  return kit.build();
}
function towerHead(clan: number, stage: BuildingStage): Model {
  const c = clanArtColours(clan), kit = new Kit(), z0 = TOWER_HEAD_LIFT - 5;
  const outline: [number, number][] = [[-16, -22], [24, -18], [30, 0], [24, 18], [-16, 22], [-26, 0]];
  kit.add(slab(outline, z0, z0 + 9), c.hull);
  kit.add(slab([[-12, -18], [20, -14], [16, -4], [-16, -4]], z0 + 9, z0 + 10.5), c.mid, false);
  kit.add(slab([[-12, 18], [20, 14], [16, 4], [-16, 4]], z0 + 9, z0 + 10.5), c.mid, false);
  kit.add(block(14, 28, 5, 6, 0, z0 + 4), c.shade);
  kit.add(block(30, 2.2, 1, 2, 0, z0 + 9), CREAM, false);
  kit.light(prism(8, 4.4, 4.4, z0 + 9, z0 + 10.8), stage === 'critical' ? EMBER : c.glow);
  if (stage !== 'healthy') scorch(kit, rng(clan + 11), stage === 'critical' ? 4 : 2, 14, z0 + 10.6, 8);
  return kit.build();
}
function towerBarrel(): Model {
  const kit = new Kit(), z = TOWER_BARREL_LIFT;
  kit.add(tube(4, -4, 6, 0, z), 0x3d3a44);
  kit.add(tube(2.6, 6, 30, 0, z), BARREL);
  kit.add(tube(3.4, 30, 34.2, 0, z), 0x1d2333);
  return kit.build();
}

const cache = new Map<string, Model>();
function model(key: string, make: () => Model): Model {
  let m = cache.get(key);
  if (!m) cache.set(key, (m = make()));
  return m;
}

// --- Views ------------------------------------------------------------------------------------------
interface Piece { node: THREE.Object3D; body: THREE.Mesh; hull: THREE.Mesh; glow: THREE.Mesh }
interface View { kind: Kind; key: string; group: THREE.Group; base: Piece; head?: Piece; barrels?: [Piece, Piece]; seen: boolean }

export class Buildings3D {
  private readonly scene3 = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(0, 1, 0, -1, -4000, 4000);
  private readonly sun = new THREE.DirectionalLight('#fff3dc', 3.2);
  private readonly ambient = new THREE.AmbientLight('#8796c4', 1);
  private readonly bodyMat = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: bands });
  private readonly glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  private readonly ink = outlineMaterial(2);
  private readonly views = new Map<string, View>();
  private readonly extern: Phaser.GameObjects.Extern;
  private readonly three: THREE.WebGLRenderer;
  private sunAt = { x: -0.6, y: -0.5, z: 0.6 };
  private daylight = 1;
  private brightness = 1;

  constructor(scene: Phaser.Scene, three: THREE.WebGLRenderer) {
    this.three = three;
    this.cam.position.z = 2000;
    this.scene3.add(this.sun, this.sun.target, this.ambient);
    const ext = scene.add.extern().setDepth(DEPTH) as Phaser.GameObjects.Extern & { render: (r: Phaser.Renderer.WebGL.WebGLRenderer, c: Phaser.Cameras.Scene2D.Camera) => void };
    ext.render = (r, c) => this.render(r, c);
    this.extern = ext;
  }

  begin(): void { for (const v of this.views.values()) v.seen = false; }

  nexus(p: BuildingRigPose, stage: BuildingStage): void {
    const v = this.view(p, 'nexus', `nexus:${p.clan === 1 ? 1 : 2}:${stage}`, () => ({ base: model(`nexus:${p.clan === 1 ? 1 : 2}:${stage}`, () => nexusModel(p.clan, stage)) }));
    if (v) this.ground(v, p);
  }

  /** recoil: per-barrel pull-back in model units (painted rig: 6·e^(-age/65) on the firing side). */
  turret(p: BuildingRigPose, angle: number, stage: BuildingStage, recoil: [number, number]): void {
    const clan = p.clan === 1 ? 1 : 2, key = `tower:${clan}:${stage}`;
    const v = this.view(p, 'turret', key, () => ({
      base: model(`tower-base:${clan}:${stage}`, () => towerBase(clan, stage)),
      head: stage === 'destroyed' ? undefined : model(`tower-head:${clan}:${stage}`, () => towerHead(clan, stage)),
      barrel: stage === 'destroyed' ? undefined : model('tower-barrel', towerBarrel),
    }));
    if (!v) return;
    this.ground(v, p);
    if (!v.head || !v.barrels) return;
    // Aim is a screen angle (y down); three's y is up, so it turns the other way.
    const fs = Math.max(0.55, Math.min(1.15, p.foreshorten ?? 1));
    v.head.node.matrix.makeRotationZ(-angle);
    v.head.node.matrixWorldNeedsUpdate = true;
    v.head.body.scale.set(fs, 1, 1);
    v.head.glow.scale.set(fs, 1, 1);
    v.barrels.forEach((b, side) => {
      const lateral = side === 0 ? -8 : 8;
      b.node.position.set(4 - recoil[side], -lateral, 0);
      b.node.scale.set(fs, 1, 1);
    });
  }

  end(): void { for (const v of this.views.values()) v.group.visible = v.seen; }

  /** Drawn building count (test hook). */
  count(): number { let n = 0; for (const v of this.views.values()) if (v.seen) n++; return n; }

  remove(id: string): void {
    const v = this.views.get(id);
    if (v) { this.scene3.remove(v.group); this.views.delete(id); }
  }

  destroy(): void {
    this.extern.destroy();
    for (const id of [...this.views.keys()]) this.remove(id);
    this.bodyMat.dispose(); this.glowMat.dispose(); this.ink.dispose();
  }

  private piece(parent: THREE.Object3D, m: Model, manual: boolean): Piece {
    const node = new THREE.Group();
    if (manual) node.matrixAutoUpdate = false;
    const body = new THREE.Mesh(m.body, this.bodyMat);
    const hull = new THREE.Mesh(m.hull ?? m.body, this.ink);
    hull.visible = !!m.hull;
    body.add(hull);
    const glow = new THREE.Mesh(m.glow ?? m.body, this.glowMat);
    glow.visible = !!m.glow;
    node.add(body, glow);
    parent.add(node);
    return { node, body, hull, glow };
  }

  private view(p: BuildingRigPose, kind: Kind, key: string, models: () => { base: Model; head?: Model; barrel?: Model }): View | null {
    if (!p.at.visible || p.at.scale <= 0.01) return null;
    let v = this.views.get(p.id);
    if (v && v.kind !== kind) { this.remove(p.id); v = undefined; }
    if (!v || v.key !== key) {
      if (v) this.remove(p.id);
      const m = models(), group = new THREE.Group();
      group.matrixAutoUpdate = false;
      const base = this.piece(group, m.base, true);
      let head: Piece | undefined, barrels: [Piece, Piece] | undefined;
      if (m.head && m.barrel) {
        head = this.piece(group, m.head, true);
        barrels = [this.piece(head.node, m.barrel, false), this.piece(head.node, m.barrel, false)];
      }
      v = { kind, key, group, base, head, barrels, seen: true };
      this.views.set(p.id, v);
      this.scene3.add(group);
    }
    v.seen = true;
    if (p.sun) this.sunAt = p.sun;
    this.daylight = Math.max(0, Math.min(1, p.daylight ?? 1));
    this.brightness = Math.max(0, Math.min(1.2, p.brightness ?? 1));
    return v;
  }

  /** Foundation frame: screen point, scale, radial lean on height, ground basis and foreshortening. */
  private ground(v: View, p: BuildingRigPose): void {
    const k = p.at.scale, lean = p.stackLean ?? { x: 0, y: 0 };
    // Shear: each unit of lift moves lean.x / lean.y screen pixels (buildingPoint), y flipped for three.
    v.group.matrix.set(
      k, 0, k * lean.x, p.at.x,
      0, k, -k * lean.y, -p.at.y,
      0, 0, k, 0,
      0, 0, 0, 1);
    v.group.matrixWorldNeedsUpdate = true;
    const b = p.basisAngle ?? 0, cb = Math.cos(b), sb = Math.sin(b), fs = Math.max(0.55, Math.min(1.15, p.foreshorten ?? 1));
    // Turn with the ground (screen angle, so negated), then squash screen height like the painted plates.
    v.base.node.matrix.set(
      cb, sb, 0, 0,
      -sb * fs, cb * fs, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1);
    v.base.node.matrixWorldNeedsUpdate = true;
  }

  private render(renderer: Phaser.Renderer.WebGL.WebGLRenderer, camera: Phaser.Cameras.Scene2D.Camera): void {
    let any = false;
    for (const v of this.views.values()) if (v.seen) { any = true; break; }
    if (!any) return;
    // Light as the rocks do: sun compass direction with its height capped, night lifts the fill.
    const s = this.sunAt, z = s.z ?? 1, hl = Math.hypot(s.x, s.y) || 1;
    const daylight = Math.min(this.daylight, THREE.MathUtils.smoothstep(z, -0.04, 0.22));
    const elev = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(z, -1, 1)), 0.35, 0.85);
    this.sun.position.set((s.x / hl) * Math.cos(elev), (-s.y / hl) * Math.cos(elev), Math.sin(elev)).multiplyScalar(500);
    this.sun.intensity = 3 * daylight * this.brightness;
    this.ambient.intensity = this.brightness * (1 + 2 * (1 - daylight));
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
