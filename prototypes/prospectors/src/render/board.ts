// Board rendering behind one interface, so the art style swaps without touching rules
// (CLIENT_BRIEF "Dig view", the dice-dig skin idea). Draws only what the server sent.
import type Phaser from 'phaser';
import { bakePillow, crackPaths, drawCrack, layerColor, shade } from 'dig-kit';
import type { BoardView } from '../net/types';

export interface BoardSkin {
  /** Draws one cell at (x, y) with size s: holes into `under`, cracks into `over`; returns the block image if any. */
  cell(scene: Phaser.Scene, under: Phaser.GameObjects.Graphics, over: Phaser.GameObjects.Graphics, x: number, y: number, s: number, hp: number, max: number, hard: number, row: number, rows: number, idx: number): Phaser.GameObjects.Image | null;
}

/** dig-kit pastel pillow blocks, coloured by depth band, with cracks for damage. */
export const pillowSkin: BoardSkin = {
  cell(scene, under, over, x, y, s, hp, max, hard, row, rows, idx) {
    if (hp <= 0) {
      under.fillStyle(0x0b0910, 1);
      under.fillRoundedRect(x, y, s, s, 8);
      return null;
    }
    const band = Math.min(2, Math.floor((row / Math.max(1, rows)) * 3));
    const color = layerColor(band, hard > 1 ? 'hardened' : 'normal');
    const key = `pillow-${color.toString(16)}-${Math.round(s)}`;
    if (!scene.textures.exists(key)) bakePillow(scene, key, s, s, 10, color, true);
    const img = scene.add.image(x + s / 2, y + s / 2, key).setDisplaySize(s, s);
    const dmg = 1 - hp / Math.max(1, max);
    if (dmg > 0) {
      for (const path of crackPaths(idx + 1, 1 + Math.ceil(dmg * 3))) {
        drawCrack(over, path.map((p) => ({ x: x + p.x * s, y: y + p.y * s })), 2 + dmg * 2, shade(color, 0.45));
      }
    }
    return img;
  },
};

export interface BoardLayout {
  x: number;
  y: number;
  cell: number;
  gap: number;
}

export function layoutBoard(b: BoardView, areaX: number, areaY: number, areaW: number, areaH: number, maxCell: number, gap: number): BoardLayout {
  const cell = Math.floor(Math.min(maxCell, (areaW - gap * (b.width - 1)) / b.width, (areaH - gap * (b.height - 1)) / b.height));
  const w = b.width * cell + gap * (b.width - 1);
  return { x: areaX + (areaW - w) / 2, y: areaY, cell, gap };
}

export function cellPos(l: BoardLayout, b: BoardView, idx: number): { x: number; y: number } {
  const col = idx % b.width;
  const row = Math.floor(idx / b.width);
  return { x: l.x + col * (l.cell + l.gap), y: l.y + row * (l.cell + l.gap) };
}
