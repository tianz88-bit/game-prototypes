// Title intro (owner, 8 Dec 2026): on every load, the four vehicles (tank, APC, AA and heli) charge
// a low camera down a battlefield road, then the WARFIELD logo lands and the game fades in. The war
// already runs underneath; any tap, click or key skips straight to it (never blocks the player).
//
// Its own small scene and camera, drawn in place of the battlefield while it plays. The logo, the
// letterbox bars and the fades are drawn by the HUD (Hud.drawTitle) from `overlay()`. Timings live
// in tune.json `intro`.
import * as THREE from 'three';
import { TUNE, type VehicleType } from '../../sim/tune';
import { vehicleModel } from './models';
import { outlineMat, toonMat, withBevel } from './toon';

interface Runner {
  type: VehicleType;
  group: THREE.Group;
  turret: THREE.Object3D;
  spin: THREE.Object3D | null;
  lift: number; z0: number; speed: number; dust: number;
}
interface Puff { m: THREE.Mesh; age: number; life: number; vx: number; vz: number; grow: number }

const SKY_TOP = '#27303b', SKY_LOW = '#c48a58', FOG = '#9c7c60';

export class TitleIntro {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(44, 1, 0.3, 500);
  /** Seconds of intro time (slowed after the vehicles arrive). */
  private t = 0;
  /** Wall-clock seconds since the fade to the game began (null until then). */
  private outT: number | null = null;
  private done = false;
  private readonly runners: Runner[] = [];
  private readonly puffs: Puff[] = [];
  private readonly puffGeo = new THREE.SphereGeometry(1, 8, 6);
  private readonly puffMat = new THREE.MeshBasicMaterial({ color: '#b69c7c', transparent: true, opacity: 0.5, depthWrite: false, fog: true });
  private readonly bodyMat = withBevel(toonMat({ vertexColors: true }));
  private readonly lineMat = outlineMat('#121418', 0.06);
  private spread = 5;

  constructor() {
    const sky = document.createElement('canvas');
    sky.width = 4; sky.height = 256;
    const g = sky.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, SKY_TOP); grad.addColorStop(0.62, '#7d6a5c'); grad.addColorStop(1, SKY_LOW);
    g.fillStyle = grad; g.fillRect(0, 0, 4, 256);
    const tex = new THREE.CanvasTexture(sky);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.scene.background = tex;
    this.scene.fog = new THREE.Fog(FOG, 40, 190);
    this.scene.add(new THREE.HemisphereLight('#ffe2c2', '#4a3f36', 1.3));
    const sun = new THREE.DirectionalLight('#ffd7a8', 2.2);
    sun.position.set(-40, 30, 50);
    this.scene.add(sun);

    // Ground: dirt with a battered road running away from the camera.
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), toonMat({ color: '#6e6250' }));
    ground.position.z = -200;
    const road = new THREE.Mesh(new THREE.PlaneGeometry(16, 600).rotateX(-Math.PI / 2), toonMat({ color: '#4c4d4f' }));
    road.position.set(0, 0.02, -200);
    this.scene.add(ground, road);
    const paint = toonMat({ color: '#d8d0b4' });
    for (let z = 10; z > -300; z -= 9) {
      const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 4).rotateX(-Math.PI / 2), paint);
      dash.position.set(0, 0.04, z);
      this.scene.add(dash);
    }
    for (const s of [-1, 1]) {
      const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.25, 600), toonMat({ color: '#8d877a' }));
      kerb.position.set(s * 8.2, 0.12, -200);
      this.scene.add(kerb);
    }
    // Ruined skyline on both sides, lost in the haze, and two smoke columns.
    let seed = 5;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const ruin = toonMat({ color: '#4a4744' });
    for (let i = 0; i < 26; i++) {
      const s = i % 2 ? 1 : -1, w = 8 + rnd() * 14, h = 6 + rnd() * 26, d = 8 + rnd() * 10;
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), ruin);
      b.position.set(s * (16 + rnd() * 50), h / 2, -40 - rnd() * 150);
      b.rotation.y = (rnd() - 0.5) * 0.3;
      this.scene.add(b);
    }
    const smoke = new THREE.MeshBasicMaterial({ color: '#3c3a39', transparent: true, opacity: 0.55, depthWrite: false, fog: true });
    for (const [x, z] of [[-34, -120], [46, -150]]) {
      for (let k = 0; k < 9; k++) {
        const p = new THREE.Mesh(this.puffGeo, smoke);
        const r = 2.5 + k * 1.1;
        p.scale.setScalar(r);
        p.position.set(x + k * 1.6, 6 + k * 4.5, z);
        this.scene.add(p);
      }
    }

    // The four vehicles, real size, in Cobalt colours. Model +X is forward; they drive toward +Z.
    const add = (type: VehicleType, z0: number, speed: number) => {
      const model = vehicleModel(type, 1, 0);
      const group = new THREE.Group();
      const part = (geo: THREE.BufferGeometry, parent: THREE.Object3D) => {
        const m = new THREE.Mesh(geo, this.bodyMat);
        m.add(new THREE.Mesh(geo, this.lineMat));
        parent.add(m);
        return m;
      };
      part(model.hull, group);
      const turret = new THREE.Group();
      turret.position.y = model.turretY;
      group.add(turret);
      part(model.turret, turret);
      let spin: THREE.Object3D | null = null;
      if (model.spin) { spin = part(model.spin, group); spin.position.set(...model.spinAt); }
      group.rotation.y = -Math.PI / 2;
      this.scene.add(group);
      this.runners.push({ type, group, turret, spin, lift: model.lift, z0, speed, dust: 0 });
    };
    // Arrival (driveSec) leaves the tank about 18 m out, the APC and AA a little behind it, and the
    // heli just passing overhead.
    add('tank', -71, 17);
    add('apc', -80, 19);
    add('aa', -84, 19.5);
    add('heli', -100, 28);
  }

  /** True until the intro has handed over to the game. */
  get active() { return !this.done; }

  /** Jump to the fade out (any tap, click or key). */
  skip() { if (this.outT === null) this.outT = 0; }

  resize(w: number, h: number) {
    const portrait = h > w;
    this.camera.aspect = w / h;
    this.camera.fov = portrait ? 58 : 40;
    this.camera.updateProjectionMatrix();
    this.spread = portrait ? 3.2 : 5.5;
  }

  /** Advance by `dt` real seconds. */
  update(dt: number) {
    if (this.done) return;
    const I = TUNE.intro;
    const arrive = I.driveSec;
    // Slow motion once they are on top of the camera, so the logo lands over the charge.
    this.t += this.t < arrive ? dt : dt * I.slowMo;
    if (this.outT === null && (this.t - arrive) / I.slowMo >= I.logoSec + I.holdSec) this.outT = 0;
    if (this.outT !== null) {
      this.outT += dt;
      if (this.outT >= I.fadeSec) this.done = true;
    }
    const t = this.t;
    const lanes: Record<VehicleType, [number, number]> = { tank: [0, 0], apc: [-this.spread, 0], aa: [this.spread, 0], heli: [0.6, 7.5] };
    let near = 0;
    for (const r of this.runners) {
      const [x, y] = lanes[r.type];
      const z = r.z0 + r.speed * t;
      const bob = r.type === 'heli' ? Math.sin(t * 2.2) * 0.25 : Math.sin(t * 13 + r.z0) * 0.03;
      r.group.position.set(x, y - r.lift + bob, z); // the heli model is built at its flight height
      if (r.type === 'heli') {
        r.group.rotation.z = -0.22; // nose down: local Z is the pitch axis after the yaw
        r.spin?.rotateY(dt * 40);
      } else {
        r.turret.rotation.y = Math.sin(t * 0.9 + r.z0) * 0.12;
        if (r.type === 'aa') r.spin?.rotateY(dt * 5);
        near = Math.max(near, 1 - Math.min(1, Math.abs(z - 4) / 34));
        r.dust -= dt;
        if (r.dust <= 0 && this.t < arrive + 0.6) { r.dust = 0.05; this.puff(x, z - 2.6); }
      }
    }
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt * (this.t < arrive ? 1 : I.slowMo * 2);
      const k = p.age / p.life;
      if (k >= 1) { this.scene.remove(p.m); this.puffs.splice(i, 1); continue; }
      p.m.scale.setScalar(0.5 + p.grow * k);
      p.m.position.x += p.vx * dt; p.m.position.z += p.vz * dt; p.m.position.y += dt * 0.6;
      (p.m.material as THREE.MeshBasicMaterial).opacity = 0.45 * (1 - k);
    }
    // A low camera easing back as they come, shaking with their weight.
    const shake = 0.05 * near * near;
    const cz = 12 - Math.min(t, arrive) * 0.6;
    this.camera.position.set((Math.random() - 0.5) * shake, 1.25 + (Math.random() - 0.5) * shake, cz);
    this.camera.lookAt(0, 2.4, cz - 30);
  }

  private puff(x: number, z: number) {
    if (this.puffs.length > 90) return;
    const m = new THREE.Mesh(this.puffGeo, this.puffMat.clone());
    m.position.set(x + (Math.random() - 0.5) * 2.4, 0.5, z);
    this.scene.add(m);
    this.puffs.push({ m, age: 0, life: 1.1 + Math.random() * 0.6, vx: (Math.random() - 0.5) * 2, vz: -2 - Math.random() * 2, grow: 1.6 + Math.random() * 1.4 });
  }

  /**
   * What the HUD draws over the intro: `logo` 0..1 is the landing (eased by the HUD), `flash` the
   * white hit as it lands, `black` the fade to the game (and the fade in at the start), `bars` the
   * letterbox. Null once the intro is over.
   */
  overlay(): { logo: number; flash: number; black: number; bars: number } | null {
    if (this.done) return null;
    const I = TUNE.intro;
    const arrive = I.driveSec;
    // Intro time runs slowed after `arrive`; turn it back into real seconds for the logo.
    const after = this.t > arrive ? (this.t - arrive) / I.slowMo : -1;
    const logo = after < 0 ? 0 : Math.min(1, after / I.logoSec);
    const flash = after < I.logoSec ? 0 : Math.max(0, 1 - (after - I.logoSec) / 0.35);
    const fadeIn = Math.max(0, 1 - this.t / 0.5);
    const black = this.outT === null ? fadeIn : Math.min(1, this.outT / I.fadeSec);
    return { logo, flash, black, bars: 1 };
  }

  dispose() {
    this.scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      if (o.geometry !== this.puffGeo && !this.runners.some((r) => r.group.getObjectById(o.id))) o.geometry.dispose();
      const m = o.material as THREE.Material;
      if (m !== this.bodyMat && m !== this.lineMat) m.dispose();
    });
    this.puffGeo.dispose();
    this.bodyMat.dispose();
    this.lineMat.dispose();
    (this.scene.background as THREE.Texture | null)?.dispose();
  }
}
