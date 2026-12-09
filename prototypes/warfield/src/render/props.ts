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
// own highlight ring, so a car never reads as a unit. Greys and whites stay the most common (Codex's
// "overcast civic" board), with muted everyday paints (maroon, olive, teal, sand, slate) for variety.
const CAR_COLOURS = [
  '#9fa29f', '#b7b9b5', '#c8c6be', '#d9d6cc', '#5f6467', '#7d7f7d',
  '#7e5a56', '#8a6b58', '#6f8276', '#7c8a68', '#c2b38f', '#6d7a86', '#a8876a', '#55626b',
];
/** Truck cargo boxes: white box van, olive tarp, rust container. */
const CARGO = ['#d6d2c6', '#6f7a5a', '#94654c'];
/** Sedan looks: plain, roof rack, sunroof. */
const SEDAN_LOOKS = 3;
const GLASS = '#3b4750', LAMP = '#e9e3c9', TAIL = '#9c5049', RACK = '#4f5456', PAINT = '#ffffff';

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
function model(kind: PropKind, style: number, look = 0): { parts: KitPart[]; outline: boolean } {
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
  if (kind === 'car') return { outline: true, parts: vehicle(style, look) };
  // Fences.
  if (style === PROP_STYLE.fence.hedge) return { outline: true, parts: kitModel('hedge', 4, 1.4, 1.3) };
  if (style === PROP_STYLE.fence.mesh) return { outline: false, parts: kitModel('mesh', 4, 0.22, 1.8) };
  return { outline: false, parts: kitModel('picket', 4, 0.25, 1) };
}

/**
 * A parked vehicle in metres (front at +x), stretched to a unit footprint. Parts in PAINT take the
 * instance's paint colour; everything else (glass, lamps, racks, cargo) keeps its own colour.
 * Only what reads from above is geometry: roof glass, lamps on the bonnet and boot, racks, ribs
 * and hatches. Side glass stays out (modelling rule, owner 8 Dec 2026).
 */
function vehicle(style: number, look: number): KitPart[] {
  const paint = (P: KitPart[]) => P.map((p) => (p.c === PAL[ROLE.wall] ? { ...p, c: PAINT } : p));
  const flat = (label: string, c: string, x: number, y: number, z: number, w: number, d: number, h = 0.04): KitPart =>
    ({ t: 'box', x, y, z, w, d, h, c, label });
  const lamps = (front: number, back: number, z: number, half: number): KitPart[] => [
    flat('headlamp', LAMP, front, -half, z, 0.16, 0.36, 0.05), flat('headlamp', LAMP, front, half, z, 0.16, 0.36, 0.05),
    flat('tail lamp', TAIL, back, -half, z, 0.12, 0.3, 0.05), flat('tail lamp', TAIL, back, half, z, 0.12, 0.3, 0.05),
  ];
  if (style === PROP_STYLE.car.truck) {
    const cargo = CARGO[look % CARGO.length];
    const ribs = [-2.1, -1.4, -0.7, 0, 0.4].map((x) => flat('roof rib', cargo, x - 0.6, 0, 2.6, 0.1, 1.84, 0.05));
    return kitModel('truck', 5.4, 2, 2.6, 0, (P) => [
      ...paint(P.filter((p) => p.label !== 'upper body')),
      { t: 'box', x: -0.85, y: 0, z: 0.72, w: 3.4, d: 1.94, h: 1.88, c: cargo, label: 'cargo box' },
      ...ribs.map((p) => ({ ...p, c: look === 1 ? '#5d6749' : '#bdb9ae' })),
      { t: 'chamfer', x: 1.75, y: 0, z: 0.55, w: 1.72, d: 1.91, h: 1.34, c: PAINT, label: 'cab' },
      flat('windscreen', GLASS, 2.3, 0, 1.87, 0.5, 1.6),
      flat('cab beacon', '#d08a3a', 1.7, 0, 1.89, 0.22, 0.5, 0.1),
      ...lamps(2.62, -2.52, 0.62, 0.7),
    ]);
  }
  if (style === PROP_STYLE.car.fuel) {
    return kitModel('fuellorry', 5.4, 2, 2.7, 0, (P) => [
      ...paint(P.filter((p) => p.label !== 'rounded tank')),
      { t: 'chamfer', x: -0.73, y: 0, z: 1.06, w: 3.78, d: 1.97, h: 1.64, c: '#b9bdbc', label: 'faceted fuel tank' },
      flat('tank band', '#c4813f', -0.73, 0, 2.7, 0.22, 1.2, 0.03),
      flat('walkway', RACK, -0.73, 0, 2.7, 3.2, 0.36, 0.06),
      ...[-2, -0.73, 0.55].map((x) => ({ t: 'cyl' as const, x, y: 0, z: 2.76, w: 0.42, d: 0.42, h: 0.1, c: '#8b9192', label: 'hatch' })),
      flat('windscreen', GLASS, 2.1, 0, 2.02, 0.45, 1.5),
      ...lamps(2.62, -2.55, 0.6, 0.7),
    ]);
  }
  // Sedan: painted cabin roof between dark front and rear glass, lamps on bonnet and boot.
  const extra: KitPart[] = [
    flat('windscreen', GLASS, 1.55, 0, 1.6, 0.6, 1.36),
    flat('rear glass', GLASS, -1.12, 0, 1.6, 0.42, 1.36),
    ...lamps(2.55, -2.58, 0.74, 0.62),
  ];
  if (look === 1) {
    extra.push(flat('rack rail', RACK, 0.2, -0.6, 1.62, 1.9, 0.1, 0.1), flat('rack rail', RACK, 0.2, 0.6, 1.62, 1.9, 0.1, 0.1),
      flat('roof bag', '#5b5248', 0.15, 0, 1.64, 1.1, 0.9, 0.22));
  } else if (look === 2) extra.push(flat('sunroof', GLASS, 0.2, 0, 1.61, 0.8, 0.9));
  return kitModel('car', 5.4, 2, 1.6, 0, (P) => [
    ...paint(P).map((p) => (p.label === 'upper body' ? { ...p, c: PAINT } : p)),
    ...extra,
  ]);
}

interface Slot { mesh: THREE.InstancedMesh; i: number; twin?: THREE.InstancedMesh }

/** Map tile size (m) for culling: each prop look gets one mesh per tile it appears in. */
const TILE = 96;

export class PropsView {
  readonly group = new THREE.Group();
  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly outlines: THREE.InstancedMesh[] = [];
  private readonly twins: THREE.InstancedMesh[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly slot = new Map<number, Slot>();
  private readonly props = new Map<number, Building>();
  private readonly base = new Map<number, THREE.Color>();
  private readonly tilt = new Map<number, [number, number]>();
  /** Seconds into the squash (-1 standing, Infinity settled). */
  private readonly fall = new Map<number, number>();
  /** Meshes whose matrices or colours changed since the last flush. */
  private readonly dirtyM = new Set<THREE.InstancedMesh>();
  private readonly dirtyC = new Set<THREE.InstancedMesh>();
  private readonly twinOf = new Map<THREE.InstancedMesh, THREE.InstancedMesh>();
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
      // Vehicles also split by look (a fixed hash of the id, so a prop keeps its look across loads).
      const look = b.kind === 'car' ? ((b.id * 2654435761) >>> 0) % (b.style === PROP_STYLE.car.truck ? CARGO.length : b.style === PROP_STYLE.car.sedan ? SEDAN_LOOKS : 1) : 0;
      // And by map tile, so the camera skips the tiles off screen.
      const tile = Math.floor((b.x0 + b.x1) / 2 / TILE) * 64 + Math.floor((b.y0 + b.y1) / 2 / TILE);
      const key = (pier ? 'wall:pier' : `${b.kind}:${b.style}:${look}`) + `:${tile}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(b);
    }
    const rng = makeRng(4242);
    const mat = toonMat({ vertexColors: true, env: true });
    const line = outlineMat(ENV_LINE, 0.04);
    this.mats.push(mat, line);
    for (const [key, list] of groups) {
      const parts = key.split(':');
      const [kind, style] = parts as [PropKind, string];
      const look = style === 'pier' ? 0 : Number(parts[2]);
      const mdl = style === 'pier' ? pierModel() : model(kind, Number(style), look);
      const geo = mergeKit(mdl.parts);
      // Vehicles draw as two meshes on one set of matrices: the paint (tinted per instance) and the
      // details (glass, lamps, cargo), which keep their colours and only darken with damage.
      const painted = kind === 'car';
      const paintGeo = painted ? mergeKit(mdl.parts.filter((p) => p.c === PAINT)) : geo;
      const mesh = new THREE.InstancedMesh(paintGeo, mat, list.length);
      let twin: THREE.InstancedMesh | undefined;
      if (painted) {
        twin = new THREE.InstancedMesh(mergeKit(mdl.parts.filter((p) => p.c !== PAINT)), mat, list.length);
        twin.instanceMatrix = mesh.instanceMatrix;
        twin.castShadow = twin.receiveShadow = true;
        mesh.add(twin);
        this.twins.push(twin);
        this.twinOf.set(mesh, twin);
      }
      mesh.castShadow = kind !== 'fence';
      mesh.receiveShadow = true;
      if (mdl.outline) {
        const o = new THREE.InstancedMesh(geo, line, list.length);
        o.instanceMatrix = mesh.instanceMatrix;
        mesh.add(o);
        this.outlines.push(o);
      }
      // Culling bounds: the props' footprints (a squashed prop only spreads a little).
      const box = new THREE.Box3();
      for (const b of list) box.expandByPoint(this.v.set(b.x0 - 1, 0, b.y0 - 1)).expandByPoint(this.v.set(b.x1 + 1, 6, b.y1 + 1));
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      for (const m of [mesh, ...mesh.children as THREE.InstancedMesh[]]) { m.boundingSphere = sphere; m.boundingBox = box; }
      list.forEach((b, i) => {
        this.slot.set(b.id, { mesh, i, twin });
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
    this.dirtyM.add(sl.mesh);
  }

  private tint(id: number, hp: number) {
    const sl = this.slot.get(id)!;
    this.dirtyC.add(sl.mesh);
    const down = (this.fall.get(id) ?? -1) >= 0;
    this.c.copy(this.base.get(id)!).multiplyScalar(down ? 0.5 : 0.6 + 0.4 * hp);
    sl.mesh.setColorAt(sl.i, this.c);
    if (sl.twin) sl.twin.setColorAt(sl.i, this.c.setScalar(down ? 0.5 : 0.6 + 0.4 * hp));
  }

  /** Upload the meshes changed since the last flush (a twin shares its mesh's matrices). */
  private flush() {
    for (const m of this.dirtyM) m.instanceMatrix.needsUpdate = true;
    for (const m of this.dirtyC) {
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      const twin = this.twinOf.get(m);
      if (twin?.instanceColor) twin.instanceColor.needsUpdate = true;
    }
    this.dirtyM.clear();
    this.dirtyC.clear();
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
    if (dirty) this.flush();
  }

  get drawGroups(): number { return this.meshes.length + this.twins.length; }

  /** Outlines on props (Low graphics turns them off: they double the props' triangles). */
  setOutlines(on: boolean) { for (const o of this.outlines) o.visible = on; }

  dispose() {
    for (const m of [...this.meshes, ...this.twins]) { m.geometry.dispose(); m.dispose(); }
    for (const o of this.outlines) o.geometry.dispose();
    for (const m of this.mats) m.dispose();
  }
}
