// A coarse uniform grid over the map's buildings and props, so a body, shot or sight line only
// tests the few nearby instead of every one on the map (about 2,500 with props). Buildings never
// move during a round (a collapse only flips a flag), so the grid is built once per map.
// Queries return indices in ascending order: callers see the same buildings in the same order as
// a full scan, so results match it exactly.
import type { Rect } from './map';

const CELL = 12;

export class RectGrid {
  private cols: number;
  private rows: number;
  private cells: number[][];
  private seen: Uint32Array;
  private stamp = 0;
  private out: number[] = [];

  constructor(rects: readonly Rect[], w: number, h: number) {
    this.cols = Math.max(1, Math.ceil(w / CELL));
    this.rows = Math.max(1, Math.ceil(h / CELL));
    this.cells = Array.from({ length: this.cols * this.rows }, () => []);
    this.seen = new Uint32Array(rects.length);
    rects.forEach((r, i) => {
      const [c0, r0, c1, r1] = this.span(r.x0, r.y0, r.x1, r.y1);
      for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) this.cells[cy * this.cols + cx].push(i);
    });
  }

  /** Indices of every rect whose box may overlap (x0,y0)-(x1,y1), ascending. The array is reused
   *  by the next call. */
  query(x0: number, y0: number, x1: number, y1: number): readonly number[] {
    const out = this.out;
    out.length = 0;
    if (++this.stamp === 0xffffffff) { this.seen.fill(0); this.stamp = 1; }
    const s = this.stamp, [c0, r0, c1, r1] = this.span(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1));
    for (let cy = r0; cy <= r1; cy++) {
      for (let cx = c0; cx <= c1; cx++) {
        for (const i of this.cells[cy * this.cols + cx]) {
          if (this.seen[i] === s) continue;
          this.seen[i] = s;
          out.push(i);
        }
      }
    }
    if (c0 !== c1 || r0 !== r1) out.sort((a, b) => a - b);
    return out;
  }

  private span(x0: number, y0: number, x1: number, y1: number): [number, number, number, number] {
    const cl = (v: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor(v / CELL)));
    return [cl(x0, this.cols), cl(y0, this.rows), cl(x1, this.cols), cl(y1, this.rows)];
  }
}
