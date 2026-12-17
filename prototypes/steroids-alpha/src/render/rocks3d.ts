// 3D asteroids (owner, 29 November 2026; from studies/rocks-3d). Cel-shaded Three.js rocks drawn
// inside Phaser's own display list through an Extern object on the shared WebGL2 context, so they sit
// at the painted rocks' depth: above the ground, below ships, bullets and HUD.
// Same contract as PaintedRocks (begin / draw / end) and only reads what flight already passes in.
// Rocks: one belt stone, chiselled low-poly facets with a painted grain. Mineral-rich rocks: a smaller
// stone core (their hitbox is asteroid.richRadiusFactor smaller) ringed by separate geodes and gold
// veins in a shimmer material. Damage shows as dark cracks; a hit flashes white. Tumble is faster for
// smaller rocks. Lighting follows the game's sun; at night rocks dim only slightly (nightObjectDim).
import Phaser from 'phaser';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clientTune } from '../clientTune';
import { shipShadow } from './planet';

type Project = (x: number, y: number) => { x: number; y: number; visible: boolean; scale?: number };
type Sun = { x: number; y: number; z?: number };

const STONE = new THREE.Color('#8b847c');
const GOLD = new THREE.Color('#f5c331');
const LEMON = new THREE.Color('#ffe066');
const CREAM = new THREE.Color('#fff6c8');
const CRUST = new THREE.Color('#efe4cc');
const CAVITY = new THREE.Color('#3b2446');
const CRACK = new THREE.Color('#2b2622');
const NAVY = new THREE.Color('#0b1530');
/** Tumble speed by size: small fragments spin fastest. */
const TUMBLE = [0.5, 1, 1.9];
const VARIANTS = 4;
const DEPTH = 14;
const FLASH_MS = 160;

/** True when 3D rocks can run: WebGL2 context, the live switch on, and no ?rocks3d=0 override. */
export function rocks3dAvailable(scene: Phaser.Scene): boolean {
  const r = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
  if (scene.game.renderer.type !== Phaser.WEBGL || typeof WebGL2RenderingContext === 'undefined' || !(r.gl instanceof WebGL2RenderingContext)) return false;
  if (new URLSearchParams(location.search).get('rocks3d') === '0') return false;
  return clientTune.render.rocks3d === 1;
}

// --- Shared GPU state: one Three renderer per GL context, shared materials and models --------------
const renderers = new WeakMap<WebGL2RenderingContext, THREE.WebGLRenderer>();
export function threeFor(gl: WebGL2RenderingContext, canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  let t = renderers.get(gl);
  if (!t) {
    t = new THREE.WebGLRenderer({ canvas, context: gl });
    t.autoClear = false;
    t.outputColorSpace = THREE.SRGBColorSpace;
    t.setPixelRatio(1);
    renderers.set(gl, t);
  }
  return t;
}

export const bands = new THREE.DataTexture(new Uint8Array([70, 120, 170, 215, 255]), 5, 1, THREE.RedFormat);
bands.minFilter = bands.magFilter = THREE.NearestFilter;
bands.needsUpdate = true;

/** Outline: a back-facing copy pushed out along smoothed normals by a fixed number of screen pixels. */
export function outlineMaterial(px: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { px: { value: px }, ink: { value: NAVY } },
    vertexShader: 'uniform float px; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal); mv.xy += normalize(n.xy + 1e-5) * px; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 ink; void main(){ gl_FragColor = vec4(ink, 1.0); }',
    side: THREE.BackSide,
  });
}
const outline = outlineMaterial(3);
const fineOutline = outlineMaterial(1.3);

const NOISE = `
  float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float vnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }`;
/** Stone: toon shading with a stepped painted grain fixed in the rock's own space. */
function stoneMaterial(): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: bands, emissive: '#ffffff', emissiveIntensity: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObj;' + NOISE)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float n = vnoise(vObj * 4.5) * 0.6 + vnoise(vObj * 12.0) * 0.4;
        diffuseColor.rgb *= 1.0 - 0.16 * smoothstep(0.6, 0.63, n) + 0.1 * (1.0 - smoothstep(0.32, 0.35, n));`);
  };
  m.customProgramCacheKey = () => 'rock-stone';
  return m;
}
/** Ore: toon shading plus sun glints on facets facing the light, a per-facet twinkle and a night glow. */
const shimmer = { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(0, 0, 1) }, uDay: { value: 1 } };
function oreMaterial(): THREE.MeshToonMaterial {
  const m = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: bands, emissive: '#ffffff', emissiveIntensity: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, shimmer);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform vec3 uSun;\nuniform float uDay;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        vec3 hv = normalize(uSun + vec3(0.0, 0.0, 1.0));
        float glint = smoothstep(0.9, 0.95, dot(normal, hv)) * uDay;
        float seed = fract(sin(dot(floor(normal * 7.0 + 0.5), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float twinkle = pow(max(0.0, sin(uTime * (1.6 + seed * 2.4) + seed * 40.0)), 18.0);
        totalEmissiveRadiance += diffuseColor.rgb * (glint * 1.1 + twinkle * (0.45 + 1.1 * (1.0 - uDay)) + 0.3 * (1.0 - uDay)) + vec3(glint * 0.55);`);
  };
  m.customProgramCacheKey = () => 'rock-ore';
  return m;
}

// --- Procedural models -----------------------------------------------------------------------------
function rng(seed: number): () => number {
  let s = seed % 2147483647 || 1;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}
const randDir = (r: () => number) => new THREE.Vector3(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize();
interface Part { body: THREE.BufferGeometry; hull: THREE.BufferGeometry }
interface GeodeSpot { geode: Part; ore: Part; position: THREE.Vector3; quaternion: THREE.Quaternion; scale: number }
interface RockModel { rock: Part; veins: Part | null; cracks: [Part, Part] }

function colored(geo: THREE.BufferGeometry, col: THREE.Color): THREE.BufferGeometry {
  const n = geo.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.toArray(arr, i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
/** Flat-faceted toon geometry plus a smooth copy for the outline hull. */
function facetAndHull(g: THREE.BufferGeometry): Part {
  const body = g.toNonIndexed();
  body.computeVertexNormals();
  const h = g.clone();
  for (const name of ['normal', 'uv', 'color']) if (h.getAttribute(name)) h.deleteAttribute(name);
  const hull = mergeVertices(h, 1e-4);
  hull.computeVertexNormals();
  return { body, hull };
}
/** A jittered icosahedron shaved by random planes into broad angular facets. */
function chiselled(r: () => number, cuts: number, cutDepth: number): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 1);
  g.deleteAttribute('normal');
  g.deleteAttribute('uv');
  g = mergeVertices(g);
  const planes = Array.from({ length: cuts }, () => ({ n: randDir(r), d: cutDepth + r() * 0.18 }));
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).multiplyScalar(0.88 + r() * 0.24);
    for (const c of planes) { const over = v.dot(c.n) - c.d; if (over > 0) v.addScaledVector(c.n, -over); }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
/** A cracked-open geode: angular lump, flat broken face (+y), crust ring, dark cavity, 3-5 big crystals. */
function geodeModel(seed: number, shell: THREE.Color): { geode: Part; ore: Part } {
  const r = rng(seed * 104729 + 17);
  const g = chiselled(r, 5, 0.72);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0.3) p.setY(i, 0.3);
  const geode = facetAndHull(g);
  const bp = geode.body.attributes.position as THREE.BufferAttribute, colors = new Float32Array(bp.count * 3);
  for (let f = 0; f < bp.count; f += 3) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < 3; k++) { cx += bp.getX(f + k) / 3; cy += bp.getY(f + k) / 3; cz += bp.getZ(f + k) / 3; }
    const col = cy > 0.299 ? (Math.hypot(cx, cz) < 0.5 ? CAVITY : CRUST) : shell;
    for (let k = 0; k < 3; k++) col.toArray(colors, (f + k) * 3);
  }
  geode.body.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const parts: THREE.BufferGeometry[] = [];
  const count = 3 + Math.floor(r() * 3);
  for (let k = 0; k < count; k++) {
    const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.28, x = Math.cos(a) * d, z = Math.sin(a) * d;
    const h = 0.6 + r() * 0.9 - d * 0.3, w = 0.17 + r() * 0.08;
    const prism = new THREE.CylinderGeometry(w, w * 1.1, h * 0.55, 5, 1);
    prism.translate(0, h * 0.275, 0);
    const tip = new THREE.ConeGeometry(w, h * 0.45, 5, 1);
    tip.translate(0, h * 0.55 + h * 0.225, 0);
    const one = mergeGeometries([colored(prism, r() < 0.35 ? LEMON : GOLD), colored(tip, CREAM)])!;
    one.applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(z * 1.1 + (r() - 0.5) * 0.3, 0, -x * 1.1 + (r() - 0.5) * 0.3)));
    one.translate(x, 0.26, z);
    parts.push(one);
  }
  return { geode, ore: facetAndHull(mergeGeometries(parts)!) };
}

/** A rock of unit hitbox radius. Plain rocks cover 1.04 of the hitbox; mineral cores exactly cover theirs. */
function rockModel(variant: number, stage: number, rich: boolean): RockModel {
  const r = rng(variant * 7919 + stage * 31 + (rich ? 101 : 0) + 7);
  const stretch = 1 + r() * 0.18, squash = 0.74 + r() * 0.12, turn = r() * Math.PI, up = new THREE.Vector3(0, 0, 1);
  const g = chiselled(r, stage === 2 ? 6 : 10, 0.66);
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).set(v.x * stretch, v.y, v.z * squash).applyAxisAngle(up, turn); p.setXYZ(i, v.x, v.y, v.z); }
  // Hitbox rule: in every top-down direction the silhouette reaches at least the target radius.
  let reach = Infinity;
  for (let k = 0; k < 64; k++) {
    const cx = Math.cos((k / 64) * Math.PI * 2), cy = Math.sin((k / 64) * Math.PI * 2);
    let m = 0;
    for (let i = 0; i < p.count; i++) m = Math.max(m, p.getX(i) * cx + p.getY(i) * cy);
    reach = Math.min(reach, m);
  }
  const fit = (rich ? 1 : 1.04) / reach;
  g.scale(fit, fit, fit);
  const surf = (d: THREE.Vector3): THREE.Vector3 => {
    const u = d.clone().normalize();
    let m = 0;
    for (let i = 0; i < p.count; i++) m = Math.max(m, v.fromBufferAttribute(p, i).dot(u));
    return u.multiplyScalar(m);
  };
  colored(g, STONE);
  const rock = facetAndHull(g);
  const c = rock.body.attributes.color as THREE.BufferAttribute;
  for (let f = 0; f < c.count; f += 3) { // slight per-facet drift so faces are not one swatch
    const k = 1 + (r() - 0.5) * 0.14, warm = (r() - 0.5) * 0.035;
    for (let q = 0; q < 3; q++) c.setXYZ(f + q, c.getX(f + q) * k * (1 + warm), c.getY(f + q) * k, c.getZ(f + q) * k * (1 - warm));
  }
  /** Jagged cracks walked over the upper surface, as tubes. */
  const walk = (count: number, width: number, col: THREE.Color, sink: number): THREE.BufferGeometry => {
    const tubes: THREE.BufferGeometry[] = [];
    const start = new THREE.Vector3(r() - 0.5, r() - 0.5, 1).normalize();
    for (let k = 0; k < count; k++) {
      let d = start.clone(), heading = new THREE.Vector3().crossVectors(d, randDir(r)).normalize();
      const path = new THREE.CurvePath<THREE.Vector3>(), steps = stage === 2 ? 3 : 4 + Math.floor(r() * 2);
      let prev = surf(d).multiplyScalar(sink);
      for (let i = 0; i < steps; i++) {
        heading.applyAxisAngle(d, (r() - 0.5) * 1.6);
        d = d.clone().applyAxisAngle(heading, 0.22 + r() * 0.12).normalize();
        heading = new THREE.Vector3().crossVectors(d, new THREE.Vector3().crossVectors(heading, d)).normalize();
        const next = surf(d).multiplyScalar(sink);
        path.add(new THREE.LineCurve3(prev, next));
        prev = next;
      }
      tubes.push(colored(new THREE.TubeGeometry(path, steps * 3, k ? width * 0.75 : width, 5, false), col));
    }
    return mergeGeometries(tubes)!;
  };
  const cracks: [Part, Part] = [facetAndHull(walk(2, 0.035, CRACK, 0.985)), facetAndHull(walk(3, 0.04, CRACK, 0.985))];
  if (!rich) return { rock, veins: null, cracks };
  const grow = stage === 0 ? 1 : stage === 1 ? 1.25 : 1.5;
  const veins = facetAndHull(walk(stage === 0 ? 3 : 2, 0.075 * grow, GOLD, 0.99));
  const shell = STONE.clone().multiplyScalar(0.8), geodes: GeodeSpot[] = [];
  const n = stage === 0 ? 3 : 2, a0 = r() * Math.PI * 2;
  for (let k = 0; k < n; k++) {
    const a = a0 + (k / n) * Math.PI * 2 + (r() - 0.5) * 0.5, dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.25 + r() * 0.3).normalize();
    geodes.push({ ...geodeModel(variant * 10 + k + stage * 100, shell), position: surf(dir).multiplyScalar(0.85), quaternion: new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir), scale: [0.5, 0.56, 0.62][stage] });
  }
  // Geodes are rigidly attached. Bake each into the stone / ore passes once per
  // cached variant, keeping separate smooth ink shells and dynamic damage layers.
  for (const spot of geodes) {
    const matrix = new THREE.Matrix4().compose(spot.position,spot.quaternion,new THREE.Vector3().setScalar(spot.scale));
    for (const part of [spot.geode,spot.ore]) {
      part.body.applyMatrix4(matrix);
      part.hull.applyMatrix4(matrix);
    }
  }
  const combine = (parts: Part[]): Part => ({
    body: mergeGeometries(parts.map(p=>p.body))!,
    hull: mergeGeometries(parts.map(p=>p.hull))!,
  });
  return { rock:combine([rock,...geodes.map(g=>g.geode)]), veins:combine([veins,...geodes.map(g=>g.ore)]), cracks };
}
const models = new Map<string, RockModel>();
function modelFor(variant: number, stage: number, rich: boolean): RockModel {
  const key = `${variant}:${stage}:${rich ? 1 : 0}`;
  let m = models.get(key);
  if (!m) models.set(key, (m = rockModel(variant, stage, rich)));
  return m;
}

// Compatibility renderer. Project the original stone mesh without a WebGL context.
// Draw the convex front faces with stepped lighting and simplified ore and damage marks.
export class ProjectedRocks {
  private g: Phaser.GameObjects.Graphics;
  private total=0;
  private time=0;
  private readonly points=Array.from({length:3},()=>new THREE.Vector3());
  private readonly normal=new THREE.Vector3();
  private readonly rotation=new THREE.Matrix4();
  private readonly euler=new THREE.Euler();
  constructor(scene:Phaser.Scene){this.g=scene.add.graphics().setDepth(DEPTH);}
  begin():void {this.total=0;this.g.clear();this.time=performance.now()*.001;}
  count():number{return this.total;}
  destroy():void{if(this.g.active)this.g.destroy();}
  end():void {}
  draw(id:number,x:number,y:number,r:number,hp:number,flash:boolean,light:number,sun:Sun,project:Project,size:number,_family:number,rich=false):void {
    const at=project(x,y), k=r*(at.scale??1);
    if(!at.visible||k<1)return;
    this.total++;
    const stage=Math.max(0,Math.min(2,size)), variant=id%VARIANTS;
    const geo=modelFor(variant,stage,false).rock.body, g=this.g;
    const phase=this.time*TUMBLE[stage]+id, spin=id*2.399+this.time*(id%2?1:-1)*(.25+((id*.37)%1)*.25)*TUMBLE[stage];
    const rot=this.rotation.makeRotationFromEuler(this.euler.set(.19*Math.sin(phase*.7),.19*Math.cos(phase*.5),spin));
    const pos=geo.getAttribute('position'), normals=geo.getAttribute('normal');
    const a=this.points[0],b=this.points[1],c=this.points[2];
    const off=shipShadow({x:sun.x,y:sun.y,z:sun.z??1},1);
    g.fillStyle(0x060d20,.28*Math.max(0,Math.min(1,(sun.z??1)*5))).fillEllipse(at.x+off.x*k*.55,at.y+off.y*k*.55,k*1.95,k*1.68);
    for(let i=0;i<pos.count;i+=3){
      const n=this.normal.fromBufferAttribute(normals,i).applyMatrix4(rot);
      if(n.z<=0)continue;
      const facing=n.x*sun.x-n.y*sun.y+n.z*.6;
      const shade=Math.floor(Math.min(216,(facing>.65?194:facing>.22?147:facing>0?109:79)*light));
      const colour=flash?0xfdf5de:(shade<<16)|((shade*.94)<<8)|(shade*.9);
      for(let j=0;j<3;j++){
        const v=this.points[j].fromBufferAttribute(pos,i+j).applyMatrix4(rot);
        v.x=at.x+v.x*k;v.y=at.y-v.y*k;
      }
      g.fillStyle(colour).fillTriangle(a.x,a.y,b.x,b.y,c.x,c.y);
      g.lineStyle(.8,colour).strokeTriangle(a.x,a.y,b.x,b.y,c.x,c.y);
    }
    if(rich)for(let i=0;i<3;i++){
      const t=spin+i*2.094,dx=k*Math.cos(t),dy=k*Math.sin(t);
      const px=at.x+dx*.76,py=at.y+dy*.76;
      g.lineStyle(Math.max(1,k*.08),0xffc543).lineBetween(at.x,at.y,px,py);
      g.fillStyle(0xffb126).fillTriangle(px-dy*.21,py+dx*.21,px+dy*.21,py-dx*.21,px+dx*.68,py+dy*.68);
      g.fillStyle(0xfff1a3).fillTriangle(px,py,px+dy*.21,py-dx*.21,px+dx*.68,py+dy*.68);
    }
    if(hp<.7)g.lineStyle(1.5,0x301f29).lineBetween(at.x,at.y,at.x+k*Math.cos(spin),at.y+k*Math.sin(spin));
  }
}

// --- Per-rock views --------------------------------------------------------------------------------
interface View { key: string; group: THREE.Group; spin: THREE.Group; cracks: [THREE.Mesh, THREE.Mesh]; shadow: THREE.Mesh; stone: THREE.MeshToonMaterial; ore: THREE.MeshToonMaterial; phase: number; spinRate: number; wobble: number; stage: number; flashAt: number }
const shadowGeo = new THREE.CircleGeometry(1, 28);
function addPart(parent: THREE.Object3D, part: Part, mat: THREE.Material, line: THREE.Material = outline): THREE.Mesh {
  const mesh = new THREE.Mesh(part.body, mat);
  mesh.add(new THREE.Mesh(part.hull, line));
  parent.add(mesh);
  return mesh;
}

export class Rocks3D {
  private readonly scene3 = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(0, 1, 0, -1, -4000, 4000);
  private readonly sun = new THREE.DirectionalLight('#fff3dc', 3.2);
  private readonly ambient = new THREE.AmbientLight('#8796c4', 1);
  private readonly shadowMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.32, depthWrite: false });
  private readonly active = new Map<number, View>();
  private readonly pool = new Map<string, View[]>();
  private readonly seen = new Set<number>();
  private readonly extern: Phaser.GameObjects.Extern;
  private readonly three: THREE.WebGLRenderer;
  private lastSun: Sun = { x: 0, y: 0, z: 1 };
  private lastLight = 1;

  constructor(private scene: Phaser.Scene) {
    const renderer = scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer;
    this.three = threeFor(renderer.gl as WebGL2RenderingContext, scene.game.canvas);
    this.cam.position.z = 2000;
    this.scene3.add(this.sun, this.sun.target, this.ambient);
    const ext = scene.add.extern().setDepth(DEPTH) as Phaser.GameObjects.Extern & { render: (r: Phaser.Renderer.WebGL.WebGLRenderer, c: Phaser.Cameras.Scene2D.Camera) => void };
    ext.render = (r, c) => this.render(r, c);
    this.extern = ext;
  }

  begin(): void {
    this.seen.clear();
  }

  draw(id: number, x: number, y: number, r: number, hp: number, flash: boolean, light: number, sun: Sun, project: Project, size: number, _family: number, rich = false): void {
    const at = project(x, y);
    if (!at.visible) return;
    this.lastSun = sun;
    this.lastLight = light;
    const stage = Math.max(0, Math.min(2, size)), key = `${id % VARIANTS}:${stage}:${rich ? 1 : 0}`;
    let v = this.active.get(id);
    if (v && v.key !== key) { this.release(id, v); v = undefined; }
    if (!v) {
      v = this.pool.get(key)?.pop() ?? this.build(key, id % VARIANTS, stage, rich);
      v.phase = (id * 0.618) % 1 * 20;
      v.spinRate = (id % 2 ? 1 : -1) * (0.25 + ((id * 0.37) % 1) * 0.25) * TUMBLE[stage];
      v.spin.rotation.z = id * 2.399;
      this.active.set(id, v);
      this.scene3.add(v.group, v.shadow);
    }
    this.seen.add(id);
    // Hit flash (owner, 29 November 2026): white that fades over FLASH_MS, with a small size pop.
    const now = performance.now();
    if (flash) v.flashAt = now;
    const k = Math.max(0, 1 - (now - v.flashAt) / FLASH_MS);
    const scale = r * (at.scale ?? 1);
    v.group.position.set(at.x, -at.y, 0);
    v.group.scale.setScalar(scale * (1 + 0.08 * k));
    v.cracks[0].visible = hp < 0.7;
    v.cracks[1].visible = hp < 0.35;
    v.stone.emissiveIntensity = v.ore.emissiveIntensity = k > 0 ? 0.35 + 0.9 * k : 0;
    const off = shipShadow({ x: sun.x, y: sun.y, z: sun.z ?? 1 }, 1);
    v.shadow.position.set(at.x + off.x * scale * 0.55, -(at.y + off.y * scale * 0.55), -scale * 3);
    v.shadow.scale.set(scale * 0.95, scale * 0.8, 1);
  }

  end(): void {
    for (const [id, v] of this.active) if (!this.seen.has(id)) this.release(id, v);
  }

  destroy(): void {
    this.extern.destroy();
    for (const [id, v] of this.active) this.release(id, v);
    for (const list of this.pool.values()) for (const v of list) { v.stone.dispose(); v.ore.dispose(); }
    this.pool.clear();
  }

  /** Rocks being drawn (test hook). */
  count(): number {
    return this.active.size;
  }

  private build(key: string, variant: number, stage: number, rich: boolean): View {
    const m = modelFor(variant, stage, rich), stone = stoneMaterial(), ore = oreMaterial();
    const group = new THREE.Group(), spin = new THREE.Group();
    group.add(spin);
    addPart(spin, m.rock, stone);
    const cracks: [THREE.Mesh, THREE.Mesh] = [addPart(spin, m.cracks[0], stone, fineOutline), addPart(spin, m.cracks[1], stone, fineOutline)];
    if (m.veins) addPart(spin, m.veins, ore);
    const shadow = new THREE.Mesh(shadowGeo, this.shadowMat);
    shadow.renderOrder = -1;
    return { key, group, spin, cracks, shadow, stone, ore, phase: 0, spinRate: 0, wobble: 0.12 + ((variant * 0.29) % 1) * 0.14, stage, flashAt: -1e9 };
  }

  private release(id: number, v: View): void {
    this.scene3.remove(v.group, v.shadow);
    this.active.delete(id);
    const list = this.pool.get(v.key) ?? [];
    list.push(v);
    this.pool.set(v.key, list);
  }

  private render(renderer: Phaser.Renderer.WebGL.WebGLRenderer, camera: Phaser.Cameras.Scene2D.Camera): void {
    if (!this.active.size) return;
    const now = performance.now() / 1000;
    const dt = Math.min(0.1, Math.max(0, now - (shimmer.uTime.value || now)));
    shimmer.uTime.value = now;
    for (const v of this.active.values()) {
      v.phase += dt * TUMBLE[v.stage];
      v.spin.rotation.set(Math.sin(v.phase * 0.7) * v.wobble, Math.cos(v.phase * 0.5) * v.wobble, v.spin.rotation.z + v.spinRate * dt);
    }
    // Light: the sun's compass direction with its height capped (an overhead sun flattens every facet),
    // daylight from the same curve as the planet frame, and a fill that keeps night dimming small.
    const s = this.lastSun, z = s.z ?? 1, hl = Math.hypot(s.x, s.y) || 1;
    const daylight = THREE.MathUtils.smoothstep(z, -0.04, 0.22);
    const elev = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(z, -1, 1)), 0.3, 0.8);
    this.sun.position.set((s.x / hl) * Math.cos(elev), (-s.y / hl) * Math.cos(elev), Math.sin(elev)).multiplyScalar(500);
    this.sun.intensity = 3.2 * daylight * this.lastLight;
    this.ambient.intensity = this.lastLight * (0.85 + 2.2 * (1 - daylight));
    this.shadowMat.opacity = 0.32 * daylight;
    shimmer.uSun.value.copy(this.sun.position).normalize();
    shimmer.uDay.value = daylight;
    const wv = camera.worldView;
    this.cam.left = wv.x; this.cam.right = wv.right; this.cam.top = -wv.y; this.cam.bottom = -wv.bottom;
    this.cam.updateProjectionMatrix();
    renderer.pipelines.clear(); // flush Phaser's batch and hand the GL state over
    const t = this.three;
    t.resetState();
    t.setViewport(camera.x, renderer.height - camera.y - camera.height, camera.width, camera.height);
    t.clearDepth();
    t.render(this.scene3, this.cam);
    t.resetState();
    renderer.pipelines.rebind(); // Phaser takes its state back for everything drawn after
  }
}
