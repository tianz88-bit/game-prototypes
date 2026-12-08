// Registered impact poses share a contact point. Blend in premultiplied color so
// transparent texels cannot leave dark fringes around the bright fork and smoke.
import * as THREE from 'three';
const atlasUrl = 'assets/loose/fx-shell-impact.png?v=401a5e2c32';

const LIMIT = 32;
const POSE_TIMES = [0, 0.04, 0.11, 0.21, 0.345, 0.48, 0.625];
const vertexShader = `
attribute vec3 frames;
varying vec3 vFrames;
varying vec2 vUv;
void main() {
  vec4 center = modelViewMatrix * vec4(instanceMatrix[3].xyz, 1.);
  center.xy += mat2(instanceMatrix[0].xy, instanceMatrix[1].xy) * (position.xy + vec2(0., 0.21875));
  gl_Position = projectionMatrix * center;
  vFrames = frames;
  vUv = uv;
}`;
const fragmentShader = `
uniform sampler2D atlas;
varying vec3 vFrames;
varying vec2 vUv;
vec4 pose(float index) {
  if (index >= 6.) return vec4(0.);
  vec2 cell = vec2(mod(index, 3.), 1. - floor(index / 3.));
  vec4 c = texture2D(atlas, (cell + vUv) / vec2(3., 2.));
  return vec4(c.rgb * c.a, c.a);
}
void main() {
  vec4 c = mix(pose(vFrames.x), pose(vFrames.y), vFrames.z);
  if (c.a < .008) discard;
  gl_FragColor = vec4(c.rgb / c.a, c.a);
  #include <colorspace_fragment>
}`;

// The pressure front lives in world space, so its base stays on the street and
// its rim foreshortens with the camera. The flash card can dissipate independently.
const LOBES = 4;
const range = THREE.MathUtils.randFloat;

// Sample once on contact. Each lobe has its own direction, launch delay and
// animation clock; the impact anchor stays fixed as the cloud opens around it.
function makeHit(x: number, z: number, size: number) {
  const angle = range(0, Math.PI * 2);
  const lean = range(-0.8, 0.8);
  const lobes = Array.from({ length: THREE.MathUtils.randInt(2, LOBES) }, (_, i) => {
    const core = i === 0;
    const bearing = angle + i * 2.4 + range(-0.65, 0.65);
    const reach = core ? range(0.04, 0.23) : range(0.35, 0.95);
    return {
      delay: core ? 0 : range(0.015, 0.09), start: core ? 0 : range(0.075, 0.22),
      speed: range(0.82, 1.28), width: core ? range(1.8, 2.6) : range(0.85, 1.65),
      height: core ? range(1.85, 2.75) : range(1.1, 1.95),
      tilt: core ? lean : range(-1.1, 1.1), roll: range(-0.85, 0.85),
      driftX: Math.cos(bearing) * reach, driftZ: Math.sin(bearing) * reach,
      rise: range(0.22, 0.85),
    };
  });
  const spray = (max: number, min: number) => Array.from({ length: THREE.MathUtils.randInt(min, max) }, () => ({
    angle: angle + range(-2.8, 2.8), speed: range(0.45, 1.4), height: range(0.35, 1),
    clock: range(0.7, 1.35), width: range(0.7, 1.2),
  }));
  return { x, z, size, age: 0, angle, lobes, sparks: spray(SPARKS, 4), chips: spray(CHIPS, 1),
    frontLife: range(0.16, 0.25), frontRadius: range(0.88, 1.1),
    life: Math.max(0.5, ...lobes.map(l => l.delay + (POSE_TIMES[6] - l.start) / l.speed)) };
}
const SPARKS = 7;
const CHIPS = 3;
const chipColor = new THREE.Color('#655e54');
const sparkColor = new THREE.Color('#ffe9ae');
const emberColor = new THREE.Color('#db7838');
const frontVertexShader = `
attribute float progress;
varying vec3 vLocal;
varying vec3 vNormal;
varying vec3 vEye;
varying float vAge;
void main() {
  vec4 eye = modelViewMatrix * instanceMatrix * vec4(position, 1.);
  vLocal = position;
  vNormal = normalMatrix * mat3(instanceMatrix) * normal;
  vEye = isOrthographic ? vec3(0., 0., 1.) : -eye.xyz;
  vAge = progress;
  gl_Position = projectionMatrix * eye;
}`;
const frontFragmentShader = `
varying vec3 vLocal;
varying vec3 vNormal;
varying vec3 vEye;
varying float vAge;
void main() {
  float facing = clamp(dot(normalize(vNormal), normalize(vEye)), 0., 1.);
  float rim = pow(1. - facing, 2.4);
  float base = 1. - smoothstep(0., .13, vLocal.y);
  float breakup = .72 + .28 * sin(13. * vLocal.x + 9. * vLocal.z + 4. * vAge);
  float strength = (.09 + .68 * rim + .3 * base) * breakup * (1. - smoothstep(.08, 1., vAge));
  gl_FragColor = vec4(mix(vec3(1., .68, .26), vec3(1., .27, .045), vAge), strength);
  #include <colorspace_fragment>
}`;

export class ShellImpacts {
  readonly group = new THREE.Group();
  ready = false;
  private readonly frames = new THREE.InstancedBufferAttribute(new Float32Array(LIMIT * LOBES * 3), 3);
  private readonly cards: THREE.InstancedMesh;
  private readonly fronts: THREE.InstancedMesh;
  private readonly progress = new THREE.InstancedBufferAttribute(new Float32Array(LIMIT), 1);
  private readonly particleColor = new THREE.Color();
  private readonly particles = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1),
    new THREE.MeshBasicMaterial({ color: '#ffffff' }), LIMIT * (CHIPS + SPARKS));
  private readonly live: ReturnType<typeof makeHit>[] = [];
  private readonly transform = new THREE.Object3D();

  constructor() {
    const atlas = new THREE.TextureLoader().load(atlasUrl, () => { this.ready = true; }, undefined, () => { /* Keep procedural impacts on art-free builds. */ });
    atlas.colorSpace = THREE.SRGBColorSpace;
    const geometry = new THREE.PlaneGeometry(1, 1);
    geometry.setAttribute('frames', this.frames.setUsage(THREE.DynamicDrawUsage));
    this.cards = new THREE.InstancedMesh(geometry, new THREE.ShaderMaterial({
      uniforms: { atlas: { value: atlas } }, vertexShader, fragmentShader,
      transparent: true, depthWrite: false,
    }), LIMIT * LOBES);
    const hemisphere = new THREE.SphereGeometry(1, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    hemisphere.setAttribute('progress', this.progress.setUsage(THREE.DynamicDrawUsage));
    this.fronts = new THREE.InstancedMesh(hemisphere, new THREE.ShaderMaterial({
      vertexShader: frontVertexShader, fragmentShader: frontFragmentShader,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }), LIMIT);
    // The translucent pressure front glows behind the denser painted smoke.
    this.cards.renderOrder = 2;
    this.fronts.renderOrder = 1;
    for (const mesh of [this.cards, this.particles, this.fronts]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.group.add(mesh);
    }
  }

  spawn(x: number, z: number, size: number) {
    if (this.live.length === LIMIT) this.live.shift();
    this.live.push(makeHit(x, z, size));
  }

  clear() {
    this.live.length = this.cards.count = this.particles.count = this.fronts.count = 0;
  }

  update(dt: number) {
    let count = 0, cards = 0, particleCount = 0, fronts = 0;
    const obj = this.transform;
    for (const hit of this.live) {
      const t = hit.age;
      hit.age += dt;
      if (t >= hit.life) continue;
      this.live[count++] = hit;
      // Draw the denser core over the peripheral lobes.
      for (let i = hit.lobes.length - 1; i >= 0; i--) {
        const lobe = hit.lobes[i];
        const elapsed = t - lobe.delay;
        const clock = lobe.start + elapsed * lobe.speed;
        if (elapsed < 0 || clock >= POSE_TIMES[6]) continue;
        let pose = 0;
        while (clock >= POSE_TIMES[pose + 1]) pose++;
        const blend = THREE.MathUtils.smoothstep(clock, POSE_TIMES[pose], POSE_TIMES[pose + 1]);
        this.frames.setXYZ(cards, pose, pose + 1, blend);
        const drift = hit.size * (1 - Math.exp(-5 * elapsed));
        obj.position.set(hit.x + lobe.driftX * drift, 0.35 + lobe.rise * hit.size * elapsed,
          hit.z + lobe.driftZ * drift);
        obj.rotation.set(0, 0, lobe.tilt + lobe.roll * elapsed, 'XYZ');
        const scale = hit.size * (1 + 0.22 * (1 - Math.exp(-6 * elapsed)));
        obj.scale.set(scale * lobe.width, scale * lobe.height, 1);
        obj.updateMatrix();
        this.cards.setMatrixAt(cards++, obj.matrix);
      }

      if (t < hit.frontLife) {
        const u = t / hit.frontLife;
        const radius = hit.size * (0.1 + hit.frontRadius * (1 - (1 - u) ** 3));
        obj.position.set(hit.x, 0.15, hit.z);
        obj.scale.setScalar(radius);
        obj.rotation.set(0, hit.angle, 0);
        obj.updateMatrix();
        this.fronts.setMatrixAt(fronts, obj.matrix);
        this.progress.setX(fronts++, u);
      }

      // Short incandescent streaks travel quickly and cool before the heavy chips land.
      for (const spark of hit.sparks) {
        const u = t / (0.22 * spark.clock);
        if (u >= 1) continue;
        const angle = spark.angle;
        const travel = hit.size * spark.speed * u * (2 - u);
        obj.position.set(hit.x + travel * Math.cos(angle),
          0.45 + hit.size * spark.height * 4 * u * (1 - u),
          hit.z + travel * Math.sin(angle));
        obj.rotation.set(0, -angle, 0.8 - 1.6 * u, 'YXZ');
        const width = hit.size * 0.045 * spark.width * (1 - u);
        obj.scale.set(width * 4.5, width, width);
        obj.updateMatrix();
        this.particles.setColorAt(particleCount, this.particleColor.copy(sparkColor).lerp(emberColor, u));
        this.particles.setMatrixAt(particleCount++, obj.matrix);
      }

      for (const chip of hit.chips) {
        const u = (t - 0.035) / (0.32 * chip.clock);
        if (u < 0 || u >= 1) continue;
        const angle = chip.angle;
        const travel = hit.size * chip.speed * u;
        obj.position.set(hit.x + Math.cos(angle) * travel,
          0.25 + hit.size * 4 * chip.height * u * (1 - u), hit.z + Math.sin(angle) * travel);
        obj.rotation.set(angle + 5 * u, angle + 3 * u, u, 'XYZ');
        const radius = hit.size * 0.085 * chip.width * (1 - u * u);
        this.particles.setColorAt(particleCount, chipColor);
        obj.scale.set(radius * 1.5, radius, radius);
        obj.updateMatrix();
        this.particles.setMatrixAt(particleCount++, obj.matrix);
      }
    }
    this.live.length = count;
    this.cards.count = cards;
    this.particles.count = particleCount;
    if (cards) this.cards.instanceMatrix.needsUpdate = this.frames.needsUpdate = true;
    this.fronts.count = fronts;
    if (fronts) this.fronts.instanceMatrix.needsUpdate = this.progress.needsUpdate = true;
    if (particleCount) {
      this.particles.instanceMatrix.needsUpdate = true;
      this.particles.instanceColor!.needsUpdate = true;
    }
  }
}
