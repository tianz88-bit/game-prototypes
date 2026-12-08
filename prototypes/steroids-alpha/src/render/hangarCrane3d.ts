// Hangar crane study (owner, 8 December 2026; preview only, behind ?crane=1). An articulated overhead
// crane beside the title Sparrow picks a cargo cassette off a deck slot, swings it over the pad edge and
// seats it in a cradle on the pad, then carries it back on the next pass. Render-only: no input, no
// gameplay state. Drawn in Three.js through a Phaser Extern on the shared WebGL2 context (as rocks3d).
// Look: painted cel forms (3 toon bands, navy ink), cobalt housings, orange machinery, cream marks and
// small cyan lights. Projection: top-down with a slight oblique lean so each part shows a thin lower edge.
import Phaser from 'phaser';
import * as THREE from 'three';
import { threeFor } from './rocks3d';
import type { MenuRect } from './landingLayout';

const COBALT = '#2f5fc4';
const COBALT_DARK = '#1f3f88';
const ORANGE = '#ef8a2b';
const CREAM = '#f3e6c4';
const CYAN = '#61e6f0';
const STEEL = '#4f5f69';
const INK = new THREE.Color('#0b1530');
/** One move (grab, swing, seat, park) in seconds; the loop is two moves, there and back. */
const MOVE_SECONDS = 6.4;
/** Screen lift per unit of height: how much of each part's lower edge shows. */
const LEAN = 0.32;
/** Shadow offset per unit of height (screen right, screen down), matching the ship's contact shadow. */
const SHADOW = { x: 0.3, y: 0.42 };
/** The arm draws over the ship; the deck (slots, resting cassette, shadows) draws under it. */
const DEPTH = 0.5;
const DECK_DEPTH = -2.4;
/** Part size relative to the pad: broad blocks that still read on a folded phone. */
const CHUNK = 2.3;

/** True when the crane study can run: WebGL2 renderer and ?crane=1. */
export function hangarCraneAvailable(scene: Phaser.Scene): boolean {
  if (new URLSearchParams(location.search).get('crane') !== '1') return false;
  const r = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  return scene.game.renderer.type === Phaser.WEBGL && typeof WebGL2RenderingContext !== 'undefined' && r.gl instanceof WebGL2RenderingContext;
}

function bandTexture(levels: number[]): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(levels), levels.length, 1, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  return t;
}
const bands = bandTexture([95, 175, 255]);
/** Lighting study (?lit=1): deeper shadow band, warm housings, longer shadows from an upper-left key. */
const litBands = bandTexture([70, 160, 255]);
/** Background prop palette: muted so the ship and the buttons keep the strongest colour. */
const LIT = {
  housing: '#3a4250', housingDark: '#2b313c', arm: '#7a4a32', accent: '#c98a3a', mark: '#8a8070',
  shadow: { x: .5, y: .62 }, shadowAlpha: .42,
};
/** Overhead girder height (part units) and the screen line it follows, as fractions of the view. */
const GIRDER = { chord: '#20252f', brace: '#171b23', z: 60, from: { x: -.03, y: .45 }, to: { x: .55, y: -.05 } };

type Phase = { at: number; from: number };
const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const easeSwing = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class HangarCrane3D {
  private readonly scene3 = new THREE.Scene();
  private readonly deck = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(0, 1, 0, -1, -4000, 4000);
  private readonly lean = new THREE.Matrix4();
  private readonly flatten = new THREE.Matrix4();
  private readonly three: THREE.WebGLRenderer;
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
  private readonly cassette = new THREE.Group();
  private readonly beacons: THREE.MeshBasicMaterial[] = [];
  private readonly reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly start = performance.now();
  private readonly lit = new URLSearchParams(location.search).get('lit') === '1';
  private readonly housing = this.lit ? LIT.housing : COBALT;
  private readonly housingDark = this.lit ? LIT.housingDark : COBALT_DARK;
  private readonly arm = this.lit ? LIT.arm : ORANGE;
  private readonly accent = this.lit ? LIT.accent : ORANGE;
  private readonly mark = this.lit ? LIT.mark : CREAM;
  /** ?tilt= overrides the oblique lean so different tilts can be compared. */
  private readonly tilt = ((): number => { const v = Number(new URLSearchParams(location.search).get('tilt')); return Number.isFinite(v) && v > 0 && v <= 1.2 ? v : LEAN; })();
  /** Lit study only: overhead parts that pass over the deck but under the menu UI. */
  private readonly high = new THREE.Scene();

  constructor(private scene: Phaser.Scene, hero: MenuRect, padW: number, padH: number, gutter: number) {
    const renderer = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
    this.three = threeFor(renderer.gl as WebGL2RenderingContext, scene.game.canvas);
    this.cam.position.z = 2000;
    this.ink = this.own(new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));
    this.shade = this.own(new THREE.MeshBasicMaterial({
      color: '#050b10', transparent: true, opacity: this.lit ? LIT.shadowAlpha : .3, depthWrite: false,
      stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
    }));
    for (const layer of [this.scene3, this.deck, this.high]) {
      if (this.lit) {
        const key = new THREE.DirectionalLight('#ffd29a', 3.2), rim = new THREE.DirectionalLight(CYAN, 1.2);
        key.position.set(-.6, .6, .8).multiplyScalar(100);
        rim.position.set(.7, -.6, .3).multiplyScalar(100);
        layer.add(key, rim, new THREE.AmbientLight('#37476e', .9));
        continue;
      }
      const sun = new THREE.DirectionalLight('#fff1db', 2.6);
      sun.position.set(-.45, .55, 1).multiplyScalar(100);
      layer.add(sun, new THREE.AmbientLight('#9aa8d4', 1.15));
    }
    // Sizes follow the pad (about 250 px tall on the desktop title).
    const s = this.s = padH / 250 * CHUNK;
    const edge = Math.min(28, Math.max(10, padW * .12)), innerW = padW - edge * 1.64, innerH = padH - edge * 1.64;
    const grateX = hero.x + padW / 2 + gutter * .59;
    this.base = new THREE.Vector2(grateX, hero.y - padH / 2 + 2 * s);
    this.slots = [
      new THREE.Vector2(grateX, hero.y + padH / 2 + 8 * s),
      // Lit study: the cradle sits in the pad's far (lower-left) corner, so the arm reaches across the ship.
      new THREE.Vector2(hero.x + innerW * .37 * (this.lit ? -1 : 1), hero.y + innerH * .36),
    ];
    this.park = new THREE.Vector2(this.base.x - 30 * s, this.base.y + 40 * s);
    const reach = Math.max(...this.slots.map(p => p.distanceTo(this.base)));
    this.L1 = reach * .56; this.L2 = reach * .52;
    this.lean.set(1, 0, 0, 0, 0, 1, this.tilt, 2000 * this.tilt, 0, 0, 1, 0, 0, 0, 0, 1);
    const sh = this.lit ? LIT.shadow : SHADOW;
    this.flatten.set(1, 0, sh.x, 0, 0, 1, -sh.y, 0, 0, 0, 0, .3, 0, 0, 0, 1);
    this.cable = this.build();
    const layers: [THREE.Scene, number][] = [[this.deck, DECK_DEPTH], [this.scene3, DEPTH]];
    if (this.lit) { this.buildProps(hero, padW, padH, gutter, innerW, innerH); layers.push([this.high, -1]); }
    for (const [layer, depth] of layers) {
      const ext = scene.add.extern().setDepth(depth) as Phaser.GameObjects.Extern & { render: (r: Phaser.Renderer.WebGL.WebGLRenderer, c: Phaser.Cameras.Scene2D.Camera) => void };
      ext.render = (r, c) => this.render(r, c, layer);
      this.externs.push(ext);
    }
  }

  destroy(): void {
    for (const e of this.externs) if (e.active) e.destroy();
    for (const o of this.owned) o.dispose();
    this.owned.length = 0;
  }

  /** Current pose for checks: gripper height and whether the cassette is held. */
  state(): { held: boolean; z: number; open: number } {
    return { held: this.cassette.parent === this.gripper, z: this.gripper.position.z + 44 * this.s, open: this.claws[0]?.position.y ?? 0 };
  }

  private own<T extends { dispose(): void }>(o: T): T { this.owned.push(o); return o; }

  private mat(color: string): THREE.Material {
    let m = this.mats.get(color);
    if (!m) { m = this.own(new THREE.MeshToonMaterial({ color, gradientMap: this.lit ? litBands : bands })); this.mats.set(color, m); }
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

  /** Small unlit light; pulses when it is a beacon. */
  private light(parent: THREE.Object3D, w: number, d: number, x: number, y: number, z: number, beacon = false): void {
    const s = this.s, m = this.own(new THREE.MeshBasicMaterial({ color: CYAN }));
    const l = new THREE.Mesh(this.own(new THREE.BoxGeometry(w * s, d * s, 1.2 * s)), m);
    l.position.set(x * s, y * s, z * s);
    parent.add(l);
    if (beacon) this.beacons.push(m);
  }

  /** Cream corner ticks of a deck slot (flat, no shadow). */
  private slot(at: THREE.Vector2, cradle: boolean): void {
    const g = new THREE.Group();
    g.position.set(at.x, -at.y, 0);
    this.deck.add(g);
    this.box(g, 32, 24, 1.5, STEEL, 0, 0, 0, false);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      this.box(g, 7, 1.6, .6, this.mark, sx * 12.5, sy * 11, 1.5, false);
      this.box(g, 1.6, 6, .6, this.mark, sx * 15, sy * 8.5, 1.5, false);
    }
    if (cradle) for (const sx of [-1, 1]) this.box(g, 3, 10, 3, this.accent, sx * 15.5, 0, 1.5);
  }

  private build(): THREE.Mesh {
    this.slot(this.slots[0], false);
    this.slot(this.slots[1], true);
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
    // Cargo cassette: cobalt body, orange end caps, cream chevrons and a cyan status light.
    this.box(this.cassette, 26, 16, 9, COBALT);
    for (const sx of [-1, 1]) this.box(this.cassette, 3, 16.5, 9.5, this.accent, sx * 12, 0, 0, false);
    for (const dx of [-8, 7]) {
      const chevron = this.box(this.cassette, 6, 1.8, .6, this.mark, dx, 2.2, 9, false);
      chevron.rotation.z = .6;
      const pair = this.box(this.cassette, 6, 1.8, .6, this.mark, dx, -2.2, 9, false);
      pair.rotation.z = -.6;
    }
    this.light(this.cassette, 2.4, 2.4, 0, 5.5, 9.6, true);
    return cable;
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
    const s = this.s, view = this.scene.scale.gameSize, vw = view.width / this.scene.cameras.main.zoom, vh = view.height / this.scene.cameras.main.zoom;
    // Overhead girder: two chords with rungs and diagonal braces, high above the deck.
    const a = { x: GIRDER.from.x * vw, y: GIRDER.from.y * vh }, b = { x: GIRDER.to.x * vw, y: GIRDER.to.y * vh };
    const len = Math.hypot(b.x - a.x, b.y - a.y) / s, z = GIRDER.z;
    const girder = this.at(this.high, a.x, a.y, z, -Math.atan2(b.y - a.y, b.x - a.x));
    // Dark, close to a silhouette: it frames the scene without pulling the eye from the ship.
    for (const side of [-1, 1]) this.box(girder, len, 4, 6, GIRDER.chord, len / 2, side * 9, z);
    for (let x = 6; x < len; x += 20) {
      this.box(girder, 3, 18, 3, GIRDER.brace, x, 0, z + 1.5);
      const brace = this.box(girder, 21, 2.2, 2.5, GIRDER.brace, x + 10, 0, z + 1.5);
      brace.rotation.z = (x / 20) % 2 < 1 ? .72 : -.72;
    }
    for (let x = 60; x < len; x += 160) this.box(girder, 3, 20, 1.2, this.mark, x, 0, z + 6, false);
    // Pad clamps on each side of the pad, jaws pointing at the ship.
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const clamp = this.at(this.deck, hero.x + dx * innerW * .47, hero.y + dy * innerH * .47, 0, Math.atan2(dy, -dx));
      this.box(clamp, 9, 12, 5, this.housingDark, 0, 0, 0);
      this.box(clamp, 6, 4, 3, this.accent, 7, 0, 2);
      this.box(clamp, 4, 8, .6, this.mark, -1.5, 0, 5, false);
    }
    // Deck clutter: a crate stack left of the pad, fuel canisters beside the crane's deck slot.
    const crates = this.at(this.deck, hero.x - padW / 2 - gutter * 1.9, hero.y + padH * .3);
    this.box(crates, 18, 18, 12, this.mark, -6, 4, 0);
    this.box(crates, 16, 16, 11, this.arm, 13, -3, 0);
    this.box(crates, 15, 15, 10, this.mark, -4, 3, 12);
    for (const [x, y] of [[-6, 4], [-4, 3]]) this.box(crates, 18, 2.5, .6, this.accent, x, y, x === -6 ? 12 : 22, false);
    const cans = this.at(this.deck, hero.x + padW / 2 + gutter * 1.9, hero.y + padH * .44);
    for (const [x, y] of [[0, 0], [11, 3], [4, 11]]) {
      this.drum(cans, 5.5, 15, this.housing, x, y, 0);
      this.drum(cans, 5.8, 2.5, this.accent, x, y, 9);
    }
  }

  /** Pose at time t (seconds since start). */
  private pose(t: number): void {
    const s = this.s, travel = 32 * s, seat = 10.5 * s, gripHalf = 5 / 2 * s;
    const n = Math.floor(t / MOVE_SECONDS), u = (t / MOVE_SECONDS) % 1;
    const from = this.slots[n % 2], to = this.slots[(n + 1) % 2];
    const phases: [number, number][] = [[0, .14], [.14, .24], [.24, .3], [.3, .4], [.4, .64], [.64, .74], [.74, .8], [.8, .88], [.88, 1]];
    const k = (i: number): number => { const [a, b] = phases[i]; return (u - a) / (b - a); };
    const target = new THREE.Vector2(), mix = (a: THREE.Vector2, b: THREE.Vector2, f: number): THREE.Vector2 => target.copy(a).lerp(b, f);
    let z = travel, open = 1, held = false;
    if (this.reduced) { mix(to, to, 0); z = seat + gripHalf; open = 0; held = false; }
    else if (u < .14) mix(this.park, from, easeSwing(k(0)));
    else if (u < .24) { mix(from, from, 0); z = travel + (seat + gripHalf - travel) * ease(k(1)); }
    else if (u < .3) { mix(from, from, 0); z = seat + gripHalf; open = 1 - ease(k(2)); }
    else if (u < .4) { mix(from, from, 0); z = seat + gripHalf + (travel - seat - gripHalf) * ease(k(3)); open = 0; held = true; }
    else if (u < .64) { mix(from, to, easeSwing(k(4))); open = 0; held = true; }
    else if (u < .74) { mix(to, to, 0); z = travel + (seat + gripHalf - travel) * ease(k(5)); open = 0; held = true; }
    else if (u < .8) { mix(to, to, 0); z = seat + gripHalf; open = ease(k(6)); }
    else if (u < .88) { mix(to, to, 0); z = seat + gripHalf + (travel - seat - gripHalf) * ease(k(7)); }
    else mix(to, this.park, easeSwing(k(8)));
    // Two-link reach in the deck plane; the elbow always bends away from the pad.
    const dx = target.x - this.base.x, dy = -(target.y - this.base.y);
    const d = THREE.MathUtils.clamp(Math.hypot(dx, dy), Math.abs(this.L1 - this.L2) + 1, this.L1 + this.L2 - 1);
    const elbow = Math.acos(THREE.MathUtils.clamp((this.L1 ** 2 + this.L2 ** 2 - d * d) / (2 * this.L1 * this.L2), -1, 1));
    const inner = Math.acos(THREE.MathUtils.clamp((this.L1 ** 2 + d * d - this.L2 ** 2) / (2 * this.L1 * d), -1, 1));
    const yaw = Math.atan2(dy, dx) + inner;
    this.turret.rotation.z = yaw;
    this.link2.rotation.z = -(Math.PI - elbow);
    this.wrist.rotation.z = -(yaw + this.link2.rotation.z);
    // Gripper hangs below the wrist; the cable stretches between them.
    const wristZ = 44 * s;
    this.gripper.position.z = z - gripHalf - wristZ;
    this.cable.position.z = this.gripper.position.z + 5 * s;
    this.cable.scale.z = Math.max(.01, wristZ - (this.gripper.position.z + 5 * s));
    for (const c of this.claws) c.position.y = c.userData.side * (9.5 + 3.5 * open) * s;
    // Cassette rides in the claws while held, otherwise it rests on the slot it was put down on.
    if (held) {
      if (this.cassette.parent !== this.gripper) this.gripper.add(this.cassette);
      this.cassette.position.set(0, 0, -9 * s);
    } else {
      const rest = u >= .3 && u < .74 ? to : u < .3 ? from : to;
      if (this.cassette.parent !== this.deck) this.deck.add(this.cassette);
      this.cassette.position.set(rest.x, -rest.y, 1.5 * s);
    }
    const pulse = .55 + .45 * Math.sin(t * 4.2);
    for (const b of this.beacons) b.color.set(CYAN).multiplyScalar(this.reduced ? 1 : .7 + .3 * pulse);
  }

  private render(renderer: Phaser.Renderer.WebGL.WebGLRenderer, camera: Phaser.Cameras.Scene2D.Camera, layer: THREE.Scene): void {
    // The deck draws first each frame: pose once there, then both layers share it.
    if (layer === this.deck) {
      this.pose((performance.now() - this.start) / 1000);
      this.scene3.updateMatrixWorld(true);
      this.high.updateMatrixWorld(true);
      this.deck.updateMatrixWorld(true);
      for (let i = 0; i < this.casters.length; i++) this.shadows[i].matrix.multiplyMatrices(this.flatten, this.casters[i].matrixWorld);
      for (const sh of this.shadows) sh.matrixWorld.copy(sh.matrix);
    }
    const wv = camera.worldView;
    this.cam.left = wv.x; this.cam.right = wv.right; this.cam.top = -wv.y; this.cam.bottom = -wv.bottom;
    this.cam.updateProjectionMatrix();
    this.cam.projectionMatrix.multiply(this.lean);
    renderer.pipelines.clear();
    const t = this.three;
    t.resetState();
    t.setViewport(camera.x, renderer.height - camera.y - camera.height, camera.width, camera.height);
    t.clear(false, true, true);
    t.render(layer, this.cam);
    t.resetState();
    renderer.pipelines.rebind();
  }
}
