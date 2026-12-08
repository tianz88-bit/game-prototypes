// Base view (CLIENT_BRIEF "Screens"): tile map, unlock at the cost the server returns, upgrade,
// per-tile timers counting down from ends_at, claim through /timers/claim, potions, caps and rates.
// Every number shown here comes from server state or public config; nothing is computed locally
// except the countdown display.
import { WIDTH } from '../env';
import type { Intent } from '../input/intents';
import { store } from '../net/store';
import type { Tile, Timer } from '../net/types';
import { tune } from '../tune';
import { C, formatDuration, money } from '../ui/ui';
import { BOTTOM, ContentScene, TOP } from './content';

const TYPE_COLOR: Record<string, number> = {
  excavate: 0xb07a3c,
  workshop: 0x4d9bff,
  vault: 0xf5c542,
  market: 0x5ed957,
  pedestal: 0xb35cff,
  guardhouse: 0xff6b6b,
};
const TYPE_LABEL: Record<string, string> = { excavate: 'Excavate', workshop: 'Workshop', vault: 'Vault', market: 'Market', pedestal: 'Pedestal', guardhouse: 'Guardhouse' };
const TYPES = Object.keys(TYPE_COLOR);
const TIMER_LABEL: Record<string, string> = { excavate: 'Digging', open: 'Opening chest', raid_penalty: 'Raid damage', upkeep: 'Guard upkeep' };

type Selection = { kind: 'tile'; tile_id: string } | { kind: 'empty'; x: number; y: number } | null;

export class BaseScene extends ContentScene {
  protected readonly feature = 'base';
  private sel: Selection = null;

  constructor() {
    super('base');
  }

  protected enter(): void {
    this.time.addEvent({ delay: 1000, loop: true, callback: () => this.redraw() });
  }

  private grid(): { w: number; h: number } {
    const g = store.config.base_grid as { width?: number; height?: number } | undefined;
    return { w: g?.width ?? 8, h: g?.height ?? 8 };
  }

  private potions(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const i of store.state?.inventory ?? []) if (i.item_type.startsWith('potion_')) out[i.item_id] = (out[i.item_id] ?? 0) + i.qty;
    return out;
  }

  protected draw(): void {
    const s = store.state!;
    const ui = this.ui;
    const metaForm = String(store.config.meta_form ?? 'guild_base') === 'ship' ? 'Ship' : 'Guild base';
    let y = TOP();
    ui.text(16, y, metaForm, 16, C.text, [0, 0], true);
    // Idle rates (sum of the server's per-tile base_rate_per_hour) and vault caps.
    const rates: Record<string, number> = {};
    for (const t of s.tiles) for (const [c, v] of Object.entries(t.base_rate_per_hour ?? {})) rates[c] = (rates[c] ?? 0) + v;
    const rateText = Object.entries(rates)
      .filter(([, v]) => v > 0)
      .map(([c, v]) => `${v}/h ${c}`)
      .join(' · ');
    ui.text(WIDTH - 16, y + 2, rateText || 'No idle income', 12, C.dim, [1, 0]);
    const capText = Object.entries(s.caps)
      .map(([c, v]) => `${c} ${s.currencies[c] ?? 0}/${v}`)
      .join(' · ');
    ui.text(16, y + 22, `Vault: ${capText}`, 11, C.dim);
    y += 42;

    // Tile map.
    const { w, h } = this.grid();
    const gap = 3;
    const cell = Math.min(tune.layout.baseCell, Math.floor((WIDTH - 24 - (w - 1) * gap) / w));
    const gx = (WIDTH - (w * cell + (w - 1) * gap)) / 2;
    const g = ui.add(this.add.graphics());
    const now = store.now();
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) {
        const px = gx + xx * (cell + gap);
        const py = y + yy * (cell + gap);
        const t = s.tiles.find((q) => q.x === xx && q.y === yy);
        const selected = (this.sel?.kind === 'tile' && t && this.sel.tile_id === t.tile_id) || (this.sel?.kind === 'empty' && this.sel.x === xx && this.sel.y === yy);
        if (t) {
          g.fillStyle(TYPE_COLOR[t.type] ?? C.edge, 1);
          g.fillRoundedRect(px, py, cell, cell, 6);
          g.fillStyle(0xffffff, 0.16);
          g.fillRoundedRect(px + 2, py + 2, cell - 4, cell * 0.35, 5);
          ui.text(px + cell / 2, py + cell / 2 - 6, TYPE_LABEL[t.type]?.[0] ?? '?', 15, '#1b1626', [0.5, 0.5], true);
          ui.text(px + cell / 2, py + cell - 12, `L${t.level}`, 10, '#1b1626', [0.5, 0.5], true);
          const timers = this.timersFor(t);
          if (timers.some((q) => q.ends_at <= now && q.kind !== 'raid_penalty' && q.kind !== 'upkeep')) {
            g.fillStyle(C.good, 1);
            g.fillCircle(px + cell - 6, py + 6, 5);
          } else if (timers.some((q) => q.kind === 'raid_penalty' && q.ends_at > now)) {
            g.fillStyle(C.bad, 1);
            g.fillCircle(px + cell - 6, py + 6, 5);
          } else if (timers.length) {
            g.lineStyle(2, 0xffffff, 0.8);
            g.strokeCircle(px + cell - 7, py + 7, 4);
          }
        } else {
          g.fillStyle(C.panel, 1);
          g.fillRoundedRect(px, py, cell, cell, 6);
          g.lineStyle(1, C.edge, 0.6);
          g.strokeRoundedRect(px, py, cell, cell, 6);
        }
        if (selected) {
          g.lineStyle(3, 0xffffff, 1);
          g.strokeRoundedRect(px - 1, py - 1, cell + 2, cell + 2, 7);
        }
        ui.zone(`cell:${xx},${yy}`, px, py, cell, cell);
      }
    y += h * (cell + gap) + 8;

    // Detail sheet for the selection, or the chest timers list.
    const sheetH = BOTTOM() - y;
    ui.panel(12, y, WIDTH - 24, sheetH, C.panel);
    if (this.sel?.kind === 'tile') {
      const sel = this.sel;
      const t = s.tiles.find((q) => q.tile_id === sel.tile_id);
      if (t) return this.drawTile(t, y);
      this.sel = null;
    }
    if (this.sel?.kind === 'empty') return this.drawUnlock(this.sel.x, this.sel.y, y);
    this.drawChests(y);
  }

  private timersFor(t: Tile): Timer[] {
    return (store.state?.timers ?? []).filter((q) => q.payload.tile_id === t.tile_id);
  }

  private drawTile(t: Tile, y: number): void {
    const ui = this.ui;
    const s = store.state!;
    const x0 = 24;
    ui.text(x0, y + 12, `${TYPE_LABEL[t.type] ?? t.type} · level ${t.level}`, 15, C.text, [0, 0], true);
    const rate = Object.entries(t.base_rate_per_hour ?? {})
      .filter(([, v]) => v > 0)
      .map(([c, v]) => `${v}/h ${c}`)
      .join(', ');
    ui.text(x0, y + 34, rate ? `Produces ${rate}` : t.type === 'vault' ? `Raises vault caps` : ' ', 12, C.dim);
    const up = t.upgrade_cost;
    const afford = up ? (s.currencies[up.currency] ?? 0) >= up.amount : false;
    ui.button('upgrade', WIDTH - 24 - 130, y + 10, 130, 44, up ? 'Upgrade' : 'Max level', { disabled: !up, fill: afford ? C.accent : C.panelHi, sub: up ? money(up) : undefined, size: 14 });
    let ty = y + 64;
    const pots = this.potions();
    const now = store.now();
    const timers = this.timersFor(t);
    if (!timers.length) ui.text(x0, ty, t.type === 'excavate' ? 'No dig running' : 'No timers on this tile', 12, C.dim);
    for (const q of timers.slice(0, 3)) {
      ty = this.drawTimerRow(q, x0, ty, pots, now);
    }
    if (t.type === 'guardhouse' && store.feature('raiding').enabled) {
      const free = s.guards.filter((gd) => gd.active && !gd.tile_id);
      const posted = s.guards.filter((gd) => gd.tile_id === t.tile_id);
      ui.text(x0, ty + 4, `Guards posted: ${posted.length} · free: ${free.length}`, 12, C.dim);
      if (free[0]) ui.button(`guard:${free[0].guard_id}`, WIDTH - 24 - 110, ty - 2, 110, 30, 'Post guard', { size: 12 });
    }
  }

  private drawTimerRow(q: Timer, x0: number, ty: number, pots: Record<string, number>, now: number): number {
    const ui = this.ui;
    const left = q.ends_at - now;
    const done = left <= 0;
    const label = TIMER_LABEL[q.kind] ?? q.kind;
    const extra = q.payload.chest ? ` (${q.payload.chest})` : '';
    ui.text(x0, ty + 2, `${label}${extra}`, 13, C.text, [0, 0], true);
    ui.text(x0, ty + 20, done ? (q.kind === 'raid_penalty' ? 'Recovered' : 'Ready') : formatDuration(left), 12, done ? '#5ed957' : C.dim);
    const span = Math.max(1, q.ends_at - q.started_at);
    ui.meter(x0 + 110, ty + 24, 70, 5, 1 - Math.max(0, left) / span, q.kind === 'raid_penalty' ? C.bad : C.good);
    let bx = WIDTH - 24;
    const btn = (id: string, label2: string, w: number, opts: { disabled?: boolean; fill?: number } = {}): void => {
      bx -= w + 6;
      this.ui.button(id, bx + 6, ty, w, 34, label2, { size: 12, ...opts });
    };
    if (q.kind === 'raid_penalty') {
      if (done) btn(`claim:${q.timer_id}`, 'Clear', 62, { fill: C.good });
      else btn(`potion:dispel:${q.timer_id}`, `Dispel ×${pots.dispel ?? 0}`, 84, { disabled: !store.feature('potions').enabled || !pots.dispel });
    } else if (q.kind !== 'upkeep') {
      // Claim is enabled once the server's ends_at has passed; the claim itself is a server round-trip.
      btn(`claim:${q.timer_id}`, 'Claim', 62, { disabled: !done || !store.feature('timers').enabled, fill: done ? C.good : undefined });
      if (!done && store.feature('potions').enabled) {
        btn(`potion:instant:${q.timer_id}`, `Inst ×${pots.instant ?? 0}`, 64, { disabled: !pots.instant });
        btn(`potion:haste:${q.timer_id}`, `Haste ×${pots.haste ?? 0}`, 70, { disabled: !pots.haste });
      }
    }
    return ty + 42;
  }

  private drawUnlock(x: number, yy: number, y: number): void {
    const ui = this.ui;
    const s = store.state!;
    const cost = s.next_unlock_cost;
    const afford = (s.currencies[cost.currency] ?? 0) >= cost.amount;
    ui.text(24, y + 12, `Build on empty plot (${x}, ${yy})`, 15, C.text, [0, 0], true);
    ui.text(24, y + 34, `Cost: ${money(cost)}${afford ? '' : ' (not enough)'}`, 12, afford ? C.dim : '#ff6b6b');
    const gates = (store.config.tile_features ?? {}) as Record<string, string>;
    const bw = (WIDTH - 48 - 2 * 8) / 3;
    TYPES.forEach((type, i) => {
      const gate = gates[type];
      const off = gate ? !store.feature(gate).enabled : false;
      const col = i % 3;
      const row = Math.floor(i / 3);
      ui.button(`unlock:${type}`, 24 + col * (bw + 8), y + 60 + row * 58, bw, 50, TYPE_LABEL[type], { fill: off ? C.disabled : TYPE_COLOR[type], disabled: off || !afford, sub: off ? 'not open yet' : undefined, size: 13 });
    });
  }

  private drawChests(y: number): void {
    const ui = this.ui;
    const s = store.state!;
    ui.text(24, y + 12, 'Chests opening', 15, C.text, [0, 0], true);
    ui.text(WIDTH - 24, y + 14, 'Tap a tile for details', 11, C.dim, [1, 0]);
    const chests = s.timers.filter((q) => q.kind === 'open');
    const pots = this.potions();
    const now = store.now();
    let ty = y + 40;
    if (!chests.length) ui.text(24, ty, 'No chests. Claim a finished dig on an Excavate tile to find one.', 12, C.dim, [0, 0], false, WIDTH - 60);
    for (const q of chests.slice(0, 4)) ty = this.drawTimerRow(q, 24, ty, pots, now);
  }

  protected onIntent(i: Intent): void {
    if (i.kind === 'pause') {
      this.sel = null;
      return this.redraw();
    }
    if (i.kind !== 'primary' || !i.target) return;
    const t = i.target;
    const s = store.state;
    if (!s) return;
    if (t.startsWith('cell:')) {
      const [x, y] = t.slice(5).split(',').map(Number);
      const tile = s.tiles.find((q) => q.x === x && q.y === y);
      this.sel = tile ? { kind: 'tile', tile_id: tile.tile_id } : { kind: 'empty', x, y };
      return this.redraw();
    }
    if (t === 'upgrade' && this.sel?.kind === 'tile') return void this.upgrade(this.sel.tile_id);
    if (t.startsWith('unlock:') && this.sel?.kind === 'empty') return void this.unlock(this.sel.x, this.sel.y, t.slice(7));
    if (t.startsWith('claim:')) return void this.claim(t.slice(6));
    if (t.startsWith('potion:')) {
      const [, potion, timerId] = t.split(':');
      return void this.potion(potion, timerId);
    }
    if (t.startsWith('guard:') && this.sel?.kind === 'tile') return void this.guard(this.sel.tile_id, t.slice(6));
  }

  private async unlock(x: number, y: number, type: string): Promise<void> {
    const r = await store.write<{ tile_id: string }>('/base/tile/unlock', { x, y, type });
    if (!r) return;
    store.toast(`${TYPE_LABEL[type]} built`, 'good');
    this.sel = { kind: 'tile', tile_id: r.tile_id };
    this.redraw();
  }

  private async upgrade(tileId: string): Promise<void> {
    const r = await store.write<{ level?: number }>('/base/tile/upgrade', { tile_id: tileId });
    if (r) store.toast(`Upgraded${r.level ? ` to level ${r.level}` : ''}`, 'good');
  }

  private async claim(timerId: string): Promise<void> {
    type Claim = { penalty_over?: string; found_chest?: string | null; open_timer?: Timer | null; granted?: Record<string, number>; capped?: Record<string, number> };
    const r = await store.write<Claim>('/timers/claim', { timer_id: timerId });
    if (!r) return;
    if (r.penalty_over) store.toast('Raid damage cleared', 'good');
    else if (r.found_chest) store.toast(`Found a ${r.found_chest} chest! It is opening now.`, 'good');
    else if (r.granted && Object.keys(r.granted).length) {
      const got = Object.entries(r.granted)
        .map(([c, v]) => `+${v} ${c}`)
        .join(', ');
      const lost = Object.entries(r.capped ?? {}).filter(([, v]) => v > 0);
      store.toast(`${got}${lost.length ? ` (vault full: ${lost.map(([c, v]) => `${v} ${c}`).join(', ')} lost)` : ''}`, 'good');
    } else store.toast('Claimed', 'good');
  }

  private async potion(potion: string, timerId: string): Promise<void> {
    const r = await store.write('/potions/use', { potion, timer_id: timerId });
    if (r) store.toast(potion === 'dispel' ? 'Raid damage dispelled' : potion === 'instant' ? 'Finished instantly' : 'Hastened', 'good');
  }

  private async guard(tileId: string, guardId: string): Promise<void> {
    const r = await store.write('/base/tile/guard', { tile_id: tileId, guard_id: guardId });
    if (r) store.toast('Guard posted', 'good');
  }
}

