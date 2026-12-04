// Destructible props (walls, sandbags, cars, fences): one InstancedMesh per look (kind + style),
// so the whole set costs a handful of draw calls. A model is built along +x over a unit footprint
// and stretched onto the prop's rectangle, turned a quarter when the prop runs north-south.
// Damage darkens a prop; when it goes, it squashes into a flattened wreck or a low rubble line
// on its own footprint (the sim never spills prop rubble), with a puff of debris.
import * as THREE from 'three';
import { KIND_RULES, PROP_STYLE, type Building, type Kind } from '../../sim/map';
import { makeRng } from '../../sim/rng';
import { ball, cbox, cyl, ENV_LINE, mergeParts, mute, outlineMat, toonMat, type Part } from './toon';

type PropKind = Exclude<Kind, 'building'>;
const FLAT: Record<PropKind, number> = { wall: 0.32, sandbag: 0.45, car: 0.38, fence: 0.12 };
const SQUASH_SEC = 0.35;
// Parked cars stay in the world's palette: no team blue or red, and nothing near the yellow of your
// own highlight ring, so a car never reads as a unit.
// Road-adjacent greys first (Codex's "overcast civic" board), a few soft tints for variety.
const CAR_COLOURS = ['#9fa29f', '#b7b9b5', '#8e918f', '#c8c8c1', '#a9a49a', '#7d7f7d', '#b3aa98', '#9aa39c'];

/** Unit-footprint model (x and z in -0.5..0.5) of a given height. */
function model(kind: PropKind, style: number): { parts: Part[]; outline: boolean } {
  const h = KIND_RULES[kind].h;
  if (kind === 'wall') {
    if (style === PROP_STYLE.wall.planter) {
      return { outline: true, parts: [
        { g: cbox(1, 0.9, 1, 0.06), c: '#c4bfb4', p: [0, 0.45, 0] },
        { g: cbox(0.86, 0.1, 0.86, 0.02), c: '#5a4632', p: [0, 0.9, 0] },
        ...[[-0.18, -0.15], [0.2, -0.1], [-0.05, 0.2], [0.22, 0.22]].map(([x, z], i): Part => ({ g: ball(0.26 + (i % 2) * 0.06, 7, 5), c: i % 2 ? '#6f8a54' : '#7f9a60', p: [x, 1.12 + (i % 2) * 0.08, z], s: [1, 0.85, 1] })),
      ] };
    }
    if (style === PROP_STYLE.wall.revetment) {
      return { outline: true, parts: [
        { g: cbox(1, h * 0.7, 1, 0.2), c: '#7d6c4e', p: [0, h * 0.35, 0] },
        { g: cbox(0.92, 0.12, 0.8, 0.05), c: '#6f8a4e', p: [0, h * 0.7, 0] },
      ] };
    }
    if (style === PROP_STYLE.wall.concrete) {
      // Jersey barrier: a wide foot, a sloped waist and a narrow top, with a dark slot near the foot.
      return { outline: true, parts: [
        { g: cbox(1, h * 0.28, 1, 0.03), c: '#c9c6bd', p: [0, h * 0.14, 0] },
        { g: cbox(1, h * 0.42, 0.7, 0.03), c: '#c3c0b7', p: [0, h * 0.49, 0] },
        { g: cbox(1, h * 0.3, 0.42, 0.04), c: '#d3d0c8', p: [0, h * 0.85, 0] },
        ...[-0.3, 0.3].map((x): Part => ({ g: cbox(0.14, h * 0.1, 1.02, 0), c: '#6f6c66', p: [x, h * 0.08, 0] })),
      ] };
    }
    const stone = style === PROP_STYLE.wall.stone;
    return { outline: true, parts: [
      { g: cbox(1, h * 0.88, 1, 0.04), c: stone ? '#b49c7c' : '#aaa69d', p: [0, h * 0.44, 0] },
      { g: cbox(1, h * 0.12, 1.15, 0.03), c: stone ? '#8f7a5e' : '#c4c0b6', p: [0, h * 0.94, 0] },
      ...(stone ? [] : [0.25, 0.5, 0.75].map((f): Part => ({ g: cbox(0.02, h * 0.8, 1.02, 0), c: '#8f8b83', p: [f - 0.5, h * 0.44, 0] }))),
    ] };
  }
  if (kind === 'sandbag') {
    const parts: Part[] = [];
    for (let row = 0; row < 3; row++) {
      const n = 4, off = row % 2 ? 0.125 : 0;
      for (let i = 0; i < n; i++) {
        const x = -0.5 + (i + 0.5) / n + off;
        if (x > 0.5) continue;
        parts.push({ g: ball(0.5, 8, 5), c: row % 2 ? '#b9a77e' : '#a89670', p: [x, 0.22 + row * 0.4, 0], s: [0.27, 0.45, 0.9] });
      }
    }
    return { outline: true, parts };
  }
  if (kind === 'car') {
    // Footprint: length along x, width along z. Body colour comes from the instance colour (white here).
    const wheels = (xs: number[], sx: number): Part[] => xs.flatMap((x) => [-0.48, 0.48].map((z): Part => ({ g: cyl(0.34, 0.34, 0.12, 8).rotateX(Math.PI / 2), c: '#2a2b2e', p: [x, 0.34, z], s: [sx, 1, 1] })));
    if (style === PROP_STYLE.car.sedan) {
      // Hatchback: a rounded body, a tall cabin set back with a near-vertical tail.
      return { outline: true, parts: [
        { g: cbox(1, 0.4, 0.96, 0.16), c: '#ffffff', p: [0, 0.5, 0] },
        { g: cbox(0.22, 0.12, 0.9, 0.05), c: '#ffffff', p: [0.38, 0.74, 0], r: [0, 0, -0.25] },
        { g: cbox(0.62, 0.42, 0.86, 0.14), c: '#ffffff', p: [-0.12, 0.9, 0] },
        { g: cbox(0.6, 0.24, 0.88, 0.05), c: '#58616a', p: [-0.1, 0.92, 0] },
        { g: cbox(0.5, 0.05, 0.7, 0.02), c: '#ffffff', p: [-0.14, 1.12, 0] },
        ...wheels([-0.3, 0.3], 0.24),
      ] };
    }
    if (style === PROP_STYLE.car.truck) {
      // Box van: one tall body with a short sloped nose and a wide windscreen.
      return { outline: true, parts: [
        { g: cbox(0.78, 1.05, 0.96, 0.1), c: '#ffffff', p: [-0.1, 1.0, 0] },
        { g: cbox(0.26, 0.62, 0.94, 0.1), c: '#ffffff', p: [0.38, 0.74, 0] },
        { g: cbox(0.08, 0.42, 0.86, 0.03), c: '#58616a', p: [0.3, 1.2, 0], r: [0, 0, -0.35] },
        { g: cbox(0.02, 0.25, 0.97, 0), c: '#58616a', p: [0.12, 1.22, 0] },
        { g: cbox(0.74, 0.04, 0.92, 0.01), c: '#e4e2dc', p: [-0.1, 1.53, 0] },
        ...wheels([-0.3, 0.3], 0.2),
      ] };
    }
    const fuel = style === PROP_STYLE.car.fuel;
    return { outline: true, parts: [
      { g: cbox(0.3, 1.0, 0.96, 0.08), c: '#ffffff', p: [0.34, 0.95, 0] },
      { g: cbox(0.26, 0.3, 0.98, 0.04), c: '#2c3440', p: [0.37, 1.18, 0] },
      { g: cbox(1, 0.22, 0.9, 0.03), c: '#3a3d42', p: [0, 0.5, 0] },
      fuel
        ? { g: cyl(0.42, 0.42, 0.66, 12).rotateZ(Math.PI / 2), c: '#e3ded2', p: [-0.16, 1.05, 0], s: [1, 1.05, 1] }
        : { g: cbox(0.66, 1.1, 0.96, 0.05), c: '#d9d4c7', p: [-0.16, 1.15, 0] },
      ...[-0.34, 0.06, 0.36].flatMap((x) => [-0.46, 0.46].map((z): Part => ({ g: cyl(0.34, 0.34, 0.12, 8).rotateX(Math.PI / 2), c: '#1e1f22', p: [x, 0.34, z], s: [0.18, 1, 1] }))),
    ] };
  }
  // Fences.
  if (style === PROP_STYLE.fence.hedge) {
    return { outline: true, parts: [{ g: cbox(1, h * 0.9, 1.6, 0.3), c: '#4f8a46', p: [0, h * 0.45, 0] }, { g: cbox(0.96, 0.2, 1.3, 0.08), c: '#63a352', p: [0, h * 0.9, 0] }] };
  }
  const mesh = style === PROP_STYLE.fence.mesh;
  const parts: Part[] = [];
  for (let i = 0; i <= 6; i++) parts.push({ g: cbox(0.03, h, 0.6, 0.01), c: mesh ? '#7d838a' : '#efe9dc', p: [-0.5 + i / 6, h / 2, 0] });
  if (mesh) parts.push({ g: cbox(1, h * 0.86, 0.12, 0), c: '#a9b0b6', p: [0, h * 0.5, 0] });
  else for (const y of [0.35, 0.75]) parts.push({ g: cbox(1, 0.1, 0.35, 0.01), c: '#e6dfd0', p: [0, h * y, 0] });
  return { outline: false, parts };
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
      const key = `${b.kind}:${b.style}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(b);
    }
    const rng = makeRng(4242);
    const mat = toonMat({ vertexColors: true, env: true });
    const line = outlineMat(ENV_LINE, 0.04);
    this.mats.push(mat, line);
    for (const [key, list] of groups) {
      const [kind, style] = key.split(':') as [PropKind, string];
      const mdl = model(kind, Number(style));
      const geo = mergeParts(mdl.parts.map((pt) => (pt.c === '#ffffff' ? pt : { ...pt, c: mute(pt.c) })));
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
