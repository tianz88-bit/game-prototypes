import type Phaser from 'phaser';
import type { KillWeapon } from '../../sim/killWeapons';
import { text } from '../scenes/common';

// Kill feed (owner, 17 December 2026: "the classic who killed who with what panels like CS"): one row
// per kill, killer, weapon icon, victim, stacked at the top right with the newest at the bottom. Rows
// slide up as old ones fade. Our own kills get a bright frame and our deaths a red one.

export interface FeedEntry { killerId: number; killer: string; killerSide: number; victimId: number; victim: string; victimSide: number; weapon: KillWeapon; at: number }

const LIFE_MS = 6000, FADE_MS = 700, IN_MS = 180, ROW_H = 20, GAP = 3, ICON_W = 26;
const sideCss = (side: number, mine: boolean): string => mine ? '#9fefff' : side === 1 ? '#ff9aa0' : side === 2 ? '#9fd2ff' : '#e6edf5';

interface Row { g: Phaser.GameObjects.Graphics; killer: Phaser.GameObjects.Text; victim: Phaser.GameObjects.Text; icon: Phaser.GameObjects.Graphics; y: number; key: string }

export class KillFeed {
  private rows = new Map<string, Row>();

  constructor(private readonly scene: Phaser.Scene, private readonly depth = 956) {}

  /** Draw the feed with its right edge at `right` and its first row's top at `top`. */
  draw(entries: readonly FeedEntry[], myId: number, right: number, top: number, now: number, maxRows: number): void {
    const live = entries.filter((e) => now - e.at < LIFE_MS).slice(-maxRows);
    const id = (e: FeedEntry): string => `${e.at}:${e.victimId}:${e.victim}`;
    const keep = new Set(live.map(id));
    for (const [k, row] of this.rows) if (!keep.has(k)) { this.destroyRow(row); this.rows.delete(k); }
    live.forEach((e, i) => {
      const target = top + i * (ROW_H + GAP);
      let row = this.rows.get(id(e));
      if (!row) {
        const s = this.scene;
        row = {
          y: target + ROW_H, key: '',
          g: s.add.graphics().setDepth(this.depth),
          icon: s.add.graphics().setDepth(this.depth + 1),
          killer: text(s, 0, 0, '', 11).setOrigin(1, 0.5).setDepth(this.depth + 1).setFontStyle('bold'),
          victim: text(s, 0, 0, '', 11).setOrigin(1, 0.5).setDepth(this.depth + 1).setFontStyle('bold'),
        };
        this.rows.set(id(e), row);
      }
      row.y += (target - row.y) * 0.25;
      if (Math.abs(target - row.y) < 0.3) row.y = target;
      const age = now - e.at, alpha = Math.min(1, age / IN_MS, (LIFE_MS - age) / FADE_MS);
      const mineKill = e.killerId === myId, mineDeath = e.victimId === myId;
      const key = `${e.killer}|${e.victim}|${e.weapon}|${mineKill}|${mineDeath}`;
      if (row.key !== key) {
        row.key = key;
        row.killer.setText(e.killer ? cut(e.killer) : '').setColor(sideCss(e.killerSide, mineKill));
        row.victim.setText(cut(e.victim)).setColor(sideCss(e.victimSide, mineDeath));
      }
      // Right to left: victim, icon, killer (a crash or a rock has no killer).
      const cy = row.y + ROW_H / 2;
      const vw = row.victim.width, kw = e.killer ? row.killer.width : 0;
      const width = 10 + vw + 6 + ICON_W + (kw ? 6 + kw : 0) + 10, left = right - width;
      row.victim.setPosition(right - 10, cy).setAlpha(alpha);
      const iconX = right - 10 - vw - 6 - ICON_W / 2;
      row.killer.setPosition(iconX - ICON_W / 2 - 6, cy).setAlpha(alpha).setVisible(!!e.killer);
      const g = row.g.clear().setAlpha(alpha);
      g.fillStyle(mineDeath ? 0x3a1118 : mineKill ? 0x10314a : 0x081426, mineKill || mineDeath ? 0.86 : 0.7).fillRoundedRect(left, row.y, width, ROW_H, 4);
      if (mineKill || mineDeath) g.lineStyle(1.5, mineDeath ? 0xff6b6b : 0x5fe3ff, 0.95).strokeRoundedRect(left + 0.5, row.y + 0.5, width - 1, ROW_H - 1, 4);
      weaponIcon(row.icon.clear().setAlpha(alpha), e.weapon, iconX, cy);
    });
  }

  /** Height (px) the feed takes for these entries now: what sits below it moves down by this much. */
  height(entries: readonly FeedEntry[], now: number, maxRows: number): number {
    const n = Math.min(maxRows, entries.filter((e) => now - e.at < LIFE_MS).length);
    return n ? n * (ROW_H + GAP) - GAP : 0;
  }

  clear(): void {
    for (const row of this.rows.values()) this.destroyRow(row);
    this.rows.clear();
  }

  private destroyRow(row: Row): void {
    row.g.destroy(); row.icon.destroy(); row.killer.destroy(); row.victim.destroy();
  }
}

const cut = (name: string): string => name.length > 14 ? name.slice(0, 13) + '…' : name;

/** Small white weapon glyphs, about 22 by 12, centred on (x, y). */
export function weaponIcon(g: Phaser.GameObjects.Graphics, weapon: KillWeapon, x: number, y: number): void {
  const ink = 0xf1f6fb, hot = 0xffb35c;
  g.fillStyle(ink, 1).lineStyle(1.6, ink, 1);
  if (weapon === 'gun') {
    // Two tracer rounds.
    for (const dy of [-3, 3]) { g.fillRoundedRect(x - 9, y + dy - 1.3, 12, 2.6, 1.3); g.fillStyle(hot, 1).fillCircle(x + 6, y + dy, 1.8).fillStyle(ink, 1); }
  } else if (weapon === 'missile') {
    g.fillRoundedRect(x - 7, y - 2.2, 14, 4.4, 2.2);
    g.fillTriangle(x + 7, y - 2.2, x + 11, y, x + 7, y + 2.2);
    g.fillTriangle(x - 7, y - 2, x - 10, y - 5, x - 4, y - 2);
    g.fillTriangle(x - 7, y + 2, x - 10, y + 5, x - 4, y + 2);
    g.fillStyle(hot, 1).fillTriangle(x - 10, y - 1.5, x - 14, y, x - 10, y + 1.5);
  } else if (weapon === 'mine') {
    g.fillCircle(x, y, 4.2);
    for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; g.lineBetween(x + Math.cos(a) * 4, y + Math.sin(a) * 4, x + Math.cos(a) * 7, y + Math.sin(a) * 7); }
    g.fillStyle(hot, 1).fillCircle(x, y, 1.6);
  } else if (weapon === 'chain') {
    g.lineStyle(2, 0x9fe6ff, 1).beginPath().moveTo(x - 10, y - 4).lineTo(x - 3, y + 1).lineTo(x - 1, y - 3).lineTo(x + 5, y + 3).lineTo(x + 3, y - 1).lineTo(x + 10, y + 4).strokePath();
  } else if (weapon === 'ram') {
    // A ship's nose hitting a wall.
    g.fillTriangle(x - 9, y - 5, x + 2, y, x - 9, y + 5);
    g.fillStyle(hot, 1);
    for (const dy of [-5, 0, 5]) g.fillRect(x + 5, y + dy - 1, 4, 2);
  } else if (weapon === 'rock') {
    g.fillPoints([{ x: x - 7, y: y - 1 }, { x: x - 3, y: y - 6 }, { x: x + 4, y: y - 5 }, { x: x + 8, y: y }, { x: x + 4, y: y + 5 }, { x: x - 4, y: y + 5 }], true);
    g.fillStyle(0x081426, 0.6).fillCircle(x + 1, y - 1, 1.6).fillCircle(x - 3, y + 2, 1.1);
  } else {
    // Turret: a base and a barrel.
    g.fillRoundedRect(x - 6, y + 1, 12, 5, 2);
    g.fillCircle(x, y, 4);
    g.fillRect(x, y - 1.3, 10, 2.6);
  }
}
