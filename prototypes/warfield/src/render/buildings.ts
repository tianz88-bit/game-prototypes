// Destructible buildings, drawn as pre-split chunks in one InstancedMesh (one draw call for the
// whole city). Damage darkens a building. On collapse every chunk falls and tumbles toward the
// collapse direction and settles into a rubble heap over the footprint and the spill zone the sim
// uses for blocking, so what you see is what blocks you. The heap is seeded by building id and
// direction, so every client draws the same rubble.
import * as THREE from 'three';
import { BUILDING_LOOK, spillRect, type Building } from '../../sim/map';
import { makeRng } from '../../sim/rng';
import { RubbleView } from './rubble';
import { ENV_LINE, mute, outlineMat, toonMat, withSmoothNormals } from './toon';

/** Wall texture drawn in code: one window cell (left half) and a plain wall (right half). */
function wallTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 64;
  const c = cv.getContext('2d')!;
  // One storey: a continuous window band with mullions, a sill line and a plinth course, so a
  // facade reads as a few calm horizontal bands from the camera instead of a busy grid.
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, 128, 64);
  c.fillStyle = '#e4e0d8'; c.fillRect(0, 56, 128, 8);
  c.fillStyle = '#70797a'; c.fillRect(0, 20, 64, 20);
  c.fillStyle = '#8a9394'; c.fillRect(0, 20, 64, 5);
  c.fillStyle = '#f2efe8'; for (const x of [0, 21, 42, 62]) c.fillRect(x, 20, 2, 20);
  c.fillStyle = '#f6f3ec'; c.fillRect(0, 40, 64, 3);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Unit box whose side faces show the window cell and whose top and bottom show plain wall. */
function chunkGeometry(): THREE.BoxGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let face = 0; face < 6; face++) {
    for (let k = 0; k < 4; k++) {
      const i = face * 4 + k;
      if (face === 2 || face === 3) uv.setXY(i, 0.75, 0.5);
      else uv.setXY(i, uv.getX(i) * 0.5, uv.getY(i));
    }
  }
  return withSmoothNormals(g);
}

interface Chunk {
  b: number;
  sx: number; sy: number; sz: number;
  px: number; py: number; pz: number;
  ex: number; ey: number; ez: number;
  rx: number; ry: number; rz: number;
  es: number;
  delay: number;
  /** Standing tilt (sawtooth glazing, awnings); rubble tumbles on from it. */
  tx: number; tz: number;
  /** Standing yaw (the library's curved wall and dome tiers). */
  ty: number;
  base: THREE.Color;
  plain: boolean;
}

/** Wall colours per district (Harbor .. Airfield), after the owner's concept kit (4 Dec 2026):
 *  cream, limestone and overcast greys, kept close together so blocks read as one city. Harbor's
 *  containers keep a few muted hues. */
const PALETTES: string[][] = [
  ['#a9918a', '#8d9aa3', '#b5a684', '#90a08d', '#a3949e', '#b9b4aa'], // Harbor: containers, warehouses
  ['#b9b6ad', '#a9a79f', '#c4bfb3', '#a3a49e'], // Industrial
  ['#d0c7ba', '#c9bba6', '#d8cdbb', '#c2b49f'], // Old Town (limestone)
  ['#c8c8c1', '#bfc1bc', '#b4b7b3', '#d0cec6', '#aeb2b0'], // Downtown (overcast civic)
  ['#d8d0bf', '#d0c7ba', '#e0d8c8'], // Civic Plaza
  ['#c4ceca', '#b9c3bf', '#cfd3cc', '#c6c0b4'], // Riverside (coastal mist)
  ['#ddd4c3', '#d3cbbd', '#cfd6cc', '#e0d3c4', '#d6d0c0'], // Suburbs
  ['#b7b9b5', '#c3c4bf', '#a9aca9'], // Airfield
];
/** Roofs: grey-sage, a step darker than the walls, so the top of a block reads as one shape. */
const ROOFS = ['#9ea49c', '#a4ac9d', '#959a97', '#aba79d'];
const GLASS = '#7f8f90';
const AWNINGS = ['#e6dfcf', '#a4ac9d', '#b9a48e', '#d2cbbb'];
const TALL = '#8e918f';
/** Districts whose street fronts get shop awnings. */
const SHOPS = new Set([2, 3, 5, 6]);
const FALL_SEC = 1.7;
/** Landmark materials: citadel stone, hangar metal, tower concrete and glass, tank white. */
const STONE = '#aca28e', STONE_TOP = '#c8bfab', WALK = '#968d7b';
const METAL = '#a3aaa4', DOOR = '#6b7274', SEAM = '#c4c9c3';
const CONCRETE = '#c9c6bd', CAB = '#6f8a92';
const TANK = '#d9d6cc', TANK_BAND = '#a8a497';

type AddChunk = (k: Partial<Chunk> & Pick<Chunk, 'sx' | 'sy' | 'sz' | 'px' | 'py' | 'pz' | 'base' | 'plain'>) => void;

export class BuildingsView {
  readonly mesh: THREE.InstancedMesh;
  readonly city: Building[];
  readonly outline: THREE.InstancedMesh;
  private readonly geo = chunkGeometry();
  private readonly tex = wallTexture();
  private readonly mat = toonMat({ map: this.tex, env: true });
  private readonly outlineMat = outlineMat(ENV_LINE, 0.09);
  private chunks: Chunk[] = [];
  /** Rubble heaps that replace the chunks once a collapse settles. */
  readonly rubble = new RubbleView();
  /** Wall colour per building id (tints its heap). */
  private wallCol: THREE.Color[] = [];
  /** Instance slot per chunk: chunks are drawn highest first (see the constructor). */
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

  constructor(city: Building[]) {
    this.city = city;
    const rng = makeRng(99);
    // Civic Plaza's landmark building (marked in the map) is drawn as a round library on a podium.
    const library = this.city.find((b) => b.kind === 'building' && b.district === 4 && b.style === 1)?.id ?? -1;
    for (const b of this.city) {
      if (b.kind !== 'building') {
        // Props are drawn by PropsView; keep the id slots so ranges stay indexed by building id.
        this.ranges.push([this.chunks.length, 0]);
        this.wallCol.push(new THREE.Color('#c8c3b8'));
        this.hp.push(1);
        this.fall.push(-1);
        continue;
      }
      const w = b.x1 - b.x0, d = b.y1 - b.y0;
      const nx = Math.max(1, Math.round(w / 5.5)), nz = Math.max(1, Math.round(d / 5.5)), ny = Math.max(2, Math.round(b.h / 4.2));
      const cw = w / nx, cd = d / nz, ch = b.h / ny;
      const pal = PALETTES[b.district] ?? PALETTES[3];
      const wall = new THREE.Color(b.tall ? TALL : pal[Math.floor(rng() * pal.length)]);
      const roof = new THREE.Color(b.tall ? TALL : ROOFS[Math.floor(rng() * ROOFS.length)]);
      const lip = wall.clone().lerp(new THREE.Color('#f4f1ea'), 0.35);
      this.wallCol.push(wall.clone().lerp(new THREE.Color('#bdb7ac'), 0.45));
      // Low things (sheds, ruins) and Harbor's container stacks have no windows, roof or trim.
      const plain = b.h < 4.5 || (b.district === 0 && b.h < 8);
      const dressed = !plain && !b.tall && !b.ruin;
      const start = this.chunks.length;
      const add = (k: Partial<Chunk> & Pick<Chunk, 'sx' | 'sy' | 'sz' | 'px' | 'py' | 'pz' | 'base' | 'plain'>) => this.chunks.push({
        b: b.id, ex: 0, ey: 0, ez: 0, rx: 0, ry: 0, rz: 0, es: 1, delay: 0, tx: 0, ty: 0, tz: 0, ...k,
      });
      if (b.id === library || b.style >= BUILDING_LOOK.citadelWall) {
        if (b.id === library) this.library(b, wall, add);
        else {
          const look = this.landmark(b, add);
          this.wallCol[b.id] = new THREE.Color(look).lerp(new THREE.Color('#bdb7ac'), 0.3);
        }
        this.ranges.push([start, this.chunks.length - start]);
        this.hp.push(1);
        this.fall.push(-1);
        continue;
      }
      // Stepped skyline: bigger blocks drop the top storey over one corner (a roof terrace).
      const setback = dressed && nx >= 2 && nz >= 2 && ny >= 3 && rng() < 0.6;
      const qx = rng() < 0.5, qz = rng() < 0.5;
      const cut = (ix: number, iz: number) => setback
        && (qx ? ix >= Math.ceil(nx / 2) : ix < Math.floor(nx / 2))
        && (qz ? iz >= Math.ceil(nz / 2) : iz < Math.floor(nz / 2));
      const top = (ix: number, iz: number) => (ix < 0 || iz < 0 || ix >= nx || iz >= nz ? -1 : cut(ix, iz) ? ny - 2 : ny - 1);
      for (let ix = 0; ix < nx; ix++) {
        for (let iz = 0; iz < nz; iz++) {
          const t = top(ix, iz);
          const shell = ix === 0 || ix === nx - 1 || iz === 0 || iz === nz - 1;
          for (let iy = 0; iy <= t; iy++) {
            // Only the shell and each column's top: inner chunks are never seen while standing.
            if (!shell && iy < t) continue;
            add({
              sx: cw * 0.99, sy: ch * 0.99, sz: cd * 0.99,
              px: b.x0 + (ix + 0.5) * cw, py: (iy + 0.5) * ch, pz: b.y0 + (iz + 0.5) * cd,
              base: wall.clone().multiplyScalar(iy % 2 ? 0.96 : 1), plain,
            });
          }
          if (!dressed) continue;
          const y = (t + 1) * ch, cx = b.x0 + (ix + 0.5) * cw, cz = b.y0 + (iz + 0.5) * cd;
          if (b.district === 1 && !setback) {
            // Industrial sawtooth: a sloped roof plate rising to a glazed north light per bay.
            // The glass sits on the slope (it is what the camera sees); a pale frame edges each bay.
            const a = 0.55, rise = cw * Math.tan(a);
            add({ sx: cw / Math.cos(a), sy: 0.22, sz: cd * 0.84, px: cx, py: y + rise / 2, pz: cz, base: new THREE.Color(GLASS), plain: true, tz: a });
            for (const e of [-1, 1]) add({ sx: cw / Math.cos(a), sy: 0.3, sz: cd * 0.08, px: cx, py: y + rise / 2 + 0.02, pz: cz + e * cd * 0.45, base: lip.clone(), plain: true, tz: a });
            add({ sx: 0.3, sy: rise, sz: cd * 0.98, px: b.x0 + (ix + 1) * cw - 0.15, py: y + rise / 2, pz: cz, base: roof.clone(), plain: true });
            continue;
          }
          // Flat roof slab, and a parapet lip wherever this column's top is an outside edge.
          add({ sx: cw * 0.99, sy: 0.3, sz: cd * 0.99, px: cx, py: y + 0.15, pz: cz, base: roof.clone(), plain: true });
          for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            if (top(ix + dx, iz + dz) >= t) continue;
            const along = dx === 0;
            add({
              sx: along ? cw * 0.99 : 0.4, sy: 0.6, sz: along ? 0.4 : cd * 0.99,
              px: cx + dx * (cw / 2 - 0.2), py: y + 0.3, pz: cz + dz * (cd / 2 - 0.2), base: lip.clone(), plain: true,
            });
          }
        }
      }
      // Shopfront awning along the longer street face, on the ground storey.
      if (dressed && SHOPS.has(b.district) && rng() < 0.55) {
        const alongX = w >= d, side = rng() < 0.5 ? -1 : 1, len = (alongX ? w : d) * (0.45 + rng() * 0.35);
        const ay = Math.min(ch * 0.85, 3.6);
        const col = new THREE.Color(AWNINGS[Math.floor(rng() * AWNINGS.length)]);
        add({
          sx: alongX ? len : 1.0, sy: 0.18, sz: alongX ? 1.0 : len,
          px: alongX ? (b.x0 + b.x1) / 2 : side < 0 ? b.x0 - 0.35 : b.x1 + 0.35, py: ay,
          pz: alongX ? (side < 0 ? b.y0 - 0.35 : b.y1 + 0.35) : (b.y0 + b.y1) / 2,
          base: col, plain: true, tx: alongX ? side * 0.3 : 0, tz: alongX ? 0 : -side * 0.3, // sloping down and out
        });
      }
      // Rooftop clutter (AC units, water tanks) on the higher roof: extra chunks, so they fall with the rubble.
      if (b.h >= 8 && dressed && b.district !== 1 && w > 6 && d > 6) {
        const n = 1 + Math.floor(rng() * 3);
        for (let i = 0; i < n; i++) {
          const tank = rng() < 0.25;
          const sx = tank ? 1.8 : 1.4 + rng() * 1.2, sz = tank ? 1.8 : 1.2 + rng() * 1.0, sy = tank ? 2.2 : 0.9 + rng() * 0.5;
          let ix = 0, iz = 0;
          for (let k = 0; k < 8; k++) { ix = Math.floor(rng() * nx); iz = Math.floor(rng() * nz); if (!cut(ix, iz)) break; }
          if (cut(ix, iz)) continue;
          const x0 = b.x0 + ix * cw, z0 = b.y0 + iz * cd;
          add({
            sx, sy, sz,
            px: x0 + 0.8 + sx / 2 + rng() * Math.max(0, cw - 1.6 - sx), py: b.h + 0.3 + sy / 2, pz: z0 + 0.8 + sz / 2 + rng() * Math.max(0, cd - 1.6 - sz),
            base: new THREE.Color(tank ? '#a79a88' : '#c9cbc8'), plain: true,
          });
        }
      }
      this.ranges.push([start, this.chunks.length - start]);
      this.hp.push(1);
      this.fall.push(-1);
    }
    // Draw order: highest chunk tops first. The camera looks almost straight down, so roofs and
    // upper storeys then hide what is below them before it is shaded (the GPU skips hidden
    // pixels it has already covered), instead of every storey of a tower shading the same roof
    // area. Dense, tall districts were twice as slow to draw as open ground.
    const order = this.chunks.map((_, i) => i).sort((a, b) => (this.chunks[b].py + this.chunks[b].sy / 2) - (this.chunks[a].py + this.chunks[a].sy / 2));
    this.slot = new Int32Array(Math.max(1, this.chunks.length));
    order.forEach((ci, si) => { this.slot[ci] = si; });
    const plainAttr = new Float32Array(Math.max(1, this.chunks.length));
    this.chunks.forEach((k, i) => { plainAttr[this.slot[i]] = k.plain ? 1 : 0; });
    this.geo.setAttribute('aPlain', new THREE.InstancedBufferAttribute(plainAttr, 1));
    this.mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aPlain;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = mix(vMapUv, vec2(0.75, 0.5), aPlain);');
    };
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, Math.max(1, this.chunks.length));
    this.mesh.count = this.chunks.length;
    // The outline shell shares the chunk transforms, so it falls with the rubble for free.
    this.outline = new THREE.InstancedMesh(this.geo, this.outlineMat, Math.max(1, this.chunks.length));
    this.outline.instanceMatrix = this.mesh.instanceMatrix;
    this.outline.count = this.chunks.length;
    this.outline.frustumCulled = false;
    this.mesh.add(this.outline);
    this.mesh.add(this.rubble.mesh);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < this.chunks.length; i++) {
      this.placeStanding(i);
      this.mesh.setColorAt(this.slot[i], this.chunks[i].base);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  /**
   * The round library: a two-step podium filling the footprint (the sim still treats it as the
   * rectangle), a colonnaded rotunda of yawed wall chunks, and a stepped copper dome with a lantern
   * over the oculus. All chunks, so it falls and leaves a heap like any other block.
   */
  private library(b: Building, wall: THREE.Color, add: AddChunk) {
    const w = b.x1 - b.x0, d = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2;
    const stone = new THREE.Color('#e2dccf'), step2 = new THREE.Color('#d6cfc1'), lip = new THREE.Color('#efebe2');
    const copper = new THREE.Color(mute('#7fa595', 0.3)), dark = new THREE.Color('#5f6668');
    // Podium: two steps, each a grid of plain slabs so the collapse breaks it up.
    for (const [ins, y0, col] of [[0, 0, stone], [1.6, 0.9, step2]] as [number, number, THREE.Color][]) {
      const pw = w - ins * 2, pd = d - ins * 2, nx = Math.max(1, Math.round(pw / 6)), nz = Math.max(1, Math.round(pd / 6));
      for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
        add({ sx: (pw / nx) * 0.995, sy: 0.9, sz: (pd / nz) * 0.995, px: b.x0 + ins + (ix + 0.5) * (pw / nx), py: y0 + 0.45, pz: b.y0 + ins + (iz + 0.5) * (pd / nz), base: col.clone(), plain: true });
      }
    }
    const base = 1.8;
    const R = Math.min(w, d) / 2 - 3.6;
    const H = Math.min(10, Math.max(6, b.h * 0.6));
    const ring = (n: number, r: number, y: number, sy: number, depth: number, col: THREE.Color, plain: boolean, fill = 1.04) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        add({ sx: ((2 * Math.PI * r) / n) * fill, sy, sz: depth, px: cx + Math.cos(a) * r, py: y + sy / 2, pz: cz + Math.sin(a) * r, ty: -a - Math.PI / 2, base: col.clone(), plain });
      }
    };
    // Drum: two storeys of windowed wall, a cornice, then a colonnade round it.
    const drum = wall.clone().lerp(new THREE.Color('#ece6d8'), 0.5);
    ring(18, R, base, H / 2, 0.9, drum, false);
    ring(18, R, base + H / 2, H / 2, 0.9, drum.clone().multiplyScalar(0.96), false);
    ring(18, R + 0.3, base + H, 0.6, 1.8, lip, true);
    const cr = R + 2.0;
    for (let i = 0; i < 20; i++) {
      const a = ((i + 0.5) / 20) * Math.PI * 2;
      add({ sx: 0.6, sy: H * 0.82, sz: 0.6, px: cx + Math.cos(a) * cr, py: base + (H * 0.82) / 2, pz: cz + Math.sin(a) * cr, base: lip.clone(), plain: true });
    }
    ring(20, cr, base + H * 0.82, 0.5, 1.4, lip, true, 1.08);
    // Inner floor and the stepped dome; the lantern and a dark oculus ring crown it.
    for (let j = 0; j < 8; j++) add({ sx: R * 1.9, sy: 0.3, sz: R * 0.39, px: cx, py: base + H - 0.15, pz: cz, ty: (j / 8) * Math.PI, base: copper.clone().multiplyScalar(0.9), plain: true });
    const tiers = [1.0, 0.86, 0.7, 0.52, 0.34];
    tiers.forEach((k, i) => {
      const s = R * 2 * k * 0.92, y = base + H + 0.6 + i * 0.75;
      // Eight bars through the centre, an eighth of a turn apart: together a sixteen-sided disc.
      for (let j = 0; j < 8; j++) add({ sx: s, sy: 0.75, sz: s * 0.205, px: cx, py: y + 0.375, pz: cz, ty: (j / 8) * Math.PI, base: copper.clone().multiplyScalar(1 + i * 0.04), plain: true });
    });
    const top = base + H + 0.6 + tiers.length * 0.75;
    add({ sx: R * 0.38, sy: 0.12, sz: R * 0.38, px: cx, py: top + 0.06, pz: cz, base: dark.clone(), plain: true });
    add({ sx: R * 0.22, sy: 1.0, sz: R * 0.22, px: cx, py: top + 0.5, pz: cz, ty: Math.PI / 4, base: lip.clone(), plain: true });
  }

  /**
   * The other landmarks, all built from chunks so they fall like any block: Old Town's citadel
   * walls and towers (stone with crenellations), the Airfield's hangars (a vaulted metal roof and
   * big doors toward the runway), its control tower (a slim shaft under a glass cab) and its fuel
   * tanks (round). Returns the main colour, which tints the rubble heap.
   */
  private landmark(b: Building, add: AddChunk): string {
    const w = b.x1 - b.x0, d = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, cz = (b.y0 + b.y1) / 2, h = b.h;
    const rng = makeRng(b.id * 31 + 7);
    const col = (hex: string, jit = 0) => new THREE.Color(hex).multiplyScalar(1 - jit / 2 + rng() * jit);
    /** A solid block split into roughly `cell`-sized plain chunks. */
    const block = (x0: number, y0: number, z0: number, sx: number, sy: number, sz: number, hex: string, cell = 3, jit = 0.06) => {
      const nx = Math.max(1, Math.round(sx / cell)), ny = Math.max(1, Math.round(sy / cell)), nz = Math.max(1, Math.round(sz / cell));
      for (let ix = 0; ix < nx; ix++) for (let iy = 0; iy < ny; iy++) for (let iz = 0; iz < nz; iz++) {
        add({ sx: (sx / nx) * 0.995, sy: (sy / ny) * 0.995, sz: (sz / nz) * 0.995, px: x0 + (ix + 0.5) * (sx / nx), py: y0 + (iy + 0.5) * (sy / ny), pz: z0 + (iz + 0.5) * (sz / nz), base: col(hex, jit), plain: true });
      }
    };
    /** A ring of yawed wall chunks (a cylinder wall). */
    const ring = (n: number, r: number, y: number, sy: number, depth: number, hex: string) => {
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        add({ sx: ((2 * Math.PI * r) / n) * 1.06, sy, sz: depth, px: cx + Math.cos(a) * r, py: y + sy / 2, pz: cz + Math.sin(a) * r, ty: -a - Math.PI / 2, base: col(hex), plain: true });
      }
    };
    /** A flat disc of eight bars through the centre, an eighth of a turn apart. */
    const disc = (s: number, y: number, sy: number, hex: string) => {
      for (let j = 0; j < 8; j++) add({ sx: s, sy, sz: s * 0.205, px: cx, py: y + sy / 2, pz: cz, ty: (j / 8) * Math.PI, base: col(hex), plain: true });
    };
    /** Merlons along both long edges of the top (or round all four edges of a tower). */
    const crenels = (top: number, all: boolean) => {
      const mh = 1.1, mt = 0.8, step = 2.6;
      const alongX = w >= d;
      const edges: [number, number, number, number, boolean][] = alongX
        ? [[b.x0, b.y0, b.x1, b.y0 + mt, true], [b.x0, b.y1 - mt, b.x1, b.y1, true]]
        : [[b.x0, b.y0, b.x0 + mt, b.y1, false], [b.x1 - mt, b.y0, b.x1, b.y1, false]];
      if (all) edges.push(...(alongX
        ? [[b.x0, b.y0, b.x0 + mt, b.y1, false], [b.x1 - mt, b.y0, b.x1, b.y1, false]]
        : [[b.x0, b.y0, b.x1, b.y0 + mt, true], [b.x0, b.y1 - mt, b.x1, b.y1, true]]) as [number, number, number, number, boolean][]);
      for (const [x0, z0, x1, z1, ax] of edges) {
        const len = ax ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(len / step));
        for (let i = 0; i < n; i++) {
          const u = (i + 0.5) / n;
          add({
            sx: ax ? (len / n) * 0.55 : mt, sy: mh, sz: ax ? mt : (len / n) * 0.55,
            px: ax ? x0 + u * len : (x0 + x1) / 2, py: top + mh / 2, pz: ax ? (z0 + z1) / 2 : z0 + u * len,
            base: col(STONE_TOP, 0.05), plain: true,
          });
        }
      }
    };
    switch (b.style) {
      case BUILDING_LOOK.citadelWall:
      case BUILDING_LOOK.citadelTower: {
        // Stone body in courses, a darker wall-walk (or tower roof), a coping band and merlons.
        const tower = b.style === BUILDING_LOOK.citadelTower;
        block(b.x0, 0, b.y0, w, h - 0.4, d, STONE, tower ? 3 : 3.4, 0.08);
        add({ sx: w * 0.995, sy: 0.4, sz: d * 0.995, px: cx, py: h - 0.2, pz: cz, base: col(tower ? WALK : STONE_TOP), plain: true });
        if (!tower) add({ sx: (w >= d ? w : w - 1.6) * 0.99, sy: 0.12, sz: (w >= d ? d - 1.6 : d) * 0.99, px: cx, py: h + 0.06, pz: cz, base: col(WALK), plain: true });
        crenels(h, tower);
        return STONE;
      }
      case BUILDING_LOOK.hangarS:
      case BUILDING_LOOK.hangarN: {
        // Low side walls along x0 and x1, a semi-elliptical vault across x (ridge along z), gable
        // ends filled with strips, and big doors on the runway side.
        const wallH = h * 0.42, rise = h - wallH, a = w / 2, n = 10;
        const front = b.style === BUILDING_LOOK.hangarS ? 1 : -1;
        for (const x of [b.x0 + 0.25, b.x1 - 0.25]) block(x - 0.25, 0, b.y0, 0.5, wallH, d, METAL, 4.5, 0.03);
        for (let i = 0; i < n; i++) {
          const p0 = (i / n) * Math.PI, p1 = ((i + 1) / n) * Math.PI;
          const x0 = cx - a * Math.cos(p0), y0 = wallH + rise * Math.sin(p0);
          const x1 = cx - a * Math.cos(p1), y1 = wallH + rise * Math.sin(p1);
          const len = Math.hypot(x1 - x0, y1 - y0);
          // Alternate shades read as corrugated sheet runs.
          add({ sx: len * 1.06, sy: 0.35, sz: d, px: (x0 + x1) / 2, py: (y0 + y1) / 2, pz: cz, tz: Math.atan2(y1 - y0, x1 - x0), base: col(METAL).multiplyScalar(i % 2 ? 0.95 : 1.02), plain: true });
        }
        const strips = 8, doorH = wallH + rise * 0.55;
        for (const side of [-1, 1]) {
          const z = side < 0 ? b.y0 + 0.2 : b.y1 - 0.2;
          for (let i = 0; i < strips; i++) {
            const u = (i + 0.5) / strips, x = b.x0 + u * w, k = (x - cx) / a;
            const top = wallH + rise * Math.sqrt(Math.max(0, 1 - k * k)) - 0.1;
            add({ sx: (w / strips) * 1.0, sy: top, sz: 0.4, px: x, py: top / 2, pz: z, base: col(METAL).multiplyScalar(0.97), plain: true });
          }
          if (side !== front) continue;
          // The doors: a dark panel set just proud of the front, split into leaves by pale seams.
          const dw = w * 0.82, leaves = 4;
          for (let i = 0; i < leaves; i++) {
            add({ sx: (dw / leaves) * 0.97, sy: doorH, sz: 0.3, px: cx - dw / 2 + (i + 0.5) * (dw / leaves), py: doorH / 2, pz: z + side * 0.3, base: col(DOOR, 0.04), plain: true });
          }
          add({ sx: dw + 0.6, sy: 0.45, sz: 0.5, px: cx, py: doorH + 0.22, pz: z + side * 0.35, base: col(SEAM), plain: true });
        }
        return METAL;
      }
      case BUILDING_LOOK.controlTower: {
        // A slim shaft, a balcony slab, a glass cab with pale corner posts, a roof and a mast.
        const cabH = 3.2, roofT = 0.5, shaftH = h - cabH - roofT - 0.4, sw = Math.min(w, d) * 0.5;
        block(cx - sw / 2, 0, cz - sw / 2, sw, shaftH, sw, CONCRETE, 4.2, 0.04);
        add({ sx: w * 0.99, sy: 0.4, sz: d * 0.99, px: cx, py: shaftH + 0.2, pz: cz, base: col(CONCRETE), plain: true });
        const cy = shaftH + 0.4;
        add({ sx: w * 0.86, sy: cabH, sz: d * 0.86, px: cx, py: cy + cabH / 2, pz: cz, base: col(CAB), plain: true });
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          add({ sx: 0.35, sy: cabH, sz: 0.35, px: cx + sx * w * 0.43, py: cy + cabH / 2, pz: cz + sz * d * 0.43, base: col(STONE_TOP), plain: true });
        }
        add({ sx: w * 1.02, sy: roofT, sz: d * 1.02, px: cx, py: cy + cabH + roofT / 2, pz: cz, base: col(CONCRETE).multiplyScalar(0.9), plain: true });
        add({ sx: 0.2, sy: 2.6, sz: 0.2, px: cx + w * 0.2, py: h + 1.3, pz: cz - d * 0.2, base: col('#5f6668'), plain: true });
        return CONCRETE;
      }
      default: {
        // Fuel tank: a round shell in two courses with a grey band, and a shallow stepped roof.
        const r = Math.min(w, d) / 2 - 0.4;
        ring(14, r, 0, h * 0.55, 0.5, TANK);
        ring(14, r + 0.02, h * 0.55, 0.5, 0.52, TANK_BAND);
        ring(14, r, h * 0.55 + 0.5, h * 0.45 - 0.5, 0.5, TANK);
        disc(r * 2 * 0.96, h - 0.3, 0.3, TANK);
        disc(r * 2 * 0.6, h, 0.35, TANK_BAND);
        return TANK;
      }
    }
  }

  private placeStanding(i: number) {
    const k = this.chunks[i];
    this.e.set(k.tx, k.ty, k.tz);
    this.m.compose(this.v.set(k.px, k.py, k.pz), this.q.setFromEuler(this.e), this.s.set(k.sx, k.sy, k.sz));
    this.mesh.setMatrixAt(this.slot[i], this.m);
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
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.mesh.dispose();
    this.outline.dispose();
    this.geo.dispose();
    this.mat.dispose();
    this.tex.dispose();
    this.outlineMat.dispose();
    this.rubble.dispose();
  }

  hit(id: number, hp: number) {
    if (this.fall[id] >= 0) return;
    this.hp[id] = hp;
    this.tint(id);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  collapse(id: number, dir: number) {
    if (this.fall[id] >= 0 || this.ranges[id][1] === 0) return;
    this.hp[id] = 0;
    this.planFall(id, dir);
    this.fall[id] = 0;
    this.rubble.add(id, this.city[id], spillRect(this.city[id], dir), this.wallCol[id], this.rubble.time);
    this.tint(id);
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    const b = this.city[id];
    this.onDust((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, Math.max(b.x1 - b.x0, b.y1 - b.y0));
  }

  private tint(id: number) {
    const [start, n] = this.ranges[id];
    const f = this.fall[id] >= 0 ? 0.62 : 0.55 + 0.45 * this.hp[id];
    for (let i = start; i < start + n; i++) {
      this.c.copy(this.chunks[i].base).multiplyScalar(f);
      this.mesh.setColorAt(this.slot[i], this.c);
    }
  }

  private placeFalling(i: number, t: number) {
    const k = this.chunks[i];
    const u = Math.max(0, Math.min(1, (t - k.delay) / FALL_SEC));
    // Gravity-like ease for height, smoother ease for sideways travel.
    const g = u * u;
    const h = 1 - (1 - u) * (1 - u);
    this.v.set(k.px + (k.ex - k.px) * h, k.py + (k.ey - k.py) * g, k.pz + (k.ez - k.pz) * h);
    this.e.set(k.tx + k.rx * h, k.ty + k.ry * h, k.tz + k.rz * h);
    this.q.setFromEuler(this.e);
    // Chunks sink away into the rubble heap as it rises (rubble.ts).
    const fade = 1 - Math.max(0, Math.min(1, (t - FALL_SEC * 0.7) / 0.9));
    const sc = (1 + (k.es - 1) * u) * fade;
    this.s.set(k.sx * sc, k.sy * sc, k.sz * sc);
    this.m.compose(this.v, this.q, this.s);
    this.mesh.setMatrixAt(this.slot[i], this.m);
  }

  update(dt: number) {
    this.rubble.update(dt);
    let dirty = false;
    for (let id = 0; id < this.city.length; id++) {
      const f = this.fall[id];
      if (f < 0 || f === Infinity) continue;
      const t = f + dt;
      this.fall[id] = t > FALL_SEC + 0.7 ? Infinity : t;
      const [start, n] = this.ranges[id];
      for (let i = start; i < start + n; i++) this.placeFalling(i, t);
      dirty = true;
    }
    if (dirty) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
