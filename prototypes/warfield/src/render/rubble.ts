// Collapsed buildings settle into rubble heaps: a detailed rubble pile is rendered once, from above,
// into a tileable texture, and that render is projected straight down onto one simple lumpy mound
// per building (footprint plus spill zone, the area the sim blocks). Every heap shares one merged
// geometry and one material, so the whole city's rubble is a single draw call however much of it
// falls. Heaps rise out of the ground in the shader (per-vertex start time) while the falling
// chunks shrink away into them.
import * as THREE from 'three';
import type { Rect } from '../../sim/map';
import { makeRng } from '../../sim/rng';
import { ENV_RAMP } from './toon';

/** Metres of ground one copy of the rubble texture covers. */
const TILE = 12;
const BAKE_PX = 512;

let baked: THREE.Texture | null = null;

/** Render the rubble pile texture once. Without a renderer (tests) a flat fallback is used. */
export function bakeRubble(renderer: THREE.WebGLRenderer): void {
  if (baked) return;
  const scene = new THREE.Scene();
  const rng = makeRng(31337);
  scene.add(new THREE.HemisphereLight('#f2f0ea', '#8a857b', 2.0));
  const sun = new THREE.DirectionalLight('#fff4e0', 1.5);
  sun.position.set(-4, 10, -3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera as THREE.OrthographicCamera;
  sc.left = sc.bottom = -TILE; sc.right = sc.top = TILE; sc.near = 0.1; sc.far = 40;
  sun.shadow.bias = -0.001;
  scene.add(sun, sun.target);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(TILE * 3, TILE * 3).rotateX(-Math.PI / 2), new THREE.MeshToonMaterial({ color: '#b7b1a6', gradientMap: ENV_RAMP }));
  ground.receiveShadow = true;
  scene.add(ground);
  // Broken wall pieces in a few greys, dark window fragments and rebar, scattered in a heap.
  const box = new THREE.BoxGeometry(1, 1, 1);
  const shades = ['#e8e4dc', '#d6d1c7', '#c3beb4', '#aea99f', '#f2efe8'];
  const mats = shades.map((c) => new THREE.MeshToonMaterial({ color: c, gradientMap: ENV_RAMP }));
  const dark = new THREE.MeshToonMaterial({ color: '#5f6668', gradientMap: ENV_RAMP });
  const rebar = new THREE.MeshToonMaterial({ color: '#4a4440', gradientMap: ENV_RAMP });
  const pieces: { m: THREE.Material; s: [number, number, number]; p: [number, number, number]; r: [number, number, number] }[] = [];
  for (let i = 0; i < 260; i++) {
    const big = rng() < 0.18;
    const sx = big ? 1.2 + rng() * 1.4 : 0.25 + rng() * 0.8, sz = big ? 0.9 + rng() * 1.2 : 0.25 + rng() * 0.7, sy = big ? 0.3 + rng() * 0.3 : 0.15 + rng() * 0.4;
    const m = rng() < 0.08 ? dark : mats[Math.floor(rng() * mats.length)];
    pieces.push({ m, s: [sx, sy, sz], p: [rng() * TILE, rng() * 0.9, rng() * TILE], r: [(rng() - 0.5) * 1.4, rng() * 6.28, (rng() - 0.5) * 1.4] });
  }
  for (let i = 0; i < 26; i++) pieces.push({ m: rebar, s: [1.4 + rng() * 1.6, 0.06, 0.06], p: [rng() * TILE, 0.3 + rng() * 0.6, rng() * TILE], r: [0, rng() * 6.28, (rng() - 0.5) * 0.6] });
  // Each piece is drawn in the tile and in the copies around it, so the bake wraps without seams.
  for (const pc of pieces) for (const ox of [-TILE, 0, TILE]) for (const oz of [-TILE, 0, TILE]) {
    const m = new THREE.Mesh(box, pc.m);
    m.scale.set(...pc.s);
    m.position.set(pc.p[0] + ox - TILE / 2, pc.p[1] + pc.s[1] / 2, pc.p[2] + oz - TILE / 2);
    m.rotation.set(...pc.r);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
  }
  const cam = new THREE.OrthographicCamera(-TILE / 2, TILE / 2, TILE / 2, -TILE / 2, 0.1, 50);
  cam.position.set(0, 20, 0);
  cam.up.set(0, 0, -1);
  cam.lookAt(0, 0, 0);
  const rt = new THREE.WebGLRenderTarget(BAKE_PX, BAKE_PX, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  rt.texture.wrapS = rt.texture.wrapT = THREE.RepeatWrapping;
  rt.texture.anisotropy = 4;
  const prevColor = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
  renderer.setRenderTarget(rt);
  renderer.setClearColor('#b7b1a6', 1);
  renderer.clear();
  renderer.render(scene, cam);
  renderer.setRenderTarget(null);
  renderer.setClearColor(prevColor, prevAlpha);
  box.dispose(); ground.geometry.dispose();
  (ground.material as THREE.Material).dispose();
  for (const m of [...mats, dark, rebar]) m.dispose();
  sun.shadow.map?.dispose();
  baked = rt.texture;
}

function fallback(): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#c9c3b8'; c.fillRect(0, 0, 64, 64);
  const rng = makeRng(5);
  for (let i = 0; i < 60; i++) { c.fillStyle = rng() < 0.5 ? '#9e988d' : '#e2ddd3'; c.fillRect(rng() * 64, rng() * 64, 2 + rng() * 6, 2 + rng() * 5); }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Distance inside a rect (0 at the edge, negative outside). */
function inside(r: Rect, x: number, z: number): number {
  return Math.min(x - r.x0, r.x1 - x, z - r.y0, r.y1 - z);
}

interface Heap { pos: number[]; col: number[]; uv: number[]; start: number[]; idx: number[] }

export class RubbleView {
  readonly mesh: THREE.Mesh;
  private readonly mat: THREE.MeshToonMaterial;
  private readonly uTime = { value: 0 };
  private heaps = new Map<number, Heap>();
  private dirty = false;
  private readonly tex: THREE.Texture;

  constructor() {
    this.tex = baked ?? fallback();
    this.mat = new THREE.MeshToonMaterial({ map: this.tex, vertexColors: true, gradientMap: ENV_RAMP });
    this.mat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = this.uTime;
      // Soften the bake's contrast so heaps read as one mass from the play camera, not as noise.
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'vec4 rubTex = texture2D( map, vMapUv );\ndiffuseColor *= mix( vec4( 0.8 ), rubTex, 0.55 );');
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aStart;\nuniform float uTime;')
        // Heaps rise out of the ground over 1.2 s, starting a moment after the collapse begins.
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat grow = smoothstep(0.0, 1.0, clamp((uTime - aStart - 0.5) / 1.2, 0.0, 1.0));\ntransformed.y = mix(-0.25, transformed.y, grow);');
    };
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Add (or replace) the heap of building `id` over its footprint and spill. `at` is the collapse
   *  time on this view's clock; pass -Infinity for a heap that is already settled. */
  add(id: number, b: Rect & { h: number }, spill: Rect, tint: THREE.Color, at: number) {
    const rng = makeRng(id * 7919 + 17);
    const pad = 0.5;
    const R = { x0: Math.min(b.x0, spill.x0) - pad, y0: Math.min(b.y0, spill.y0) - pad, x1: Math.max(b.x1, spill.x1) + pad, y1: Math.max(b.y1, spill.y1) + pad };
    const nx = Math.min(30, Math.max(4, Math.ceil((R.x1 - R.x0) / 1.3))), nz = Math.min(30, Math.max(4, Math.ceil((R.y1 - R.y0) / 1.3)));
    const hf = Math.min(3.2, Math.max(0.9, b.h * 0.14)), hs = hf * 0.5;
    const half = Math.min(b.x1 - b.x0, b.y1 - b.y0) / 2;
    const ph = [rng() * 6.28, rng() * 6.28, rng() * 6.28];
    const heap: Heap = { pos: [], col: [], uv: [], start: [], idx: [] };
    const solid: boolean[] = [];
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const x = R.x0 + ((R.x1 - R.x0) * i) / nx, z = R.y0 + ((R.y1 - R.y0) * j) / nz;
        const dF = inside(b, x, z), dS = inside(spill, x, z);
        let y = 0;
        if (dF > -pad) y = Math.max(y, hf * Math.pow(Math.min(1, Math.max(0, dF + pad) / (half + pad)), 0.6));
        if (dS > -pad) y = Math.max(y, hs * Math.min(1, Math.max(0, dS + pad) / 2.2));
        const lump = Math.sin(x * 0.9 + ph[0]) * Math.sin(z * 0.8 + ph[1]) * 0.5 + Math.sin((x + z) * 1.7 + ph[2]) * 0.25;
        if (y > 0) y = Math.max(0.05, y + lump * Math.min(0.5, y * 0.35));
        solid.push(dF > -pad || dS > -pad);
        heap.pos.push(x, y + 0.03, z);
        heap.uv.push(x / TILE, -z / TILE);
        const k = 0.82 + 0.18 * Math.min(1, y / hf);
        heap.col.push(tint.r * k, tint.g * k, tint.b * k);
        heap.start.push(at);
      }
    }
    const row = nx + 1;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * row + i, b2 = a + 1, c = a + row, d = c + 1;
      // Only cells over the blocking area: what you see is what blocks you.
      if (!(solid[a] || solid[b2] || solid[c] || solid[d])) continue;
      heap.idx.push(a, c, b2, b2, c, d);
    }
    this.heaps.set(id, heap);
    this.dirty = true;
  }

  clear() { this.heaps.clear(); this.dirty = true; }

  update(dt: number) {
    this.uTime.value += dt;
    if (!this.dirty) return;
    this.dirty = false;
    const pos: number[] = [], col: number[] = [], uv: number[] = [], start: number[] = [], idx: number[] = [];
    for (const h of this.heaps.values()) {
      const base = pos.length / 3;
      pos.push(...h.pos); col.push(...h.col); uv.push(...h.uv);
      start.push(...h.start.map((s) => (s === -Infinity ? -100 : s)));
      for (const i of h.idx) idx.push(base + i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aStart', new THREE.Float32BufferAttribute(start, 1));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.mesh.geometry.dispose();
    this.mesh.geometry = g;
    this.mesh.visible = idx.length > 0;
  }

  /** Clock the heaps rise against (seconds since this view was made). */
  get time(): number { return this.uTime.value; }

  dispose() {
    this.mesh.geometry.dispose();
    this.mat.dispose();
    if (this.tex !== baked) this.tex.dispose();
  }
}
