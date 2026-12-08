// River and dock banks (owner, 8 Dec 2026): the water sits about 1.6 m below the land, behind
// bank walls, so the edge between land and water reads from the overhead camera. Render only: the
// sim's water rects are unchanged.
//
// How the hole is made: every ground layer is a full-size flat box, so nothing is cut out of them.
// Instead a mask plane over each water rect writes a stencil bit first (renderOrder -10), and the
// ground materials skip pixels where that bit is set (holeTest). The water, the walls and the
// shadow strips are not stencil-tested, so they show through the opening.
//
// Walls are flat quads with a code-drawn stone texture: quay blocks in Harbor, rough stone and earth
// on the river elsewhere. Facade detail is texture, not geometry (Warfield modelling rule), and each
// texture can be replaced by a PNG from R2 (loose/tex-quay-wall.png, loose/tex-river-bank.png).
import * as THREE from 'three';
import { MAP_W, type Rect } from '../../sim/map';
import { onTexArt, texImage } from './texArt';
import { toonMat } from './toon';

/** Water surface height (land tops are 0 to 0.24). */
export const WATER_Y = -1.6; // deep enough for the far wall to show from the steep camera
/** Top of the bank walls: the highest ground layer near water. */
const BANK_TOP = 0.24;
/** The stencil bit the water openings use (units use 1 and 2). */
const HOLE_BIT = 4;
const HARBOR = 0; // DISTRICTS index (sim/campaign.ts)

/** Ground materials call this so they are not drawn inside a water opening. */
export function holeTest(m: THREE.Material) {
  m.stencilWrite = true;
  m.stencilRef = HOLE_BIT;
  m.stencilFuncMask = HOLE_BIT;
  m.stencilWriteMask = 0;
  m.stencilFunc = THREE.NotEqualStencilFunc;
  m.stencilFail = THREE.KeepStencilOp; m.stencilZFail = THREE.KeepStencilOp; m.stencilZPass = THREE.KeepStencilOp;
}

const maskMat = (() => {
  const m = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  m.stencilWrite = true;
  m.stencilRef = HOLE_BIT;
  m.stencilWriteMask = HOLE_BIT;
  m.stencilFunc = THREE.AlwaysStencilFunc;
  m.stencilZPass = THREE.ReplaceStencilOp;
  return m;
})();

// ------------------------------------------------------------------ wall textures

type Style = 'quay-wall' | 'river-bank';
const textures = new Map<Style, THREE.CanvasTexture>();

function wallTexture(style: Style): THREE.CanvasTexture {
  const have = textures.get(style);
  if (have) return have;
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 4;
  const draw = () => {
    const g = c.getContext('2d')!;
    const png = texImage(style);
    if (png) { g.drawImage(png, 0, 0, c.width, c.height); return; }
    if (style === 'quay-wall') drawQuay(g, c.width, c.height); else drawBank(g, c.width, c.height);
  };
  draw();
  onTexArt(() => { draw(); t.needsUpdate = true; });
  textures.set(style, t);
  return t;
}

/** Dressed stone quay: coping on top, three courses of blocks, a dark wet band at the waterline. */
function drawQuay(g: CanvasRenderingContext2D, w: number, h: number) {
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#8c8577'; g.fillRect(0, 0, w, h);
  const top = 9, rows = 3, rh = (h - top) / rows;
  for (let r = 0; r < rows; r++) {
    const y = top + r * rh;
    let x = r % 2 ? -18 : 0;
    while (x < w) {
      const bw = 30 + Math.floor(rnd() * 14);
      const k = 0.9 + rnd() * 0.16;
      g.fillStyle = `rgb(${Math.round(150 * k)},${Math.round(142 * k)},${Math.round(126 * k)})`;
      g.fillRect(x + 1, y + 1, bw - 2, rh - 2);
      x += bw;
    }
  }
  g.fillStyle = '#c9c2b0'; g.fillRect(0, 0, w, top - 2); // coping
  g.fillStyle = '#6f6a5e'; g.fillRect(0, top - 2, w, 2);
  const wet = g.createLinearGradient(0, h * 0.62, 0, h);
  wet.addColorStop(0, 'rgba(40,48,44,0)'); wet.addColorStop(1, 'rgba(40,52,46,0.75)');
  g.fillStyle = wet; g.fillRect(0, h * 0.62, w, h * 0.38);
}

/** River bank: a grass lip, then rough stone set in earth, darker and wetter toward the water. */
function drawBank(g: CanvasRenderingContext2D, w: number, h: number) {
  let s = 11;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  g.fillStyle = '#7a6a52'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * w, y = 10 + rnd() * (h - 14), rx = 6 + rnd() * 9, ry = 4 + rnd() * 5;
    const k = 0.85 + rnd() * 0.25;
    g.fillStyle = `rgb(${Math.round(146 * k)},${Math.round(136 * k)},${Math.round(118 * k)})`;
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fill();
  }
  g.fillStyle = '#6f8a55'; g.fillRect(0, 0, w, 7); // grass lip
  for (let x = 0; x < w; x += 3) g.fillRect(x, 7, 2, 2 + rnd() * 5);
  const wet = g.createLinearGradient(0, h * 0.55, 0, h);
  wet.addColorStop(0, 'rgba(38,44,36,0)'); wet.addColorStop(1, 'rgba(36,46,38,0.8)');
  g.fillStyle = wet; g.fillRect(0, h * 0.55, w, h * 0.45);
}

// ------------------------------------------------------------------ geometry

interface Edge { ax: number; az: number; bx: number; bz: number; nx: number; nz: number }

/** The parts of each water rect's edges that meet land (not another water rect). */
function bankEdges(water: Rect[]): Edge[] {
  const out: Edge[] = [];
  const eps = 0.05;
  for (const r of water) {
    // [fixed coordinate, from, to, inward normal x, z, vertical?]
    const sides: [number, number, number, number, number, boolean][] = [
      [r.y0, r.x0, r.x1, 0, 1, false], [r.y1, r.x0, r.x1, 0, -1, false],
      [r.x0, r.y0, r.y1, 1, 0, true], [r.x1, r.y0, r.y1, -1, 0, true],
    ];
    for (const [k, from, to, nx, nz, vertical] of sides) {
      let spans: [number, number][] = [[from, to]];
      for (const o of water) {
        if (o === r) continue;
        // Open where another rect covers the land just outside this edge.
        const px = vertical ? k - nx * eps : 0, pz = vertical ? 0 : k - nz * eps;
        const covers = vertical ? px >= o.x0 && px <= o.x1 : pz >= o.y0 && pz <= o.y1;
        if (!covers) continue;
        const c0 = vertical ? o.y0 : o.x0, c1 = vertical ? o.y1 : o.x1;
        spans = spans.flatMap(([a, b]): [number, number][] => {
          if (c1 <= a || c0 >= b) return [[a, b]];
          const rest: [number, number][] = [];
          if (c0 > a) rest.push([a, c0]);
          if (c1 < b) rest.push([c1, b]);
          return rest;
        });
      }
      for (const [a, b] of spans) {
        if (b - a < 0.2) continue;
        out.push(vertical ? { ax: k, az: a, bx: k, bz: b, nx, nz } : { ax: a, az: k, bx: b, bz: k, nx, nz });
      }
    }
  }
  return out;
}

/** Pushes one quad (two triangles) whose front faces along (nx, nz). */
function quad(pos: number[], uv: number[], p: [number, number, number][], uvs: [number, number][], nx: number, nz: number) {
  const [a, b, c] = p;
  const cx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]);
  const cz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const order = cx * nx + cz * nz >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
  for (const i of order) { pos.push(...p[i]); uv.push(...uvs[i]); }
}

/**
 * The bank meshes for a map: stencil masks over the openings, the walls (per style), and soft
 * shadow strips on the water below the walls, deeper on the side that faces away from the sun.
 * Each mesh has userData.pit set so the caller leaves it out of holeTest.
 */
export function bankMeshes(water: Rect[], districts: [number, number], sunDir: THREE.Vector3): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  if (!water.length) return meshes;
  const pit = (m: THREE.Mesh) => { m.userData.pit = true; meshes.push(m); return m; };

  for (const r of water) {
    const m = pit(new THREE.Mesh(new THREE.PlaneGeometry(r.x1 - r.x0, r.y1 - r.y0).rotateX(-Math.PI / 2), maskMat));
    m.position.set((r.x0 + r.x1) / 2, BANK_TOP + 0.02, (r.y0 + r.y1) / 2);
    m.renderOrder = -10;
  }

  const edges = bankEdges(water);
  const styleOf = (e: Edge): Style => (districts[(e.ax + e.bx) / 2 < MAP_W / 2 ? 0 : 1] === HARBOR ? 'quay-wall' : 'river-bank');
  const lo = WATER_Y - 0.15, hi = BANK_TOP, tile = 6; // metres of wall per texture repeat
  for (const style of ['quay-wall', 'river-bank'] as Style[]) {
    const pos: number[] = [], uv: number[] = [];
    for (const e of edges) {
      if (styleOf(e) !== style) continue;
      const len = Math.hypot(e.bx - e.ax, e.bz - e.az);
      quad(pos, uv, [[e.ax, hi, e.az], [e.bx, hi, e.bz], [e.bx, lo, e.bz], [e.ax, lo, e.az]], [[0, 1], [len / tile, 1], [len / tile, 0], [0, 0]], e.nx, e.nz);
    }
    if (!pos.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.computeVertexNormals();
    const mat = toonMat({ color: '#ffffff', map: wallTexture(style), env: true });
    pit(new THREE.Mesh(geo, mat)).receiveShadow = true;
  }

  // Shadow strips: the walls on the sun's side throw a wide shadow onto the water; the others a thin
  // contact line. Vertex alpha fades each strip out from the wall.
  const sx = -sunDir.x, sz = -sunDir.z, sl = Math.hypot(sx, sz) || 1;
  const pos: number[] = [], col: number[] = [];
  const y = WATER_Y + 0.02;
  for (const e of edges) {
    const facing = Math.max(0, (sx * e.nx + sz * e.nz) / sl);
    const w = 1.2 + 3 * facing, a = 0.42 + 0.2 * facing;
    const p: [number, number, number][] = [[e.ax, y, e.az], [e.bx, y, e.bz], [e.bx + e.nx * w, y, e.bz + e.nz * w], [e.ax + e.nx * w, y, e.az + e.nz * w]];
    const alpha = [a, a, 0, 0];
    const [p0, p1, p2] = p;
    const up = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]);
    const order = up >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    for (const i of order) { pos.push(...p[i]); col.push(0.05, 0.08, 0.1, alpha[i]); }
  }
  if (pos.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
    const m = pit(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })));
    m.renderOrder = 1;
  }
  // Coping: a light stone edge (quays) or a grass lip (river banks) along the top of every wall, on
  // the land side, so the line between land and water stays crisp from straight above.
  const cpos: number[] = [], ccol: number[] = [];
  const quayC = new THREE.Color('#d6cfbd'), bankC = new THREE.Color('#7d9560');
  const cy = BANK_TOP + 0.05, cw = 0.55;
  for (const e of edges) {
    const c = styleOf(e) === 'quay-wall' ? quayC : bankC;
    // Ends run past the corners by cw so neighbouring lips meet.
    const ux = Math.sign(e.bx - e.ax), uz = Math.sign(e.bz - e.az);
    const ax = e.ax - ux * cw, az = e.az - uz * cw, bx = e.bx + ux * cw, bz = e.bz + uz * cw;
    const p: [number, number, number][] = [[ax, cy, az], [bx, cy, bz], [bx - e.nx * cw, cy, bz - e.nz * cw], [ax - e.nx * cw, cy, az - e.nz * cw]];
    const [p0, p1, p2] = p;
    const up = (p1[2] - p0[2]) * (p2[0] - p0[0]) - (p1[0] - p0[0]) * (p2[2] - p0[2]);
    for (const i of up >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) { cpos.push(...p[i]); ccol.push(c.r, c.g, c.b); }
  }
  if (cpos.length) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(cpos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(ccol, 3));
    geo.computeVertexNormals();
    pit(new THREE.Mesh(geo, toonMat({ vertexColors: true, env: true }))).receiveShadow = true;
  }
  return meshes;
}
