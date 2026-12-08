// Destructible props (walls, sandbags, cars, fences): one InstancedMesh per look (kind + style),
// so the whole set costs a handful of draw calls. A model is built along +x over a unit footprint
// and stretched onto the prop's rectangle, turned a quarter when the prop runs north-south.
// Damage darkens a prop; when it goes, it squashes into a flattened wreck or a low rubble line
// on its own footprint (the sim never spills prop rubble), with a puff of debris.
import * as THREE from 'three';
import { PROP_STYLE, type Building, type Kind } from '../../sim/map';
import { makeRng } from '../../sim/rng';
import { ENV_LINE, outlineMat, toonMat } from './toon';
import { PAL, ROLE, build, type Kind as KitKind, type Part as KitPart } from './kit';
import { mergeKit } from './kitGeo';

type PropKind = Exclude<Kind, 'building'>;
const FLAT: Record<PropKind, number> = { wall: 0.32, sandbag: 0.45, car: 0.38, fence: 0.12 };
const SQUASH_SEC = 0.35;
// Parked cars stay in the world's palette: no team blue or red, and nothing near the yellow of your
// own highlight ring, so a car never reads as a unit.
// Road-adjacent greys first (Codex's "overcast civic" board), a few soft tints for variety.
const CAR_COLOURS = ['#9fa29f', '#b7b9b5', '#8e918f', '#c8c8c1', '#a9a49a', '#7d7f7d', '#b3aa98', '#9aa39c'];

/** Flat side details the sheets model as thin parts: left out (modelling rule, owner 8 Dec 2026). */
const DECALS = new Set(['glass band', 'door glass', 'empty window', 'rib', 'mesh upright']);

/** A kit model at its sheet size (W x D x H m), stretched to a unit footprint (x along the prop). */
function kitModel(kind: KitKind, W: number, D: number, H: number, v = 0, extra: (P: KitPart[]) => KitPart[] = (P) => P): KitPart[] {
  return extra(build(kind, W, D, H, v))
    .filter((p) => !DECALS.has(p.label))
    .map((p) => ({ ...p, x: p.x / W, w: p.w / W, y: p.y / D, d: p.d / D }));
}

/** One colonnade pier of sheet 32 (a 4 m upright with a pale cap), on a unit footprint. */
function pierModel(): { parts: KitPart[]; outline: boolean } {
  return { outline: true, parts: [
    { t: 'box', x: 0, y: 0, z: 0, w: 0.8, d: 0.8, h: 3.6, c: PAL[ROLE.wall], label: 'upright' },
    { t: 'box', x: 0, y: 0, z: 3.6, w: 1, d: 1, h: 0.4, c: PAL[ROLE.trim], label: 'cap' },
  ] };
}

/** Unit-footprint model (x and z in -0.5..0.5) in metres of height, from codex's sheets 41-52. */
function model(kind: PropKind, style: number): { parts: KitPart[]; outline: boolean } {
  if (kind === 'wall') {
    if (style === PROP_STYLE.wall.planter) return { outline: true, parts: kitModel('planter', 3, 3, 1.6) };
    if (style === PROP_STYLE.wall.revetment) {
      // Sheet 44's earth bank, as one sloped run (the map lays revetments as straight strips).
      return { outline: true, parts: [{ t: 'wedge', x: 0, y: 0, z: 0, w: 1, d: 1, h: 1.7, c: PAL[ROLE.ground], label: 'bank' }] };
    }
    if (style === PROP_STYLE.wall.concrete) return { outline: true, parts: kitModel('barrier', 3, 1, 1) };
    return { outline: true, parts: kitModel('stone', 5, 1, 1.4) };
  }
  if (kind === 'sandbag') return { outline: true, parts: kitModel('sandbag', 3, 1, 0.9) };
  if (kind === 'car') {
    // The body (the kit's wall role) is white here and takes the instance colour.
    const white = (P: KitPart[]) => P.map((p) => (p.c === PAL[ROLE.wall] ? { ...p, c: '#ffffff' } : p));
    if (style === PROP_STYLE.car.truck) {
      return { outline: true, parts: white(kitModel('truck', 5.4, 2, 2.6, 0, (P) => [
        ...P.filter((p) => p.label !== 'upper body'),
        { t: 'box', x: -0.85, y: 0, z: 0.72, w: 3.4, d: 1.94, h: 1.88, c: PAL[ROLE.roof], label: 'cargo box' },
        { t: 'chamfer', x: 1.75, y: 0, z: 0.55, w: 1.72, d: 1.91, h: 1.34, c: PAL[ROLE.wall], label: 'cab' },
      ])) };
    }
    if (style === PROP_STYLE.car.fuel) {
      return { outline: true, parts: white(kitModel('fuellorry', 5.4, 2, 2.7, 0, (P) => [
        ...P.filter((p) => p.label !== 'rounded tank'),
        { t: 'chamfer', x: -0.73, y: 0, z: 1.06, w: 3.78, d: 1.97, h: 1.64, c: PAL[ROLE.roof], label: 'faceted fuel tank' },
      ])) };
    }
    return { outline: true, parts: white(kitModel('car', 5.4, 2, 1.6)) };
  }
  // Fences.
  if (style === PROP_STYLE.fence.hedge) return { outline: true, parts: kitModel('hedge', 4, 1.4, 1.3) };
  if (style === PROP_STYLE.fence.mesh) return { outline: false, parts: kitModel('mesh', 4, 0.22, 1.8) };
  return { outline: false, parts: kitModel('picket', 4, 0.25, 1) };
}

interface Slot { mesh: THREE.InstancedMesh; i: number }

export class PropsView {
  readonly group = new THREE.Group();
  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly outlines: THREE.InstancedMesh[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly slot = new Map<number, Slot>();
  private readonly props = new Map<number, Building>();
  private readonly base = new Map<number, THREE.Color>();
  private readonly tilt = new Map<number, [number, number]>();
  /** Seconds into the squash (-1 standing, Infinity settled). */
  private readonly fall = new Map<number, number>();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();
  onDebris: (x: number, y: number, kind: PropKind) => void = () => {};

  constructor(city: Building[]) {
    const groups = new Map<string, Building[]>();
    for (const b of city) {
      if (b.kind === 'building') continue;
      // Small square stone props are Arcade Lane's colonnade piers (sheet 32).
      const pier = b.kind === 'wall' && b.style === PROP_STYLE.wall.stone && b.x1 - b.x0 < 2 && b.y1 - b.y0 < 2;
      const key = pier ? 'wall:pier' : `${b.kind}:${b.style}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(b);
    }
    const rng = makeRng(4242);
    const mat = toonMat({ vertexColors: true, env: true });
    const line = outlineMat(ENV_LINE, 0.04);
    this.mats.push(mat, line);
    for (const [key, list] of groups) {
      const [kind, style] = key.split(':') as [PropKind, string];
      const mdl = style === 'pier' ? pierModel() : model(kind, Number(style));
      const geo = mergeKit(mdl.parts);
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      mesh.castShadow = kind !== 'fence';
      mesh.receiveShadow = true;
      if (mdl.outline) {
        const o = new THREE.InstancedMesh(geo, line, list.length);
        o.instanceMatrix = mesh.instanceMatrix;
        o.frustumCulled = false;
        mesh.add(o);
        this.outlines.push(o);
      }
      mesh.frustumCulled = false;
      list.forEach((b, i) => {
        this.slot.set(b.id, { mesh, i });
        this.props.set(b.id, b);
        const col = new THREE.Color(kind === 'car' ? CAR_COLOURS[Math.floor(rng() * CAR_COLOURS.length)] : '#ffffff');
        this.base.set(b.id, col);
        this.tilt.set(b.id, [(rng() - 0.5) * 0.3, (rng() - 0.5) * 0.3]);
        this.fall.set(b.id, -1);
      });
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
    for (const id of this.props.keys()) { this.place(id, 0); this.tint(id, 1); }
    this.flush();
  }

  has(id: number): boolean { return this.slot.has(id); }

  /** Place a prop: u = 0 standing .. 1 flattened. */
  private place(id: number, u: number) {
    const b = this.props.get(id)!, sl = this.slot.get(id)!;
    const w = b.x1 - b.x0, d = b.y1 - b.y0;
    const turned = d > w;
    const long = turned ? d : w, short = turned ? w : d;
    const [tx, tz] = this.tilt.get(id)!;
    this.e.set(tx * u, turned ? Math.PI / 2 : 0, tz * u);
    this.q.setFromEuler(this.e);
    const k = this.props.get(id)!.kind as PropKind;
    this.s.set(long * (1 + 0.06 * u), 1 - (1 - FLAT[k]) * u, short * (1 + 0.15 * u));
    this.v.set((b.x0 + b.x1) / 2, 0, (b.y0 + b.y1) / 2);
    this.m.compose(this.v, this.q, this.s);
    sl.mesh.setMatrixAt(sl.i, this.m);
  }

  private tint(id: number, hp: number) {
    const sl = this.slot.get(id)!;
    const down = (this.fall.get(id) ?? -1) >= 0;
    this.c.copy(this.base.get(id)!).multiplyScalar(down ? 0.5 : 0.6 + 0.4 * hp);
    sl.mesh.setColorAt(sl.i, this.c);
  }

  private flush() {
    for (const m of this.meshes) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  reset(hp: number[], dir: number[]) {
    for (const id of this.props.keys()) {
      const down = (dir[id] ?? -1) >= 0;
      this.fall.set(id, down ? Infinity : -1);
      this.place(id, down ? 1 : 0);
      this.tint(id, hp[id] ?? 1);
    }
    this.flush();
  }

  hit(id: number, hp: number) {
    if (!this.slot.has(id) || this.fall.get(id)! >= 0) return;
    this.tint(id, hp);
    this.flush();
  }

  collapse(id: number) {
    if (!this.slot.has(id) || this.fall.get(id)! >= 0) return;
    this.fall.set(id, 0);
    this.tint(id, 0);
    this.flush();
    const b = this.props.get(id)!;
    this.onDebris((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, b.kind as PropKind);
  }

  update(dt: number) {
    let dirty = false;
    for (const [id, f] of this.fall) {
      if (f < 0 || f === Infinity) continue;
      const t = f + dt;
      const u = Math.min(1, t / SQUASH_SEC);
      this.place(id, 1 - (1 - u) * (1 - u));
      this.fall.set(id, u >= 1 ? Infinity : t);
      dirty = true;
    }
    if (dirty) for (const m of this.meshes) m.instanceMatrix.needsUpdate = true;
  }

  get drawGroups(): number { return this.meshes.length; }

  /** Outlines on props (Low graphics turns them off: they double the props' triangles). */
  setOutlines(on: boolean) { for (const o of this.outlines) o.visible = on; }

  dispose() {
    for (const m of this.meshes) { m.geometry.dispose(); m.dispose(); }
    for (const m of this.mats) m.dispose();
  }
}
