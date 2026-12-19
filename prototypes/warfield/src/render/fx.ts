// Effects, batched for a busy battlefield: every smoke / fire / dust puff is one instance of a
// single InstancedMesh (Chimera Reels' dissolving toon puffs, made instanced), muzzle flashes are
// another, blast shockwave rings and thrown dirt jets one each. Cannon impact cards and flying chips
// have their own batches. Craters and scorch are painted into the ground (groundMarks.ts).
import * as THREE from 'three';

import { TUNE } from '../../sim/tune';
import type { GroundMarks } from './groundMarks';
import { ShellImpacts } from './shellImpacts';

const NOISE = `
float hash3(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
  return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x), mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x), mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y), f.z); }`;

const PUFF_VS = `
attribute vec3 aCol; attribute vec3 aP;
varying vec3 vN; varying vec3 vO; varying vec3 vCol; varying vec3 vP;
void main(){
  mat4 m = modelMatrix * instanceMatrix;
  vO = position; vCol = aCol; vP = aP;
  vN = normalize(mat3(m) * normal);
  gl_Position = projectionMatrix * viewMatrix * m * vec4(position, 1.0);
}`;
const PUFF_FS = `
uniform vec3 uKey; uniform vec3 uHot;
varying vec3 vN; varying vec3 vO; varying vec3 vCol; varying vec3 vP;
${NOISE}
void main(){
  float n = vnoise(vO * 2.6 + vP.z) * 0.7 + vnoise(vO * 6.0 + vP.z) * 0.3;
  if (n < vP.x) discard;
  vec3 N = normalize(vN);
  float nl = dot(N, uKey);
  vec3 col = mix(vCol * 0.62, vCol, smoothstep(0.0, 0.08, nl));
  col = mix(vCol * 0.45, col, smoothstep(-0.45, -0.38, nl));
  col = mix(col, uHot, vP.y);
  col *= 1.0 - (1.0 - smoothstep(vP.x, vP.x + 0.06, n)) * step(0.01, vP.x) * 0.25;
  gl_FragColor = linearToOutputTexel(vec4(col, 1.0));
}`;

export interface PuffOpts {
  col: THREE.ColorRepresentation;
  life: number;
  s0: number;
  s1: number;
  heightScale?: number;
  heat?: number;
  drag?: number;
  rise?: number;
}

const MAX_PUFFS = 900;
const FLASH_END = new THREE.Color('#ff9b3b');
interface Streak {
  direction: THREE.Vector3;
  rotation: THREE.Quaternion;
  length: number;
  travel: number;
  life: number;
}
const X_AXIS = new THREE.Vector3(1, 0, 0);
const rand = THREE.MathUtils.randFloat;
const MAX_FLASH = 64;
const MAX_RINGS = 24;
const MAX_JETS = 120;
/** Thrown earth: dark at the core of the spray, lighter dust at its tips. */
const JET_COLS = ['#3f362d', '#55493c', '#6b5e4e'];
interface Ring { x: number; z: number; r: number; age: number; life: number }
interface Jet { x: number; y: number; z: number; dx: number; dy: number; dz: number; len: number; wid: number; age: number; life: number; col: number }

export class Fx {
  readonly shellImpacts = new ShellImpacts();
  readonly group = new THREE.Group();
  private readonly puffs: THREE.InstancedMesh;
  private readonly aCol: THREE.InstancedBufferAttribute;
  private readonly aP: THREE.InstancedBufferAttribute;
  // Struct of arrays for live puffs.
  private n = 0;
  private px = new Float32Array(MAX_PUFFS); private py = new Float32Array(MAX_PUFFS); private pz = new Float32Array(MAX_PUFFS);
  private vx = new Float32Array(MAX_PUFFS); private vy = new Float32Array(MAX_PUFFS); private vz = new Float32Array(MAX_PUFFS);
  private age = new Float32Array(MAX_PUFFS); private life = new Float32Array(MAX_PUFFS);
  private s0 = new Float32Array(MAX_PUFFS); private s1 = new Float32Array(MAX_PUFFS);
  private heat = new Float32Array(MAX_PUFFS); private drag = new Float32Array(MAX_PUFFS); private rise = new Float32Array(MAX_PUFFS);
  private heightScale = new Float32Array(MAX_PUFFS);
  private seed = new Float32Array(MAX_PUFFS);
  private cr = new Float32Array(MAX_PUFFS); private cg = new Float32Array(MAX_PUFFS); private cb = new Float32Array(MAX_PUFFS);
  /** Fraction of the puff budget in use, scaled down on low quality. */
  budget = 1;

  private readonly flashes: THREE.InstancedMesh;
  private flashList: { x: number; y: number; z: number; age: number; size: number; col: THREE.Color; streak?: Streak }[] = [];
  private readonly rings: THREE.InstancedMesh;
  private ringList: Ring[] = [];
  private readonly jets: THREE.InstancedMesh;
  private jetList: Jet[] = [];
  /** Where craters and scorch go (set by the scene). */
  marks: GroundMarks | null = null;

  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor(keyLight: THREE.Vector3) {
    const geo = new THREE.IcosahedronGeometry(1, 1);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS * 3), 3);
    this.aP = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PUFFS * 3), 3);
    this.aCol.setUsage(THREE.DynamicDrawUsage);
    this.aP.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aCol', this.aCol);
    geo.setAttribute('aP', this.aP);
    const mat = new THREE.ShaderMaterial({
      vertexShader: PUFF_VS, fragmentShader: PUFF_FS,
      uniforms: { uKey: { value: keyLight.clone().normalize() }, uHot: { value: new THREE.Color('#ffd25a') } },
    });
    this.puffs = new THREE.InstancedMesh(geo, mat, MAX_PUFFS);
    this.puffs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.puffs.frustumCulled = false;
    this.puffs.count = 0;

    this.flashes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), MAX_FLASH);
    this.flashes.frustumCulled = false;
    this.flashes.count = 0;

    // Shockwave: a pale ring of kicked-up dust racing out over the ground, fading as it goes.
    // The instance colour's red channel is the ring's fade (an opacity per instance).
    const ringMat = new THREE.MeshBasicMaterial({ color: '#efe6d2', transparent: true, opacity: 0.55, depthWrite: false });
    ringMat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        #ifdef USE_INSTANCING_COLOR
          diffuseColor = vec4(diffuse, opacity * vColor.r);
        #endif`);
    };
    this.rings = new THREE.InstancedMesh(new THREE.RingGeometry(0.82, 1, 40).rotateX(-Math.PI / 2), ringMat, MAX_RINGS);
    this.rings.frustumCulled = false;
    this.rings.count = 0;
    this.rings.visible = false;
    this.rings.renderOrder = 2;
    this.rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rings.setColorAt(0, this.c.setScalar(1));
    // Dirt jets: spindles of thrown earth, from the blast point (local 0) out to local x = 1.
    const jg = new THREE.OctahedronGeometry(0.5, 0).translate(0.5, 0, 0);
    this.jets = new THREE.InstancedMesh(jg, new THREE.MeshBasicMaterial({ color: '#ffffff' }), MAX_JETS);
    this.jets.frustumCulled = false;
    this.jets.count = 0;
    this.jets.visible = false;
    this.jets.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.jets.setColorAt(0, this.c.set(JET_COLS[0]));
    this.group.add(this.shellImpacts.group, this.rings, this.jets, this.puffs, this.flashes);
  }

  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, o: PuffOpts) {
    if (this.n >= MAX_PUFFS * this.budget) return;
    const i = this.n++;
    this.px[i] = x; this.py[i] = y; this.pz[i] = z;
    this.vx[i] = vx; this.vy[i] = vy; this.vz[i] = vz;
    this.age[i] = 0; this.life[i] = o.life; this.s0[i] = o.s0; this.s1[i] = o.s1;
    this.heat[i] = o.heat ?? 0; this.drag[i] = o.drag ?? 2; this.rise[i] = o.rise ?? 0.6;
    this.heightScale[i] = o.heightScale ?? 1;
    this.seed[i] = Math.random() * 50;
    this.c.set(o.col);
    this.cr[i] = this.c.r; this.cg[i] = this.c.g; this.cb[i] = this.c.b;
  }

  /** A ball of puffs thrown outward and up from a point. */
  burst(x: number, y: number, z: number, count: number, o: PuffOpts & { speed: number; up?: number }) {
    for (let k = 0; k < count; k++) {
      const a = Math.random() * Math.PI * 2;
      const sp = o.speed * (0.4 + Math.random() * 0.8);
      const up = (o.up ?? 0.6) * o.speed * Math.random();
      this.puff(x, y, z, Math.cos(a) * sp, up, Math.sin(a) * sp, {
        ...o, life: o.life * (0.75 + Math.random() * 0.5), s1: o.s1 * (0.8 + Math.random() * 0.5),
      });
    }
  }

  flash(x: number, y: number, z: number, size: number, col: THREE.ColorRepresentation = '#fff2a8') {
    if (this.flashList.length >= MAX_FLASH) this.flashList.shift();
    this.flashList.push({ x, y, z, age: 0, size, col: new THREE.Color(col) });
  }

  private streak(x: number, y: number, z: number, angle: number, lift: number,
    length: number, width: number, travel: number, life: number, color: THREE.ColorRepresentation) {
    const direction = new THREE.Vector3(Math.cos(angle), lift, Math.sin(angle)).normalize();
    const rotation = new THREE.Quaternion().setFromUnitVectors(X_AXIS, direction);
    if (this.flashList.length >= MAX_FLASH) this.flashList.shift();
    this.flashList.push({ x, y, z, age: 0, size: width, col: new THREE.Color(color),
      streak: { direction, rotation, length, travel, life } });
  }

  cannonMuzzle(x: number, y: number, z: number, dx: number, dz: number, size: number) {
    const axis = Math.atan2(dz, dx);
    this.streak(x, y, z, axis, 0.02, size * rand(1.9, 2.4), size * 0.46, 0, 0.095, '#fff9cd');
    for (const side of [-1, 1]) {
      const angle = axis + side * rand(0.32, 0.7);
      this.streak(x, y, z, angle, rand(0.04, 0.2), size * rand(0.85, 1.55),
        size * 0.23, 0.4, rand(0.055, 0.095), '#ffc56e');
      this.puff(x, y, z, Math.cos(angle) * 8, 1.2, Math.sin(angle) * 8,
        { col: '#d3c9b9', life: rand(0.23, 0.36), s0: 0.22, s1: rand(0.65, 1.05), drag: 4 });
    }
  }

  armorHit(x: number, y: number, z: number, angle: number) {
    this.flash(x, y, z, 2.4, '#fffcdf');
    // Two unequal blades make a readable angular contact star at phone scale.
    for (const side of [-1, 1]) {
      this.streak(x, y, z, angle + side * rand(0.52, 0.85), rand(0.2, 0.6),
        rand(1.65, 2.45), 0.38, 0.3, rand(0.10, 0.16), '#fff6c9');
    }
    const sparks = THREE.MathUtils.randInt(7, 10);
    for (let i = 0; i < sparks; i++) {
      this.streak(x, y, z, angle + rand(-1.18, 1.18), rand(0.12, 0.75),
        rand(0.85, 1.55), rand(0.16, 0.25), rand(3.3, 6.5), rand(0.18, 0.34), '#fff1b2');
    }
    this.puff(x, y, z, Math.cos(angle) * 1.3, 1.4, Math.sin(angle) * 1.3,
      { col: '#938b7e', life: 0.32, s0: 0.25, s1: 0.74, drag: 2 });
  }

  /** A blast mark that stays for the round: a scorched patch and, for a real blast, a crater with
   *  its splash of thrown earth (`r` the blast radius, metres). */
  scorchAt(x: number, z: number, r: number, crater = true) {
    if (!this.marks) return;
    const a = TUNE.fx.craterAlpha, ang = Math.random() * 6.28;
    this.marks.stamp('scorch', x, z, ang, r * 2.6, r * 2.6 * (0.8 + Math.random() * 0.35), '#2a2420', a * 0.55);
    if (crater) this.marks.stamp('crater', x, z, ang + 1.3, r * 2.1, r * 2.1 * (0.85 + Math.random() * 0.3), '#3a3128', a);
  }

  /**
   * The ground side of a blast at (x, z), `size` the blast size: a shockwave ring racing out and
   * dark jets of earth thrown up and out (Defilade study). Counts follow the effect budget.
   */
  groundBlast(x: number, z: number, size: number) {
    const T = TUNE.fx;
    if (T.shockwave > 0) {
      if (this.ringList.length >= MAX_RINGS) this.ringList.shift();
      this.ringList.push({ x, z, r: Math.max(3, size * 2.4) * T.shockwave, age: 0, life: 0.32 + size * 0.03 });
    }
    const n = Math.round((size >= 4 ? 9 : 5) * T.dirtJets * (0.5 + this.budget * 0.5));
    const a0 = Math.random() * 6.28;
    for (let k = 0; k < n; k++) {
      if (this.jetList.length >= MAX_JETS) this.jetList.shift();
      const a = a0 + (k / n) * 6.28 + rand(-0.25, 0.25), lift = rand(0.5, 1.5);
      const d = this.v.set(Math.cos(a), lift, Math.sin(a)).normalize();
      this.jetList.push({ x, y: 0.2, z, dx: d.x, dy: d.y, dz: d.z, len: size * rand(0.55, 1.05), wid: size * rand(0.09, 0.15),
        age: 0, life: rand(0.38, 0.6), col: k % JET_COLS.length });
    }
  }

  clear() {
    this.shellImpacts.clear();
    this.n = 0;
    this.flashList = [];
    this.ringList = [];
    this.jetList = [];
    this.rings.count = this.jets.count = 0;
    this.rings.visible = this.jets.visible = false;
  }

  get puffCount() { return this.n; }

  update(dt: number) {
    this.shellImpacts.update(dt);
    // Age, move and compact puffs, then write the live ones to the instance buffers.
    let w = 0;
    const col = this.aCol.array as Float32Array, prm = this.aP.array as Float32Array;
    const windX = TUNE.fx.windX, windZ = TUNE.fx.windY;
    for (let i = 0; i < this.n; i++) {
      const age = this.age[i] + dt;
      if (age >= this.life[i]) continue;
      const damp = Math.exp(-this.drag[i] * dt);
      const vx = this.vx[i] * damp, vz = this.vz[i] * damp, vy = this.vy[i] * damp + this.rise[i] * dt;
      if (w !== i) {
        this.heightScale[w] = this.heightScale[i];
        this.s0[w] = this.s0[i]; this.s1[w] = this.s1[i]; this.life[w] = this.life[i];
        this.heat[w] = this.heat[i]; this.drag[w] = this.drag[i]; this.rise[w] = this.rise[i]; this.seed[w] = this.seed[i];
        this.cr[w] = this.cr[i]; this.cg[w] = this.cg[i]; this.cb[w] = this.cb[i];
      }
      this.age[w] = age;
      this.vx[w] = vx; this.vy[w] = vy; this.vz[w] = vz;
      // A light wind leans rising smoke (not the puffs that fall, such as tread grit).
      const wind = this.rise[w] > 0 ? dt : 0;
      this.px[w] = this.px[i] + vx * dt + windX * wind; this.py[w] = Math.max(0.2, this.py[i] + vy * dt); this.pz[w] = this.pz[i] + vz * dt + windZ * wind;
      const t = age / this.life[w];
      const sc = this.s0[w] + (this.s1[w] - this.s0[w]) * (1 - Math.pow(1 - t, 3));
      this.m.makeScale(sc, sc * this.heightScale[w], sc).setPosition(this.px[w], this.py[w], this.pz[w]);
      this.puffs.setMatrixAt(w, this.m);
      col[w * 3] = this.cr[w]; col[w * 3 + 1] = this.cg[w]; col[w * 3 + 2] = this.cb[w];
      prm[w * 3] = Math.max(0, (t - 0.35) / 0.65) * 1.02;
      prm[w * 3 + 1] = this.heat[w] * Math.max(0, 1 - age / 0.2);
      prm[w * 3 + 2] = this.seed[w];
      w++;
    }
    this.n = w;
    this.puffs.count = w;
    this.puffs.instanceMatrix.needsUpdate = true;
    this.aCol.needsUpdate = true;
    this.aP.needsUpdate = true;

    let f = 0;
    this.flashList = this.flashList.filter((fl) => (fl.age += dt) < (fl.streak?.life ?? 0.12));
    for (const fl of this.flashList) {
      const t = fl.age / (fl.streak?.life ?? 0.12);
      if (fl.streak) {
        const { length, travel, direction, rotation } = fl.streak;
        const extent = length * (1 - t * t);
        this.v.set(fl.x, fl.y, fl.z).addScaledVector(direction, extent + travel * t * (2 - t));
        const width = fl.size * (1 - t);
        this.m.compose(this.v, rotation, this.s.set(extent, width, width));
      } else {
        const sc = (0.35 + t * 0.65) * fl.size * (1 - t * 0.5);
        this.m.compose(this.v.set(fl.x, fl.y, fl.z), this.q.setFromAxisAngle(this.s.set(0.3, 1, 0.2).normalize(), fl.age * 40 + fl.x), this.s.set(sc, sc, sc));
      }
      this.flashes.setMatrixAt(f, this.m);
      this.flashes.setColorAt(f, this.c.copy(fl.col).lerp(FLASH_END, t));
      f++;
    }
    this.flashes.count = f;
    this.flashes.instanceMatrix.needsUpdate = true;
    if (this.flashes.instanceColor) this.flashes.instanceColor.needsUpdate = true;

    if (this.ringList.length || this.rings.count) {
      this.ringList = this.ringList.filter((r) => (r.age += dt) < r.life);
      let k = 0;
      for (const r of this.ringList) {
        const t = r.age / r.life, e = 1 - (1 - t) * (1 - t);
        const sc = r.r * (0.15 + 0.85 * e);
        this.m.makeScale(sc, 1, sc).setPosition(r.x, 0.3, r.z);
        this.rings.setMatrixAt(k, this.m);
        this.rings.setColorAt(k, this.c.setScalar(1 - t));
        k++;
      }
      this.rings.count = k;
      this.rings.visible = k > 0;
      this.rings.instanceMatrix.needsUpdate = true;
      if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;
    }
    if (this.jetList.length || this.jets.count) {
      this.jetList = this.jetList.filter((j) => (j.age += dt) < j.life);
      let k = 0;
      for (const j of this.jetList) {
        const t = j.age / j.life;
        // Shoots out to full length in the first fifth, then flies on, droops and thins.
        const grow = Math.min(1, t / 0.2), fly = Math.max(0, t - 0.2);
        const len = j.len * grow * (1 - fly * 0.6);
        const drop = fly * fly * 9;
        this.v.set(j.dx, j.dy - drop * 0.25, j.dz).normalize();
        this.q.setFromUnitVectors(X_AXIS, this.v);
        const travel = j.len * fly * 1.4;
        this.m.compose(this.s.set(j.x + j.dx * travel, Math.max(0.15, j.y + j.dy * travel - drop * 0.6), j.z + j.dz * travel), this.q,
          this.v.set(Math.max(0.01, len), j.wid * (1 - t * 0.7), j.wid * (1 - t * 0.7)));
        this.jets.setMatrixAt(k, this.m);
        this.jets.setColorAt(k, this.c.set(JET_COLS[j.col]));
        k++;
      }
      this.jets.count = k;
      this.jets.visible = k > 0;
      this.jets.instanceMatrix.needsUpdate = true;
      if (this.jets.instanceColor) this.jets.instanceColor.needsUpdate = true;
    }
  }
}
