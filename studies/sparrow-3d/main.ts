// Sparrow 3D cel study (owner, 28 November 2026). Exploratory only, not part of the game.
// Question: what does the Sparrow look like as a cel-shaded 3D model in Three.js, while the game
// logic stays purely 2D? The ship is moved by the real Steroids-Alpha stepShip() with its live
// tuning; the 3D layer only reads x, y, heading and speed, exactly as a 3D renderer would.
// The model is built from primitives in code (no committed art), following the Sparrow parts sheet:
// dart chassis, orange armour, short swept wings, twin rear pods, hex cockpit, one centre cannon.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { newShip, stepShip } from '../../prototypes/steroids-alpha/sim/ship';
import type { ShipInput } from '../../prototypes/steroids-alpha/sim/ship';
import { TUNE } from '../../prototypes/steroids-alpha/sim/tune';

const U = 0.1; // three.js units per sim pixel
const HOVER = 2.2; // ship height above the ground
const R = 320; // planet radius in units (the game's curvature illusion, made real)
const PALETTES = [
  { name: 'Cobalt / orange', primary: '#0061f2', accent: '#ff8700', glow: '#73d9ff' },
  { name: 'Teal / gold', primary: '#20a18d', accent: '#efbb43', glow: '#9ef0c5' },
  { name: 'Crimson / cream', primary: '#d83e54', accent: '#ecd4ab', glow: '#ffbd77' },
  { name: 'Violet / lime', primary: '#8864e0', accent: '#badc66', glow: '#94dfff' },
];
const NAVY = new THREE.Color('#0b1530');
const IVORY = new THREE.Color('#f3e6c8');
const GLASS = new THREE.Color('#3fe0e6');

// --- Renderer, scene, light ---------------------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); // DPR rule: sharp on phones, capped
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#050b16');
const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.5, 2000);
const sunDir = new THREE.Vector3(-0.55, 1, -0.35).normalize(); // fixed sun, like the game
const sun = new THREE.DirectionalLight('#fff4e0', 2.4);
sun.position.copy(sunDir).multiplyScalar(100);
scene.add(sun, new THREE.AmbientLight('#7d8fb8', 0.9));

// Three tone bands: the cel look.
const bands = new THREE.DataTexture(new Uint8Array([90, 170, 255]), 3, 1, THREE.RedFormat);
bands.minFilter = bands.magFilter = THREE.NearestFilter;
bands.needsUpdate = true;
const toon = (color: THREE.ColorRepresentation, emissive: THREE.ColorRepresentation = 0x000000, map: THREE.Texture | null = null) =>
  new THREE.MeshToonMaterial({ color, gradientMap: bands, emissive, map });

// Navy outlines as inverted hulls: each part gets a back-facing copy pushed out along smoothed normals.
const outlineMat = new THREE.ShaderMaterial({
  uniforms: { width: { value: 0.09 }, ink: { value: NAVY } },
  vertexShader: 'uniform float width; void main(){ vec4 p = vec4(position + normal * width, 1.0);\n#ifdef USE_INSTANCING\np = instanceMatrix * p;\n#endif\ngl_Position = projectionMatrix * modelViewMatrix * p; }',
  fragmentShader: 'uniform vec3 ink; void main(){ gl_FragColor = vec4(ink, 1.0); }',
  side: THREE.BackSide,
});
const outlines: THREE.Mesh[] = [];
function part(geo: THREE.BufferGeometry, mat: THREE.Material, parent: THREE.Object3D, outline = true): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  parent.add(mesh);
  if (outline) {
    const smooth = mergeVertices(geo.clone().deleteAttribute('normal').deleteAttribute('uv'), 1e-3);
    smooth.computeVertexNormals();
    const o = new THREE.Mesh(smooth, outlineMat);
    mesh.add(o);
    outlines.push(o);
  }
  return mesh;
}

/** A flat 2D outline (x forward, y right) extruded upward by depth, sitting on y = base. */
function slab(points: [number, number][], depth: number, base: number, bevel = 0.12): THREE.BufferGeometry {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2 });
  g.rotateX(Math.PI / 2); // depth now points down; shape y becomes z (right)
  g.translate(0, base + depth, 0);
  return g;
}

// --- The Sparrow ----------------------------------------------------------------------------------
const mats = { primary: toon('#0061f2'), accent: toon('#ff8700'), ivory: toon(IVORY), navy: toon(NAVY), metal: toon('#c9d3e3'), glass: toon(GLASS, '#0b4a52') };
const shipRoot = new THREE.Group();
const bank = new THREE.Group();
shipRoot.add(bank);
scene.add(shipRoot);
const mirror = (pts: [number, number][]): [number, number][] => pts.map(([x, y]) => [x, -y]);

// Chassis: a broad-shouldered dart.
part(slab([[5.0, 0], [2.4, 0.95], [0.8, 1.7], [-2.4, 1.55], [-3.0, 0.7], [-3.0, -0.7], [-2.4, -1.55], [0.8, -1.7], [2.4, -0.95]], 0.75, 0), mats.primary, bank);
// Armour plates on the shoulders.
const plate: [number, number][] = [[1.4, 0.55], [0.5, 1.45], [-1.7, 1.35], [-1.9, 0.6]];
part(slab(plate, 0.22, 0.75, 0.06), mats.accent, bank);
part(slab(mirror(plate).reverse(), 0.22, 0.75, 0.06), mats.accent, bank);
// Short swept wings with accent tips.
const wing: [number, number][] = [[0.9, 1.4], [-1.6, 3.7], [-2.5, 3.6], [-2.4, 1.4]];
part(slab(wing, 0.3, 0.12, 0.08), mats.primary, bank);
part(slab(mirror(wing).reverse(), 0.3, 0.12, 0.08), mats.primary, bank);
const tip: [number, number][] = [[-1.45, 3.45], [-1.65, 3.75], [-2.55, 3.65], [-2.5, 3.3]];
part(slab(tip, 0.32, 0.12, 0.05), mats.accent, bank);
part(slab(mirror(tip).reverse(), 0.32, 0.12, 0.05), mats.accent, bank);
// Twin rear pods: ivory and orange bands, navy nozzles, glowing cores.
const exhausts: THREE.Mesh[] = [];
const exhaustMat = new THREE.MeshBasicMaterial({ color: '#73d9ff', transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
for (const side of [-1, 1]) {
  const pod = new THREE.Group();
  pod.position.set(-1.2, 0.75, side * 1.45);
  bank.add(pod);
  const body = part(new THREE.CylinderGeometry(0.62, 0.66, 3.2, 16), mats.primary, pod);
  body.rotation.z = Math.PI / 2;
  for (const [x, mat] of [[0.55, mats.ivory], [-0.45, mats.accent]] as const) {
    const ring = part(new THREE.TorusGeometry(0.68, 0.14, 8, 20), mat, pod);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = x;
  }
  const nozzle = part(new THREE.CylinderGeometry(0.5, 0.42, 0.5, 16), mats.navy, pod);
  nozzle.rotation.z = Math.PI / 2;
  nozzle.position.x = -1.8;
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.38, 1, 12, 1, true), exhaustMat);
  flame.geometry.translate(0, -0.5, 0);
  flame.rotation.z = -Math.PI / 2; // cone tip trails behind the nozzle
  flame.position.x = -2.05;
  pod.add(flame);
  exhausts.push(flame);
}
// Hex cockpit and canopy.
const cockpit = part(new THREE.CylinderGeometry(1.05, 1.15, 0.45, 6), mats.navy, bank);
cockpit.position.set(0.5, 1.0, 0);
const canopyGeo = new THREE.SphereGeometry(0.85, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2);
canopyGeo.scale(1.15, 0.7, 1);
const canopy = part(canopyGeo, mats.glass, bank);
canopy.position.set(0.55, 1.2, 0);
// One centre cannon, which recoils.
const gun = new THREE.Group();
gun.position.set(2.2, 1.0, 0);
bank.add(gun);
const barrel = part(new THREE.CylinderGeometry(0.17, 0.2, 3.6, 10), mats.metal, gun);
barrel.rotation.z = Math.PI / 2;
barrel.position.x = 1.8;
const muzzle = part(new THREE.TorusGeometry(0.22, 0.08, 6, 12), mats.navy, gun);
muzzle.rotation.y = Math.PI / 2;
muzzle.position.x = 3.6;
const flash = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff1b8', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
flash.position.x = 3.95;
gun.add(flash);
shipRoot.position.y = HOVER;

function applyPalette(i: number): void {
  const p = PALETTES[i];
  mats.primary.color.set(p.primary);
  mats.accent.color.set(p.accent);
  exhaustMat.color.set(p.glow);
}

// --- Planet: a real sphere that rolls under the ship ----------------------------------------------
function planetTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#7c4a3f';
  g.fillRect(0, 0, c.width, c.height);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 9; i++) { // broad dusty bands
    g.fillStyle = i % 2 ? 'rgba(214,150,96,.35)' : 'rgba(70,40,48,.35)';
    g.beginPath();
    const y = rnd() * c.height;
    g.moveTo(0, y);
    for (let x = 0; x <= c.width; x += 64) g.lineTo(x, y + Math.sin(x / 90 + i) * 26);
    g.lineTo(c.width, y + 46);
    g.lineTo(0, y + 46);
    g.fill();
  }
  for (let i = 0; i < 160; i++) { // craters with a lit rim
    const x = rnd() * c.width, y = rnd() * c.height, r = 4 + rnd() * 18;
    g.fillStyle = 'rgba(40,22,30,.5)';
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(240,190,140,.35)';
    g.lineWidth = 2;
    g.beginPath(); g.arc(x, y, r, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.repeat.x = 40;
  t.repeat.y = 20;
  return t;
}
const planet = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), toon('#ffffff', 0x000000, planetTexture()));
planet.position.y = -R;
scene.add(planet);
const rockMat = toon('#7d8bb0');
const ROCKS = 1400; // one instanced draw (plus one for outlines), spread over the whole planet
const rockGeo = new THREE.IcosahedronGeometry(1, 0);
const rockOutlineGeo = mergeVertices(rockGeo.clone().deleteAttribute('normal').deleteAttribute('uv'), 1e-3);
rockOutlineGeo.computeVertexNormals();
const rocks = new THREE.InstancedMesh(rockGeo, rockMat, ROCKS);
const rockOutlines = new THREE.InstancedMesh(rockOutlineGeo, outlineMat, ROCKS);
const m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion(), e4 = new THREE.Euler(), sc = new THREE.Vector3();
for (let i = 0; i < ROCKS; i++) {
  const dir = new THREE.Vector3().randomDirection();
  const size = 0.8 + Math.random() ** 3 * 4;
  q4.setFromEuler(e4.set(Math.random() * 6, Math.random() * 6, Math.random() * 6));
  sc.set(size, size * (0.5 + Math.random() * 0.5), size);
  m4.compose(dir.multiplyScalar(R + size * 0.3), q4, sc);
  rocks.setMatrixAt(i, m4);
  rockOutlines.setMatrixAt(i, m4);
}
planet.add(rocks, rockOutlines);
outlines.push(rockOutlines);
const shadow = new THREE.Mesh(new THREE.CircleGeometry(2.8, 24), new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.35, depthWrite: false }));
shadow.rotation.x = -Math.PI / 2;
shadow.scale.set(1.5, 1, 1);
shadow.position.set(-sunDir.x / sunDir.y * HOVER, 0.05, -sunDir.z / sunDir.y * HOVER);
scene.add(shadow);

// --- Bullets (visual only, flown in sim pixels like the game's shots) ------------------------------
const bulletGeo = new THREE.CapsuleGeometry(0.16, 1.1, 2, 6);
bulletGeo.rotateZ(Math.PI / 2);
const bulletMat = new THREE.MeshBasicMaterial({ color: '#ffd27a' });
const bullets: { mesh: THREE.Mesh; x: number; y: number; vx: number; vy: number; life: number }[] = [];

// --- Input: game-like (mouse aims; W/S speed; click/Space fire; Shift dash; touch drag aims) --------
const keys = new Set<string>();
let pointerAim: { x: number; y: number } | null = null;
let firing = false;
let touchFire = false;
addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()));
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
renderer.domElement.addEventListener('pointermove', (e) => { pointerAim = { x: e.clientX, y: e.clientY }; });
renderer.domElement.addEventListener('pointerdown', (e) => { pointerAim = { x: e.clientX, y: e.clientY }; if (e.pointerType === 'mouse') firing = true; });
addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') firing = false; else pointerAim = null; });
const fireBtn = document.getElementById('fire')!;
fireBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); touchFire = true; });
fireBtn.addEventListener('pointerup', () => { touchFire = false; });
fireBtn.addEventListener('pointercancel', () => { touchFire = false; });
const ray = new THREE.Raycaster();
const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -HOVER);
function aimAngle(): number {
  if (!pointerAim) return NaN;
  const ndc = new THREE.Vector2((pointerAim.x / innerWidth) * 2 - 1, -(pointerAim.y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.ray.intersectPlane(aimPlane, new THREE.Vector3());
  return hit && Math.hypot(hit.x, hit.z) > 1.5 ? Math.atan2(hit.z, hit.x) : NaN; // sim y is three z
}

// --- Panel ----------------------------------------------------------------------------------------
let view: 'game' | 'showcase' = 'game';
let paletteIndex = 0;
const btn = (id: string) => document.getElementById(id) as HTMLButtonElement;
btn('outline').onclick = () => { const on = !outlines[0].visible; outlines.forEach((o) => (o.visible = on)); btn('outline').classList.toggle('on', on); };
btn('view').onclick = () => { view = view === 'game' ? 'showcase' : 'game'; btn('view').textContent = `View: ${view}`; };
btn('palette').onclick = () => { paletteIndex = (paletteIndex + 1) % PALETTES.length; applyPalette(paletteIndex); btn('palette').textContent = `Palette ${paletteIndex + 1}/4`; };
const stats = document.getElementById('stats')!;

// --- Simulation (real Steroids-Alpha rules) and render loop ---------------------------------------
const ship = newShip(0, 0, -Math.PI / 2, TUNE.ship.cruiseSpeed);
Object.assign(ship, { hp: TUNE.ship.maxHp, hullMax: TUNE.ship.maxHp, shield: TUNE.ship.maxShield, arrival: 0 });
const dt = 1 / TUNE.net.tickHz;
let seq = 0, acc = 0, last = performance.now(), fps = 60, recoil = 0, roll = 0, pitch = 0, prevHeading = ship.heading, prevSpeed = ship.speed, t = 0;
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), axisX = new THREE.Vector3(1, 0, 0), axisZ = new THREE.Vector3(0, 0, 1);

function frame(now: number): void {
  const elapsed = Math.min(0.1, (now - last) / 1000);
  last = now;
  t += elapsed;
  fps += (1 / Math.max(1e-3, elapsed) - fps) * 0.05;
  acc += elapsed;
  while (acc >= dt) {
    acc -= dt;
    const input: ShipInput = { seq: ++seq, turn: keys.has('a') || keys.has('arrowleft') ? -1 : keys.has('d') || keys.has('arrowright') ? 1 : 0, aim: aimAngle(), thrust: keys.has('w') || keys.has('arrowup') ? 1 : keys.has('s') || keys.has('arrowdown') ? -1 : 0, dash: keys.has('shift'), fire: firing || touchFire || keys.has(' '), missile: false, mine: false, warp: false };
    const x0 = ship.x, y0 = ship.y, shots = ship.shots;
    stepShip(ship, input, dt, TUNE);
    // Roll the planet under the ship by how far it moved (the ship stays at the origin).
    qa.setFromAxisAngle(axisZ, ((ship.x - x0) * U) / R);
    qb.setFromAxisAngle(axisX, (-(ship.y - y0) * U) / R);
    planet.quaternion.premultiply(qa).premultiply(qb);
    if (ship.shots !== shots) {
      recoil = 1;
      const v = TUNE.weapon.bulletSpeed;
      const mx = ship.x + Math.cos(ship.heading) * 62, my = ship.y + Math.sin(ship.heading) * 62;
      const mesh = new THREE.Mesh(bulletGeo, bulletMat);
      scene.add(mesh);
      bullets.push({ mesh, x: mx, y: my, vx: Math.cos(ship.heading) * v, vy: Math.sin(ship.heading) * v, life: TUNE.weapon.bulletLifeSteps * dt });
    }
  }
  // Visual banking and pitch from the 2D motion only: turn rate rolls the ship, acceleration pitches it.
  let turn = ship.heading - prevHeading;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn)) / Math.max(1e-3, elapsed);
  const acc2 = (ship.speed - prevSpeed) / Math.max(1e-3, elapsed);
  prevHeading = ship.heading;
  prevSpeed = ship.speed;
  roll += (THREE.MathUtils.clamp(-turn * 0.22, -0.6, 0.6) - roll) * Math.min(1, elapsed * 8);
  pitch += (THREE.MathUtils.clamp(acc2 * 0.0006, -0.18, 0.18) - pitch) * Math.min(1, elapsed * 6);
  shipRoot.rotation.y = -ship.heading;
  bank.rotation.set(roll, 0, pitch);
  shipRoot.position.y = HOVER + Math.sin(t * 2.2) * 0.12;
  recoil = Math.max(0, recoil - elapsed * 9);
  gun.position.x = 2.2 - recoil * 0.55;
  flash.visible = recoil > 0.55;
  flash.scale.setScalar(0.6 + recoil);
  const flameLen = 0.6 + (ship.speed / TUNE.ship.maxSpeed) * 2.4 + (ship.dashTime > 0 ? 2 : 0);
  for (const f of exhausts) f.scale.set(1, flameLen * (0.92 + Math.random() * 0.16), 1);
  for (let i = bullets.length - 1; i >= 0; i--) {
    const b = bullets[i];
    b.x += b.vx * elapsed; b.y += b.vy * elapsed; b.life -= elapsed;
    if (b.life <= 0) { scene.remove(b.mesh); bullets.splice(i, 1); continue; }
    b.mesh.position.set((b.x - ship.x) * U, HOVER + 1, (b.y - ship.y) * U);
    b.mesh.rotation.y = -Math.atan2(b.vy, b.vx);
  }
  if (view === 'game') { // near top-down like the game, slightly tilted so the 3D reads
    camera.position.set(0, 44, 14);
    camera.lookAt(0, 0, 0);
  } else { // a slow orbit to inspect the model
    const a = t * 0.35;
    camera.position.set(Math.cos(a) * 17, 9, Math.sin(a) * 17);
    camera.lookAt(0, HOVER, 0);
  }
  renderer.render(scene, camera);
  const info = renderer.info.render;
  stats.textContent = `${Math.round(fps)} fps · ${info.calls} draws · ${(info.triangles / 1000).toFixed(1)}k tris\nspeed ${Math.round(ship.speed)} · heat ${Math.round(ship.heat * 100)}%`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// Handle for the Playwright check.
Object.assign(window, { __sparrow: { fps: () => Math.round(fps), info: () => ({ ...renderer.info.render }), ship: () => ({ x: ship.x, y: ship.y, speed: ship.speed, shots: ship.shots }), setView: (v: 'game' | 'showcase') => { view = v; btn('view').textContent = `View: ${v}`; }, palette: (i: number) => applyPalette(i) } });
