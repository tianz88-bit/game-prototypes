// The milestone 1 map: Downtown (west, territory 4) + Civic Plaza (east, territory 5).
// World units are metres; x runs east, y runs south. The layout is generated from a fixed seed,
// so the server and every client build exactly the same city.
//
// Streets form a grid. Downtown blocks are split into lots with tall towers (the destruction
// showcase); Civic Plaza has a wide open square ringed by large, low government buildings.
// Five capture points: A and B in Downtown, C on the border crossroads, D and E in Civic Plaza.
import { makeRng } from './rng';
import { TUNE } from './tune';

export const MAP_W = 320;
export const MAP_H = 192;
export const MAP_SEED = 4511;
/** Street centre lines. Streets are STREET_W wide. */
export const STREETS_X = [40, 80, 120, 160, 200, 240, 280];
export const STREETS_Y = [36, 76, 116, 156];
export const STREET_W = 12;
/** Downtown is x < BORDER_X, Civic Plaza is x >= BORDER_X. */
export const BORDER_X = 160;

export type Side = 1 | 2;
export const SIDE_NAMES: Record<Side, string> = { 1: 'Blue', 2: 'Red' };

export interface Rect { x0: number; y0: number; x1: number; y1: number }

export interface Building extends Rect {
  id: number;
  h: number;
  maxHp: number;
  hp: number;
  collapsed: boolean;
  /** Collapse direction (0 +x, 1 +y, 2 -x, 3 -y): the side the rubble spills to. */
  dir: number;
  /** Rubble pile spilled into the street: blocks vehicles once collapsed. */
  spill: Rect | null;
  /** 0 Downtown, 1 Civic Plaza (look only). */
  district: 0 | 1;
}

export interface PointDef { id: number; name: string; x: number; y: number; start: 0 | Side }

export const POINTS: PointDef[] = [
  { id: 0, name: 'A', x: 60, y: 96, start: 1 },
  { id: 1, name: 'B', x: 100, y: 56, start: 1 },
  { id: 2, name: 'C', x: 160, y: 116, start: 0 },
  { id: 3, name: 'D', x: 200, y: 76, start: 2 },
  { id: 4, name: 'E', x: 260, y: 136, start: 2 },
];

export const BASES: Record<Side, { x: number; y: number }> = { 1: { x: 14, y: 96 }, 2: { x: 306, y: 96 } };

const blockXs = STREETS_X.slice(0, -1).map((c, i) => [c + STREET_W / 2, STREETS_X[i + 1] - STREET_W / 2]);
const blockYs = [[4, STREETS_Y[0] - STREET_W / 2], ...STREETS_Y.slice(0, -1).map((c, i) => [c + STREET_W / 2, STREETS_Y[i + 1] - STREET_W / 2]), [STREETS_Y[STREETS_Y.length - 1] + STREET_W / 2, MAP_H - 4]];

/** Blocks kept open: point plazas and the Civic square. [col, row] */
const OPEN_BLOCKS = new Set(['0,2', '1,1', '3,1', '3,2', '4,1', '4,2', '5,3']);

export function buildCity(seed = MAP_SEED): Building[] {
  const rng = makeRng(seed);
  const out: Building[] = [];
  const add = (x0: number, y0: number, x1: number, y1: number, h: number, district: 0 | 1) => {
    const b: Building = { id: out.length, x0, y0, x1, y1, h, maxHp: 0, hp: 0, collapsed: false, dir: 0, spill: null, district };
    b.maxHp = b.hp = buildingHp(b);
    out.push(b);
  };
  for (let c = 0; c < blockXs.length; c++) {
    for (let r = 0; r < blockYs.length; r++) {
      if (OPEN_BLOCKS.has(`${c},${r}`)) continue;
      const [bx0, bx1] = blockXs[c];
      const [by0, by1] = blockYs[r];
      const civic = bx0 >= BORDER_X;
      if (!civic) {
        // Downtown: 2 x 2 lots split by alleys, towers taller toward the city centre.
        const mx = (bx0 + bx1) / 2, my = (by0 + by1) / 2, alley = 2.5;
        const lots = [[bx0, by0, mx - alley / 2, my - alley / 2], [mx + alley / 2, by0, bx1, my - alley / 2], [bx0, my + alley / 2, mx - alley / 2, by1], [mx + alley / 2, my + alley / 2, bx1, by1]];
        // Merge some lot pairs into wider slabs.
        const merge = rng();
        if (merge < 0.3) { lots.splice(0, 2, [bx0, by0, bx1, my - alley / 2]); }
        else if (merge < 0.5) { lots.splice(2, 2, [bx0, my + alley / 2, bx1, by1]); }
        const centre = 1 - Math.abs((bx0 + bx1) / 2 - 130) / 110;
        for (const [x0, y0, x1, y1] of lots) {
          if (rng() < 0.12) continue;
          const h = Math.round(12 + centre * 10 + rng() * 10);
          add(x0 + 0.8, y0 + 0.8, x1 - 0.8, y1 - 0.8, h, 0);
        }
      } else {
        // Civic Plaza: one or two big, low government buildings per block.
        const inset = 2.5;
        if (rng() < 0.45) {
          const mx = (bx0 + bx1) / 2;
          add(bx0 + inset, by0 + inset, mx - 1.5, by1 - inset, Math.round(9 + rng() * 6), 1);
          add(mx + 1.5, by0 + inset, bx1 - inset, by1 - inset, Math.round(9 + rng() * 6), 1);
        } else add(bx0 + inset, by0 + inset, bx1 - inset, by1 - inset, Math.round(10 + rng() * 7), 1);
      }
    }
  }
  return out;
}

export function buildingHp(b: Rect & { h: number }): number {
  return Math.max(TUNE.buildings.minHp, Math.round((b.x1 - b.x0) * (b.y1 - b.y0) * b.h * TUNE.buildings.hpPerCubicMeter));
}

/** Where the rubble spills when a building collapses toward `dir`. Same rule on server and client. */
export function spillRect(b: Rect, dir: number): Rect {
  const depth = TUNE.buildings.spillDepth;
  const frac = TUNE.buildings.spillWidthFrac;
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  const hw = ((b.x1 - b.x0) * frac) / 2, hh = ((b.y1 - b.y0) * frac) / 2;
  let r: Rect;
  if (dir === 0) r = { x0: b.x1, y0: cy - hh, x1: b.x1 + depth, y1: cy + hh };
  else if (dir === 2) r = { x0: b.x0 - depth, y0: cy - hh, x1: b.x0, y1: cy + hh };
  else if (dir === 1) r = { x0: cx - hw, y0: b.y1, x1: cx + hw, y1: b.y1 + depth };
  else r = { x0: cx - hw, y0: b.y0 - depth, x1: cx + hw, y1: b.y0 };
  return { x0: Math.max(0, r.x0), y0: Math.max(0, r.y0), x1: Math.min(MAP_W, r.x1), y1: Math.min(MAP_H, r.y1) };
}

/** Quantize a direction vector to the nearest cardinal (0 +x, 1 +y, 2 -x, 3 -y). */
export function cardinal(dx: number, dy: number): number {
  if (Math.abs(dx) >= Math.abs(dy)) return dx >= 0 ? 0 : 2;
  return dy >= 0 ? 1 : 3;
}

export function inRect(r: Rect, x: number, y: number, pad = 0): boolean {
  return x >= r.x0 - pad && x <= r.x1 + pad && y >= r.y0 - pad && y <= r.y1 + pad;
}

/** Segment (x0,y0)->(x1,y1) against a rect: the entry fraction 0..1, or -1 if it misses. */
export function segRect(x0: number, y0: number, x1: number, y1: number, r: Rect): number {
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dy = y1 - y0;
  const clip = (p: number, q: number): boolean => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  if (clip(-dx, x0 - r.x0) && clip(dx, r.x1 - x0) && clip(-dy, y0 - r.y0) && clip(dy, r.y1 - y0)) return t0;
  return -1;
}

/** Push a circle out of a rect. Returns true if it moved. */
export function pushOut(p: { x: number; y: number }, rad: number, r: Rect): boolean {
  const cx = Math.max(r.x0, Math.min(p.x, r.x1));
  const cy = Math.max(r.y0, Math.min(p.y, r.y1));
  const dx = p.x - cx, dy = p.y - cy;
  const d2 = dx * dx + dy * dy;
  if (d2 >= rad * rad) return false;
  if (d2 > 1e-6) {
    const d = Math.sqrt(d2);
    p.x = cx + (dx / d) * rad;
    p.y = cy + (dy / d) * rad;
    return true;
  }
  // Centre inside the rect: leave by the nearest face.
  const l = p.x - r.x0, rr = r.x1 - p.x, t = p.y - r.y0, b = r.y1 - p.y;
  const m = Math.min(l, rr, t, b);
  if (m === l) p.x = r.x0 - rad; else if (m === rr) p.x = r.x1 + rad; else if (m === t) p.y = r.y0 - rad; else p.y = r.y1 + rad;
  return true;
}
