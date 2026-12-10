// Navigation: flow fields over a 4 m grid, one per capture point and per layer.
//   'veh' (ground vehicles): standing buildings (inflated) block; rubble spills and props are slow.
//   'inf' (creep infantry):  only standing buildings block; infantry climb over spills.
//   'air' (helis):           only standing towers taller than the heli's flight height block.
// Collapsed footprints are passable but cost more (rubble). Rebuilt whenever a building falls,
// which is how destruction opens and closes lanes for everyone, bots included.
import { KIND_RULES, MAP_H, MAP_W, inRect, isTower, type Building, type PointDef, type Rect } from './map';

export const CELL = 4;
export const COLS = MAP_W / CELL;
export const ROWS = MAP_H / CELL;
export type Layer = 'veh' | 'inf' | 'air';
const LAYERS: Layer[] = ['veh', 'inf', 'air'];
/** Padding that makes a prop mark every grid cell it overlaps (rasterizing tests cell centres). */
const PROP_PAD = CELL / 2 - 0.1;

const SQ2 = Math.SQRT2;
const NB_DC = [1, -1, 0, 0, 1, 1, -1, -1], NB_DR = [0, 0, 1, -1, 1, -1, 1, -1], NB_W = [1, 1, 1, 1, SQ2, SQ2, SQ2, SQ2];
const NB = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQ2], [1, -1, SQ2], [-1, 1, SQ2], [-1, -1, SQ2]] as const;

export class Nav {
  /** Per layer: 0 free, 1 blocked, 2 rubble (slow). */
  readonly grid: Record<Layer, Uint8Array> = { veh: new Uint8Array(COLS * ROWS), inf: new Uint8Array(COLS * ROWS), air: new Uint8Array(COLS * ROWS) };
  /** fields[layer][point] = distance to that point per cell (Infinity where unreachable). */
  readonly fields: Record<Layer, Float64Array[]> = { veh: [], inf: [], air: [] };

  private points: PointDef[] = [];
  private readonly heap = new MinHeap();
  /** Fields still to recompute after the last repaint, done a few per tick by `work` so a building
   *  or prop falling never stalls one frame. Until each is redone the old field stays in use. */
  private pending: [Layer, number][] = [];

  /** Repaint the grids now; recompute every field now (`sync`, on a new round) or over the next
   *  ticks (see `work`). */
  rebuild(buildings: Building[], water: Rect[], points: PointDef[], sync = true, w = MAP_W) {
    this.points = points;
    for (const layer of LAYERS) {
      const g = this.grid[layer];
      g.fill(0);
      const pad = layer === 'veh' ? 1.6 : layer === 'air' ? 2.4 : 0.2;
      // Rasterize each rect over the cells whose centres it covers (with the layer's padding).
      // Blocked (1) always wins over rubble (2), so the paint order does not matter.
      const paint = (r: Rect, v: 1 | 2, pad: number) => {
        // A turned footprint's padded box reaches up to pad * sqrt(2) past its bounding box.
        const p = r.ang !== undefined ? pad * 1.42 : pad;
        const c0 = Math.max(0, Math.ceil((r.x0 - p) / CELL - 0.5)), c1 = Math.min(COLS - 1, Math.floor((r.x1 + p) / CELL - 0.5));
        const r0 = Math.max(0, Math.ceil((r.y0 - p) / CELL - 0.5)), r1 = Math.min(ROWS - 1, Math.floor((r.y1 + p) / CELL - 0.5));
        for (let row = r0; row <= r1; row++) {
          for (let col = c0; col <= c1; col++) {
            // A turned footprint covers only the cells whose centres fall inside it.
            if (r.ang !== undefined && !inRect(r, (col + 0.5) * CELL, (row + 0.5) * CELL, pad)) continue;
            const i = row * COLS + col;
            if (v === 1 || g[i] === 0) g[i] = v;
          }
        }
      };
      // A TDM arena is narrower than the grid: everything past its east edge is closed.
      if (w < MAP_W) paint({ x0: w, y0: -CELL, x1: MAP_W + CELL, y1: MAP_H + CELL }, 1, 0);
      if (layer === 'air') {
        for (const b of buildings) if (isTower(b)) paint(b, 1, pad);
      } else for (const w of water) paint(w, 1, pad);
      for (const b of buildings) {
        if (layer === 'air') break;
        if (!b.collapsed) {
          // Vehicles drive through crushable props (slowly: they flatten them); infantry go around.
          // Props are thinner than a cell, so they mark every cell they touch (PROP_PAD), or the
          // flow field would lead troops and bots straight into a fence.
          if (b.kind === 'building') paint(b, 1, pad);
          // Ground vehicles cross every prop at half speed (cars and fences flatten; walls and
          // sandbags stay as infantry cover).
          else if (layer === 'veh') paint(b, 2, PROP_PAD);
          else paint(b, 1, PROP_PAD);
        } else {
          paint(b, 2, 0);
          if (b.spill) paint(b.spill, 2, 0);
        }
      }
      if (sync || this.fields[layer].length !== points.length) this.fields[layer] = points.map((p) => this.field(g, p.x, p.y));
    }
    this.pending = sync ? [] : LAYERS.flatMap((l) => points.map((_, i) => [l, i] as [Layer, number]));
  }

  /** Recompute up to `n` pending fields. */
  work(n: number) {
    while (n-- > 0 && this.pending.length) {
      const [layer, i] = this.pending.shift()!;
      const p = this.points[i];
      this.fields[layer][i] = this.field(this.grid[layer], p.x, p.y);
    }
  }

  private field(g: Uint8Array, tx: number, ty: number): Float64Array {
    const dist = new Float64Array(COLS * ROWS).fill(Infinity);
    const start = cellOf(tx, ty);
    dist[start] = 0;
    const heap = this.heap;
    heap.clear();
    heap.push(0, start);
    while (heap.size) {
      const d = heap.topCost(), i = heap.pop();
      if (d > dist[i]) continue;
      const c = i % COLS, r = (i / COLS) | 0;
      for (let k = 0; k < 8; k++) {
        const dc = NB_DC[k], dr = NB_DR[k];
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
        const ni = nr * COLS + nc;
        const gv = g[ni];
        if (gv === 1) continue;
        if (k >= 4 && (g[r * COLS + nc] === 1 || g[nr * COLS + c] === 1)) continue;
        const nd = d + NB_W[k] * (gv === 2 ? 2 : 1);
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

/** Binary min-heap of (cost, cell) pairs, in typed arrays that grow as needed and are reused. */
class MinHeap {
  private cost = new Float64Array(4096);
  private item = new Int32Array(4096);
  size = 0;
  clear() { this.size = 0; }
  topCost(): number { return this.cost[0]; }
  push(c: number, v: number) {
    if (this.size === this.cost.length) {
      const nc = new Float64Array(this.size * 2), ni = new Int32Array(this.size * 2);
      nc.set(this.cost); ni.set(this.item);
      this.cost = nc; this.item = ni;
    }
    const cost = this.cost, item = this.item;
    let k = this.size++;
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
    const n = --this.size;
    if (n) {
      const lc = cost[n], lv = item[n];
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
