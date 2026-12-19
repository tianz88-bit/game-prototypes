import Phaser from 'phaser';
import { intents } from '../input/intents';
import { fitCamera, text } from './common';
import { audioWaiting } from '../audio/sfx';
import { logicalSize } from '../base';

/**
 * The gamepad cursor (owner, 17 December 2026): drawn over every scene while a gamepad is the input
 * in use and the screen is a menu or an end-of-run screen. Started by main.ts the first time a
 * gamepad is used, so keyboard, mouse and touch players never run it. Listed last in the scene list,
 * so it renders on top.
 */
export class PadCursorScene extends Phaser.Scene {
  private g!: Phaser.GameObjects.Graphics;
  /** Sound waits for one click, tap or key: a pad press is not a gesture to most browsers. */
  private soundHint!: Phaser.GameObjects.Text;

  constructor() {
    super({ key: 'pad-cursor' });
  }

  create(): void {
    fitCamera(this);
    this.g = this.add.graphics().setDepth(10000);
    this.soundHint = text(this, 0, 0, 'Sound is off until you click, tap or press a key once', 12, '#9fb2d4').setOrigin(0.5, 1).setAlpha(0.85).setDepth(10000).setVisible(false);
    const refit = (): void => fitCamera(this);
    this.game.events.on('dpr', refit);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.game.events.off('dpr', refit));
  }

  update(): void {
    const g = this.g.clear();
    // A hint only: it never takes input, and goes once sound starts.
    const waiting = intents.pad && audioWaiting();
    this.soundHint.setVisible(waiting);
    if (waiting) { const { w, h } = logicalSize(); this.soundHint.setPosition(w / 2, h - 8); }
    const c = intents.cursor;
    if (!intents.pad || !intents.padMenu || !c) return;
    const press = Math.max(0, 1 - (performance.now() - intents.cursorClickAt) / 160);
    // Snapped to a button: outline it, and keep the dot small in its middle.
    const f = intents.focused;
    if (f) {
      const pad = 4 - press * 2;
      g.lineStyle(5, 0x05070d, 0.6).strokeRoundedRect(f.x - f.w / 2 - pad, f.y - f.h / 2 - pad, f.w + pad * 2, f.h + pad * 2, 6);
      g.lineStyle(2, 0x7fe9ff, 0.95).strokeRoundedRect(f.x - f.w / 2 - pad, f.y - f.h / 2 - pad, f.w + pad * 2, f.h + pad * 2, 6);
      g.fillStyle(0xffffff, 0.9).fillCircle(c.x, c.y, 2.5);
      return;
    }
    const r = 11 - press * 3;
    g.lineStyle(5, 0x05070d, 0.7).strokeCircle(c.x, c.y, r);
    g.lineStyle(2, 0xffffff, 0.95).strokeCircle(c.x, c.y, r);
    g.fillStyle(0xffffff, 0.95).fillCircle(c.x, c.y, 2.5);
    if (press > 0) g.lineStyle(2, 0x7fe9ff, press).strokeCircle(c.x, c.y, r + 8 * (1 - press));
  }
}
