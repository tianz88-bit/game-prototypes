// Navigation: flow fields over a 4 m grid, one per capture point and per layer.
//   'veh' (ground vehicles): standing buildings (inflated) and rubble spills block.
//   'inf' (creep infantry):  only standing buildings block; infantry climb over spills.
// Collapsed footprints are passable but cost more (rubble). Rebuilt whenever a building falls,
// which is how destruction opens and closes lanes for everyone, bots included.
import { MAP_H, MAP_W, inRect, type Building, type PointDef, type Rect } from './map';

export const CELL = 4;
export const COLS = MAP_W / CELL;
export const ROWS = MAP_H / CELL;
export type Layer = 'veh' | 'inf';

const SQ2 = Math.SQRT2;
const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQ2], [1, -1, SQ2], [-1, 1, SQ2], [-1, -1, SQ2]] as const;

export class Nav {
  /** Per layer: 0 free, 1 blocked, 2 rubble (slow). */
  readonly grid: Record<Layer, Uint8Array> = { veh: new Uint8Array(COLS * ROWS), inf: new Uint8Array(COLS * ROWS) };
  /** fields[layer][point] = distance to that point per cell (Infinity where unreachable). */
  readonly fields: Record<Layer, Float64Array[]> = { veh: [], inf: [] };

  private points: PointDef[] = [];

  rebuild(buildings: Building[], water: Rect[], points: PointDef[]) {
    this.points = points;
    for (const layer of ['veh', 'inf'] as Layer[]) {
      const g = this.grid[layer];
      g.fill(0);
      const pad = layer === 'veh' ? 1.6 : 0.2;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const x = (c + 0.5) * CELL, y = (r + 0.5) * CELL;
          let v = 0;
          for (const w of water) if (inRect(w, x, y, pad)) v = 1;
          if (v) { g[r * COLS + c] = v; continue; }
          for (const b of buildings) {
            if (!b.collapsed) { if (inRect(b, x, y, pad)) { v = 1; break; } }
            else {
              if (layer === 'veh' && b.spill && inRect(b.spill, x, y, pad)) { v = 1; break; }
              if (inRect(b, x, y) || (b.spill && inRect(b.spill, x, y))) v = 2;
            }
          }
          g[r * COLS + c] = v;
        }
      }
      this.fields[layer] = points.map((p) => this.field(g, p.x, p.y));
    }
  }

  private field(g: Uint8Array, tx: number, ty: number): Float64Array {
    const dist = new Float64Array(COLS * ROWS).fill(Infinity);
    const start = cellOf(tx, ty);
    dist[start] = 0;
    const heap = new MinHeap();
    heap.push(0, start);
    while (heap.size) {
      const d = heap.topCost(), i = heap.pop();
      if (d > dist[i]) continue;
      const c = i % COLS, r = (i / COLS) | 0;
      for (const [dc, dr, w] of NB) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
        const ni = nr * COLS + nc;
        if (g[ni] === 1) continue;
        if (dc && dr && (g[r * COLS + nc] === 1 || g[nr * COLS + c] === 1)) continue;
        const nd = d + w * (g[ni] === 2 ? 2 : 1);
        if (nd < dist[ni]) { dist[ni] = nd; heap.push(nd, ni); }
      }
    }
    return dist;
  }

  dist(layer: Layer, point: number, x: number, y: number): number {
    return this.fields[layer][point][cellOf(x, y)];
  }

  /** Unit direction to walk from (x, y) toward `point`, or null if there already / unreachable. */
  dir(layer: Layer, point: number, x: number, y: number): { x: number; y: number } | null {
    const f = this.fields[layer][point];
    const i = cellOf(x, y);
    const c = i % COLS, r = (i / COLS) | 0;
    let best = f[i], bc = -1, br = -1;
    for (const [dc, dr] of NB) {
      const nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
      const v = f[nr * COLS + nc];
      if (v < best) { best = v; bc = nc; br = nr; }
    }
    if (bc < 0) {
      if (f[i] === 0 || f[i] === Infinity) {
        if (f[i] === 0) return null;
        // Stuck in a blocked cell with no better neighbour: head for the point directly.
        const p = this.points[point];
        const dx = p.x - x, dy = p.y - y, d = Math.hypot(dx, dy) || 1;
        return { x: dx / d, y: dy / d };
      }
      return null;
    }
    const dx = (bc + 0.5) * CELL - x, dy = (br + 0.5) * CELL - y;
    const d = Math.hypot(dx, dy) || 1;
    return { x: dx / d, y: dy / d };
  }

  slow(layer: Layer, x: number, y: number): boolean {
    return this.grid[layer][cellOf(x, y)] === 2;
  }
}

export function cellOf(x: number, y: number): number {
  const c = Math.max(0, Math.min(COLS - 1, Math.floor(x / CELL)));
  const r = Math.max(0, Math.min(ROWS - 1, Math.floor(y / CELL)));
  return r * COLS + c;
}

/** Binary min-heap of (cost, cell) pairs. */
class MinHeap {
  private cost: number[] = [];
  private item: number[] = [];
  get size(): number { return this.cost.length; }
  topCost(): number { return this.cost[0]; }
  push(c: number, v: number) {
    const cost = this.cost, item = this.item;
    let k = cost.length;
    cost.push(c); item.push(v);
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (cost[p] <= c) break;
      cost[k] = cost[p]; item[k] = item[p];
      k = p;
    }
    cost[k] = c; item[k] = v;
  }
  pop(): number {
    const cost = this.cost, item = this.item;
    const top = item[0];
    const lc = cost.pop()!, lv = item.pop()!;
    const n = cost.length;
    if (n) {
      let k = 0;
      for (;;) {
        const a = k * 2 + 1, b = a + 1;
        let m = -1, mc = lc;
        if (a < n && cost[a] < mc) { m = a; mc = cost[a]; }
        if (b < n && cost[b] < mc) { m = b; }
        if (m < 0) break;
        cost[k] = cost[m]; item[k] = item[m];
        k = m;
      }
      cost[k] = lc; item[k] = lv;
    }
    return top;
  }
}
