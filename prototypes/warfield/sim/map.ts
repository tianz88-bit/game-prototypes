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

/** Each side's home yard: a strip this wide behind its map edge where it deploys (owner, 6 Dec
 *  2026). The enemy cannot enter it or shoot into it, and vehicles inside are invulnerable. */
export const YARD = 24;
/** The battlefield between the yards (both districts), and the whole map with the yards. */
export const FIELD_W = 320;
export const MAP_W = FIELD_W + 2 * YARD;
export const MAP_H = 192;
/** World x of the border between the two districts (point C). */
export const HALF = MAP_W / 2;
/** The border in a district's local coordinates (from its outer edge). */
const LHALF = FIELD_W / 2;
/** A TDM arena (owner, 10 Dec 2026): one district between the two yards, a single sector. Crimson's
 *  side gets the same open apron Cobalt has at the district's outer edge (BASE_CLEAR), so both start
 *  the same distance from the buildings. */
export const ARENA_W = LHALF + 30 + 2 * YARD;
/** Districts offered as TDM arenas: only those whose 3v3 bot soak stays within 60/40 (owner, 10 Dec
 *  2026; scripts/soak-warfield-arenas.mjs). */
export const TDM_ARENAS: number[] = [1, 2, 3, 4, 5, 7];
/** Arenas built the other way round: Crimson enters at the district's outer edge and Cobalt at its
 *  border edge. A district plays differently from each end; this picks the end that soaks fair. */
export const ARENA_FLIP: Record<number, boolean> = { 3: true, 5: true };

export type Side = 1 | 2;
/** BRIEF.md v5 side names (1 west/blue, 2 east/red), and the short form for tight HUD spots. */
export const SIDE_NAMES: Record<Side, string> = { 1: 'Cobalt Vanguard', 2: 'Crimson Sentinel' };
export const SIDE_SHORT: Record<Side, string> = { 1: 'Cobalt', 2: 'Crimson' };

/** An axis-aligned rectangle, or an oriented one: with `ang` set (radians, turning +x toward +y),
 *  x0..y1 is only its bounding box and the real footprint is a box of half extents `hw` x `hd`
 *  about the box centre. inRect, segRect, pushOut and overlapsRect honour the rotation. */
export interface Rect { x0: number; y0: number; x1: number; y1: number; ang?: number; hw?: number; hd?: number }

/** An oriented footprint centred on (cx, cy): the long side `w` turned by `ang`. */
export function orientedRect(cx: number, cy: number, w: number, d: number, ang: number): Rect {
  const c = Math.abs(Math.cos(ang)), s = Math.abs(Math.sin(ang));
  const ex = (w / 2) * c + (d / 2) * s, ey = (w / 2) * s + (d / 2) * c;
  return { x0: cx - ex, y0: cy - ey, x1: cx + ex, y1: cy + ey, ang, hw: w / 2, hd: d / 2 };
}

/**
 * What a destructible thing is. 'building' collapses into chunks and spills rubble into the street;
 * the rest are props (the destructible environment): low cover that shots chip away and, for cars
 * and fences, that ground vehicles crush by driving through. A destroyed prop leaves rubble on its
 * footprint (slow ground, infantry cover) and never blocks.
 */
export type Kind = 'building' | 'wall' | 'sandbag' | 'car' | 'fence';
export const PROP_KINDS: Exclude<Kind, 'building'>[] = ['wall', 'sandbag', 'car', 'fence'];
/** Per kind: stops ground shots, crushed by ground vehicles, height (m). */
export const KIND_RULES: Record<Kind, { shots: boolean; crush: boolean; h: number }> = {
  building: { shots: true, crush: false, h: 0 },
  wall: { shots: true, crush: false, h: 2.2 },
  sandbag: { shots: true, crush: false, h: 1.3 },
  car: { shots: true, crush: true, h: 1.6 },
  fence: { shots: false, crush: true, h: 1.5 },
};

export interface Building extends Rect {
  id: number;
  kind: Kind;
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
  /** Look variant of a prop (see PROP_STYLE). For buildings: a BUILDING_LOOK value (the library,
   *  citadel, hangars, control tower and fuel tanks get their own shapes). */
  style: number;
}

/** Building look variants (render only; the sim treats every building as its rectangle). */
export const BUILDING_LOOK = {
  plain: 0,
  /** Civic Plaza's library, drawn as a rotunda. */
  landmark: 1,
  citadelWall: 2,
  citadelTower: 3,
  /** Hangar with its doors on the high-y side (south), or the low-y side (north). */
  hangarS: 4,
  hangarN: 5,
  controlTower: 6,
  fuelTank: 7,
} as const;

/** Prop look variants (render only; the sim rules come from the kind). */
export const PROP_STYLE = {
  wall: { concrete: 0, stone: 1, planter: 2, revetment: 3 },
  car: { sedan: 0, truck: 1, fuel: 2 },
  fence: { picket: 0, hedge: 1, mesh: 2 },
  sandbag: { bags: 0 },
} as const;

export interface PointDef { id: number; name: string; x: number; y: number; start: 0 | Side }

/** Flat ground patch for the renderer (plazas, yards, grass, runways, quays). */
export interface Decor extends Rect { color: string }

export interface GameMap {
  districts: [number, number];
  /** Width in metres, yards included: MAP_W for a Conquest map, ARENA_W for a TDM arena. */
  w: number;
  /** The district of a TDM arena, or -1 for a two-district Conquest map. */
  arena: number;
  buildings: Building[];
  /** Water: blocks ground units (not helis, not shots). */
  water: Rect[];
  points: PointDef[];
  decor: Decor[];
  /** Render-only street layout (the sim never reads it): city blocks drawn as raised sidewalks,
   *  and the streets between them, for lane markings and crossings. */
  layout: { blocks: Decor[]; streets: (Rect & { vertical: boolean })[]; avenues: (Rect & { taxiway: boolean })[] };
}

/** Asphalt for districts laid out on a street grid (their ground colour becomes the sidewalks). */
export const ROAD_COLOR = '#7f8280';

/** Deploy spot: the middle of a side's home yard, on a map `w` wide. */
export function baseOf(side: Side, w: number): { x: number; y: number } {
  return { x: side === 1 ? YARD / 2 : w - YARD / 2, y: 96 };
}
export function yardOf(side: Side, w: number): Rect {
  return side === 1 ? { x0: 0, y0: 0, x1: YARD, y1: MAP_H } : { x0: w - YARD, y0: 0, x1: w, y1: MAP_H };
}
/** True inside a side's home yard on a map `w` wide (pad widens it). */
export function inYard(side: Side, x: number, w: number, pad = 0): boolean {
  return side === 1 ? x < YARD + pad : x > w - YARD - pad;
}
export const BORDER_POINT = { x: HALF, y: 96 };
const POINT_CLEAR = 15;
/** Props may stand inside a point's clear zone (cover), but not on the point itself. */
const PROP_POINT_CLEAR = 6;
const BASE_CLEAR = 30;
const BORDER_CLEAR = 150;

// ------------------------------------------------------------------ district generators

interface Gen {
  rng: () => number;
  /** Add a building (local coords). Lots touching a point, the base zone, the border street or water are skipped.
   *  A building that clips a street is trimmed off it, one standing on it is dropped (see buildMap),
   *  unless `onStreet` marks it as placed there on purpose. */
  add(x0: number, y0: number, x1: number, y1: number, h: number, o?: { ruin?: boolean; tall?: boolean; border?: boolean; landmark?: boolean; onStreet?: boolean; look?: number }): void;
  /** Add a building turned off the grid: `w` x `d` about (cx, cy), the `w` side turned by `deg`
   *  degrees (local coords, +x toward +y). Skipped where `add` would skip it, or if it touches a
   *  street or another building. */
  angled(cx: number, cy: number, w: number, d: number, deg: number, h: number, o?: { ruin?: boolean }): void;
  /** A diagonal road from (ax, ay) to (bx, by), `width` wide (render-only, see GameMap.layout).
   *  Buildings and props added after it are kept off it, so lay it out first. A taxiway is drawn
   *  as airfield tarmac rather than a street. */
  avenue(ax: number, ay: number, bx: number, by: number, width: number, taxiway?: boolean): void;
  /** Render-only street layout for hand-designed districts: a city block drawn as a raised
   *  sidewalk, and a street that gets road paint (see GameMap.layout). */
  block(x0: number, y0: number, x1: number, y1: number): void;
  street(x0: number, y0: number, x1: number, y1: number): void;
  water(x0: number, y0: number, x1: number, y1: number): void;
  decor(x0: number, y0: number, x1: number, y1: number, color: string): void;
  /** Add a prop (local coords). Allowed near points (that is where cover matters) but not on the
   *  point itself, the base zone, water or a standing building. */
  prop(kind: Exclude<Kind, 'building'>, x0: number, y0: number, x1: number, y1: number, style?: number): void;
}

interface DistrictDef {
  /** Local positions of the outer (base-side) and inner (border-side) capture points. */
  points: [[number, number], [number, number]];
  /** Sidewalk / yard colour of the district. */
  ground: string;
  build(g: Gen): void;
}

/** Receives each street grid a district lays out (render-only layout, see GameMap.layout). */
let gridSink: ((xs: number[], ys: number[], street: number, out: Rect[]) => void) | null = null;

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
  gridSink?.(xs, ys, street, out);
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

/**
 * Three-lane plan for hand-designed districts. Each lane crosses the border in its own band, so a
 * lane continues into whatever district is on the other side: north and south are the flanks,
 * C's band (y 78..114, kept open round point C) is the centre. Each half puts its two points in
 * different lanes, so every lane has something to fight over.
 */
const LANES = { north: [22, 40], south: [152, 164] } as const;

const inset = (r: Rect, d: number): Rect => ({ x0: r.x0 + d, y0: r.y0 + d, x1: r.x1 - d, y1: r.y1 - d });

/** A hand-placed city block: drawn as a sidewalk, split into nx x nz buildings with heights in
 *  [h0, h1]. The 2.5 m slots between buildings are infantry-only short cuts. */
function fill(g: Gen, x0: number, y0: number, x1: number, y1: number, nx: number, nz: number, h0: number, h1: number, o: { border?: boolean; gap?: number } = {}) {
  g.block(x0, y0, x1, y1);
  const pad = 1.2;
  for (const l of lots({ x0: x0 + pad, y0: y0 + pad, x1: x1 - (o.border && x1 >= LHALF - 1 ? 0 : pad), y1: y1 - pad }, nx, nz, o.gap ?? 2.5)) {
    g.add(l.x0, l.y0, l.x1, l.y1, h0 + Math.round(g.rng() * (h1 - h0)), { border: o.border });
  }
}

/** Buildings turned square to an avenue from (ax, ay) to (bx, by) of width `width`: each entry is
 *  [fraction along it, side (+1 to its right looking from a to b, -1 to its left), length along
 *  it, depth, height], set back 1 m from the kerb. */
function alongAvenue(g: Gen, ax: number, ay: number, bx: number, by: number, width: number, spots: [number, 1 | -1, number, number, number][]) {
  const len = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / len, uy = (by - ay) / len;
  const deg = (Math.atan2(uy, ux) * 180) / Math.PI;
  for (const [t, side, w, d, h] of spots) {
    const off = side * (width / 2 + 1 + d / 2);
    g.angled(ax + (bx - ax) * t - uy * off, ay + (by - ay) * t + ux * off, w, d, deg, h);
  }
}

// ------------------------------------------------------------------ prop layout helpers
// Level design rules: every capture point gets cover with open approaches on all four sides, so a
// point can be held and still be stormed; walls always leave gates, so the maps stay connected for
// vehicles and infantry (the sim test checks it); cars line the streets as crushable clutter.

/** Corner cover around (x, y): four L-shaped pieces leaving the four approaches open. */
function cornerCover(g: Gen, x: number, y: number, r: number, kind: 'sandbag' | 'wall', style = 0, arm = 3, t = 1) {
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const cx = x + sx * r, cy = y + sy * r;
    g.prop(kind, cx, cy, cx - sx * arm, cy - sy * t, style);
    g.prop(kind, cx, cy, cx - sx * t, cy - sy * arm, style);
  }
}

/** Parked cars along both kerbs of a vertical street centred on x. */
function carsAlongX(g: Gen, x: number, street: number, y0: number, y1: number, chance: number, style?: number) {
  for (const side of [-1, 1]) {
    const kx = x + side * (street / 2 - 1.6);
    for (let y = y0; y < y1 - 4.5; y += 6.5) {
      if (g.rng() > chance) continue;
      const st = style ?? (g.rng() < 0.2 ? PROP_STYLE.car.truck : PROP_STYLE.car.sedan);
      const len = st === PROP_STYLE.car.sedan ? 4.2 : 5.4;
      g.prop('car', kx - 1, y, kx + 1, y + len, st);
    }
  }
}

/** Parked cars along both kerbs of a horizontal street centred on y. */
function carsAlongY(g: Gen, y: number, street: number, x0: number, x1: number, chance: number, style?: number) {
  for (const side of [-1, 1]) {
    const ky = y + side * (street / 2 - 1.6);
    for (let x = x0; x < x1 - 4.5; x += 6.5) {
      if (g.rng() > chance) continue;
      const st = style ?? (g.rng() < 0.2 ? PROP_STYLE.car.truck : PROP_STYLE.car.sedan);
      const len = st === PROP_STYLE.car.sedan ? 4.2 : 5.4;
      g.prop('car', x, ky - 1, x + len, ky + 1, st);
    }
  }
}

/** A wall or fence ring just inside `r`, with a gate of width `gate` in the middle of every side.
 *  Gates stay at least 8 m wide: props block every nav cell they touch (see nav.ts). */
function ring(g: Gen, kind: 'wall' | 'fence' | 'sandbag', r: Rect, t: number, gate: number, style = 0) {
  const mx = (r.x0 + r.x1) / 2, my = (r.y0 + r.y1) / 2, hg = gate / 2;
  for (const [a, b] of [[r.x0, mx - hg], [mx + hg, r.x1]]) {
    if (b - a < 1) continue;
    g.prop(kind, a, r.y0, b, r.y0 + t, style);
    g.prop(kind, a, r.y1 - t, b, r.y1, style);
  }
  for (const [a, b] of [[r.y0 + t, my - hg], [my + hg, r.y1 - t]]) {
    if (b - a < 1) continue;
    g.prop(kind, r.x0, a, r.x0 + t, b, style);
    g.prop(kind, r.x1 - t, a, r.x1, b, style);
  }
}

/** Cover on the near side of the border point C (each half adds its own, so C is covered both ways). */
function borderCover(g: Gen, kind: 'sandbag' | 'wall', style = 0) {
  const y = BORDER_POINT.y;
  for (const sy of [-1, 1]) {
    g.prop(kind, LHALF - 11, y + sy * 9.5, LHALF - 8, y + sy * 10.5, style);
    g.prop(kind, LHALF - 11, y + sy * 7.5, LHALF - 10, y + sy * 10.5, style);
  }
}

export const DISTRICT_DEFS: DistrictDef[] = [
  // 1 Harbor (archetype: split by water, few crossings; owner, 6 Dec 2026). Two dock basins cut
  // in from the sea and split the district into three piers:
  //   west pier   the base side; a long jetty runs out into the sea with the outer point at its
  //               end: easy by heli, one narrow road for everything else;
  //   middle pier the container pier, stacks of destructible containers round the inner point;
  //   east pier   cranes and open quay, leading to C.
  // Crossings: the swing bridge (west basin), the causeway (east basin), and the dock road along
  // the basin heads. Warehouses fill the land side to the south.
  {
    points: [[46, 9], [100, 78]],
    ground: '#6f6a5e',
    build(g) {
      const QUAY = '#9a8f78', DECK = '#5f625f', RAIL = '#e4dfd0';
      const W = [70, 84], E = [116, 130]; // basins (x)
      const swing = [56, 66], cause = [84, 94]; // crossings (y)
      // Sea, with the jetty (x 40-52, three nav cells wide) running out to the outer point.
      g.water(BASE_CLEAR, 0, 40, 20);
      g.water(52, 0, LHALF, 20);
      g.water(40, 0, 52, 1);
      g.decor(40, 1, 52, 20, QUAY);
      g.water(W[0], 20, W[1], swing[0]);
      g.water(W[0], swing[1], W[1], 118);
      g.water(E[0], 20, E[1], cause[0]);
      g.water(E[0], cause[1], E[1], 106);
      for (const [x0, x1, y0, y1] of [[W[0], W[1], swing[0], swing[1]], [E[0], E[1], cause[0], cause[1]]]) {
        g.decor(x0, y0, x1, y1, DECK);
        g.decor(x0, y0, x1, y0 + 0.8, RAIL);
        g.decor(x0, y1 - 0.8, x1, y1, RAIL);
      }
      g.decor(BASE_CLEAR, 20, W[0], 118, QUAY);
      g.decor(W[1], 20, E[0], 118, QUAY);
      g.decor(E[1], 20, LHALF, 118, QUAY);
      // Roads.
      g.street(BASE_CLEAR, 118, LHALF, 128); // dock road along the basin heads
      g.street(BASE_CLEAR, swing[0], W[0], swing[1]); // to the swing bridge
      g.street(W[1], swing[0], 92, swing[1]);
      g.street(108, cause[0], E[0], cause[1]); // causeway approach
      g.street(E[1], cause[0], LHALF, cause[1]); // causeway to C
      g.street(56, 20, 64, 56); // west pier road up to the jetty
      g.street(BASE_CLEAR, LANES.south[0], LHALF, LANES.south[1]);
      g.street(62, 128, 70, LANES.south[0]);
      g.street(104, 128, 112, LANES.south[0]);
      // West pier: a shed by the base, the quay in front of the jetty kept open.
      fill(g, BASE_CLEAR, 30, 38, 52, 1, 2, 7, 9);
      fill(g, BASE_CLEAR, 70, 66, 114, 2, 2, 7, 10);
      // Middle pier: container stacks in rows with gaps (one or two high).
      for (let y = 24; y < 116; y += 6) {
        for (let x = 86; x < 114; x += 8.5) {
          if (g.rng() < 0.3) continue;
          g.add(x, y, x + 7, y + 2.8, g.rng() < 0.4 ? 5.6 : 2.8);
        }
      }
      // East pier: cranes on the quay edge, a few container stacks.
      for (const y of [30, 52, 104]) g.add(E[1] + 2, y, E[1] + 6, y + 4, 24, { tall: true });
      for (let y = 26; y < 116; y += 7) if (g.rng() < 0.45 && (y < 74 || y > 100)) g.add(138, y, 146, y + 3, g.rng() < 0.4 ? 5.6 : 2.8);
      // Land side: warehouses between the dock road and the south lane, and below it.
      fill(g, BASE_CLEAR, 128, 62, LANES.south[0], 2, 1, 8, 11);
      fill(g, 70, 128, 104, LANES.south[0], 2, 1, 8, 11);
      fill(g, 112, 128, 150, LANES.south[0], 2, 1, 8, 11);
      fill(g, BASE_CLEAR, LANES.south[1], 150, MAP_H, 5, 1, 7, 10);
      // Props: bollards along the basin edges, trucks on the dock road, cover at the points.
      for (let y = 24; y < 112; y += 12) if (g.rng() < 0.6) { g.prop('wall', W[0] - 1.6, y, W[0] - 0.8, y + 4, PROP_STYLE.wall.concrete); g.prop('wall', E[1] + 0.8, y, E[1] + 1.6, y + 4, PROP_STYLE.wall.concrete); }
      carsAlongY(g, 123, 10, BASE_CLEAR, 150, 0.35, PROP_STYLE.car.truck);
      carsAlongY(g, 158, 12, BASE_CLEAR + 6, 150, 0.3);
      // The jetty itself stays clear (it is only three nav cells wide); cover sits at its root.
      g.prop('sandbag', 34, 24, 38, 25);
      g.prop('sandbag', 54, 24, 58, 25);
      cornerCover(g, 100, 78, 8, 'wall', PROP_STYLE.wall.concrete);
      borderCover(g, 'sandbag');
    },
  },
  // 2 Industrial (archetype: dense maze, one long cut; owner, 6 Dec 2026). Warehouses packed with
  // narrow alleys (infantry and APC country), cut by the rail yard: the one long, open sightline
  // across the district, where tanks matter. B sits on the rail yard. A is inside the Foundry,
  // a walled factory compound with halls on two sides and a gate in each wall.
  {
    points: [[65, 139], [122, 68]],
    ground: '#77736b',
    build(g) {
      const BALLAST = '#6b6458', RAIL = '#8d8a84', YARD_C = '#8a8478';
      const R = [58, 78], F = { x0: 34, y0: 108, x1: 96, y1: 170 };
      // The rail yard: ballast, four tracks, wagons on the outer sidings (the main tracks stay open).
      g.decor(BASE_CLEAR, R[0], LHALF, R[1], BALLAST);
      for (const y of [61.5, 65.5, 70.5, 74.5]) for (const d of [-0.7, 0.7]) g.decor(BASE_CLEAR, y + d - 0.15, LHALF, y + d + 0.15, RAIL);
      for (let x = 36; x < 146; x += 16) {
        if (g.rng() < 0.35) continue;
        const y = g.rng() < 0.5 ? 60.4 : 73.4;
        g.add(x, y, x + 12, y + 2.4, 3.2); // wagons
      }
      // Roads: the north lane, Foundry Road on C's line, and two north-south streets.
      g.street(BASE_CLEAR, LANES.north[0], LHALF, LANES.north[0] + 10);
      g.street(BASE_CLEAR, 90, LHALF, 100); // Foundry Road
      g.street(96, 0, 106, R[0]);
      g.street(100, R[1], 110, MAP_H);
      g.street(110, LANES.south[0], LHALF, LANES.south[0] + 10);
      // The maze: big sheds with 3 m alleys between them (infantry only).
      fill(g, BASE_CLEAR, 0, 96, LANES.north[0], 3, 1, 9, 13, { gap: 3 });
      fill(g, 106, 0, 150, LANES.north[0], 2, 1, 9, 13, { gap: 3 });
      fill(g, BASE_CLEAR, LANES.north[0] + 10, 96, R[0], 3, 1, 8, 12, { gap: 3 });
      fill(g, 106, LANES.north[0] + 10, 150, R[0], 2, 1, 8, 12, { gap: 3 });
      fill(g, BASE_CLEAR, R[1], 100, 90, 4, 1, 5, 7, { gap: 3 }); // low sheds along the tracks
      fill(g, 110, R[1], 150, 90, 2, 1, 5, 7, { gap: 3 });
      fill(g, 110, 100, 150, LANES.south[0], 2, 2, 9, 13, { gap: 3 });
      fill(g, 110, LANES.south[0] + 10, 150, MAP_H, 2, 1, 8, 11, { gap: 3 });
      fill(g, BASE_CLEAR, F.y1 + 4, 100, MAP_H, 3, 1, 7, 10, { gap: 3 });
      // The Foundry: halls on its north and south sides, chimneys, a walled yard with four gates.
      g.decor(F.x0, F.y0, F.x1, F.y1, YARD_C);
      g.add(F.x0 + 2, F.y0 + 2, F.x1 - 2, F.y0 + 11, 11); // north hall
      g.add(F.x0 + 2, F.y1 - 11, F.x1 - 2, F.y1 - 2, 11); // south hall
      for (const x of [F.x0 + 4, F.x1 - 8]) g.add(x, F.y0 + 12, x + 3, F.y0 + 15, 22, { tall: true }); // chimneys
      ring(g, 'wall', F, 0.8, 10, PROP_STYLE.wall.concrete);
      g.prop('car', 52, 124, 57.4, 126, PROP_STYLE.car.truck);
      g.prop('car', 74, 152, 79.4, 154, PROP_STYLE.car.truck);
      // Props: trucks along the streets, cover at the points and C.
      carsAlongY(g, 95, 10, BASE_CLEAR + 4, 96, 0.25, PROP_STYLE.car.truck);
      carsAlongX(g, 105, 10, R[1] + 2, MAP_H - 4, 0.2, PROP_STYLE.car.truck);
      cornerCover(g, 65, 139, 8, 'wall', PROP_STYLE.wall.concrete);
      cornerCover(g, 122, 68, 9.5, 'sandbag');
      borderCover(g, 'wall', PROP_STYLE.wall.concrete);
    },
  },
  // 3 Old Town (archetype: fortress hub; owner, 6 Dec 2026). The Citadel, a walled square near
  // the border, holds the inner point. Its walls are low buildings, so they stop vehicles and can
  // be blown open; three gates (west toward the base, north and south from the ring road) and a
  // breach already fallen in the east wall facing C. Dense old houses with alleys round it, some
  // already in ruins (rubble cover). The outer point is in the Old Market by the south gate,
  // outside the walls (placed by measurement: with both points sheltered Old Town won 83%; x 143
  // balances it against the redesigned Industrial and Downtown, 7 Dec 2026).
  {
    points: [[143, 150], [110, 96]],
    ground: '#7d7466',
    build(g) {
      const SQ = '#b3a78f';
      const C = { x0: 84, y0: 64, x1: 136, y1: 128 }, t = 4, gate = 12, gy = 96, gx = 110;
      // Roads: the approach from the base to the west gate, the ring road, the lane bands.
      g.street(BASE_CLEAR, gy - 6, C.x0, gy + 6); // Castle Street
      g.street(C.x0 - 12, C.y0 - 12, C.x1 + 12, C.y0); // north ring
      g.street(C.x0 - 12, C.y1, C.x1 + 12, C.y1 + 12); // south ring
      g.street(C.x0 - 12, C.y0 - 12, C.x0, C.y1 + 12); // west ring
      g.street(BASE_CLEAR, LANES.north[0], LHALF, LANES.north[0] + 9);
      g.street(BASE_CLEAR, LANES.south[0] + 2, LHALF, LANES.south[1] + 2);
      g.street(50, 0, 58, MAP_H); // Old Lane, by the base
      g.street(gx - 5, LANES.north[0] + 9, gx + 5, C.y0 - 12); // north gate street
      g.street(gx - 5, C.y1 + 12, gx + 5, LANES.south[0] + 2); // south gate street
      g.decor(C.x0 + t, C.y0 + t, C.x1 - t, C.y1 - t, SQ); // Citadel courtyard
      g.decor(C.x1 + 12, 70, LHALF, 122, SQ); // Cathedral Square, before C
      g.decor(124, C.y1 + 12, 150, LANES.south[1] + 2, SQ); // Old Market, round the outer point
      // The Citadel walls: low buildings in segments, the gates left open.
      const wall = (x0: number, y0: number, x1: number, y1: number, ruin = false) => g.add(x0, y0, x1, y1, 7, { ruin, look: BUILDING_LOOK.citadelWall });
      wall(C.x0, C.y0, C.x0 + t, gy - gate / 2); wall(C.x0, gy + gate / 2, C.x0 + t, C.y1); // west, gate at Castle Street
      wall(C.x0 + t, C.y0, gx - gate / 2, C.y0 + t); wall(gx + gate / 2, C.y0, C.x1, C.y0 + t); // north gate
      wall(C.x0 + t, C.y1 - t, gx - gate / 2, C.y1); wall(gx + gate / 2, C.y1 - t, C.x1, C.y1); // south gate
      wall(C.x1 - t, C.y0 + t, C.x1, 86); wall(C.x1 - t, 86, C.x1, 106, true); wall(C.x1 - t, 106, C.x1, C.y1 - t); // east, the breach
      for (const [x, y] of [[C.x0, C.y0], [C.x1 - 6, C.y0], [C.x0, C.y1 - 6], [C.x1 - 6, C.y1 - 6]]) g.add(x, y, x + 6, y + 6, 10, { look: BUILDING_LOOK.citadelTower }); // towers
      // Old houses: blocks split into small lots, some already ruins.
      const houses = (x0: number, y0: number, x1: number, y1: number) => {
        if (x1 - x0 < 6 || y1 - y0 < 6) return;
        g.block(x0, y0, x1, y1);
        const nx = Math.max(1, Math.round((x1 - x0) / 10)), nz = Math.max(1, Math.round((y1 - y0) / 12));
        for (const l of lots(inset({ x0, y0, x1, y1 }, 1), nx, nz, 1.5)) {
          if (g.rng() < 0.1) continue;
          g.add(l.x0, l.y0, l.x1, l.y1, 5 + Math.round(g.rng() * 5), { ruin: g.rng() < 0.18 });
        }
      };
      houses(BASE_CLEAR, 0, 50, LANES.north[0]); houses(58, 0, 150, LANES.north[0]);
      houses(BASE_CLEAR, LANES.north[0] + 9, 50, gy - 6); houses(58, LANES.north[0] + 9, gx - 5, C.y0 - 12);
      houses(gx + 5, LANES.north[0] + 9, 150, C.y0 - 12);
      houses(58, C.y0, C.x0 - 12, gy - 6);
      houses(BASE_CLEAR, gy + 6, 50, LANES.south[0] + 2); houses(58, gy + 6, C.x0 - 12, 136);
      houses(gx + 5, C.y1 + 12, 150, LANES.south[0] + 2);
      houses(BASE_CLEAR, LANES.south[1] + 2, 150, MAP_H);
      // Props: stone cover at the gates and the points, carts in the market, rubble chicanes.
      for (const [x, y] of [[C.x0 - 6, gy - 9], [C.x0 - 6, gy + 8]]) g.prop('wall', x, y, x + 3, y + 1, PROP_STYLE.wall.stone);
      for (const [x, y] of [[gx - 9, C.y0 - 7], [gx + 6, C.y0 - 7], [gx - 9, C.y1 + 6], [gx + 6, C.y1 + 6]]) g.prop('wall', x, y, x + 3, y + 1, PROP_STYLE.wall.stone);
      cornerCover(g, gx, gy, 9.5, 'wall', PROP_STYLE.wall.stone);
      cornerCover(g, 143, 150, 9.5, 'sandbag');
      carsAlongY(g, LANES.north[0] + 4.5, 9, 60, 146, 0.15);
      borderCover(g, 'wall', PROP_STYLE.wall.stone);
    },
  },
  // 4 Downtown: tall buildings, the destruction showcase. Hand-designed on the three-lane plan
  // (see LANES): each lane has an objective, so all three get used.
  //   north  the Avenue, an 18 m boulevard with a planter median: long sightlines, tank ground.
  //          It runs through Exchange Square, where B sits.
  //   centre the Core, a narrow street that kinks through the Midtown crossing (a small plaza
  //          fight) so there is no straight shot from the base to C.
  //   south  Market Street past the Transit Plaza; A sits on Market Street at x 96 (moved in
  //          from the plaza, 7 Dec 2026: the south lane saw 2% of deaths, and by bot rounds
  //          Downtown 56%, Civic Plaza 44% in their pair, against 75 / 25 before).
  // Lanes meet only at a few narrow connectors (V1, the square's south alley, V2, Broadway): those
  // are the chokes. Slots between buildings let infantry cut through where vehicles cannot.
  // Broadway (8 Dec 2026) runs diagonally from the Midtown crossing down to Market Street, with
  // towers turned to face it, so the grid is not all right angles.
  {
    points: [[96, 158], [112, 42]],
    ground: '#70757d',
    build(g) {
      const PLAZA = '#a9aaa4';
      g.street(BASE_CLEAR, LANES.north[0], LHALF, LANES.north[1]); // Avenue
      g.street(BASE_CLEAR, 100, 78, 110); // Core, west half
      g.street(104, 86, LHALF, 96); // Core, east half to C
      g.street(BASE_CLEAR, LANES.south[0], LHALF, LANES.south[1]); // Market Street
      g.street(70, 40, 78, 82); // V1: Avenue to Midtown
      g.street(126, 62, 134, 86); // Exchange Square to the Core
      g.street(BASE_CLEAR, 110, 46, 152); // V2, by the base
      g.avenue(90, 112, 124, 156, 8); // Broadway: Midtown to Market Street (was the straight V3)
      // Towers turned square to Broadway on both sides of it (before the blocks, which give way).
      alongAvenue(g, 90, 112, 124, 156, 8, [[0.18, 1, 12, 10, 18], [0.45, 1, 12, 9, 16], [0.3, -1, 13, 10, 22], [0.6, -1, 13, 10, 20]]);
      g.decor(92, 40, 136, 62, PLAZA); // Exchange Square (south of the Avenue)
      g.decor(78, 82, 104, 118, PLAZA); // Midtown crossing
      g.decor(46, 128, 84, 152, PLAZA); // Transit Plaza (north of Market Street)
      // Blocks. The north and south edge rows frame the map; the core towers are the tallest.
      fill(g, BASE_CLEAR, 0, LHALF, 22, 6, 1, 18, 26, { border: true });
      fill(g, BASE_CLEAR, 40, 70, 100, 2, 3, 22, 30);
      fill(g, 78, 40, 92, 82, 1, 2, 24, 30);
      fill(g, 92, 62, 126, 82, 2, 1, 22, 28);
      fill(g, 136, 40, LHALF, 62, 1, 1, 26, 30, { border: true });
      fill(g, 134, 62, LHALF, 80, 1, 1, 20, 24, { border: true });
      fill(g, 104, 96, 140, 118, 2, 1, 26, 34);
      fill(g, 120, 118, LHALF, 152, 2, 2, 18, 24, { border: true });
      fill(g, 46, 110, 78, 128, 2, 1, 7, 9); // low shopfronts between the Core and the Transit Plaza
      fill(g, BASE_CLEAR, LANES.south[1], LHALF, MAP_H, 6, 1, 14, 20, { border: true });
      // Avenue: a planter median with gaps, broken by the square.
      for (let x = 38; x < 146; x += 16) if (x + 7 < 92 || x > 136) g.prop('wall', x, 30, x + 7, 32, PROP_STYLE.wall.planter);
      carsAlongY(g, 31, 18, BASE_CLEAR + 4, 88, 0.3);
      // Exchange Square (B): corner cover and jersey barriers on the square's west and east mouths.
      cornerCover(g, 112, 42, 9.5, 'wall', PROP_STYLE.wall.concrete);
      g.prop('wall', 94, 46, 95, 58, PROP_STYLE.wall.concrete);
      g.prop('wall', 133, 46, 134, 58, PROP_STYLE.wall.concrete);
      // Midtown crossing: a stalled bus and sandbag nests for a close-range fight.
      g.prop('car', 83, 88, 88.4, 90, PROP_STYLE.car.truck);
      g.prop('car', 95, 110, 100.4, 112, PROP_STYLE.car.truck);
      g.prop('sandbag', 84, 106, 88, 107);
      g.prop('sandbag', 94, 92, 98, 93);
      carsAlongY(g, 91, 10, 106, 138, 0.3);
      // Transit Plaza: a row of buses with gaps; A is just east of it on Market Street.
      for (const x of [49, 74]) g.prop('car', x, 134, x + 5.4, 136, PROP_STYLE.car.truck);
      // Sandbag cover stays in the plaza, west of A: cover on the point itself helped attackers as
      // much as defenders and cut Downtown to 31% in bot rounds.
      cornerCover(g, 64, 150, 9.5, 'sandbag');
      carsAlongY(g, 158, 12, 90, LHALF - 6, 0.35);
      borderCover(g, 'sandbag');
    },
  },
  // 5 Civic Plaza: wide open square, government buildings. Three lanes:
  //   north  Parade Road, lined with ministries, through the Ministry Court where the outer point
  //          sits, and joined to the square by one narrow gate;
  //   centre the Ceremonial Axis from the base into the Great Square and on to C: the open,
  //          long-range lane, split by an obelisk so the base cannot see down it;
  //   south  Arcade Lane along the square's south side; the inner point sits in the square's
  //          south half, so the south lane and the square both lead to it.
  {
    points: [[60, 54], [117, 128]],
    ground: '#8d877a',
    build(g) {
      const SQUARE = '#cbc2ab';
      g.street(BASE_CLEAR, LANES.north[0] + 4, LHALF, LANES.north[1]); // Parade Road
      g.street(BASE_CLEAR, 86, 84, 106); // Ceremonial Axis
      g.street(BASE_CLEAR, LANES.south[0], LHALF, LANES.south[1]); // Arcade Lane
      g.street(142, 40, 150, 76); // Parade gate into the square
      g.street(BASE_CLEAR, 40, 40, LANES.south[0]); // west link by the base
      g.avenue(46, 152, 88, 112, 8); // the Mall: a diagonal boulevard from Arcade Lane into the square
      // Ministries turned to face it, keeping the block about as solid as it was (bot rounds).
      alongAvenue(g, 46, 152, 88, 112, 8, [[0.28, 1, 14, 10, 12], [0.6, 1, 14, 10, 12], [0.35, -1, 14, 10, 14], [0.7, -1, 14, 10, 14]]);
      g.decor(84, 76, 150, LANES.south[0], SQUARE); // Great Square
      g.decor(150, 78, LHALF, 114, SQUARE); // square opening onto C
      g.decor(40, 40, 80, 70, SQUARE); // Ministry Court
      // Blocks: ministries round the square, the library on its north side.
      fill(g, BASE_CLEAR, 0, LHALF, LANES.north[0] + 4, 5, 1, 12, 17, { border: true });
      fill(g, 40, 70, 84, 86, 2, 1, 10, 14);
      g.block(84, 40, 124, 76);
      g.add(88, 45, 120, 72, 14, { landmark: true }); // the library (drawn as the rotunda)
      fill(g, 124, 40, 142, 76, 1, 2, 12, 16);
      fill(g, 150, 40, LHALF, 78, 1, 1, 14, 16, { border: true });
      fill(g, 40, 106, 84, LANES.south[0], 2, 2, 10, 17);
      fill(g, 150, 114, LHALF, LANES.south[0], 1, 1, 14, 16, { border: true });
      fill(g, BASE_CLEAR, LANES.south[1], LHALF, MAP_H, 5, 1, 10, 15, { border: true });
      // Ceremonial Axis: the obelisk splits the axis into two lanes and breaks the base's view.
      g.add(64, 94, 68, 98, 18, { tall: true, onStreet: true });
      // Great Square: staggered planters (infantry cover, vehicle lanes between) and a sandbag
      // ring at the inner point with an opening on every side.
      for (const [y, x0] of [[84, 90], [100, 96], [116, 90]] as const) for (let x = x0; x < 146; x += 12) g.prop('wall', x, y - 1.5, x + 3, y + 1.5, PROP_STYLE.wall.planter);
      cornerCover(g, 117, 128, 9.5, 'sandbag');
      // Ministry Court (outer point): stone corner cover; cars along Parade Road outside it.
      cornerCover(g, 60, 54, 9.5, 'wall', PROP_STYLE.wall.stone);
      carsAlongY(g, 33, 14, 84, LHALF - 6, 0.35);
      // Arcade Lane: colonnade piers on the north kerb west of the square (infantry cover).
      for (let x = 44; x < 82; x += 9) g.prop('wall', x, 152.4, x + 1.2, 153.6, PROP_STYLE.wall.stone);
      borderCover(g, 'sandbag');
    },
  },
  // 6 Riverside (archetype: split by a river, three crossings; owner, 6 Dec 2026). The river runs
  // north-south between the old town (base side) and the east bank:
  //   north  the ford, a low causeway (north lane band);
  //   centre the road bridge onto Mill Island, where the inner point sits; the island joins the
  //          far bank by a wide land neck;
  //   south  the rail bridge (south lane band).
  // Points: A on Mill Island, B on the far bridgehead of the rail bridge. Placed by measurement
  // (scripts/measure-warfield-maps.mjs, 6-7 Dec 2026): a point on the near bank (river-guarded)
  // won every round from both sides, one deep on the far bank lost most, the bridgehead is even.
  {
    points: [[100, 96], [118, 164]],
    ground: '#6f7a6e',
    build(g) {
      const EMB = '#8f8a7c', DECK = '#5f625f', RAIL = '#e4dfd0', PARK = '#6e8a58';
      const R = [84, 116], I = [90, 110, 74, 118]; // river x, island x0 x1 y0 y1
      const ford = [24, 32], bridge = [90, 102], rail = [160, 168]; const neck = [84, 108];
      g.decor(R[0] - 2, 0, R[1] + 2, MAP_H, EMB);
      g.water(R[0], 0, R[1], ford[0]);
      g.water(R[0], ford[1], R[1], I[2]);
      g.water(R[0], I[2], I[0], bridge[0]);
      g.water(R[0], bridge[1], I[0], I[3]);
      // East of the island a 24 m land neck joins it to the far bank, while the near bank only has
      // the 12 m bridge: the island leans toward the attacker (with two equal bridges the owner
      // held it in every measured round; across the river the owner lost every round).
      g.water(I[1], I[2], R[1], neck[0]);
      g.water(I[1], neck[1], R[1], I[3]);
      g.decor(I[1], neck[0], R[1] + 2, neck[1], PARK);
      g.water(R[0], I[3], R[1], rail[0]);
      g.water(R[0], rail[1], R[1], MAP_H);
      g.decor(I[0], I[2], I[1], I[3], PARK); // Mill Island
      g.decor(R[0], ford[0], R[1], ford[1], '#8a8270'); // the ford: a low stone causeway
      for (const [y0, y1, x0, x1] of [[bridge[0], bridge[1], R[0], I[0]], [rail[0], rail[1], R[0], R[1]]]) {
        g.decor(x0, y0, x1, y1, DECK);
        g.decor(x0, y0, x1, y0 + 0.8, RAIL);
        g.decor(x0, y1 - 0.8, x1, y1, RAIL);
      }
      for (let x = R[0]; x < R[1]; x += 2.5) g.decor(x, rail[0] + 1.5, x + 0.6, rail[1] - 1.5, '#7a6a55'); // sleepers
      // Near bank: the embankment road and the cross streets that lead onto the crossings.
      g.street(72, 0, 82, MAP_H);
      for (const [y0, y1] of [ford, bridge, rail]) g.street(BASE_CLEAR, y0, 72, y1);
      g.street(I[0], bridge[0], R[1] + 2, bridge[1]); // over the island and its neck
      fill(g, BASE_CLEAR, 0, 72, ford[0], 3, 1, 6, 10);
      fill(g, BASE_CLEAR, ford[1], 72, 60, 2, 1, 8, 13);
      fill(g, BASE_CLEAR, 68, 72, bridge[0], 2, 1, 8, 13);
      g.street(BASE_CLEAR, 60, 72, 68);
      fill(g, BASE_CLEAR, rail[1], 72, MAP_H, 3, 1, 6, 10);
      g.decor(BASE_CLEAR, bridge[1], 72, rail[0], PARK); // Mill Park
      // Far bank: the promenade road, then low flats; the border street stays open.
      g.street(R[1] + 2, 0, 128, MAP_H);
      for (const [y0, y1] of [ford, bridge, rail]) g.street(128, y0, LHALF, y1);
      fill(g, 128, 0, 150, ford[0], 1, 1, 6, 9);
      fill(g, 128, ford[1], 150, 58, 1, 1, 7, 11);
      fill(g, 128, 64, 150, bridge[0] - 2, 1, 1, 6, 9);
      fill(g, 128, bridge[1] + 2, 150, 128, 1, 1, 6, 9);
      g.decor(124, 132, 150, rail[0], '#a9a496'); // Boathouse Square
      fill(g, 128, rail[1], 150, MAP_H, 1, 1, 6, 9);
      // Props: sandbagged bridgeheads (crossings stay open), boats tied up are cars on the bank,
      // park walls round the outer point, cover on the island.
      for (const [y0, y1] of [ford, bridge, rail]) for (const x of [R[0] - 7, R[1] + 3]) {
        g.prop('sandbag', x, y0 - 3, x + 4, y0 - 2);
        g.prop('sandbag', x, y1 + 2, x + 4, y1 + 3);
      }
      cornerCover(g, 100, 96, 7, 'sandbag', 0, 2.5);
      cornerCover(g, 118, 164, 9.5, 'wall', PROP_STYLE.wall.stone);
      for (const x of [36, 52]) g.prop('wall', x, 126, x + 6, 127, PROP_STYLE.wall.stone); // park walls
      for (const [x0, x1] of [[34, 44], [64, 70]]) { g.prop('fence', x0, bridge[1] + 3, x1, bridge[1] + 3.6, PROP_STYLE.fence.hedge); g.prop('fence', x0, rail[0] - 3.6, x1, rail[0] - 3, PROP_STYLE.fence.hedge); }
      // Parked cars on the embankment roads, but never across a crossing's mouth: the ford and
      // the rail bridge are only two nav cells wide, and a car there seals them for infantry.
      const gaps = [[4, ford[0] - 4], [ford[1] + 4, bridge[0] - 4], [bridge[1] + 4, rail[0] - 4], [rail[1] + 4, MAP_H - 4]];
      for (const [y0, y1] of gaps) { carsAlongX(g, 77, 10, y0, y1, 0.25); carsAlongX(g, 123, 10, y0, y1, 0.2); }
      borderCover(g, 'sandbag');
    },
  },
  // 7 Suburbs (archetype: open, scattered low cover; owner, 6 Dec 2026). Low houses with big
  // gardens, hedges and fences that vehicles roll through, so sightlines are long and armour and
  // helis can flank. The one hard block is the school campus in the middle, which stops a
  // straight run from the base to C. The points are far apart, out on the two flanks.
  {
    points: [[62, 30], [124, 160]],
    ground: '#6c8a5a',
    build(g) {
      const GARDEN = '#7a9a63', FIELD = '#86a86b', PAVE = '#a9a496';
      // Streets: the north and south flank roads, a middle road to the campus, two crossroads.
      g.street(BASE_CLEAR, LANES.north[0], LHALF, LANES.north[0] + 10);
      g.street(BASE_CLEAR, LANES.south[0] - 2, LHALF, LANES.south[1]);
      g.street(BASE_CLEAR, 90, 92, 102);
      g.street(78, 0, 90, MAP_H);
      g.street(140, 0, 150, MAP_H);
      g.avenue(40, 150, 80, 106, 8); // Orchard Lane: a slanted lane through the south-west estate
      // The school campus: classroom wings round a yard, the playing field beside it.
      const S = { x0: 98, y0: 70, x1: 134, y1: 124 };
      g.decor(S.x0, S.y0, S.x1, S.y1, PAVE);
      g.add(S.x0, S.y0, S.x1, S.y0 + 10, 9); // north wing
      g.add(S.x0, S.y1 - 10, S.x1, S.y1, 9); // south wing
      g.add(S.x0, S.y0 + 14, S.x0 + 10, S.y1 - 14, 11); // hall
      g.add(S.x1 - 8, S.y0 + 14, S.x1, S.y1 - 14, 8); // gym
      g.decor(98, 40, 134, 66, FIELD); // playing field
      // Houses: one per garden lot, about half the lots built on, scattered in each lot.
      // Houses in each estate face their own way (degrees), so the streets are not a strict grid.
      const estate = (x0: number, y0: number, x1: number, y1: number, deg = 0) => {
        g.decor(x0, y0, x1, y1, GARDEN);
        const nx = Math.max(1, Math.round((x1 - x0) / 18)), nz = Math.max(1, Math.round((y1 - y0) / 18));
        for (const l of lots({ x0, y0, x1, y1 }, nx, nz, 2)) {
          if (g.rng() < 0.45) continue;
          const cx = (l.x0 + l.x1) / 2 + (g.rng() - 0.5) * 4, cy = (l.y0 + l.y1) / 2 + (g.rng() - 0.5) * 4;
          const h = 4.5 + Math.round(g.rng() * 2);
          if (deg) g.angled(cx, cy, 8, 7, deg, h); else g.add(cx - 4, cy - 3.5, cx + 4, cy + 3.5, h);
        }
        if (x1 - x0 > 14 && y1 - y0 > 14) ring(g, 'fence', inset({ x0, y0, x1, y1 }, 0.5), 0.5, 10, g.rng() < 0.5 ? PROP_STYLE.fence.hedge : PROP_STYLE.fence.picket);
      };
      estate(BASE_CLEAR, 0, 78, LANES.north[0]); estate(90, 0, 140, LANES.north[0]);
      estate(BASE_CLEAR, LANES.north[0] + 10, 78, 90);
      alongAvenue(g, 40, 150, 80, 106, 8, [[0.2, 1, 8, 7, 5], [0.55, 1, 8, 7, 6], [0.35, -1, 8, 7, 5], [0.72, -1, 8, 7, 5]]);
      estate(BASE_CLEAR, 102, 78, LANES.south[0] - 2, -48);
      estate(90, 102, 98, LANES.south[0] - 2);
      estate(BASE_CLEAR, LANES.south[1], 78, MAP_H); estate(90, LANES.south[1], 140, MAP_H);
      estate(134, 40, 140, 140);
      // Props: cars in driveways, sandbags at the points, a few hedges across the field.
      for (const x of [84]) carsAlongX(g, x, 12, 4, MAP_H - 4, 0.15);
      carsAlongY(g, LANES.north[0] + 5, 10, BASE_CLEAR + 4, 76, 0.15);
      for (const x of [104, 118]) g.prop('fence', x, 52, x + 8, 53, PROP_STYLE.fence.hedge);
      cornerCover(g, 62, 30, 9.5, 'sandbag');
      cornerCover(g, 124, 160, 9.5, 'sandbag');
      borderCover(g, 'sandbag');
    },
  },
  // 8 Airfield (archetype: open field; owner, 6 Dec 2026). The runway crosses the whole district
  // into C: one huge sightline. Hangars on the north and south aprons are the only cover, so air
  // and AA rule here. The points are far apart: A at the fuel farm (south-west), B at the control
  // tower (north-east), which is taller than the flight height and blocks helis.
  {
    points: [[58, 160], [122, 34]],
    ground: '#6e7d5f',
    build(g) {
      const TARMAC = '#3e4248', APRON = '#5a5e64', PAINT = '#e9e4d0';
      // Runway with centre-line dashes and threshold bars, and taxiways to both aprons.
      g.decor(BASE_CLEAR - 4, 82, LHALF, 110, TARMAC);
      for (let x = BASE_CLEAR + 6; x < LHALF - 6; x += 14) g.decor(x, 95.2, x + 7, 96.8, PAINT);
      for (let y = 85; y < 108; y += 4) g.decor(BASE_CLEAR, y, BASE_CLEAR + 8, y + 2, PAINT);
      g.decor(40, 44, 116, 66, APRON); // north apron
      g.decor(70, 128, 150, 150, APRON); // south apron
      g.decor(52, 66, 60, 82, TARMAC);
      g.avenue(104, 64, 128, 88, 8, true); // a diagonal taxiway from the north apron onto the runway
      for (const x of [84, 132]) g.decor(x, 110, x + 8, 128, TARMAC);
      // Hangars: the only real cover, with gaps between them.
      // Doors face the runway.
      for (const x of [42, 68, 94]) g.add(x, 44, x + 20, 58, 9, { look: BUILDING_LOOK.hangarS });
      for (const x of [72, 98, 124]) g.add(x, 136, x + 20, 150, 9, { look: BUILDING_LOOK.hangarN });
      // Control tower (B) and its low ops building.
      // (just outside the point's clear zone, which keeps buildings 15 m off a point)
      g.add(136, 16, 143, 23, 20, { tall: true, look: BUILDING_LOOK.controlTower });
      g.add(144, 24, 150, 38, 5);
      // Maintenance sheds turned along the diagonal taxiway, and a pair by the south apron.
      alongAvenue(g, 104, 64, 128, 88, 8, [[0.35, -1, 12, 7, 6]]);
      g.angled(120, 170, 14, 8, -24, 6);
      g.angled(142, 168, 10, 7, -24, 5);
      // Fuel farm (A): round tanks (the sim keeps their square footprint), in bunded pairs.
      g.decor(36, 146, 82, 176, '#8f8a7c');
      for (const [x, y] of [[38, 148], [74, 148], [38, 168], [74, 168]]) g.add(x, y, x + 7, y + 7, 6, { look: BUILDING_LOOK.fuelTank });
      // Props: earth revetments on the aprons, fuel trucks, the perimeter fence with gaps.
      for (const x of [44, 76]) {
        g.prop('wall', x, 30, x + 12, 31.5, PROP_STYLE.wall.revetment);
        g.prop('wall', x, 31.5, x + 1.5, 40, PROP_STYLE.wall.revetment);
        g.prop('wall', x + 10.5, 31.5, x + 12, 40, PROP_STYLE.wall.revetment);
      }
      for (const x of [76, 102, 128]) g.prop('car', x, 128.5, x + 5.4, 130.5, PROP_STYLE.car.fuel);
      for (const x of [50, 62]) g.prop('car', x, 157, x + 5.4, 159, PROP_STYLE.car.fuel);
      for (let x = BASE_CLEAR; x < BORDER_CLEAR; x += 20) g.prop('fence', x, 8, x + 14, 8.5, PROP_STYLE.fence.mesh);
      for (let x = BASE_CLEAR; x < BORDER_CLEAR; x += 20) g.prop('fence', x, 184, x + 14, 184.5, PROP_STYLE.fence.mesh);
      cornerCover(g, 122, 34, 8, 'sandbag');
      cornerCover(g, 58, 160, 9.5, 'sandbag');
      borderCover(g, 'sandbag');
    },
  },
];

function intersectsCircle(r: Rect, cx: number, cy: number, rad: number): boolean {
  const nx = Math.max(r.x0, Math.min(cx, r.x1)), ny = Math.max(r.y0, Math.min(cy, r.y1));
  return (nx - cx) ** 2 + (ny - cy) ** 2 < rad * rad;
}
const overlaps = (a: Rect, b: Rect) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

/** Build the round map for the district pair [Blue's (west), Red's (east)]; with `right` -1, a TDM
 *  arena: `left` alone between the two yards, Blue at its outer edge and Red at its border edge. */
export function buildMap(left: number, right: number): GameMap {
  const arena = right < 0;
  const W = arena ? ARENA_W : MAP_W;
  const buildings: Building[] = [], water: Rect[] = [], decor: Decor[] = [];
  const layout: GameMap['layout'] = { blocks: [], streets: [], avenues: [] };
  const half = (district: number, side: Side) => {
    const def = DISTRICT_DEFS[district];
    // Local coordinates run from the district's outer edge, which is the inside edge of its yard.
    // Side 2 is mirrored in x, which turns an oriented footprint the other way.
    const toWorld = (r: Rect): Rect => {
      const w: Rect = side === 1 ? { x0: r.x0 + YARD, y0: r.y0, x1: r.x1 + YARD, y1: r.y1 } : { x0: W - YARD - r.x1, y0: r.y0, x1: W - YARD - r.x0, y1: r.y1 };
      if (r.ang !== undefined) Object.assign(w, { ang: side === 1 ? r.ang : -r.ang, hw: r.hw, hd: r.hd });
      return w;
    };
    const localAvenues: Rect[] = [];
    const onAvenue = (r: Rect) => localAvenues.some((a) => overlapsRect(a, r));
    const [outer, inner] = def.points;
    const localWater: Rect[] = [];
    const localBuildings: Rect[] = [];
    const ground: Decor = { ...toWorld({ x0: BASE_CLEAR, y0: 0, x1: LHALF, y1: MAP_H }), color: def.ground };
    decor.push(ground);
    const grids = new Set<string>();
    let designed = false;
    const firstBuilding = buildings.length, firstStreet = layout.streets.length;
    const onStreet = new Set<Building>();
    const localStreets: Rect[] = [];
    gridSink = (xs, ys, street, out) => {
      const key = `${xs.join(',')}|${ys.join(',')}|${street}`;
      if (grids.has(key)) return;
      grids.add(key);
      for (const r of out) layout.blocks.push({ ...toWorld(r), color: def.ground });
      for (const x of xs) localStreets.push({ x0: x - street / 2, y0: 0, x1: x + street / 2, y1: MAP_H });
      for (const y of ys) localStreets.push({ x0: BASE_CLEAR, y0: y - street / 2, x1: LHALF, y1: y + street / 2 });
      for (const x of xs) layout.streets.push({ ...toWorld({ x0: x - street / 2, y0: 0, x1: x + street / 2, y1: MAP_H }), vertical: true });
      for (const y of ys) layout.streets.push({ ...toWorld({ x0: BASE_CLEAR, y0: y - street / 2, x1: LHALF, y1: y + street / 2 }), vertical: false });
    };
    const rng = makeRng(7919 * (district + 1) + 13);
    const g: Gen = {
      rng,
      add(x0, y0, x1, y1, h, o = {}) {
        place({ x0, y0, x1, y1 }, h, o);
      },
      angled(cx, cy, w, d, deg, h, o = {}) {
        const r = orientedRect(cx, cy, w, d, (deg * Math.PI) / 180);
        if (localStreets.some((st) => overlapsRect(st, r)) || localBuildings.some((b) => overlapsRect(b, r))) return;
        place(r, h, o);
      },
      avenue(ax, ay, bx, by, width, taxiway = false) {
        const len = Math.hypot(bx - ax, by - ay);
        const r = orientedRect((ax + bx) / 2, (ay + by) / 2, len, width, Math.atan2(by - ay, bx - ax));
        localAvenues.push(r);
        layout.avenues.push({ ...toWorld(r), taxiway });
      },
      prop(kind, x0, y0, x1, y1, style = 0) {
        const r = { x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1) };
        if (r.x0 < BASE_CLEAR - 4 || r.x1 > LHALF - 1 || r.y0 < 1 || r.y1 > MAP_H - 1) return;
        if (intersectsCircle(r, outer[0], outer[1], PROP_POINT_CLEAR) || intersectsCircle(r, inner[0], inner[1], PROP_POINT_CLEAR)) return;
        if (intersectsCircle(r, LHALF, BORDER_POINT.y, PROP_POINT_CLEAR)) return;
        if (localWater.some((w) => overlaps(w, r)) || localBuildings.some((w) => overlapsRect(w, r)) || onAvenue(r)) return;
        const w = toWorld(r);
        // Rubble from a prop stays on its own footprint; it never spills.
        const b: Building = { id: buildings.length, kind, ...w, h: KIND_RULES[kind].h, maxHp: 0, hp: 0, collapsed: false, dir: 0, spill: null, district, ruin: false, ruinDir: 0, tall: false, style };
        b.maxHp = b.hp = TUNE.props[kind].hp;
        buildings.push(b);
      },
      water(x0, y0, x1, y1) { const r = { x0, y0, x1, y1 }; localWater.push(r); water.push(toWorld(r)); },
      decor(x0, y0, x1, y1, color) { decor.push({ ...toWorld({ x0, y0, x1, y1 }), color }); },
      block(x0, y0, x1, y1) { designed = true; layout.blocks.push({ ...toWorld({ x0, y0, x1, y1 }), color: def.ground }); },
      street(x0, y0, x1, y1) { designed = true; localStreets.push({ x0, y0, x1, y1 }); layout.streets.push({ ...toWorld({ x0, y0, x1, y1 }), vertical: y1 - y0 > x1 - x0 }); },
    };
    function place(r: Rect, h: number, o: { ruin?: boolean; tall?: boolean; border?: boolean; landmark?: boolean; onStreet?: boolean; look?: number }) {
      const { x0, y0, x1, y1 } = r;
      // Designed districts may build right up to the border (closing the border street) except
      // around point C; generated ones stop at BORDER_CLEAR.
      if (x0 < BASE_CLEAR || x1 > (o.border ? LHALF : BORDER_CLEAR) || x1 - x0 < 1.5 || y1 - y0 < 1.5) return;
      if (intersectsCircle(r, outer[0], outer[1], POINT_CLEAR) || intersectsCircle(r, inner[0], inner[1], POINT_CLEAR)) return;
      if (o.border && intersectsCircle(r, LHALF, BORDER_POINT.y, POINT_CLEAR)) return;
      if (localWater.some((w) => overlaps(w, r)) || onAvenue(r)) return;
      // Square lots give way to turned buildings placed before them.
      if (localBuildings.some((w) => w.ang !== undefined && overlapsRect(w, r))) return;
      const b: Building = { id: buildings.length, kind: 'building', ...toWorld(r), h, maxHp: 0, hp: 0, collapsed: false, dir: 0, spill: null, district, ruin: !!o.ruin, ruinDir: Math.floor(rng() * 4), tall: !!o.tall, style: o.landmark ? BUILDING_LOOK.landmark : o.look ?? BUILDING_LOOK.plain };
      b.maxHp = b.hp = buildingHp(b);
      buildings.push(b);
      localBuildings.push(r);
      if (o.onStreet) onStreet.add(b);
    }
    def.build(g);
    gridSink = null;
    clearStreets(buildings, firstBuilding, layout.streets.slice(firstStreet), onStreet);
    // On a street grid the district colour is the sidewalks; the open ground between is road.
    if (grids.size || designed) ground.color = ROAD_COLOR;
    const pt = (l: number[]) => ({ x: side === 1 ? l[0] + YARD : W - YARD - l[0], y: l[1] });
    return { outer: pt(outer), inner: pt(inner) };
  };
  if (arena) {
    const flip = !!ARENA_FLIP[left];
    half(left, flip ? 2 : 1);
    // TDM points are only where bots go to find the enemy, so they sit symmetric about the middle
    // (the district's own points are nearer one end), each moved to the nearest open ground.
    const open = (x: number, y: number) => {
      for (let r = 0; r <= 40; r += 2) {
        for (let k = 0; k < Math.max(1, r * 2); k++) {
          const t = (k / Math.max(1, r * 2)) * Math.PI * 2, px = x + Math.cos(t) * r, py = y + Math.sin(t) * r;
          if (py < 12 || py > MAP_H - 12) continue;
          if (buildings.some((b) => b.kind === 'building' && intersectsCircle(b, px, py, 8)) || water.some((w) => intersectsCircle(w, px, py, 8))) continue;
          return { x: px, y: py };
        }
      }
      return { x, y };
    };
    const [p0, p1, p2] = [open(W / 2 - 60, BORDER_POINT.y), open(W / 2, BORDER_POINT.y), open(W / 2 + 60, BORDER_POINT.y)];
    const points: PointDef[] = [
      { id: 0, name: 'A', ...p0, start: 0 },
      { id: 1, name: 'B', ...p1, start: 0 },
      { id: 2, name: 'C', ...p2, start: 0 },
    ];
    buildings.forEach((b, i) => { b.id = i; });
    return { districts: [left, left], w: W, arena: left, buildings, water, points, decor, layout };
  }
  const a = half(left, 1);
  const b = half(right, 2);
  const points: PointDef[] = [
    { id: 0, name: 'A', ...a.outer, start: 1 },
    { id: 1, name: 'B', ...a.inner, start: 1 },
    { id: 2, name: 'C', ...BORDER_POINT, start: 0 },
    { id: 3, name: 'D', ...b.inner, start: 2 },
    { id: 4, name: 'E', ...b.outer, start: 2 },
  ];
  buildings.forEach((b, i) => { b.id = i; });
  return { districts: [left, right], w: W, arena: -1, buildings, water, points, decor, layout };
}

/** Keep streets clear of buildings (from index `from` on): one that only clips a street is trimmed
 *  back to the kerb, one standing on it (less than 60% would be left) is removed. Props are left
 *  alone: kerbside cars and street cover stand on roads on purpose. */
function clearStreets(buildings: Building[], from: number, streets: (Rect & { vertical: boolean })[], keep: Set<Building>) {
  for (let i = buildings.length - 1; i >= from; i--) {
    const b = buildings[i];
    if (b.kind !== 'building' || keep.has(b)) continue;
    // A turned building cannot be trimmed square: one on a street goes.
    if (b.ang !== undefined) { if (streets.some((s) => overlapsRect(b, s))) buildings.splice(i, 1); continue; }
    let trimmed = false, drop = false;
    for (const s of streets) {
      if (!overlaps(b, s)) continue;
      const lo = s.vertical ? s.x0 - b.x0 : s.y0 - b.y0, hi = s.vertical ? b.x1 - s.x1 : b.y1 - s.y1;
      const size = s.vertical ? b.x1 - b.x0 : b.y1 - b.y0;
      if (Math.max(lo, hi) < Math.max(1.5, size * 0.6)) { drop = true; break; }
      if (s.vertical) { if (lo >= hi) b.x1 = s.x0; else b.x0 = s.x1; }
      else if (lo >= hi) b.y1 = s.y0; else b.y0 = s.y1;
      trimmed = true;
    }
    if (drop) buildings.splice(i, 1);
    else if (trimmed) b.maxHp = b.hp = buildingHp(b);
  }
}

export function districtName(i: number): string {
  return DISTRICTS[i] ?? '?';
}

/** A standing building tall enough to block helis (they fly over everything lower). */
export function isTower(b: Building): boolean {
  return b.kind === 'building' && !b.collapsed && b.h > (TUNE.vehicles.heli as { altitude?: number }).altitude! - 1.5;
}

export function buildingHp(b: Rect & { h: number }): number {
  const area = b.ang !== undefined ? 4 * b.hw! * b.hd! : (b.x1 - b.x0) * (b.y1 - b.y0);
  return Math.min(TUNE.buildings.maxHp, Math.max(TUNE.buildings.minHp, Math.round(area * b.h * TUNE.buildings.hpPerCubicMeter)));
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

/** A point in an oriented rect's own frame (relative to its centre). */
function toLocal(r: Rect, x: number, y: number): [number, number] {
  const c = Math.cos(r.ang!), s = Math.sin(r.ang!);
  const dx = x - (r.x0 + r.x1) / 2, dy = y - (r.y0 + r.y1) / 2;
  return [dx * c + dy * s, -dx * s + dy * c];
}
function toWorldPt(r: Rect, lx: number, ly: number): [number, number] {
  const c = Math.cos(r.ang!), s = Math.sin(r.ang!);
  return [(r.x0 + r.x1) / 2 + lx * c - ly * s, (r.y0 + r.y1) / 2 + lx * s + ly * c];
}
/** An oriented rect's own box, in its own frame. */
const localBox = (r: Rect): Rect => ({ x0: -r.hw!, y0: -r.hd!, x1: r.hw!, y1: r.hd! });

export function inRect(r: Rect, x: number, y: number, pad = 0): boolean {
  if (r.ang !== undefined) {
    const [lx, ly] = toLocal(r, x, y);
    return Math.abs(lx) <= r.hw! + pad && Math.abs(ly) <= r.hd! + pad;
  }
  return x >= r.x0 - pad && x <= r.x1 + pad && y >= r.y0 - pad && y <= r.y1 + pad;
}

/** Segment (x0,y0)->(x1,y1) against a rect: the entry fraction 0..1, or -1 if it misses. */
export function segRect(x0: number, y0: number, x1: number, y1: number, r: Rect): number {
  if (r.ang !== undefined) {
    // A rigid turn keeps the fraction along the segment, so clip in the rect's own frame.
    const [a, b] = toLocal(r, x0, y0), [c, d] = toLocal(r, x1, y1);
    return segRect(a, b, c, d, localBox(r));
  }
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
  if (r.ang !== undefined) {
    const [lx, ly] = toLocal(r, p.x, p.y);
    const q = { x: lx, y: ly };
    if (!pushOut(q, rad, localBox(r))) return false;
    [p.x, p.y] = toWorldPt(r, q.x, q.y);
    return true;
  }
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

/** The four corners of a rect (turned, for an oriented one). */
export function rectCorners(r: Rect): [number, number][] {
  if (r.ang === undefined) return [[r.x0, r.y0], [r.x1, r.y0], [r.x1, r.y1], [r.x0, r.y1]];
  const h = r.hw!, d = r.hd!;
  return [toWorldPt(r, -h, -d), toWorldPt(r, h, -d), toWorldPt(r, h, d), toWorldPt(r, -h, d)];
}

/** True if two rects (either may be oriented) overlap: a separating-axis test. */
export function overlapsRect(a: Rect, b: Rect): boolean {
  if (!(a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0)) return false;
  if (a.ang === undefined && b.ang === undefined) return true;
  const ca = rectCorners(a), cb = rectCorners(b);
  for (const ang of [a.ang ?? 0, b.ang ?? 0]) {
    for (const [ax, ay] of [[Math.cos(ang), Math.sin(ang)], [-Math.sin(ang), Math.cos(ang)]]) {
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (const [x, y] of ca) { const v = x * ax + y * ay; a0 = Math.min(a0, v); a1 = Math.max(a1, v); }
      for (const [x, y] of cb) { const v = x * ax + y * ay; b0 = Math.min(b0, v); b1 = Math.max(b1, v); }
      if (a1 <= b0 || b1 <= a0) return false;
    }
  }
  return true;
}
