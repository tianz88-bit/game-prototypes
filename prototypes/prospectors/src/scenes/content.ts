// Base for the six content scenes: DPR camera, a Ui, re-render on server state, intent routing,
// and the kill switch (a system switched off server-side shows its disabled_message from config).
import Phaser from 'phaser';
import { HEIGHT, WIDTH } from '../env';
import { intents } from '../input/intents';
import type { Intent } from '../input/intents';
import { store } from '../net/store';
import { tune } from '../tune';
import { C, Ui, setupCamera, uiState } from '../ui/ui';
import { hud } from './hud';
import type { ModalSpec } from './hud';

export const TOP = (): number => tune.layout.hudHeight + 8;
export const BOTTOM = (): number => HEIGHT - tune.layout.navHeight - 8;

export abstract class ContentScene extends Phaser.Scene {
  protected ui!: Ui;
  /** Server feature flag this screen depends on. */
  protected abstract readonly feature: string;
  private offs: (() => void)[] = [];

  create(): void {
    setupCamera(this, WIDTH, HEIGHT);
    this.ui = new Ui(this, this.scene.key, 1);
    this.offs = [
      store.on('state', () => this.redraw()),
      store.on('config', () => this.redraw()),
      intents.on((i) => {
        if (uiState.modal) return;
        if (!this.scene.isActive()) return;
        this.onIntent(i);
      }),
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.offs.forEach((f) => f());
      this.leave();
    });
    this.enter();
    this.redraw();
  }

  /** Called once when the screen opens (fetches its own data). */
  protected enter(): void {}
  protected leave(): void {}

  redraw(): void {
    if (!this.ui) return;
    this.ui.clear();
    const f = store.feature(this.feature);
    if (!f.enabled) {
      this.ui.panel(20, TOP() + 40, WIDTH - 40, 120, C.panel);
      this.ui.text(WIDTH / 2, TOP() + 100, f.disabled_message, 16, C.dim, [0.5, 0.5], true, WIDTH - 80);
      return;
    }
    if (!store.state) {
      this.ui.text(WIDTH / 2, HEIGHT / 2, 'Loading…', 16, C.dim, [0.5, 0.5]);
      return;
    }
    this.draw();
  }

  protected abstract draw(): void;
  protected abstract onIntent(i: Intent): void;

  protected modal(m: ModalSpec): void {
    hud(this).openModal(m);
  }

  protected confirm(title: string, lines: string[], okLabel: string, onOk: () => void): void {
    this.modal({ title, lines, buttons: [{ id: 'cancel', label: 'Cancel' }, { id: 'ok', label: okLabel, fill: C.accent }], onChoose: (id) => id === 'ok' && onOk(), dismissable: true });
  }
}
