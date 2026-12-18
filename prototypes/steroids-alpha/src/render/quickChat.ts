import type Phaser from 'phaser';
import { QUICK_COUNT, QUICK_LINES, isQuickEmote, quickText } from '../../sim/quickChat';
import { text } from '../scenes/common';
import { css, metal, metalPanel } from './ui';

// Chat view (BRIEF.md "Chat and social hub"):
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
export const CHAT_GOLD = 0xf2be83;
export const CHAT_FACE = 0x171e28;
const CHAT_EDGE = 0x9c775c;
const CHAT_SELF = 0x9ed7d1;
const CHAT_REPORT = 0xffa58f;

export function chatButtonFace(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, accent = metal.steel, active = false, dim = false): void {
  g.fillStyle(dim ? 0x20242b : active ? 0x39434a : accent === metal.steel ? 0x2c3743 : 0x382e2a)
    .fillRoundedRect(x, y, w, h, 3);
  g.lineStyle(1, accent, dim ? .26 : active ? .96 : .60)
    .strokeRoundedRect(x + .5, y + .5, w - 1, h - 1, 3);
  if (active) g.fillStyle(accent, .96).fillRect(x + 5, y + 3, w - 10, 2);
}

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
  private composerKey = '';
  private logTitle: Phaser.GameObjects.Text;
  private emptyLog: Phaser.GameObjects.Text;
  private bubbles = new Map<number, { g: Phaser.GameObjects.Graphics; t: Phaser.GameObjects.Text; key: string }>();
  private feed: Phaser.GameObjects.Text[] = [];
  private feedKeys: string[] = [];
  private feedG: Phaser.GameObjects.Graphics;
  /** The panel's own layer, above the HUD markers (hot zone, off-screen pilots) that share the overlay. */
  private panelG: Phaser.GameObjects.Graphics;
  private popupG: Phaser.GameObjects.Graphics;
  private popupTexts: Phaser.GameObjects.Text[] = [];

  constructor(private readonly scene: Phaser.Scene) {
    this.feedG = scene.add.graphics().setDepth(954);
    this.panelG = scene.add.graphics().setDepth(956);
    this.popupG = scene.add.graphics().setDepth(960);
    this.logTitle = text(scene, 0, 0, 'CHAT LOG', 11, css(CHAT_GOLD)).setDepth(955).setFontStyle('bold').setVisible(false);
    this.emptyLog = text(scene, 0, 0, 'No messages yet', 11, metal.muted).setDepth(955).setVisible(false);
    this.inputText = text(scene, 0, 0, '', 13, css(metal.light)).setOrigin(0, 0.5).setDepth(958).setVisible(false);
    this.sendText = text(scene, 0, 0, 'SEND', 12).setOrigin(0.5).setDepth(958).setFontStyle('bold').setVisible(false);
  }

  /**
   * Draw the pick panel on its own layer. typed: what is in the box (null: no typing row here); focused: the box
   * has the keyboard. Returns the layout (picks for taps and the gamepad cursor, the box, SEND).
   */
  drawPanel(_overlay: Phaser.GameObjects.Graphics, w: number, h: number, touch: boolean, anchor: { x: number; y: number; w: number }, cooling: boolean, typed: string | null = null, focused = false, placeholder = ''): PanelLayout {
    const lay = quickPanelLayout(w, h, touch, anchor, typed !== null);
    const g = this.panelG.clear();
    metalPanel(g, lay.x, lay.y, lay.w, lay.h);
    g.fillStyle(CHAT_FACE).fillRoundedRect(lay.x + 4, lay.y + 4, lay.w - 8, lay.h - 8, 3);
    const firstEmote = lay.picks[QUICK_LINES.length];
    const dividerY = firstEmote.y - firstEmote.h / 2 - 2;
    g.lineStyle(1, CHAT_EDGE, .65).lineBetween(lay.x + 8, dividerY, lay.x + lay.w - 8, dividerY);
    while (this.panelTexts.length < QUICK_COUNT) this.panelTexts.push(text(this.scene, 0, 0, '', 11).setOrigin(0.5).setDepth(958).setFontStyle('bold'));
    const short = h < 500;
    lay.picks.forEach((p, i) => {
      const emote = isQuickEmote(p.entry);
      chatButtonFace(g, p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, emote ? CHAT_EDGE : metal.steel, false, cooling);
      const t = this.panelTexts[i], fontSize = emote ? (short ? 15 : 18) : touch && !short ? 12 : 11;
      const colour = css(emote ? CHAT_GOLD : metal.light);
      if (t.style.fontSize !== fontSize + 'px') t.setFontSize(fontSize);
      if (t.style.color !== colour) t.setColor(colour);
      t.setVisible(true).setText(quickText(p.entry) ?? '').setPosition(p.x, p.y).setAlpha(cooling ? .68 : 1);
    });
    if (lay.input && lay.send && typed !== null) {
      const b = lay.input;
      g.fillStyle(0x0e151e).fillRect(b.x, b.y, b.w, b.h);
      g.lineStyle(1, focused ? CHAT_SELF : metal.steel, focused ? 1 : .52)
        .strokeRect(b.x + .5, b.y + .5, b.w - 1, b.h - 1);
      const caret = focused && Math.floor(performance.now() / 530) % 2 === 0 ? '▏' : '';
      const content = focused ? typed + caret : typed || placeholder;
      const key = JSON.stringify([content, b.w]);
      this.inputText.setVisible(true).setPosition(b.x + 9, b.y + b.h / 2);
      const colour = typed || focused ? css(metal.light) : metal.muted;
      if (this.inputText.style.color !== colour) this.inputText.setColor(colour);
      if (key !== this.composerKey) {
        this.composerKey = key;
        const { canvas, context, style } = this.inputText;
        style.syncFont(canvas, context);
        const chars = Array.from(content);
        let shown = content;
        // Leave room for the ellipsis and measure the text before updating the Phaser texture.
        while (chars.length && context.measureText(shown).width > b.w - 18) {
          if (typed) chars.shift();
          else chars.pop();
          const rest = chars.join('');
          shown = typed ? '…' + rest : rest + '…';
        }
        this.inputText.setText(shown);
      }
      const s = lay.send, ready = !!typed.trim();
      chatButtonFace(g, s.x, s.y, s.w, s.h, CHAT_SELF, ready, !ready);
      this.sendText.setVisible(true).setPosition(s.x + s.w / 2, s.y + s.h / 2);
      const sendColour = ready ? css(CHAT_SELF) : metal.muted;
      if (this.sendText.style.color !== sendColour) this.sendText.setColor(sendColour);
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
        b = { g: this.scene.add.graphics().setDepth(31), t: text(this.scene, 0, 0, '', 12, css(metal.light)).setOrigin(0.5).setDepth(32).setFontStyle('bold').setWordWrapWidth(200, true).setAlign('center'), key: '' };
        this.bubbles.set(id, b);
      }
      if (b.key !== l.key) {
        b.key = l.key;
        b.t.setText(l.text).setFontSize(Array.from(l.text).length === 1 ? 20 : 12);
      }
      const p = at(id), age = now - l.at, alpha = Math.max(0, Math.min(1, age / 120, (lifeMs - age) / FADE_MS));
      if (!p || !p.visible) { b.g.setVisible(false); b.t.setVisible(false); continue; }
      const bw = b.t.width + 18, bh = b.t.height + 8, cx = p.x, cy = p.y - bh / 2 - 7;
      const left = cx - bw / 2, top = cy - bh / 2, bottom = top + bh;
      const accent = l.mid !== undefined ? CHAT_SELF : CHAT_GOLD;
      b.g.setVisible(true).setAlpha(alpha).clear();
      b.g.fillStyle(0x0b1016, .76).fillRoundedRect(left, top + 2, bw, bh, 4);
      b.g.fillStyle(CHAT_FACE, .97).fillRoundedRect(left, top, bw, bh, 4);
      b.g.lineStyle(1, accent, .85).strokeRoundedRect(left + .5, top + .5, bw - 1, bh - 1, 4);
      b.g.fillStyle(accent).fillTriangle(cx - 4, bottom, cx + 4, bottom, cx, bottom + 6);
      b.t.setVisible(true).setAlpha(alpha).setPosition(cx, cy);
    }
  }

  /**
   * The feed under the mineral panel at (x, top), newest at the bottom, each line wrapped to `width`.
   * open: the chat panel is open (no fading, a backdrop, typed lines tappable).
   */
  drawFeed(lines: readonly FeedLine[], myId: number, x: number, top: number, width: number, now: number, lifeMs: number, rows: number, open: boolean, maxHeight = Infinity): FeedHit[] {
    const live = (open ? lines : lines.filter((l) => now - l.at < lifeMs)).slice(-rows);
    while (this.feed.length < rows) this.feed.push(text(this.scene, 0, 0, '', 11).setDepth(955));
    this.feedG.clear();
    this.feed.forEach((t) => t.setVisible(false));
    this.logTitle.setVisible(open).setPosition(x + 10, top + 7);
    this.emptyLog.setVisible(open && !live.length).setPosition(x + 10, top + 28);
    const hits: FeedHit[] = [];
    const placed: { t: Phaser.GameObjects.Text; l: FeedLine; alpha: number; h: number }[] = [];
    const header = open ? 24 : 0;
    let used = header + (open ? 4 : 0);
    // Fit the newest wrapped lines first, then paint them in chronological order.
    for (let i = live.length - 1; i >= 0; i--) {
      const l = live[i], t = this.feed[i], age = now - l.at;
      const alpha = open ? 1 : Math.max(0, Math.min(1, age / 120, (lifeMs - age) / FADE_MS));
      const mine = l.id === myId, who = mine ? 'You' : l.name || 'Pilot';
      const key = JSON.stringify([l.key, who, mine, width]);
      if (key !== this.feedKeys[i]) {
        this.feedKeys[i] = key;
        const colour = css(mine ? CHAT_SELF : metal.light);
        if (t.style.wordWrapWidth !== width - 28) t.setWordWrapWidth(width - 28, true);
        if (t.style.color !== colour) t.setColor(colour);
        t.setText(`${who}: ${l.text}`);
      }
      t.setAlpha(alpha);
      const h = Math.max(open ? 26 : 19, t.height + 8);
      if (used + h > maxHeight && placed.length) break;
      placed.push({ t, l, alpha, h });
      used += h;
    }
    if (open) {
      metalPanel(this.feedG, x, top, width, Math.max(52, used + 4));
      this.feedG.lineStyle(1, CHAT_EDGE, .72).lineBetween(x + 9, top + header, x + width - 9, top + header);
    }
    let y = top + header + (open ? 3 : 0);
    for (const { t, l, alpha, h } of placed.reverse()) {
      const mine = l.id === myId, tappable = open && l.mid !== undefined && !mine;
      const rowW = open ? width - 8 : t.width + 24, left = x + (open ? 4 : 0);
      const accent = mine ? CHAT_SELF : l.mid !== undefined ? metal.steel : CHAT_GOLD;
      this.feedG.fillStyle(CHAT_FACE, .91 * alpha).fillRoundedRect(left, y, rowW, h - 2, 3);
      this.feedG.fillStyle(accent, .88 * alpha).fillRect(left + 3, y + 4, 2, h - 10);
      t.setVisible(true).setPosition(left + 9, y + (h - 2 - t.height) / 2);
      if (tappable && l.mid !== undefined) {
        this.feedG.fillStyle(CHAT_GOLD, .84);
        for (let dot = 0; dot < 3; dot++) this.feedG.fillCircle(left + rowW - 13 + dot * 3, y + h / 2, 1);
        hits.push({ x: left + rowW / 2, y: y + h / 2, w: rowW, h, mid: l.mid, id: l.id, name: l.name });
      }
      y += h;
    }
    return hits;
  }

  /** The Mute / Report / Cancel popup for a tapped line, near (x, y); returns its buttons. */
  drawPopup(name: string, reported: boolean, x: number, y: number, w: number, h: number): PopupButton[] {
    const g = this.popupG.clear();
    const pw = Math.min(300, w - 24), ph = 96, left = Math.max(12, Math.min(w - 12 - pw, x - pw / 2)), top = Math.max(12, Math.min(h - 12 - ph, y + 14));
    metalPanel(g, left, top, pw, ph);
    while (this.popupTexts.length < 4) this.popupTexts.push(text(this.scene, 0, 0, '', 12).setOrigin(0.5).setDepth(961).setFontStyle('bold'));
    this.popupTexts[0].setVisible(true).setText(name || 'Pilot').setPosition(left + pw / 2, top + 20).setColor(css(CHAT_GOLD));
    const bw = (pw - 32) / 3;
    const buttons: (PopupButton & { label: string })[] = [
      { id: 'mute', label: 'MUTE' },
      { id: 'report', label: reported ? 'REPORTED' : 'REPORT' },
      { id: 'cancel', label: 'CANCEL' },
    ].map((b, i) => ({ id: b.id as PopupButton['id'], label: b.label, x: left + 12 + (bw + 4) * i + bw / 2, y: top + 62, w: bw, h: 36 }));
    buttons.forEach((b, i) => {
      const accent = b.id === 'report' ? CHAT_REPORT : b.id === 'mute' ? CHAT_GOLD : metal.steel;
      chatButtonFace(g, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, accent, false, b.id === 'report' && reported);
      this.popupTexts[i + 1].setVisible(true).setText(b.label).setPosition(b.x, b.y)
        .setColor(b.id === 'report' && reported ? metal.muted : css(accent));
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
    this.logTitle.setVisible(false);
    this.emptyLog.setVisible(false);
    this.feedG.clear();
  }
}
