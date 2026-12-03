// Round maps. Each round's map is the two territories at the front (BRIEF.md "Campaign"): Blue's
// district fills the west half, Red's the east half (mirrored, so both face the border), with point
// C on the border between them. World units are metres; x runs east, y runs south.
//
// Each of the 8 districts has its own generator, written in local half-map coordinates: lx runs
// from the outer (base) edge, 0, to the border, 160; ly is the world y. Generators are seeded by
// district only, so a district always looks the same wherever the front is, and the server and
// every client build exactly the same map from the district pair.
import { DISTRICTS } from './campaign';
import { makeRng } from './rng';
import { TUNE } from './tune';

export const MAP_W = 320;
export const MAP_H = 192;
export const HALF = MAP_W / 2;
export const POINT_COUNT = 5;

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
  /** District index (look only). */
  district: number;
  /** Starts the round already collapsed (Old Town's rubble cover), fallen toward `ruinDir`. */
  ruin: boolean;
  ruinDir: number;
  /** Thin, tall structure (crane, chimney, tower). */
  tall: boolean;
}

export interface PointDef { id: number; name: string; x: number; y: number; start: 0 | Side }

/** Flat ground patch for the renderer (plazas, yards, grass, runways, quays). */
export interface Decor extends Rect { color: string }

export interface GameMap {
  districts: [number, number];
  buildings: Building[];
  /** Water: blocks ground units (not helis, not shots). */
  water: Rect[];
  points: PointDef[];
  decor: Decor[];
}

export const BASES: Record<Side, { x: number; y: number }> = { 1: { x: 14, y: 96 }, 2: { x: MAP_W - 14, y: 96 } };
export const BORDER_POINT = { x: HALF, y: 96 };
const POINT_CLEAR = 15;
const BASE_CLEAR = 30;
const BORDER_CLEAR = 150;

// ------------------------------------------------------------------ district generators

interface Gen {
  rng: () => number;
  /** Add a building (local coords). Lots touching a point, the base zone, the border street or water are skipped. */
  add(x0: number, y0: number, x1: number, y1: number, h: number, o?: { ruin?: boolean; tall?: boolean }): void;
  water(x0: number, y0: number, x1: number, y1: number): void;
  decor(x0: number, y0: number, x1: number, y1: number, color: string): void;
}

interface DistrictDef {
  /** Local positions of the outer (base-side) and inner (border-side) capture points. */
  points: [[number, number], [number, number]];
  /** Sidewalk / yard colour of the district. */
  ground: string;
  build(g: Gen): void;
}

/** Blocks between street centre lines (local coords), clipped to the buildable band. */
function blocks(xs: number[], ys: number[], street: number): Rect[] {
  const out: Rect[] = [];
  const edgesX = [BASE_CLEAR - street / 2, ...xs, BORDER_CLEAR + street / 2];
  const edgesY = [-street / 2 + 2, ...ys, MAP_H + street / 2 - 2];
  for (let i = 0; i < edgesX.length - 1; i++) {
    for (let j = 0; j < edgesY.length - 1; j++) {
      const r = { x0: edgesX[i] + street / 2, y0: edgesY[j] + street / 2, x1: edgesX[i + 1] - street / 2, y1: edgesY[j + 1] - street / 2 };
      if (r.x1 - r.x0 > 4 && r.y1 - r.y0 > 4) out.push(r);
    }
  }
  return out;
}

/** Split a block into nx x nz lots separated by `gap`. */
function lots(b: Rect, nx: number, nz: number, gap: number): Rect[] {
  const out: Rect[] = [];
  const w = (b.x1 - b.x0 - gap * (nx - 1)) / nx, d = (b.y1 - b.y0 - gap * (nz - 1)) / nz;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x0 = b.x0 + i * (w + gap), y0 = b.y0 + j * (d + gap);
    out.push({ x0, y0, x1: x0 + w, y1: y0 + d });
  }
  return out;
}

const inset = (r: Rect, d: number): Rect => ({ x0: r.x0 + d, y0: r.y0 + d, x1: r.x1 - d, y1: r.y1 - d });

export const DISTRICT_DEFS: DistrictDef[] = [
  // 1 Harbor: docks, containers, cranes, water edge.
  {
    points: [[60, 140], [112, 70]],
    ground: '#6f6a5e',
    build(g) {
      g.water(BASE_CLEAR, 0, HALF, 22);
      g.decor(BASE_CLEAR, 22, BORDER_CLEAR, 28, '#9a8f78'); // quay
      for (const x of [52, 92, 132]) g.add(x - 2, 23, x + 2, 27, 24, { tall: true }); // cranes
      for (let y = 34; y < 96; y += 6.5) {
        for (let x = 36; x < 146; x += 8.5) {
          if (g.rng() < 0.28) continue;
          g.add(x, y, x + 7, y + 2.8, g.rng() < 0.4 ? 5.6 : 2.8); // containers
        }
      }
      for (const b of blocks([90], [128], 10)) {
        if (b.y0 < 100) continue;
        for (const l of lots(b, 1, 2, 6)) g.add(l.x0 + 1, l.y0 + 1, l.x1 - 1, l.y1 - 1, 8 + Math.round(g.rng() * 3)); // warehouses
      }
    },
  },
  // 2 Industrial: factories, warehouses, wide streets.
  {
    points: [[60, 48], [118, 150]],
    ground: '#77736b',
    build(g) {
      for (const b of blocks([90], [48, 118], 18)) {
        const two = g.rng() < 0.5;
        for (const l of lots(b, two ? 2 : 1, 1, 6)) g.add(l.x0 + 2, l.y0 + 2, l.x1 - 2, l.y1 - 2, 8 + Math.round(g.rng() * 5));
        if (g.rng() < 0.7) { const cx = b.x1 - 4; g.add(cx - 3.5, b.y0 + 0.5, cx - 0.5, b.y0 + 3.5, 22, { tall: true }); } // chimney
      }
    },
  },
  // 3 Old Town: dense alleys, low buildings, rubble cover.
  {
    points: [[60, 84], [114, 140]],
    ground: '#7d7466',
    build(g) {
      const ys: number[] = [];
      for (let y = 26; y < MAP_H - 10; y += 28) ys.push(y);
      for (const b of blocks([58, 86, 114], ys, 9)) {
        for (const l of lots(b, 2, 2, 1.5)) {
          if (g.rng() < 0.12) continue;
          g.add(l.x0, l.y0, l.x1, l.y1, 5 + Math.round(g.rng() * 5), { ruin: g.rng() < 0.18 });
        }
      }
    },
  },
  // 4 Downtown: tall buildings, the destruction showcase.
  {
    points: [[60, 96], [100, 56]],
    ground: '#70757d',
    build(g) {
      for (const b of blocks([80, 120], [36, 76, 116, 156], 12)) {
        const p = lots(b, 2, 2, 2.5);
        const merge = g.rng();
        const ls = merge < 0.3 ? [{ ...p[0], y1: p[1].y1 }, p[2], p[3]] : merge < 0.5 ? [p[0], p[1], { ...p[2], y1: p[3].y1 }] : p;
        const centre = 1 - Math.abs((b.x0 + b.x1) / 2 - 120) / 110;
        for (const l of ls) {
          if (g.rng() < 0.12) continue;
          g.add(l.x0 + 0.8, l.y0 + 0.8, l.x1 - 0.8, l.y1 - 0.8, Math.round(12 + centre * 10 + g.rng() * 10));
        }
      }
    },
  },
  // 5 Civic Plaza: wide open square, government buildings.
  {
    points: [[60, 136], [118, 76]],
    ground: '#8d877a',
    build(g) {
      const square = { x0: 84, y0: 40, x1: 150, y1: 112 };
      g.decor(square.x0, square.y0, square.x1, square.y1, '#cbc2ab');
      for (const b of blocks([80, 120], [36, 76, 116, 156], 12)) {
        if (b.x1 > square.x0 && b.y0 < square.y1 && b.y1 > square.y0) continue;
        if (g.rng() < 0.45) for (const l of lots(b, 2, 1, 3)) g.add(l.x0 + 1.5, l.y0 + 2.5, l.x1 - 1.5, l.y1 - 2.5, 9 + Math.round(g.rng() * 6));
        else { const r = inset(b, 2.5); g.add(r.x0, r.y0, r.x1, r.y1, 10 + Math.round(g.rng() * 7)); }
      }
    },
  },
  // 6 Riverside: river and bridges, natural chokepoints.
  {
    points: [[56, 96], [130, 96]],
    ground: '#6f7a6e',
    build(g) {
      const rx0 = 92, rx1 = 108;
      g.decor(rx0 - 3, 0, rx1 + 3, MAP_H, '#8f8a7c'); // embankments
      g.water(rx0, 0, rx1, 42);
      g.water(rx0, 54, rx1, 138);
      g.water(rx0, 150, rx1, MAP_H);
      for (const y of [42, 138]) g.decor(rx0 - 3, y, rx1 + 3, y + 12, '#9b8f7d'); // bridges
      for (const b of blocks([62], [40, 80, 120, 160], 10)) {
        const r = { ...b, x1: Math.min(b.x1, rx0 - 5) };
        for (const l of lots(r, 1, 2, 3)) g.add(l.x0 + 1, l.y0 + 1, l.x1 - 1, l.y1 - 1, 7 + Math.round(g.rng() * 7));
      }
      for (let y = 6; y < MAP_H - 10; y += 28) {
        if (g.rng() < 0.3) continue;
        g.add(rx1 + 7, y, rx1 + 23, y + 18, 6 + Math.round(g.rng() * 6));
      }
    },
  },
  // 7 Suburbs: low houses, gardens, open streets.
  {
    points: [[60, 56], [110, 136]],
    ground: '#6c8a5a',
    build(g) {
      for (const b of blocks([80, 120], [36, 76, 116, 156], 12)) {
        g.decor(b.x0, b.y0, b.x1, b.y1, '#7a9a63'); // gardens
        for (const l of lots(b, 2, 2, 6)) {
          if (g.rng() < 0.25) continue;
          const cx = (l.x0 + l.x1) / 2 + (g.rng() - 0.5) * 2, cy = (l.y0 + l.y1) / 2 + (g.rng() - 0.5) * 2;
          g.add(cx - 4, cy - 3.5, cx + 4, cy + 3.5, 4.5 + Math.round(g.rng() * 2));
        }
      }
    },
  },
  // 8 Airfield: runways, hangars, wide open, heli-friendly.
  {
    points: [[56, 150], [116, 60]],
    ground: '#6e7d5f',
    build(g) {
      g.decor(BASE_CLEAR - 4, 84, BORDER_CLEAR + 6, 108, '#3e4248'); // runway
      for (let x = BASE_CLEAR; x < BORDER_CLEAR; x += 14) g.decor(x, 95, x + 7, 97, '#e9e4d0');
      g.decor(60, 108, 70, 130, '#4a4e55'); // taxiway
      for (const x of [36, 74, 112]) g.add(x, 134, x + 28, 158, 9); // hangars
      g.add(126, 30, 133, 37, 20, { tall: true }); // control tower
      for (const x of [40, 64, 88]) g.add(x, 22, x + 16, 32, 5);
    },
  },
];

function intersectsCircle(r: Rect, cx: number, cy: number, rad: number): boolean {
  const nx = Math.max(r.x0, Math.min(cx, r.x1)), ny = Math.max(r.y0, Math.min(cy, r.y1));
  return (nx - cx) ** 2 + (ny - cy) ** 2 < rad * rad;
}
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** Build the round map for the district pair [Blue's (west), Red's (east)]. */
export function buildMap(left: number, right: number): GameMap {
  const buildings: Building[] = [], water: Rect[] = [], decor: Decor[] = [];
  const half = (district: number, side: Side) => {
    const def = DISTRICT_DEFS[district];
    const toWorld = (r: Rect): Rect => (side === 1 ? { ...r } : { x0: MAP_W - r.x1, y0: r.y0, x1: MAP_W - r.x0, y1: r.y1 });
    const [outer, inner] = def.points;
    const localWater: Rect[] = [];
    decor.push({ ...toWorld({ x0: BASE_CLEAR, y0: 0, x1: HALF, y1: MAP_H }), color: def.ground });
    const rng = makeRng(7919 * (district + 1) + 13);
    const g: Gen = {
      rng,
      add(x0, y0, x1, y1, h, o = {}) {
        const r = { x0, y0, x1, y1 };
        if (x0 < BASE_CLEAR || x1 > BORDER_CLEAR || x1 - x0 < 1.5 || y1 - y0 < 1.5) return;
        if (intersectsCircle(r, outer[0], outer[1], POINT_CLEAR) || intersectsCircle(r, inner[0], inner[1], POINT_CLEAR)) return;
        if (localWater.some((w) => overlaps(w, r))) return;
        const b: Building = { id: buildings.length, ...toWorld(r), h, maxHp: 0, hp: 0, collapsed: false, dir: 0, spill: null, district, ruin: !!o.ruin, ruinDir: Math.floor(rng() * 4), tall: !!o.tall };
        b.maxHp = b.hp = buildingHp(b);
        buildings.push(b);
      },
      water(x0, y0, x1, y1) { const r = { x0, y0, x1, y1 }; localWater.push(r); water.push(toWorld(r)); },
      decor(x0, y0, x1, y1, color) { decor.push({ ...toWorld({ x0, y0, x1, y1 }), color }); },
    };
    def.build(g);
    const pt = (l: number[]) => ({ x: side === 1 ? l[0] : MAP_W - l[0], y: l[1] });
    return { outer: pt(outer), inner: pt(inner) };
  };
  const a = half(left, 1);
  const b = half(right, 2);
  const points: PointDef[] = [
    { id: 0, name: 'A', ...a.outer, start: 1 },
    { id: 1, name: 'B', ...a.inner, start: 1 },
    { id: 2, name: 'C', ...BORDER_POINT, start: 0 },
    { id: 3, name: 'D', ...b.inner, start: 2 },
    { id: 4, name: 'E', ...b.outer, start: 2 },
  ];
  return { districts: [left, right], buildings, water, points, decor };
}

export function districtName(i: number): string {
  return DISTRICTS[i] ?? '?';
}

export function buildingHp(b: Rect & { h: number }): number {
  return Math.max(TUNE.buildings.minHp, Math.round((b.x1 - b.x0) * (b.y1 - b.y0) * b.h * TUNE.buildings.hpPerCubicMeter));
}

/** Where the rubble spills when a building collapses toward `dir`. Same rule on server and client. */
export function spillRect(b: Rect & { h: number }, dir: number): Rect {
  // Low structures (containers, sheds, houses) spill less far than towers.
  const depth = TUNE.buildings.spillDepth * Math.min(1, Math.max(0.35, b.h / 20));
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
