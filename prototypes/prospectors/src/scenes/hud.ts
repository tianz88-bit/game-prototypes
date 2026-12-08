// Always-on overlay scene: currencies and caps, mail badge (from has_unread), bottom navigation,
// toasts, the offline banner, version-gate prompts and modal dialogs. All drawn in the canvas.
import Phaser from 'phaser';
import { DEBUG, HEIGHT, NON_PROD_API, WIDTH } from '../env';
import { toggleStagingPanel } from '../debug/debugPanel';
import { intents } from '../input/intents';
import type { Intent } from '../input/intents';
import { store } from '../net/store';
import type { IdleSummary } from '../net/types';
import { tune } from '../tune';
import { VERSION_STAMP } from '../version.generated';
import { C, CURRENCY_COLOR, Ui, css, formatDuration, setupCamera, uiState } from '../ui/ui';

export const CONTENT_SCENES = ['dig', 'base', 'mail', 'shop', 'raid', 'account'] as const;
export type ContentScene = (typeof CONTENT_SCENES)[number];
const NAV_LABEL: Record<ContentScene, string> = { dig: 'Dig', base: 'Base', mail: 'Mail', shop: 'Shop', raid: 'Raid', account: 'Me' };

export interface ModalSpec {
  title: string;
  lines: string[];
  buttons: { id: string; label: string; fill?: number }[];
  /** Called with the chosen button id (or 'dismiss' when tapping outside, if dismissable). */
  onChoose: (id: string) => void;
  dismissable?: boolean;
}

export class HudScene extends Phaser.Scene {
  private bar!: Ui;
  private overlay!: Ui;
  private current: ContentScene = 'dig';
  private toasts: { text: string; tone: string; until: number }[] = [];
  private modal: ModalSpec | null = null;
  private softDismissed = false;

  constructor() {
    super('hud');
  }

  create(): void {
    setupCamera(this, WIDTH, HEIGHT, true);
    this.bar = new Ui(this, 'hud', 10);
    this.overlay = new Ui(this, 'hud-overlay', 50);
    const offs = [
      store.on('state', () => this.drawBar()),
      store.on('unread', () => this.drawBar()),
      store.on('config', () => this.drawBar()),
      store.on('offline', () => this.drawBar()),
      store.on('toast', (text: string, tone: string) => this.pushToast(text, tone)),
      store.on('idle', (s: IdleSummary) => this.showIdle(s)),
      store.on('update', () => this.showUpdate()),
      intents.on((i) => this.onIntent(i)),
    ];
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => offs.forEach((f) => f()));
    this.drawBar();
    this.time.addEvent({ delay: 500, loop: true, callback: () => this.tickToasts() });
  }

  /** Switches the content scene. */
  go(next: ContentScene): void {
    if (next === this.current && this.scene.isActive(next)) return;
    for (const k of CONTENT_SCENES) if (k !== next && this.scene.isActive(k)) this.scene.stop(k);
    this.current = next;
    this.scene.launch(next);
    this.scene.bringToTop('hud');
    this.drawBar();
  }

  openModal(m: ModalSpec): void {
    this.modal = m;
    uiState.modal = true;
    this.drawOverlay();
  }

  private closeModal(): void {
    this.modal = null;
    uiState.modal = false;
    this.drawOverlay();
  }

  private onIntent(i: Intent): void {
    if (this.modal) {
      if (i.kind === 'pause' && this.modal.dismissable) return this.choose('dismiss');
      if (i.kind !== 'primary' || !i.target?.startsWith('modal:')) return;
      return this.choose(i.target.slice(6));
    }
    if (i.kind === 'secondary' && i.target === 'hud:stamp') return toggleStagingPanel();
    if (i.kind !== 'primary' || !i.target) return;
    if (i.target.startsWith('nav:')) this.go(i.target.slice(4) as ContentScene);
    else if (i.target === 'hud:mail') this.go('mail');
    else if (i.target === 'hud:soft-update') {
      this.softDismissed = true;
      this.drawBar();
    }
  }

  private choose(id: string): void {
    const m = this.modal;
    if (!m) return;
    if (id === 'backdrop') {
      if (!m.dismissable) return;
      id = 'dismiss';
    }
    this.closeModal();
    m.onChoose(id);
  }

  private pushToast(text: string, tone: string): void {
    this.toasts.push({ text, tone, until: Date.now() + tune.anim.toastMs });
    if (this.toasts.length > 3) this.toasts.shift();
    this.drawOverlay();
  }

  private tickToasts(): void {
    const before = this.toasts.length;
    this.toasts = this.toasts.filter((t) => t.until > Date.now());
    if (this.toasts.length !== before) this.drawOverlay();
  }

  private showIdle(s: IdleSummary): void {
    const got = Object.entries(s.resources).filter(([, v]) => v > 0);
    const capped = Object.entries(s.capped_amounts).filter(([, v]) => v > 0);
    const lines = [`Away ${formatDuration(s.elapsed_seconds * 1000)}${s.elapsed_seconds > s.offline_seconds ? ` (counts up to ${formatDuration(s.offline_seconds * 1000)})` : ''}`];
    lines.push(got.length ? `Your base produced: ${got.map(([c, v]) => `+${v} ${c}`).join(', ')}` : 'Nothing was produced.');
    if (capped.length) lines.push(`Vault full, lost: ${capped.map(([c, v]) => `${v} ${c}`).join(', ')}`);
    if (s.converted_scraps) lines.push(`Overflow turned into ${s.converted_scraps} scraps`);
    this.openModal({ title: 'While you were away', lines, buttons: [{ id: 'ok', label: 'Collect', fill: C.good }], onChoose: () => undefined, dismissable: true });
  }

  private showUpdate(): void {
    const u = store.update;
    if (u?.kind === 'force') {
      this.openModal({
        title: 'Update required',
        lines: [`This version is no longer supported (minimum ${u.min ?? '?'}).`, 'Reload to get the latest build.'],
        buttons: [{ id: 'reload', label: 'Reload', fill: C.accent }],
        onChoose: () => location.reload(),
      });
    } else this.drawBar();
  }

  // ---------- drawing ----------
  drawBar(): void {
    const ui = this.bar;
    ui.clear();
    const s = store.state;
    const top = tune.layout.hudHeight;
    ui.panel(0, 0, WIDTH, top, C.panel, 0.96, 0);
    ui.text(4, 2, VERSION_STAMP + (NON_PROD_API && !DEBUG ? ' · hold for staging tools' : ''), 8, '#5a5270');
    if (NON_PROD_API) ui.zone('hud:stamp', 0, 0, 150, 34);
    if (s) {
      ui.text(14, 16, s.account.handle ?? 'Prospector', 16, C.text, [0, 0], true);
      ui.text(14, 38, `Lv ${s.player.level}${s.account.registered ? '' : ' · guest'}`, 12, C.dim);
      let x = 14;
      for (const cur of ['gold', 'gems', 'scraps']) {
        const v = s.currencies[cur] ?? 0;
        const cap = s.caps[cur];
        x += ui.chip(x, 62, cur, cap !== undefined ? `${v}/${cap}` : `${v}`, 13) + 8;
      }
    } else ui.text(14, 22, 'Prospectors', 18, C.text, [0, 0], true);
    // Mail button with the server's has_unread badge.
    ui.button('hud:mail', WIDTH - 62, 16, 48, 40, 'Mail', { size: 12 });
    if (store.hasUnread) {
      const g = ui.add(this.add.graphics());
      g.fillStyle(C.bad, 1);
      g.fillCircle(WIDTH - 18, 18, 7);
    }
    let bannerY = top;
    if (store.offline || store.pendingCount) {
      ui.panel(0, bannerY, WIDTH, 22, C.bad, 0.9, 0);
      ui.text(WIDTH / 2, bannerY + 4, store.offline ? 'Offline: showing the last server state' : 'Sending…', 12, '#ffffff', [0.5, 0]);
      bannerY += 22;
    }
    if (store.update?.kind === 'soft' && !this.softDismissed) {
      ui.panel(0, bannerY, WIDTH, 26, C.blue, 0.95, 0);
      ui.text(12, bannerY + 6, `A newer version (${store.update.current ?? ''}) is out. Reload when convenient.`, 11, '#ffffff');
      ui.button('hud:soft-update', WIDTH - 40, bannerY + 2, 34, 22, 'x', { size: 11 });
    }
    // Bottom navigation.
    const nh = tune.layout.navHeight;
    const y = HEIGHT - nh;
    ui.panel(0, y, WIDTH, nh, C.panel, 0.98, 0);
    const w = WIDTH / CONTENT_SCENES.length;
    CONTENT_SCENES.forEach((k, idx) => {
      const off = k === 'raid' && !store.feature('raiding').enabled;
      ui.button(`nav:${k}`, idx * w + 4, y + 10, w - 8, nh - 22, NAV_LABEL[k], { selected: k === this.current, size: 13, fill: off ? C.disabled : k === this.current ? C.accent : C.panelHi });
    });
    this.drawOverlay();
  }

  private drawOverlay(): void {
    const ui = this.overlay;
    ui.clear();
    let ty = tune.layout.hudHeight + 30;
    for (const t of this.toasts) {
      const fill = t.tone === 'error' ? C.bad : t.tone === 'good' ? C.good : C.blue;
      const txt = ui.text(WIDTH / 2, ty + 9, t.text, 13, '#ffffff', [0.5, 0], true, WIDTH - 60);
      const h = txt.height + 18;
      const bg = ui.panel(24, ty, WIDTH - 48, h, fill, 0.95);
      ui.root.moveBelow<Phaser.GameObjects.GameObject>(bg, txt);
      ty += h + 6;
    }
    const m = this.modal;
    if (!m) return;
    ui.panel(0, 0, WIDTH, HEIGHT, 0x000000, 0.6, 0);
    ui.zone('modal:backdrop', 0, 0, WIDTH, HEIGHT, 50);
    const w = WIDTH - 48;
    const body = m.lines.join('\n\n');
    const probe = this.add.text(0, 0, body, { fontSize: '14px', fontFamily: 'Arial, sans-serif', wordWrap: { width: w - 32 } });
    const bodyH = probe.height;
    probe.destroy();
    const h = 70 + bodyH + 70;
    const y = (HEIGHT - h) / 2;
    ui.panel(24, y, w, h, C.panelHi, 1, 16);
    ui.text(WIDTH / 2, y + 20, m.title, 19, C.text, [0.5, 0], true);
    ui.text(40, y + 58, body, 14, C.text, [0, 0], false, w - 32);
    const bw = (w - 32 - (m.buttons.length - 1) * 10) / m.buttons.length;
    m.buttons.forEach((b, i) => ui.button(`modal:${b.id}`, 40 + i * (bw + 10), y + h - 60, bw, 44, b.label, { fill: b.fill }));
    // Modal buttons sit above the backdrop: same layer, registered later.
  }
}

export function hud(scene: Phaser.Scene): HudScene {
  return scene.scene.get('hud') as HudScene;
}

export const currencyCss = (c: string): string => css(CURRENCY_COLOR[c] ?? C.accent);
