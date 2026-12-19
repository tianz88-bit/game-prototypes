// The 3D battlefield in the Chimera Reels toon style: stepped-ramp materials with dark outlines,
// chamfered low-poly vehicles and toy soldiers, windowed city blocks, trees that vehicles flatten,
// and batched effects (fx.ts). Top-down camera, angled so building height reads. Sim (x, y) maps to
// three (x, 0, y).
//
// Draw-call budget: each vehicle is 2-3 merged meshes plus their outlines; creeps, buildings,
// trees and every effect type are one InstancedMesh each. Low quality drops shadows (and fewer
// puffs, no outlines on props and trees); units and buildings keep outlines, which make the style read.
import { bankMeshes, holeTest, WATER_Y } from './riverbanks';
import * as THREE from 'three';
import { FIELD_W, MAP_H, ROAD_COLOR, YARD, baseOf, yardOf, inRect, inYard, type GameMap, type Rect, type Side } from '../../sim/map';
import { SKINS_PER_VEHICLE, TUNE, VEHICLE_TYPES, stats, weapon, type VehicleType, type WeaponKey } from '../../sim/tune';
import type { PointState, WorldEvent } from '../../sim/world';
import { makeRng } from '../../sim/rng';
import type { Snapshot, VVehicle } from '../view';
import { BuildingsView } from './buildings';
import { PropsView } from './props';
import { streetMeshes } from './streets';
import { FurnitureView } from './furniture';
import { shapePath } from './shapes';
import { onUiArt, uiTexture, UI_TINT } from './uiArt';
import { Fx } from './fx';
import { GroundMarks } from './groundMarks';
import { roundMesh, tracerFraction } from './rounds';
import { loadTexArt, onTexArt, texImage } from './texArt';
import { groundSkin } from './groundTex';
import { DressingView } from './dressing';
import { groundingMesh } from './grounding';
import { build } from './kit';
import { mergeKit } from './kitGeo';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { findTracks, trackGeometry, trackMap } from './railtrack';
import { TEAM, creepModel, vehicleModel } from './models';
import { ENV_LINE, cbox, cyl, mergeParts, mute, outlineMat, toonMat, WALL_BOUNCE, WALL_BOUNCE_HIGH, WALL_BOUNCE_LOW, edgeRimMat, withBevel, withSmoothNormals } from './toon';

export const SIDE_COL: Record<Side, string> = { 1: '#3d7fe0', 2: '#e0483d' };
const NEUTRAL = '#ececec';
const MAX_CREEPS = 160;
const MAX_TREES = 600;
/** Thrown and fallen soldiers drawn at once (a pool; the oldest goes first). */
const MAX_BODIES = 48;
const SKY = '#26313a';
/** Units are drawn larger than the sim body so they stand out from cars and props (looks only:
 *  hit radii, muzzles and the heli's flight height are unchanged in the world). */
const UNIT_SCALE = 1.2;
/** Warm key light from the upper left of the screen (north-west). Lighting pass, 8 Dec 2026, at
 *  about 50 degrees; lowered to about 40 (19 Dec 2026, Defilade study) so shadows run longer and
 *  every block and vehicle reads with more depth. */
const SUN_DIR = new THREE.Vector3(-60, 62, -40).normalize();
const FX = TUNE.fx;
/** Contact-shadow strength with and without sun shadows. */
const BLOB_HIGH = 0.38, BLOB_LOW = 0.55;
/** Vehicle edge highlight: colour, and width past the dark outline (model metres; about one CSS
 *  pixel at phone scale). */
const EDGE_RIM = '#d9d5ca', EDGE_RIM_PX = 0.12;

interface VehicleMesh {
  group: THREE.Group; body: THREE.Group; turret: THREE.Group; spin: THREE.Object3D | null; blur: THREE.Mesh | null;
  /** Group height that keeps a scaled heli at its real altitude. */
  yOff: number;
  type: VehicleType; side: Side; skin: number; shield: THREE.Mesh | null; boost: number; recoil: number; lx: number; ly: number; speed: number; dust: number; smoke: number; tilt: number;
  /** Metres driven since the last track mark; health last frame and the hit flash left (s). */
  track: number; lastHp: number; flash: number;
  /** Health bar over the vehicle, drawn in 3D (on top of everything) so the HUD canvas need not redraw every frame. */
  bar: THREE.Group; barFill: THREE.Mesh;
  /** Ghost's spotting pulse: a red diamond over enemies inside a friendly pulse (seen through buildings). */
  mark: THREE.Sprite | null;
}

/** World size of the health bar over a vehicle (about 26 x 3 px at the default camera). */
const BAR_W = 2.3, BAR_H = 0.3;
/** Width of the bar over a building being shot. */
const BUILDING_BAR_W = 5;
/** World size of a capture point's letter badge over its flag. */
const BADGE = 3;
/** How each weapon's rounds look: the vehicle that fires it, colour, size, muzzle flash, smoke trail,
 *  a flash where it ends, and the height it flies from and to (h1 0 = the ground target). */
const WFX: Record<WeaponKey, { from: VehicleType; scale: number; flash: number; trail: string; endFlash: boolean; h1: number }> = {
  cannon: { from: 'tank', scale: 1.5, flash: 1.6, trail: '#cfc8bb', endFlash: false, h1: 1 },
  hmg: { from: 'tank', scale: 0.45, flash: 0.45, trail: '', endFlash: true, h1: 1.5 },
  autocannon: { from: 'apc', scale: 0.7, flash: 0.7, trail: '', endFlash: true, h1: 1.5 },
  atm: { from: 'apc', scale: 1.2, flash: 1, trail: '#e9e4da', endFlash: false, h1: 1 },
  gunpod: { from: 'heli', scale: 0.9, flash: 0.9, trail: '', endFlash: true, h1: 0.5 },
  rockets: { from: 'heli', scale: 1.1, flash: 0.8, trail: '#e9e4da', endFlash: false, h1: 0.5 },
  aagun: { from: 'aa', scale: 0.6, flash: 0.7, trail: '', endFlash: true, h1: 6 },
  mines: { from: 'aa', scale: 1, flash: 0, trail: '', endFlash: false, h1: 0 },
  aamissile: { from: 'heli', scale: 0.9, flash: 0.6, trail: '#e9e4da', endFlash: false, h1: 13 },
  sam: { from: 'aa', scale: 1.2, flash: 1, trail: '#e9e4da', endFlash: false, h1: 13 },
  smoke: { from: 'tank', scale: 1, flash: 0, trail: '', endFlash: false, h1: 0 },
  squaddrop: { from: 'apc', scale: 1, flash: 0, trail: '', endFlash: false, h1: 0 },
};
const MAX_MINES = 96, MAX_PIPS = 6;
/** The aim guide while an aim stick is dragged: from your vehicle to where the shot goes. */
/** A dragged aim stick: from (x0, y0) to the aim point; `turret` the angle the gun points now (a
 *  fainter line shows it catching up). */
export interface Aiming {
  x0: number; y0: number; x1: number; y1: number; slot: 0 | 1; splash: number; turret: number; locked: boolean;
  /** The shot's footprint on the ground, drawn while the stick is held (in the style of
   *  top-down brawlers): `strip` a straight shot to full range, `cone` a spread or lock-on cone,
   *  `lob` a shell to the aim point with its blast circle, `self` an effect around the vehicle. */
  shape: 'strip' | 'cone' | 'lob' | 'self';
  /** Range (m), strip half-width or cone half-angle (rad), and the circle radius for `self`. */
  range: number; width: number; radius: number;
}

/** Most points in one aim footprint outline. */
const AIM_PTS = 48;

interface ShotFx { id: number; mesh: THREE.Mesh; weapon: WeaponKey; x: number; y: number; dx: number; dy: number; speed: number; left: number; total: number; h0: number; h1: number; trail: number; home: number }
interface Pulse { mesh: THREE.Mesh; age: number; x: number; y: number }
interface Tracer { age: number; x: number; z: number; dx: number; dz: number; javelin: boolean; smokeStep: number; detailed: boolean;
  /** Javelin only: the vehicle it dives onto (followed in flight), its apex height and flight time. */
  tgt: number; apex: number; dur: number }
/** A soldier's last attack: 0 rifle, 1 javelin; age in seconds. */
interface CreepAct { kind: 0 | 1; age: number }
/** A wreck stays for the round (Defilade study): burning, then smoking, then smouldering, then cold. */
interface Wreck { type: VehicleType; age: number; x: number; y: number; rot: number; tx: number; tz: number; smoke: number; drop: number; air: boolean; seen: boolean }
/** A soldier killed: thrown by a nearby blast, or just falling where it stood; lies a while, then sinks. */
interface Body { x: number; y: number; z: number; vx: number; vy: number; vz: number; spin: number; ax: number; ay: number; heading: number; age: number; side: Side; landed: boolean }

/** Radial falloff used for the vehicles' contact shadows. */
function blobTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(20,18,16,1)');
  g.addColorStop(0.55, 'rgba(20,18,16,0.6)');
  g.addColorStop(1, 'rgba(20,18,16,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
}

/** Metres per ripple tile. */
const RIPPLE_M = 9;

/** Codex's water ripple tile, its average linear colour, and whether it has loaded. */
function rippleTexture(): { tex: THREE.Texture; avg: THREE.Color; has: { value: number } } {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.fillStyle = '#808080'; c.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const avg = new THREE.Color(0.5, 0.5, 0.5), has = { value: 0 };
  const load = () => {
    const img = texImage('water-ripple');
    if (!img || has.value) return;
    c.drawImage(img, 0, 0, 256, 256);
    const d = c.getImageData(0, 0, 256, 256).data;
    const sum = [0, 0, 0];
    for (let i = 0; i < d.length; i += 4) for (let j = 0; j < 3; j++) sum[j] += d[i + j];
    const n = d.length / 4;
    avg.setRGB(sum[0] / n / 255, sum[1] / n / 255, sum[2] / n / 255, THREE.SRGBColorSpace);
    tex.needsUpdate = true;
    has.value = 1;
  };
  load();
  onTexArt(load);
  return { tex, avg, has };
}

export class WarScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(TUNE.camera.fov, 1, 1, 700);
  buildings: BuildingsView | null = null;
  props: PropsView | null = null;
  readonly fx = new Fx(SUN_DIR);
  /** The round's craters, tracks and settled dust, painted into the ground. */
  readonly marks = new GroundMarks();
  private mapGroup: THREE.Group | null = null;
  /** District pair of the loaded map, e.g. '3-4'. */
  mapKey = '';
  private readonly sun = new THREE.DirectionalLight('#ffe8c8', 2.4);
  private vehicles = new Map<number, VehicleMesh>();
  private creeps: THREE.InstancedMesh;
  private creepLines: THREE.InstancedMesh;
  /** Attack poses: the rifle shouldered, and kneeling with the javelin launcher. */
  private creepPoses: { mesh: THREE.InstancedMesh; line: THREE.InstancedMesh }[] = [];
  private creepAct = new Map<number, CreepAct>();
  private lastCreeps: { id: number; side: Side; x: number; y: number; heading: number; moving: boolean }[] = [];
  /** Trees, one instanced mesh (and outline) per map tile so the camera skips those off screen. */
  private trees: THREE.InstancedMesh[] = [];
  private readonly viewFrustum = new THREE.Frustum();
  private readonly tmpSphere = new THREE.Sphere();
  private treeLines: THREE.InstancedMesh[] = [];
  private furniture: FurnitureView | null = null;
  private treeList: { x: number; y: number; s: number; r: number; down: number; fx: number; fy: number; m: number; k: number }[] = [];
  private wrecks: Wreck[] = [];
  /** Wrecks: one instanced batch (and outline) per vehicle type, so a field of them costs 8 draws. */
  private readonly wreckBatches = new Map<VehicleType, { mesh: THREE.InstancedMesh; line: THREE.InstancedMesh }>();
  private readonly wreckFrustum = new THREE.Frustum();
  private readonly wreckSphere = new THREE.Sphere();
  private wrecksDirty = false;
  private bodies: Body[] = [];
  private bodyMesh!: THREE.InstancedMesh;
  private bodyLine!: THREE.InstancedMesh;
  /** Recent blasts, so a soldier killed by one is thrown away from it. */
  private recentBooms: { x: number; y: number; size: number; t: number }[] = [];
  /** Camera kick on your own big gun (decays). */
  private readonly kick = new THREE.Vector2();
  private readonly hitMat = stencilWrite(new THREE.MeshBasicMaterial({ color: '#fff6e6' }), 2);
  private readonly hitMeMat = stencilWrite(new THREE.MeshBasicMaterial({ color: '#fff6e6' }));
  private shots: ShotFx[] = [];
  private tracers: Tracer[] = [];
  private readonly tracerBatches = [roundMesh('rifle'), roundMesh('javelin')].map(
    mesh => new THREE.InstancedMesh(mesh.geometry, mesh.material, 400));
  private readonly tracerTransform = new THREE.Object3D();
  private pointMarks: { base: THREE.Mesh; ring: THREE.Mesh; pulse: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; capturedAt: number; fill: THREE.Mesh; flag: THREE.Mesh; owner: number; badge: THREE.Sprite; tex: THREE.CanvasTexture; cv: HTMLCanvasElement; key: string; name: string }[] = [];
  private readonly barGeo = new THREE.PlaneGeometry(1, 1);
  private readonly barBg = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.55, depthTest: false, depthWrite: false });
  private readonly barMats = new Map<string, THREE.MeshBasicMaterial>();
  /** Health bars over buildings being shot (a small pool; each shows for a few seconds after a hit). */
  private readonly bBars: { id: number; until: number; hp: number; bar: THREE.Group; fill: THREE.Mesh }[] = [];
  private readonly tmpE = new THREE.Euler();
  private mySide: Side | 0 = 0;
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpX = new THREE.Vector3();
  private readonly tmpJ = new THREE.Vector3();
  private readonly tmpQ = new THREE.Quaternion();
  private readonly tmpS = new THREE.Vector3();
  private readonly tmpC = new THREE.Color();
  private revealTex: THREE.CanvasTexture | null = null;
  private water: THREE.ShaderMaterial | null = null;
  /** The vehicle currently wearing the player-yellow outline. */
  private outlined = -1;
  /** What a tap on the fire button would shoot (main.ts sets it each frame): a vehicle wears a red
   *  outline, a soldier a red ring. */
  private target: { x: number; y: number; id: number; creep: boolean } | null = null;
  private targeted = -1;
  private readonly targetLine = stencilWrite(outlineMat('#ff3b30', 0.3), 2);
  private readonly targetRing = (() => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.25, 28).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: '#ff3b30', transparent: true, opacity: 0.9, depthWrite: false }));
    m.renderOrder = 8;
    m.visible = false;
    return m;
  })();
  private camPos = new THREE.Vector3(160, 60, 126);
  private camLook = new THREE.Vector3(160, 0, 96);
  private shake = 0;
  private time = 0;
  private high = true;
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly unitMat = stencilWrite(withBevel(toonMat({ vertexColors: true })), 2);
  private readonly unitLine = stencilWrite(outlineMat('#121418', 0.15), 2);
  /** Light hairline outside the dark outline on each vehicle's shaded side (not on your own: the
   *  lime band does that job there). */
  private readonly unitRim = (() => {
    // Drawn after every vehicle (renderOrder) and only where none drew (stencil still 0), so the
    // shells of overlapping parts never show as light lines across a hull.
    const m = edgeRimMat(EDGE_RIM, 0.15 + EDGE_RIM_PX, SUN_DIR);
    m.stencilWrite = true; m.stencilRef = 0; m.stencilFunc = THREE.EqualStencilFunc; m.stencilFuncMask = 3; // bit 4 marks water openings
    m.stencilZPass = THREE.KeepStencilOp; m.stencilFail = THREE.KeepStencilOp; m.stencilZFail = THREE.KeepStencilOp;
    return m;
  })();
  /**
   * Your own vehicle: a lime band around its outer silhouette only (owner, 6 Dec 2026). Your
   * vehicle's body and dark outlines write 1 to the stencil buffer; the lime shell, thicker and drawn
   * after them, shows only where the stencil is still 0, so no lime crosses the vehicle itself.
   */
  private readonly meBody = stencilWrite(withBevel(toonMat({ vertexColors: true })));
  private readonly meDark = stencilWrite(this.unitLine.clone());
  private readonly meLime = (() => {
    const m = outlineMat(UI_TINT.self, 0.34);
    m.stencilWrite = true; m.stencilRef = 1; m.stencilFunc = THREE.NotEqualStencilFunc; m.stencilFuncMask = 3;
    m.stencilZPass = THREE.KeepStencilOp; m.stencilFail = THREE.KeepStencilOp; m.stencilZFail = THREE.KeepStencilOp;
    return m;
  })();
  /** Soft contact shadow under every vehicle (also the only shadow on Low graphics). */
  private readonly blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  // A small chevron on the ground ahead of each ground vehicle: the way it faces, where its front
  // armour is and the direction it drives fastest. Local +X is forward; 1 unit long.
  private readonly arrowGeo = (() => {
    const s = new THREE.Shape();
    s.moveTo(0.5, 0); s.lineTo(-0.5, 0.55); s.lineTo(-0.2, 0); s.lineTo(-0.5, -0.55); s.closePath();
    return new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2);
  })();
  private readonly arrowMats: Record<Side, THREE.MeshBasicMaterial> = {
    1: new THREE.MeshBasicMaterial({ color: TEAM[1].light, transparent: true, opacity: 0.9, depthWrite: false }),
    2: new THREE.MeshBasicMaterial({ color: TEAM[2].light, transparent: true, opacity: 0.9, depthWrite: false }),
  };
  private readonly arrowEdge = new THREE.MeshBasicMaterial({ color: '#15191e', transparent: true, opacity: 0.7, depthWrite: false });
  private readonly blobMat = new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: BLOB_LOW });
  /** The heli's ground shadow: lighter and wider the higher it flies, apart from its sun shadow. */
  private readonly airBlobMat = new THREE.MeshBasicMaterial({ map: this.blobMat.map, transparent: true, depthWrite: false, opacity: BLOB_LOW * 0.5 });
  private readonly wreckMat = toonMat({ color: '#3a3430' });
  private readonly blurMat = new THREE.MeshBasicMaterial({ color: '#1d2026', transparent: true, opacity: 0.16, depthWrite: false });
  // Commander ability effects: Rush's shield bubble and Ghost's spotting pulse ring.
  private readonly shieldGeo = new THREE.SphereGeometry(1, 16, 10);
  private readonly shieldMat = new THREE.MeshBasicMaterial({ color: '#ff9ad0', transparent: true, opacity: 0.28, depthWrite: false });
  private readonly pulseGeo = new THREE.RingGeometry(0.94, 1, 64).rotateX(-Math.PI / 2);
  private pulses: Pulse[] = [];
  private readonly blurGeo = new THREE.CircleGeometry(5.3, 28).rotateX(-Math.PI / 2);
  /** AT mines on the ground (yours and your side's always; enemy ones only close to you). */
  private readonly mineMesh: THREE.InstancedMesh;
  /** Aim guide: a line on the ground and a ring where aimed rounds land. */
  private readonly aimLine: THREE.Mesh;
  private readonly gunLine: THREE.Mesh;
  private readonly aimRing: THREE.Mesh;
  /** The aim footprint: a translucent fill and a brighter rim (rebuilt while aiming), the
   *  weapon's reach as a faint circle, and the lock-on bracket. */
  private readonly aimFill: THREE.Mesh;
  private readonly aimRim: THREE.Mesh;
  private readonly aimReach: THREE.Mesh;
  private readonly aimBlast: THREE.Mesh;
  private readonly lockBox: THREE.Group;
  /** Your main weapon's ammo pips, under your health bar. */
  private readonly ammoBar = new THREE.Group();
  private readonly pipBg: THREE.Mesh[] = [];
  private readonly pipFill: THREE.Mesh[] = [];

  constructor() {
    loadTexArt();
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 200, 420);
    this.scene.add(new THREE.HemisphereLight('#e4ecff', '#5a5040', 1.25));
    this.sun.position.copy(SUN_DIR).multiplyScalar(150);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -110; sc.right = 110; sc.top = 110; sc.bottom = -110; sc.near = 10; sc.far = 400;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun, this.sun.target);

    const cg = creepModel();
    this.creeps = new THREE.InstancedMesh(cg, this.unitMat, MAX_CREEPS);
    this.creeps.castShadow = true;
    this.creeps.frustumCulled = false;
    this.creeps.count = 0;
    this.creepLines = new THREE.InstancedMesh(cg, outlineMat('#16181d', 0.09), MAX_CREEPS);
    this.creepLines.instanceMatrix = this.creeps.instanceMatrix;
    this.creepLines.frustumCulled = false;
    this.creepLines.count = 0;
    this.scene.add(this.creeps, this.creepLines, this.fx.group);
    for (const pose of ['aim', 'kneel'] as const) {
      const g = creepModel(pose);
      const mesh = new THREE.InstancedMesh(g, this.unitMat, MAX_CREEPS);
      mesh.castShadow = true;
      const line = new THREE.InstancedMesh(g, outlineMat('#16181d', 0.09), MAX_CREEPS);
      line.instanceMatrix = mesh.instanceMatrix;
      mesh.frustumCulled = line.frustumCulled = false;
      mesh.count = line.count = 0;
      this.scene.add(mesh, line);
      this.creepPoses.push({ mesh, line });
    }

    for (const batch of this.tracerBatches) {
      batch.count = 0;
      batch.frustumCulled = false;
      batch.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(batch);
    }

    // Codex's sheet 61: a dark toy disc with one centre lamp; the lamp takes the instance colour.
    const mineGeo = mergeKit(build('mine', 1.5, 1.5, 0.28).map((q) => ({ ...q, c: q.label === 'indicator' ? '#ffffff' : '#5a5f5f' })));
    this.mineMesh = new THREE.InstancedMesh(mineGeo, new THREE.MeshBasicMaterial({ vertexColors: true }), MAX_MINES);
    this.mineMesh.count = 0;
    this.mineMesh.frustumCulled = false;
    this.scene.add(this.mineMesh);
    const guide = (color: string) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.5, depthTest: false, depthWrite: false });
    this.aimLine = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), guide('#ffffff'));
    this.aimRing = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2), guide('#ffffff'));
    this.gunLine = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), guide('#ffffff'));
    (this.gunLine.material as THREE.MeshBasicMaterial).opacity *= 0.45;
    const dyn = (n: number) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); return g; };
    this.aimFill = new THREE.Mesh(dyn(AIM_PTS * 3), guide('#ffffff'));
    (this.aimFill.material as THREE.MeshBasicMaterial).opacity = 0.2;
    this.aimRim = new THREE.Mesh(dyn(AIM_PTS * 6), guide('#ffffff'));
    (this.aimRim.material as THREE.MeshBasicMaterial).opacity = 0.75;
    this.aimReach = new THREE.Mesh(new THREE.RingGeometry(0.985, 1, 72).rotateX(-Math.PI / 2), guide('#ffffff'));
    (this.aimReach.material as THREE.MeshBasicMaterial).opacity = 0.22;
    this.aimBlast = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), guide('#ffffff'));
    (this.aimBlast.material as THREE.MeshBasicMaterial).opacity = 0.28;
    for (const m of [this.aimLine, this.aimRing, this.gunLine, this.aimFill, this.aimRim, this.aimReach, this.aimBlast]) { m.renderOrder = 9; m.visible = false; m.frustumCulled = false; this.scene.add(m); }
    // Lock-on bracket: four corners, each two thin bars, lying flat at the heli's height.
    this.lockBox = new THREE.Group();
    const lockMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    const bar = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    for (let k = 0; k < 4; k++) {
      const corner = new THREE.Group();
      const a = new THREE.Mesh(bar, lockMat), b = new THREE.Mesh(bar, lockMat);
      a.scale.set(2, 1, 0.4); a.position.set(1, 0, 0);
      b.scale.set(0.4, 1, 2); b.position.set(0, 0, 1);
      a.renderOrder = b.renderOrder = 40;
      corner.add(a, b);
      this.lockBox.add(corner);
    }
    this.lockBox.visible = false;
    this.scene.add(this.lockBox);
    onUiArt(() => this.applyUiArt());
    for (let i = 0; i < MAX_PIPS; i++) {
      const bg = new THREE.Mesh(this.barGeo, this.barBg), fill = new THREE.Mesh(this.barGeo, this.barMat('#ffffff'));
      bg.renderOrder = 30; fill.renderOrder = 31;
      this.pipBg.push(bg); this.pipFill.push(fill);
      this.ammoBar.add(bg, fill);
    }
    this.ammoBar.visible = false;
    this.scene.add(this.ammoBar);

    this.fx.marks = this.marks;
    for (const t of VEHICLE_TYPES) {
      const model = vehicleModel(t, 1, 0);
      // Hull and turret merged, the turret knocked askew, so a wreck is one instance.
      const turret = model.turret.clone().applyMatrix4(new THREE.Matrix4().compose(
        new THREE.Vector3(0.55, model.turretY - 0.3, 0.45), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.22, 1.1, -0.18)), new THREE.Vector3(1, 1, 1)));
      const geo = mergeGeometries([model.hull, turret], false) ?? model.hull;
      const cap = Math.max(1, FX.wreckKeep);
      const mesh = new THREE.InstancedMesh(geo, this.wreckMat, cap);
      const line = new THREE.InstancedMesh(geo, this.unitLine, cap);
      line.instanceMatrix = mesh.instanceMatrix;
      mesh.castShadow = true;
      mesh.count = line.count = 0;
      mesh.frustumCulled = line.frustumCulled = false;
      this.scene.add(mesh, line);
      this.wreckBatches.set(t, { mesh, line });
    }
    const bg = creepModel('carry');
    this.bodyMesh = new THREE.InstancedMesh(bg, this.unitMat, MAX_BODIES);
    this.bodyLine = new THREE.InstancedMesh(bg, outlineMat('#16181d', 0.09), MAX_BODIES);
    this.bodyLine.instanceMatrix = this.bodyMesh.instanceMatrix;
    this.bodyMesh.count = this.bodyLine.count = 0;
    this.bodyMesh.visible = this.bodyLine.visible = false;
    this.bodyMesh.frustumCulled = this.bodyLine.frustumCulled = false;
    this.bodyMesh.setColorAt(0, this.tmpC.set(TEAM[1].body));
    this.scene.add(this.bodyMesh, this.bodyLine);
  }

  /** Before the frame is drawn: paint this frame's new ground marks (one batched draw). */
  beforeRender(renderer: THREE.WebGLRenderer) { this.marks.flush(renderer); }

  /** Build every vehicle model and compile every shader now, so nothing is built mid-fight. */
  prewarm(renderer: THREE.WebGLRenderer) {
    for (const t of VEHICLE_TYPES) for (const side of [1, 2] as Side[]) for (let k = 0; k < SKINS_PER_VEHICLE; k++) vehicleModel(t, side, k);
    // Compile skips hidden objects, and much starts hidden (empty effect batches, rubble before the
    // first collapse, Low-quality outlines): show everything while compiling, then put it back.
    const hidden: THREE.Object3D[] = [];
    this.scene.traverse((o) => { if (!o.visible) { hidden.push(o); o.visible = true; } });
    // The hit-flash materials are only put on a vehicle mid-fight: build their shaders now.
    const warm = new THREE.Scene(), g = vehicleModel('tank', 1, 0).hull;
    warm.add(new THREE.Mesh(g, this.hitMat), new THREE.Mesh(g, this.hitMeMat));
    // Shaders differ by where they draw: the screen (sRGB output), or an offscreen target (linear
    // output), which main.ts uses whenever the scene renders below the HUD's resolution (Low, or
    // adaptive resolution stepping down mid-fight). Build both sets, or every shader compiles
    // again, all at once, the first time that switch happens.
    const prev = renderer.getRenderTarget(), offscreen = new THREE.WebGLRenderTarget(4, 4);
    for (const target of [null, offscreen]) {
      renderer.setRenderTarget(target);
      renderer.compile(this.scene, this.camera);
      renderer.compile(warm, this.camera);
    }
    renderer.setRenderTarget(prev);
    offscreen.dispose();
    for (const o of hidden) o.visible = false;
    // Its stamps always draw into the marks texture; it sets that target itself.
    this.marks.prewarm(renderer);
  }

  /**
   * High: shadows and the full effect budget. Low: no shadows, fewer puffs, and no outlines on
   * props and trees (they double those triangles); buildings and units keep theirs, which carry
   * the look and keep units readable.
   */
  setQuality(high: boolean) {
    this.high = high;
    this.props?.setOutlines(high);
    for (const l of this.treeLines) l.visible = high;
    this.furniture?.setOutlines(high);
    this.sun.castShadow = high;
    // With sun shadows on, the contact blob only grounds the tracks, so the two never stack into one
    // dark patch; on Low it is the only shadow, so it carries more.
    this.blobMat.opacity = high ? BLOB_HIGH : BLOB_LOW;
    WALL_BOUNCE.value = high ? WALL_BOUNCE_HIGH : WALL_BOUNCE_LOW;
    this.airBlobMat.opacity = (high ? BLOB_HIGH : BLOB_LOW) * 0.5;
    this.fx.budget = high ? 1 : 0.45;
    this.marks.setQuality(high);
    this.scene.traverse((o) => { if (o instanceof THREE.Mesh) { const m = o.material as THREE.Material; m.needsUpdate = true; } });
  }

  // ------------------------------------------------------------------ map

  /** Build (or rebuild, on a new round) the map: ground, water, buildings, trees, points. */
  loadMap(map: GameMap, hp: number[], dir: number[]) {
    for (const bb of this.bBars) bb.until = 0;
    if (this.mapGroup) {
      this.scene.remove(this.mapGroup);
      this.mapGroup.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        const mat = o.material as THREE.Material;
        if (mat !== this.unitMat && mat !== this.unitLine && mat !== this.meBody && mat !== this.meDark && mat !== this.meLime && mat !== this.unitRim && mat !== this.water) mat.dispose();
      });
      this.buildings?.dispose();
      this.props?.dispose();
      this.furniture?.dispose();
    }
    const group = new THREE.Group();
    this.mapGroup = group;
    this.mapKey = map.districts.join('-');
    const unit = new THREE.BoxGeometry(1, 1, 1);
    const flat = (r: Rect, color: string, y: number, h = 0.2, keep = false) => {
      const m = new THREE.Mesh(unit.clone(), groundSkin(toonMat({ color: keep ? color : mute(color), env: true }), color));
      m.scale.set(r.x1 - r.x0, h, r.y1 - r.y0);
      m.position.set((r.x0 + r.x1) / 2, y, (r.y0 + r.y1) / 2);
      m.receiveShadow = true;
      group.add(m);
      return m;
    };
    // Grass beyond the map edge, a kerb line around it, then the streets.
    const outside = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), groundSkin(toonMat({ color: mute('#56664a'), env: true }), '#56664a'));
    outside.rotation.x = -Math.PI / 2;
    const W = map.w;
    outside.position.set(W / 2, -0.3, MAP_H / 2);
    outside.receiveShadow = true;
    group.add(outside);
    flat({ x0: -2, y0: -2, x1: W + 2, y1: MAP_H + 2 }, '#9d988c', -0.22);
    flat({ x0: 0, y0: 0, x1: W, y1: MAP_H }, '#878a88', -0.1, 0.2, true); // road: overcast civic grey
    // District ground first (each full half), then yards / plazas / runways on top, a hair higher each.
    // Ground decor covering a whole half is the district floor; on a street grid it is asphalt and
    // the blocks sit on it as raised sidewalks. Yards, plazas and runways go on top of those.
    const isFloor = (d: Rect) => d.y1 - d.y0 >= MAP_H - 0.01 && d.x1 - d.x0 >= FIELD_W / 2 - 7;
    // Each layer sits one step above the highest earlier layer it overlaps. Stacking by draw index
    // (0.0006 apart, capped) left overlapping layers such as rails on ballast within a depth-buffer
    // step of each other at this camera distance, so they flickered.
    const placed: { r: Rect; level: number }[] = [];
    const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    // Track stripes in the decor become textured track strips (railtrack.ts), laid after the rest.
    const { tracks, replaced } = findTracks(map.decor);
    for (const d of map.decor) {
      if (replaced.has(d)) continue;
      if (isFloor(d)) { flat(d, d.color, 0, 0.2, d.color === ROAD_COLOR); continue; }
      let level = 0;
      for (const p of placed) if (p.level >= level && overlaps(p.r, d)) level = p.level + 1;
      placed.push({ r: d, level });
      const m = flat(d, d.color, 0.05 + Math.min(level, 4) * 0.022);
      if (level > 4) { // deeper stacks than the height budget allows: bias the depth instead
        const mat = m.material as THREE.Material;
        mat.polygonOffset = true;
        mat.polygonOffsetUnits = -6 * (level - 4);
      }
    }
    for (const t of tracks) {
      let level = 0;
      for (const p of placed) if (p.level >= level && overlaps(p.r, t.r)) level = p.level + 1;
      placed.push({ r: t.r, level });
      const m = new THREE.Mesh(trackGeometry(t), toonMat({ map: trackMap(), env: true }));
      m.position.set((t.r.x0 + t.r.x1) / 2, 0.05 + Math.min(level, 4) * 0.022 + 0.1, (t.r.y0 + t.r.y1) / 2);
      m.receiveShadow = true;
      group.add(m);
    }
    for (const m of streetMeshes(map.layout)) group.add(m);
    this.water = null;
    for (const w of map.water) group.add(this.waterMesh(w));
    for (const m of bankMeshes(map.water, map.districts, SUN_DIR)) group.add(m);
    // Home yards (owner, 6 Dec 2026): a team-coloured apron behind each map edge, with a bold
    // stripe on the line the enemy cannot cross, and a deploy pad at the base.
    for (const s of [1, 2] as Side[]) {
      const b = baseOf(s, W), y = yardOf(s, W);
      const team = (r: Rect, color: string, h: number, keep = true) => flat(r, color, h, 0.24, keep);
      team(y, TEAM[s].body, 0.08, false);
      const edge = s === 1 ? YARD : W - YARD;
      team({ x0: edge - 0.7, y0: 0, x1: edge + 0.7, y1: MAP_H }, TEAM[s].accent, 0.13);
      for (let k = 6; k < MAP_H; k += 10) {
        const x0 = s === 1 ? 2 : W - 2 - 1.2;
        team({ x0, y0: k, x1: x0 + 1.2, y1: k + 5 }, TEAM[s].accent, 0.13);
      }
      team({ x0: b.x - 8, y0: b.y - 14, x1: b.x + 8, y1: b.y + 14 }, TEAM[s].accent, 0.11);
      team({ x0: b.x - 6.5, y0: b.y - 12.5, x1: b.x + 6.5, y1: b.y + 12.5 }, TEAM[s].body, 0.14);
    }
    // District border: a dashed yellow line (a one-district TDM arena has none).
    if (map.arena < 0) for (let y = 2; y < MAP_H; y += 8) flat({ x0: W / 2 - 0.35, y0: y, x1: W / 2 + 0.35, y1: y + 4.5 }, '#d9d2bd', 0.12);
    // Every ground layer so far skips the water openings, so the sunk water and bank walls show.
    if (map.water.length) group.traverse((o) => { if (o instanceof THREE.Mesh && !o.userData.pit) holeTest(o.material as THREE.Material); });

    this.buildings = new BuildingsView(map.buildings.map((b) => ({ ...b })), map.water);
    this.buildings.onDust = (x, y, size) => this.collapseDust(x, y, size);
    this.buildings.reset(hp, dir);
    this.buildings.mesh.castShadow = true;
    group.add(this.buildings.mesh);
    group.add(groundingMesh(map.buildings));
    this.props = new PropsView(map.buildings);
    this.props.setOutlines(this.high);
    this.props.onDebris = (x, y, kind) => this.propDebris(x, y, kind);
    this.props.reset(hp, dir);
    group.add(this.props.group);
    this.plantTrees(map, group);
    this.furniture = new FurnitureView(map, (x, y) =>
      map.water.some((w) => inRect(w, x, y, 1)) || map.points.some((p) => Math.hypot(p.x - x, p.y - y) < TUNE.capture.radius + 1));
    this.furniture.setOutlines(this.high);
    group.add(this.furniture.group);
    group.add(new DressingView(map).group);
    this.makePoints(map, group);
    this.scene.add(group);
    // Clear units and effects that belonged to the old map.
    for (const id of [...this.vehicles.keys()]) this.dropVehicle(id);
    this.wrecks = [];
    this.wrecksDirty = true;
    this.bodies = [];
    this.recentBooms = [];
    this.marks.setMap(map.w, MAP_H, this.high);
    for (const s of this.shots) this.scene.remove(s.mesh);
    this.shots = [];
    this.tracers = [];
    for (const batch of this.tracerBatches) batch.count = 0;
    this.fx.clear();
  }

  private waterMesh(r: Rect): THREE.Mesh {
    if (!this.water) {
      // Codex's ripple tile (loose/tex-water-ripple.png, 9 Dec 2026) adds detail on top of the
      // animated bands: two samples drifting apart, divided by the tile's average colour so the
      // water keeps its tone. Without the PNG uHasRipple is 0 and the water looks as before.
      const ripple = rippleTexture();
      this.water = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 }, uDeep: { value: new THREE.Color('#47677f') }, uShallow: { value: new THREE.Color('#5a7f99') }, uFoam: { value: new THREE.Color('#b7c8d0') },
          uRipple: { value: ripple.tex }, uRippleAvg: { value: ripple.avg }, uHasRipple: ripple.has,
        },
        vertexShader: 'varying vec2 vXZ; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vXZ = w.xz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: `
          uniform float uTime, uHasRipple; uniform vec3 uDeep, uShallow, uFoam, uRippleAvg; uniform sampler2D uRipple; varying vec2 vXZ;
          void main(){
            float a = sin(vXZ.x * 0.21 + uTime * 0.9) + sin(vXZ.y * 0.17 - uTime * 0.7) + sin((vXZ.x + vXZ.y) * 0.11 + uTime * 0.5);
            vec3 col = mix(uDeep, uShallow, step(0.9, a));
            vec3 r1 = texture2D(uRipple, vXZ / ${RIPPLE_M.toFixed(1)} + vec2(uTime * 0.012, uTime * 0.007)).rgb;
            vec3 r2 = texture2D(uRipple, vXZ / ${(RIPPLE_M * 1.37).toFixed(2)} + vec2(-uTime * 0.008, uTime * 0.011)).rgb;
            col *= mix(vec3(1.0), (r1 + r2) / (2.0 * uRippleAvg), uHasRipple);
            col = mix(col, uFoam, step(2.35, a) * 0.8);
            gl_FragColor = linearToOutputTexel(vec4(col, 1.0));
          }`,
      });
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0).rotateX(-Math.PI / 2), this.water);
    // Sunk below the land behind bank walls (riverbanks.ts); the ground skips the opening above it.
    m.position.set((r.x0 + r.x1) / 2, WATER_Y, (r.y0 + r.y1) / 2);
    m.userData.pit = true;
    return m;
  }

  /** Low-poly trees on gardens and green yards, and along the map edge. Vehicles flatten them. */
  private plantTrees(map: GameMap, group: THREE.Group) {
    const rng = makeRng(map.districts[0] * 31 + map.districts[1] * 7 + 3);
    const green = (hex: string) => { this.tmpC.set(hex); return this.tmpC.g > this.tmpC.r * 1.08 && this.tmpC.g > this.tmpC.b * 1.1; };
    const blocked = (x: number, y: number) =>
      map.buildings.some((b) => inRect(b, x, y, 2)) || map.water.some((w) => inRect(w, x, y, 1.5)) || map.layout.avenues.some((a) => inRect(a, x, y, 2)) ||
      map.points.some((p) => Math.hypot(p.x - x, p.y - y) < TUNE.capture.radius + 2) ||
      inYard(1, x, map.w, 2) || inYard(2, x, map.w, 2);
    const list: typeof this.treeList = [];
    for (const d of map.decor) {
      if (!green(d.color) || (d.x1 - d.x0) * (d.y1 - d.y0) > 6000) continue;
      const n = Math.min(6, Math.floor(((d.x1 - d.x0) * (d.y1 - d.y0)) / 60));
      for (let i = 0; i < n; i++) {
        const x = d.x0 + 1.5 + rng() * (d.x1 - d.x0 - 3), y = d.y0 + 1.5 + rng() * (d.y1 - d.y0 - 3);
        if (!blocked(x, y)) list.push({ x, y, s: 0.8 + rng() * 0.5, r: rng() * 6.28, down: 0, fx: 0, fy: 0, m: 0, k: 0 });
      }
    }
    // A broken tree line just outside the map frames the battlefield.
    for (let x = -6; x < map.w + 6; x += 5 + rng() * 4) for (const y of [-5 - rng() * 3, MAP_H + 5 + rng() * 3]) list.push({ x, y, s: 1 + rng() * 0.6, r: rng() * 6.28, down: 0, fx: 0, fy: 0, m: 0, k: 0 });
    for (let y = -2; y < MAP_H + 2; y += 5 + rng() * 4) for (const x of [-5 - rng() * 3, map.w + 5 + rng() * 3]) list.push({ x, y, s: 1 + rng() * 0.6, r: rng() * 6.28, down: 0, fx: 0, fy: 0, m: 0, k: 0 });
    this.treeList = list.slice(0, MAX_TREES);
    const geo = mergeKit(build('tree', 4, 4, 7)); // codex's sheet 57, round crown
    const mat = toonMat({ vertexColors: true, env: true }), lineMat = outlineMat(ENV_LINE, 0.07);
    const TILE = 96, tiles = new Map<number, typeof this.treeList>();
    for (const t of this.treeList) {
      const key = Math.floor((t.x + 16) / TILE) * 64 + Math.floor((t.y + 16) / TILE);
      const l = tiles.get(key); if (l) l.push(t); else tiles.set(key, [t]);
    }
    this.trees = []; this.treeLines = [];
    for (const list of tiles.values()) {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      mesh.castShadow = true;
      const lines = new THREE.InstancedMesh(geo, lineMat, list.length);
      lines.instanceMatrix = mesh.instanceMatrix;
      lines.visible = this.high;
      // Culling bounds: the trunks' spots, widened by a crown (and a felled tree's length).
      const box = new THREE.Box3();
      for (const t of list) box.expandByPoint(this.tmpV.set(t.x - 8, 0, t.y - 8)).expandByPoint(this.tmpV.set(t.x + 8, 13, t.y + 8));
      mesh.boundingBox = lines.boundingBox = box;
      mesh.boundingSphere = lines.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      list.forEach((t, k) => { t.m = this.trees.length; t.k = k; });
      mesh.add(lines);
      this.trees.push(mesh); this.treeLines.push(lines);
      group.add(mesh);
    }
    this.treeList.forEach((t, i) => this.placeTree(i, t));
  }

  private placeTree(i: number, t: (typeof this.treeList)[number]) {
    const e = new THREE.Euler(t.fy * t.down * 1.45, t.r, -t.fx * t.down * 1.45, 'YXZ');
    this.tmpQ.setFromEuler(e);
    const s = t.s * (1 - t.down * 0.25);
    this.tmpM.compose(this.tmpV.set(t.x, 0, t.y), this.tmpQ, this.tmpS.set(s, s, s));
    this.trees[t.m].setMatrixAt(t.k, this.tmpM);
    this.trees[t.m].instanceMatrix.needsUpdate = true;
  }

  private makePoints(map: GameMap, group: THREE.Group) {
    for (const m of this.pointMarks) { m.tex.dispose(); (m.badge.material as THREE.SpriteMaterial).dispose(); }
    this.pointMarks = [];
    this.pointsShown = true;
    const r = TUNE.capture.radius;
    // Codex's sheet 58: a slim 5 m pole; the flag and the floor ring take the owner's colour.
    const pole = mergeKit(build('capture', 30, 30, 5).filter((q) => q.label === 'pole'));
    for (const p of map.points) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.7, r, 56), new THREE.MeshBasicMaterial({ color: NEUTRAL, transparent: true, opacity: 0.85 }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p.x, 0.25, p.y);
      const fill = new THREE.Mesh(new THREE.CircleGeometry(r - 0.7, 56), new THREE.MeshBasicMaterial({ color: NEUTRAL, transparent: true, opacity: 0.2, depthWrite: false }));
      fill.rotation.x = -Math.PI / 2;
      fill.position.set(p.x, 0.22, p.y);
      const base = new THREE.Mesh(pole, this.unitMat);
      base.position.set(p.x, 0, p.y);
      base.castShadow = true;
      base.add(new THREE.Mesh(pole, this.unitLine));
      const flag = new THREE.Mesh(new THREE.BoxGeometry(3, 1.25, 0.27), toonMat({ color: NEUTRAL }));
      flag.position.set(p.x + 1.65, 4.22, p.y);
      flag.castShadow = true;
      // Letter badge over the flag: a sprite whose small texture is redrawn only when the owner changes.
      const cv = document.createElement('canvas');
      cv.width = cv.height = 96;
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, depthWrite: false, transparent: true }));
      badge.position.set(p.x, 7.5, p.y);
      badge.scale.setScalar(BADGE);
      badge.renderOrder = 32;
      const pulse = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48),
        new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide }));
      pulse.rotation.x = -Math.PI / 2;
      pulse.visible = false;
      group.add(ring, fill, base, flag, badge, pulse);
      this.pointMarks.push({ base, ring, pulse, capturedAt: -Infinity, fill, flag, owner: -1, badge, tex, cv, key: '', name: p.name });
    }
    this.applyUiArt();
  }

  /** Swaps codex's UI sprites onto the world-space guides once they load (health bars, aim line,
   *  splash ring, capture-point floor rings). Until then, and without art, the flat shapes stay. */
  private applyUiArt() {
    const frame = uiTexture('unit-health-frame'), fill = uiTexture('unit-health-fill');
    if (frame && !this.barBg.map) { this.barBg.map = frame; this.barBg.color.set('#ffffff'); this.barBg.opacity = 0.95; this.barBg.needsUpdate = true; }
    if (fill) for (const m of this.barMats.values()) if (!m.map) { m.map = fill; m.needsUpdate = true; }
    const line = uiTexture('aim-line-normal'), am = this.aimLine.material as THREE.MeshBasicMaterial;
    if (line && !am.map) {
      const t = line.clone();
      t.wrapS = THREE.RepeatWrapping;
      t.needsUpdate = true;
      am.map = t; am.opacity = 0.85; am.needsUpdate = true;
    }
    const splash = uiTexture('tank-splash'), rm = this.aimRing.material as THREE.MeshBasicMaterial;
    if (splash && !rm.map) {
      this.aimRing.geometry = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
      rm.map = splash; rm.opacity = 0.9; rm.needsUpdate = true;
    }
    const floor = uiTexture('point-floor');
    if (floor) for (const pm of this.pointMarks) {
      const m = pm.ring.material as THREE.MeshBasicMaterial;
      if (m.map) continue;
      const r = (pm.ring.geometry as THREE.RingGeometry).parameters.outerRadius;
      pm.ring.geometry = new THREE.PlaneGeometry(r * 2, r * 2);
      m.map = floor; m.depthWrite = false; m.needsUpdate = true;
    }
  }

  // ------------------------------------------------------------------ units

  private makeVehicle(v: VVehicle): VehicleMesh {
    const model = vehicleModel(v.type, v.side, v.skin);
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    group.scale.setScalar(UNIT_SCALE);
    const yOff = -model.lift * (UNIT_SCALE - 1);
    const blob = new THREE.Mesh(this.blobGeo, this.blobMat);
    const r = stats(v.type).radius;
    if (v.type === 'heli') {
      // Altitude-dependent: at flight height the footprint spreads and fades.
      const k = (stats('heli').altitude ?? 14) / 14;
      blob.material = this.airBlobMat;
      blob.scale.set(r * 2.6 * (1 + 0.5 * k), 1, r * 2.6 * (1 + 0.5 * k));
    } else blob.scale.set(r * 2.6, 1, r * 1.9);
    blob.position.y = (0.08 - yOff) / UNIT_SCALE;
    blob.renderOrder = 1;
    group.add(blob);
    if (v.type !== 'heli') {
      // Above every ground layer (plazas and yards reach 0.34 m) so it is never buried; a dark
      // outline underneath keeps it readable on pale paving and on asphalt alike.
      const at = (r * 1.5 + 1.8) / UNIT_SCALE, y = (0.42 - yOff) / UNIT_SCALE;
      const edge = new THREE.Mesh(this.arrowGeo, this.arrowEdge);
      edge.position.set(at - 0.12 / UNIT_SCALE, y - 0.01 / UNIT_SCALE, 0);
      edge.scale.setScalar(2.5 / UNIT_SCALE);
      edge.renderOrder = 2;
      const arrow = new THREE.Mesh(this.arrowGeo, this.arrowMats[v.side]);
      arrow.position.set(at, y, 0);
      arrow.scale.setScalar(2 / UNIT_SCALE);
      arrow.renderOrder = 3;
      group.add(edge, arrow);
    }
    const add = (geo: THREE.BufferGeometry, parent: THREE.Object3D) => {
      const m = new THREE.Mesh(geo, this.unitMat);
      m.castShadow = true;
      const rim = new THREE.Mesh(geo, this.unitRim);
      rim.renderOrder = 5;
      m.add(new THREE.Mesh(geo, this.unitLine), rim);
      parent.add(m);
      return m;
    };
    add(model.hull, body);
    const turret = new THREE.Group();
    turret.position.y = model.turretY;
    body.add(turret);
    add(model.turret, turret);
    let spin: THREE.Object3D | null = null, blur: THREE.Mesh | null = null;
    if (model.spin) {
      spin = add(model.spin, body);
      spin.position.set(...model.spinAt);
      if (v.type === 'heli') {
        blur = new THREE.Mesh(this.blurGeo, this.blurMat);
        blur.position.set(model.spinAt[0], model.spinAt[1] - 0.05, model.spinAt[2]);
        body.add(blur);
      }
    }
    this.scene.add(group);
    const bar = new THREE.Group();
    const bg = new THREE.Mesh(this.barGeo, this.barBg);
    bg.scale.set(BAR_W + 0.16, BAR_H + 0.16, 1);
    bg.renderOrder = 30;
    const barFill = new THREE.Mesh(this.barGeo, this.barMat(SIDE_COL[v.side]));
    barFill.scale.set(BAR_W, BAR_H, 1);
    barFill.renderOrder = 31;
    bar.add(bg, barFill);
    this.scene.add(bar);
    return { group, body, turret, spin, blur, yOff, type: v.type, side: v.side, skin: v.skin, shield: null, boost: 0, recoil: 0, lx: v.x, ly: v.y, speed: 0, dust: 0, smoke: 0, tilt: 0, track: 0, lastHp: v.hp, flash: 0, bar, barFill, mark: null };
  }

  /** Enemies inside an active friendly Ghost pulse get a pulsing diamond, drawn over buildings. */
  private drawReveals(snap: Snapshot) {
    const R = TUNE.commanders.ghost.pulseRadius;
    const ghosts = this.mySide ? snap.vehicles.filter((v) => v.side === this.mySide && v.active && v.cmd === 3) : [];
    const k = 1 + 0.12 * Math.sin(this.time * 10);
    for (const v of snap.vehicles) {
      const m = this.vehicles.get(v.id);
      if (!m) continue;
      const on = v.side !== this.mySide && ghosts.some((g) => (g.x - v.x) ** 2 + (g.y - v.y) ** 2 < R * R);
      if (on && !m.mark) {
        m.mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.revealTexture(), depthTest: false, depthWrite: false, transparent: true }));
        m.mark.renderOrder = 33;
        this.scene.add(m.mark);
      }
      if (!m.mark) continue;
      m.mark.visible = on;
      if (!on) continue;
      m.mark.position.set(v.x, m.type === 'heli' ? (stats('heli').altitude ?? 14) : 2, v.y);
      m.mark.scale.setScalar(2.6 * k);
    }
  }

  private revealTexture(): THREE.CanvasTexture {
    if (this.revealTex) return this.revealTex;
    const cv = document.createElement('canvas');
    cv.width = cv.height = 64;
    const c = cv.getContext('2d')!;
    c.strokeStyle = '#ff6b5a'; c.lineWidth = 6; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(32, 5); c.lineTo(56, 32); c.lineTo(32, 59); c.lineTo(8, 32); c.closePath(); c.stroke();
    this.revealTex = new THREE.CanvasTexture(cv);
    this.revealTex.colorSpace = THREE.SRGBColorSpace;
    return this.revealTex;
  }

  private drawAiming(a: Aiming | null) {
    this.aimLine.visible = this.aimRing.visible = this.gunLine.visible = this.aimFill.visible = this.aimRim.visible = this.aimReach.visible = this.aimBlast.visible = !!a;
    if (!a) return;
    const col = a.locked ? '#ffe14d' : a.slot ? '#ff9a5a' : '#ffffff';
    const dx = a.x1 - a.x0, dy = a.y1 - a.y0, len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx);
    for (const m of [this.aimLine, this.aimRing, this.aimFill, this.aimRim, this.aimReach, this.aimBlast]) (m.material as THREE.MeshBasicMaterial).color.set(col);
    // Where the gun points right now, until it is on the aim line.
    const off = Math.abs(Math.atan2(Math.sin(a.turret - ang), Math.cos(a.turret - ang)));
    this.gunLine.visible = a.shape !== 'self' && off > 0.03;
    const gl = a.shape === 'lob' ? len : a.range;
    this.gunLine.position.set(a.x0 + (Math.cos(a.turret) * gl) / 2, 0.14, a.y0 + (Math.sin(a.turret) * gl) / 2);
    this.gunLine.rotation.y = -a.turret;
    this.gunLine.scale.set(Math.max(0.1, gl), 1, 0.3);
    // The footprint, as a convex outline around (x0, y0) facing `ang`.
    const pts: [number, number][] = [];
    const ca = Math.cos(ang), sa = Math.sin(ang);
    const at = (f: number, s: number): [number, number] => [a.x0 + ca * f - sa * s, a.y0 + sa * f + ca * s];
    const start = 2;
    if (a.shape === 'strip' || a.shape === 'lob') {
      // A straight lane with a rounded tip: to full range, or (a shell) up to its blast circle.
      const w = a.width, end = a.shape === 'lob' ? Math.max(start + 0.5, len - a.splash) : a.range;
      pts.push(at(start, -w));
      const n = 10;
      for (let i = 0; i <= n; i++) { const t = -Math.PI / 2 + (i / n) * Math.PI; pts.push(at(end + Math.cos(t) * w * (a.shape === 'lob' ? 0 : 1), Math.sin(t) * w)); }
      pts.push(at(start, w));
    } else if (a.shape === 'cone') {
      const n = 20, h = a.width;
      pts.push(at(start * 0.5, 0));
      for (let i = 0; i <= n; i++) { const t = -h + (i / n) * 2 * h; pts.push(at(Math.cos(t) * a.range, Math.sin(t) * a.range)); }
    } else {
      const n = 32;
      for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; pts.push([a.x0 + Math.cos(t) * a.radius, a.y0 + Math.sin(t) * a.radius]); }
    }
    this.fillPolygon(pts);
    // A shell's blast circle where it lands, and its reach as a faint ring round the vehicle.
    this.aimRing.visible = a.shape === 'lob' && a.splash > 0;
    this.aimRing.position.set(a.x1, 0.16, a.y1);
    this.aimRing.scale.setScalar(a.splash);
    this.aimBlast.visible = this.aimRing.visible;
    this.aimBlast.position.set(a.x1, 0.14, a.y1);
    this.aimBlast.scale.setScalar(a.splash);
    this.aimReach.visible = a.shape === 'lob';
    this.aimReach.position.set(a.x0, 0.12, a.y0);
    this.aimReach.scale.setScalar(a.range);
    this.aimLine.visible = false;
  }

  /** Writes a convex outline into the aim fill (a triangle fan) and rim (a band 0.3 m inside). */
  private fillPolygon(pts: [number, number][]) {
    const n = Math.min(pts.length, AIM_PTS);
    let cx = 0, cy = 0;
    for (let i = 0; i < n; i++) { cx += pts[i][0]; cy += pts[i][1]; }
    cx /= n; cy /= n;
    const fp = this.aimFill.geometry.attributes.position as THREE.BufferAttribute;
    const rp = this.aimRim.geometry.attributes.position as THREE.BufferAttribute;
    const inner = pts.slice(0, n).map(([x, y]) => {
      const d = Math.hypot(x - cx, y - cy) || 1, k = Math.max(0, 1 - 0.3 / d);
      return [cx + (x - cx) * k, cy + (y - cy) * k] as [number, number];
    });
    const H = 0.13;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      fp.setXYZ(i * 3, cx, H, cy); fp.setXYZ(i * 3 + 1, pts[j][0], H, pts[j][1]); fp.setXYZ(i * 3 + 2, pts[i][0], H, pts[i][1]);
      const o = i * 6;
      rp.setXYZ(o, pts[i][0], H, pts[i][1]); rp.setXYZ(o + 1, inner[j][0], H, inner[j][1]); rp.setXYZ(o + 2, pts[j][0], H, pts[j][1]);
      rp.setXYZ(o + 3, pts[i][0], H, pts[i][1]); rp.setXYZ(o + 4, inner[i][0], H, inner[i][1]); rp.setXYZ(o + 5, inner[j][0], H, inner[j][1]);
    }
    this.aimFill.geometry.setDrawRange(0, n * 3);
    this.aimRim.geometry.setDrawRange(0, n * 6);
    fp.needsUpdate = true; rp.needsUpdate = true;
    (this.aimFill.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
    (this.aimRim.material as THREE.MeshBasicMaterial).side = THREE.DoubleSide;
  }

  /** The lock-on bracket round the heli your missile is locking: it closes in as the lock builds
   *  and turns lime, still, once locked. */
  private drawLock(lock: { id: number; t: number } | null) {
    const v = lock && lock.id ? this.vehicles.get(lock.id) : undefined;
    this.lockBox.visible = !!v;
    if (!v || !lock) return;
    const done = lock.t >= 1;
    const size = done ? 6.5 : 6.5 + (1 - lock.t) * 4 + Math.sin(this.time * 10) * 0.3;
    this.lockBox.position.set(v.lx, (stats('heli').altitude ?? 14) + 0.5, v.ly);
    this.lockBox.children.forEach((corner, k) => {
      // Corners at (+-size/2, +-size/2), each L's arms pointing back toward the centre.
      const sx = k === 0 || k === 3 ? 1 : -1, sz = k < 2 ? 1 : -1;
      corner.position.set(sx * size / 2, 0, sz * size / 2);
      corner.scale.set(-sx, 1, -sz);
    });
    const m = (this.lockBox.children[0].children[0] as THREE.Mesh).material as THREE.MeshBasicMaterial;
    m.color.set(done ? '#A6F03A' : '#ffffff');
  }

  /** Main weapon pips under your health bar: full ones bright, the refilling one partly drawn. */
  /** Show (or refresh) the health bar over a building that was just hit. */
  private showBuildingBar(id: number, hp: number) {
    let bb = this.bBars.find((q) => q.id === id) ?? this.bBars.find((q) => q.until < this.time);
    if (!bb) {
      if (this.bBars.length >= 6) bb = this.bBars.reduce((a, q) => (q.until < a.until ? q : a));
      else {
        const bar = new THREE.Group();
        const bg = new THREE.Mesh(this.barGeo, this.barBg);
        bg.scale.set(BUILDING_BAR_W + 0.2, BAR_H * 1.6 + 0.2, 1);
        bg.renderOrder = 30;
        const fill = new THREE.Mesh(this.barGeo, this.barMat('#ffb25a'));
        fill.renderOrder = 31;
        bar.add(bg, fill);
        bar.visible = false;
        this.scene.add(bar);
        bb = { id, until: 0, hp: 1, bar, fill };
        this.bBars.push(bb);
      }
    }
    bb.id = id; bb.hp = hp; bb.until = this.time + 3;
  }

  private drawBuildingBars() {
    for (const bb of this.bBars) {
      const b = this.buildings?.city[bb.id];
      bb.bar.visible = !!b && bb.until > this.time;
      if (!b || !bb.bar.visible) continue;
      bb.bar.position.set((b.x0 + b.x1) / 2, b.h + 2.5, (b.y0 + b.y1) / 2);
      bb.bar.quaternion.copy(this.camera.quaternion);
      const f = Math.max(0, Math.min(1, bb.hp));
      bb.fill.scale.set(BUILDING_BAR_W * f, BAR_H * 1.6, 1);
      bb.fill.position.set(-(BUILDING_BAR_W * (1 - f)) / 2, 0, 0.01);
      bb.fill.material = this.barMat(f > 0.35 ? '#ffb25a' : '#ff5a4a');
    }
  }

  private drawAmmo(snap: Snapshot | null, myVehicle: number, ammo: { mag: number; ammo: number } | null) {
    const m = myVehicle ? this.vehicles.get(myVehicle) : undefined;
    const mag = Math.min(MAX_PIPS, ammo?.mag ?? 0);
    this.ammoBar.visible = !!(snap && m && ammo && mag > 0);
    if (!this.ammoBar.visible || !m || !ammo) return;
    this.ammoBar.position.copy(m.bar.position);
    this.ammoBar.quaternion.copy(this.camera.quaternion);
    // Sit just under the health bar in screen space.
    this.ammoBar.translateY(-(BAR_H + 0.3));
    const gap = 0.12, w = (BAR_W - gap * (mag - 1)) / mag;
    for (let i = 0; i < MAX_PIPS; i++) {
      const bg = this.pipBg[i], fill = this.pipFill[i];
      bg.visible = fill.visible = i < mag;
      if (i >= mag) continue;
      const x = -BAR_W / 2 + w / 2 + i * (w + gap);
      bg.position.set(x, 0, 0); bg.scale.set(w + 0.1, 0.4, 1);
      const f = Math.max(0, Math.min(1, ammo.ammo - i));
      fill.visible = f > 0.02;
      fill.scale.set(w * f, 0.28, 1);
      fill.position.set(x - (w * (1 - f)) / 2, 0, 0);
      fill.material = this.barMat(f >= 1 ? '#fff6cc' : '#8a8f99');
    }
  }

  /** Smoke screens: grey puffs drifting inside each cloud, thinning out as it clears. */
  private smokeAcc = 0;
  private drawSmokes(snap: Snapshot, dt: number) {
    if (!snap.smokes.length) { this.smokeAcc = 0; return; }
    this.smokeAcc += dt;
    const R = TUNE.smoke.radius;
    while (this.smokeAcc >= 0.045) {
      this.smokeAcc -= 0.045;
      for (const m of snap.smokes) {
        if (m.left < 0.6 && Math.random() > m.left / 0.6) continue;
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * R * 0.85;
        this.fx.puff(m.x + Math.cos(a) * r, 0.8 + Math.random() * 1.5, m.y + Math.sin(a) * r, (Math.random() - 0.5) * 0.8, 0.25, (Math.random() - 0.5) * 0.8,
          { col: Math.random() < 0.5 ? '#d9d5cd' : '#c4c0b8', life: 1.8, s0: 2.2, s1: 4.6, drag: 1, rise: 0.25 });
      }
    }
  }

  /** Mines: your side's always; an enemy's only within 12 m of your vehicle (you spot it close up). */
  private drawMines(snap: Snapshot, focus: { x: number; y: number }) {
    let n = 0;
    for (const m of snap.mines) {
      if (n >= MAX_MINES) break;
      const own = m.side === this.mySide;
      if (!own && Math.hypot(m.x - focus.x, m.y - focus.y) > 12) continue;
      this.tmpM.compose(this.tmpV.set(m.x, 0.02, m.y), this.tmpQ.identity(), this.tmpS.set(1, 1, 1));
      this.mineMesh.setMatrixAt(n, this.tmpM);
      const blink = m.armed && Math.sin(this.time * 6 + m.id) > 0.6;
      this.mineMesh.setColorAt(n, this.tmpC.set(blink ? '#ffe14d' : own ? SIDE_COL[m.side] : '#4a1a14'));
      n++;
    }
    this.mineMesh.count = n;
    this.mineMesh.instanceMatrix.needsUpdate = true;
    if (this.mineMesh.instanceColor) this.mineMesh.instanceColor.needsUpdate = true;
  }

  private barMat(color: string): THREE.MeshBasicMaterial {
    let m = this.barMats.get(color);
    if (!m) { m = new THREE.MeshBasicMaterial({ color, map: uiTexture('unit-health-fill'), transparent: true, depthTest: false, depthWrite: false }); this.barMats.set(color, m); }
    return m;
  }

  private dropVehicle(id: number) {
    const m = this.vehicles.get(id);
    if (!m) return;
    this.scene.remove(m.group);
    this.scene.remove(m.bar);
    if (m.mark) { this.scene.remove(m.mark); (m.mark.material as THREE.Material).dispose(); }
    this.vehicles.delete(id);
  }

  private spawnWreck(type: VehicleType, x: number, y: number) {
    const air = type === 'heli';
    if (this.wrecks.length >= Math.max(1, FX.wreckKeep)) this.wrecks.shift();
    // A heli wreck falls from flight height to the ground.
    const model = vehicleModel(type, 1, 0);
    this.wrecks.push({ type, age: 0, x, y, rot: Math.random() * 6.28, tx: air ? 0.3 : (Math.random() - 0.5) * 0.08, tz: air ? -0.25 : (Math.random() - 0.5) * 0.08,
      smoke: 0, drop: air ? model.lift * UNIT_SCALE - 1.2 : 0, air, seen: false });
    this.wrecksDirty = true;
    // The burn mark it leaves on the ground.
    this.fx.scorchAt(x, y, air ? 2.6 : 2.2, false);
  }

  /** A soldier killed at (x, y): thrown away from a blast that just went off nearby, else it falls. */
  private spawnBody(x: number, y: number, side: Side) {
    if (this.bodies.length >= MAX_BODIES) this.bodies.shift();
    let boom: { x: number; y: number; size: number } | null = null, bd = Infinity;
    for (const b of this.recentBooms) {
      const d = Math.hypot(b.x - x, b.y - y);
      if (this.time - b.t < 0.5 && d < b.size * 1.6 + 3 && d < bd) { bd = d; boom = b; }
    }
    const heading = Math.random() * 6.28;
    if (boom) {
      const a = bd > 0.2 ? Math.atan2(y - boom.y, x - boom.x) : Math.random() * 6.28;
      const sp = 4 + Math.random() * 5;
      this.bodies.push({ x, y: 0.4, z: y, vx: Math.cos(a) * sp, vy: 5 + Math.random() * 4, vz: Math.sin(a) * sp,
        spin: (Math.random() < 0.5 ? -1 : 1) * (6 + Math.random() * 6), ax: Math.random() * 6.28, ay: a, heading, age: 0, side, landed: false });
    } else {
      this.bodies.push({ x, y: 0, z: y, vx: 0, vy: 0, vz: 0, spin: 0, ax: 0, ay: heading, heading, age: 0, side, landed: true });
    }
  }

  // ------------------------------------------------------------------ events

  applyEvent(e: WorldEvent, meX: number, meY: number) {
    switch (e.k) {
      case 'shot': {
        const f = WFX[e.weapon], w = weapon(e.weapon);
        const alt = stats('heli').altitude ?? 14;
        if (e.weapon === 'mines' || e.weapon === 'squaddrop' || e.weapon === 'smoke') break;
        const mesh = roundMesh(e.weapon);
        mesh.rotation.y = -Math.atan2(e.dy, e.dx);
        this.scene.add(mesh);
        const fromAir = f.from === 'heli';
        const h0 = fromAir ? alt - 1 : f.from === 'aa' ? 3.5 : 2;
        this.shots.push({ id: e.id, mesh, weapon: e.weapon, x: e.x, y: e.y, dx: e.dx, dy: e.dy, speed: w.shotSpeed, left: e.dist, total: e.dist, h0, h1: f.h1, trail: 0, home: e.home ?? 0 });
        // Muzzle flash and recoil on the vehicle that fired (the nearest of that type and side).
        const v = this.nearestVehicle(e.x, e.y, f.from, e.side);
        const model = vehicleModel(f.from, e.side, v?.skin ?? 0);
        const mx = e.x + e.dx * model.muzzle[0] * UNIT_SCALE, my = e.y + e.dy * model.muzzle[0] * UNIT_SCALE;
        const mh = (model.turretY + model.muzzle[1]) * UNIT_SCALE - model.lift * (UNIT_SCALE - 1);
        if (e.weapon === 'cannon') this.fx.cannonMuzzle(mx, mh, my, e.dx, e.dy, f.flash);
        else this.fx.flash(mx, mh, my, f.flash);
        if (v) v.recoil = Math.max(v.recoil, e.weapon === 'cannon' ? 1 : f.scale > 1 ? 0.5 : 0.2);
        // Your own big gun nudges the camera back along the shot (render only).
        if ((e.weapon === 'cannon' || f.scale > 1) && Math.hypot(e.x - meX, e.y - meY) < 4) {
          const k = TUNE.camera.fireKick * (e.weapon === 'cannon' ? 1 : 0.5);
          this.kick.set(-e.dx * k, -e.dy * k);
        }
        if (e.weapon === 'atm') {
          this.fx.burst(mx, mh, my, 4, { col: '#d8d2c6', life: 0.7, s0: 0.4, s1: 1.4, speed: 4, up: 0.3, drag: 3, rise: 0.8 });
          this.fx.puff(mx, mh, my, e.dx * 8, 0.5, e.dy * 8, { col: '#eee7da', life: 0.5, s0: 0.5, s1: 1.6, drag: 5 });
        }
        break;
      }
      case 'tracer': {
        if (this.tracers.length >= 400) break;
        const near = Math.hypot(e.x1 - meX, e.y1 - meY) < 70;
        const C = TUNE.creeps;
        let tgt = 0;
        if (e.j) {
          let bd = 36;
          for (const [id, v] of this.vehicles) {
            const d = (v.lx - e.x1) ** 2 + (v.ly - e.y1) ** 2;
            if (v.type !== 'heli' && d < bd) { bd = d; tgt = id; }
          }
        }
        const dist = Math.hypot(e.x1 - e.x0, e.y1 - e.y0);
        this.tracers.push({ age: 0, x: e.x0, z: e.y0, dx: e.x1 - e.x0, dz: e.y1 - e.y0,
          javelin: !!e.j, smokeStep: 0, detailed: !!e.j && near, tgt,
          apex: Math.min(C.javelinApex, 4 + dist * 0.6), dur: C.javelinFlightSec });
        // The shooter's attack pose, a rifle flash, or the javelin's soft-launch puff.
        let shooter: number | null = null, sd = 4;
        for (const c of this.lastCreeps) {
          if (c.side !== e.side) continue;
          const d = (c.x - e.x0) ** 2 + (c.y - e.y0) ** 2;
          if (d < sd) { sd = d; shooter = c.id; }
        }
        if (shooter !== null) this.creepAct.set(shooter, { kind: e.j ? 1 : 0, age: 0 });
        if (near && dist > 0.1) {
          const ux = (e.x1 - e.x0) / dist, uy = (e.y1 - e.y0) / dist;
          if (e.j) {
            this.fx.puff(e.x0 - ux * 1.2, 1.2, e.y0 - uy * 1.2, -ux * 3, 0.4, -uy * 3, { col: '#e4ddd0', life: 0.6, s0: 0.4, s1: 1.2, drag: 3, rise: 0.4 });
          } else this.fx.flash(e.x0 + ux * 1.9, 1.4, e.y0 + uy * 1.9, 0.6, '#ffe39a');
        }
        break;
      }
      case 'boom': {
        // The drawn round ends where the sim's shot ended, instead of flying on through the target.
        if (e.shot) {
          const s = this.shots.find((q) => q.id === e.shot);
          if (s) s.left = Math.min(s.left, Math.max(0, (e.x - s.x) * s.dx + (e.y - s.y) * s.dy));
        }
        const alt = e.air ? stats('heli').altitude ?? 14 : 0.8;
        const big = e.size >= 4;
        if (e.armorAngle !== undefined) {
          this.fx.armorHit(e.x, 2.1, e.y, e.armorAngle);
        } else if (e.cannon && !e.air && this.fx.shellImpacts.ready) {
          this.fx.shellImpacts.spawn(e.x, e.y, e.size);
          this.fx.scorchAt(e.x, e.y, Math.max(1.4, e.size * 0.7));
          this.fx.groundBlast(e.x, e.y, e.size);
          this.fx.burst(e.x, 0.8, e.y, big ? 4 : 2, { col: '#4a4440', life: 1.3 * FX.smokeLinger, s0: e.size * 0.15, s1: e.size * 0.5, speed: e.size * 0.9, up: 0.9, drag: 2.5, rise: 1.6 });
        } else {
          this.fx.flash(e.x, alt + 0.5, e.y, e.size * 0.9, '#fff6c4');
          this.fx.burst(e.x, alt, e.y, big ? 10 : 5, { col: '#ff8a2a', heat: 1, life: 0.55, s0: e.size * 0.25, s1: e.size * 0.6, speed: e.size * 2.2, up: 0.7, drag: 4, rise: 1.5 });
          // The dark cloud hangs and drifts (fx.smokeLinger); one fewer puff for a big blast pays for it.
          this.fx.burst(e.x, alt + 0.5, e.y, big ? 5 : 3, { col: '#4a4440', life: 1.3 * FX.smokeLinger, s0: e.size * 0.15, s1: e.size * 0.48, speed: e.size * 1.2, up: 0.9, drag: 2.5, rise: 1.6 });
          if (!e.air) {
            this.fx.burst(e.x, 0.5, e.y, big ? 6 : 3, { col: '#a99f8e', life: 0.9, s0: 0.3, s1: e.size * 0.45, speed: e.size * 2.5, up: 0.25, drag: 3.5, rise: 0.4 });
            this.fx.scorchAt(e.x, e.y, Math.max(1.4, e.size * 0.7), e.size >= 2);
            if (e.size >= 2) this.fx.groundBlast(e.x, e.y, e.size);
          }
        }
        if (!e.air) {
          this.recentBooms.push({ x: e.x, y: e.y, size: e.size, t: this.time });
          if (this.recentBooms.length > 16) this.recentBooms.shift();
        }
        const d = Math.hypot(e.x - meX, e.y - meY);
        if (d < 30) this.shake = Math.max(this.shake, (e.size / 5) * (1 - d / 30) * 0.8);
        break;
      }
      case 'kill': {
        if (e.type !== 'creep') this.spawnWreck(e.type, e.x, e.y);
        else {
          this.fx.burst(e.x, 1, e.y, 2, { col: '#c9c0ae', life: 0.6, s0: 0.2, s1: 0.7, speed: 2, up: 0.6, drag: 3 });
          this.spawnBody(e.x, e.y, e.side);
        }
        break;
      }
      case 'ability': this.abilityFx(e.v, e.c, e.x, e.y); break;
      case 'smoke': {
        // The canisters burst into a ring that the cloud then keeps topped up (drawSmokes).
        const R = TUNE.smoke.radius;
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2, r = R * (0.3 + Math.random() * 0.5);
          this.fx.puff(e.x + Math.cos(a) * r * 0.3, 1.2, e.y + Math.sin(a) * r * 0.3, Math.cos(a) * r * 1.4, 0.6, Math.sin(a) * r * 1.4,
            { col: '#dcd8d0', life: 1.6, s0: 1.2, s1: 4.5, drag: 2.2, rise: 0.4 });
        }
        break;
      }
      case 'swap': this.fx.burst(e.x, 1, e.y, 10, { col: '#A6F03A', life: 0.6, s0: 0.3, s1: 1.4, speed: 5, up: 1.2, drag: 3 }); break;
      case 'squad': this.fx.burst(e.x, 0.6, e.y, 5, { col: '#b9ae98', life: 0.7, s0: 0.3, s1: 1.1, speed: 3, up: 0.4, drag: 3 }); break;
      case 'bhit': {
        if (this.props?.has(e.id)) {
          this.props.hit(e.id, e.hp);
          const b = this.buildings?.city[e.id];
          if (b) this.fx.burst((b.x0 + b.x1) / 2, 0.9, (b.y0 + b.y1) / 2, 2, { col: '#cfc6b4', life: 0.6, s0: 0.25, s1: 0.8, speed: 2.5, up: 0.5, drag: 3 });
          break;
        }
        this.buildings?.hit(e.id, e.hp);
        this.showBuildingBar(e.id, e.hp);
        const b = this.buildings?.city[e.id];
        if (b) {
          const x = b.x0 + Math.random() * (b.x1 - b.x0), y = b.y0 + Math.random() * (b.y1 - b.y0);
          this.fx.burst(x, 1 + Math.random() * b.h * 0.6, y, 3, { col: '#cfc6b4', life: 0.9, s0: 0.4, s1: 1.4, speed: 3, up: 0.4, drag: 3, rise: 0.5 });
        }
        break;
      }
      case 'collapse': {
        if (this.props?.has(e.id)) { this.props.collapse(e.id); break; }
        if (!this.buildings) break;
        this.buildings.collapse(e.id, e.dir);
        for (const bb of this.bBars) if (bb.id === e.id) bb.until = 0;
        const b = this.buildings.city[e.id];
        if (!b) break;
        const d = Math.hypot((b.x0 + b.x1) / 2 - meX, (b.y0 + b.y1) / 2 - meY);
        this.shake = Math.max(this.shake, 1.6 * Math.max(0, 1 - d / 90));
        // The dust settles: the ground around the fallen block stays pale for the round.
        {
          const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2, r = Math.max(b.x1 - b.x0, b.y1 - b.y0);
          for (let k = 0; k < 3; k++) this.marks.stamp('dust', cx + (Math.random() - 0.5) * r * 0.4, cy + (Math.random() - 0.5) * r * 0.4,
            Math.random() * 6.28, r * (1.6 + k * 0.35), r * (1.4 + k * 0.3), [1.32, 1.28, 1.2], 0.45);
        }
        break;
      }
      default: break;
    }
  }

  /** A commander ability going off: a burst in the commander's colour, plus its own effect. */
  private abilityFx(id: number, cmd: number, x: number, y: number) {
    const m = this.vehicles.get(id);
    const h = m?.type === 'heli' ? (stats('heli').altitude ?? 14) : 2;
    const col = ['#ff9a3c', '#7be07a', '#ffe14d', '#a9adff', '#6fe0f0', '#ff6b5a', '#ff9ad0', '#fff1c4'][cmd] ?? '#ffffff';
    this.fx.burst(x, h, y, 8, { col, life: 0.8, s0: 0.4, s1: 1.4, speed: 5, up: 1, drag: 2.5, rise: 0.4, heat: 0.6 });
    this.fx.flash(x, h + 0.5, y, 1.4, col);
    if (cmd === 3) {
      // Ghost: a spotting ring sweeps out to the pulse radius.
      const ring = new THREE.Mesh(this.pulseGeo, new THREE.MeshBasicMaterial({ color: '#a9adff', transparent: true, opacity: 0.8, depthWrite: false }));
      ring.position.set(x, 0.5, y);
      this.scene.add(ring);
      this.pulses.push({ mesh: ring, age: 0, x, y });
    }
    if (cmd === 7) {
      // Ace: flares fan out and fall; missiles chasing this vehicle lose it.
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        this.fx.puff(x, h, y, Math.cos(a) * 6, -2, Math.sin(a) * 6, { col: '#fff1c4', life: 1.2, s0: 0.5, s1: 0.2, drag: 1.5, rise: -1, heat: 1 });
      }
      for (const s of this.shots) if (s.home === id) s.home = 0;
    }
  }

  private nearestVehicle(x: number, y: number, type: VehicleType, side: Side): VehicleMesh | null {
    let best: VehicleMesh | null = null, bd = 64;
    for (const v of this.vehicles.values()) {
      if (v.type !== type || v.side !== side) continue;
      const d = (v.lx - x) ** 2 + (v.ly - y) ** 2;
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }

  /** A prop going down: a small debris and dust pop (a crushed car also smokes a little). */
  private propDebris(x: number, z: number, kind: string) {
    const col = kind === 'fence' ? '#b9b2a2' : kind === 'sandbag' ? '#c2ae84' : '#bdb4a2';
    this.fx.burst(x, 0.8, z, kind === 'fence' ? 3 : 6, { col, life: 0.9, s0: 0.3, s1: 1.2, speed: 3.5, up: 0.8, drag: 2.5, rise: 0.3 });
    if (kind === 'car') this.fx.burst(x, 1.2, z, 3, { col: '#4a4744', life: 2.2, s0: 0.4, s1: 1.6, speed: 0.6, up: 1.2, drag: 1, rise: 1 });
  }

  /** A collapsing building: a ring of dust that billows out and up, then hangs. */
  private collapseDust(x: number, z: number, size: number) {
    const n = Math.min(26, 10 + Math.round(size));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.3;
      const r = size * 0.35 * Math.random();
      const sp = 3 + Math.random() * 5;
      this.fx.puff(x + Math.cos(a) * r, 1.5 + Math.random() * size * 0.25, z + Math.sin(a) * r, Math.cos(a) * sp, 1 + Math.random() * 2, Math.sin(a) * sp, {
        col: i % 3 ? '#c4baa6' : '#a99f8c', life: 2.4 + Math.random() * 1.4, s0: size * 0.12, s1: size * (0.3 + Math.random() * 0.2), drag: 1.2, rise: 0.5,
      });
    }
  }

  // ------------------------------------------------------------------ frame

  update(
    dt: number, snap: Snapshot | null, points: PointState[] | null, myVehicle: number, focus: { x: number; y: number }, aim: { x: number; y: number } | null,
    mySide: Side | 0 = 0, aiming: Aiming | null = null, ammo: { mag: number; ammo: number } | null = null,
    lock: { id: number; t: number } | null = null,
  ) {
    this.mySide = mySide;
    this.drawAiming(aiming);
    this.drawBuildingBars();
    if (snap) this.drawMines(snap, focus);
    if (snap) this.drawSmokes(snap, dt);
    this.time += dt;
    this.buildings?.update(dt);
    this.props?.update(dt);
    if (snap) this.drawUnits(snap, myVehicle, dt, focus);
    // After the units have moved this frame: the pips copy your bar's position and the lock bracket
    // its target's, so drawn earlier they trailed a frame behind (owner, 12 Dec 2026).
    this.drawLock(lock);
    this.drawAmmo(snap, myVehicle, ammo);
    // No points (TDM, or no state yet): the capture points are hidden.
    const shown = !!points;
    if (shown !== this.pointsShown) {
      this.pointsShown = shown;
      for (const m of this.pointMarks) { m.base.visible = m.ring.visible = m.fill.visible = m.flag.visible = m.badge.visible = shown; if (!shown) m.pulse.visible = false; }
    }
    if (points) this.drawPoints(points);
    this.drawWrecks(dt, focus);
    this.drawBodies(dt);
    this.drawShots(dt);
    this.drawPulses(dt);
    this.fx.update(dt);
    if (this.water) this.water.uniforms.uTime.value = this.time;
    this.moveCamera(dt, focus, aim);
  }

  /** Gives your vehicle the lime silhouette and returns any other vehicle to normal. A vehicle that
   *  is rebuilt (respawn, new type) comes back plain, so this checks again each frame. */
  private setOutlined(id: number) {
    const plain = (vid: number) => {
      const g = this.vehicles.get(vid)?.group;
      if (!g?.userData.self) return;
      g.userData.self = false;
      const lime: THREE.Object3D[] = [];
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        if (m.material === this.meLime) lime.push(m);
        else if (m.material === this.meBody) m.material = this.unitMat;
        else if (m.material === this.meDark) m.material = this.unitLine;
        else if (m.material === this.unitRim) m.visible = true;
      });
      for (const o of lime) o.removeFromParent();
    };
    if (this.outlined !== id) { plain(this.outlined); this.outlined = id; }
    const g = this.vehicles.get(id)?.group;
    if (!g || g.userData.self) return;
    g.userData.self = true;
    const bodies: THREE.Mesh[] = [];
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      if (m.material === this.unitMat) { m.material = this.meBody; bodies.push(m); }
      else if (m.material === this.unitLine) m.material = this.meDark;
      else if (m.material === this.unitRim) m.visible = false;
    });
    for (const m of bodies) {
      const shell = new THREE.Mesh(m.geometry, this.meLime);
      shell.renderOrder = 6; // after every opaque mesh, so the stencil is complete
      m.add(shell);
    }
  }

  setTarget(t: { x: number; y: number; id: number; creep: boolean } | null) { this.target = t; }
  get currentTarget() { return this.target ? { id: this.target.id, creep: this.target.creep, x: this.target.x, y: this.target.y } : null; }

  /** Swaps the target vehicle's dark outline for the red one, and returns the last one to normal.
   *  Checked each frame, as a rebuilt vehicle comes back plain. */
  private setTargeted(id: number) {
    const swap = (vid: number, from: THREE.Material, to: THREE.Material, on: boolean) => {
      const g = this.vehicles.get(vid)?.group;
      if (!g || !!g.userData.target === on) return;
      g.userData.target = on;
      g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.material === from) m.material = to; });
    };
    if (this.targeted !== id) { swap(this.targeted, this.targetLine, this.unitLine, false); this.targeted = id; }
    if (id >= 0) swap(id, this.unitLine, this.targetLine, true);
  }

  /** Meshes showing the hit flash this frame, with the material each goes back to. */
  private flashed: { mesh: THREE.Mesh; mat: THREE.Material | THREE.Material[] }[] = [];
  private flashVehicle(m: VehicleMesh) {
    m.group.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (mesh.material === this.unitMat) { this.flashed.push({ mesh, mat: mesh.material }); mesh.material = this.hitMat; }
      else if (mesh.material === this.meBody) { this.flashed.push({ mesh, mat: mesh.material }); mesh.material = this.hitMeMat; }
    });
  }
  private unflash() {
    for (const f of this.flashed) f.mesh.material = f.mat;
    this.flashed = [];
  }

  private drawUnits(snap: Snapshot, myVehicle: number, dt: number, focus: { x: number; y: number }) {
    const seen = new Set<number>();
    this.unflash();
    this.setOutlined(myVehicle);
    const t = this.target;
    this.setTargeted(t && !t.creep && t.id !== myVehicle ? t.id : -1);
    // A ring on the ground under the target too (a soldier has no outline of its own), sized to it;
    // the outline pulses red to white so it reads on red and blue vehicles alike.
    const tc = t?.creep ? snap.creeps.find((c) => c.id === t.id) : undefined;
    const tv = t && !t.creep ? snap.vehicles.find((v) => v.id === t.id && v.type !== 'heli') : undefined;
    const at = tc ?? tv;
    this.targetRing.visible = !!at;
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 9);
    (this.targetLine.uniforms.uColor.value as THREE.Color).set('#ff3b30').lerp(this.tmpC.set('#ffffff'), pulse * 0.6);
    if (at) {
      if (!this.targetRing.parent) this.scene.add(this.targetRing);
      this.targetRing.position.set(at.x, 0.12, at.y);
      this.targetRing.scale.setScalar((tv ? stats(tv.type).radius * 1.25 : 1) * (1 + 0.08 * pulse));
    }
    const near = (x: number, y: number) => Math.abs(x - focus.x) < 80 && Math.abs(y - focus.y) < 60;
    for (const v of snap.vehicles) {
      seen.add(v.id);
      let m = this.vehicles.get(v.id);
      if (!m || m.type !== v.type || m.side !== v.side || m.skin !== v.skin) { this.dropVehicle(v.id); m = this.makeVehicle(v); this.vehicles.set(v.id, m); }
      const moved = Math.hypot(v.x - m.lx, v.y - m.ly);
      m.speed += ((dt > 0 ? moved / dt : 0) - m.speed) * Math.min(1, dt * 8);
      m.lx = v.x; m.ly = v.y;
      m.group.position.set(v.x, m.yOff, v.y);
      const hp = Math.max(0, Math.min(1, v.hp));
      // A hit: the vehicle flashes white for a moment (render only).
      if (hp < m.lastHp - 0.004) m.flash = FX.hitFlashSec;
      m.lastHp = hp;
      if (m.flash > 0) { m.flash -= dt; this.flashVehicle(m); }
      // Tracks: ground vehicles mark the ground behind them for the round (wheels lighter than tracks).
      if (m.type !== 'heli' && moved > 0 && moved < 8) {
        m.track += moved;
        const step = FX.trackStepM;
        if (m.track >= step) {
          m.track %= step;
          const wheeled = m.type === 'apc', r = stats(m.type).radius;
          this.marks.stamp(wheeled ? 'tyre' : 'tread', v.x - Math.cos(v.heading) * r * 0.6, v.y - Math.sin(v.heading) * r * 0.6, v.heading,
            step * 2, r * (wheeled ? 1.45 : 1.6), '#3b342c', FX.trackAlpha * (wheeled ? 0.8 : 1));
        }
      }
      m.bar.position.set(v.x, m.type === 'heli' ? (stats('heli').altitude ?? 14) + 3 : 4.5, v.y);
      m.bar.quaternion.copy(this.camera.quaternion);
      m.bar.translateY(2.6); // above the vehicle on screen, not over it (the camera looks almost straight down)
      m.barFill.scale.x = Math.max(0.001, BAR_W * hp);
      m.barFill.position.x = -BAR_W * (1 - hp) / 2;
      m.barFill.material = this.barMat(v.id === myVehicle ? UI_TINT.self : SIDE_COL[v.side]);
      m.group.rotation.y = -v.heading;
      m.turret.rotation.y = -(v.turret - v.heading);
      m.recoil = Math.max(0, m.recoil - dt * 5);
      m.turret.position.x = -m.recoil * 0.45;
      const air = m.type === 'heli';
      if (m.spin) m.spin.rotation.y = this.time * (air ? 24 : 2.2);
      if (air) {
        // Hover bob, and nose down when moving fast.
        m.tilt += (Math.min(1, m.speed / 18) * 0.22 - m.tilt) * Math.min(1, dt * 4);
        m.body.position.y = Math.sin(this.time * 2 + v.id) * 0.3;
        m.body.rotation.z = -m.tilt;
      } else {
        m.body.rotation.z = Math.sin(this.time * 30 + v.id) * 0.004 * Math.min(1, m.speed / 5);
      }
      if (near(v.x, v.y)) {
        const dx = Math.cos(v.heading), dz = Math.sin(v.heading);
        const bx = v.x - dx * 2.2, bz = v.y - dz * 2.2;
        const height = air ? (stats('heli').altitude ?? 14) + m.body.position.y * UNIT_SCALE : 1.6;
        const random = THREE.MathUtils.randFloat;
        if (air) {
          // Expanding low wisps beneath a hovering aircraft; thin them as the rotor climbs.
          const strength = THREE.MathUtils.clamp(1 - height / 24, 0, 1);
          m.dust -= dt;
          if (m.dust <= 0 && strength > 0.02) {
            m.dust = random(0.10, 0.16) / (strength * this.fx.budget);
            const angle = random(0, Math.PI * 2), x = Math.cos(angle), z = Math.sin(angle);
            this.fx.puff(v.x + x * 2.8, 0.25, v.y + z * 2.8, x * 7, 0.15, z * 7,
              { col: '#b2aa9d', life: 0.8, s0: 0.35, s1: 1 + strength, heightScale: 0.23, drag: 1, rise: 0.1 });
          }
        } else if (moved > 0 && moved < 8) {
          m.dust -= moved;
          if (m.dust <= 0) {
            const wheeled = m.type === 'apc';
            m.dust = random(1.7, 2.6) / this.fx.budget;
            for (const side of [-1, 1]) {
              const offset = side * (wheeled ? 1.1 : 1.5);
              this.fx.puff(bx - dz * offset, 0.28, bz + dx * offset, -dx - dz * side, 0.3, -dz + dx * side,
                { col: '#b5aa99', life: random(0.48, 0.85), s0: 0.25, s1: wheeled ? 0.7 : random(0.95, 1.35), heightScale: 0.45 });
            }
            if (Math.random() < this.fx.budget * 0.6) this.fx.puff(bx, 0.3, bz, -dx * 2.5, 1.4, -dz * 2.5,
              { col: '#8e8476', life: 0.32, s0: 0.16, s1: 0.09, rise: -5 });
          }
        }
        m.smoke -= dt;
        if (hp > 0 && hp < FX.smokeBelowHp && m.smoke <= 0) {
          const critical = hp < 0.2;
          m.smoke = (critical ? random(0.10, 0.17) : random(0.32, 0.52)) / this.fx.budget;
          const ventX = bx - dz * 0.55, ventZ = bz + dx * 0.55;
          this.fx.puff(ventX, height, ventZ, random(0.2, 0.8), random(1.6, 2.5), random(-0.4, 0.4),
            { col: critical ? '#423e40' : '#79736c', life: critical ? 1.35 : 0.9, s0: 0.27, s1: critical ? 1.3 : 0.75, rise: 1.2 });
          if (critical) this.fx.puff(ventX, height, ventZ, 0, 0.8, 0,
            { col: '#b85d33', heat: random(0.5, 0.95), life: 0.2, s0: random(0.34, 0.55), s1: 0.16 });
        }
        if (!air) {
          this.flattenTrees(v.x, v.y, v.heading);
          this.furniture?.knock(v.x, v.y, v.heading, (fx, fy) => this.fx.burst(fx, 0.6, fy, 2, { col: '#8e9493', life: 0.5, s0: 0.15, s1: 0.4, speed: 2.5, up: 0.6, drag: 3, rise: -1 }));
        }
      }
      // Rush's ram shield: a bubble while it runs. Blitz's overdrive: hot exhaust.
      const shielded = v.active && v.cmd === 6;
      if (shielded && !m.shield) {
        m.shield = new THREE.Mesh(this.shieldGeo, this.shieldMat);
        const r = stats(v.type).radius * 1.5;
        m.shield.scale.set(r * 1.2, r * 0.8, r);
        m.shield.position.y = air ? (stats('heli').altitude ?? 14) : 1.4;
        m.body.add(m.shield);
      }
      if (m.shield) { m.shield.visible = shielded; if (shielded) m.shield.rotation.y = this.time * 2; }
      m.boost -= dt;
      if (v.active && v.cmd === 0 && m.boost <= 0 && near(v.x, v.y)) {
        m.boost = 0.05;
        const back = stats(v.type).radius;
        this.fx.puff(v.x - Math.cos(v.heading) * back, air ? (stats('heli').altitude ?? 14) : 1.2, v.y - Math.sin(v.heading) * back, 0, 0.5, 0, { col: '#ff9a3c', life: 0.4, s0: 0.5, s1: 1, drag: 1, heat: 1 });
      }
    }
    for (const id of [...this.vehicles.keys()]) if (!seen.has(id)) this.dropVehicle(id);
    this.drawReveals(snap);
    this.lastCreeps = snap.creeps;
    const C = TUNE.creeps;
    const meshes = [this.creeps, this.creepPoses[0].mesh, this.creepPoses[1].mesh];
    const counts = [0, 0, 0];
    // Soldiers off screen are left out of the batch (the pool is drawn whole). The camera is last
    // frame's, so the test sphere is padded well past a soldier's size.
    this.camera.updateMatrixWorld();
    this.viewFrustum.setFromProjectionMatrix(this.tmpM.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    for (const c of snap.creeps) {
      if (counts[0] + counts[1] + counts[2] >= MAX_CREEPS) break;
      if (!this.viewFrustum.intersectsSphere(this.tmpSphere.set(this.tmpV.set(c.x, 1, c.y), 6))) continue;
      const act = this.creepAct.get(c.id);
      // Pose: kneeling for a javelin launch, rifle shouldered while shooting, else carrying.
      const pose = act && !c.moving ? (act.kind === 1 && act.age < C.kneelSec ? 2 : act.age < C.aimHoldSec ? 1 : 0) : 0;
      const step = c.moving ? Math.sin(this.time * 10 + c.id) : 0;
      // A kick back on each shot: a short rifle recoil, a bigger rock as the javelin leaves.
      const kick = !act || pose === 0 ? 0 : pose === 1 ? Math.max(0, 1 - act.age / C.rifleKickSec) * 0.18
        : Math.max(0, 1 - act.age / 0.3) * 0.3;
      const ch = Math.cos(c.heading), sh = Math.sin(c.heading);
      this.tmpQ.setFromEuler(this.tmpE.set(0, -c.heading, step * 0.08 + kick));
      this.tmpM.compose(this.tmpV.set(c.x - ch * kick * 0.8, Math.abs(step) * 0.18, c.y - sh * kick * 0.8), this.tmpQ, this.tmpS.set(1.3, 1.3, 1.3));
      const m = meshes[pose], n = counts[pose]++;
      m.setMatrixAt(n, this.tmpM);
      m.setColorAt(n, this.tmpC.set(TEAM[c.side].body));
    }
    this.creeps.count = this.creepLines.count = counts[0];
    this.creepPoses.forEach((p, i) => { p.mesh.count = p.line.count = counts[i + 1]; });
    for (const m of meshes) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    for (const [id, a] of this.creepAct) if (a.age > Math.max(C.kneelSec, C.aimHoldSec)) this.creepAct.delete(id);
  }

  private flattenTrees(x: number, y: number, heading: number) {
    if (!this.trees.length) return;
    for (let i = 0; i < this.treeList.length; i++) {
      const t = this.treeList[i];
      if (t.down > 0 || Math.abs(t.x - x) > 3 || Math.abs(t.y - y) > 3) continue;
      t.down = 1;
      t.fx = Math.cos(heading); t.fy = Math.sin(heading);
      this.placeTree(i, t);
      this.fx.burst(t.x, 2, t.y, 3, { col: '#63a352', life: 0.6, s0: 0.3, s1: 0.8, speed: 3, up: 0.5, drag: 3, rise: -1 });
    }
  }

  private pointsShown = true;

  private drawPoints(points: PointState[]) {
    for (let i = 0; i < points.length; i++) {
      const ps = points[i], r = this.pointMarks[i];
      if (!r) continue;
      const owner = ps.owner ? SIDE_COL[ps.owner] : NEUTRAL;
      (r.ring.material as THREE.MeshBasicMaterial).color.set(ps.contested && Math.sin(this.time * 10) > 0 ? '#ffe14d' : owner);
      if (r.owner !== ps.owner) {
        r.capturedAt = r.owner >= 0 && ps.owner ? this.time : -Infinity;
        r.pulse.material.color.set(owner);
        (r.flag.material as THREE.MeshToonMaterial).color.set(ps.owner ? TEAM[ps.owner].body : NEUTRAL);
        r.owner = ps.owner;
      }
      const lean: Side | 0 = ps.progress < 0 ? 1 : ps.progress > 0 ? 2 : 0;
      (r.fill.material as THREE.MeshBasicMaterial).color.set(lean ? SIDE_COL[lean] : NEUTRAL);
      r.fill.scale.setScalar(Math.max(0.02, Math.abs(ps.progress)));
      r.flag.position.y = 2.2 + Math.abs(ps.progress) * 7;
      r.flag.rotation.y = Math.sin(this.time * 2.3 + i) * 0.25;
      const elapsed = this.time - r.capturedAt;
      r.pulse.visible = elapsed < 0.95;
      if (r.pulse.visible) {
        const ground = elapsed < 0.48;
        const u = ground ? elapsed / 0.48 : (elapsed - 0.48) / 0.47;
        r.pulse.position.set(r.ring.position.x, ground ? 0.32 : 0.45 + u * r.flag.position.y, r.ring.position.z);
        r.pulse.scale.setScalar(ground ? TUNE.capture.radius * (0.70 + u * 0.38) : 1.8 - u * 0.6);
        r.pulse.material.opacity = 0.85 * (1 - u * u);
      }
      const key = `${ps.owner}`;
      if (key !== r.key) { r.key = key; this.paintBadge(r.cv, r.name, ps.owner, ps.owner ? SIDE_COL[ps.owner] : '#d8d8d8'); r.tex.needsUpdate = true; }
      r.badge.scale.setScalar(BADGE * (ps.contested ? 1 + 0.1 * (0.5 + 0.5 * Math.sin(this.time * Math.PI * 3)) : 1));
    }
  }

  private paintBadge(cv: HTMLCanvasElement, name: string, owner: Side | 0, color: string) {
    const c = cv.getContext('2d')!, s = cv.width, h = s / 2;
    // The diamond reaches 1.2 r, so size every shape to fit it inside the canvas.
    const r = (h - 3) / 1.2;
    c.clearRect(0, 0, s, s);
    c.fillStyle = 'rgba(0,0,0,0.55)';
    shapePath(c, owner, h, h, r); c.fill();
    c.fillStyle = color;
    shapePath(c, owner, h, h, r - 5); c.fill();
    c.fillStyle = '#111';
    c.font = `700 ${Math.round(s * 0.42)}px system-ui, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(name, h, h + s * 0.03);
  }

  /** Wrecks stay for the round: burn, then smoke, then smoulder near the camera, then lie cold. */
  private drawWrecks(dt: number, focus: { x: number; y: number }) {
    for (const w of this.wrecks) {
      w.age += dt;
      if (w.air && w.age < 1) this.wrecksDirty = true; // still falling
      const near = Math.abs(w.x - focus.x) < 80 && Math.abs(w.y - focus.y) < 60;
      w.smoke -= dt;
      if (w.smoke > 0 || !near) continue;
      if (w.age < FX.wreckSec) {
        w.smoke = 0.26 / this.fx.budget;
        const burning = w.age < FX.wreckSec * 0.4;
        this.fx.puff(w.x + (Math.random() - 0.5), 1.8, w.y + (Math.random() - 0.5), 0, 2.4, 0, { col: '#2f2b29', life: 1.5 * FX.smokeLinger, s0: 0.4, s1: 1.6, drag: 0.8, rise: 1.4, heat: burning ? 0.9 : 0 });
      } else if (w.age < FX.smolderSec) {
        // A thin grey wisp now and then, thinning out as it cools.
        const k = 1 - (w.age - FX.wreckSec) / Math.max(1, FX.smolderSec - FX.wreckSec);
        w.smoke = (1.1 + (1 - k) * 1.5) / this.fx.budget;
        this.fx.puff(w.x + (Math.random() - 0.5), 1.4, w.y + (Math.random() - 0.5), 0, 1.2, 0, { col: '#5b5652', life: 2.2, s0: 0.3, s1: 0.8 + k * 0.6, drag: 0.8, rise: 0.9 });
      }
    }
    // Only wrecks in view go to the GPU (a full round's worth can be 40 hulls, each drawn three
    // times: colour, outline, shadow). The radius covers the hull and its shadow.
    this.camera.updateMatrixWorld();
    this.wreckFrustum.setFromProjectionMatrix(this.tmpM.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    for (const w of this.wrecks) {
      const seen = this.wreckFrustum.intersectsSphere(this.wreckSphere.set(this.tmpV.set(w.x, 1, w.y), 8));
      if (seen !== w.seen) { w.seen = seen; this.wrecksDirty = true; }
    }
    if (!this.wrecksDirty) return;
    this.wrecksDirty = false;
    const counts = new Map<VehicleType, number>();
    for (const w of this.wrecks) {
      if (!w.seen) continue;
      const b = this.wreckBatches.get(w.type);
      if (!b) continue;
      const n = counts.get(w.type) ?? 0;
      // The heli model carries its flight height; a wreck drops by that much (to the ground) in 0.9 s.
      const fall = w.air ? Math.min(1, w.age / 0.9) : 1;
      this.tmpQ.setFromEuler(this.tmpE.set(w.tx, w.rot, w.tz));
      this.tmpM.compose(this.tmpV.set(w.x, w.air ? -w.drop * fall * fall : 0, w.y), this.tmpQ, this.tmpS.setScalar(UNIT_SCALE));
      b.mesh.setMatrixAt(n, this.tmpM);
      counts.set(w.type, n + 1);
    }
    for (const [t, b] of this.wreckBatches) {
      b.mesh.count = b.line.count = counts.get(t) ?? 0;
      b.mesh.visible = b.line.visible = b.mesh.count > 0; // an empty batch issues no draw
      b.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Thrown soldiers fly, tumble and land; fallen ones tip over; both lie a while, then sink away. */
  private drawBodies(dt: number) {
    if (!this.bodies.length && this.bodyMesh.count === 0) return;
    const keep: Body[] = [];
    let n = 0;
    const life = FX.bodySec;
    for (const b of this.bodies) {
      b.age += dt;
      if (b.age > life) continue;
      if (!b.landed) {
        b.vy -= 22 * dt;
        b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt;
        b.ax += b.spin * dt;
        if (b.y <= 0 && b.vy < 0) { b.y = 0; b.landed = true; b.ax = Math.PI / 2; b.vx = b.vz = 0; }
      }
      // Lying down: a fallen one tips over in a third of a second.
      const tip = b.landed ? (b.spin === 0 ? Math.min(1, b.age / 0.35) : 1) * (Math.PI / 2) : b.ax;
      const sink = b.age > life - 0.8 ? (b.age - (life - 0.8)) * 0.9 : 0;
      this.tmpQ.setFromEuler(this.tmpE.set(0, -b.ay, tip, 'YXZ'));
      this.tmpM.compose(this.tmpV.set(b.x, b.y + (b.landed ? 0.25 : 0.4) - sink, b.z), this.tmpQ, this.tmpS.set(1.3, 1.3, 1.3));
      this.bodyMesh.setMatrixAt(n, this.tmpM);
      this.bodyMesh.setColorAt(n, this.tmpC.set(TEAM[b.side].body).multiplyScalar(0.8));
      n++;
      keep.push(b);
    }
    this.bodies = keep;
    this.bodyMesh.count = this.bodyLine.count = n;
    this.bodyMesh.visible = this.bodyLine.visible = n > 0;
    this.bodyMesh.instanceMatrix.needsUpdate = true;
    if (this.bodyMesh.instanceColor) this.bodyMesh.instanceColor.needsUpdate = true;
  }

  private drawPulses(dt: number) {
    const R = TUNE.commanders.ghost.pulseRadius;
    this.pulses = this.pulses.filter((p) => {
      p.age += dt;
      const u = p.age / 1.1;
      if (u >= 1) { this.scene.remove(p.mesh); (p.mesh.material as THREE.Material).dispose(); return false; }
      p.mesh.scale.setScalar(2 + (R - 2) * (1 - (1 - u) * (1 - u)));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - u);
      return true;
    });
  }

  /** A javelin's top attack: it pops up off the shoulder, climbs steeply, then dives almost
   *  straight down onto the target's roof (following the target as it moves). Render only: the
   *  sim has already dealt the damage. Returns false once it has struck. */
  private drawJavelin(t: Tracer, dt: number): boolean {
    t.age += dt;
    const u = Math.min(1, t.age / t.dur);
    const v = t.tgt ? this.vehicles.get(t.tgt) : undefined;
    if (v) { t.dx = v.lx - t.x; t.dz = v.ly - t.z; }
    const ex = t.x + t.dx, ez = t.z + t.dz, roof = 2.2;
    // Cubic Bezier: launch (1.4 m), a control point up and a little forward, one high over the
    // target, then the roof. The second control point straight above the target gives the dive.
    const p = (k: number, a: number, b: number, c: number, d: number) => {
      const q = 1 - k;
      return q * q * q * a + 3 * q * q * k * b + 3 * q * k * k * c + k * k * k * d;
    };
    const ax = t.x + t.dx * 0.12, az = t.z + t.dz * 0.12;
    const at = (k: number) => this.tmpV.set(p(k, t.x, ax, ex, ex), p(k, 1.4, t.apex * 1.25, t.apex * 1.25, roof), p(k, t.z, az, ez, ez));
    // Slow off the shoulder (soft launch), then the motor lights and it races in.
    const k = u < 0.12 ? u * 0.5 : 0.06 + (u - 0.12) / 0.88 * 0.94;
    const pos = this.tmpJ.copy(at(k));
    const ahead = at(Math.min(1, k + 0.02)).sub(pos);
    if (ahead.lengthSq() < 1e-6) ahead.set(0, -1, 0);
    const obj = this.tracerTransform;
    obj.position.copy(pos);
    obj.quaternion.setFromUnitVectors(this.tmpX.set(1, 0, 0), ahead.normalize());
    obj.updateMatrix();
    const batch = this.tracerBatches[1];
    batch.setMatrixAt(batch.count++, obj.matrix);
    if (t.detailed && u > 0.12) {
      t.smokeStep -= dt;
      if (t.smokeStep <= 0) {
        t.smokeStep = 0.045;
        this.fx.puff(pos.x, pos.y, pos.z, 0, 0.2, 0, { col: '#d4cfc5', life: 0.8, s0: 0.25, s1: 0.9, drag: 2, rise: 0.3 });
      }
    }
    if (u < 1) return true;
    if (t.detailed) {
      this.fx.flash(ex, roof, ez, 2.6, '#ffb35a');
      this.fx.burst(ex, roof, ez, 8, { col: '#5d5852', life: 0.8, s0: 0.35, s1: 1.1, speed: 3.5, up: 2, drag: 2, rise: 0.8 });
    }
    return false;
  }

  private drawShots(dt: number) {
    const keep: ShotFx[] = [];
    for (const s of this.shots) {
      if (s.home) {
        const t = this.vehicles.get(s.home);
        if (!t) s.home = 0;
        else {
          const want = Math.atan2(t.ly - s.y, t.lx - s.x);
          let a = Math.atan2(s.dy, s.dx);
          const d = Math.atan2(Math.sin(want - a), Math.cos(want - a));
          const turn = (weapon(s.weapon).turn || TUNE.commanders.flak.missileTurn) * dt;
          a += Math.max(-turn, Math.min(turn, d));
          s.dx = Math.cos(a); s.dy = Math.sin(a);
          s.mesh.rotation.y = -a;
        }
      }
      const step = Math.min(s.left, s.speed * dt);
      s.x += s.dx * step; s.y += s.dy * step; s.left -= step;
      const u = 1 - s.left / Math.max(1, s.total);
      const h = s.h0 + (s.h1 - s.h0) * Math.min(1, u * (s.h1 > s.h0 ? 3 : 1));
      s.mesh.position.set(s.x, h, s.y);
      // Shells and rockets leave smoke trails.
      s.trail -= dt;
      const f = WFX[s.weapon];
      if ((f.trail || s.home) && s.trail <= 0) {
        // Missile and rocket trails hang in the air and drift (fx.trailSec), spaced a little wider
        // so a long trail costs about the same puffs; shell trails stay short.
        const missile = f.trail === '#e9e4da';
        s.trail = missile ? 0.04 : 0.025;
        this.fx.puff(s.x, h, s.y, 0, 0.3, 0, { col: f.trail || '#cfc8bb', life: missile ? FX.trailSec : 0.35, s0: 0.25, s1: missile ? 0.85 : 0.7, drag: 1, rise: missile ? 0.15 : 0.6 });
      }
      if (s.left <= 0.01) {
        this.scene.remove(s.mesh);
        if (f.endFlash) this.fx.flash(s.x, h, s.y, 0.6 * f.scale + 0.2, '#ffe6a0');
        continue;
      }
      keep.push(s);
    }
    this.shots = keep;
    for (const batch of this.tracerBatches) batch.count = 0;
    const obj = this.tracerTransform;
    let live = 0;
    for (const a of this.creepAct.values()) a.age += dt;
    for (const t of this.tracers) {
      if (t.javelin) {
        if (this.drawJavelin(t, dt)) this.tracers[live++] = t;
        continue;
      }
      const u = tracerFraction(t.age + dt * .5, false);
      t.age += dt;
      const batch = this.tracerBatches[0];
      obj.position.set(t.x + t.dx * u, 1.25, t.z + t.dz * u);
      obj.rotation.set(0, -Math.atan2(t.dz, t.dx), 0);
      obj.updateMatrix();
      batch.setMatrixAt(batch.count++, obj.matrix);
      if (u < 1) this.tracers[live++] = t;
    }
    this.tracers.length = live;
    for (const batch of this.tracerBatches) if (batch.count) batch.instanceMatrix.needsUpdate = true;
  }

  private moveCamera(dt: number, focus: { x: number; y: number }, aim: { x: number; y: number } | null) {
    const c = TUNE.camera;
    let fx = focus.x, fy = focus.y;
    if (aim) {
      const dx = aim.x - focus.x, dy = aim.y - focus.y, d = Math.hypot(dx, dy);
      if (d > 1) { const k = Math.min(1, d / 40) * c.lookAhead; fx += (dx / d) * k; fy += (dy / d) * k; }
    }
    const k = 1 - Math.exp(-c.follow * dt);
    this.camLook.x += (fx - this.camLook.x) * k;
    this.camLook.z += (fy - this.camLook.z) * k;
    this.camPos.set(this.camLook.x, c.height, this.camLook.z + c.back);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sh = this.shake * this.shake;
    // Your own big gun's kick: the view jolts back along the shot and settles in about 0.2 s.
    this.kick.multiplyScalar(Math.exp(-dt * 14));
    const kx = this.kick.x, kz = this.kick.y;
    this.camera.position.set(this.camPos.x + kx + (Math.random() - 0.5) * sh * 2, this.camPos.y, this.camPos.z + kz + (Math.random() - 0.5) * sh * 2);
    this.tmpJ.set(this.camLook.x + kx, 0, this.camLook.z + kz);
    this.camera.lookAt(this.tmpJ);
    this.sun.position.copy(SUN_DIR).multiplyScalar(150).add(this.camLook);
    this.sun.target.position.copy(this.camLook);
  }

  /** Snap the camera to a point (on spawn / join). */
  snapCamera(x: number, y: number) {
    this.camLook.set(x, 0, y);
  }

  setAspect(aspect: number) {
    this.camera.aspect = aspect;
    // Narrow (portrait) screens see less sideways: widen the view so a phone sees enough of the fight.
    const fov = TUNE.camera.fov;
    this.camera.fov = aspect < 1 ? fov + (1 - aspect) * TUNE.camera.portraitWiden : fov;
    this.camera.updateProjectionMatrix();
  }

  /** Normalised device coords -> ground point (sim x, y). */
  groundAt(ndcX: number, ndcY: number): { x: number; y: number } | null {
    this.ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = this.ray.ray.intersectPlane(this.plane, this.tmpV);
    return hit ? { x: hit.x, y: hit.z } : null;
  }

  /** Sim point at height h -> normalised device coords. */
  /** Test hook: where your vehicle, its health bar and its ammo pips sit on screen (NDC). */
  followMarks(myVehicle: number): { veh: number[]; bar: number[]; pips: number[] } | null {
    const m = this.vehicles.get(myVehicle);
    if (!m) return null;
    const at = (o: THREE.Object3D) => { o.getWorldPosition(this.tmpV); this.tmpV.project(this.camera); return [this.tmpV.x, this.tmpV.y]; };
    return { veh: at(m.group), bar: at(m.bar), pips: at(this.ammoBar) };
  }

  project(x: number, y: number, h: number): { x: number; y: number; visible: boolean } {
    this.tmpV.set(x, h, y).project(this.camera);
    return { x: this.tmpV.x, y: this.tmpV.y, visible: this.tmpV.z < 1 };
  }

  get qualityHigh() { return this.high; }
}

/** A copy of a material that also writes 1 to the stencil buffer where it draws (your vehicle). */
function stencilWrite<T extends THREE.Material>(m: T, ref = 1): T {
  m.stencilWrite = true; m.stencilRef = ref; m.stencilFunc = THREE.AlwaysStencilFunc;
  m.stencilZPass = THREE.ReplaceStencilOp;
  return m;
}
