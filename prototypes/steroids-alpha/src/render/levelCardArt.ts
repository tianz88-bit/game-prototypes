import type Phaser from 'phaser';
import { partKey } from './shipArt';
import { text } from '../scenes/common';
import { SLOTS, WEAPON_CARD, isEvolveCard, isWeaponCard } from '../../sim/weapons';

const steel = 0x9caab5;
const gold = 0xeac47b;
/** Arrival: slide up this far (px) over SLIDE_MS, then glow strongly for CALM_MS before settling to a slow pulse. */
const SLIDE_PX = 36, SLIDE_MS = 260, CALM_MS = 3000;
const evolutionArt = [
  partKey('chassis', 'human-nomad-battlecruiser-v3'),
  partKey('chassis', 'human-nomad-missile-cruiser-v1'),
];

export type CardFace = { x: number; y: number; w: number; h: number };

/**
 * Decorative only. Flight owns the normal hit zones and authoritative picks. Hierarchy (owner, 10 December
 * 2026): combat buttons are round, cool and always there; level cards are warm gold rectangles that
 * slide in, glow while new and then settle to a slow pulse, so they read as an opportunity, not as HUD info.
 */
export class LevelCardArt {
  private readonly icons: Phaser.GameObjects.Image[];
  private readonly ready: Phaser.GameObjects.Text;
  private readonly tags: Phaser.GameObjects.Text[];
  private opening = -Infinity;
  private showing = false;
  private picked: { face: CardFace; at: number; evolution: boolean } | null = null;

  constructor(scene: Phaser.Scene) {
    this.icons = Array.from({ length: 3 }, () => scene.add.image(0, 0, '__WHITE').setVisible(false).setDepth(954));
    this.ready = text(scene, 0, 0, '', 10, '#2b1e08').setOrigin(.5).setDepth(955).setVisible(false);
    this.tags = Array.from({ length: 3 }, () => text(scene, 0, 0, 'NEW WEAPON', 8, '#10141a').setOrigin(.5).setDepth(955).setVisible(false));
  }

  /** Vertical offset (px) of the row while it slides in; 0 once it has arrived. */
  slide(now: number): number {
    const t = Math.max(0, Math.min(1, (now - this.opening) / SLIDE_MS));
    return SLIDE_PX * (1 - t) * (1 - t);
  }

  /** Width of a card's square icon well. */
  iconBox(face: CardFace): number {
    // Narrow phone cards keep room for the words.
    return face.w < 110 ? 22 : Math.min(40, face.h - 12);
  }

  begin(now: number, visible: boolean) {
    if (visible && !this.showing) this.opening = now;
    this.showing = visible;
    this.icons.forEach(icon => icon.setVisible(false));
    this.ready.setVisible(false);
    this.tags.forEach(t => t.setVisible(false));
  }

  confirm(face: CardFace, now: number, evolution: boolean) {
    this.picked = { face, at: now, evolution };
  }

  tray(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, waiting: number, now: number) {
    const age = now - this.opening;
    // Strong glow while new, then a slow steady pulse so it never nags during a long fight.
    const pulse = age < CALM_MS ? .55 + .45 * Math.abs(Math.sin(age / 180)) : .5 + .2 * Math.sin(age / 700);
    if (age < CALM_MS) for (let i = 3; i >= 1; i--) {
      g.lineStyle(2, gold, pulse * .16 * (4 - i)).strokeRoundedRect(x - i * 2.5, y - i * 2.5, w + i * 5, h + i * 5, 6 + i);
    }
    g.fillStyle(0x17130c, .96).fillRoundedRect(x, y, w, h, 5);
    g.lineStyle(1.5, gold, .45 + .5 * pulse).strokeRoundedRect(x, y, w, h, 5);
    g.lineStyle(1, 0x6a5532, .9).lineBetween(x + 6, y + 19, x + w - 6, y + 19);
    if (waiting > 1) {
      // Count pill on the tray itself, right end of the header line.
      this.ready.setVisible(true).setText(`${waiting} READY`);
      const pw = this.ready.width + 12, px = x + w - 6 - pw;
      g.fillStyle(gold, .95).fillRoundedRect(px, y + 3, pw, 14, 7);
      this.ready.setPosition(px + pw / 2, y + 10);
    }
  }

  finish(g: Phaser.GameObjects.Graphics, now: number) {
    if (!this.picked) return;
    const { x, y, w, h } = this.picked.face;
    const t = (now - this.picked.at) / 240;
    if (t >= 1) { this.picked = null; return; }
    const a = 1 - t;
    const light = this.picked.evolution ? gold : 0xe6eef3;
    g.lineStyle(1.5, light, a * .9).strokeRoundedRect(x + 2, y + 2, w - 4, h - 4, 4);
    g.lineStyle(2, light, a).lineBetween(x + 5, y + 3, x + 8 + (w - 16) * t, y + 3);
  }

  draw(g: Phaser.GameObjects.Graphics, slot: number, card: number, face: CardFace, tier: number, slots: number, now: number) {
    const { x, y, w, h } = face;
    const evolve = isEvolveCard(card), weapon = isWeaponCard(card);
    // Slot colour (owner, 13 December 2026): Primary orange, Alt purple, Defense blue, Deploy green.
    const slotIndex = weapon ? card - WEAPON_CARD : SLOTS.findIndex(sl => sl.track === card), slotColour = SLOTS[slotIndex]?.colour;
    const colour = evolve ? gold : slotColour ?? steel, box = this.iconBox(face);
    g.fillStyle(evolve ? 0x3a2d17 : 0x2b2a26, 1).fillRoundedRect(x, y, w, h, 4);
    g.lineStyle(1.5, gold, evolve ? 1 : .7).strokeRoundedRect(x + .5, y + .5, w - 1, h - 1, 4);
    g.lineStyle(1, gold, .55).lineBetween(x + 6, y + 2.5, x + w - 6, y + 2.5);
    g.fillStyle(0x14171b, 1).fillRoundedRect(x + 5, y + 6, box, h - 12, 3);
    g.lineStyle(weapon ? 2 : 1, evolve ? 0x9a7a45 : slotColour ?? 0x6b5d42, weapon ? 1 : .8).strokeRoundedRect(x + 5, y + 6, box, h - 12, 3);
    if (slotColour !== undefined) g.fillStyle(slotColour, .9).fillRect(x + 1.5, y + 7, 2.5, h - 14);
    if (weapon) {
      // A new weapon card wears a tag in its slot colour on the top edge.
      const tag = this.tags[slot], tw = w < 110 ? 54 : 66, th = w < 110 ? 11 : 13;
      g.fillStyle(slotColour ?? gold, 1).fillRoundedRect(x + w / 2 - tw / 2, y - th / 2, tw, th, th / 2);
      tag.setVisible(true).setFontSize(w < 110 ? 7 : 8).setPosition(x + w / 2, y);
    }
    const cx = x + 5 + box / 2, cy = y + h / 2;
    const key = evolve ? evolutionArt[card - 10] : undefined;
    const icon = this.icons[slot];
    if (key && icon.scene.textures.exists(key)) {
      icon.setTexture(key).setPosition(cx, cy).setVisible(true);
      const scale = Math.min((box - 6) / icon.frame.width, (h - 18) / icon.frame.height);
      icon.setDisplaySize(icon.frame.width * scale, icon.frame.height * scale);
    } else this.glyph(g, weapon ? SLOTS[slotIndex].track : card, cx, cy, colour, Math.min(1.5, box / 26));
    if (!evolve) {
      for (let i = 0; i < slots; i++) {
        const px = x + box + (w < 110 ? 9 : 11) + i * 9;
        g.fillStyle(colour, i < tier ? .95 : .26).fillRect(px, y + h - 8, 6, 2);
      }
    }
    const age = now - this.opening - slot * 30;
    if (age >= 0 && age < 420) {
      g.lineStyle(2, 0xfff1cf, (1 - age / 420) * .9).strokeRoundedRect(x + 1, y + 1, w - 2, h - 2, 4);
    }
  }

  private glyph(g: Phaser.GameObjects.Graphics, card: number, x: number, y: number, colour: number, k = 1) {
    const point = (u: number, v: number) => ({ x: x + u * k, y: y + v * k });
    const rect = (u: number, v: number, w: number, h: number) => g.fillRect(x + u * k, y + v * k, w * k, h * k);
    const shapes: Record<number, [number, number][]> = {
      0: [[-10,-4],[-6,-7],[-4,-3],[-2,-6],[2,-6],[4,-3],[6,-7],[10,-4],[9,3],[5,3],[2,7],[-2,7],[-5,3],[-9,3]],
      1: [[-8,-9],[8,-9],[8,-1],[5,5],[0,10],[-5,5],[-8,-1]],
      2: [[-10,-4],[-6,-6],[1,-6],[1,-3],[9,-3],[9,1],[2,1],[2,4],[-3,4],[-3,7],[-8,7],[-8,2],[-10,2]],
      3: [[0,-10],[4,-4],[4,4],[8,8],[2,6],[-2,6],[-8,8],[-4,4],[-4,-4]],
      4: [[-3,-6],[0,-9],[3,-6],[7,-5],[6,-2],[9,0],[6,3],[6,6],[2,6],[0,9],[-3,6],[-6,6],[-6,2],[-9,0],[-6,-2],[-6,-6]],
    };
    const pts = (shapes[card] ?? [[0,-11],[8,6],[5,9],[0,6],[-5,9],[-8,6]]).map(([u, v]) => point(u, v));
    g.fillStyle(colour, 1).fillPoints(pts, true);
    g.lineStyle(1, 0xe5edf3, .75).strokePoints(pts, true);
    g.fillStyle(0x303943, 1);
    switch (card) {
      case 0:
        rect(-7, -2, 3, 2); rect(4, -2, 3, 2); rect(-2, -4, 4, 6);
        break;
      case 1:
        g.fillPoints([point(-5, -6), point(5, -6), point(4, 1), point(0, 6), point(-4, 1)], true);
        g.lineStyle(1, 0xd8e4eb, 1).lineBetween(x, y - 4 * k, x, y + 3 * k);
        break;
      case 2:
        rect(-7, -3, 5, 3); rect(1, -1, 7, 1); rect(-7, 3, 3, 2);
        break;
      case 3:
        rect(-3, -2, 6, 2); rect(-2, 3, 4, 2);
        break;
      case 4:
        g.fillCircle(x, y, 4 * k);
        g.fillStyle(0xe5edf3, 1); rect(-1, -1, 2, 2);
        break;
    }
  }
}
