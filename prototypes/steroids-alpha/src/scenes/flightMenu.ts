import Phaser from 'phaser';
import { logicalSize } from '../base';
import { intents } from '../input/intents';
import { play } from '../audio/sfx';
import { menuDialog } from '../render/landingLayout';
import { menuButtonFace } from '../render/menuArt';
import { metalPanel } from '../render/ui';
import { fitCamera, text, titleType } from './common';
import { chatTab, controlsTab, feedbackTab, settingsHeight, settingsTabs, soundTab } from './settingsPanel';
import type { Box, Hit, PanelKit } from './settingsPanel';

/** What flight hands the menu: an optional way out of the run, and what to do when it closes. */
export interface FlightMenuData {
  /** The planet being flown, sent with feedback. */
  planet?: string;
  /** Leave the lesson or the Arena match; asks for a second press first when confirm is set. */
  leave?: { label: string; confirm: boolean; run: () => void };
  onClose: () => void;
}

/**
 * The in-flight menu (owner, 17 December 2026: "menu should be accessible during gameplay"). Opens
 * over flight on Esc, Start or the MENU button; the run goes on underneath (it is multiplayer), but
 * flight holds the ship's input neutral while it shows. Controls and Sound are the main menu's tabs
 * (settingsPanel.ts). Esc, B or Start closes it, as does a tap outside the dialog.
 */
export class FlightMenuScene extends Phaser.Scene {
  private data_!: FlightMenuData;
  private tab: 'controls' | 'sound' | 'chat' | 'feedback' = 'controls';
  private hits: Hit[] = [];
  private frame: Box = { x: 0, y: 0, w: 0, h: 0 };
  private leaveArmedAt = -1e9;
  private closed = false;

  constructor() {
    super({ key: 'flight-menu' });
  }

  init(data: FlightMenuData): void {
    this.data_ = data;
    this.closed = false;
    this.leaveArmedAt = -1e9;
  }

  create(): void {
    this.layout();
    this.game.events.on('dpr', this.layout, this);
    this.game.events.on('inputdevice', this.layout, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.game.events.off('dpr', this.layout, this);
      this.game.events.off('inputdevice', this.layout, this);
      // The run ended or the menu closed: a feedback form opened from here goes with it.
      if (this.scene.isActive('feedback')) this.scene.stop('feedback');
      if (!this.closed) { this.closed = true; this.data_.onClose(); }
    });
    // Presses from the frame that opened the menu are not answers to it.
    intents.consume('pause'); intents.consume('primary'); intents.drainTaps();
  }

  private layout(): void {
    const { w, h } = logicalSize();
    if (w < 16 || h < 16) return;
    this.children.getAll().forEach((child) => child.destroy());
    fitCamera(this);
    const b = menuDialog(w, h), leave = this.data_.leave;
    b.h = Math.min(h - 24, settingsHeight(this.tab) + 62);
    const left = b.x - b.w / 2, top = b.y - b.h / 2, g = this.add.graphics();
    this.frame = b;
    g.fillStyle(0x080b10, 0.72).fillRect(0, 0, w, h);
    metalPanel(g, left, top, b.w, b.h, 'recess');
    const label = (x: number, y: number, s: string, size = 12, c = '#dfe8ff'): Phaser.GameObjects.Text => text(this, x, y, s, size, c).setOrigin(0.5).setDepth(2);
    const button = (x: number, y: number, bw: number, s: string, on = false): Box => { const box = { x, y, w: bw, h: 44 }; menuButtonFace(g, box, on ? 'selected' : 'secondary'); label(x, y, s, 13).setFontStyle('bold'); return box; };
    titleType(label(left + 18, top + 23, 'Menu', 18)).setOrigin(0, 0.5);
    const close = { x: left + b.w - 26, y: top + 24, w: 44, h: 40 };
    metalPanel(g, close.x - 22, top + 4, 44, 40);
    label(close.x, close.y, '×', 23);
    const kit: PanelKit = { g, label, button, x: b.x, left, top, w: b.w, h: b.h - 62 };
    this.hits = [{ ...close, act: () => this.close() }];
    this.hits.push(...settingsTabs(kit, ['controls', 'sound', 'chat', 'feedback'] as const, this.tab, (id) => { this.tab = id; play('tap'); }));
    this.hits.push(...(this.tab === 'sound' ? soundTab(kit) : this.tab === 'chat' ? chatTab(kit) : this.tab === 'feedback' ? feedbackTab(kit, () => this.openFeedback()) : controlsTab(kit)));
    // The way back to the run, and out of it where a run allows that (lessons and Arena matches).
    const rowY = top + b.h - 36, half = (b.w - 40) / 2;
    const armed = performance.now() - this.leaveArmedAt < 3000;
    if (leave) {
      this.hits.push({ ...button(left + 20 + half / 2, rowY, half - 6, 'RESUME' + intents.label(' [ESC]', ' [B]'), true), act: () => this.close() });
      this.hits.push({ ...button(left + b.w - 20 - half / 2, rowY, half - 6, armed ? 'PRESS AGAIN' : leave.label), act: () => this.leave() });
    } else {
      this.hits.push({ ...button(b.x, rowY, b.w - 40, 'RESUME' + intents.label(' [ESC]', ' [B]'), true), act: () => this.close() });
    }
  }

  /** The feedback form opens over this menu; this menu waits under it and takes input again after. */
  private openFeedback(): void {
    play('tap');
    this.scene.launch('feedback', { scene: 'flight', planet: this.data_.planet, onClose: () => { intents.drainTaps(); intents.consume('pause'); } });
    this.scene.bringToTop('feedback');
  }

  private leave(): void {
    const leave = this.data_.leave;
    if (!leave) return;
    if (leave.confirm && performance.now() - this.leaveArmedAt > 3000) { this.leaveArmedAt = performance.now(); play('tap'); return; }
    this.closed = true;
    this.scene.stop();
    leave.run();
  }

  private close(): void {
    if (this.closed) return;
    this.closed = true;
    play('tap');
    this.data_.onClose();
    this.scene.stop();
  }

  update(): void {
    if (this.closed) return;
    if (this.scene.isActive('feedback')) return; // the feedback form has the input
    intents.padMenu = true;
    intents.setFocus(this.hits);
    if (intents.consume('pause') || intents.consume('primary')) { this.close(); return; }
    // The leave button's "PRESS AGAIN" times out back to its label.
    if (this.leaveArmedAt > 0 && performance.now() - this.leaveArmedAt > 3000) { this.leaveArmedAt = -1e9; this.layout(); }
    for (const t of intents.drainTaps()) {
      const f = this.frame;
      if (Math.abs(t.x - f.x) > f.w / 2 || Math.abs(t.y - f.y) > f.h / 2) { this.close(); return; }
      const hit = this.hits.find((b) => Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.y - b.y) <= b.h / 2);
      if (!hit) continue;
      hit.act();
      if (this.closed) return;
      this.layout();
      return;
    }
  }
}
