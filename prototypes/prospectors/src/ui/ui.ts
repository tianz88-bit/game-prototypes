// Small immediate-style canvas UI: each scene rebuilds its view into a container and registers
// hit zones with the intent layer. Buttons never act directly: a tap becomes an intent carrying the
// button id, and the scene's intent handler decides what to do.
import Phaser from 'phaser';
import { PIXEL_RATIO } from 'dig-kit';
import { intents } from '../input/intents';
import type { Intent } from '../input/intents';
import { tune } from '../tune';

export const C = {
  bg: 0x15121c,
  panel: 0x221d2e,
  panelHi: 0x2d2640,
  edge: 0x3f3658,
  text: '#f1ecff',
  dim: '#9d93b8',
  gold: 0xf5c542,
  gem: 0x5fd3f3,
  scrap: 0xb0a08c,
  good: 0x5ed957,
  bad: 0xff6b6b,
  accent: 0xffa23a,
  blue: 0x4d9bff,
  disabled: 0x3a3447,
};

export const CURRENCY_COLOR: Record<string, number> = { gold: C.gold, gems: C.gem, scraps: C.scrap };

export interface ButtonOpts {
  fill?: number;
  disabled?: boolean;
  sub?: string;
  size?: number;
  selected?: boolean;
}

export function css(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

/** Shared modal flag: while a sheet or dialog is up, scenes ignore keyboard shortcuts. */
export const uiState = { modal: false };

export class Ui {
  readonly root: Phaser.GameObjects.Container;
  private buttons = new Map<string, Phaser.GameObjects.Container>();
  private offIntent: () => void;

  constructor(
    readonly scene: Phaser.Scene,
    readonly owner: string,
    readonly layer: number,
  ) {
    this.root = scene.add.container(0, 0);
    // Press feedback for any of this view's buttons.
    this.offIntent = intents.on((i: Intent) => {
      if (i.kind !== 'primary' || !i.target) return;
      const b = this.buttons.get(i.target);
      if (b && b.active) scene.tweens.add({ targets: b, scale: 0.94, duration: 60, yoyo: true });
    });
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.destroy());
    scene.events.once(Phaser.Scenes.Events.DESTROY, () => this.destroy());
  }

  destroy(): void {
    this.offIntent();
    intents.clear(this.owner);
  }

  clear(): void {
    this.root.removeAll(true);
    this.buttons.clear();
    intents.clear(this.owner);
  }

  add<T extends Phaser.GameObjects.GameObject>(o: T): T {
    this.root.add(o);
    return o;
  }

  text(x: number, y: number, s: string, size = 14, color = C.text, origin: [number, number] = [0, 0], bold = false, wrap?: number): Phaser.GameObjects.Text {
    return this.add(
      this.scene.add
        .text(x, y, s, {
          fontFamily: 'Arial, sans-serif',
          fontStyle: bold ? 'bold' : 'normal',
          fontSize: `${size}px`,
          color,
          resolution: PIXEL_RATIO,
          wordWrap: wrap ? { width: wrap } : undefined,
        })
        .setOrigin(origin[0], origin[1]),
    );
  }

  panel(x: number, y: number, w: number, h: number, fill = C.panel, alpha = 1, r = 12): Phaser.GameObjects.Graphics {
    const g = this.add(this.scene.add.graphics());
    g.fillStyle(fill, alpha);
    g.fillRoundedRect(x, y, w, h, r);
    return g;
  }

  /** A tappable area with no drawing of its own. */
  zone(id: string, x: number, y: number, w: number, h: number, layer = this.layer): void {
    intents.zone(this.owner, layer, { id, x, y, w, h });
  }

  button(id: string, x: number, y: number, w: number, h: number, label: string, o: ButtonOpts = {}): Phaser.GameObjects.Container {
    const r = tune.layout.buttonRadius;
    const g = this.scene.add.graphics();
    const fill = o.disabled ? C.disabled : (o.fill ?? C.panelHi);
    g.fillStyle(0x000000, 0.35);
    g.fillRoundedRect(-w / 2, -h / 2 + 3, w, h, r);
    g.fillStyle(fill, 1);
    g.fillRoundedRect(-w / 2, -h / 2, w, h, r);
    g.fillStyle(0xffffff, o.disabled ? 0.04 : 0.12);
    g.fillRoundedRect(-w / 2 + 3, -h / 2 + 3, w - 6, h * 0.36, r - 3);
    g.lineStyle(o.selected ? 3 : 1.5, o.selected ? 0xffffff : C.edge, 1);
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, r);
    const size = o.size ?? 15;
    const t = this.scene.add
      .text(0, o.sub ? -8 : 0, label, { fontFamily: 'Arial, sans-serif', fontStyle: 'bold', fontSize: `${size}px`, color: o.disabled ? C.dim : '#ffffff', resolution: PIXEL_RATIO, align: 'center' })
      .setOrigin(0.5);
    const kids: Phaser.GameObjects.GameObject[] = [g, t];
    if (o.sub) kids.push(this.scene.add.text(0, 10, o.sub, { fontFamily: 'Arial, sans-serif', fontSize: '11px', color: '#e6defa', resolution: PIXEL_RATIO, align: 'center' }).setOrigin(0.5));
    const c = this.add(this.scene.add.container(x + w / 2, y + h / 2, kids));
    this.buttons.set(id, c);
    if (!o.disabled) this.zone(id, x, y, w, h);
    return c;
  }

  /** A filled meter, 0..1. */
  meter(x: number, y: number, w: number, h: number, frac: number, color: number, back = 0x000000): void {
    const g = this.add(this.scene.add.graphics());
    g.fillStyle(back, 0.4);
    g.fillRoundedRect(x, y, w, h, h / 2);
    const f = Math.max(0, Math.min(1, frac));
    if (f > 0) {
      g.fillStyle(color, 1);
      g.fillRoundedRect(x, y, Math.max(h, w * f), h, h / 2);
    }
  }

  /** Coin-like chip: dot + amount. */
  chip(x: number, y: number, currency: string, text: string, size = 14): number {
    const g = this.add(this.scene.add.graphics());
    g.fillStyle(CURRENCY_COLOR[currency] ?? C.accent, 1);
    g.fillCircle(x + 7, y + size / 2 + 1, 6);
    const t = this.text(x + 17, y, text, size, C.text);
    return t.width + 24;
  }
}

/** "1h 02m", "4m 10s", "12s". */
export function formatDuration(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}m`;
  if (s >= 60) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`;
  return `${s}s`;
}

export function money(m: { currency: string; amount: number } | null | undefined): string {
  return m ? `${m.amount} ${m.currency}` : '-';
}

/** Applies the DPR camera setup every scene needs (CLAUDE.md "Device pixel ratio"). */
export function setupCamera(scene: Phaser.Scene, width: number, height: number, transparent = false): void {
  const cam = scene.cameras.main;
  cam.setZoom(PIXEL_RATIO);
  cam.centerOn(width / 2, height / 2);
  if (!transparent) cam.setBackgroundColor(C.bg);
}
