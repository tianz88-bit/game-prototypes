import type Phaser from 'phaser';
import { QUICK_COUNT, QUICK_LINES, isQuickEmote, quickText } from '../../sim/quickChat';
import { text } from '../scenes/common';
import { flightButton, panel, UI } from './ui';

// Quick chat (owner, 18 December 2026; BRIEF.md "Chat and social hub", phase 1). Placeholder look:
// a pick panel under the CHAT button, a bubble over the speaker's ship and a small feed under the
// mineral panel. Play never stops: the panel takes taps only inside itself, and the bubbles and the
// feed take none.

export interface QuickChatLine { id: number; name: string; entry: number; at: number }
export interface QuickPick { entry: number; x: number; y: number; w: number; h: number }
export interface ScreenPoint { x: number; y: number; visible: boolean }

const FADE_MS = 500;

/** Panel geometry: four rows of three lines, then one row of six emotes, right-aligned under `anchor`. */
export function quickPanelLayout(w: number, h: number, touch: boolean, anchor: { x: number; y: number; w: number }): { x: number; y: number; w: number; h: number; picks: QuickPick[] } {
  // Short screens (phones held sideways) get tighter rows, so the panel stays clear of the level cards.
  const short = h < 500, pad = 8, gap = short ? 4 : 6, rowH = short ? 25 : touch ? 30 : 28, emoteH = short ? 29 : touch ? 36 : 32;
  const width = Math.min(touch ? 330 : 360, w - 24);
  const right = Math.min(w - 12, Math.max(12 + width, anchor.x + anchor.w / 2));
  // Below the header and the objective tag under it.
  const x = right - width, y = Math.min(anchor.y + 50, Math.max(8, h - 12 - (pad * 2 + rowH * 4 + gap * 4 + emoteH)));
  const cw = (width - pad * 2 - gap * 2) / 3, ew = (width - pad * 2 - gap * 5) / 6;
  const picks: QuickPick[] = [];
  for (let i = 0; i < QUICK_LINES.length; i++) {
    const c = i % 3, r = Math.floor(i / 3);
    picks.push({ entry: i, x: x + pad + c * (cw + gap) + cw / 2, y: y + pad + r * (rowH + gap) + rowH / 2, w: cw, h: rowH });
  }
  for (let i = QUICK_LINES.length; i < QUICK_COUNT; i++) {
    const c = i - QUICK_LINES.length;
    picks.push({ entry: i, x: x + pad + c * (ew + gap) + ew / 2, y: y + pad + 4 * (rowH + gap) + emoteH / 2, w: ew, h: emoteH });
  }
  return { x, y, w: width, h: pad * 2 + rowH * 4 + gap * 4 + emoteH, picks };
}

export class QuickChatView {
  private panelTexts: Phaser.GameObjects.Text[] = [];
  private bubbles = new Map<number, { g: Phaser.GameObjects.Graphics; t: Phaser.GameObjects.Text; key: string }>();
  private feed: Phaser.GameObjects.Text[] = [];
  private feedG: Phaser.GameObjects.Graphics;

  constructor(private readonly scene: Phaser.Scene) {
    this.feedG = scene.add.graphics().setDepth(954);
  }

  /** Draw the pick panel on `g`; returns its picks (for taps and the gamepad cursor) and its zone. */
  drawPanel(g: Phaser.GameObjects.Graphics, w: number, h: number, touch: boolean, anchor: { x: number; y: number; w: number }, cooling: boolean): ReturnType<typeof quickPanelLayout> {
    const lay = quickPanelLayout(w, h, touch, anchor);
    panel(g, lay.x, lay.y, lay.w, lay.h, UI.uiAccent);
    while (this.panelTexts.length < QUICK_COUNT) this.panelTexts.push(text(this.scene, 0, 0, '', 11).setOrigin(0.5).setDepth(958).setFontStyle('bold'));
    lay.picks.forEach((p, i) => {
      flightButton(g, p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, false, cooling);
      this.panelTexts[i].setVisible(true).setText(quickText(p.entry) ?? '').setPosition(p.x, p.y).setFontSize(isQuickEmote(p.entry) ? 18 : touch ? 12 : 11).setAlpha(cooling ? 0.5 : 1);
    });
    return lay;
  }

  hidePanel(): void {
    this.panelTexts.forEach((t) => t.setVisible(false));
  }

  /** Speech bubbles over the ships that spoke in the last `lifeMs`. */
  drawBubbles(lines: readonly QuickChatLine[], at: (id: number) => ScreenPoint | null, now: number, lifeMs: number): void {
    const latest = new Map<number, QuickChatLine>();
    for (const l of lines) if (now - l.at < lifeMs) latest.set(l.id, l);
    for (const [id, b] of this.bubbles) if (!latest.has(id)) { b.g.destroy(); b.t.destroy(); this.bubbles.delete(id); }
    for (const [id, l] of latest) {
      let b = this.bubbles.get(id);
      if (!b) {
        b = { g: this.scene.add.graphics().setDepth(31), t: text(this.scene, 0, 0, '', 12, '#0b1628').setOrigin(0.5).setDepth(32).setFontStyle('bold'), key: '' };
        this.bubbles.set(id, b);
      }
      const key = `${l.at}:${l.entry}`;
      if (b.key !== key) { b.key = key; b.t.setText(quickText(l.entry) ?? '').setFontSize(isQuickEmote(l.entry) ? 20 : 12); }
      const p = at(id), age = now - l.at, alpha = Math.max(0, Math.min(1, age / 120, (lifeMs - age) / FADE_MS));
      if (!p || !p.visible) { b.g.setVisible(false); b.t.setVisible(false); continue; }
      const bw = b.t.width + 14, bh = b.t.height + 6, cx = p.x, cy = p.y - bh / 2 - 6;
      b.g.setVisible(true).setAlpha(alpha).clear();
      b.g.fillStyle(0xf2f6ff, 0.94).fillRoundedRect(cx - bw / 2, cy - bh / 2, bw, bh, 7);
      b.g.fillTriangle(cx - 5, cy + bh / 2 - 1, cx + 5, cy + bh / 2 - 1, cx, cy + bh / 2 + 6);
      b.t.setVisible(true).setAlpha(alpha).setPosition(cx, cy);
    }
  }

  /** The feed: "Name: line", newest at the bottom, under the mineral panel at (x, top). */
  drawFeed(lines: readonly QuickChatLine[], myId: number, x: number, top: number, now: number, lifeMs: number, rows: number): void {
    const live = lines.filter((l) => now - l.at < lifeMs).slice(-rows);
    while (this.feed.length < rows) this.feed.push(text(this.scene, 0, 0, '', 11, '#dfe8ff').setOrigin(0, 0).setDepth(955).setStroke('#081426', 3));
    this.feedG.clear();
    this.feed.forEach((t, i) => {
      const l = live[i];
      if (!l) { t.setVisible(false); return; }
      const age = now - l.at, alpha = Math.max(0, Math.min(1, age / 120, (lifeMs - age) / FADE_MS));
      const who = l.id === myId ? 'You' : l.name || 'Pilot';
      t.setVisible(true).setText(`${who}: ${quickText(l.entry) ?? ''}`).setColor(l.id === myId ? '#9fefff' : '#dfe8ff').setPosition(x + 8, top + i * 19 + 2).setAlpha(alpha);
      this.feedG.fillStyle(0x081426, 0.6 * alpha).fillRoundedRect(x, top + i * 19, t.width + 16, 17, 4);
    });
  }

  clear(): void {
    this.hidePanel();
    for (const b of this.bubbles.values()) { b.g.destroy(); b.t.destroy(); }
    this.bubbles.clear();
    this.feed.forEach((t) => t.setVisible(false));
    this.feedG.clear();
  }
}
