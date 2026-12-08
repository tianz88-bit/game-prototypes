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
const GIRDER = { chord: '#20252f', brace: '#171b23' };
/** Hangar set (lit study): gantry height in part units; gate position relative to the pad (pad heights). */
const HANGAR = { gantryZ: 60, gateAhead: .9, gateTop: .2, hatch: { length: 68, width: 54 }, smallPad: 160 };
const RED = '#ff5a4a';
const AMBER = '#ffb347';
/** Lore colours, kept to small accents: mineral gold, stone, fuel cyan and a muted salvage purple. */
const GOLD = '#f5c331';
const STONE_ROCK = '#8b847c';
const FUEL = '#3fb6c0';
const SALVAGE = '#8a63b8';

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
  private readonly chase: { m: THREE.MeshBasicMaterial; k: number }[] = [];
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
    const s = this.s, u = (px: number): number => px / s, small = padH < HANGAR.smallPad;
    // The set reads as three working areas around the lift: launch (track and hatch, top), cargo
    // (crane and loading bay, right) and ore intake (rail from the wall, left). Props sit on those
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
    const start = new THREE.Vector2(hero.x, hero.y - padH / 2), gate = new THREE.Vector2(hero.x + padH * HANGAR.gateAhead, padH * HANGAR.gateTop);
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

    // Cargo: a painted loading bay around the cassette lift beside the crane. Fuel canisters wait in a
    // row on its outer edge; the mineral bin and supply crates wait on its front line for loading.
    const bay = this.at(this.deck, this.slots[0].x, this.slots[0].y);
    this.floorFrame(bay, -27, small ? -24 : -44, 49, 24);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      this.box(bay, 4.5, 4.5, 11, this.housingDark, sx * 20, sy * 15, 0);
      this.light(bay, 2, 2, sx * 20, sy * 15, 11.6, 'beacon', sy < 0 ? CYAN : AMBER);
    }
    for (const y of [-13, 0, 13]) {
      this.drum(bay, 5.5, 15, this.housing, 38, y, 0);
      this.drum(bay, 5.8, 2.5, FUEL, 38, y, 9);
    }
    if (!small) {
      this.box(bay, 24, 17, 7, this.arm, 20, -33, 0);
      this.box(bay, 20, 13, .8, GIRDER.brace, 20, -33, 7, false);
      this.crystals(bay, [[14, -31, 6], [19, -36, 8], [24, -30, 7], [27, -35, 5], [21, -32, 9]], 7);
      this.box(bay, 16, 16, 11, this.mark, -12, -33, 0);
      this.box(bay, 16.4, 2.4, .6, this.accent, -12, -33, 11, false);
      this.box(bay, 13, 13, 8, this.mark, -12, -33, 11);
    }

    // Ore intake: a rail comes in through a hatch in the left wall and ends at a buffer stop by the
    // lift. A cart on it carries a fresh asteroid chunk with gold veins; salvage cases line the rail.
    const railY = hero.y + padH * .12, railEnd = hero.x - padW / 2 - gutter * 1.25, railStart = -20;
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
  private crystals(parent: THREE.Object3D, at: number[][], z0: number): void {
    const s = this.s;
    for (const [x, y, h] of at) {
      const g = this.own(new THREE.ConeGeometry(2.2 * s, h * s, 5));
      g.rotateX(Math.PI / 2);
      const m = this.part(parent, g, GOLD, new THREE.Vector3(4.4 * s, 4.4 * s, h * s), x * s, y * s, (z0 + h / 2) * s, false);
      m.rotation.set(Math.sin(x + y) * .35, Math.cos(x * y) * .35, x);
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
    for (const b of this.beacons) b.color.set(b.userData.base).multiplyScalar(this.reduced ? 1 : .7 + .3 * pulse);
    // Chase lights run up the launch track towards the gate.
    for (const c of this.chase) {
      const on = this.reduced ? .8 : Math.pow(.5 + .5 * Math.cos((t * 1.6 - c.k * .14) * Math.PI * 2), 4);
      c.m.color.set(c.m.userData.base).multiplyScalar(.25 + .75 * on);
    }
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
