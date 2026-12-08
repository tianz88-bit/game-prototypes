// Dig view (CLIENT_BRIEF "Screens"): the server rolls; this scene only animates the returned
// faces[] and tile_deltas[] in order, then shows the server's board. No local RNG, no outcome math.
import Phaser from 'phaser';
import { Sfx } from 'dig-kit';
import { WIDTH } from '../env';
import type { Intent } from '../input/intents';
import { store } from '../net/store';
import type { BoardView, Loot, RollResult } from '../net/types';
import { cellPos, layoutBoard, pillowSkin } from '../render/board';
import type { BoardLayout } from '../render/board';
import { tune } from '../tune';
import { C, formatDuration } from '../ui/ui';
import { BOTTOM, ContentScene, TOP } from './content';

const FACE_STYLE: Record<string, { color: number; label: string }> = {
  miss: { color: 0x4a4458, label: 'MISS' },
  strike: { color: 0x8fa3b8, label: '1' },
  critical: { color: 0xffa23a, label: 'CRIT' },
  wild: { color: 0xb35cff, label: 'WILD' },
  lucky: { color: 0xf5c542, label: 'LUCKY' },
};

export function lootLabel(l: Loot): string {
  if (l.kind === 'currency') return `${l.min === l.max ? l.min : `${l.min}-${l.max}`} ${l.currency}`;
  if (l.kind === 'chest') return `${l.chest} chest`;
  return `${l.qty ?? 1} ${l.item_id}`;
}

export class DigScene extends ContentScene {
  protected readonly feature = 'dig';
  private tool = 'pickaxe';
  private sfx!: Sfx;
  /** Board on screen: the server's board, with hp values replaced by tile_deltas as they land. */
  private shown: BoardView | null = null;
  private animating = false;
  private dice: { face: string }[] = [];
  private flashCell: number | null = null;
  private layout: BoardLayout | null = null;
  private lastResult: RollResult | null = null;
  private combo = 0;

  constructor() {
    super('dig');
  }

  protected enter(): void {
    this.sfx = new Sfx(this, { volume: () => tune.feel.volume, pitchStep: () => tune.feel.pitchStepPerHit, pitchStepMax: () => tune.feel.pitchStepMax });
    this.time.addEvent({ delay: 1000, loop: true, callback: () => !this.animating && this.redraw() });
  }

  private board(): BoardView | null {
    if (this.animating && this.shown) return this.shown;
    const b = store.state?.boards[0] ?? null;
    this.shown = b ? (JSON.parse(JSON.stringify(b)) as BoardView) : null;
    return this.shown;
  }

  protected draw(): void {
    const s = store.state!;
    const ui = this.ui;
    const owned = s.tools.map((t) => t.tool_id);
    if (!owned.includes(this.tool)) this.tool = owned[0] ?? 'pickaxe';
    const b = this.board();
    let y = TOP();
    // Level / XP (xp_per_level is public config; display only).
    const per = (store.config.levels as { xp_per_level?: number } | undefined)?.xp_per_level ?? 100;
    ui.text(16, y, b ? `World ${b.world_id} · Board ${b.board_index + 1}` : 'All boards cleared', 15, C.text, [0, 0], true);
    ui.text(WIDTH - 16, y, `Lv ${s.player.level}`, 13, C.dim, [1, 0]);
    ui.meter(WIDTH - 120, y + 20, 104, 6, (s.player.xp % per) / per, C.blue);
    if (b) ui.text(16, y + 20, `${b.hidden_treasures} treasure${b.hidden_treasures === 1 ? '' : 's'} hidden · ${b.hp_remaining} hp left`, 12, C.dim);
    y += 40;

    // Board.
    const boardBottom = BOTTOM() - 250;
    if (b) {
      const l = layoutBoard(b, 12, y, WIDTH - 24, boardBottom - y, tune.layout.boardMaxCell, tune.layout.boardGap);
      this.layout = l;
      const under = ui.add(this.add.graphics());
      const imgs: Phaser.GameObjects.Image[] = [];
      const over = this.add.graphics();
      b.cells.forEach((c, i) => {
        const p = cellPos(l, b, i);
        const img = pillowSkin.cell(this, under, over, p.x, p.y, l.cell, c.hp, c.max, c.hard, Math.floor(i / b.width), b.height, i);
        if (img) imgs.push(ui.add(img));
        if (c.hp > 0 && l.cell >= 36) ui.text(p.x + l.cell - 6, p.y + 4, String(c.hp), 11, '#ffffffcc', [1, 0]);
      });
      ui.add(over);
      if (this.flashCell !== null && this.flashCell < b.cells.length) {
        const p = cellPos(l, b, this.flashCell);
        ui.panel(p.x, p.y, l.cell, l.cell, 0xffffff, 0.55, 8);
      }
      for (const t of b.treasures) {
        const p = cellPos(l, b, t.cell);
        const cx = p.x + l.cell / 2;
        const cy = p.y + l.cell / 2;
        const g = ui.add(this.add.graphics());
        if (t.collected) {
          g.lineStyle(2, C.good, 0.6);
          g.strokeCircle(cx, cy, l.cell * 0.22);
          continue;
        }
        g.fillStyle(C.gold, 1);
        g.fillPoints(
          [
            { x: cx, y: cy - l.cell * 0.3 },
            { x: cx + l.cell * 0.26, y: cy },
            { x: cx, y: cy + l.cell * 0.3 },
            { x: cx - l.cell * 0.26, y: cy },
          ] as Phaser.Types.Math.Vector2Like[],
          true,
        );
        g.lineStyle(2, 0xffffff, 0.9);
        g.strokePoints([{ x: cx, y: cy - l.cell * 0.3 }, { x: cx + l.cell * 0.26, y: cy }, { x: cx, y: cy + l.cell * 0.3 }, { x: cx - l.cell * 0.26, y: cy }] as Phaser.Types.Math.Vector2Like[], true);
        g.lineStyle(3, C.gold, 0.35);
        g.strokeCircle(cx, cy, l.cell * 0.42);
        ui.zone(`treasure:${t.id}`, p.x, p.y, l.cell, l.cell, 2);
      }
    } else {
      ui.panel(20, y, WIDTH - 40, 120, C.panel);
      ui.text(WIDTH / 2, y + 60, 'Every board is cleared. More worlds arrive from the server.', 14, C.dim, [0.5, 0.5], false, WIDTH - 80);
    }

    // Dice tray: the faces the server returned, in order.
    let ty = BOTTOM() - 236;
    ui.panel(12, ty, WIDTH - 24, 64, C.panel, 0.9);
    if (this.dice.length) {
      const size = this.dice.length > 10 ? 24 : 36;
      const per = Math.floor((WIDTH - 40) / (size + 4));
      this.dice.forEach((d, i) => {
        const st = FACE_STYLE[d.face] ?? FACE_STYLE.miss;
        const x = 20 + (i % per) * (size + 4);
        const yy = ty + 8 + Math.floor(i / per) * (size + 4);
        ui.panel(x, yy, size, size, st.color, 1, 6);
        ui.text(x + size / 2, yy + size / 2, st.label, size > 30 ? (st.label.length > 2 ? 9 : 16) : 7, '#ffffff', [0.5, 0.5], true);
      });
    } else ui.text(WIDTH / 2, ty + 32, 'Tap ROLL: the server throws your dice', 13, C.dim, [0.5, 0.5]);
    ty += 72;

    // Tokens and pity.
    const tok = s.tokens;
    if (tok) {
      const next = tok.next_grant_at - store.now();
      ui.text(16, ty, `Tokens ${tok.refresh_tokens}/${tok.max}`, 14, C.text, [0, 0], true);
      ui.text(16, ty + 18, tok.refresh_tokens >= tok.max ? 'Full' : `More in ${formatDuration(next)}`, 11, C.dim);
      ui.text(WIDTH - 16, ty, `Pity ${tok.pity}/${tok.pity_threshold}`, 12, C.dim, [1, 0]);
      ui.meter(WIDTH - 136, ty + 20, 120, 8, tok.pity / Math.max(1, tok.pity_threshold), C.gold);
    }
    ty += 42;

    // Tool picker.
    const tw = (WIDTH - 24 - 16) / 3;
    const all = [
      { id: 'pickaxe', name: 'Pickaxe' },
      { id: 'hammer', name: 'Hammer' },
      { id: 'c4', name: 'C4' },
    ];
    all.forEach((t, i) => {
      const def = s.tools.find((x) => x.tool_id === t.id);
      ui.button(`tool:${t.id}`, 12 + i * (tw + 8), ty, tw, 46, def?.name ?? t.name, {
        disabled: !def,
        selected: this.tool === t.id,
        sub: def ? `${def.dice_min}-${def.dice_max} dice` : 'locked',
        size: 14,
        fill: this.tool === t.id ? C.blue : C.panelHi,
      });
    });
    ty += 56;

    // Roll: the one-thumb button.
    const can = !!b && !!tok && tok.refresh_tokens > 0 && !this.animating;
    ui.button('roll', 12, ty, WIDTH - 24, BOTTOM() - ty, this.animating ? '…' : 'ROLL', { size: 26, fill: can ? C.accent : C.disabled, sub: tok ? `costs a token · ${tok.refresh_tokens} left` : undefined });
    // A roll with 0 tokens still goes to the server, so its own message is what the player sees.
    if (!can && !this.animating && b && tok) this.ui.zone('roll', 12, ty, WIDTH - 24, BOTTOM() - ty);
  }

  protected onIntent(i: Intent): void {
    if (i.kind === 'move' && i.target === 'key:step') {
      const owned = store.state?.tools.map((t) => t.tool_id) ?? [];
      const at = owned.indexOf(this.tool);
      if (owned.length) this.tool = owned[(at + (i.dx ?? 1) + owned.length) % owned.length];
      return this.redraw();
    }
    if (i.kind !== 'primary' || !i.target) return;
    if (i.target === 'roll' || i.target === 'key:main') void this.roll();
    else if (i.target.startsWith('tool:')) {
      this.tool = i.target.slice(5);
      this.sfx.uiTap();
      this.redraw();
    } else if (i.target.startsWith('treasure:')) void this.collect(i.target.slice(9));
  }

  private async roll(): Promise<void> {
    if (this.animating || store.busy) return;
    const b = store.state?.boards[0];
    if (!b) return;
    this.sfx.rollStart();
    this.animating = true;
    this.shown = JSON.parse(JSON.stringify(b)) as BoardView;
    this.dice = [];
    this.redraw();
    const r = await store.write<RollResult>('/dig/roll', { board_id: b.board_id, tool: this.tool });
    if (!r) {
      this.animating = false;
      this.redraw();
      return;
    }
    this.lastResult = r;
    await this.animate(r);
  }

  /** Plays the server's result: each die lands in turn, damaging faces consume tile_deltas in order. */
  private async animate(r: RollResult): Promise<void> {
    const deltas = [...r.tile_deltas];
    const wait = (ms: number): Promise<void> => new Promise((res) => this.time.delayedCall(ms, res));
    this.combo = 0;
    for (let i = 0; i < r.faces.length; i++) {
      const f = r.faces[i];
      this.dice.push({ face: f.face });
      this.sfx.dieLand(i);
      if (f.damage > 0 && f.cell !== null) {
        const d = deltas.shift();
        if (d && this.shown) {
          this.shown.cells[d.cell].hp = d.hp_after;
          this.flashCell = d.cell;
          this.combo++;
          this.sfx.hit(this.combo, false);
          if (d.hp_after === 0) this.sfx.strikeBreak(this.combo);
          const revealed = r.treasures_revealed.find((t) => t.cell === d.cell);
          if (revealed && !this.shown.treasures.some((t) => t.id === revealed.id)) {
            this.shown.treasures.push({ id: revealed.id, cell: revealed.cell, loot: revealed.loot, collected: false });
            this.sfx.treasure();
          }
        }
      } else if (f.blocked) this.sfx.miss();
      else if (f.face === 'miss') this.sfx.miss();
      if (f.face === 'critical') {
        this.sfx.critical();
        this.cameras.main.shake(tune.anim.shakeMs, tune.anim.shakeSmall);
      } else if (f.face === 'wild') {
        this.sfx.wild();
        this.cameras.main.shake(tune.anim.shakeMs, tune.anim.shakeBig);
      } else if (f.face === 'lucky') {
        this.sfx.lucky();
        this.cameras.main.shake(tune.anim.shakeMs, tune.anim.shakeBig);
      }
      this.redraw();
      await wait(tune.anim.hitFlashMs);
      this.flashCell = null;
      this.redraw();
      await wait(Math.max(0, tune.anim.dieIntervalMs - tune.anim.hitFlashMs));
    }
    // The server's board is the truth from here on.
    this.shown = r.board;
    if (store.state) {
      const s = store.state;
      s.boards = s.boards.map((x) => (x.board_id === r.board.board_id ? r.board : x));
      if (s.tokens) {
        s.tokens.refresh_tokens = r.refresh_tokens;
        s.tokens.pity = r.pity.score;
      }
    }
    this.animating = false;
    if (r.pity.forced_lucky) store.toast('Pity paid out: a Lucky die', 'good');
    if (r.treasures_revealed.length) store.toast(`Treasure! Tap it to collect`, 'good');
    if (r.board_cleared) {
      this.sfx.cleared();
      store.toast(`Board cleared${r.xp_gained ? ` · +${r.xp_gained} xp` : ''}`, 'good');
      this.cameras.main.flash(tune.anim.clearBannerMs / 3, 255, 220, 120);
    }
    this.redraw();
  }

  private async collect(treasureId: string): Promise<void> {
    if (this.animating) return;
    const b = store.state?.boards.find((x) => x.treasures.some((t) => t.id === treasureId)) ?? this.shown;
    if (!b) return;
    const res = await store.write<{ reward: Record<string, unknown> }>('/dig/collect', { board_id: b.board_id, treasure_id: treasureId });
    if (!res) return;
    this.sfx.treasure();
    const rw = res.reward as { kind: string; granted?: Record<string, number>; capped?: Record<string, number>; chest?: string; timer?: { ends_at: number }; qty?: number; item_id?: string };
    if (rw.kind === 'currency') {
      const got = Object.entries(rw.granted ?? {}).map(([c, v]) => `+${v} ${c}`).join(', ');
      const cut = Object.entries(rw.capped ?? {}).map(([c, v]) => `${v} ${c}`).join(', ');
      store.toast(`${got || 'Nothing fits'}${cut ? ` (Vault full, lost ${cut})` : ''}`, 'good');
    } else if (rw.kind === 'chest') store.toast(`${rw.chest} chest: opens in ${formatDuration((rw.timer?.ends_at ?? 0) - store.now())} (Base)`, 'good');
    else store.toast(`+${rw.qty ?? 1} ${rw.item_id}`, 'good');
    if (store.state) {
      for (const bd of store.state.boards) for (const t of bd.treasures) if (t.id === treasureId && bd.board_id === b.board_id) t.collected = true;
    }
    this.redraw();
  }
}

