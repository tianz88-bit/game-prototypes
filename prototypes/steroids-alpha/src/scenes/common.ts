import Phaser from 'phaser';
import { DPR, logicalSize } from '../base';
import { VERSION_STAMP } from '../version.generated';

/** Map logical coordinates onto the DPR-sized buffer: zoom by DPR around the logical centre. */
export function fitCamera(scene: Phaser.Scene): void {
  const { w, h } = logicalSize();
  const cam = scene.cameras.main;
  cam.setSize(w * DPR, h * DPR);
  cam.setZoom(DPR);
  cam.centerOn(w / 2, h / 2);
}

/** Supersample static menus while keeping per-frame combat labels at native resolution. */
export function text(scene: Phaser.Scene, x: number, y: number, s: string, size: number, colour = '#dfe8ff'): Phaser.GameObjects.Text {
  return scene.add.text(x, y, s, { fontFamily: 'DeckText, system-ui, sans-serif', fontSize: `${size}px`, color: colour, resolution: scene.sys.settings.key==='flight'?DPR:Math.max(2,DPR) });
}

// The slanted display face needs overhang room on both sides of the canvas.
export function titleType(t:Phaser.GameObjects.Text) {
  return t.setFontFamily('DeckTitle, DeckText, sans-serif').setFontStyle('normal').setPadding(4,0,5,0);
}

/** Tiny low-contrast version stamp in the top-left corner (repo rule). */
export function versionStamp(scene: Phaser.Scene): Phaser.GameObjects.Text {
  return text(scene, 4, 3, VERSION_STAMP, 9, '#8090b0').setAlpha(0.45).setDepth(1000);
}
