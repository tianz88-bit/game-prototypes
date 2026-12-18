import type Phaser from 'phaser';
import { metal } from './ui';

/** Station silhouette for a StellarMap destination, in the same bounds as a globe. */
export function drawTavernMapMarker(g: Phaser.GameObjects.Graphics, x: number, y: number, radius: number): void {
  const r = radius;
  g.fillStyle(0x151b25, .36).fillCircle(x, y, r * .89);
  g.lineStyle(1, metal.steel, .34).strokeCircle(x, y, r * .77);

  const arm = r * .81, half = r * .15;
  g.fillStyle(0x687584, 1);
  g.fillRect(x - arm, y - half, arm * 2, half * 2);
  g.fillRect(x - half, y - arm, half * 2, arm * 2);
  g.fillStyle(0xa36a43, 1);
  for (const [dx, dy] of [[.68, 0], [-.68, 0], [0, .68], [0, -.68]]) {
    g.fillRect(x + dx * r - half, y + dy * r - half, half * 2, half * 2);
  }

  g.fillStyle(0x1f2834, 1).fillCircle(x, y, r * .51);
  g.lineStyle(Math.max(1, r * .06), metal.gold, 1).strokeCircle(x, y, r * .42);
  g.fillStyle(0x4a6a77, 1).fillCircle(x, y, r * .31);
  g.fillStyle(0xffdeb0, 1).fillRect(x - r * .22, y - r * .07, r * .44, r * .14);
}
