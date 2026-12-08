// Raids (CLIENT_BRIEF "Screens", behind feature.raiding): target list from the server's
// matchmaking, start against the frozen snapshot, pick up to max_actions tiles, resolve, show the
// server's outcome, history. The client never simulates a raid: it only sends which tiles to hit.
import { WIDTH } from '../env';
import type { Intent } from '../input/intents';
import { store } from '../net/store';
import { tune } from '../tune';
import { C, formatDuration } from '../ui/ui';
import { BOTTOM, ContentScene, TOP } from './content';

interface Target {
  defender_id: string;
  handle: string;
  level?: number;
}

interface Snapshot {
  handle: string;
  level: number;
  tiles: { tile_id: string; x: number; y: number; type: string; level: number }[];
  guards: { guard_id: string; tile_id: string; strength: number }[];
  lootable: Record<string, number>;
}

interface Started {
  raid_id: string;
  snapshot: Snapshot;
  expires_at: number;
  max_actions: number;
}

interface Outcome {
  sim: { hits: { tile_id: string; success: boolean; chance: number }[]; loot_pct: number };
  loot_taken: Record<string, number>;
  attacker_received: Record<string, number>;
  attacker_capped: Record<string, number>;
  tiles_penalised: string[];
}

interface HistoryRow {
  raid_id: string;
  role: 'attacker' | 'defender';
  status: string;
  created_at: number;
  outcome: Outcome | null;
}

/** Revenge from a raid report: the mail scene hands the target over before switching here. */
let pendingTarget: Target | null = null;
export function setRaidTarget(t: Target): void {
  pendingTarget = t;
}

const TILE_COLOR: Record<string, number> = { excavate: 0xb07a3c, workshop: 0x4d9bff, vault: 0xf5c542, market: 0x5ed957, pedestal: 0xb35cff, guardhouse: 0xff6b6b };

export class RaidScene extends ContentScene {
  protected readonly feature = 'raiding';
  private mode: 'list' | 'attack' | 'result' | 'history' = 'list';
  private targets: Target[] = [];
  private cooldownEndsAt = 0;
  private loaded = false;
  private fetching = false;
  private failed = false;
  private raid: Started | null = null;
  private picked: string[] = [];
  private outcome: Outcome | null = null;
  private history: HistoryRow[] = [];
  private busyLocal = false;

  constructor() {
    super('raid');
  }

  protected enter(): void {
    this.mode = 'list';
    this.raid = null;
    this.outcome = null;
    this.loaded = false;
    this.failed = false;
    if (pendingTarget) {
      const t = pendingTarget;
      pendingTarget = null;
      this.targets = [t];
      this.loaded = true;
      void this.start(t);
    } else void this.loadTargets();
    this.time.addEvent({ delay: 1000, loop: true, callback: () => this.redraw() });
  }

  private async loadTargets(): Promise<void> {
    if (this.fetching) return;
    this.fetching = true;
    try {
      await this.loadTargetsInner();
    } finally {
      this.fetching = false;
    }
  }

  private async loadTargetsInner(): Promise<void> {
    if (!store.feature('raiding').enabled) return;
    const d = await store.call('GET', '/raids/targets');
    if (!d) return;
    this.targets = (d.targets ?? []) as Target[];
    this.cooldownEndsAt = Number(d.cooldown_ends_at ?? 0);
    this.loaded = true;
    this.redraw();
  }

  private async loadHistory(): Promise<void> {
    const d = await store.call('GET', '/raids/history');
    if (!d) return;
    this.history = (d.raids ?? []) as HistoryRow[];
    this.mode = 'history';
    this.redraw();
  }

  protected draw(): void {
    if (!this.loaded && !this.fetching && !this.failed) void this.loadTargets().then(() => (this.failed = !this.loaded));
    if (this.mode === 'attack' && this.raid) return this.drawAttack(this.raid);
    if (this.mode === 'result' && this.outcome) return this.drawResult(this.outcome);
    if (this.mode === 'history') return this.drawHistory();
    this.drawList();
  }

  private drawList(): void {
    const ui = this.ui;
    let y = TOP();
    ui.text(16, y, 'Raid', 18, C.text, [0, 0], true);
    ui.button('history', WIDTH - 16 - 84, y - 4, 84, 30, 'History', { size: 12 });
    ui.button('refresh', WIDTH - 16 - 84 - 92, y - 4, 84, 30, 'New list', { size: 12 });
    y += 36;
    const cd = Math.max(this.cooldownEndsAt, store.state?.raid.cooldown_ends_at ?? 0) - store.now();
    if (cd > 0) {
      ui.panel(12, y, WIDTH - 24, 34, C.bad, 0.25);
      ui.text(WIDTH / 2, y + 17, `Raid cooldown: ${formatDuration(cd)}`, 13, C.text, [0.5, 0.5], true);
      y += 42;
    }
    const shield = (store.state?.raid.shield_ends_at ?? 0) - store.now();
    if (shield > 0) {
      ui.text(16, y, `Your base is shielded for ${formatDuration(shield)}`, 12, C.dim);
      y += 22;
    }
    if (!this.loaded) return void ui.text(WIDTH / 2, y + 60, 'Finding targets…', 14, C.dim, [0.5, 0]);
    if (!this.targets.length) return void ui.text(WIDTH / 2, y + 60, 'No targets in range right now', 14, C.dim, [0.5, 0]);
    for (const t of this.targets.slice(0, Math.floor((BOTTOM() - y) / 62))) {
      ui.panel(12, y, WIDTH - 24, 56, C.panel);
      ui.text(24, y + 10, t.handle, 15, C.text, [0, 0], true);
      if (t.level !== undefined) ui.text(24, y + 32, `Level ${t.level}`, 12, C.dim);
      ui.button(`attack:${t.defender_id}`, WIDTH - 24 - 100, y + 9, 100, 38, 'Raid', { fill: cd > 0 ? C.disabled : C.bad, disabled: cd > 0 || this.busyLocal });
      y += 62;
    }
  }

  private drawAttack(r: Started): void {
    const ui = this.ui;
    const snap = r.snapshot;
    let y = TOP();
    ui.text(16, y, `Raiding ${snap.handle}`, 17, C.text, [0, 0], true);
    ui.text(WIDTH - 16, y + 2, `${formatDuration(r.expires_at - store.now())} left`, 12, C.dim, [1, 0]);
    y += 24;
    ui.text(16, y, `Level ${snap.level} · lootable ${Object.entries(snap.lootable).map(([c, v]) => `${v} ${c}`).join(', ') || 'nothing'}`, 12, C.dim, [0, 0], false, WIDTH - 32);
    y += 22;
    ui.text(16, y, `Pick up to ${r.max_actions} tiles to hit (${this.picked.length}/${r.max_actions})`, 13, C.text, [0, 0], true);
    y += 26;
    const grid = store.config.base_grid as { width?: number; height?: number } | undefined;
    const w = grid?.width ?? 8;
    const h = grid?.height ?? 8;
    const gap = 3;
    const cell = Math.min(tune.layout.baseCell, Math.floor((WIDTH - 24 - (w - 1) * gap) / w));
    const gx = (WIDTH - (w * cell + (w - 1) * gap)) / 2;
    const g = ui.add(this.add.graphics());
    const guarded = new Set(snap.guards.map((q) => q.tile_id));
    for (let yy = 0; yy < h; yy++)
      for (let xx = 0; xx < w; xx++) {
        const px = gx + xx * (cell + gap);
        const py = y + yy * (cell + gap);
        const t = snap.tiles.find((q) => q.x === xx && q.y === yy);
        if (!t) {
          g.fillStyle(C.panel, 1);
          g.fillRoundedRect(px, py, cell, cell, 6);
          continue;
        }
        const on = this.picked.includes(t.tile_id);
        g.fillStyle(TILE_COLOR[t.type] ?? C.edge, on ? 1 : 0.7);
        g.fillRoundedRect(px, py, cell, cell, 6);
        ui.text(px + cell / 2, py + cell / 2 - 6, t.type[0].toUpperCase(), 15, '#1b1626', [0.5, 0.5], true);
        ui.text(px + cell / 2, py + cell - 12, `L${t.level}`, 10, '#1b1626', [0.5, 0.5], true);
        if (guarded.has(t.tile_id)) {
          g.fillStyle(0x000000, 0.7);
          g.fillCircle(px + 8, py + 8, 6);
          g.lineStyle(2, 0xffffff, 1);
          g.strokeCircle(px + 8, py + 8, 6);
        }
        if (on) {
          g.lineStyle(3, 0xffffff, 1);
          g.strokeRoundedRect(px - 1, py - 1, cell + 2, cell + 2, 7);
        }
        ui.zone(`pick:${t.tile_id}`, px, py, cell, cell);
      }
    y += h * (cell + gap) + 10;
    ui.text(16, y, 'Ringed tiles are guarded.', 11, C.dim);
    const by = BOTTOM() - 56;
    ui.button('cancel', 16, by, 110, 50, 'Back', { size: 14 });
    ui.button('resolve', 136, by, WIDTH - 152, 50, 'Attack!', { fill: C.bad, disabled: !this.picked.length || this.busyLocal, size: 18 });
  }

  private drawResult(o: Outcome): void {
    const ui = this.ui;
    let y = TOP();
    const wins = o.sim.hits.filter((q) => q.success).length;
    ui.text(WIDTH / 2, y + 10, wins ? 'Raid succeeded' : 'Raid repelled', 22, wins ? '#5ed957' : '#ff6b6b', [0.5, 0], true);
    y += 56;
    ui.panel(12, y, WIDTH - 24, 220, C.panel);
    let ty = y + 14;
    for (const hit of o.sim.hits) {
      const t = this.raid?.snapshot.tiles.find((q) => q.tile_id === hit.tile_id);
      ui.text(24, ty, `${t ? `${t.type} L${t.level}` : 'tile'}`, 13, C.text);
      ui.text(WIDTH - 24, ty, hit.success ? 'HIT' : 'blocked', 13, hit.success ? '#5ed957' : '#ff6b6b', [1, 0], true);
      ty += 24;
    }
    ty += 8;
    const got = Object.entries(o.attacker_received ?? {}).filter(([, v]) => v > 0);
    ui.text(24, ty, `Loot: ${got.length ? got.map(([c, v]) => `+${v} ${c}`).join(', ') : 'nothing'}`, 14, C.text, [0, 0], true);
    ty += 24;
    const capped = Object.entries(o.attacker_capped ?? {}).filter(([, v]) => v > 0);
    if (capped.length) ui.text(24, ty, `Vault full, lost: ${capped.map(([c, v]) => `${v} ${c}`).join(', ')}`, 12, C.dim);
    ui.button('done', 16, BOTTOM() - 56, WIDTH - 32, 50, 'Done', { fill: C.accent });
  }

  private drawHistory(): void {
    const ui = this.ui;
    let y = TOP();
    ui.button('back', 12, y - 4, 70, 30, 'Back', { size: 12 });
    ui.text(96, y, 'Raid history', 16, C.text, [0, 0], true);
    y += 40;
    if (!this.history.length) return void ui.text(WIDTH / 2, y + 40, 'No raids yet', 14, C.dim, [0.5, 0]);
    const now = store.now();
    for (const r of this.history.slice(0, Math.floor((BOTTOM() - y) / 52))) {
      ui.panel(12, y, WIDTH - 24, 46, C.panel);
      const loot = Object.entries(r.outcome?.loot_taken ?? {})
        .map(([c, v]) => `${v} ${c}`)
        .join(', ');
      const what = r.role === 'attacker' ? `You raided · took ${loot || 'nothing'}` : `You were raided · lost ${loot || 'nothing'}`;
      ui.text(24, y + 8, r.status === 'resolved' ? what : `${r.role === 'attacker' ? 'Your raid' : 'Raid on you'} · ${r.status}`, 13, C.text);
      ui.text(24, y + 27, `${formatDuration(now - r.created_at)} ago`, 11, C.dim);
      y += 52;
    }
  }

  protected onIntent(i: Intent): void {
    if (i.kind === 'pause') {
      if (this.mode === 'history' || this.mode === 'result') this.mode = 'list';
      return this.redraw();
    }
    if (i.kind !== 'primary' || !i.target) return;
    const t = i.target;
    if (t === 'refresh') return void this.loadTargets();
    if (t === 'history') return void this.loadHistory();
    if (t === 'back' || t === 'done' || t === 'cancel') {
      this.mode = 'list';
      if (t === 'done') void this.loadTargets();
      return this.redraw();
    }
    if (t.startsWith('attack:')) {
      const target = this.targets.find((q) => q.defender_id === t.slice(7));
      if (target) void this.start(target);
      return;
    }
    if (t.startsWith('pick:') && this.raid) {
      const id = t.slice(5);
      if (this.picked.includes(id)) this.picked = this.picked.filter((q) => q !== id);
      else if (this.picked.length < this.raid.max_actions) this.picked.push(id);
      return this.redraw();
    }
    if (t === 'resolve') void this.resolve();
  }

  private async start(target: Target): Promise<void> {
    if (this.busyLocal) return;
    this.busyLocal = true;
    const r = await store.write<Started>('/raids/start', { defender_id: target.defender_id });
    this.busyLocal = false;
    if (!r) return this.redraw();
    this.raid = r;
    this.picked = [];
    this.mode = 'attack';
    this.redraw();
  }

  private async resolve(): Promise<void> {
    if (!this.raid || this.busyLocal) return;
    this.busyLocal = true;
    const r = await store.write<{ outcome: Outcome }>('/raids/resolve', { raid_id: this.raid.raid_id, actions: this.picked.map((tile_id) => ({ tile_id })) });
    this.busyLocal = false;
    if (!r) return this.redraw();
    this.outcome = r.outcome;
    this.mode = 'result';
    this.redraw();
  }
}
