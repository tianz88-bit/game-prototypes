// Title lighting (owner, 8 December 2026; default title). A warm key light falls from
// the upper left onto the pad, the deck edges fall into deep navy, the Sparrow casts a long shadow and
// dust drifts in the beam (the 3D hangar set adds the structure). Render-only: no input, no gameplay state.
import Phaser from 'phaser';
import type { MenuRect } from './landingLayout';
import { shipPreview } from './shipPreview';

const SHADE_KEY = 'menu-light-shade';
const BEAM_KEY = 'menu-light-beam';
const NAVY = '#141c3a';
const AMBER = [255, 176, 96] as const;
const MOTES = 46;

function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number): Phaser.Textures.CanvasTexture {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  return scene.textures.createCanvas(key, Math.ceil(w), Math.ceil(h))!;
}

/** Adds the lighting layers for the title deck and returns a per-frame update for the dust. */
export function menuLight(scene: Phaser.Scene, w: number, h: number, hero: MenuRect, chassis: number, palette: number, fighterSize: number, crane3d = false): (time: number) => void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Light pool sits on the pad, a little toward the lamp; the source is off the top-left corner.
  // Radii never go below 1: a degenerate layout must not throw from createRadialGradient.
  const pool = { x: hero.x - hero.h * .12, y: hero.y - hero.h * .08, r: Math.max(1, hero.h * .95) };
  const lamp = { x: hero.x - Math.max(w, h) * .55, y: -h * .25 };

  // 1. Multiply pass: white over the pool, falling to deep navy at the screen edges.
  const shade = canvasTexture(scene, SHADE_KEY, w, h), sc = shade.getContext();
  sc.fillStyle = NAVY; sc.fillRect(0, 0, w, h);
  const far = Math.max(pool.r * .35 + 1, Math.hypot(Math.max(pool.x, w - pool.x), Math.max(pool.y, h - pool.y)));
  const fall = sc.createRadialGradient(pool.x, pool.y, pool.r * .35, pool.x, pool.y, far);
  fall.addColorStop(0, '#ffffff'); fall.addColorStop(.28, '#c9cde0'); fall.addColorStop(.62, '#5d6690'); fall.addColorStop(1, NAVY);
  sc.fillStyle = fall; sc.fillRect(0, 0, w, h);
  // Canvas may map MULTIPLY to source-over. Use transparent navy at the pad
  // so an opaque white light mask can never hide the deck on recovery devices.
  const canvas = scene.game.renderer.type === Phaser.CANVAS;
  if (canvas) {
    sc.clearRect(0,0,w,h);
    const vignette = sc.createRadialGradient(pool.x,pool.y,pool.r*.35,pool.x,pool.y,far);
    vignette.addColorStop(0,'rgba(8,16,42,0)');
    vignette.addColorStop(.55,'rgba(8,16,42,.34)');
    vignette.addColorStop(1,'rgba(8,16,42,.8)');
    sc.fillStyle = vignette;
    sc.fillRect(0,0,w,h);
  }
  shade.refresh();
  scene.add.image(0, 0, SHADE_KEY).setOrigin(0).setDepth(crane3d ? -2.38 : -2.44).setBlendMode(canvas ? Phaser.BlendModes.NORMAL : Phaser.BlendModes.MULTIPLY);

  // 2. Additive pass: a soft amber shaft from the lamp to the pad, and a warm pool on the pad.
  const beam = canvasTexture(scene, BEAM_KEY, w, h), bc = beam.getContext();
  const amber = (a: number): string => `rgba(${AMBER[0]},${AMBER[1]},${AMBER[2]},${a})`;
  const dir = Math.atan2(pool.y - lamp.y, pool.x - lamp.x), len = Math.hypot(pool.x - lamp.x, pool.y - lamp.y) + pool.r;
  bc.save();
  bc.translate(lamp.x, lamp.y); bc.rotate(dir);
  for (const [spread, a] of [[.13, .05], [.09, .06], [.05, .07]] as const) {
    const g = bc.createLinearGradient(0, 0, len, 0);
    g.addColorStop(0, amber(0)); g.addColorStop(.45, amber(a)); g.addColorStop(.85, amber(a * 1.3)); g.addColorStop(1, amber(0));
    bc.fillStyle = g;
    bc.beginPath(); bc.moveTo(0, -len * spread * .2); bc.lineTo(len, -len * spread); bc.lineTo(len, len * spread); bc.lineTo(0, len * spread * .2); bc.closePath(); bc.fill();
  }
  bc.restore();
  const warm = bc.createRadialGradient(pool.x, pool.y, 0, pool.x, pool.y, pool.r);
  warm.addColorStop(0, amber(.3)); warm.addColorStop(.55, amber(.13)); warm.addColorStop(1, amber(0));
  bc.fillStyle = warm; bc.fillRect(0, 0, w, h);
  beam.refresh();
  scene.add.image(0, 0, BEAM_KEY).setOrigin(0).setDepth(crane3d ? -2.37 : -2.43).setBlendMode(Phaser.BlendModes.ADD);

  // 3. Long ship shadow, thrown away from the lamp (down and to the right), under the ship's own contact shadow.
  // Canvas cannot tint a ship silhouette. Avoid drawing a second full-colour ship.
  if (scene.game.renderer.type === Phaser.WEBGL) {
    const away = { x: Math.cos(dir), y: Math.sin(dir) }, throwLen = hero.h * .2;
    const shadow = shipPreview(scene, chassis, palette, hero.x + away.x * throwLen, hero.y + away.y * throwLen, fighterSize, fighterSize, { spin: true });
    shadow.setDepth(-2.5).setAlpha(.62).setName('hero-shadow');
    shadow.each((child: Phaser.GameObjects.GameObject) => (child as Phaser.GameObjects.Image).setTintFill(0x050a1a));
  }

  // 4. Dust motes drifting slowly through the shaft (additive, static under reduced motion).
  const dust = scene.add.graphics().setDepth(-.9).setBlendMode(Phaser.BlendModes.ADD);
  let seed = 7;
  const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const motes = Array.from({ length: MOTES }, () => ({ along: .35 + rnd() * .65, side: (rnd() - .5) * 2, size: .7 + rnd() * 1.6, speed: .004 + rnd() * .01, phase: rnd() * 6.28 }));
  return time => {
    if (!dust.active) return;
    dust.clear();
    const t = reduced ? 0 : time / 1000;
    for (const m of motes) {
      const along = (m.along + t * m.speed) % 1, d = .35 * len + along * .65 * len;
      const side = m.side * d * .08 + Math.sin(t * .6 + m.phase) * 6;
      const x = lamp.x + Math.cos(dir) * d - Math.sin(dir) * side, y = lamp.y + Math.sin(dir) * d + Math.cos(dir) * side;
      const fade = Math.sin(along * Math.PI) * (.35 + .25 * Math.sin(t * 1.3 + m.phase));
      dust.fillStyle(0xffd9a8, Math.max(0, fade)).fillCircle(x, y, m.size);
    }
  };
}
