import {clientTune} from '../clientTune';
// Hangar crane and set on the title screen (owner, 8 December 2026). An articulated overhead
// crane beside the title Sparrow unloads and reloads the docked ship: it lifts a payload (a cargo cassette or
// the removable ore tray) out of one of the two docking clamps and sets it on the cargo lift beside the pad.
// The lift sinks, its gate slides shut, and it comes back up with a fresh load (the ore tray comes back empty
// and refills once it is back in its clamp), which the crane returns to the clamp; then the other clamp.
// While the lift runs the crane inspects the ship or waits at its park spot. Clamp jaws swing open on hinges
// as the crane comes in and close on the payload once it is seated. Equipment follows Codex's hangar-prop reference (8 December 2026). Render-only: no input,
// no gameplay state. Drawn in Three.js through a Phaser Extern on the shared WebGL2 context (as rocks3d).
// Look: painted cel forms (toon bands, navy ink) in a muted background palette. Projection: top-down with
// an oblique lean so each part shows its lower edge. Also builds the hangar set around it: gantry, launch
// track and hatch, loading bay, ore intake and supplies, lit by menuLight's key light. Default title since
// 8 December 2026 (owner); non-WebGL2 renderers project this same set into Phaser graphics.
import Phaser from 'phaser';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { threeFor } from './rocks3d';
import type { MenuRect } from './landingLayout';

const COBALT = '#2f5fc4';
const CYAN = '#61e6f0';
const STEEL = '#4f5f69';
const INK = new THREE.Color('#0b1530');
/**
 * Work cycle timing. The crane runs an endless job list instead of a fixed loop: two cassettes share three
 * slots (the bay lift and two cradles on the pad), so each job moves one cassette into the empty slot, and
 * between jobs it sometimes inspects the ship or rests at its park spot. Seconds, and part units per second.
 */
const CYCLE = { speed: 95, lower: .55, grip: .35, lift: .5, scan: 2.6, rest: [1.2, 2.8], seed: 20261208 };
/** Screen lift per unit of height: how much of each part's lower edge shows. */
const LEAN = 0.5;
/** The arm draws over the ship; the deck (slots, resting cassette, shadows) draws under it. */
const DEPTH = 0.5;
const DECK_DEPTH = -2.4;
/** Part size relative to the pad: broad blocks that still read on a folded phone. */
const CHUNK = 2.3;

/** True when the hangar can use the native Three.js renderer. */
export function hangarCraneAvailable(scene: Phaser.Scene): boolean {
  const r = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  return scene.game.renderer.type === Phaser.WEBGL && typeof WebGL2RenderingContext !== 'undefined' && r.gl instanceof WebGL2RenderingContext;
}

function bandTexture(levels: number[]): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(levels), levels.length, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}
/** Toon bands with a deep shadow band; shadows fall long to the lower right from the upper-left key. */
const litBands = bandTexture([70, 160, 255]);
/** Background prop palette: muted so the ship and the buttons keep the strongest colour. */
const LIT = {
  housing: '#3a4250', housingDark: '#2b313c', arm: '#7a4a32', accent: '#c98a3a', mark: '#8a8070',
  shadow: { x: .5, y: .62 }, shadowAlpha: .42,
};
/** Overhead girder height (part units) and the screen line it follows, as fractions of the view. */
const GIRDER = { chord: '#20252f', brace: '#171b23' };
const HANGAR = { gantryZ: 60, hatch: { length: 68, width: 54 }, smallPad: 160 };
const RED = '#ff5a4a';
const AMBER = '#ffb347';
/** Lore colours, kept to small accents: mineral gold, stone, fuel cyan and a muted salvage purple. */
const GOLD = '#f5c331';
const STONE_ROCK = '#8b847c';
const FUEL = '#3fb6c0';
const SALVAGE = '#8a63b8';

/** One step of the crane's job list: gripper travel, height and claw opening over [t0, t1]. `at` is the
 * socket being worked (its clamp jaws stay open), `it` the payload being carried or reached for. */
type Step = { t0: number; t1: number; from: THREE.Vector2; to: THREE.Vector2; z0: number; z1: number; o0: number; o1: number; held: number; set?: [number, number]; at: number; it: number };
/** Payloads: 0 is the cargo cassette, 1 the removable ore tray. Heights in part units (the grip seats on top). */
const PAYLOAD_H = [9, 4.5];
/** Socket 0 is the cargo lift (platform up), 1 and 2 the docking clamps. Floor height each payload rests on. */
const SOCKET_Z = [1.5, 3, 3];
/**
 * Cargo lift run, in seconds after the crane lets go: wait, sink, gate shut, hold (the load is swapped below
 * deck), gate open, rise. Depth in part units, deep enough for the cassette to clear the gate.
 */
const LIFT = { delay: .25, sink: 1.2, gate: .45, hold: 1.2, depth: 13, refill: .6 };
const LIFT_RUN = LIFT.sink * 2 + LIFT.gate * 2 + LIFT.hold;
function rng(seed: number): () => number {
  let n = seed % 2147483647;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
}
const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const easeSwing = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class HangarCrane3D {
  private readonly scene3 = new THREE.Scene();
  private readonly deck = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(0, 1, 0, -1, -4000, 4000);
  private readonly lean = new THREE.Matrix4();
  private readonly flatten = new THREE.Matrix4();
  private readonly three?: THREE.WebGLRenderer;
  private readonly fallback: [THREE.Scene, Phaser.GameObjects.Graphics][] = [];
  private nextDraw = -Infinity;
  private readonly externs: Phaser.GameObjects.Extern[] = [];
  private readonly owned: { dispose(): void }[] = [];
  private readonly mats = new Map<string, THREE.Material>();
  private readonly ink: THREE.MeshBasicMaterial;
  private readonly shade: THREE.MeshBasicMaterial;
  private readonly casters: THREE.Mesh[] = [];
  private readonly shadows: THREE.Mesh[] = [];
  private readonly s: number;
  private readonly base: THREE.Vector2;
  private readonly slots: THREE.Vector2[];
  private readonly park: THREE.Vector2;
  private readonly L1: number;
  private readonly L2: number;
  private readonly turret = new THREE.Group();
  private readonly link1 = new THREE.Group();
  private readonly link2 = new THREE.Group();
  private readonly wrist = new THREE.Group();
  private readonly cable: THREE.Mesh;
  private readonly gripper = new THREE.Group();
  private readonly claws: THREE.Group[] = [];
  private readonly cassettes = [new THREE.Group(), new THREE.Group()];
  private readonly hub: THREE.Vector2;
  private readonly steps: Step[] = [];
  private stepAt = 0;
  private readonly job = { t: 0, at: new THREE.Vector2(), slots: [-1, 0, 1], k: 1, rnd: rng(CYCLE.seed) };
  /** Socket contents as of the current step (the job list plans ahead of it). */
  private readonly occ = [-1, 0, 1];
  /** Planned lift runs (start time, payload), the lift's moving parts and the tray's ore crystals. */
  private readonly lifts: { t0: number; item: number }[] = [];
  private readonly platform = new THREE.Group();
  private readonly doors: THREE.Group[] = [];
  private readonly ore: THREE.Mesh[] = [];
  private oreCount = 4;
  private fillAt = -1e9;
  /** Shadow indices cast by each payload (hidden while it is below deck). */
  private readonly payloadShadows: number[][] = [[], []];
  /** Hinged jaw pivots of each docking clamp (socket 1 and 2), and their current opening (0 shut, 1 open). */
  private readonly jaws: THREE.Group[][] = [[], [], []];
  private readonly jawOpen = [0, 0, 0];
  private clawZ = 0;
  private readonly beacons: THREE.MeshBasicMaterial[] = [];
  private readonly chase: { m: THREE.MeshBasicMaterial; k: number }[] = [];
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly start = performance.now();
  private readonly housing = LIT.housing;
  private readonly housingDark = LIT.housingDark;
  private readonly arm = LIT.arm;
  private readonly accent = LIT.accent;
  private readonly mark = LIT.mark;
  /** ?tilt= overrides the oblique lean so different tilts can be compared. */
  private readonly tilt = LEAN;
  /** Capture once so a settings refresh cannot turn the ship off the built track. */
  readonly launchHeading = clientTune.render.launchAngleDeg*Math.PI/180;
  /** Lit study only: overhead parts that pass over the deck but under the menu UI. */
  private readonly high = new THREE.Scene();

  constructor(private scene: Phaser.Scene, hero: MenuRect, padW: number, padH: number, gutter: number) {
    const renderer = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
    if (hangarCraneAvailable(scene)) this.three = threeFor(renderer.gl as WebGL2RenderingContext, scene.game.canvas);
    this.cam.position.z = 2000;
    this.ink = this.own(new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));
    this.shade = this.own(new THREE.MeshBasicMaterial({
      color: '#050b10', transparent: true, opacity: LIT.shadowAlpha, depthWrite: false,
      stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
    }));
    for (const layer of [this.scene3, this.deck, this.high]) {
      const key = new THREE.DirectionalLight('#ffd29a', 3.2), rim = new THREE.DirectionalLight(CYAN, 1.2);
      key.position.set(-.6, .6, .8).multiplyScalar(100);
      rim.position.set(.7, -.6, .3).multiplyScalar(100);
      layer.add(key, rim, new THREE.AmbientLight('#37476e', .9));
    }
    // Sizes follow the pad (about 250 px tall on the desktop title).
    const s = this.s = padH / 250 * CHUNK;
    const edge = Math.min(28, Math.max(10, padW * .12)), innerW = padW - edge * 1.64, innerH = padH - edge * 1.64;
    const grateX = hero.x - padW / 2 - gutter * .59;
    this.base = new THREE.Vector2(grateX, hero.y - padH / 2 + 2 * s);
    // Slot 0 is the deck/bay lift; slots 1 and 2 are cradles in the pad's lower corners, either side of the ship.
    this.slots = [
      new THREE.Vector2(grateX, hero.y + padH / 2 + 8 * s),
      new THREE.Vector2(hero.x - innerW * .37, hero.y + innerH * .36),
      new THREE.Vector2(hero.x + innerW * .37, hero.y + innerH * .36),
    ];
    this.hub = new THREE.Vector2(hero.x, hero.y);
    this.park = new THREE.Vector2(this.base.x + 30 * s, this.base.y + 40 * s);
    const reach = Math.max(...this.slots.map(p => p.distanceTo(this.base)));
    this.L1 = reach * .56; this.L2 = reach * .52;
    this.lean.set(1, 0, 0, 0, 0, 1, this.tilt, 2000 * this.tilt, 0, 0, 1, 0, 0, 0, 0, 1);
    const sh = LIT.shadow;
    this.flatten.set(1, 0, sh.x, 0, 0, 1, -sh.y, 0, 0, 0, 0, .3, 0, 0, 0, 1);
    this.cable = this.build();
    const layers: [THREE.Scene, number][] = [[this.deck, DECK_DEPTH], [this.scene3, DEPTH], [this.high, -1]];
    const starts = layers.map(([layer]) => layer.children.length);
    const firstShadow = this.shadows.length;
    this.buildProps(hero, padW, padH, gutter, innerW, innerH);
    if (this.three) {
      // Only the fixed set built by buildProps. Jaws, lift, ore and arm stay independent.
      for (const [layer] of layers) layer.updateMatrixWorld(true);
      for (let i = firstShadow; i < this.shadows.length; i++) {
        const sh = this.shadows[i];
        sh.matrix.multiplyMatrices(this.flatten, this.casters[i].matrixWorld);
        sh.matrixWorld.copy(sh.matrix);
      }
      this.casters.length = this.shadows.length = firstShadow;
      layers.forEach(([layer], i) => this.batchSet(layer, starts[i]));
    }
    if (!this.three) {
      for (const [layer, depth] of layers) this.fallback.push([layer, scene.add.graphics().setDepth(depth)]);
      this.updateFallback(scene.time.now);
      return;
    }
    for (const [layer, depth] of layers) {
      const ext = scene.add.extern().setDepth(depth) as Phaser.GameObjects.Extern & { render: (r: Phaser.Renderer.WebGL.WebGLRenderer, c: Phaser.Cameras.Scene2D.Camera) => void };
      ext.render = (r, c) => this.render(r, c, layer);
      this.externs.push(ext);
    }
  }

  /** Bake fixed transforms once. Distinct beacon materials keep their animated colours. */
  private batchSet(layer: THREE.Scene, start: number): void {
    const groups = new Map<THREE.Material, THREE.Mesh[]>();
    for (const node of layer.children.slice(start)) node.traverse(obj => {
      if (!(obj instanceof THREE.Mesh) || !obj.geometry.index) return;
      const group = groups.get(obj.material) ?? [];
      group.push(obj);
      groups.set(obj.material, group);
    });
    for (const [material, meshes] of groups) {
      if (meshes.length < 2) continue;
      const pieces = meshes.map(m => m.geometry.clone().applyMatrix4(m.matrixWorld));
      const merged = mergeGeometries(pieces);
      pieces.forEach(g => g.dispose());
      if (!merged) continue;
      const batch = new THREE.Mesh(this.own(merged), material);
      batch.renderOrder = meshes[0].renderOrder;
      layer.add(batch);
      for (const mesh of meshes) mesh.removeFromParent();
    }
  }

  destroy(): void {
    for (const [, g] of this.fallback) if (g.active) g.destroy();
    this.fallback.length = 0;
    for (const e of this.externs) if (e.active) e.destroy();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
  }

  /** Current pose for checks: gripper height and whether the cassette is held. */
  state(): { held: boolean; z: number; open: number } {
    return { held: this.cassettes.some(c => c.parent === this.gripper), z: this.gripper.position.z, open: this.claws[0]?.position.y ?? 0 };
  }

  private own<T extends { dispose(): void }>(o: T): T { this.owned.push(o); return o; }

  private mat(color: string): THREE.Material {
    let m = this.mats.get(color);
    if (!m) { m = this.own(new THREE.MeshToonMaterial({ color, gradientMap: litBands })); this.mats.set(color, m); }
    return m;
  }

  /** A box (x along, y across, z up) with a navy ink shell; bottom face at z0. Casts a shadow. */
  private box(parent: THREE.Object3D, w: number, d: number, h: number, color: string, x = 0, y = 0, z0 = 0, shadow = true): THREE.Mesh {
    const s = this.s, g = this.own(new THREE.BoxGeometry(w * s, d * s, h * s));
    return this.part(parent, g, color, new THREE.Vector3(w * s, d * s, h * s), x * s, y * s, (z0 + h / 2) * s, shadow);
  }

  /** An upright cylinder (joint, mast, housing) with ink; bottom face at z0. */
  private drum(parent: THREE.Object3D, r: number, h: number, color: string, x = 0, y = 0, z0 = 0, shadow = true): THREE.Mesh {
    const s = this.s, g = this.own(new THREE.CylinderGeometry(r * s, r * s, h * s, 18));
    g.rotateX(Math.PI / 2);
    return this.part(parent, g, color, new THREE.Vector3(2 * r * s, 2 * r * s, h * s), x * s, y * s, (z0 + h / 2) * s, shadow);
  }

  private part(parent: THREE.Object3D, g: THREE.BufferGeometry, color: string, size: THREE.Vector3, x: number, y: number, z: number, shadow: boolean): THREE.Mesh {
    const mesh = new THREE.Mesh(g, this.mat(color));
    mesh.position.set(x, y, z);
    const o = 1.6;
    const shell = new THREE.Mesh(g, this.ink);
    shell.scale.set(1 + 2 * o / size.x, 1 + 2 * o / size.y, 1 + 2 * o / size.z);
    mesh.add(shell);
    parent.add(mesh);
    if (shadow) {
      const sh = new THREE.Mesh(g, this.shade);
      sh.matrixAutoUpdate = false;
      sh.renderOrder = -1;
      this.deck.add(sh);
      this.casters.push(mesh); this.shadows.push(sh);
    }
    return mesh;
  }

  /** Small unlit light; a beacon pulses, a chase light is driven by its place along the track. */
  private light(parent: THREE.Object3D, w: number, d: number, x: number, y: number, z: number, kind: boolean | 'beacon' | 'chase' = false, color = CYAN): THREE.MeshBasicMaterial {
    const s = this.s, m = this.own(new THREE.MeshBasicMaterial({ color }));
    m.userData.base = color;
    const l = new THREE.Mesh(this.own(new THREE.BoxGeometry(w * s, d * s, 1.2 * s)), m);
    l.position.set(x * s, y * s, z * s);
    parent.add(l);
    if (kind === true || kind === 'beacon') this.beacons.push(m);
    return m;
  }

  /**
   * Docking clamp: a socket plate bolted flush to the deck with a centre pad, a separate collar around it and
   * two chunky jaws on hinge drums. The jaws swing open about their hinges and shut on a seated payload's ends,
   * clear of the crane's claws, which close on its long sides.
   */
  private dockingClamp(at: THREE.Vector2, socket: number): void {
    const g = new THREE.Group();
    g.position.set(at.x, -at.y, 0);
    this.deck.add(g);
    // Fixed socket: plate, rust corner plates, front hazard stripe and cyan indicators. Sized close around
    // the payload (26 x 16) so the pair fits either side of the ship.
    this.box(g, 42, 30, 1.5, this.housingDark, 0, 0, 0, false);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const plate = this.box(g, 6, 6, .6, this.arm, sx * 18, sy * 12.5, 1.5, false);
      plate.rotation.z = Math.PI / 4;
    }
    for (let k = -2; k <= 2; k++) {
      const stripe = this.box(g, 1.6, 3, .5, this.accent, k * 3.2, -13.4, 1.5, false);
      stripe.rotation.z = .6;
    }
    for (const sx of [-1, 1]) this.light(g, 3.4, 1.2, sx * 11, -13.4, 2.2, false);
    const pad = this.drum(g, 7.5, 1.5, STEEL, 0, 0, 1.5, false);
    pad.scale.set(1.4, 1, 1);
    // Collar: a separate chamfered ring of rust and steel segments around the centre pad.
    const a = 15.5, b = 10.5, c = 3.2;
    const ring = [[a - c, b], [-(a - c), b], [-a, b - c], [-a, -(b - c)], [-(a - c), -b], [a - c, -b], [a, -(b - c)], [a, b - c]].map(([x, y]) => new THREE.Vector2(x, y));
    ring.forEach((p0, k) => {
      const p1 = ring[(k + 1) % ring.length];
      const seg = this.box(g, p0.distanceTo(p1) + 2.4, 2.4, 3, k % 2 ? this.arm : this.housing, (p0.x + p1.x) / 2, (p0.y + p1.y) / 2, 1.5);
      seg.rotation.z = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    });
    this.light(g, 4, 1.1, 0, -b, 4.6, true);
    this.light(g, 4, 1.1, 0, b, 4.6, false);
    // Jaws: a hinge drum at each end, the jaw arm rising from it and a hooked pad reaching over the collar
    // to the payload's end.
    for (const side of [-1, 1]) {
      this.drum(g, 3, 7, STEEL, side * 19, -7, 0);
      const pivot = new THREE.Group();
      pivot.position.set(side * 19 * this.s, -7 * this.s, 0);
      pivot.userData.side = side;
      g.add(pivot);
      this.box(pivot, 5, 14, 5, this.accent, 0, 6, 3.5);
      this.box(pivot, 7.9, 5, 5, this.accent, -side * 1.45, 10.5, 3.5);
      this.box(pivot, 2.2, 3.4, 1.2, this.housingDark, -side * 4.4, 10.5, 8.5, false);
      this.box(pivot, 1.6, 8, .5, this.mark, 0, 4, 8.5, false);
      this.jaws[socket].push(pivot);
    }
  }

  /**
   * Cargo lift: a deck frame around an open shaft, a platform that sinks into it, and a two-leaf gate that
   * slides out from under the frame to close over the shaft. The frame hides the sunk load outside the
   * opening, so it reads as going below deck.
   */
  private cargoLift(at: THREE.Vector2): void {
    const g = new THREE.Group();
    g.position.set(at.x, -at.y, 0);
    this.deck.add(g);
    const hw = 16, hd = 11, rim = 11, D = LIFT.depth + 3, wall = '#141922';
    // Shaft: dark walls and floor, seen through the opening.
    this.box(g, hw * 2, hd * 2, 1, '#0c1016', 0, 0, -D - 1, false);
    for (const sy of [-1, 1]) this.box(g, hw * 2, 2, D, wall, 0, sy * (hd + 1), -D, false);
    for (const sx of [-1, 1]) this.box(g, 2, hd * 2, D, wall, sx * (hw + 1), 0, -D, false);
    for (const z of [-4, -8, -12]) this.light(g, 3, 1, 0, hd - .2, z, false, '#2b6c74');
    // Deck frame (top flush with the clamp plates): back, front and side strips around the opening.
    for (const sy of [-1, 1]) this.box(g, hw * 2 + 2 * rim, rim, 1.5, this.housingDark, 0, sy * (hd + rim / 2), 0, false);
    for (const sx of [-1, 1]) this.box(g, rim, hd * 2, 1.5, this.housingDark, sx * (hw + rim / 2), 0, 0, false);
    for (let k = -3; k <= 3; k++) {
      const stripe = this.box(g, 2, 4, .5, this.accent, k * 4.4, -(hd + 4), 1.5, false);
      stripe.rotation.z = .6;
    }
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const plate = this.box(g, 6, 6, .6, this.arm, sx * (hw + 6), sy * (hd + 6), 1.5, false);
      plate.rotation.z = Math.PI / 4;
    }
    for (const sx of [-1, 1]) this.light(g, 1.4, hd * 2 - 4, sx * (hw + 2.2), 0, 1.8, false);
    // Guide posts at the back corners with beacons, and a control box with a status light.
    for (const sx of [-1, 1]) {
      this.drum(g, 2.6, 13, STEEL, sx * (hw + 5), hd + 5, 1.5);
      this.light(g, 2.4, 2.4, sx * (hw + 5), hd + 5, 14.8, 'beacon', AMBER);
    }
    this.box(g, 7, 5, 7, this.housing, hw + 5, -(hd + 5), 1.5);
    this.light(g, 2.4, 1.2, hw + 5, -(hd + 7.7), 6, true, RED);
    // Gate: two hazard-striped leaves just under the frame, sliding across the opening from front and back.
    for (const side of [-1, 1]) {
      const door = new THREE.Group();
      door.userData.side = side;
      g.add(door);
      this.box(door, hw * 2, hd, 1, '#3b3f46', 0, 0, -1.6, false);
      for (let k = -3; k <= 3; k++) {
        const stripe = this.box(door, 2.2, hd - 2, .3, this.accent, k * 4.6, 0, -.6, false);
        stripe.rotation.z = .6;
      }
      this.doors.push(door);
    }
    // Platform: a steel deck the payload sits on, top level with the frame when up.
    g.add(this.platform);
    this.box(this.platform, hw * 2 - 2, hd * 2 - 2, 1.5, STEEL, 0, 0, 0, false);
    for (const sx of [-1, 1]) this.box(this.platform, 1.6, hd * 2 - 6, .4, this.housingDark, sx * 13, 0, 1.5, false);
  }

  /** The removable ore tray: a shallow ribbed pan the crane lifts by its long rims, with small gold crystals. */
  private oreTray(c: THREE.Group): void {
    const H = PAYLOAD_H[1];
    this.box(c, 26, 16, 1.2, STEEL);
    for (const sy of [-1, 1]) this.box(c, 26, 1.6, H, STEEL, 0, sy * 7.2, 0, false);
    for (const sx of [-1, 1]) this.box(c, 1.6, 13, H, STEEL, sx * 12.2, 0, 0, false);
    for (const x of [-7.5, -2.5, 2.5, 7.5]) this.box(c, 1.6, 10, .4, this.housingDark, x, 0, 1.2, false);
    this.ore.push(...this.crystals(c, [[-6, 2, 4.5], [-3, -2.5, 3.5], [4, 2.5, 4], [7, -2, 3]], 1.2));
    this.light(c, 2, 2, 12.2, 0, H + .6, false);
  }

  private build(): THREE.Mesh {
    this.cargoLift(this.slots[0]);
    this.dockingClamp(this.slots[1], 1);
    this.dockingClamp(this.slots[2], 2);
    // Base: plinth with cream hazard corners, a turning cobalt turret and an orange mast.
    const root = new THREE.Group();
    root.position.set(this.base.x, -this.base.y, 0);
    this.scene3.add(root);
    this.box(root, 34, 34, 8, this.housingDark);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) this.box(root, 6, 6, .8, this.mark, sx * 13, sy * 13, 8, false);
    root.add(this.turret);
    this.drum(this.turret, 13, 10, this.housing, 0, 0, 8);
    this.light(this.turret, 4, 2.4, -7, 0, 18.6, true);
    this.drum(this.turret, 5, 24, this.arm, 0, 0, 18);
    // Shoulder, upper link, elbow, forearm and wrist hoist.
    this.turret.add(this.link1);
    this.link1.position.z = 0;
    const s = this.s, l1 = this.L1 / s, l2 = this.L2 / s;
    this.drum(this.link1, 8, 6, this.housing, 0, 0, 40);
    this.box(this.link1, l1, 11, 6, this.arm, l1 / 2, 0, 42);
    this.box(this.link1, l1 * .55, 2, .6, this.mark, l1 * .5, 0, 48, false);
    this.link1.add(this.link2);
    this.link2.position.x = this.L1;
    this.drum(this.link2, 7, 6, this.housing, 0, 0, 45);
    this.box(this.link2, l2, 9, 5, this.arm, l2 / 2, 0, 46);
    this.link2.add(this.wrist);
    this.wrist.position.x = this.L2;
    this.drum(this.wrist, 7.5, 7, this.housing, 0, 0, 44);
    this.light(this.wrist, 2.6, 2.6, 0, 0, 51.6, true);
    // Hoist cable from the wrist down to the gripper (stretched each frame).
    const cableGeo = this.own(new THREE.CylinderGeometry(1 * s, 1 * s, 1, 8));
    cableGeo.rotateX(Math.PI / 2);
    cableGeo.translate(0, 0, .5);
    const cable = new THREE.Mesh(cableGeo, this.mat(STEEL));
    this.wrist.add(cable);
    // Gripper: a narrow spreader bar across the cassette, with a claw at each end closing on its long sides,
    // so the load stays readable from above.
    this.wrist.add(this.gripper);
    this.box(this.gripper, 6, 30, 5, this.housingDark);
    this.box(this.gripper, 2, 14, .6, this.mark, 0, 0, 5, false);
    for (const side of [-1, 1]) {
      const claw = new THREE.Group();
      this.gripper.add(claw);
      this.claws.push(claw);
      this.box(claw, 10, 3, 9, this.accent, 0, 0, -7);
      claw.userData.side = side;
    }
    // Payloads: a cobalt cargo cassette (accent caps, cyan light) and the removable ore tray.
    const before = this.casters.length;
    this.cassette(this.cassettes[0], COBALT, this.accent, CYAN);
    const mid = this.casters.length;
    this.oreTray(this.cassettes[1]);
    for (let i = before; i < this.casters.length; i++) this.payloadShadows[i < mid ? 0 : 1].push(i);
    this.job.at.copy(this.park);
    this.job.slots.forEach((item, i) => { if (item >= 0) this.rest(item, i); });
    return cable;
  }

  private cassette(c: THREE.Group, body: string, caps: string, lamp: string): void {
    this.box(c, 26, 16, 9, body);
    for (const sx of [-1, 1]) this.box(c, 3, 16.5, 9.5, caps, sx * 12, 0, 0, false);
    for (const dx of [-8, 7]) {
      const chevron = this.box(c, 6, 1.8, .6, this.mark, dx, 2.2, 9, false);
      chevron.rotation.z = .6;
      const pair = this.box(c, 6, 1.8, .6, this.mark, dx, -2.2, 9, false);
      pair.rotation.z = -.6;
    }
    this.light(c, 2.4, 2.4, 0, 5.5, 9.6, 'beacon', lamp);
  }

  /** Appends steps until the job list covers time t. */
  private plan(until: number): void {
    const j = this.job, s = this.s, travel = 32 * s;
    const push = (dur: number, to: THREE.Vector2, z0: number, z1: number, o0: number, o1: number, held: number, at: number, it: number, set?: [number, number]): void => {
      this.steps.push({ t0: j.t, t1: j.t + dur, from: j.at.clone(), to: to.clone(), z0, z1, o0, o1, held, set, at, it });
      j.t += dur; j.at.copy(to);
    };
    const go = (to: THREE.Vector2, held: number, at = -1, it = held): void => push(.5 + j.at.distanceTo(to) / s / CYCLE.speed, to, travel, travel, held < 0 ? 1 : 0, held < 0 ? 1 : 0, held, at, it);
    const seat = (socket: number, item: number): number => (SOCKET_Z[socket] + PAYLOAD_H[item]) * s;
    const pick = (socket: number, item: number): void => {
      const a = this.slots[socket], z = seat(socket, item);
      go(a, -1, socket, item);
      push(CYCLE.lower, a, travel, z, 1, 1, -1, socket, item);
      push(CYCLE.grip, a, z, z, 1, 0, -1, socket, item);
      push(CYCLE.lift, a, z, travel, 0, 0, item, socket, item, [socket, -1]);
    };
    const place = (socket: number, item: number): void => {
      const b = this.slots[socket], z = seat(socket, item);
      go(b, item, socket);
      push(CYCLE.lower, b, travel, z, 0, 0, item, socket, item);
      push(CYCLE.grip, b, z, z, 0, 1, -1, socket, item, [socket, item]);
      push(CYCLE.lift, b, z, travel, 1, 1, -1, socket, item);
    };
    // A slow pass low over the ship.
    const inspect = (): void => {
      go(this.hub, -1, -1, -1);
      push(CYCLE.lower, this.hub, travel, travel * .7, 1, 1, -1, -1, -1);
      const r = 14 * s, steps = 8;
      for (let i = 1; i <= steps; i++) {
        const a2 = i / steps * Math.PI * 2;
        push(CYCLE.scan / steps, new THREE.Vector2(this.hub.x + Math.sin(a2) * r, this.hub.y - (1 - Math.cos(a2)) * r * .6), travel * .7, travel * .7, 1, 1, -1, -1, -1);
      }
      push(CYCLE.lift, this.hub, travel * .7, travel, 1, 1, -1, -1, -1);
    };
    const wait = (until: number): void => {
      go(this.park, -1, -1, -1);
      push(Math.max(until - j.t, CYCLE.rest[0] + j.rnd() * (CYCLE.rest[1] - CYCLE.rest[0])), this.park, travel, travel, 1, 1, -1, -1, -1);
    };
    while (j.t < until) {
      // Unload one clamp onto the lift, let the lift run, then reload the clamp with what comes back up.
      const k = j.k, item = j.slots[k];
      pick(k, item);
      place(0, item);
      const t0 = j.t + LIFT.delay;
      this.lifts.push({ t0, item });
      if (j.rnd() < .5) inspect();
      wait(t0 + LIFT_RUN);
      pick(0, item);
      place(k, item);
      j.k = 3 - k;
      const roll = j.rnd();
      if (roll < .3) inspect();
      else if (roll < .55) wait(0);
    }
  }

  /** Places a group so it appears at a screen point at height z (part units), allowing for the lean. */
  private at(parent: THREE.Object3D, x: number, y: number, z = 0, turn = 0): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, -y - this.tilt * z * this.s, 0);
    g.rotation.z = turn;
    parent.add(g);
    return g;
  }

  /** Lit study props: an overhead girder, four pad clamps and some deck clutter, all casting shadows. */
  private buildProps(hero: MenuRect, padW: number, padH: number, gutter: number, innerW: number, innerH: number): void {
    const s = this.s, u = (px: number): number => px / s, small = padH < HANGAR.smallPad;
    // The set reads as three working areas around the lift: launch (track and hatch, top), cargo
    // (left-hand crane and lower lift) and ore intake (upper left rail). Props sit on those
    // areas' lines, square to them, so their placement explains what they are for.

    // Gantry: a wall pillar carries an overhead beam to a collar on top of the crane mast. On small
    // screens the pillar stands just past the left edge, so the beam still comes from somewhere.
    const pillarX = small ? -14 * s : hero.x - padW / 2 - gutter * 2.8, len = u(this.base.x - pillarX), z = HANGAR.gantryZ;
    const pillar = this.at(this.high, pillarX, this.base.y);
    this.box(pillar, 16, 16, z + 6, GIRDER.chord, 0, 0, 0);
    this.box(pillar, 22, 22, 4, GIRDER.brace, 0, 0, 0);
    this.box(pillar, 12, 2, .6, this.accent, 0, 0, z + 6, false);
    this.light(pillar, 3, 3, 0, 5, z + 7, 'beacon', RED);
    for (const side of [-1, 1]) this.box(pillar, len - 8, 4, 6, GIRDER.chord, len / 2 + 4, side * 9, z);
    for (let x = 12; x < len - 10; x += 20) {
      this.box(pillar, 3, 18, 3, GIRDER.brace, x, 0, z + 1.5);
      const brace = this.box(pillar, 21, 2.2, 2.5, GIRDER.brace, x + 10, 0, z + 1.5);
      brace.rotation.z = (x / 20) % 2 < 1 ? .72 : -.72;
    }
    const collar = this.at(this.scene3, this.base.x, this.base.y);
    this.drum(collar, 4, z - 42, STEEL, 0, 0, 42);
    this.box(collar, 18, 26, 8, GIRDER.chord, -2, 0, z - 1);
    this.light(collar, 2.4, 2.4, 4, 0, z + 7.6, 'beacon', RED);

    // Service lift: corner guide towers with signal lights, and clamps holding the ship.
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      const tower = this.at(this.deck, hero.x + sx * padW * .5, hero.y + sy * padH * .5);
      this.box(tower, 11, 11, 14, this.housingDark, 0, 0, 0);
      this.box(tower, 11.4, 3, 2, this.accent, 0, 0, 9, false);
      this.light(tower, 3.2, 3.2, 0, 0, 14.6, 'beacon', sy < 0 ? CYAN : AMBER);
    }
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const clamp = this.at(this.deck, hero.x + dx * innerW * .47, hero.y + dy * innerH * .47, 0, Math.atan2(dy, -dx));
      this.box(clamp, 9, 12, 5, this.housingDark, 0, 0, 0);
      this.box(clamp, 6, 4, 3, this.accent, 7, 0, 2);
      this.box(clamp, 4, 8, .6, this.mark, -1.5, 0, 5, false);
    }

    // Launch: twin rails from the top of the lift to a launch hatch in the deck, with chase lights
    // running towards it. The hatch is two sliding plates with chevrons pointing the launch way and a
    // lit seam, so it reads as doors from above; it runs off the top of the screen.
    // Both the rail and the ship start on the same axis through the pad centre.
    const a=this.launchHeading,dir=new THREE.Vector2(Math.cos(a),Math.sin(a));
    const centre=new THREE.Vector2(hero.x,hero.y);
    const edgeDistance=Math.min(padW/Math.max(.001,Math.abs(dir.x)),padH/Math.max(.001,Math.abs(dir.y)))/2;
    const start=centre.clone().addScaledVector(dir,edgeDistance-.06*padH);
    const distance=Math.max(edgeDistance+padH*.55,(hero.y-padH*.20)/Math.max(.35,-dir.y));
    const gate=centre.clone().addScaledVector(dir,distance);
    const L = HANGAR.hatch.length, W = HANGAR.hatch.width;
    const run = u(start.distanceTo(gate)) - L / 2 - 5, heading = Math.atan2(-(gate.y - start.y), gate.x - start.x);
    const track = this.at(this.deck, start.x, start.y, 0, heading);
    this.box(track, run, 34, 1, GIRDER.brace, run / 2, 0, 0, false);
    for (let x = 6; x < run; x += 12) this.box(track, 3.5, 32, 1, this.housingDark, x, 0, 1, false);
    for (const side of [-1, 1]) this.box(track, run, 3, 2.4, STEEL, run / 2, side * 11, 1);
    for (let x = 10, i = 0; x < run - 6; x += 16, i++) {
      for (const side of [-1, 1]) this.chase.push({ m: this.light(track, 2.6, 2.6, x, side * 15.5, 2.2, 'chase', AMBER), k: i });
    }
    const hatch = this.at(this.deck, gate.x, gate.y, 0, heading);
    this.box(hatch, L + 12, W + 12, 2, GIRDER.brace, 0, 0, 0, false);
    for (const side of [-1, 1]) {
      this.box(hatch, L, W / 2 - 1.5, 4, this.housing, 0, side * (W / 4 + .75), 1);
      // Each plate carries one arm of every chevron; the arms meet at the seam as arrows pointing out.
      for (let k = 0; k < 4; k++) {
        const arm = 16, ang = .62, tipX = -L / 2 + 20 + k * 14;
        const chevron = this.box(hatch, arm, 3, .6, this.accent, tipX - arm / 2 * Math.cos(ang), side * (arm / 2 * Math.sin(ang) + 1), 5, false);
        chevron.rotation.z = -side * ang;
      }
      this.box(hatch, L + 12, 5, 7, GIRDER.chord, 0, side * (W / 2 + 4), 0);
      this.box(hatch, 18, 9, 11, this.housingDark, -L / 4, side * (W / 2 + 11), 0);
      this.light(hatch, 3, 3, -L / 4, side * (W / 2 + 11), 11.6, 'beacon', RED);
      for (const end of [-1, 1]) this.light(hatch, 3, 3, end * (L / 2 + 3), side * (W / 2 - 2), 2.6, 'beacon', AMBER);
    }
    this.light(hatch, L - 4, 1.4, 0, 0, 3.4, 'beacon', AMBER);

    // Cargo: a painted loading bay around the cargo lift beside the crane. Fuel canisters wait in a row on
    // its outer edge; supply crates wait on its front line.
    const bay = this.at(this.deck, this.slots[0].x, this.slots[0].y);
    this.floorFrame(bay, -49, small ? -24 : -44, 27, 24);
    for (const y of [-13, 0, 13]) {
      this.drum(bay, 5.5, 15, this.housing, -38, y, 0);
      this.drum(bay, 5.8, 2.5, FUEL, -38, y, 9);
    }
    if (!small) {
      this.box(bay, 16, 16, 11, this.mark, -18, -35, 0);
      this.box(bay, 16.4, 2.4, .6, this.accent, -18, -35, 11, false);
      this.box(bay, 13, 13, 8, this.mark, -18, -35, 11);
      this.box(bay, 14, 12, 8, this.mark, 18, -35, 0);
      this.box(bay, 14.4, 2.4, .6, this.accent, 18, -35, 8, false);
    }

    // Ore intake: a rail comes in through a hatch in the left wall and ends at a buffer stop by the
    // lift. A cart on it carries a fresh asteroid chunk with gold veins; salvage cases line the rail.
    const railY = hero.y - padH * .10, railEnd = hero.x - padW / 2 - gutter * 1.25, railStart = -20;
    const rlen = u(railEnd - railStart);
    const rail = this.at(this.deck, railStart, railY);
    for (let x = 4; x < rlen; x += 10) this.box(rail, 3, 26, 1, this.housingDark, x, 0, 0, false);
    for (const side of [-1, 1]) this.box(rail, rlen, 2.6, 2, STEEL, rlen / 2, side * 9, 1);
    this.box(rail, 6, 28, 8, this.accent, rlen - 3, 0, 0);
    const wallX = u((small ? 6 : 30) - railStart);
    for (const side of [-1, 1]) this.box(rail, 10, 8, 16, GIRDER.chord, wallX, side * 18, 0);
    this.box(rail, 10, 44, 4, GIRDER.chord, wallX, 0, 16);
    this.light(rail, 2.6, 2.6, wallX, 0, 20.6, 'beacon', AMBER);
    const cart = this.at(this.deck, railEnd - 26 * s, railY);
    this.box(cart, 34, 24, 4, this.housingDark, 0, 0, 1.5);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) this.drum(cart, 2.6, 3, STEEL, sx * 13, sy * 9, 0, false);
    this.rock(cart, 0, 0, 5.5, 13, 3);
    this.crystals(cart, [[-4, 3, 7], [3, 4, 6], [5, -4, 5], [-2, -5, 5]], 20);
    if (!small) for (let k = 0; k < 3; k++) {
      const x = railEnd - (30 + k * 20) * s;
      const case_ = this.at(this.deck, x, railY + 26 * s);
      this.box(case_, 16, 10, 7, this.mark, 0, 0, 0);
      this.box(case_, 2.4, 10.4, 7.4, SALVAGE, 0, 0, 0, false);
    }
  }

  /** A painted floor outline (flat, no shadow) with hazard ticks at the corners. */
  private floorFrame(parent: THREE.Object3D, x0: number, y0: number, x1: number, y1: number): void {
    const w = x1 - x0, h = y1 - y0, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    for (const y of [y0, y1]) this.box(parent, w, 1.4, .3, this.mark, cx, y, 0, false);
    for (const x of [x0, x1]) this.box(parent, 1.4, h, .3, this.mark, x, cy, 0, false);
    for (const [x, y] of [[x0, y0], [x1, y0], [x0, y1], [x1, y1]]) {
      const tick = this.box(parent, 7, 2.2, .4, this.accent, x, y, 0, false);
      tick.rotation.z = Math.PI / 4;
    }
  }
  /** A faceted asteroid chunk in the game's stone colour, resting at z0. */
  private rock(parent: THREE.Object3D, x: number, y: number, z0: number, r: number, seed: number): void {
    const s = this.s, rnd = ((n: number) => (): number => (n = (n * 16807) % 2147483647) / 2147483647)(seed * 977 + 1);
    const g = this.own(new THREE.IcosahedronGeometry(r * s, 1)).toNonIndexed();
    const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), seen = new Map<string, number>();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const key = v.toArray().map(n => n.toFixed(2)).join();
      if (!seen.has(key)) seen.set(key, .78 + rnd() * .34);
      v.multiplyScalar(seen.get(key)!); v.z *= .7;
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    this.owned.push(g);
    this.part(parent, g, STONE_ROCK, new THREE.Vector3(2 * r * s, 2 * r * s, 1.4 * r * s), x * s, y * s, (z0 + r * .7) * s, true);
  }

  /** Small gold mineral crystals (five-sided points), tilted a little, standing at z0. */
  private crystals(parent: THREE.Object3D, at: number[][], z0: number): THREE.Mesh[] {
    const s = this.s, out: THREE.Mesh[] = [];
    for (const [x, y, h] of at) {
      const g = this.own(new THREE.ConeGeometry(2.2 * s, h * s, 5));
      g.rotateX(Math.PI / 2);
      const m = this.part(parent, g, GOLD, new THREE.Vector3(4.4 * s, 4.4 * s, h * s), x * s, y * s, (z0 + h / 2) * s, false);
      m.rotation.set(Math.sin(x + y) * .35, Math.cos(x * y) * .35, x);
      out.push(m);
    }
    return out;
  }
  /** Pose at time t (seconds since start). */
  private pose(t: number): void {
    const s = this.s, gripHalf = 5 / 2 * s, target = new THREE.Vector2();
    let z = 32 * s, open = 1, held = -1, work = -1, item = -1;
    if (this.reduced) {
      // Static: parked, both cassettes resting where the cycle starts.
      target.copy(this.park);
      this.job.slots.forEach((item, i) => { if (item >= 0) this.rest(item, i); });
    } else {
      this.plan(t + 2);
      while (this.stepAt < this.steps.length - 1 && this.steps[this.stepAt].t1 <= t) {
        this.stepAt++;
        const st = this.steps[this.stepAt];
        if (st.set) {
          const [slot, item] = st.set;
          this.occ[slot] = item;
          if (item >= 0) this.rest(item, slot);
          if (item === 1 && slot > 0) this.fillAt = st.t0 + CYCLE.grip;
        }
      }
      if (this.stepAt > 64) { this.steps.splice(0, 32); this.stepAt -= 32; }
      const st = this.steps[this.stepAt], f = THREE.MathUtils.clamp((t - st.t0) / (st.t1 - st.t0), 0, 1);
      const moving = st.from.distanceToSquared(st.to) > 1;
      target.copy(st.from).lerp(st.to, moving ? easeSwing(f) : 0);
      z = st.z0 + (st.z1 - st.z0) * ease(f);
      open = st.o0 + (st.o1 - st.o0) * ease(f);
      held = st.held; work = st.at; item = st.it;
    }
    z += gripHalf;
    // Two-link reach in the deck plane; the elbow always bends away from the pad.
    const dx = target.x - this.base.x, dy = -(target.y - this.base.y);
    const d = THREE.MathUtils.clamp(Math.hypot(dx, dy), Math.abs(this.L1 - this.L2) + 1, this.L1 + this.L2 - 1);
    const elbow = Math.acos(THREE.MathUtils.clamp((this.L1 ** 2 + this.L2 ** 2 - d * d) / (2 * this.L1 * this.L2), -1, 1));
    const inner = Math.acos(THREE.MathUtils.clamp((this.L1 ** 2 + d * d - this.L2 ** 2) / (2 * this.L1 * d), -1, 1));
    const yaw = Math.atan2(dy, dx) - inner;
    this.turret.rotation.z = yaw;
    this.link2.rotation.z = Math.PI - elbow;
    this.wrist.rotation.z = -(yaw + this.link2.rotation.z);
    // Gripper hangs below the wrist; the cable stretches between them.
    const wristZ = 44 * s;
    this.gripper.position.z = z - gripHalf;
    this.cable.position.z = this.gripper.position.z + 5 * s;
    this.cable.scale.z = Math.max(.01, wristZ - (this.gripper.position.z + 5 * s));
    // Claws reach down the payload's sides: shorter for the shallow tray.
    if (item >= 0) this.clawZ += ((PAYLOAD_H[0] - PAYLOAD_H[item]) * .8 * s - this.clawZ) * (this.reduced ? 1 : .2);
    for (const c of this.claws) { c.position.y = c.userData.side * (9.5 + 3.5 * open) * s; c.position.z = this.clawZ; }
    // A held payload rides in the claws, its top against the spreader; the others rest in their sockets.
    if (held >= 0 && this.cassettes[held].parent !== this.gripper) {
      this.gripper.add(this.cassettes[held]);
      this.cassettes[held].position.set(0, 0, -PAYLOAD_H[held] * s);
    }
    // Clamp jaws open while their socket is empty or being worked, and shut on a seated payload.
    for (const k of [1, 2]) {
      const want = this.occ[k] < 0 || work === k ? 1 : 0;
      this.jawOpen[k] += (want - this.jawOpen[k]) * (this.reduced ? 1 : .12);
      for (const p of this.jaws[k]) p.rotation.z = -p.userData.side * .62 * this.jawOpen[k];
    }
    this.poseLift(t);
    const pulse = .55 + .45 * Math.sin(t * 4.2);
    for (const b of this.beacons) b.color.set(b.userData.base).multiplyScalar(this.reduced ? 1 : .7 + .3 * pulse);
    // Chase lights run up the launch track towards the gate.
    for (const c of this.chase) {
      const on = this.reduced ? .8 : Math.pow(.5 + .5 * Math.cos((t * 1.6 - c.k * .14) * Math.PI * 2), 4);
      c.m.color.set(c.m.userData.base).multiplyScalar(.25 + .75 * on);
    }
  }

  /** Lift platform, gate and the load on it; the ore tray comes back up empty and refills in its clamp. */
  private poseLift(t: number): void {
    while (this.lifts.length && this.lifts[0].t0 + LIFT_RUN < t - 1) this.lifts.shift();
    const run = this.reduced ? undefined : this.lifts.find(l => t >= l.t0 && t <= l.t0 + LIFT_RUN);
    let z = 0, gate = 1;
    if (run) {
      const u = t - run.t0, L = LIFT, shut = L.sink + L.gate, open = shut + L.hold;
      if (u < L.sink) z = -L.depth * ease(u / L.sink);
      else if (u < shut) { z = -L.depth; gate = 1 - ease((u - L.sink) / L.gate); }
      else if (u < open) { z = -L.depth; gate = 0; }
      else if (u < open + L.gate) { z = -L.depth; gate = ease((u - open) / L.gate); }
      else z = -L.depth * (1 - ease((u - open - L.gate) / L.sink));
    }
    // The tray is emptied below deck, halfway through the hold.
    if (run && run.item === 1 && t - run.t0 > LIFT.sink + LIFT.gate + LIFT.hold / 2) this.oreCount = 0;
    const s = this.s;
    this.platform.position.z = z * s;
    for (const d of this.doors) d.position.y = d.userData.side * (5.5 + 11 * gate) * s;
    const load = this.occ[0];
    if (load >= 0 && this.cassettes[load].parent === this.deck) this.cassettes[load].position.z = (SOCKET_Z[0] + z) * s;
    for (let p = 0; p < 2; p++) for (const i of this.payloadShadows[p]) this.shadows[i].visible = !(p === load && z < -.5);
    // Refill: crystals reappear one by one once the tray is back in a clamp.
    if (this.reduced) this.oreCount = 4;
    else if ((this.occ[1] === 1 || this.occ[2] === 1) && t > this.fillAt) this.oreCount = Math.max(this.oreCount, Math.min(4, Math.floor((t - this.fillAt) / LIFT.refill)));
    this.ore.forEach((m, i) => { m.visible = i < this.oreCount; });
  }

  private rest(item: number, slot: number): void {
    const c = this.cassettes[item], at = this.slots[slot];
    if (c.parent !== this.deck) this.deck.add(c);
    c.position.set(at.x, -at.y, SOCKET_Z[slot] * this.s);
  }

  private advance(): void {
    this.pose((performance.now() - this.start) / 1000);
    this.scene3.updateMatrixWorld(true);
    this.high.updateMatrixWorld(true);
    this.deck.updateMatrixWorld(true);
    for (let i = 0; i < this.casters.length; i++) this.shadows[i].matrix.multiplyMatrices(this.flatten, this.casters[i].matrixWorld);
    for (const sh of this.shadows) sh.matrixWorld.copy(sh.matrix);
  }

  // Replay the same job list, joints, lights and moving cargo on Canvas / WebGL1.
  // Project the major solids in paint order, with flat shading instead of a GPU depth pass.
  updateFallback(time: number): void {
    if (!this.fallback.length || time < this.nextDraw) return;
    this.nextDraw = this.reduced ? Infinity : time + 50;
    this.advance();
    for (const [layer, g] of this.fallback) {
      g.clear();
      const parts: THREE.Mesh[] = [];
      layer.traverseVisible(obj => {
        if (obj instanceof THREE.Mesh && obj.material !== this.ink) parts.push(obj);
      });
      parts.sort((a,b) => a.matrixWorld.elements[14] - b.matrixWorld.elements[14]);
      for (const part of parts) this.paintPart(g, part);
    }
  }

  private paintPart(g: Phaser.GameObjects.Graphics, part: THREE.Mesh): void {
    const geom = part.geometry, mat = part.material as THREE.MeshBasicMaterial;
    if (!geom.boundingBox) geom.computeBoundingBox();
    const {min, max} = geom.boundingBox!;
    const m = part.matrixWorld.elements;
    const project = (x: number, y: number, z: number) => ({
      x: m[0]*x + m[4]*y + m[8]*z + m[12],
      y: -(m[1]*x + m[5]*y + m[9]*z + m[13]) - this.tilt*(m[2]*x + m[6]*y + m[10]*z + m[14]),
    });
    const shadow = mat === this.shade;
    const colour = mat.color?.getHex() ?? 0x8195ab;
    const dark = (colour & 0xfefefe) >>> 1;
    const face = (points: {x:number;y:number}[], tint: number) => {
      g.fillStyle(tint, shadow ? .16 : mat.opacity).fillPoints(points,true);
      if (!shadow && !mat.transparent) g.lineStyle(1,0x0b1530,.82).strokePoints(points,true);
    };
    const ring = (z: number) => [project(min.x,min.y,z), project(max.x,min.y,z),
      project(max.x,max.y,z),project(min.x,max.y,z)];
    const top = ring(max.z);
    if (!shadow) {
      const bottom = ring(min.z);
      for (let i=0; i<4; i++) {
        const j=(i+1)%4;
        if ((top[j].x-top[i].x)*(bottom[i].y-top[i].y) > (top[j].y-top[i].y)*(bottom[i].x-top[i].x))
          face([top[i],top[j],bottom[j],bottom[i]],dark);
      }
    }
    if (geom instanceof THREE.CylinderGeometry && geom.parameters.radialSegments === 18) {
      const p=project(0,0,max.z), r=Math.hypot(m[0],m[1])*max.x;
      g.fillStyle(colour,shadow ? .16 : 1).fillCircle(p.x,p.y,r);
      if (!shadow) g.lineStyle(1.3,0x0b1530).strokeCircle(p.x,p.y,r);
    } else face(top,colour);
  }

  private render(renderer: Phaser.Renderer.WebGL.WebGLRenderer, camera: Phaser.Cameras.Scene2D.Camera, layer: THREE.Scene): void {
    if (layer === this.deck) this.advance();
    const wv = camera.worldView;
    this.cam.left = wv.x; this.cam.right = wv.right; this.cam.top = -wv.y; this.cam.bottom = -wv.bottom;
    this.cam.updateProjectionMatrix();
    this.cam.projectionMatrix.multiply(this.lean);
    renderer.pipelines.clear();
    const t = this.three!;
    t.resetState();
    t.setViewport(camera.x, renderer.height - camera.y - camera.height, camera.width, camera.height);
    t.clear(false, true, true);
    t.render(layer, this.cam);
    t.resetState();
    renderer.pipelines.rebind();
  }
}
