// The 3D battlefield, placeholder-first: coloured primitives only (art comes after the loop is
// confirmed). Top-down camera, angled so building height reads. Sim (x, y) maps to three (x, 0, y).
import * as THREE from 'three';
import { BASES, MAP_H, MAP_W, type GameMap, type Rect, type Side } from '../../sim/map';
import { TUNE, stats, type VehicleType } from '../../sim/tune';
import type { PointState, WorldEvent } from '../../sim/world';
import type { Snapshot, VVehicle } from '../view';
import { BuildingsView } from './buildings';

export const SIDE_COL: Record<Side, string> = { 1: '#3d7fe0', 2: '#e0483d' };
const SIDE_DARK: Record<Side, string> = { 1: '#24508f', 2: '#932a23' };
const NEUTRAL = '#e8e8e8';
const MAX_CREEPS = 160;

interface VehicleMesh { group: THREE.Group; turret: THREE.Object3D; rotor: THREE.Object3D | null; type: VehicleType; side: Side; shadow: THREE.Mesh | null }
interface ShotFx { mesh: THREE.Mesh; x: number; y: number; dx: number; dy: number; speed: number; left: number; total: number; h0: number; h1: number }
interface Boom { mesh: THREE.Mesh; age: number; life: number; size: number }
interface Tracer { age: number; i: number }

export class WarScene {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(TUNE.camera.fov, 1, 1, 700);
  buildings: BuildingsView | null = null;
  private mapGroup: THREE.Group | null = null;
  /** District pair of the loaded map, e.g. '3-4'. */
  mapKey = '';
  private readonly sun = new THREE.DirectionalLight('#fff4e0', 2.2);
  private vehicles = new Map<number, VehicleMesh>();
  private creeps: THREE.InstancedMesh;
  private shots: ShotFx[] = [];
  private booms: Boom[] = [];
  private tracers: Tracer[] = [];
  private tracerGeo: THREE.BufferGeometry;
  private tracerLines: THREE.LineSegments;
  private pointRings: { ring: THREE.Mesh; fill: THREE.Mesh; flag: THREE.Mesh }[] = [];
  private meRing: THREE.Mesh;
  private camPos = new THREE.Vector3(160, 60, 126);
  private camLook = new THREE.Vector3(160, 0, 96);
  private shake = 0;
  private time = 0;
  private readonly ray = new THREE.Raycaster();
  private readonly plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly tmpM = new THREE.Matrix4();
  private readonly tmpV = new THREE.Vector3();
  private readonly tmpC = new THREE.Color();
  private readonly geo = {
    box: new THREE.BoxGeometry(1, 1, 1),
    sphere: new THREE.SphereGeometry(1, 10, 8),
  };
  private readonly shotMat: Record<VehicleType, THREE.MeshBasicMaterial> = {
    tank: new THREE.MeshBasicMaterial({ color: '#fff3a0' }),
    apc: new THREE.MeshBasicMaterial({ color: '#ffb347' }),
    heli: new THREE.MeshBasicMaterial({ color: '#ffffff' }),
    aa: new THREE.MeshBasicMaterial({ color: '#ffe66b' }),
  };

  constructor() {
    this.scene.background = new THREE.Color('#1d2228');
    this.scene.fog = new THREE.Fog('#1d2228', 180, 400);
    this.scene.add(new THREE.HemisphereLight('#dfe8ff', '#3b3a36', 1.1));
    this.sun.position.set(-60, 120, -40);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -110; sc.right = 110; sc.top = 110; sc.bottom = -110; sc.near = 10; sc.far = 400;
    this.sun.shadow.bias = -0.0006;
    this.scene.add(this.sun, this.sun.target);
    this.creeps = new THREE.InstancedMesh(this.geo.box, new THREE.MeshLambertMaterial({ color: '#ffffff' }), MAX_CREEPS);
    this.creeps.castShadow = true;
    this.creeps.frustumCulled = false;
    this.creeps.count = 0;
    this.scene.add(this.creeps);

    this.tracerGeo = new THREE.BufferGeometry();
    this.tracerGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(400 * 6), 3));
    this.tracerGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(400 * 6), 3));
    this.tracerLines = new THREE.LineSegments(this.tracerGeo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 }));
    this.tracerLines.frustumCulled = false;
    this.scene.add(this.tracerLines);

    // Drawn over everything, so your vehicle stays findable behind tall buildings.
    this.meRing = new THREE.Mesh(new THREE.RingGeometry(3.6, 4.4, 32), new THREE.MeshBasicMaterial({ color: '#ffe14d', transparent: true, opacity: 0.9, depthTest: false }));
    this.meRing.renderOrder = 10;
    this.meRing.rotation.x = -Math.PI / 2;
    this.meRing.visible = false;
    this.scene.add(this.meRing);
  }

  /** Build (or rebuild, on a new round) the map: ground, water, buildings, points. */
  loadMap(map: GameMap, hp: number[], dir: number[]) {
    if (this.mapGroup) {
      this.scene.remove(this.mapGroup);
      this.mapGroup.traverse((o) => {
        if (o instanceof THREE.Mesh) { if (o.geometry !== this.geo.box) o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
      });
      this.buildings?.dispose();
    }
    const group = new THREE.Group();
    this.mapGroup = group;
    this.mapKey = map.districts.join('-');
    const flat = (r: Rect, color: string, y: number, opacity = 1) => {
      const m = new THREE.Mesh(this.geo.box, new THREE.MeshLambertMaterial({ color, transparent: opacity < 1, opacity }));
      m.scale.set(r.x1 - r.x0, 0.2, r.y1 - r.y0);
      m.position.set((r.x0 + r.x1) / 2, y, (r.y0 + r.y1) / 2);
      m.receiveShadow = true;
      group.add(m);
      return m;
    };
    const outside = new THREE.Mesh(new THREE.PlaneGeometry(1400, 1400), new THREE.MeshLambertMaterial({ color: '#2a2e33' }));
    outside.rotation.x = -Math.PI / 2;
    outside.position.set(MAP_W / 2, -0.15, MAP_H / 2);
    group.add(outside);
    flat({ x0: 0, y0: 0, x1: MAP_W, y1: MAP_H }, '#454a51', -0.1); // streets
    // District ground first (full half), then yards / plazas / runways on top, slightly higher each.
    map.decor.forEach((d, i) => flat(d, d.color, i === 0 || i === map.decor.findIndex((x) => x.x0 >= MAP_W / 2) ? -0.02 : 0.0 + Math.min(0.08, i * 0.0005), 1));
    for (const w of map.water) {
      const m = flat(w, '#2f6f9e', 0.05, 0.92);
      (m.material as THREE.MeshLambertMaterial).emissive = new THREE.Color('#0d2a40');
    }
    for (const s of [1, 2] as Side[]) {
      const b = BASES[s];
      flat({ x0: b.x - 11, y0: b.y - 30, x1: b.x + 11, y1: b.y + 30 }, SIDE_DARK[s], 0.1, 0.65);
    }
    flat({ x0: MAP_W / 2 - 0.3, y0: 0, x1: MAP_W / 2 + 0.3, y1: MAP_H }, '#d9c36a', 0.12); // district border
    this.buildings = new BuildingsView(map.buildings.map((b) => ({ ...b })));
    this.buildings.onDust = (x, y, size) => this.dust(x, y, size);
    this.buildings.reset(hp, dir);
    group.add(this.buildings.mesh);
    this.pointRings = [];
    for (const p of map.points) {
      const r = TUNE.capture.radius;
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.9, r, 48), new THREE.MeshBasicMaterial({ color: NEUTRAL, transparent: true, opacity: 0.9 }));
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(p.x, 0.25, p.y);
      const fill = new THREE.Mesh(new THREE.CircleGeometry(r - 0.9, 48), new THREE.MeshBasicMaterial({ color: NEUTRAL, transparent: true, opacity: 0.22 }));
      fill.rotation.x = -Math.PI / 2;
      fill.position.set(p.x, 0.22, p.y);
      const pole = new THREE.Mesh(this.geo.box, new THREE.MeshLambertMaterial({ color: '#d0d0d0' }));
      pole.scale.set(0.3, 9, 0.3);
      pole.position.set(p.x, 4.5, p.y);
      const flag = new THREE.Mesh(this.geo.box, new THREE.MeshLambertMaterial({ color: NEUTRAL }));
      flag.scale.set(3, 1.8, 0.15);
      flag.position.set(p.x + 1.6, 8, p.y);
      flag.castShadow = true;
      group.add(ring, fill, pole, flag);
      this.pointRings.push({ ring, fill, flag });
    }
    this.scene.add(group);
    // Clear effects that belonged to the old map.
    for (const id of [...this.vehicles.keys()]) this.dropVehicle(id);
  }

  // ------------------------------------------------------------------ units

  private makeVehicle(v: VVehicle): VehicleMesh {
    const g = new THREE.Group();
    const hullMat = new THREE.MeshLambertMaterial({ color: SIDE_COL[v.side] });
    const topMat = new THREE.MeshLambertMaterial({ color: SIDE_DARK[v.side] });
    const darkMat = new THREE.MeshLambertMaterial({ color: '#2b2f36' });
    const box = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = g) => {
      const m = new THREE.Mesh(this.geo.box, mat);
      m.scale.set(w, h, d);
      m.position.set(x, y, z);
      m.castShadow = true;
      parent.add(m);
      return m;
    };
    const turret = new THREE.Group();
    g.add(turret);
    let rotor: THREE.Object3D | null = null;
    let shadow: THREE.Mesh | null = null;
    if (v.type === 'tank') {
      box(5.4, 0.9, 3.6, darkMat, 0, 0.45);
      box(5.0, 0.9, 3.2, hullMat, 0, 1.2);
      turret.position.y = 2.0;
      box(2.6, 0.9, 2.3, topMat, -0.2, 0.2, 0, turret);
      box(3.4, 0.38, 0.38, darkMat, 2.6, 0.25, 0, turret);
    } else if (v.type === 'apc') {
      for (const x of [-1.8, 0, 1.8]) for (const z of [-1.5, 1.5]) box(1.1, 1.1, 0.5, darkMat, x, 0.55, z);
      box(5.6, 1.5, 2.8, hullMat, 0, 1.5);
      turret.position.y = 2.45;
      box(1.6, 0.6, 1.4, topMat, 0.2, 0.1, 0, turret);
      box(2.3, 0.2, 0.2, darkMat, 1.8, 0.1, 0, turret);
    } else if (v.type === 'aa') {
      box(5.0, 0.9, 3.3, darkMat, 0, 0.45);
      box(4.6, 0.9, 3.0, hullMat, 0, 1.2);
      turret.position.y = 2.0;
      box(2.0, 1.3, 2.2, topMat, 0, 0.4, 0, turret);
      for (const z of [-0.75, 0.75]) {
        const barrel = box(2.6, 0.22, 0.22, darkMat, 1.3, 1.4, z, turret);
        barrel.rotation.z = 0.6;
      }
      const dish = box(0.2, 1.0, 1.4, darkMat, -0.9, 1.4, 0, turret);
      dish.rotation.z = -0.3;
    } else {
      const alt = stats('heli').altitude ?? 14;
      const body = new THREE.Group();
      body.position.y = alt;
      g.add(body);
      box(4.4, 1.7, 1.9, hullMat, 0, 0, 0, body);
      box(1.4, 0.9, 1.5, topMat, 1.6, 0.2, 0, body);
      box(3.8, 0.5, 0.5, hullMat, -3.6, 0.3, 0, body);
      box(0.3, 1.3, 1.6, topMat, -5.4, 0.6, 0, body);
      box(2.0, 0.3, 3.4, darkMat, 0.2, -0.5, 0, body);
      rotor = new THREE.Group();
      rotor.position.y = 1.2;
      body.add(rotor);
      box(10, 0.12, 0.5, darkMat, 0, 0, 0, rotor);
      box(0.5, 0.12, 10, darkMat, 0, 0, 0, rotor);
      turret.position.y = alt;
      shadow = new THREE.Mesh(new THREE.CircleGeometry(3.2, 20), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.28 }));
      shadow.rotation.x = -Math.PI / 2;
      this.scene.add(shadow);
    }
    this.scene.add(g);
    return { group: g, turret, rotor, type: v.type, side: v.side, shadow };
  }

  private dropVehicle(id: number) {
    const m = this.vehicles.get(id);
    if (!m) return;
    this.scene.remove(m.group);
    if (m.shadow) this.scene.remove(m.shadow);
    m.group.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.Material).dispose(); });
    this.vehicles.delete(id);
  }

  // ------------------------------------------------------------------ events

  applyEvent(e: WorldEvent, meX: number, meY: number) {
    switch (e.k) {
      case 'shot': {
        const st = stats(e.weapon);
        const alt = stats('heli').altitude ?? 14;
        const mesh = new THREE.Mesh(this.geo.box, this.shotMat[e.weapon]);
        const len = e.weapon === 'tank' ? 1.6 : e.weapon === 'heli' ? 1.2 : 1.4;
        const thick = e.weapon === 'tank' ? 0.5 : e.weapon === 'heli' ? 0.4 : 0.18;
        mesh.scale.set(len, thick, thick);
        mesh.rotation.y = -Math.atan2(e.dy, e.dx);
        this.scene.add(mesh);
        const h0 = e.weapon === 'heli' ? alt - 1 : 2;
        const h1 = e.weapon === 'heli' ? 0.5 : e.weapon === 'aa' ? alt : e.weapon === 'tank' ? 1 : 1.5;
        this.shots.push({ mesh, x: e.x, y: e.y, dx: e.dx, dy: e.dy, speed: st.shotSpeed, left: e.dist, total: e.dist, h0, h1 });
        break;
      }
      case 'tracer': {
        if (this.tracers.length >= 400) break;
        const i = this.tracers.length;
        const pos = this.tracerGeo.attributes.position as THREE.BufferAttribute;
        const col = this.tracerGeo.attributes.color as THREE.BufferAttribute;
        pos.setXYZ(i * 2, e.x0, 1.1, e.y0);
        pos.setXYZ(i * 2 + 1, e.x1, 1.1, e.y1);
        this.tmpC.set(e.side === 1 ? '#9cc7ff' : '#ffb0a0');
        col.setXYZ(i * 2, this.tmpC.r, this.tmpC.g, this.tmpC.b);
        col.setXYZ(i * 2 + 1, this.tmpC.r, this.tmpC.g, this.tmpC.b);
        this.tracers.push({ age: 0, i });
        break;
      }
      case 'boom': {
        const alt = e.air ? stats('heli').altitude ?? 14 : 0.8;
        this.boom(e.x, alt, e.y, e.size, '#ffb02e', 0.45);
        if (e.size >= 2.5) this.boom(e.x, alt + 0.5, e.y, e.size * 1.1, '#3b3631', 1.3, 0.5);
        const d = Math.hypot(e.x - meX, e.y - meY);
        if (d < 30) this.shake = Math.max(this.shake, (e.size / 5) * (1 - d / 30) * 0.8);
        break;
      }
      case 'bhit': this.buildings?.hit(e.id, e.hp); break;
      case 'collapse': {
        if (!this.buildings) break;
        this.buildings.collapse(e.id, e.dir);
        const b = this.buildings.city[e.id];
        if (!b) break;
        const d = Math.hypot((b.x0 + b.x1) / 2 - meX, (b.y0 + b.y1) / 2 - meY);
        this.shake = Math.max(this.shake, 1.6 * Math.max(0, 1 - d / 90));
        break;
      }
      default: break;
    }
  }

  private boom(x: number, y: number, z: number, size: number, color: string, life: number, opacity = 0.95) {
    const mesh = new THREE.Mesh(this.geo.sphere, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(size * 0.3);
    this.scene.add(mesh);
    this.booms.push({ mesh, age: 0, life, size });
  }

  private dust(x: number, z: number, size: number) {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const r = size * 0.45;
      const mesh = new THREE.Mesh(this.geo.sphere, new THREE.MeshLambertMaterial({ color: '#b9b2a5', transparent: true, opacity: 0.85, depthWrite: false }));
      mesh.position.set(x + Math.cos(a) * r, 2 + (i % 3) * 3, z + Math.sin(a) * r);
      mesh.scale.setScalar(size * 0.2);
      this.scene.add(mesh);
      this.booms.push({ mesh, age: 0, life: 2.6 + (i % 4) * 0.3, size: size * 0.75 });
    }
  }

  // ------------------------------------------------------------------ frame

  update(dt: number, snap: Snapshot | null, points: PointState[] | null, myVehicle: number, focus: { x: number; y: number }, aim: { x: number; y: number } | null) {
    this.time += dt;
    this.buildings?.update(dt);
    if (snap) this.drawUnits(snap, myVehicle);
    if (points) this.drawPoints(points);
    this.drawFx(dt);
    this.moveCamera(dt, focus, aim);
  }

  private drawUnits(snap: Snapshot, myVehicle: number) {
    const seen = new Set<number>();
    this.meRing.visible = false;
    for (const v of snap.vehicles) {
      seen.add(v.id);
      let m = this.vehicles.get(v.id);
      if (!m || m.type !== v.type || m.side !== v.side) { this.dropVehicle(v.id); m = this.makeVehicle(v); this.vehicles.set(v.id, m); }
      m.group.position.set(v.x, 0, v.y);
      m.group.rotation.y = -v.heading;
      m.turret.rotation.y = -(v.turret - v.heading);
      if (m.rotor) m.rotor.rotation.y = this.time * 22;
      if (m.type === 'heli') {
        m.group.position.y = Math.sin(this.time * 2 + v.id) * 0.3;
        m.shadow!.position.set(v.x, 0.12, v.y);
      }
      if (v.id === myVehicle) {
        this.meRing.visible = true;
        this.meRing.position.set(v.x, 0.3, v.y);
      }
    }
    for (const id of [...this.vehicles.keys()]) if (!seen.has(id)) this.dropVehicle(id);
    let n = 0;
    for (const c of snap.creeps) {
      if (n >= MAX_CREEPS) break;
      const bob = c.moving ? Math.abs(Math.sin(this.time * 9 + c.id)) * 0.25 : 0;
      this.tmpM.makeRotationY(-c.heading);
      this.tmpM.scale(this.tmpV.set(0.9, 1.7, 0.9));
      this.tmpM.setPosition(c.x, 0.85 + bob, c.y);
      this.creeps.setMatrixAt(n, this.tmpM);
      this.creeps.setColorAt(n, this.tmpC.set(SIDE_COL[c.side]));
      n++;
    }
    this.creeps.count = n;
    this.creeps.instanceMatrix.needsUpdate = true;
    if (this.creeps.instanceColor) this.creeps.instanceColor.needsUpdate = true;
  }

  private drawPoints(points: PointState[]) {
    for (let i = 0; i < points.length; i++) {
      const ps = points[i], r = this.pointRings[i];
      if (!r) continue;
      const owner = ps.owner ? SIDE_COL[ps.owner] : NEUTRAL;
      (r.ring.material as THREE.MeshBasicMaterial).color.set(ps.contested && Math.sin(this.time * 10) > 0 ? '#ffe14d' : owner);
      (r.flag.material as THREE.MeshLambertMaterial).color.set(owner);
      const lean: Side | 0 = ps.progress < 0 ? 1 : ps.progress > 0 ? 2 : 0;
      (r.fill.material as THREE.MeshBasicMaterial).color.set(lean ? SIDE_COL[lean] : NEUTRAL);
      r.fill.scale.setScalar(Math.max(0.02, Math.abs(ps.progress)));
      r.flag.position.y = 2 + Math.abs(ps.progress) * 6;
    }
  }

  private drawFx(dt: number) {
    const keep: ShotFx[] = [];
    for (const s of this.shots) {
      const step = Math.min(s.left, s.speed * dt);
      s.x += s.dx * step; s.y += s.dy * step; s.left -= step;
      const u = 1 - s.left / Math.max(1, s.total);
      const h = s.h0 + (s.h1 - s.h0) * Math.min(1, u * (s.h1 > s.h0 ? 3 : 1));
      s.mesh.position.set(s.x, h, s.y);
      if (s.left <= 0.01) { this.scene.remove(s.mesh); continue; }
      keep.push(s);
    }
    this.shots = keep;
    const keepB: Boom[] = [];
    for (const b of this.booms) {
      b.age += dt;
      const u = b.age / b.life;
      if (u >= 1) { this.scene.remove(b.mesh); (b.mesh.material as THREE.Material).dispose(); continue; }
      b.mesh.scale.setScalar(b.size * (0.3 + Math.sqrt(u) * 0.9));
      const mat = b.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - u) * 0.9;
      if (b.life > 1) b.mesh.position.y += dt * 1.2;
      keepB.push(b);
    }
    this.booms = keepB;
    // Tracers: drop expired ones by compacting the buffer.
    const pos = this.tracerGeo.attributes.position as THREE.BufferAttribute;
    const col = this.tracerGeo.attributes.color as THREE.BufferAttribute;
    const live: Tracer[] = [];
    for (const t of this.tracers) {
      t.age += dt;
      if (t.age > 0.07) continue;
      const j = live.length;
      if (j !== t.i) {
        for (const k of [0, 1]) {
          pos.setXYZ(j * 2 + k, pos.getX(t.i * 2 + k), pos.getY(t.i * 2 + k), pos.getZ(t.i * 2 + k));
          col.setXYZ(j * 2 + k, col.getX(t.i * 2 + k), col.getY(t.i * 2 + k), col.getZ(t.i * 2 + k));
        }
        t.i = j;
      }
      live.push(t);
    }
    this.tracers = live;
    this.tracerGeo.setDrawRange(0, live.length * 2);
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  private moveCamera(dt: number, focus: { x: number; y: number }, aim: { x: number; y: number } | null) {
    const c = TUNE.camera;
    let fx = focus.x, fy = focus.y;
    if (aim) {
      const dx = aim.x - focus.x, dy = aim.y - focus.y, d = Math.hypot(dx, dy);
      if (d > 1) { const k = Math.min(1, d / 40) * c.lookAhead; fx += (dx / d) * k; fy += (dy / d) * k; }
    }
    const k = 1 - Math.exp(-c.follow * dt);
    this.camLook.x += (fx - this.camLook.x) * k;
    this.camLook.z += (fy - this.camLook.z) * k;
    this.camPos.set(this.camLook.x, c.height, this.camLook.z + c.back);
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const sh = this.shake * this.shake;
    this.camera.position.set(this.camPos.x + (Math.random() - 0.5) * sh * 2, this.camPos.y, this.camPos.z + (Math.random() - 0.5) * sh * 2);
    this.camera.lookAt(this.camLook);
    this.sun.position.set(this.camLook.x - 60, 120, this.camLook.z - 40);
    this.sun.target.position.copy(this.camLook);
  }

  /** Snap the camera to a point (on spawn / join). */
  snapCamera(x: number, y: number) {
    this.camLook.set(x, 0, y);
  }

  setAspect(aspect: number) {
    this.camera.aspect = aspect;
    // Narrow (portrait) screens see less sideways: widen the view so a phone sees enough of the fight.
    const fov = TUNE.camera.fov;
    this.camera.fov = aspect < 1 ? fov + (1 - aspect) * 30 : fov;
    this.camera.updateProjectionMatrix();
  }

  /** Normalised device coords -> ground point (sim x, y). */
  groundAt(ndcX: number, ndcY: number): { x: number; y: number } | null {
    this.ray.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const hit = this.ray.ray.intersectPlane(this.plane, this.tmpV);
    return hit ? { x: hit.x, y: hit.z } : null;
  }

  /** Sim point at height h -> normalised device coords. */
  project(x: number, y: number, h: number): { x: number; y: number; visible: boolean } {
    this.tmpV.set(x, h, y).project(this.camera);
    return { x: this.tmpV.x, y: this.tmpV.y, visible: this.tmpV.z < 1 };
  }

}
