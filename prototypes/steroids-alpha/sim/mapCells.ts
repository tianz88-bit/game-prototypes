import { wrap } from './wrap';

/** Broad phase only. Each wrapped bucket is visited at most once, even beyond half a world.
 * The returned buffer is borrowed until the next query on this index. */
export class MapCells<T> {
  private readonly bins: T[][];
  private readonly used: T[][] = [];
  private readonly results: T[] = [];
  private readonly dx: number;
  private readonly dy: number;
  constructor(width: number, height: number, private readonly n = 12) {
    this.dx = width / n;
    this.dy = height / n;
    this.bins = Array.from({length:n*n}, () => []);
  }

  clear(): void {
    for (const bin of this.used) bin.length = 0;
    this.used.length = this.results.length = 0;
  }

  add(item: T, x: number, y: number): void {
    const ix = wrap(Math.floor(x / this.dx), this.n);
    const iy = wrap(Math.floor(y / this.dy), this.n);
    const bin = this.bins[iy * this.n + ix];
    if (!bin.length) this.used.push(bin);
    bin.push(item);
  }

  near(x: number, y: number, radius: number): readonly T[] {
    const out = this.results, n = this.n;
    out.length = 0;
    const x0 = Math.floor((x-radius)/this.dx), y0 = Math.floor((y-radius)/this.dy);
    const x1 = Math.min(x0+n-1, Math.floor((x+radius)/this.dx));
    const y1 = Math.min(y0+n-1, Math.floor((y+radius)/this.dy));
    const first = wrap(x0,n);
    for (let j=y0; j<=y1; j++) {
      const row = wrap(j,n)*n;
      let col = first;
      for (let i=x0; i<=x1; i++) {
        const bin = this.bins[row+col];
        for (let k=0; k<bin.length; k++) out.push(bin[k]);
        if (++col === n) col=0;
      }
    }
    return out;
  }
}
