import Phaser from 'phaser';

const ATLAS = 'steroids-emission-masks';
const PIPELINE = 'SteroidsEnergy';
const CELL = 64;
const MAX_QUADS = 160;
const mode = new URLSearchParams(location.search).get('energyfx');
const activeLayers = new WeakMap<Phaser.Scene, EnergyFx>();

// Small, additive quads. No off-screen targets, camera bloom, or depth-buffer access.
const fragment = `
precision mediump float;
uniform float uTime;
varying vec2 outTexCoord;
varying vec4 outTint;

void main() {
    vec2 atlas = vec2(outTexCoord.x * 4.0, outTexCoord.y);
    float shape = floor(atlas.x);
    vec2 p = vec2(fract(atlas.x), atlas.y) * 2.0 - 1.0;
    float r = length(p);
    float halo;
    float core;
    if (shape < 1.0) {
        float envelope = smoothstep(-1.0, 0.1, p.x) * (1.0 - smoothstep(0.55, 1.0, p.x));
        halo = exp(-p.y * p.y * 7.0) * envelope;
        core = exp(-p.y * p.y * 95.0) * envelope;
    } else if (shape < 2.0) {
        float distance = abs(r - 0.68);
        halo = exp(-distance * distance * 98.0);
        core = exp(-distance * distance * 860.0);
    } else if (shape < 3.0) {
        halo = exp(-r*r*4.5);
        core = exp(-r*r*27.0);
    } else {
        float along = clamp(p.x * 0.5 + 0.5, 0.0, 1.0);
        float fade = smoothstep(0.0, 0.12, along) * (1.0 - along);
        float drift = sin(along * 17.0 - uTime * 11.0) * along * 0.10;
        float edge = (p.y - drift) / (1.0 - along * 0.67);
        halo = exp(-edge*edge*5.0) * fade;
        core = exp(-edge*edge*30.0) * fade * (0.81 + 0.19 * sin(along*28.0-uTime*19.0));
    }
    float safeEdge = 1.0 - smoothstep(0.77, 1.0, max(abs(p.x), abs(p.y)));
    float luminance = (halo * 0.49 + core * 0.50) * outTint.a * safeEdge;
    vec3 colour = mix(outTint.bgr, vec3(1.0), core * 0.68);
    gl_FragColor = vec4(colour * luminance, luminance);
}`;

class EnergyPipeline extends Phaser.Renderer.WebGL.Pipelines.SinglePipeline {
  constructor(game: Phaser.Game) {
    super({ game, fragShader: fragment });
  }

  onPreRender(): void {
    this.set1f('uTime', (this.game.loop.time % 60000) / 1000);
  }
}

/** Shared raster masks for Canvas and WebGL drivers that cannot compile the pipeline. */
function makeAtlas(scene: Phaser.Scene): void {
  if (scene.textures.exists(ATLAS)) return;
  const texture = scene.textures.createCanvas(ATLAS, CELL * 4, CELL);
  if (!texture) return;
  const pixels = texture.context.createImageData(CELL * 4, CELL);
  for (let shape = 0; shape < 4; shape++) {
    texture.add(String(shape), 0, shape * CELL, 0, CELL, CELL);
    for (let y = 0; y < CELL; y++) {
      for (let x = 0; x < CELL; x++) {
        const u = (x + .5) * 2 / CELL - 1, v = (y + .5) * 2 / CELL - 1;
        const radius = Math.hypot(u, v), along = (u + 1) / 2;
        const alpha = [
          Math.exp(-v * v * 8) * Math.min(1, (1 - Math.abs(u)) * 4),
          Math.exp(-Math.pow(radius - .68, 2) * 115),
          Math.exp(-radius * radius * 6),
          Math.exp(-Math.pow(v / (1 - along * .67), 2) * 7) * Math.min(1, along * 8) * (1 - along),
        ][shape] * Math.min(1, (1 - Math.max(Math.abs(u), Math.abs(v))) * 5);
        const i = (y * CELL * 4 + shape * CELL + x) * 4;
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 255;
        pixels.data[i + 3] = Math.round(alpha * 215);
      }
    }
  }
  texture.context.putImageData(pixels, 0, 0);
  texture.refresh();
}

export const energyFxFor = (scene: Phaser.Scene): EnergyFx | undefined => activeLayers.get(scene);

/** One atlas and one pipeline, with a fixed maximum across bursts, bolts and all ships. */
export class EnergyFx {
  readonly mode: 'shader' | 'textures' | 'off';
  private readonly quads: Phaser.GameObjects.Image[] = [];
  private used = 0;

  constructor(private readonly scene: Phaser.Scene) {
    if (mode === '0') { this.mode = 'off'; return; }
    makeAtlas(scene);
    if (!scene.textures.exists(ATLAS)) { this.mode = 'off'; return; }
    const renderer = scene.game.renderer;
    let shader = false;
    if (mode !== 'textures' && renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer) {
      try {
        const pipeline = renderer.pipelines.get(PIPELINE) ?? renderer.pipelines.add(PIPELINE, new EnergyPipeline(scene.game));
        shader = (pipeline?.shaders.length ?? 0) > 0;
      } catch {
        // The baked masks and original sprite/particle silhouettes still render.
      }
    }
    this.mode = shader ? 'shader' : 'textures';
    activeLayers.set(scene, this);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => activeLayers.delete(scene));
  }

  private target?: Phaser.GameObjects.Layer;
  begin(target?: Phaser.GameObjects.Layer): void {
    // Hangar rebuilds destroy the previous layer and its pooled sprites.
    if (target !== this.target) {
      this.quads.length = 0;
      this.target = target;
    }
    this.used = 0;
  }
  end(): void { for (let i = this.used; i < this.quads.length; i++) this.quads[i].setVisible(false); }

  private draw(shape: number, x: number, y: number, w: number, h: number, angle: number, colour: number, alpha: number): void {
    if (this.mode === 'off' || this.used >= MAX_QUADS || alpha < .025) return;
    let quad = this.quads[this.used];
    if (!quad) {
      quad = this.scene.add.image(x, y, ATLAS, String(shape)).setDepth(19.4).setBlendMode(Phaser.BlendModes.ADD);
      if (this.mode === 'shader') quad.setPipeline(PIPELINE);
      this.target?.add(quad);
      this.quads.push(quad);
    }
    this.used++;
    quad.setFrame(String(shape)).setPosition(x, y).setDisplaySize(w, h).setRotation(angle)
      .setTint(colour).setAlpha(Math.min(1, alpha)).setVisible(true);
  }

  bolt(head: { x: number; y: number; scale: number }, tail: { x: number; y: number }, colour: number, small: boolean, tower = false, strength = 1): void {
    const dx = head.x - tail.x, dy = head.y - tail.y, k = head.scale;
    const length = Math.max(Math.hypot(dx, dy) * (tower ? 2.15 : 1.5), 16 * k);
    this.draw(0, head.x - dx * .40, head.y - dy * .40, length, Math.max(4, (tower ? 22 : small ? 6 : 15) * k),
      Math.atan2(dy, dx), colour, (small ? .56 : .91) * strength);
  }

  exhaust(x: number, y: number, length: number, width: number, angle: number, lag: number, colour: number, alpha: number): void {
    const joint = length * .36;
    this.draw(3, x + Math.cos(angle) * joint, y + Math.sin(angle) * joint, length * .88, width, angle, colour, alpha);
    const back = angle + lag;
    const tailX = x + Math.cos(angle) * joint + Math.cos(back) * length * .37;
    const tailY = y + Math.sin(angle) * joint + Math.sin(back) * length * .37;
    this.draw(3, tailX, tailY, length * .85, width * .72, back, colour, alpha * .58);
  }

  burst(x: number, y: number, extent: number, age: number, colour: number): void {
    if (age < 0 || age >= .72) return;
    const travel = 1 - (1 - age) ** 3, fade = (1 - age / .72) ** 1.7;
    const ring = Math.min(480, extent * (.32 + 1.55 * travel));
    this.draw(1, x, y, ring, ring * .83, 0, colour, fade * .86);
    const flash = Math.min(192, extent * (.36 + age * 1.4));
    this.draw(2, x, y, flash, flash * .85, 0, colour, Math.max(0, 1 - age / .27) * .92);
  }
}
