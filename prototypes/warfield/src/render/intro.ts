// Title intro (owner, 8-9 Dec 2026): on every load, Battlefield 4 style. The four vehicles (tank,
// APC, AA and heli) snap into frame in half a second and the shot freezes on a dynamic pose: the
// tank firing, the APC skidding on two wheels, the AA turning, the heli banking hard with rockets
// away, an explosion behind them, smoke, dust, debris and sparks hanging in the air. The WARFIELD
// logo lands on the freeze, holds, and the game fades in. The war already runs underneath; any tap,
// click or key skips straight to it (never blocks the player).
//
// Its own small scene and camera, drawn in place of the battlefield while it plays. The logo, the
// letterbox bars and the fades are drawn by the HUD (Hud.drawTitle) from `overlay()`. Timings live
// in tune.json `intro`. During the freeze the world creeps at FREEZE_CREEP of real time and the
// camera drifts, so the frame stays alive.
import * as THREE from 'three';
import { TUNE, type VehicleType } from '../../sim/tune';
import { vehicleModel } from './models';
import { outlineMat, toonMat, withBevel } from './toon';

const SKY_TOP = '#232b36', SKY_LOW = '#c98652', FOG = '#94765c';
/** World speed during the freeze frame (a share of real time). */
const FREEZE_CREEP = 0.025;

/** A posed vehicle: where it ends up (the freeze) and where it enters from. */
interface Pose {
  type: VehicleType;
  at: THREE.Vector3; from: THREE.Vector3;
  /** Yaw, pitch (nose up +), roll (right side up +) at the pose and at the start. */
  rot: [number, number, number]; rot0: [number, number, number];
  /** Turret yaw relative to the hull. */
  turret: number;
}
interface Runner extends Pose { pivot: THREE.Group; turretObj: THREE.Object3D; spin: THREE.Object3D | null; muzzle: THREE.Vector3 }
/** An effect sprite: grows in with the entry, then creeps outward during the freeze. */
interface Fx { s: THREE.Sprite; size: number; grow: number; vel: THREE.Vector3; spin: number; late: number }
interface Bit { m: THREE.Mesh; vel: THREE.Vector3; rv: THREE.Vector3 }

/** A soft cartoon puff: flat core, short soft edge (white, tinted per sprite). */
function puffTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 62);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.62, 'rgba(255,255,255,0.92)');
  r.addColorStop(0.82, 'rgba(255,255,255,0.35)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  // A shaded underside so clusters read as volumes.
  const sh = g.createLinearGradient(0, 30, 0, 120);
  sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(1, 'rgba(0,0,0,0.28)');
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = sh; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A bright glow with a four-point star, for fire, muzzle flash and sparks (additive). */
function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.8)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  for (const [w, h] of [[120, 6], [6, 120]]) { g.beginPath(); g.ellipse(64, 64, w / 2, h / 2, 0, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const ease = (p: number) => 1 - Math.pow(1 - p, 4); // fast in, hard stop

export class TitleIntro {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(44, 1, 0.3, 500);
  /** Real seconds since load. */
  private t = 0;
  /** World seconds (real time until the freeze, then creeping). */
  private w = 0;
  /** Real seconds since the fade to the game began (null until then). */
  private outT: number | null = null;
  private done = false;
  private readonly runners: Runner[] = [];
  private readonly fx: Fx[] = [];
  private readonly bits: Bit[] = [];
  private readonly bodyMat = withBevel(toonMat({ vertexColors: true }));
  private readonly lineMat = outlineMat('#121418', 0.06);
  private readonly puffTex = puffTexture();
  private readonly glowTex = glowTexture();
  private readonly owned: { dispose(): void }[] = [];
  private portrait = false;
  private rng = 7;

  constructor() {
    const sky = document.createElement('canvas');
    sky.width = 4; sky.height = 256;
    const g = sky.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, SKY_TOP); grad.addColorStop(0.6, '#77634f'); grad.addColorStop(1, SKY_LOW);
    g.fillStyle = grad; g.fillRect(0, 0, 4, 256);
    const skyTex = new THREE.CanvasTexture(sky);
    skyTex.colorSpace = THREE.SRGBColorSpace;
    this.owned.push(skyTex, this.puffTex, this.glowTex, this.bodyMat, this.lineMat);
    this.scene.background = skyTex;
    this.scene.fog = new THREE.Fog(FOG, 45, 200);
    this.scene.add(new THREE.HemisphereLight('#ffe0bd', '#40362e', 1.2));
    const sun = new THREE.DirectionalLight('#ffd3a0', 2.1);
    sun.position.set(-40, 30, 50);
    this.scene.add(sun);
    // The explosion behind lights the vehicles' backs orange.
    const fire = new THREE.PointLight('#ff8a3a', 900, 90, 1.6);
    fire.position.set(7, 6, -26);
    this.scene.add(fire);

    this.ground();
    this.backdrop();
    this.vehicles();
    this.effects();
  }

  private rnd() { return (this.rng = (this.rng * 16807) % 2147483647) / 2147483647; }
  private mat<M extends THREE.Material>(m: M): M { this.owned.push(m); return m; }
  private geo<G extends THREE.BufferGeometry>(g: G): G { this.owned.push(g); return g; }

  private ground() {
    const ground = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2)), this.mat(toonMat({ color: '#6b5e4c' })));
    ground.position.z = -200;
    const road = new THREE.Mesh(this.geo(new THREE.PlaneGeometry(18, 600).rotateX(-Math.PI / 2)), this.mat(toonMat({ color: '#4a4b4d' })));
    road.position.set(0, 0.02, -200);
    this.scene.add(ground, road);
    const paint = this.mat(toonMat({ color: '#d8d0b4' })), dash = this.geo(new THREE.PlaneGeometry(0.3, 4).rotateX(-Math.PI / 2));
    for (let z = 14; z > -300; z -= 9) { const d = new THREE.Mesh(dash, paint); d.position.set(0, 0.04, z); this.scene.add(d); }
    const kerbG = this.geo(new THREE.BoxGeometry(0.5, 0.25, 600)), kerbM = this.mat(toonMat({ color: '#8d877a' }));
    for (const s of [-1, 1]) { const k = new THREE.Mesh(kerbG, kerbM); k.position.set(s * 9.2, 0.12, -200); this.scene.add(k); }
    // Craters and scorch on the road.
    const scorch = this.mat(new THREE.MeshBasicMaterial({ color: '#1d1a17', transparent: true, opacity: 0.55, depthWrite: false }));
    const disc = this.geo(new THREE.CircleGeometry(1, 18).rotateX(-Math.PI / 2));
    for (const [x, z, r] of [[-4, -10, 2.6], [5, -18, 3.4], [1.5, -34, 4], [-7, -26, 2.2]]) {
      const m = new THREE.Mesh(disc, scorch); m.position.set(x, 0.05, z); m.scale.setScalar(r); this.scene.add(m);
    }
  }

  private backdrop() {
    const ruin = this.mat(toonMat({ color: '#46423f' })), box = this.geo(new THREE.BoxGeometry(1, 1, 1));
    for (let i = 0; i < 26; i++) {
      const s = i % 2 ? 1 : -1, w = 8 + this.rnd() * 14, h = 6 + this.rnd() * 26, d = 8 + this.rnd() * 10;
      const b = new THREE.Mesh(box, ruin);
      b.scale.set(w, h, d);
      b.position.set(s * (18 + this.rnd() * 50), h / 2, -45 - this.rnd() * 150);
      b.rotation.y = (this.rnd() - 0.5) * 0.3;
      this.scene.add(b);
    }
  }

  private vehicles() {
    const P = (type: VehicleType, at: [number, number, number], from: [number, number, number], rot: [number, number, number], rot0: [number, number, number], turret = 0): Pose =>
      ({ type, at: new THREE.Vector3(...at), from: new THREE.Vector3(...from), rot, rot0, turret });
    const toward = -Math.PI / 2; // model +X forward -> facing the camera (+Z)
    const poses = [
      // Tank: centre, angled toward camera-left, nose up from the recoil, turret swung to fire right.
      P('tank', [0.4, 0, 2.5], [1.5, 0, -26], [toward - 0.42, 0.06, -0.02], [toward - 0.1, 0, 0], 0.75),
      // APC: left, skidding round with its right side lifted.
      P('apc', [-6.2, 0.15, -5], [-16, 0, -22], [toward + 0.75, 0.02, 0.16], [toward + 0.2, 0, 0]),
      // AA: right and back, turning in, guns tracking the sky.
      P('aa', [6.6, 0, -9], [15, 0, -28], [toward - 0.85, 0.03, -0.05], [toward - 0.3, 0, 0], -0.5),
      // Heli: high left, banked hard and nose down, swooping in from the top right.
      P('heli', [-3, 10.5, -8], [12, 24, -36], [toward + 0.35, -0.24, -0.4], [toward - 0.2, -0.1, 0.2]),
    ];
    for (const p of poses) {
      const model = vehicleModel(p.type, 1, 0);
      const pivot = new THREE.Group();
      pivot.rotation.order = 'YXZ'; // yaw, then roll about the forward axis, then pitch
      const inner = new THREE.Group();
      inner.position.y = -model.lift; // the heli model is built at flight height; pivot on its body
      pivot.add(inner);
      const part = (geo: THREE.BufferGeometry, parent: THREE.Object3D) => {
        const m = new THREE.Mesh(geo, this.bodyMat);
        m.add(new THREE.Mesh(geo, this.lineMat));
        parent.add(m);
        return m;
      };
      part(model.hull, inner);
      const turretObj = new THREE.Group();
      turretObj.position.y = model.turretY;
      turretObj.rotation.y = p.turret;
      inner.add(turretObj);
      part(model.turret, turretObj);
      let spin: THREE.Object3D | null = null;
      if (model.spin) { spin = part(model.spin, inner); spin.position.set(...model.spinAt); }
      this.scene.add(pivot);
      this.runners.push({ ...p, pivot, turretObj, spin, muzzle: new THREE.Vector3(model.muzzle[0], model.muzzle[1], 0) });
    }
    this.pose(1);
  }

  /** Places every vehicle at entry progress `e` (0 start, 1 the freeze pose). */
  private pose(e: number) {
    for (const r of this.runners) {
      r.pivot.position.lerpVectors(r.from, r.at, e);
      r.pivot.rotation.set(
        r.rot0[2] + (r.rot[2] - r.rot0[2]) * e, // x: roll
        r.rot0[0] + (r.rot[0] - r.rot0[0]) * e, // y: yaw
        r.rot0[1] + (r.rot[1] - r.rot0[1]) * e, // z: pitch
      );
    }
    this.scene.updateMatrixWorld();
  }

  private sprite(color: THREE.ColorRepresentation, at: THREE.Vector3, size: number, o: { glow?: boolean; opacity?: number; grow?: number; vel?: THREE.Vector3; late?: number } = {}) {
    const m = this.mat(new THREE.SpriteMaterial({
      map: o.glow ? this.glowTex : this.puffTex, color, transparent: true, opacity: o.opacity ?? 0.9, depthWrite: false,
      blending: o.glow ? THREE.AdditiveBlending : THREE.NormalBlending, fog: !o.glow,
    }));
    m.rotation = this.rnd() * Math.PI * 2;
    const s = new THREE.Sprite(m);
    s.position.copy(at);
    s.scale.setScalar(size);
    this.scene.add(s);
    this.fx.push({ s, size, grow: o.grow ?? 0.15, vel: o.vel ?? new THREE.Vector3(), spin: (this.rnd() - 0.5) * 0.4, late: o.late ?? 0 });
  }

  /** Smoke, fire, dust, debris, sparks, the muzzle blast and rocket trails, placed for the freeze. */
  private effects() {
    const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const R = () => this.rnd() - 0.5;
    // The explosion behind the group: fireball, rolling dark smoke above it, embers.
    const boom = v(7, 3, -26);
    for (let i = 0; i < 6; i++) this.sprite(i < 2 ? '#fff1b0' : '#ff8a2a', boom.clone().add(v(R() * 4, R() * 3 + 1, R() * 2)), 6 + this.rnd() * 6, { glow: true, opacity: 0.85 });
    for (let i = 0; i < 14; i++) this.sprite(i % 3 ? '#3b3532' : '#5a4e46', boom.clone().add(v(R() * 9, 4 + this.rnd() * 12, R() * 5 - 2)), 6 + this.rnd() * 7, { opacity: 0.92, vel: v(R(), 1.2, 0) });
    // Battlefield smoke columns far behind.
    for (const [x, z] of [[-30, -110], [40, -140], [-12, -170]]) for (let k = 0; k < 8; k++)
      this.sprite('#4a4440', v(x + k * 1.8 + R() * 2, 5 + k * 5, z), 7 + k * 1.6, { opacity: 0.7 });
    // Dust kicked up by the ground vehicles: a fan behind and beside the tracks.
    const dust = (r: Runner, n: number, spread: number) => {
      const back = v(-1, 0, 0).applyEuler(r.pivot.rotation).normalize();
      for (let i = 0; i < n; i++) {
        const d = 2 + this.rnd() * 5;
        const p = r.at.clone().addScaledVector(back, d).add(v(R() * spread, 0.6 + this.rnd() * 1.8, R() * spread));
        this.sprite(i % 2 ? '#a88d6c' : '#c2a782', p, 1.6 + this.rnd() * 2.6, { opacity: 0.82, vel: v(R() * 2, 0.8, R() * 2) });
      }
    };
    dust(this.runners[0], 14, 3.5);
    dust(this.runners[1], 12, 3);
    dust(this.runners[2], 9, 3);
    // The tank's shot: muzzle flash, blast smoke along the barrel, and a tracer streaking out.
    const tank = this.runners[0];
    const muzzle = tank.turretObj.localToWorld(tank.muzzle.clone());
    const dir = tank.turretObj.localToWorld(tank.muzzle.clone().add(v(1, 0, 0))).sub(muzzle).normalize();
    this.sprite('#fff6c8', muzzle.clone().addScaledVector(dir, 0.7), 2.6, { glow: true, opacity: 1, late: 0.8 });
    this.sprite('#ffb54a', muzzle.clone().addScaledVector(dir, 1.8), 1.8, { glow: true, opacity: 0.85, late: 0.8 });
    for (let i = 0; i < 8; i++) this.sprite('#d8d2c8', muzzle.clone().addScaledVector(dir, 1 + i * 0.7).add(v(R(), R() * 0.8, R())), 1.2 + i * 0.25, { opacity: 0.8, late: 0.75, vel: dir.clone().multiplyScalar(3) });
    const tracer = new THREE.Mesh(this.geo(new THREE.CylinderGeometry(0.06, 0.06, 9, 6).rotateZ(Math.PI / 2)), this.mat(new THREE.MeshBasicMaterial({ color: '#ffe08a', fog: false })));
    tracer.position.copy(muzzle).addScaledVector(dir, 9);
    tracer.quaternion.setFromUnitVectors(v(1, 0, 0), dir);
    this.scene.add(tracer);
    this.bits.push({ m: tracer, vel: dir.clone().multiplyScalar(120), rv: v(0, 0, 0) });
    // Heli rockets away: two white trails ending in a bright motor.
    const heli = this.runners[3];
    const fwd = v(1, 0, 0).applyEuler(heli.pivot.rotation).normalize();
    for (const side of [-1, 1]) {
      const start = heli.at.clone().add(v(0, -0.8, 0)).addScaledVector(v(0, 0, 1).applyEuler(heli.pivot.rotation), side * 1.6);
      for (let i = 0; i < 10; i++) this.sprite('#ecebe6', start.clone().addScaledVector(fwd, 1 + i * 1.3).add(v(R() * 0.3, R() * 0.3, R() * 0.3)), 0.7 + i * 0.12, { opacity: 0.85 - i * 0.05 });
      this.sprite('#ffd07a', start.clone().addScaledVector(fwd, 14.5), 1.6, { glow: true, opacity: 1 });
    }
    // Rotor downwash dust under the heli.
    for (let i = 0; i < 7; i++) this.sprite('#b59a77', v(heli.at.x + R() * 7, 0.8, heli.at.z + R() * 6), 2.4 + this.rnd() * 2, { opacity: 0.55 });
    // Debris and dirt clods frozen in the air: around the blast and under the APC.
    const chunk = this.geo(new THREE.BoxGeometry(1, 1, 1));
    const rock = this.mat(toonMat({ color: '#3a3532' })), clod = this.mat(toonMat({ color: '#6d5a45' }));
    const scatter = (c: THREE.Vector3, n: number, r: number, mat: THREE.Material, size: number) => {
      for (let i = 0; i < n; i++) {
        const m = new THREE.Mesh(chunk, mat);
        m.scale.set(size * (0.4 + this.rnd()), size * (0.3 + this.rnd() * 0.7), size * (0.4 + this.rnd()));
        m.position.copy(c).add(v(R() * r * 2, this.rnd() * r * 1.4, R() * r));
        m.rotation.set(this.rnd() * 6, this.rnd() * 6, this.rnd() * 6);
        this.scene.add(m);
        this.bits.push({ m, vel: m.position.clone().sub(c).normalize().multiplyScalar(6), rv: v(R() * 3, R() * 3, R() * 3) });
      }
    };
    scatter(boom.clone().add(v(0, 2, 6)), 22, 6, rock, 0.7);
    scatter(this.runners[1].at.clone().add(v(1.5, 0.6, 1)), 10, 2, clod, 0.35);
    scatter(tank.at.clone().add(v(0, 0.4, -3)), 8, 2.2, clod, 0.3);
    // Sparks and embers across the frame.
    for (let i = 0; i < 40; i++) {
      const near = i < 12;
      const p = near ? v(R() * 18, 1 + this.rnd() * 8, -2 - this.rnd() * 12) : boom.clone().add(v(R() * 16, this.rnd() * 14, R() * 8));
      this.sprite(this.rnd() < 0.5 ? '#ffc35a' : '#ff7a2a', p, near ? 0.18 + this.rnd() * 0.2 : 0.5 + this.rnd() * 0.6, { glow: true, opacity: 1, vel: v(R() * 3, 2 + this.rnd() * 2, R() * 3) });
    }
  }

  /** True until the intro has handed over to the game. */
  get active() { return !this.done; }

  /** Jump to the fade out (any tap, click or key). */
  skip() { if (this.outT === null) this.outT = 0; }

  resize(w: number, h: number) {
    this.portrait = h > w;
    this.camera.aspect = w / h;
    this.camera.fov = this.portrait ? 62 : 40;
    this.camera.updateProjectionMatrix();
  }

  /** Advance by `dt` real seconds. */
  update(dt: number) {
    if (this.done) return;
    const I = TUNE.intro;
    this.t += dt;
    const entry = I.entrySec;
    const frozen = this.t >= entry;
    const wdt = frozen ? dt * FREEZE_CREEP : dt;
    this.w += wdt;
    const after = this.t - entry;
    if (this.outT === null && after >= I.logoSec + I.holdSec) this.outT = 0;
    if (this.outT !== null) { this.outT += dt; if (this.outT >= I.fadeSec) this.done = true; }

    const p = Math.min(1, this.t / entry), e = ease(p);
    this.pose(e);
    for (const r of this.runners) {
      // Rotors and radar keep turning (blurred fast before the freeze, crawling after).
      if (r.spin) r.spin.rotateY(wdt * (r.type === 'heli' ? 45 : 6));
    }
    for (const f of this.fx) {
      // Effects grow in over the entry (the shot's own flash only in its last moments), then creep.
      const k = f.late ? Math.max(0, (p - f.late) / (1 - f.late)) : e;
      const live = frozen ? 1 + f.grow * after * 0.5 : k;
      f.s.scale.setScalar(f.size * Math.max(0.001, live));
      if (frozen) { f.s.position.addScaledVector(f.vel, wdt); f.s.material.rotation += f.spin * wdt; }
      f.s.visible = k > 0.001 || frozen;
    }
    for (const b of this.bits) {
      b.m.visible = p > 0.35;
      if (frozen) { b.m.position.addScaledVector(b.vel, wdt); b.m.rotation.x += b.rv.x * wdt; b.m.rotation.y += b.rv.y * wdt; }
    }
    // Camera: a fast push in with the vehicles, a slight dutch angle, then a slow drift on the freeze.
    const z0 = this.portrait ? 31 : 27, push = this.portrait ? 5 : 4;
    const drift = frozen ? after : 0;
    const shake = (1 - e) * 0.25;
    this.camera.position.set(-0.6 + drift * 0.25 + (Math.random() - 0.5) * shake, 2.2 + drift * 0.06, z0 - push * e - drift * 0.35);
    this.camera.lookAt(0.2 + drift * 0.08, this.portrait ? 6.5 : 3.8, -6);
    this.camera.rotateZ(-0.05);
  }

  /**
   * What the HUD draws over the intro: `logo` 0..1 is the landing (eased by the HUD), `flash` the
   * white hit as it lands, `black` the fade to the game (and the cut in at the start), `bars` the
   * letterbox. Null once the intro is over.
   */
  overlay(): { logo: number; flash: number; black: number; bars: number } | null {
    if (this.done) return null;
    const I = TUNE.intro;
    const after = this.t - I.entrySec;
    const logo = after < 0 ? 0 : Math.min(1, after / I.logoSec);
    // The freeze lands with a hit-flash, and the logo with a second, softer one.
    const freezeHit = after < 0 ? 0 : Math.max(0, 1 - after / 0.18) * 0.8;
    const logoHit = after < I.logoSec ? 0 : Math.max(0, 1 - (after - I.logoSec) / 0.3) * 0.6;
    const cutIn = Math.max(0, 1 - this.t / 0.1);
    const black = this.outT === null ? cutIn : Math.min(1, this.outT / I.fadeSec);
    return { logo, flash: Math.max(freezeHit, logoHit), black, bars: 1 };
  }

  dispose() {
    for (const o of this.owned) o.dispose();
  }
}
