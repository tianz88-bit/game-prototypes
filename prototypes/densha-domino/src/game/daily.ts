import type { Axis, Dir, Level } from './types';
import { parseLevel, type LevelSource } from './levels';
import { PACK } from './pack';

/**
 * Daily puzzle (owner, 30 November 2026, after Food Fitter). Each date picks one of the harder pack levels and shows
 * it in one of the 8 board symmetries (mirror left-right, mirror up-down, swap rows and columns). The rules have no
 * preferred direction, so the turned board keeps its par and quality proof; scripts/check-densha-daily.mjs checks it.
 */

/** Pack levels used for dailies: past the pack's ten easiest. Taken from pack.ts directly, so reordering the
 * level list (order.ts) does not change which board a date gets. */
export const DAILY_POOL: LevelSource[] = PACK.slice(10);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Local calendar date as YYYY-MM-DD. */
export function dateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** The day before a date key. */
export function previousKey(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  return dateKey(new Date(y, m - 1, d - 1));
}

function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** One of the 8 symmetries: bit 1 mirrors columns, bit 2 mirrors rows, bit 4 swaps rows and columns. */
export function transformSource(src: LevelSource, t: number): LevelSource {
  const H = src.rows.length, W = src.rows[0].length, swap = (t & 4) !== 0;
  const out = Array.from({ length: swap ? W : H }, () => Array<string>(swap ? H : W).fill('.'));
  const cells = new Map<string, [number, number][]>();
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = src.rows[r][c];
    let r1 = t & 2 ? H - 1 - r : r, c1 = t & 1 ? W - 1 - c : c;
    if (swap) [r1, c1] = [c1, r1];
    out[r1][c1] = ch;
    if (/[A-Z]/.test(ch)) { const list = cells.get(ch) ?? []; list.push([r, c]); cells.set(ch, list); }
  }
  const axis: Record<string, Axis> = {}, head: Record<string, Dir> = {};
  for (const [letter, list] of cells) {
    const a: Axis = src.axis?.[letter] ?? (list.length > 1 && list[0][0] === list[1][0] ? 'h' : 'v');
    const h: Dir = src.head?.[letter] ?? 1;
    let dr = a === 'v' ? h : 0, dc = a === 'h' ? h : 0;
    if (t & 1) dc = -dc;
    if (t & 2) dr = -dr;
    if (swap) [dr, dc] = [dc, dr];
    axis[letter] = dc !== 0 ? 'h' : 'v';
    head[letter] = (dc !== 0 ? dc : dr) as Dir;
  }
  return { name: src.name, rows: out.map((r) => r.join('')), axis, head, quality: src.quality };
}

export interface Daily { key: string; label: string; source: string; transform: number; level: Level; par: number }

export function dailyFor(key: string = dateKey()): Daily {
  const h = hash('kaiten-daily:' + key);
  const src = DAILY_POOL[h % DAILY_POOL.length], transform = (h >>> 16) & 7;
  const turned = transformSource(src, transform);
  const [, m, d] = key.split('-').map(Number);
  const label = `${d} ${MONTHS[m - 1]}`;
  return { key, label, source: src.name, transform, level: parseLevel(`Daily ${label}`, turned.rows, turned.axis, turned.head), par: src.quality?.par ?? 0 };
}
