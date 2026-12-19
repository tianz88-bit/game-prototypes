// The battlefield keeps its mess for the whole round (Defilade study, 19 Dec 2026): craters, scorch,
// tank tracks and the dust a collapse leaves are painted into one texture laid over the whole map,
// and every ground material multiplies its colour by it (see marksHook). Stamps are drawn on the GPU
// into that texture in one batched draw on the frames that add any, so the cost does not grow with
// the number of marks and nothing is ever recycled. Cleared at each round.
import * as THREE from 'three';

/** Stamp shapes, cells of one small atlas drawn once in code. */
export type MarkKind = 'crater' | 'scorch' | 'tread' | 'tyre' | 'dust';
const CELLS: MarkKind[] = ['crater', 'scorch', 'tread', 'tyre', 'dust'];
const CELL = 128;
/** Most stamps drawn in one frame; any extra wait for the next. */
const MAX_STAMPS = 512;
/** Texture density (pixels per metre) on High; Low uses half. */
const PX_PER_M = 5.4;
/** Shortest gap between paints of the marks texture (ms). */
const FLUSH_MS = 250;

/** Shared by every ground material (marksHook). */
export const MARKS = {
  uMarks: { value: null as THREE.Texture | null },
  /** Map width and height in metres (texture covers 0..w, 0..h). */
  uMarkSize: { value: new THREE.Vector2(1, 1) },
  uMarkOn: { value: 0 },
};

/**
 * Shader hook for a ground or world material: its colour is multiplied by the marks texture on
 * upward faces near the ground (roofs and walls stay clean). Chains after `prev`.
 */
export function marksHook(prev?: (sh: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => void) {
  return (sh: THREE.WebGLProgramParametersWithUniforms, r: THREE.WebGLRenderer) => {
    prev?.(sh, r);
    Object.assign(sh.uniforms, MARKS);
    sh.vertexShader = 'varying vec4 vMarkW;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      {
        mat4 mm = modelMatrix;
        #ifdef USE_INSTANCING
          mm = mm * instanceMatrix;
        #endif
        vec4 wp = mm * vec4(transformed, 1.0);
        vMarkW = vec4(wp.xyz, normalize(mat3(mm) * objectNormal).y);
      }`);
    sh.fragmentShader = 'uniform sampler2D uMarks; uniform vec2 uMarkSize; uniform float uMarkOn; varying vec4 vMarkW;\n'
      + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
      if (uMarkOn > 0.5 && vMarkW.y < 0.8) {
        vec2 muv = vMarkW.xz / uMarkSize;
        if (muv.x > 0.0 && muv.x < 1.0 && muv.y > 0.0 && muv.y < 1.0) {
          vec3 mk = texture2D(uMarks, muv).rgb * 2.0; // stored at half, so a mark can lighten too
          diffuseColor.rgb *= mix(vec3(1.0), mk, smoothstep(0.55, 0.85, vMarkW.w));
        }
      }`);
  };
}

/** Program cache suffix for materials that use marksHook. */
export const MARKS_KEY = 'marks';

function atlas(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = CELL * CELLS.length; cv.height = CELL;
  const c = cv.getContext('2d')!;
  // Seeded so every client paints the same shapes.
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const h = CELL / 2;
  CELLS.forEach((kind, i) => {
    c.save();
    c.translate(i * CELL + h, h);
    if (kind === 'crater') {
      // Ejecta: dark earth thrown out in uneven rays and clods, then the pit with a lighter rim.
      for (let k = 0; k < 26; k++) {
        const a = rnd() * Math.PI * 2, r0 = h * 0.35, r1 = h * (0.6 + rnd() * 0.38), w = 2 + rnd() * 6;
        c.strokeStyle = `rgba(255,255,255,${0.35 + rnd() * 0.4})`;
        c.lineWidth = w; c.lineCap = 'round';
        c.beginPath(); c.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); c.lineTo(Math.cos(a) * r1, Math.sin(a) * r1); c.stroke();
      }
      for (let k = 0; k < 40; k++) {
        const a = rnd() * Math.PI * 2, r = h * (0.4 + rnd() * 0.55);
        c.fillStyle = `rgba(255,255,255,${0.4 + rnd() * 0.5})`;
        c.beginPath(); c.arc(Math.cos(a) * r, Math.sin(a) * r, 1 + rnd() * 3.5, 0, Math.PI * 2); c.fill();
      }
      const g = c.createRadialGradient(0, 0, 0, 0, 0, h * 0.46);
      g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.7, 'rgba(255,255,255,0.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.beginPath(); c.arc(0, 0, h * 0.46, 0, Math.PI * 2); c.fill();
    } else if (kind === 'scorch' || kind === 'dust') {
      // A soft, ragged blob.
      for (let k = 0; k < (kind === 'dust' ? 18 : 12); k++) {
        const a = rnd() * Math.PI * 2, r = h * rnd() * 0.45, rr = h * (0.25 + rnd() * 0.3);
        const g = c.createRadialGradient(Math.cos(a) * r, Math.sin(a) * r, 0, Math.cos(a) * r, Math.sin(a) * r, rr);
        g.addColorStop(0, `rgba(255,255,255,${kind === 'dust' ? 0.35 : 0.5})`); g.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = g; c.beginPath(); c.arc(Math.cos(a) * r, Math.sin(a) * r, rr, 0, Math.PI * 2); c.fill();
      }
    } else {
      // Two parallel belts (x along the drive direction): tread bars for tracks, a smooth band for
      // tyres. Each stamp fades in and out along x and is laid every half its length, so the
      // overlapping stamps add up to an even track instead of dashes.
      for (const side of [-1, 1]) {
        const y = side * h * 0.62;
        if (kind === 'tread') {
          c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(-h, y - h * 0.26, CELL, h * 0.52);
          for (let x = -h; x < h; x += 16) { c.fillStyle = 'rgba(255,255,255,1)'; c.fillRect(x, y - h * 0.26, 7, h * 0.52); }
        } else {
          c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(-h, y - h * 0.13, CELL, h * 0.26);
        }
      }
      // destination-in clears everything outside what it draws, so clip it to this cell.
      c.beginPath(); c.rect(-h, -h, CELL, CELL); c.clip();
      c.globalCompositeOperation = 'destination-in';
      const g = c.createLinearGradient(-h, 0, h, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(-h, -h, CELL, CELL);
    }
    c.restore();
  });
  const t = new THREE.CanvasTexture(cv);
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}

const STAMP_VS = `
attribute vec4 aCell; attribute vec4 aTint;
varying vec2 vUv; varying vec4 vTint;
void main(){
  vUv = vec2(mix(aCell.x, aCell.z, uv.x), uv.y);
  vTint = aTint;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}`;
const STAMP_FS = `
uniform sampler2D uAtlas;
varying vec2 vUv; varying vec4 vTint;
void main(){
  float a = texture2D(uAtlas, vUv).a * vTint.a;
  if (a < 0.004) discard;
  gl_FragColor = vec4(vTint.rgb, a);
}`;

export class GroundMarks {
  private target: THREE.WebGLRenderTarget | null = null;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  private readonly stamps: THREE.InstancedMesh;
  private readonly aCell: THREE.InstancedBufferAttribute;
  private readonly aTint: THREE.InstancedBufferAttribute;
  private queue: { x: number; y: number; ang: number; sx: number; sy: number; cell: number; r: number; g: number; b: number; a: number }[] = [];
  private w = 1;
  private h = 1;
  private high = true;
  private needsClear = false;
  private lastFlush = -1e9;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly z = new THREE.Vector3(0, 0, 1);
  private readonly c = new THREE.Color();

  constructor() {
    const geo = new THREE.PlaneGeometry(1, 1);
    this.aCell = new THREE.InstancedBufferAttribute(new Float32Array(MAX_STAMPS * 4), 4);
    this.aTint = new THREE.InstancedBufferAttribute(new Float32Array(MAX_STAMPS * 4), 4);
    this.aCell.setUsage(THREE.DynamicDrawUsage); this.aTint.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCell', this.aCell); geo.setAttribute('aTint', this.aTint);
    const mat = new THREE.ShaderMaterial({
      vertexShader: STAMP_VS, fragmentShader: STAMP_FS, uniforms: { uAtlas: { value: atlas() } },
      transparent: true, depthTest: false, depthWrite: false,
      // Colour blends toward the stamp's tint; alpha is left as it was (the texture is read as RGB).
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    });
    this.stamps = new THREE.InstancedMesh(geo, mat, MAX_STAMPS);
    this.stamps.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.stamps.frustumCulled = false;
    this.stamps.count = 0;
    this.scene.add(this.stamps);
  }

  /** A new round's map: size the texture to it (density by graphics quality) and clear it. */
  setMap(w: number, h: number, high: boolean) {
    this.w = w; this.h = h; this.high = high;
    const k = Math.min(PX_PER_M, 2048 / w, 2048 / h) * (high ? 1 : 0.5);
    const pw = Math.ceil(w * k), ph = Math.ceil(h * k);
    if (!this.target || this.target.width !== pw || this.target.height !== ph) {
      this.target?.dispose();
      this.target = new THREE.WebGLRenderTarget(pw, ph, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    }
    this.cam.left = 0; this.cam.right = w; this.cam.top = h; this.cam.bottom = 0;
    this.cam.updateProjectionMatrix();
    MARKS.uMarks.value = this.target.texture;
    MARKS.uMarkSize.value.set(w, h);
    MARKS.uMarkOn.value = 1;
    this.queue = [];
    this.needsClear = true;
  }

  /** A quality change keeps the round's marks: the texture keeps its size until the next map. */
  setQuality(high: boolean) { this.high = high; }

  /**
   * Queue a stamp at sim (x, y). `ang` turns it (radians, sim heading), `len` and `wid` its size in
   * metres along and across, `col` what the ground colour is multiplied toward (a colour to darken
   * and tint, or linear factors up to 2 to lighten, e.g. settled dust), `a` how far.
   */
  stamp(kind: MarkKind, x: number, y: number, ang: number, len: number, wid: number, col: THREE.ColorRepresentation | [number, number, number], a: number) {
    if (!this.target || x < -len || y < -len || x > this.w + len || y > this.h + len) return;
    if (this.queue.length >= MAX_STAMPS * 2) this.queue.shift();
    if (Array.isArray(col)) this.c.setRGB(col[0], col[1], col[2], THREE.LinearSRGBColorSpace);
    else this.c.set(col);
    this.queue.push({ x, y, ang, sx: len, sy: wid, cell: CELLS.indexOf(kind), r: this.c.r / 2, g: this.c.g / 2, b: this.c.b / 2, a });
  }

  /** Draw the waiting stamps into the texture (one draw), before the frame is rendered; at most
   *  every FLUSH_MS. */
  flush(renderer: THREE.WebGLRenderer) {
    if (!this.target) return;
    if (!this.needsClear && this.queue.length === 0) return;
    // Painting switches to a map-sized texture, which phone GPUs pay for in memory traffic: batch
    // stamps and paint at most a few times a second (marks appear under the blast's smoke anyway).
    const now = performance.now();
    if (!this.needsClear && now - this.lastFlush < FLUSH_MS && this.queue.length < MAX_STAMPS) return;
    this.lastFlush = now;
    const prevTarget = renderer.getRenderTarget(), prevAuto = renderer.autoClear;
    const prevCol = renderer.getClearColor(new THREE.Color()), prevAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.target);
    if (this.needsClear) {
      renderer.setClearColor(this.c.setRGB(0.5, 0.5, 0.5, THREE.LinearSRGBColorSpace), 1);
      renderer.clear(true, false, false);
      renderer.setClearColor(prevCol, prevAlpha);
      this.needsClear = false;
    }
    const n = Math.min(this.queue.length, MAX_STAMPS);
    if (n > 0) {
      const cells = this.aCell.array as Float32Array, tints = this.aTint.array as Float32Array;
      for (let i = 0; i < n; i++) {
        const st = this.queue[i];
        // Stamp space: x is sim x, y is sim y (texture v), so the ground shader reads (x, z) / size.
        this.m.compose(this.v.set(st.x, st.y, 0), this.q.setFromAxisAngle(this.z, st.ang), this.s.set(st.sx, st.sy, 1));
        this.stamps.setMatrixAt(i, this.m);
        cells[i * 4] = st.cell / CELLS.length; cells[i * 4 + 2] = (st.cell + 1) / CELLS.length;
        tints[i * 4] = st.r; tints[i * 4 + 1] = st.g; tints[i * 4 + 2] = st.b; tints[i * 4 + 3] = st.a;
      }
      this.queue.splice(0, n);
      this.stamps.count = n;
      this.stamps.instanceMatrix.needsUpdate = true;
      this.aCell.needsUpdate = true; this.aTint.needsUpdate = true;
      renderer.autoClear = false;
      renderer.render(this.scene, this.cam);
      renderer.autoClear = prevAuto;
    }
    renderer.setRenderTarget(prevTarget);
  }

  /** Compile the stamp shader up front (WarScene.prewarm). */
  prewarm(renderer: THREE.WebGLRenderer) {
    if (!this.target) return;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.compile(this.scene, this.cam);
    renderer.setRenderTarget(prev);
  }

  /** Test hook: stamps waiting to be drawn. */
  get pending() { return this.queue.length; }
}
