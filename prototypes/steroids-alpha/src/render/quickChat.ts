import type Phaser from 'phaser';
import { QUICK_COUNT, QUICK_LINES, isQuickEmote, quickText } from '../../sim/quickChat';
import { text } from '../scenes/common';
import { flightButton, panel, UI } from './ui';

// Chat view (owner, 18 December 2026; BRIEF.md "Chat and social hub"). Placeholder look:
//  - a pick panel under the CHAT button: preset lines and emotes, and in chat rooms (the Space Tavern
//    and clan home planets) a typing row on top;
//  - a bubble over the speaker's ship;
//  - one feed under the mineral panel with quick lines and typed lines, newest at the bottom.
// Play never stops: the panel takes taps only inside itself, and the feed takes none unless the panel
// is open (then a tap on a typed line offers Mute and Report).

export interface QuickPick { entry: number; x: number; y: number; w: number; h: number }
export interface ScreenPoint { x: number; y: number; visible: boolean }
export interface Rect { x: number; y: number; w: number; h: number }
/** One feed row: a quick line or a typed line (mid set). `at` is performance.now() of arrival. */
export interface FeedLine { key: string; id: number; name: string; text: string; at: number; mid?: number }
/** A typed line on screen, for taps (centre and size). */
export interface FeedHit extends Rect { mid: number; id: number; name: string }
export interface PanelLayout extends Rect { picks: QuickPick[]; input: Rect | null; send: Rect | null }
export type PopupButton = { id: 'mute' | 'report' | 'cancel'; x: number; y: number; w: number; h: number };

const FADE_MS = 500;

/**
 * Panel geometry, right-aligned under `anchor`: in chat rooms a typing row (box and SEND), then four
 * rows of three preset lines, then one row of six emotes.
 */
export function quickPanelLayout(w: number, h: number, touch: boolean, anchor: { x: number; y: number; w: number }, typing = false): PanelLayout {
  // Short screens (phones held sideways) get tighter rows, so the panel stays clear of the level cards.
  const short = h < 500, pad = 8, gap = short ? 4 : 6;
  const rowH = short ? (typing ? 22 : 25) : touch ? 30 : 28, emoteH = short ? (typing ? 26 : 29) : touch ? 36 : 32, typeH = short ? 30 : 34;
  const width = Math.min(touch ? 330 : 360, w - 24);
  const right = Math.min(w - 12, Math.max(12 + width, anchor.x + anchor.w / 2));
  const top0 = typing ? typeH + gap : 0, height = pad * 2 + top0 + rowH * 4 + gap * 4 + emoteH;
  // Below the header and the objective tag under it.
  const x = right - width, y = Math.min(anchor.y + 50, Math.max(8, h - 12 - height));
  const cw = (width - pad * 2 - gap * 2) / 3, ew = (width - pad * 2 - gap * 5) / 6, sendW = touch ? 64 : 76;
  const picks: QuickPick[] = [];
  for (let i = 0; i < QUICK_LINES.length; i++) {
    const c = i % 3, r = Math.floor(i / 3);
    picks.push({ entry: i, x: x + pad + c * (cw + gap) + cw / 2, y: y + pad + top0 + r * (rowH + gap) + rowH / 2, w: cw, h: rowH });
  }
  for (let i = QUICK_LINES.length; i < QUICK_COUNT; i++) {
    const c = i - QUICK_LINES.length;
    picks.push({ entry: i, x: x + pad + c * (ew + gap) + ew / 2, y: y + pad + top0 + 4 * (rowH + gap) + emoteH / 2, w: ew, h: emoteH });
  }
  const input = typing ? { x: x + pad, y: y + pad, w: width - pad * 2 - gap - sendW, h: typeH } : null;
  const send = typing ? { x: x + width - pad - sendW, y: y + pad, w: sendW, h: typeH } : null;
  return { x, y, w: width, h: height, picks, input, send };
}

export class QuickChatView {
  private panelTexts: Phaser.GameObjects.Text[] = [];
  private inputText: Phaser.GameObjects.Text;
  private sendText: Phaser.GameObjects.Text;
  private bubbles = new Map<number, { g: Phaser.GameObjects.Graphics; t: Phaser.GameObjects.Text; key: string }>();
  private feed: Phaser.GameObjects.Text[] = [];
  private feedG: Phaser.GameObjects.Graphics;
  /** The panel's own layer, above the HUD markers (hot zone, off-screen pilots) that share the overlay. */
  private panelG: Phaser.GameObjects.Graphics;
  private popupG: Phaser.GameObjects.Graphics;
  private popupTexts: Phaser.GameObjects.Text[] = [];

  constructor(private readonly scene: Phaser.Scene) {
    this.feedG = scene.add.graphics().setDepth(954);
    this.panelG = scene.add.graphics().setDepth(956);
    this.popupG = scene.add.graphics().setDepth(960);
    this.inputText = text(scene, 0, 0, '', 13, '#e9f1ff').setOrigin(0, 0.5).setDepth(958).setVisible(false);
    this.sendText = text(scene, 0, 0, 'SEND', 12).setOrigin(0.5).setDepth(958).setFontStyle('bold').setVisible(false);
  }

  /**
   * Draw the pick panel on `g`. typed: what is in the box (null: no typing row here); focused: the box
   * has the keyboard. Returns the layout (picks for taps and the gamepad cursor, the box, SEND).
   */
  drawPanel(_overlay: Phaser.GameObjects.Graphics, w: number, h: number, touch: boolean, anchor: { x: number; y: number; w: number }, cooling: boolean, typed: string | null = null, focused = false, placeholder = ''): PanelLayout {
    const lay = quickPanelLayout(w, h, touch, anchor, typed !== null);
    const g = this.panelG.clear();
    panel(g, lay.x, lay.y, lay.w, lay.h, UI.uiAccent);
    while (this.panelTexts.length < QUICK_COUNT) this.panelTexts.push(text(this.scene, 0, 0, '', 11).setOrigin(0.5).setDepth(958).setFontStyle('bold'));
    const short = h < 500;
    lay.picks.forEach((p, i) => {
      flightButton(g, p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, false, cooling);
      this.panelTexts[i].setVisible(true).setText(quickText(p.entry) ?? '').setPosition(p.x, p.y).setFontSize(isQuickEmote(p.entry) ? (short ? 15 : 18) : touch && !short ? 12 : 11).setAlpha(cooling ? 0.5 : 1);
    });
    if (lay.input && lay.send && typed !== null) {
      const b = lay.input;
      g.fillStyle(0x040c18, 0.95).fillRoundedRect(b.x, b.y, b.w, b.h, 6);
      g.lineStyle(1.5, focused ? 0x76ecff : 0x53667a, 0.9).strokeRoundedRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1, 6);
      const caret = focused && Math.floor(performance.now() / 530) % 2 === 0 ? '▌' : '';
      this.inputText.setVisible(true).setPosition(b.x + 9, b.y + b.h / 2).setColor(typed || focused ? '#e9f1ff' : '#7f93a6');
      // The end of a long line stays in view as it is typed.
      let shown = typed + caret;
      this.inputText.setText(shown || placeholder);
      while (shown.length > 1 && this.inputText.width > b.w - 18) { shown = '…' + shown.slice(2); this.inputText.setText(shown); }
      const s = lay.send;
      flightButton(g, s.x, s.y, s.w, s.h, !!typed.trim());
      this.sendText.setVisible(true).setPosition(s.x + s.w / 2, s.y + s.h / 2);
    } else {
      this.inputText.setVisible(false);
      this.sendText.setVisible(false);
    }
    return lay;
  }

  hidePanel(): void {
    this.panelG.clear();
    this.panelTexts.forEach((t) => t.setVisible(false));
    this.inputText.setVisible(false);
    this.sendText.setVisible(false);
  }

  /** Speech bubbles over the ships that spoke in the last `lifeMs`. */
  drawBubbles(lines: readonly FeedLine[], at: (id: number) => ScreenPoint | null, now: number, lifeMs: number): void {
    const latest = new Map<number, FeedLine>();
    for (const l of lines) if (now - l.at < lifeMs) latest.set(l.id, l);
    for (const [id, b] of this.bubbles) if (!latest.has(id)) { b.g.destroy(); b.t.destroy(); this.bubbles.delete(id); }
    for (const [id, l] of latest) {
      let b = this.bubbles.get(id);
      if (!b) {
        b = { g: this.scene.add.graphics().setDepth(31), t: text(this.scene, 0, 0, '', 12, '#0b1628').setOrigin(0.5).setDepth(32).setFontStyle('bold').setWordWrapWidth(200, true).setAlign('center'), key: '' };
        this.bubbles.set(id, b);
      }
      if (b.key !== l.key) {
        b.key = l.key;
        b.t.setText(l.text).setFontSize(Array.from(l.text).length === 1 ? 20 : 12);
      }
      const p = at(id), age = now - l.at, alpha = Math.max(0, Math.min(1, age / 120, (lifeMs - age) / FADE_MS));
      if (!p || !p.visible) { b.g.setVisible(false); b.t.setVisible(false); continue; }
      const bw = b.t.width + 14, bh = b.t.height + 6, cx = p.x, cy = p.y - bh / 2 - 6;
      b.g.setVisible(true).setAlpha(alpha).clear();
      b.g.fillStyle(0xf2f6ff, 0.94).fillRoundedRect(cx - bw / 2, cy - bh / 2, bw, bh, 7);
      b.g.fillTriangle(cx - 5, cy + bh / 2 - 1, cx + 5, cy + bh / 2 - 1, cx, cy + bh / 2 + 6);
      b.t.setVisible(true).setAlpha(alpha).setPosition(cx, cy);
    }
  }

  /**
   * The feed under the mineral panel at (x, top), newest at the bottom, each line wrapped to `width`.
   * open: the chat panel is open (no fading, a backdrop, typed lines tappable).
   */
  drawFeed(lines: readonly FeedLine[], myId: number, x: number, top: number, width: number, now: number, lifeMs: number, rows: number, open: boolean): FeedHit[] {
    const live = (open ? lines : lines.filter((l) => now - l.at < lifeMs)).slice(-rows);
    while (this.feed.length < rows) this.feed.push(text(this.scene, 0, 0, '', 11, '#dfe8ff').setOrigin(0, 0).setDepth(955).setStroke('#081426', 3));
    this.feedG.clear();
    const hits: FeedHit[] = [];
    const placed: { t: Phaser.GameObjects.Text; l: FeedLine; alpha: number; y: number }[] = [];
    let y = top;
    this.feed.forEach((t, i) => {
      const l = live[i];
      if (!l) { t.setVisible(false); return; }
      const age = now - l.at, alpha = open ? 1 : Math.max(0, Math.min(1, age / 120, (lifeMs - age) / FADE_MS));
      const mine = l.id === myId, who = mine ? 'You' : l.name || 'Pilot';
      t.setVisible(true).setWordWrapWidth(width - 16, true).setText(`${who}: ${l.text}`).setColor(mine ? '#9fefff' : l.mid === undefined ? '#c9d6e4' : '#f2f6ff').setAlpha(alpha);
      placed.push({ t, l, alpha, y });
      y += t.height + 6;
    });
    if (open && placed.length) this.feedG.fillStyle(0x081426, 0.72).fillRoundedRect(x - 4, top - 4, width + 8, y - top + 2, 6);
    for (const { t, l, alpha, y: ry } of placed) {
      t.setPosition(x + 8, ry + 2);
      if (!open) this.feedG.fillStyle(0x081426, 0.6 * alpha).fillRoundedRect(x, ry, t.width + 16, t.height + 4, 4);
      if (open && l.mid !== undefined && l.id !== myId) hits.push({ x: x + width / 2, y: ry + (t.height + 4) / 2, w: width, h: t.height + 6, mid: l.mid, id: l.id, name: l.name });
    }
    return hits;
  }

  /** The Mute / Report / Cancel popup for a tapped line, near (x, y); returns its buttons. */
  drawPopup(name: string, reported: boolean, x: number, y: number, w: number, h: number): PopupButton[] {
    const g = this.popupG.clear();
    const pw = Math.min(300, w - 24), ph = 96, left = Math.max(12, Math.min(w - 12 - pw, x - pw / 2)), top = Math.max(12, Math.min(h - 12 - ph, y + 14));
    panel(g, left, top, pw, ph, UI.uiAccent);
    while (this.popupTexts.length < 4) this.popupTexts.push(text(this.scene, 0, 0, '', 12).setOrigin(0.5).setDepth(961).setFontStyle('bold'));
    this.popupTexts[0].setVisible(true).setText(name || 'Pilot').setPosition(left + pw / 2, top + 20);
    const bw = (pw - 32) / 3;
    const buttons: (PopupButton & { label: string })[] = [
      { id: 'mute', label: 'MUTE' },
      { id: 'report', label: reported ? 'REPORTED' : 'REPORT' },
      { id: 'cancel', label: 'CANCEL' },
    ].map((b, i) => ({ id: b.id as PopupButton['id'], label: b.label, x: left + 12 + (bw + 4) * i + bw / 2, y: top + 62, w: bw, h: 36 }));
    buttons.forEach((b, i) => {
      flightButton(g, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, b.id === 'cancel', b.id === 'report' && reported);
      this.popupTexts[i + 1].setVisible(true).setText(b.label).setPosition(b.x, b.y);
    });
    return buttons.map(({ id, x, y, w, h }) => ({ id, x, y, w, h }));
  }

  hidePopup(): void {
    this.popupG.clear();
    this.popupTexts.forEach((t) => t.setVisible(false));
  }

  clear(): void {
    this.hidePanel();
    this.hidePopup();
    for (const b of this.bubbles.values()) { b.g.destroy(); b.t.destroy(); }
    this.bubbles.clear();
    this.feed.forEach((t) => t.setVisible(false));
    this.feedG.clear();
  }
}
