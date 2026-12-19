import Phaser from 'phaser';
import { logicalSize, toCss } from '../base';
import { intents } from '../input/intents';
import { play } from '../audio/sfx';
import { menuDialog } from '../render/landingLayout';
import { menuButtonFace } from '../render/menuArt';
import { metalPanel } from '../render/ui';
import { FEEDBACK_MAX, sendFeedback, type FeedbackKind } from '../net/feedback';
import { fitCamera, text, titleType } from './common';
import type { Box, Hit } from './settingsPanel';

/** Where the form was opened from, and what to do when it closes. */
export interface FeedbackData { scene: string; planet?: string; onClose?: () => void }

/**
 * One see-through text area over the canvas-drawn box, like the pilot-name field (menu.ts): a tap on
 * the box lands on the real field, so phones open their keyboard. The canvas draws the text.
 */
let area: HTMLTextAreaElement | null = null;
function feedbackField(): HTMLTextAreaElement {
  if (!area) {
    area = document.createElement('textarea');
    area.maxLength = FEEDBACK_MAX;
    area.spellcheck = true;
    area.setAttribute('aria-label', 'Your feedback');
    area.style.cssText =
      'position:fixed;display:none;margin:0;padding:0;border:0;outline:none;background:transparent;resize:none;' +
      'color:transparent;caret-color:transparent;font-size:16px;z-index:5;touch-action:manipulation;';
    (document.getElementById('app') ?? document.body).appendChild(area);
  }
  return area;
}

const KINDS: [FeedbackKind, string][] = [['bug', 'BUG'], ['idea', 'IDEA'], ['other', 'OTHER']];

/**
 * Player feedback form (owner, 18 December 2026: collected in the game, stored by the server). Opens
 * over the menu or the in-flight menu; play goes on underneath. The note goes to the Worker's
 * /feedback and the owner reads it at /manage/feedback. Never blocks: Esc, the × or Cancel close it.
 */
export class FeedbackScene extends Phaser.Scene {
  private data_!: FeedbackData;
  private kind: FeedbackKind = 'bug';
  private hits: Hit[] = [];
  private frame: Box = { x: 0, y: 0, w: 0, h: 0 };
  private box: Box = { x: 0, y: 0, w: 0, h: 0 };
  private body: Phaser.GameObjects.Text | null = null;
  private count: Phaser.GameObjects.Text | null = null;
  private statusText: Phaser.GameObjects.Text | null = null;
  private status = '';
  private sending = false;
  private closeAt = 0;
  private closed = false;
  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') { e.preventDefault(); this.close(); }
    else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void this.send(); }
  };

  constructor() {
    super({ key: 'feedback' });
  }

  init(data: FeedbackData): void {
    this.data_ = data;
    this.closed = false;
    this.sending = false;
    this.status = '';
    this.closeAt = 0;
  }

  create(): void {
    const field = feedbackField();
    field.value = '';
    field.addEventListener('keydown', this.onKeyDown);
    this.layout();
    this.game.events.on('dpr', this.layout, this);
    this.game.events.on('inputdevice', this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off('dpr', this.layout, this);
      this.game.events.off('inputdevice', this.layout, this);
      field.removeEventListener('keydown', this.onKeyDown);
      field.blur();
      field.style.display = 'none';
      if (intents.textBox?.field === field) intents.textBox = null;
      if (!this.closed) { this.closed = true; this.data_.onClose?.(); }
    });
    intents.consume('pause'); intents.consume('primary'); intents.drainTaps();
    // Desktop browsers accept a focus from script, so the player can type at once. Phones wait for a tap.
    if (!intents.touch) setTimeout(() => field.focus(), 0);
  }

  private layout(): void {
    const { w, h } = logicalSize();
    if (w < 16 || h < 16) return;
    this.children.getAll().forEach((child) => child.destroy());
    fitCamera(this);
    const b = menuDialog(w, h);
    b.h = Math.min(h - 24, 330);
    const left = b.x - b.w / 2, top = b.y - b.h / 2, g = this.add.graphics();
    this.frame = b;
    g.fillStyle(0x080b10, 0.8).fillRect(0, 0, w, h);
    metalPanel(g, left, top, b.w, b.h, 'recess');
    const label = (x: number, y: number, s: string, size = 12, c = '#dfe8ff'): Phaser.GameObjects.Text => text(this, x, y, s, size, c).setOrigin(0.5).setDepth(2);
    const button = (x: number, y: number, bw: number, s: string, on = false): Box => { const box = { x, y, w: bw, h: 44 }; menuButtonFace(g, box, on ? 'selected' : 'secondary'); label(x, y, s, 13).setFontStyle('bold'); return box; };
    titleType(label(left + 18, top + 23, 'Feedback', 18)).setOrigin(0, 0.5);
    const close = { x: left + b.w - 26, y: top + 24, w: 44, h: 40 };
    metalPanel(g, close.x - 22, top + 4, 44, 40);
    label(close.x, close.y, '×', 23);
    this.hits = [{ ...close, act: () => this.close() }];
    // What kind of note.
    const kw = (b.w - 40) / KINDS.length;
    for (const [i, [id, name]] of KINDS.entries())
      this.hits.push({ ...button(left + 20 + kw * (i + 0.5), top + 72, kw - 6, name, this.kind === id), act: () => { this.kind = id; play('tap'); } });
    // The text box, with the see-through field on top of it.
    const rowY = top + b.h - 32, statusY = rowY - 34;
    const boxTop = top + 102, boxH = Math.max(48, statusY - 14 - boxTop);
    this.box = { x: b.x, y: boxTop + boxH / 2, w: b.w - 40, h: boxH };
    metalPanel(g, left + 20, boxTop, b.w - 40, boxH, 'recess');
    this.body = text(this, left + 30, boxTop + 8, '', 13, '#e9f1ff').setDepth(2).setWordWrapWidth(b.w - 60, true).setLineSpacing(2);
    this.count = text(this, left + b.w - 26, boxTop + boxH - 6, '', 10, '#8fa2b4').setOrigin(1, 1).setDepth(2);
    const field = feedbackField();
    Object.assign(field.style, { display: 'block', left: `${toCss(left + 20)}px`, top: `${toCss(boxTop)}px`, width: `${toCss(b.w - 40)}px`, height: `${toCss(boxH)}px` });
    intents.textBox = { zone: { x: this.box.x, y: this.box.y, hw: this.box.w / 2, hh: this.box.h / 2 }, field };
    this.statusText = label(b.x, statusY, '', 11, '#9fb5c7').setWordWrapWidth(b.w - 40).setAlign('center');
    const half = (b.w - 40) / 2;
    this.hits.push({ ...button(left + 20 + half / 2, rowY, half - 6, 'CANCEL' + intents.label(' [ESC]', ' [B]')), act: () => this.close() });
    this.hits.push({ ...button(left + b.w - 20 - half / 2, rowY, half - 6, this.sending ? 'SENDING…' : 'SEND', true), act: () => { void this.send(); } });
    this.refresh();
  }

  /** Redraw the typed text (its last lines when long), the count and the status line. */
  private refresh(): void {
    if (!this.body?.active) return;
    const field = feedbackField(), value = field.value, focused = document.activeElement === field;
    const caret = focused && Math.floor(performance.now() / 530) % 2 === 0 ? '▌' : '';
    if (!value && !focused) {
      this.body.setColor('#7f93a6').setText('What broke, or what would make the game better? Tap here to write.');
    } else {
      this.body.setColor('#e9f1ff');
      const lines = this.body.getWrappedText(value + caret);
      const fit = Math.max(1, Math.floor((this.box.h - 22) / (13 * 1.3 + 2)));
      this.body.setText(lines.slice(-fit).join('\n'));
    }
    this.count?.setText(`${value.length}/${FEEDBACK_MAX}`);
    this.statusText?.setText(this.status || 'Sent with your pilot name, build and device. No account details.');
  }

  private async send(): Promise<void> {
    if (this.sending || this.closeAt) return;
    const message = feedbackField().value.trim();
    if (message.length < 3) { this.status = 'Write a few words first.'; play('tap'); this.refresh(); return; }
    this.sending = true;
    this.status = 'Sending…';
    feedbackField().blur();
    this.layout();
    const r = await sendFeedback(this.kind, message, { scene: this.data_.scene, planet: this.data_.planet });
    if (this.closed) return;
    this.sending = false;
    if (r.ok) { this.status = 'Thanks! Your note was sent.'; feedbackField().value = ''; this.closeAt = performance.now() + 1400; play('tap'); }
    else this.status = r.error;
    this.layout();
  }

  private close(): void {
    if (this.closed) return;
    this.closed = true;
    play('tap');
    this.data_.onClose?.();
    this.scene.stop();
  }

  update(): void {
    if (this.closed) return;
    if (this.closeAt && performance.now() > this.closeAt) { this.close(); return; }
    intents.padMenu = true;
    intents.setFocus(this.hits);
    this.refresh();
    if (intents.consume('pause')) { this.close(); return; }
    intents.consume('primary');
    for (const t of intents.drainTaps()) {
      const f = this.frame;
      if (Math.abs(t.x - f.x) > f.w / 2 || Math.abs(t.y - f.y) > f.h / 2) continue; // never lose a long note to a stray tap
      const hit = this.hits.find((b) => Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.y - b.y) <= b.h / 2);
      if (!hit) continue;
      hit.act();
      if (this.closed) return;
      this.layout();
      return;
    }
  }
}
