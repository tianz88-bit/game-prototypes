// Title lighting study (owner, 8 December 2026; preview only, behind ?lit=1). A warm key light falls from
// the upper left onto the pad, the deck edges fall into deep navy, the Sparrow casts a long shadow, a
// foreground girder frames the top and dust drifts in the beam. Render-only: no input, no gameplay state.
import Phaser from 'phaser';
import type { MenuRect } from './landingLayout';
import { shipPreview } from './shipPreview';

const SHADE_KEY = 'menu-light-shade';
const BEAM_KEY = 'menu-light-beam';
const NAVY = '#141c3a';
const AMBER = [255, 176, 96] as const;
const MOTES = 46;

/** True when the lighting study is on (?lit=1). */
export function menuLightAvailable(): boolean {
  return new URLSearchParams(location.search).get('lit') === '1';
}

function canvasTexture(scene: Phaser.Scene, key: string, w: number, h: number): Phaser.Textures.CanvasTexture {
  if (scene.textures.exists(key)) scene.textures.remove(key);
  return scene.textures.createCanvas(key, Math.ceil(w), Math.ceil(h))!;
}

/** Adds the lighting layers for the title deck and returns a per-frame update for the dust. */
export function menuLight(scene: Phaser.Scene, w: number, h: number, hero: MenuRect, chassis: number, palette: number, fighterSize: number, crane3d = false): (time: number) => void {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // Light pool sits on the pad, a little toward the lamp; the source is off the top-left corner.
  const pool = { x: hero.x - hero.h * .12, y: hero.y - hero.h * .08, r: hero.h * .95 };
  const lamp = { x: hero.x - Math.max(w, h) * .55, y: -h * .25 };

  // 1. Multiply pass: white over the pool, falling to deep navy at the screen edges.
  const shade = canvasTexture(scene, SHADE_KEY, w, h), sc = shade.getContext();
  sc.fillStyle = NAVY; sc.fillRect(0, 0, w, h);
  const far = Math.hypot(Math.max(pool.x, w - pool.x), Math.max(pool.y, h - pool.y));
  const fall = sc.createRadialGradient(pool.x, pool.y, pool.r * .35, pool.x, pool.y, far);
  fall.addColorStop(0, '#ffffff'); fall.addColorStop(.28, '#c9cde0'); fall.addColorStop(.62, '#5d6690'); fall.addColorStop(1, NAVY);
  sc.fillStyle = fall; sc.fillRect(0, 0, w, h);
  shade.refresh();
  scene.add.image(0, 0, SHADE_KEY).setOrigin(0).setDepth(crane3d ? -2.38 : -2.44).setBlendMode(Phaser.BlendModes.MULTIPLY);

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
  const away = { x: Math.cos(dir), y: Math.sin(dir) }, throwLen = hero.h * .2;
  const shadow = shipPreview(scene, chassis, palette, hero.x + away.x * throwLen, hero.y + away.y * throwLen, fighterSize, fighterSize, { spin: true });
  shadow.setDepth(-2.5).setAlpha(.62);
  shadow.each((child: Phaser.GameObjects.GameObject) => (child as Phaser.GameObjects.Image).setTintFill(0x050a1a));

  // 4. Foreground girder: a dark truss cutting across the top-left corner, under the UI. With the 3D crane
  // study on, the girder is a real 3D part instead and the light layers sit over the 3D deck parts.
  if (!crane3d) {
  const girder = scene.add.graphics().setDepth(-1);
  const gw = Math.max(18, Math.min(42, h * .05)), ga = -.32, gx = 0, gy = h * .2;
  const reach = Math.hypot(w, h);
  girder.save();
  girder.translateCanvas(gx, gy); girder.rotateCanvas(ga);
  girder.fillStyle(0x05070f, .94).fillRect(-40, -gw / 2, reach, gw);
  girder.fillStyle(0x1a2138, .9).fillRect(-40, gw / 2 - 3, reach, 3);
  girder.lineStyle(Math.max(3, gw * .16), 0x05070f, .94);
  for (let x = -40; x < reach; x += gw * 1.6) girder.lineBetween(x, gw / 2, x + gw * .8, gw / 2 + gw * .95);
  girder.fillStyle(0x05070f, .94).fillRect(-40, gw / 2 + gw * .9, reach, gw * .35);
  girder.restore();
  }

  // 5. Dust motes drifting slowly through the shaft (additive, static under reduced motion).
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
