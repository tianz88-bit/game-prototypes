import Phaser from 'phaser';
import { hasArt } from './art';

/** Board feedback for a blocked signal, shared by the tutorial and later puzzles. */
export function makeBlockedIcon(scene: Phaser.Scene, size: number): Phaser.GameObjects.Image | Phaser.GameObjects.Graphics {
  if (hasArt(scene, 'icon_blocked')) return scene.add.image(0, 0, 'icon_blocked').setDisplaySize(size, size);
  const g = scene.add.graphics();
  const rim = size * 0.44, arm = size * 0.14, cap = size * 0.075;
  g.fillStyle(0x89364e, 0.5).fillCircle(0, size * 0.035, rim);
  g.fillStyle(0xfff9ee, 1).fillCircle(0, 0, rim);
  g.fillStyle(0xe74d66, 1).fillCircle(0, 0, size * 0.37);
  g.lineStyle(cap * 2, 0xfff9ee).lineBetween(-arm, -arm, arm, arm).lineBetween(-arm, arm, arm, -arm);
  g.fillStyle(0xfff9ee, 1);
  for (const x of [-arm, arm]) {
    g.fillCircle(x, -arm, cap).fillCircle(x, arm, cap);
  }
  return g;
}

export type IconKind = 'undo' | 'hint' | 'restart' | 'menu' | 'ad' | 'heart' | 'cab' | 'sound' | 'soundOff' | 'daily';

/** Customers (owner, 30 November 2026, after Food Fitter): each level is an order for one of these. Drawn
 * placeholders until Codex's art arrives as loose/customer-<n>.webp (art key customer_<n>, optional). */
export const CUSTOMERS = ['Kuma', 'Neko', 'Panda', 'Usagi'];
export function makeCustomer(scene: Phaser.Scene, kind: number, size: number): Phaser.GameObjects.Image | Phaser.GameObjects.Graphics {
  const key = 'customer_' + kind;
  if (hasArt(scene, key)) return scene.add.image(0, 0, key).setDisplaySize(size, size);
  const g = scene.add.graphics(), s = size / 40;
  const face = [0xc8875a, 0xf2a65a, 0xfffaf2, 0xffe9ef][kind], ear = [0xa96a42, 0xe08a3c, 0x3d2e3a, 0xffd2de][kind];
  g.fillStyle(0x74435c, 0.15).fillCircle(0, 2 * s, 16 * s);
  if (kind === 0) g.fillStyle(ear, 1).fillCircle(-11 * s, -11 * s, 6 * s).fillCircle(11 * s, -11 * s, 6 * s);
  if (kind === 1) g.fillStyle(ear, 1).fillTriangle(-15 * s, -4 * s, -12 * s, -19 * s, -3 * s, -12 * s).fillTriangle(15 * s, -4 * s, 12 * s, -19 * s, 3 * s, -12 * s);
  if (kind === 2) g.fillStyle(ear, 1).fillCircle(-11 * s, -11 * s, 5.5 * s).fillCircle(11 * s, -11 * s, 5.5 * s);
  if (kind === 3) g.fillStyle(face, 1).fillEllipse(-6 * s, -18 * s, 7 * s, 18 * s).fillEllipse(6 * s, -18 * s, 7 * s, 18 * s).fillStyle(ear, 1).fillEllipse(-6 * s, -18 * s, 3.5 * s, 12 * s).fillEllipse(6 * s, -18 * s, 3.5 * s, 12 * s);
  g.fillStyle(face, 1).fillCircle(0, 0, 15 * s);
  g.lineStyle(1.5 * s, 0x74435c, 0.5).strokeCircle(0, 0, 15 * s);
  if (kind === 2) g.fillStyle(0x3d2e3a, 1).fillEllipse(-6 * s, -1 * s, 7 * s, 8 * s).fillEllipse(6 * s, -1 * s, 7 * s, 8 * s);
  if (kind === 0 || kind === 3) g.fillStyle(0xfff3e2, 1).fillEllipse(0, 5 * s, 12 * s, 8 * s);
  g.fillStyle(kind === 2 ? 0xffffff : 0x3d2e3a, 1).fillCircle(-6 * s, -1 * s, 1.9 * s).fillCircle(6 * s, -1 * s, 1.9 * s);
  g.fillStyle(0x3d2e3a, 1).fillEllipse(0, 3.5 * s, 3.5 * s, 2.5 * s);
  g.lineStyle(1.4 * s, 0x3d2e3a, 1); g.beginPath(); g.arc(-2 * s, 5.5 * s, 2 * s, 0.2, Math.PI - 0.2); g.strokePath(); g.beginPath(); g.arc(2 * s, 5.5 * s, 2 * s, 0.2, Math.PI - 0.2); g.strokePath();
  g.fillStyle(0xf29bb0, 0.55).fillCircle(-10 * s, 4 * s, 2.6 * s).fillCircle(10 * s, 4 * s, 2.6 * s);
  return g;
}

/** Art key for an icon from loose/icon-<kind>.webp (see art-sets.json). */
export const iconKey = (kind: IconKind): string => 'icon_' + kind;

/**
 * An icon of the given size: the art version when it is loaded, otherwise a vector placeholder
 * drawn in the given colour.
 */
function heartIcon(scene: Phaser.Scene, size: number) {
  const key = 'ui-enamel-heart';
  if (!scene.textures.exists(key)) {
    const texture = scene.textures.createCanvas(key, 96, 96)!;
    const ctx = texture.context;
    ctx.scale(4, 4);
    const heart = new Path2D('M12 21.8 C10.1 20.2 1.4 14.1 1.4 8.1 C1.4 2.4 8.1 0.5 12 5.6 C15.9 0.5 22.6 2.4 22.6 8.1 C22.6 14.1 13.9 20.2 12 21.8 Z');
    const glaze = ctx.createLinearGradient(0, 3, 0, 22);
    glaze.addColorStop(0, '#ff9692');
    glaze.addColorStop(0.45, '#fa596e');
    glaze.addColorStop(1, '#c33257');
    ctx.fillStyle = glaze;
    ctx.fill(heart);
    ctx.strokeStyle = '#90354f';
    ctx.lineWidth = 1.3;
    ctx.lineJoin = 'round';
    ctx.stroke(heart);
    ctx.strokeStyle = '#ffe2d8';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.stroke(new Path2D('M4.4 8.3 Q4.6 5.6 7.3 5.4'));
    texture.refresh();
  }
  return scene.add.image(0, 0, key).setDisplaySize(size, size);
}

export function makeIcon(scene: Phaser.Scene, kind: IconKind, size: number, color = 0xfffaf0): Phaser.GameObjects.Image | Phaser.GameObjects.Graphics | Phaser.GameObjects.Container {
  if (kind === 'heart') return heartIcon(scene, size);
  if (hasArt(scene, iconKey(kind))) {
    // Icons are white silhouettes, filled with the requested colour; the ad badge is a finished gold badge, used as is.
    const image = scene.add.image(0, 0, iconKey(kind)).setDisplaySize(size, size);
    return kind === 'ad' ? image.setDisplaySize(size * 1.1, size * 1.1) : image.setTintFill(color);
  }
  const g = scene.add.graphics();
  const s = size / 24; // drawn on a 24-unit grid centred on 0
  const line = (w: number) => g.lineStyle(w * s, color, 1);
  switch (kind) {
    case 'undo': {
      line(2.6);
      g.beginPath();
      g.arc(1.5 * s, 1.5 * s, 7 * s, Phaser.Math.DegToRad(200), Phaser.Math.DegToRad(100), false);
      g.strokePath();
      g.fillStyle(color, 1).fillTriangle(-9.5 * s, -5 * s, -2 * s, -3.5 * s, -7.5 * s, 2.5 * s);
      break;
    }
    case 'restart': {
      line(2.6);
      g.beginPath();
      g.arc(0, 0.5 * s, 7.5 * s, Phaser.Math.DegToRad(-60), Phaser.Math.DegToRad(250), false);
      g.strokePath();
      g.fillStyle(color, 1).fillTriangle(1 * s, -10.5 * s, 8.5 * s, -8 * s, 3 * s, -2 * s);
      break;
    }
    case 'menu': {
      g.fillStyle(color, 1);
      for (let r = 0; r < 2; r++) for (let c = 0; c < 2; c++) g.fillRoundedRect((-8 + c * 9) * s, (-8 + r * 9) * s, 7 * s, 7 * s, 2 * s);
      break;
    }
    case 'hint': {
      g.fillStyle(color, 1).fillCircle(0, -2.5 * s, 7 * s);
      g.fillRect(-3.5 * s, 2 * s, 7 * s, 4 * s);
      g.fillRoundedRect(-3 * s, 6.5 * s, 6 * s, 3 * s, 1.2 * s);
      g.fillStyle(0xffd04a, 1).fillCircle(-2 * s, -4 * s, 2 * s);
      break;
    }
    case 'sound': case 'soundOff': {
      g.fillStyle(color, 1).fillRect(-9 * s, -3.5 * s, 5 * s, 7 * s).fillTriangle(-5 * s, -3.5 * s, 2 * s, -9 * s, 2 * s, 9 * s).fillTriangle(-5 * s, 3.5 * s, 2 * s, -9 * s, 2 * s, 9 * s);
      if (kind === 'sound') { line(2); g.beginPath(); g.arc(3 * s, 0, 5 * s, -0.9, 0.9); g.strokePath(); g.beginPath(); g.arc(3 * s, 0, 9 * s, -0.9, 0.9); g.strokePath(); }
      else { line(2.4); g.lineBetween(5 * s, -5 * s, 12 * s, 5 * s).lineBetween(5 * s, 5 * s, 12 * s, -5 * s); }
      break;
    }
    case 'daily': {
      line(2.2); g.strokeRoundedRect(-9 * s, -7 * s, 18 * s, 17 * s, 3 * s);
      g.fillStyle(color, 1).fillRect(-9 * s, -7 * s, 18 * s, 5 * s).fillRect(-6 * s, -10 * s, 2.5 * s, 5 * s).fillRect(3.5 * s, -10 * s, 2.5 * s, 5 * s);
      g.fillCircle(0, 4 * s, 2.6 * s);
      break;
    }
    case 'cab': {
      g.fillStyle(color, 1).fillRoundedRect(-10 * s, -7 * s, 20 * s, 12 * s, 4 * s).fillCircle(-5 * s, 7 * s, 2.5 * s).fillCircle(5 * s, 7 * s, 2.5 * s);
      break;
    }
    case 'ad': {
      g.fillStyle(0xffd04a, 1).fillCircle(0, 0, 11 * s);
      g.lineStyle(1.6 * s, 0xfff9ee, 1).strokeCircle(0, 0, 11 * s);
      g.fillStyle(0x74435c, 1).fillTriangle(-3.5 * s, -5.5 * s, -3.5 * s, 5.5 * s, 6 * s, 0);
      break;
    }
  }
  return g;
}
