// Destructible buildings, drawn as pre-split chunks in one InstancedMesh (one draw call for the
// whole city). Damage darkens a building. On collapse every chunk falls and tumbles toward the
// collapse direction and settles into a rubble heap over the footprint and the spill zone the sim
// uses for blocking, so what you see is what blocks you. The heap is seeded by building id and
// direction, so every client draws the same rubble.
import * as THREE from 'three';
import { spillRect, type Building } from '../../sim/map';
import { makeRng } from '../../sim/rng';
import { ENV_LINE, mute, outlineMat, toonMat, withSmoothNormals } from './toon';

/** Wall texture drawn in code: one window cell (left half) and a plain wall (right half). */
function wallTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 64;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, 128, 64);
  c.fillStyle = '#eeebe5'; c.fillRect(0, 54, 64, 10); c.fillRect(64, 54, 64, 10);
  c.fillStyle = '#f7f5f0'; c.fillRect(14, 12, 36, 34);
  c.fillStyle = '#8d939a'; c.fillRect(18, 16, 28, 26);
  c.fillStyle = '#a3aab1'; c.beginPath(); c.moveTo(18, 30); c.lineTo(30, 16); c.lineTo(38, 16); c.lineTo(18, 38); c.fill();
  c.fillStyle = '#f7f5f0'; c.fillRect(31, 16, 2, 26);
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
  base: THREE.Color;
  plain: boolean;
}

/** Building colours per district (Harbor .. Airfield), placeholder palette. */
const PALETTES: string[][] = ([
  ['#c4563f', '#3f78a8', '#d8a23a', '#5b8f5a', '#8b5a9c', '#b8b2a6'], // Harbor: containers, warehouses
  ['#8a7f73', '#9c8f7f', '#7a6f63', '#a39889'], // Industrial
  ['#c9a27a', '#b88d68', '#d6b48c', '#a87d5c', '#c4987a'], // Old Town
  ['#8f9aa7', '#a7adb8', '#7d8896', '#b9ad9b', '#9ba7b4', '#8a8f99'], // Downtown
  ['#dccfae', '#cfc29f', '#e4d9c0', '#d4c6a4'], // Civic Plaza
  ['#a99c8a', '#b7a78f', '#9b8d7b', '#c0b29c'], // Riverside
  ['#e0d2b8', '#d9c2a3', '#c9d6dc', '#e6c9b5', '#d2dcc4'], // Suburbs
  ['#9aa3a8', '#b0b6b8', '#8c959b'], // Airfield
] as string[][]).map((pal) => pal.map((c) => mute(c)));
const TALL = mute('#5d6670');
const FALL_SEC = 1.7;

export class BuildingsView {
  readonly mesh: THREE.InstancedMesh;
  readonly city: Building[];
  readonly outline: THREE.InstancedMesh;
  readonly curbs: THREE.InstancedMesh;
  private readonly geo = chunkGeometry();
  private readonly tex = wallTexture();
  private readonly mat = toonMat({ map: this.tex, env: true });
  private readonly outlineMat = outlineMat(ENV_LINE, 0.09);
  private readonly curbGeo = new THREE.BoxGeometry(1, 1, 1);
  private readonly curbMat = toonMat({ color: mute('#bdb8ae'), env: true });
  private chunks: Chunk[] = [];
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
    for (const b of this.city) {
      if (b.kind !== 'building') {
        // Props are drawn by PropsView; keep the id slots so ranges stay indexed by building id.
        this.ranges.push([this.chunks.length, 0]);
        this.hp.push(1);
        this.fall.push(-1);
        continue;
      }
      const w = b.x1 - b.x0, d = b.y1 - b.y0;
      const nx = Math.max(1, Math.round(w / 5.5)), nz = Math.max(1, Math.round(d / 5.5)), ny = Math.max(2, Math.round(b.h / 4.2));
      const cw = w / nx, cd = d / nz, ch = b.h / ny;
      const pal = PALETTES[b.district] ?? PALETTES[3];
      const col = new THREE.Color(b.tall ? TALL : pal[Math.floor(rng() * pal.length)]);
      // Low things (sheds, ruins) and Harbor's container stacks have no windows.
      const plain = b.h < 4.5 || (b.district === 0 && b.h < 8);
      const start = this.chunks.length;
      for (let iy = 0; iy < ny; iy++) {
        for (let ix = 0; ix < nx; ix++) {
          for (let iz = 0; iz < nz; iz++) {
            // Only the shell: inner chunks are never seen while standing, and the shell makes enough rubble.
            if (ix > 0 && ix < nx - 1 && iz > 0 && iz < nz - 1 && iy < ny - 1) continue;
            const band = iy === ny - 1 ? 0.78 : iy % 2 ? 0.86 : 1;
            this.chunks.push({
              b: b.id, sx: cw * 0.99, sy: ch * 0.99, sz: cd * 0.99,
              px: b.x0 + (ix + 0.5) * cw, py: (iy + 0.5) * ch, pz: b.y0 + (iz + 0.5) * cd,
              ex: 0, ey: 0, ez: 0, rx: 0, ry: 0, rz: 0, es: 1, delay: 0,
              base: col.clone().multiplyScalar(band), plain,
            });
          }
        }
      }
      // Rooftop clutter (AC units, water tanks): extra chunks, so they fall with the rubble.
      if (b.h >= 8 && !b.tall && w > 6 && d > 6 && b.district !== 0) {
        const n = 1 + Math.floor(rng() * 3);
        for (let i = 0; i < n; i++) {
          const tank = rng() < 0.25;
          const sx = tank ? 1.8 : 1.4 + rng() * 1.2, sz = tank ? 1.8 : 1.2 + rng() * 1.0, sy = tank ? 2.2 : 0.9 + rng() * 0.5;
          this.chunks.push({
            b: b.id, sx, sy, sz,
            px: b.x0 + 1.5 + sx / 2 + rng() * Math.max(0, w - 3 - sx), py: b.h + sy / 2, pz: b.y0 + 1.5 + sz / 2 + rng() * Math.max(0, d - 3 - sz),
            ex: 0, ey: 0, ez: 0, rx: 0, ry: 0, rz: 0, es: 1, delay: 0,
            base: new THREE.Color(mute(tank ? '#8a6f55' : '#b4b8bc')), plain: true,
          });
        }
      }
      this.ranges.push([start, this.chunks.length - start]);
      this.hp.push(1);
      this.fall.push(-1);
    }
    const plainAttr = new Float32Array(Math.max(1, this.chunks.length));
    this.chunks.forEach((k, i) => { plainAttr[i] = k.plain ? 1 : 0; });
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
    // Sidewalk curbs around city blocks (not around containers and other low things).
    const curbed = this.city.filter((b) => b.h >= 4.5 && !b.tall && b.district !== 0 && b.district !== 7);
    this.curbs = new THREE.InstancedMesh(this.curbGeo, this.curbMat, Math.max(1, curbed.length));
    curbed.forEach((b, i) => {
      this.m.compose(this.v.set((b.x0 + b.x1) / 2, 0.12, (b.y0 + b.y1) / 2), this.q.identity(), this.s.set(b.x1 - b.x0 + 2.4, 0.24, b.y1 - b.y0 + 2.4));
      this.curbs.setMatrixAt(i, this.m);
    });
    this.curbs.count = curbed.length;
    this.curbs.receiveShadow = true;
    this.mesh.add(this.curbs);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    for (let i = 0; i < this.chunks.length; i++) {
      this.placeStanding(i);
      this.mesh.setColorAt(i, this.chunks[i].base);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  private placeStanding(i: number) {
    const k = this.chunks[i];
    this.m.compose(this.v.set(k.px, k.py, k.pz), this.q.identity(), this.s.set(k.sx, k.sy, k.sz));
    this.mesh.setMatrixAt(i, this.m);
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
    for (let id = 0; id < this.city.length; id++) {
      const [start, n] = this.ranges[id];
      this.hp[id] = hp[id] ?? 1;
      if ((dir[id] ?? -1) >= 0) {
        this.planFall(id, dir[id]);
        this.fall[id] = Infinity;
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
    this.curbs.dispose();
    this.geo.dispose();
    this.mat.dispose();
    this.tex.dispose();
    this.outlineMat.dispose();
    this.curbGeo.dispose();
    this.curbMat.dispose();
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
      this.mesh.setColorAt(i, this.c);
    }
  }

  private placeFalling(i: number, t: number) {
    const k = this.chunks[i];
    const u = Math.max(0, Math.min(1, (t - k.delay) / FALL_SEC));
    // Gravity-like ease for height, smoother ease for sideways travel.
    const g = u * u;
    const h = 1 - (1 - u) * (1 - u);
    this.v.set(k.px + (k.ex - k.px) * h, k.py + (k.ey - k.py) * g, k.pz + (k.ez - k.pz) * h);
    this.e.set(k.rx * h, k.ry * h, k.rz * h);
    this.q.setFromEuler(this.e);
    const sc = 1 + (k.es - 1) * u;
    this.s.set(k.sx * sc, k.sy * sc, k.sz * sc);
    this.m.compose(this.v, this.q, this.s);
    this.mesh.setMatrixAt(i, this.m);
  }

  update(dt: number) {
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
