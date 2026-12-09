// Destructible buildings, drawn as pre-split chunks: one InstancedMesh per primitive shape (box,
// chamfered block, cylinder, gable, vault and so on), so the whole city is a handful of draw calls.
// Every building is a model from the Warfield kit (kit.ts, codex's reference sheets 01-40) fitted
// to the footprint and height the sim gives it. Large parts are split at storey and bay seams, so
// a collapse breaks a block apart. Damage darkens a building. On collapse every chunk falls and
// tumbles toward the collapse direction and settles into a rubble heap over the footprint and the
// spill zone the sim uses for blocking, so what you see is what blocks you. The heap is seeded by
// building id and direction, so every client draws the same rubble.
import * as THREE from 'three';
import { BUILDING_LOOK, spillRect, type Building, type Rect } from '../../sim/map';
import { makeRng } from '../../sim/rng';
import { RubbleView } from './rubble';
import { ENV_LINE, outlineMat, toonMat, wallBounce, withSmoothNormals } from './toon';
import { AWNING_CLOTH, BRICK_STACK, CONTAINER_PAINTS, GLASS_TOWER, PAL, build, clampParts, repaint, type Kind, type Part, type Shape } from './kit';
import { rotXZ, unitGeo } from './kitGeo';
import { FACADE, facadeAtlas, facadeShader } from './facades';
import { ROOF_VARIANTS, roofShader } from './roofs';

/** Unit box with its own 0..1 UVs on every face, flagged per vertex: aSide (a wall face, which
 *  takes a facade cell) and aFront (the +z face, the model's front, which may take a door). */
function boxGeometry(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const n = g.attributes.position.count, side = new Float32Array(n), front = new Float32Array(n);
  // BoxGeometry faces, 4 vertices each: +x, -x, +y, -y, +z, -z.
  for (let i = 0; i < n; i++) { const f = Math.floor(i / 4); side[i] = f === 2 || f === 3 ? 0 : 1; front[i] = f === 4 ? 1 : 0; }
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  g.setAttribute('aFront', new THREE.BufferAttribute(front, 1));
  return withSmoothNormals(g);
}

/** Flat side details the sheets model as thin parts. The camera looks down, so these are drawn
 *  by the facade atlas instead (modelling rule, owner 8 Dec 2026). */
const DECALS = new Set(['window band', 'glazing', 'closed loading door', 'door seam', 'rib', 'clerestory', 'entry', 'shop canopy']);
/** Kit wall parts that wear a facade cell. */
const SKINNED = new Set(['storey', 'wall course', 'container', 'hall']);
type Skin = 'facade' | 'wall' | 'door' | 'ribs';
const FACADED = new Set<Kind>(['office', 'flat', 'mid', 'ministry', 'house', 'ops', 'shop']);
const DOORED = new Set<Kind>(['hangar', 'warehouse', 'shed']);

/** The primitives buildings use, one InstancedMesh each. */
const SHAPES: Shape[] = ['box', 'chamfer', 'cyl', 'cone', 'dome', 'ball', 'gable', 'vault', 'wedge', 'saw'];

interface Chunk {
  b: number;
  /** Index into SHAPES. */
  s: number;
  /** Index into the view's meshes: one per shape per map tile (see TILE). */
  g: number;
  sx: number; sy: number; sz: number;
  px: number; py: number; pz: number;
  ex: number; ey: number; ez: number;
  rx: number; ry: number; rz: number;
  es: number;
  delay: number;
  /** Standing yaw (the model's facing). */
  ty: number;
  base: THREE.Color;
  /** Atlas cell: district row, side column, front column (null = untextured). */
  cell: [number, number, number] | null;
  /** Roof atlas cell for a roof part's up-facing faces: [district row, variant], or null. */
  roof: [number, number] | null;
}

/** A kit model placed in the world: its parts, centre (world x, z) and yaw. */
interface Placed {
  parts: Part[]; cx: number; cz: number; yaw: number;
  /** Facade look of the model's wall parts; a door covers the front up to doorTop, |x| < doorHalf. */
  skin?: Skin; doorTop?: number; doorHalf?: number;
}

/** Wall colour per district (Harbor .. Airfield): the base tones of codex's facade textures
 *  (sheet 72). Each building mixes in one of a few neighbouring tones so a block never reads as
 *  one flat mass. */
const WALLS = ['#B3BAB5', '#B0ACA1', '#C2B5A5', '#B9BEBC', '#CBC8B9', '#B5C2BE', '#C9C5B7', '#B2B7AD'];
const MIX: string[][] = [
  ['#a9918a', '#8d9aa3', '#b5a684', '#90a08d', '#b9b4aa'],
  ['#b9b6ad', '#a9a79f', '#c4bfb3'],
  ['#d0c7ba', '#c9bba6', '#d8cdbb', '#c2b49f'],
  ['#c8c8c1', '#bfc1bc', '#b4b7b3', '#d0cec6'],
  ['#d8d0bf', '#d0c7ba', '#e0d8c8'],
  ['#c4ceca', '#b9c3bf', '#cfd3cc', '#c6c0b4'],
  ['#ddd4c3', '#d3cbbd', '#cfd6cc', '#e0d3c4'],
  ['#b7b9b5', '#c3c4bf', '#a9aca9'],
];
/** Roof tone, matched to codex's city mockup (left intersection: sunlit roof #cac3bb) on final
 *  rendered pixels with the lighting pass on (8 Dec 2026). Replaces the kit's greenish roof grey. */
const ROOF = '#c7c5c4';
/** Old Town's warm roofs (sheet 24: "warm roofs and irregular setbacks unify the narrow streets"). */
const WARM_ROOFS = ['#b49a86', '#a98f7c', '#bca592'];
const FALL_SEC = 1.7;
/** Map tile size (m). Each shape gets one instanced mesh per tile that has any of it, so the
 *  camera skips the tiles off screen instead of drawing every building on the map. */
const TILE = 96;
/** Chunk size when a big part is split: bay width and storey height (m). */
const BAY = 5, STOREY = 4.2;

export class BuildingsView {
  /** Holds one instanced mesh per shape, their outlines and the rubble. */
  readonly mesh = new THREE.Group();
  readonly city: Building[];
  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly outlines: THREE.InstancedMesh[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly mat = toonMat({ map: facadeAtlas(), env: true });
  private readonly plainMat = toonMat({ env: true });
  private readonly outlineMat = outlineMat(ENV_LINE, 0.09);
  private chunks: Chunk[] = [];
  /** Rubble heaps that replace the chunks once a collapse settles. */
  readonly rubble = new RubbleView();
  /** Wall colour per building id (tints its heap). */
  private wallCol: THREE.Color[] = [];
  /** Meshes whose instance matrices or colours changed since the last upload. */
  private dirtyM = new Set<number>();
  private dirtyC = new Set<number>();
  /** Instance slot per chunk within its mesh: chunks are drawn highest first. */
  private slot = new Int32Array(0);
  /** First chunk index and count per building. */
  private ranges: [number, number][] = [];
  private hp: number[] = [];
  /** Seconds since collapse started (-1 standing, Infinity settled). */
  private fall: number[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();
  onDust: (x: number, y: number, size: number) => void = () => {};

  /** `water` lets quay cranes swing their boom out over it. */
  constructor(city: Building[], water: Rect[] = []) {
    this.city = city;
    const citadel = city.filter((b) => b.kind === 'building' && (b.style === BUILDING_LOOK.citadelWall || b.style === BUILDING_LOOK.citadelTower));
    const keep = citadel.length
      ? { x: citadel.reduce((a, b) => a + (b.x0 + b.x1) / 2, 0) / citadel.length, z: citadel.reduce((a, b) => a + (b.y0 + b.y1) / 2, 0) / citadel.length }
      : { x: 0, z: 0 };
    for (const b of this.city) {
      const start = this.chunks.length;
      if (b.kind !== 'building') {
        // Props are drawn by PropsView; keep the id slots so ranges stay indexed by building id.
        this.ranges.push([start, 0]);
        this.wallCol.push(new THREE.Color('#c8c3b8'));
        this.hp.push(1);
        this.fall.push(-1);
        continue;
      }
      const rng = makeRng(b.id * 131 + 17);
      const pick = <T,>(a: readonly T[]) => a[Math.floor(rng() * a.length) % a.length];
      const wall = new THREE.Color(WALLS[b.district] ?? WALLS[3]).lerp(new THREE.Color(pick(MIX[b.district] ?? MIX[3])), 0.35).multiplyScalar(0.97 + rng() * 0.06);
      const placed = this.model(b, rng, keep, water);
      const wallHex = `#${wall.getHexString()}`;
      const roofHex = b.district === 2 ? pick(WARM_ROOFS) : null;
      const roofCell: [number, number] = [b.district, Math.floor(rng() * ROOF_VARIANTS) % ROOF_VARIANTS];
      for (const pl of placed) {
        for (const p of pl.parts) {
          if (DECALS.has(p.label)) continue;
          // The kit's wall role takes the district tone; roofs are a warm cream (Old Town's warmer).
          const c = p.c === PAL[0] ? wallHex : p.c === PAL[1] ? roofHex ?? ROOF : p.c;
          this.emit(b.id, b.district, { ...p, c }, pl, p.c === PAL[1] ? roofCell : null);
        }
      }
      this.wallCol.push(wall.clone().lerp(new THREE.Color('#bdb7ac'), 0.45));
      this.ranges.push([start, this.chunks.length - start]);
      this.hp.push(1);
      this.fall.push(-1);
    }
    // One instanced mesh per shape. Draw order inside each: highest chunk tops first. The camera
    // looks almost straight down, so roofs and upper storeys hide what is below them before it is
    // shaded (the GPU skips pixels it has already covered).
    this.slot = new Int32Array(Math.max(1, this.chunks.length));
    this.mat.onBeforeCompile = (sh) => { facadeShader(sh); wallBounce(sh); };
    this.mat.customProgramCacheKey = () => 'facade-bounce';
    this.plainMat.onBeforeCompile = (sh) => { roofShader(sh); wallBounce(sh); };
    this.plainMat.customProgramCacheKey = () => 'roof-bounce';
    // Group chunks by shape and by the map tile of their building's centre.
    const groups = new Map<number, number[]>();
    const tileOf = (b: Building) => Math.floor((b.x0 + b.x1) / 2 / TILE) * 64 + Math.floor((b.y0 + b.y1) / 2 / TILE);
    this.chunks.forEach((k, i) => {
      const key = k.s * 4096 + tileOf(this.city[k.b]);
      const list = groups.get(key);
      if (list) list.push(i); else groups.set(key, [i]);
    });
    for (const [key, ids] of [...groups].sort((a, b) => a[0] - b[0])) {
      const si = Math.floor(key / 4096), shape = SHAPES[si], gi = this.meshes.length;
      ids.sort((a, b) => (this.chunks[b].py + this.chunks[b].sy / 2) - (this.chunks[a].py + this.chunks[a].sy / 2));
      ids.forEach((ci, k) => { this.slot[ci] = k; this.chunks[ci].g = gi; });
      const geo = (shape === 'box' ? boxGeometry() : unitGeo(shape).clone()) as THREE.BufferGeometry;
      if (shape === 'box') {
        const plain = new Float32Array(ids.length), cell = new Float32Array(ids.length * 3);
        ids.forEach((ci, k) => {
          const c = this.chunks[ci].cell;
          plain[k] = c ? 0 : 1;
          if (c) cell.set(c, k * 3);
        });
        geo.setAttribute('aPlain', new THREE.InstancedBufferAttribute(plain, 1));
        geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 3));
      } else {
        const roof = new Float32Array(ids.length * 2).fill(-1);
        ids.forEach((ci, k) => { const r = this.chunks[ci].roof; if (r) roof.set(r, k * 2); });
        geo.setAttribute('aRoof', new THREE.InstancedBufferAttribute(roof, 2));
      }
      const mesh = new THREE.InstancedMesh(geo, shape === 'box' ? this.mat : this.plainMat, ids.length);
      // Culling bounds: every chunk's box, widened by how far a collapse can throw it (about its
      // building's height into the street).
      const box = new THREE.Box3();
      let reach = 0;
      for (const ci of ids) {
        const k = this.chunks[ci], r = Math.hypot(k.sx, k.sy, k.sz) / 2;
        box.expandByPoint(this.v.set(k.px - r, 0, k.pz - r)).expandByPoint(this.v.set(k.px + r, k.py + r, k.pz + r));
        reach = Math.max(reach, this.city[k.b].h);
      }
      box.expandByVector(this.v.set(reach + 4, 2, reach + 4));
      mesh.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      mesh.boundingBox = box;
      // The outline shell shares the chunk transforms, so it falls with the rubble for free.
      const outline = new THREE.InstancedMesh(geo, this.outlineMat, ids.length);
      outline.instanceMatrix = mesh.instanceMatrix;
      outline.boundingSphere = mesh.boundingSphere;
      outline.boundingBox = box;
      mesh.add(outline);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.geos.push(geo);
      this.meshes.push(mesh);
      this.outlines.push(outline);
      this.mesh.add(mesh);
    }
    this.mesh.add(this.rubble.mesh);
    for (let i = 0; i < this.chunks.length; i++) {
      this.placeStanding(i);
      this.meshes[this.chunks[i].g].setColorAt(this.slot[i], this.chunks[i].base);
    }
    this.dirty(true, true);
  }

  /**
   * The kit model for a building: chosen by district, look and size, fitted to its rectangle.
   * Facades with windows stay facing south (the camera looks north); long sheds, containers and
   * walls turn to lie along their rectangle.
   */
  private model(b: Building, rng: () => number, keep: { x: number; z: number }, water: Rect[]): Placed[] {
    if (b.ang === undefined) return this.squareModel(b, rng, keep, water);
    // A turned building: fit the model to its own (unturned) box, then turn the lot about its centre.
    const cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2, yaw = -b.ang;
    const own: Building = { ...b, x0: cx - b.hw!, x1: cx + b.hw!, y0: cz - b.hd!, y1: cz + b.hd!, ang: undefined };
    return this.squareModel(own, rng, keep, water).map((p) => {
      const [ox, , oz] = rotXZ(p.cx - cx, p.cz - cz, yaw);
      return { ...p, cx: cx + ox, cz: cz + oz, yaw: p.yaw + yaw };
    });
  }

  private squareModel(b: Building, rng: () => number, keep: { x: number; z: number }, water: Rect[]): Placed[] {
    const w = b.x1 - b.x0, d = b.y1 - b.y0, h = b.h, cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2;
    const long = Math.max(w, d), short = Math.min(w, d);
    const along = d > w ? Math.PI / 2 : 0; // turn the kit's long x axis to the rectangle's long side
    const fit = (kind: Kind, v = 0, yaw = 0, clamp = true): Placed => {
      const turned = Math.abs(Math.sin(yaw)) > 0.5;
      const W = turned ? d : w, D = turned ? w : d;
      const parts = build(kind, W, D, h, v);
      const skin: Skin | undefined = FACADED.has(kind) ? 'facade' : DOORED.has(kind) ? 'door' : kind === 'container' ? 'ribs' : 'wall';
      return { parts: clamp ? clampParts(parts, W, D) : parts, cx, cz, yaw, skin, doorTop: 0.5 * h, doorHalf: 0.405 * W };
    };
    const pick = (n: number) => Math.floor(rng() * n) % n;
    const out: Placed[] = [];
    switch (b.style) {
      case BUILDING_LOOK.landmark: return [fit('library')];
      case BUILDING_LOOK.citadelTower: return [fit('tower')];
      case BUILDING_LOOK.citadelWall: {
        // The battlements face out of the citadel.
        const yaw = w >= d ? (cz > keep.z ? 0 : Math.PI) : cx > keep.x ? Math.PI / 2 : -Math.PI / 2;
        return [fit('wall', 0, yaw)];
      }
      case BUILDING_LOOK.hangarS: return [fit('hangar')];
      case BUILDING_LOOK.hangarN: return [fit('hangar', 0, Math.PI)];
      case BUILDING_LOOK.controlTower: return [fit('towercab')];
      case BUILDING_LOOK.fuelTank: return [fit('tankfuel')];
    }
    if (b.tall) {
      if (b.district === 1) {
        const v = pick(2), p = fit('chimney', v);
        return [v ? { ...p, parts: repaint(p.parts, BRICK_STACK) } : p];
      }
      if (b.district === 0) {
        // Quay crane: the 4 m footing stands on the lot and the boom swings out over the water.
        const W = [18, 23][pick(2)];
        let yaw = 0, best = Infinity;
        for (const [dx, dz, a] of [[1, 0, 0], [-1, 0, Math.PI], [0, 1, -Math.PI / 2], [0, -1, Math.PI / 2]] as const) {
          for (const r of water) {
            const dist = Math.hypot(Math.max(r.x0 - cx, 0, cx - r.x1), Math.max(r.y0 - cz, 0, cz - r.y1));
            const toward = ((r.x0 + r.x1) / 2 - cx) * dx + ((r.y0 + r.y1) / 2 - cz) * dz;
            if (toward > 0 && dist < best) { best = dist; yaw = a; }
          }
        }
        const [ox, , oz] = rotXZ(-0.39 * W, 0, yaw);
        return [{ parts: build('crane', W, 4, h), cx: cx - ox, cz: cz - oz, yaw }];
      }
      return [fit('obelisk')];
    }
    switch (b.district) {
      case 0: // Harbor: container stacks, dock sheds and long warehouses
        if (long <= 9 && h <= 6) {
          const p = fit('container', h > 3 ? 1 : 0, along);
          return [{ ...p, parts: repaint(p.parts, CONTAINER_PAINTS[pick(CONTAINER_PAINTS.length)]) }];
        }
        if (long <= 10) return [fit('shed', 1)];
        return [fit('warehouse', pick(2))]; // doors stay on the south face, toward the camera
      case 1: // Industrial: sawtooth halls, sheds and rail wagons
        if (short <= 3) return [fit('wagon', b.id % 3, along)];
        if (long <= 16) return [fit('shed', pick(2))];
        return [fit('factory')];
      case 2: // Old Town: narrow houses (and the ruins, which start fallen)
        if (b.ruin) return [fit('ruin')];
        out.push(fit('house', pick(3)));
        if (rng() < 0.35) out.push(this.awning(b, rng));
        return out;
      case 3: // Downtown: office towers over shopfront mid-rises, a roof accent on each
        out.push(h >= 20 ? (() => { const v = pick(2), p = fit('office', v); return v ? { ...p, parts: repaint(p.parts, GLASS_TOWER) } : p; })() : fit('mid', pick(2)));
        out.push(this.roofAccent(b, rng));
        return out;
      case 4: return [fit('ministry', long > 30 ? 1 : pick(2))];
      case 5: return [fit('flat', pick(2))];
      case 6: // Suburbs: houses on their plots, and the school's wings
        if (long <= 9) return [fit('house', pick(3))];
        return [fit('ops', 0, 0)];
      case 7: return [fit('ops', 0, along === 0 ? Math.PI / 2 : 0)];
    }
    return [fit('mid')];
  }

  /** Sheet 29: one roof accent (AC housing, water tank, vent or stair hut) per building. */
  private roofAccent(b: Building, rng: () => number): Placed {
    const v = Math.floor(rng() * 4) % 4;
    const [w, d, h] = ([[3, 2, 1.5], [2, 2, 2.5], [1, 1, 1.2], [3, 3, 2.8]] as const)[v];
    const bw = b.x1 - b.x0, bd = b.y1 - b.y0;
    const parts = build('clutter', w, d, h, v).map((p) => ({ ...p, z: p.z + b.h }));
    return { parts, cx: b.x0 + 2 + w / 2 + rng() * Math.max(0, bw - 4 - w), cz: b.y0 + 2 + d / 2 + rng() * Math.max(0, bd - 4 - d), yaw: 0 };
  }

  /** Sheet 30: a shop awning on the south front, sloping down and out over the street. */
  private awning(b: Building, rng: () => number): Placed {
    const len = Math.min(5, (b.x1 - b.x0) * 0.7), cloth = AWNING_CLOTH[Math.floor(rng() * 4) % 4];
    const parts = repaint(build('awning', 1.8, len, 1), cloth).map((p) => ({ ...p, z: p.z + 2.4 }));
    return { parts, cx: (b.x0 + b.x1) / 2, cz: b.y1 + 0.9, yaw: Math.PI / 2 };
  }

  /** Split a part at bay and storey seams and add its chunks. */
  private emit(id: number, district: number, p: Part, pl: Placed, roof: [number, number] | null = null) {
    const si = SHAPES.indexOf(p.t);
    if (si < 0) return;
    const base = new THREE.Color(p.c);
    const box = p.t === 'box', profile = p.t === 'gable' || p.t === 'vault' || p.t === 'wedge' || p.t === 'saw';
    const layered = p.t === 'chamfer' || p.t === 'cyl';
    const nx = box ? Math.max(1, Math.round(p.w / BAY)) : 1;
    const nd = box || profile ? Math.max(1, Math.round(p.d / BAY)) : 1;
    const ny = box || (layered && p.w > 3 && p.d > 3) ? Math.max(1, Math.round(p.h / STOREY)) : 1;
    for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++) for (let id2 = 0; id2 < nd; id2++) {
      // Only the shell and the top course: inner chunks are never seen while standing.
      if (box && iy < ny - 1 && ix > 0 && ix < nx - 1 && id2 > 0 && id2 < nd - 1) continue;
      const kx = p.x - p.w / 2 + ((ix + 0.5) * p.w) / nx;
      const ky = p.y - p.d / 2 + ((id2 + 0.5) * p.d) / nd;
      const kz = p.z + ((iy + 0.5) * p.h) / ny;
      const [lx, ly, lz] = rotXZ(kx, -ky, pl.yaw, kz);
      let cell: Chunk['cell'] = null;
      if (box && pl.skin && SKINNED.has(p.label)) {
        const side = FACADE[pl.skin === 'door' ? 'wall' : pl.skin];
        const door = pl.skin === 'door' && kz < (pl.doorTop ?? 0) && Math.abs(kx) < (pl.doorHalf ?? 0);
        cell = [district, side, door ? FACADE.door : side];
      }
      const k = 0.995;
      this.chunks.push({
        b: id, s: si, g: 0,
        sx: (p.w / nx) * (nx > 1 ? k : 1), sy: (p.h / ny) * (ny > 1 ? k : 1), sz: (p.d / nd) * (nd > 1 ? k : 1),
        px: pl.cx + lx, py: ly, pz: pl.cz + lz,
        ex: 0, ey: 0, ez: 0, rx: 0, ry: 0, rz: 0, es: 1, delay: 0, ty: pl.yaw,
        base: base.clone().multiplyScalar(iy % 2 ? 0.98 : 1), cell, roof: box ? null : roof,
      });
    }
  }

  /** Upload what changed: only the meshes marked since the last call, or all of them. */
  private dirty(colours = false, all = false) {
    if (all) this.meshes.forEach((_, g) => { this.dirtyM.add(g); if (colours) this.dirtyC.add(g); });
    for (const g of this.dirtyM) this.meshes[g].instanceMatrix.needsUpdate = true;
    for (const g of this.dirtyC) { const c = this.meshes[g].instanceColor; if (c) c.needsUpdate = true; }
    this.dirtyM.clear();
    this.dirtyC.clear();
  }

  private placeStanding(i: number) {
    const k = this.chunks[i];
    this.e.set(0, k.ty, 0);
    this.m.compose(this.v.set(k.px, k.py, k.pz), this.q.setFromEuler(this.e), this.s.set(k.sx, k.sy, k.sz));
    this.meshes[k.g].setMatrixAt(this.slot[i], this.m);
    this.dirtyM.add(k.g);
  }

  /** Rubble targets for a building falling toward `dir`. */
  private planFall(id: number, dir: number) {
    const b = this.city[id];
    const sp = spillRect(b, dir);
    const rng = makeRng(id * 977 + dir * 13 + 5);
    const [start, n] = this.ranges[id];
    const dx = dir === 0 ? 1 : dir === 2 ? -1 : 0, dz = dir === 1 ? 1 : dir === 3 ? -1 : 0;
    for (let i = start; i < start + n; i++) {
      const k = this.chunks[i];
      const hf = Math.min(1, k.py / Math.max(1, b.h));
      // Higher chunks land further out: the top of the building ends up in the street.
      const inSpill = rng() < hf * 0.8;
      if (inSpill) {
        k.ex = sp.x0 + rng() * (sp.x1 - sp.x0);
        k.ez = sp.y0 + rng() * (sp.y1 - sp.y0);
      } else {
        k.ex = b.x0 + rng() * (b.x1 - b.x0) + dx * hf * 3;
        k.ez = b.y0 + rng() * (b.y1 - b.y0) + dz * hf * 3;
      }
      k.es = 0.55 + rng() * 0.3;
      k.ey = (k.sy * k.es) / 2 + rng() * (inSpill ? 1.2 : 2.4);
      k.rx = (rng() - 0.5) * 2.4 + dz * 0.8;
      k.ry = (rng() - 0.5) * 3;
      k.rz = (rng() - 0.5) * 2.4 - dx * 0.8;
      k.delay = (1 - hf) * 0.05 + hf * 0.35 + rng() * 0.25;
    }
  }

  /** Round start or join: set every building to the server's state. */
  reset(hp: number[], dir: number[]) {
    this.rubble.clear();
    for (let id = 0; id < this.city.length; id++) {
      const [start, n] = this.ranges[id];
      this.hp[id] = hp[id] ?? 1;
      if ((dir[id] ?? -1) >= 0) {
        this.planFall(id, dir[id]);
        this.fall[id] = Infinity;
        if (n > 0) this.rubble.add(id, this.city[id], spillRect(this.city[id], dir[id]), this.wallCol[id], -Infinity);
        for (let i = start; i < start + n; i++) this.placeFalling(i, 99);
      } else {
        this.fall[id] = -1;
        for (let i = start; i < start + n; i++) this.placeStanding(i);
      }
      this.tint(id);
    }
    this.dirty(true, true);
  }

  dispose() {
    for (const m of this.meshes) m.dispose();
    for (const o of this.outlines) o.dispose();
    for (const g of this.geos) g.dispose();
    this.mat.dispose();
    this.plainMat.dispose();
    this.outlineMat.dispose();
    this.rubble.dispose();
  }

  hit(id: number, hp: number) {
    if (this.fall[id] >= 0) return;
    this.hp[id] = hp;
    this.tint(id);
    this.dirty(true);
  }

  collapse(id: number, dir: number) {
    if (this.fall[id] >= 0 || this.ranges[id][1] === 0) return;
    this.hp[id] = 0;
    this.planFall(id, dir);
    this.fall[id] = 0;
    this.rubble.add(id, this.city[id], spillRect(this.city[id], dir), this.wallCol[id], this.rubble.time);
    this.tint(id);
    this.dirty(true);
    const b = this.city[id];
    this.onDust((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, Math.max(b.x1 - b.x0, b.y1 - b.y0));
  }

  private tint(id: number) {
    const [start, n] = this.ranges[id];
    const f = this.fall[id] >= 0 ? 0.62 : 0.55 + 0.45 * this.hp[id];
    for (let i = start; i < start + n; i++) {
      this.c.copy(this.chunks[i].base).multiplyScalar(f);
      this.meshes[this.chunks[i].g].setColorAt(this.slot[i], this.c);
      this.dirtyC.add(this.chunks[i].g);
    }
  }

  private placeFalling(i: number, t: number) {
    const k = this.chunks[i];
    const u = Math.max(0, Math.min(1, (t - k.delay) / FALL_SEC));
    // Gravity-like ease for height, smoother ease for sideways travel.
    const g = u * u;
    const h = 1 - (1 - u) * (1 - u);
    this.v.set(k.px + (k.ex - k.px) * h, k.py + (k.ey - k.py) * g, k.pz + (k.ez - k.pz) * h);
    this.e.set(k.rx * h, k.ty + k.ry * h, k.rz * h);
    this.q.setFromEuler(this.e);
    // Chunks sink away into the rubble heap as it rises (rubble.ts).
    const fade = 1 - Math.max(0, Math.min(1, (t - FALL_SEC * 0.7) / 0.9));
    const sc = (1 + (k.es - 1) * u) * fade;
    this.s.set(k.sx * sc, k.sy * sc, k.sz * sc);
    this.m.compose(this.v, this.q, this.s);
    this.meshes[k.g].setMatrixAt(this.slot[i], this.m);
    this.dirtyM.add(k.g);
  }

  update(dt: number) {
    this.rubble.update(dt);
    let moved = false;
    for (let id = 0; id < this.city.length; id++) {
      const f = this.fall[id];
      if (f < 0 || f === Infinity) continue;
      const t = f + dt;
      this.fall[id] = t > FALL_SEC + 0.7 ? Infinity : t;
      const [start, n] = this.ranges[id];
      for (let i = start; i < start + n; i++) this.placeFalling(i, t);
      moved = true;
    }
    if (moved) this.dirty();
  }
}
