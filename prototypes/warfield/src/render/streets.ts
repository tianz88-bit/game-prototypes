// Street dressing for districts laid out on a grid (render only; the sim never reads any of it):
// each city block becomes a raised sidewalk ring with a kerb around a slightly darker lot, and the
// asphalt between gets centre dashes and zebra crossings at the junctions. Everything is merged into
// two meshes, one for the blocks and one for the paint.
import * as THREE from 'three';
import { ROAD_COLOR, type GameMap, type Rect } from '../../sim/map';
import { mergeParts, mute, toonMat, type Part } from './toon';
import { groundSkin } from './groundTex';

const KERB = '#a9a59c';
const WALK = '#d8d4cc';
const PAINT = '#d9d6cc';
/** Kerb, sidewalk and lot tops (m). The road surface sits at 0.1. */
const KERB_TOP = 0.13, WALK_TOP = 0.135, LOT_TOP = 0.138;
const WALK_W = 2.6;
const PAINT_TOP = 0.106;
/** Diagonal avenues sit over the lots, lawns and plazas they cross (ground decor stacks reach
 *  0.238 m, see the decor layers in scene3d). */
const AVENUE_TOP = 0.25;
const TARMAC = '#3e4248', TAXI_LINE = '#d8b440';

const BOX = new THREE.BoxGeometry(1, 1, 1);

const slab = (r: Rect, top: number, c: string): Part => ({
  g: BOX,
  c,
  p: [(r.x0 + r.x1) / 2, top - 0.1, (r.y0 + r.y1) / 2],
  s: [r.x1 - r.x0, 0.2, r.y1 - r.y0],
});

const inset = (r: Rect, d: number): Rect => ({ x0: r.x0 + d, y0: r.y0 + d, x1: r.x1 - d, y1: r.y1 - d });

export function streetMeshes(layout: GameMap['layout']): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const blockParts: Part[] = [];
  const walk = new THREE.Color();
  for (const b of layout.blocks) {
    const lot = mute(b.color);
    // Sidewalks read as concrete, only faintly tinted by their lot (mockup match, 8 Dec 2026).
    walk.set(lot).lerp(new THREE.Color(WALK), 0.9);
    blockParts.push(slab(b, KERB_TOP, KERB), slab(inset(b, 0.3), WALK_TOP, '#' + walk.getHexString()));
    if (b.x1 - b.x0 > WALK_W * 2 + 3 && b.y1 - b.y0 > WALK_W * 2 + 3) blockParts.push(slab(inset(b, WALK_W), LOT_TOP, lot));
  }
  if (blockParts.length) {
    // Sidewalk slabs from codex's sheet 65 (detail only; flat until the PNG loads).
    const m = new THREE.Mesh(mergeParts(blockParts), groundSkin(toonMat({ vertexColors: true, env: true }), WALK, 'sidewalk', 6));
    m.receiveShadow = true;
    out.push(m);
  }

  // Paint: dashes down the middle of wide streets, zebra crossings either side of each junction.
  const paint: Part[] = [];
  const mark = (x0: number, y0: number, x1: number, y1: number) => paint.push({ g: BOX, c: PAINT, p: [(x0 + x1) / 2, PAINT_TOP - 0.01, (y0 + y1) / 2], s: [x1 - x0, 0.02, y1 - y0] });
  const vs = layout.streets.filter((s) => s.vertical), hs = layout.streets.filter((s) => !s.vertical);
  // Work along each street in (u = along, v = across) coordinates; `put` maps back to the world.
  const dress = (s: Rect, vertical: boolean, cross: Rect[]) => {
    const [u0, u1, v0, v1] = vertical ? [s.y0, s.y1, s.x0, s.x1] : [s.x0, s.x1, s.y0, s.y1];
    const w = v1 - v0, vc = (v0 + v1) / 2;
    const put = (a0: number, a1: number, b0: number, b1: number) => (vertical ? mark(b0, a0, b1, a1) : mark(a0, b0, a1, b1));
    // Junctions along this street, as [start, end] in u.
    const js = cross
      .filter((c) => (vertical ? c.x0 < s.x1 && c.x1 > s.x0 : c.y0 < s.y1 && c.y1 > s.y0))
      .map((c) => (vertical ? [c.y0, c.y1] : [c.x0, c.x1]) as [number, number]);
    const clear = (u: number, pad: number) => js.every(([a, b]) => u < a - pad || u > b + pad);
    if (w >= 10) for (let u = u0 + 4; u + 3 < u1 - 2; u += 7) if (clear(u, 5.5) && clear(u + 3, 5.5)) put(u, u + 3, vc - 0.15, vc + 0.15);
    // Narrow old-town lanes get no crossings; on them every junction would be striped.
    if (w < 10) return;
    for (const [a, b] of js) {
      for (const [c0, c1] of [[a - 4.6, a - 1.6], [b + 1.6, b + 4.6]]) {
        if (c0 < u0 + 1 || c1 > u1 - 1) continue;
        for (let v = v0 + 0.8; v + 0.6 <= v1 - 0.6; v += 1.3) put(c0, c1, v, v + 0.6);
      }
    }
  };
  for (const s of vs) dress(s, true, hs);
  for (const s of hs) dress(s, false, vs);
  // Diagonal avenues and taxiways: a turned asphalt strip laid over the blocks and plazas, edged
  // with a kerb (tarmac with a yellow centre line on the airfield), and dashed down the middle.
  const avenue: Part[] = [];
  for (const a of layout.avenues) {
    const cx = (a.x0 + a.x1) / 2, cz = (a.y0 + a.y1) / 2, len = 2 * a.hw!, w = 2 * a.hd!;
    const r: [number, number, number] = [0, -a.ang!, 0];
    const along = (u: number, l: number, wd: number, top: number, c: string) =>
      avenue.push({ g: BOX, c, p: [cx + Math.cos(a.ang!) * u, top - 0.01, cz + Math.sin(a.ang!) * u], r, s: [l, 0.02, wd] });
    if (!a.taxiway) avenue.push({ g: BOX, c: KERB, p: [cx, AVENUE_TOP - 0.11, cz], r, s: [len, 0.2, w + 0.6] });
    avenue.push({ g: BOX, c: a.taxiway ? TARMAC : ROAD_COLOR, p: [cx, AVENUE_TOP - 0.1, cz], r, s: [len, 0.2, w] });
    if (a.taxiway) along(0, len - 2, 0.3, AVENUE_TOP + 0.004, TAXI_LINE);
    else for (let u = -len / 2 + 3; u + 3 < len / 2 - 2; u += 7) along(u + 1.5, 3, 0.3, AVENUE_TOP + 0.004, PAINT);
  }
  if (avenue.length) out.push(new THREE.Mesh(mergeParts(avenue), toonMat({ vertexColors: true, env: true })));
  if (paint.length) out.push(new THREE.Mesh(mergeParts(paint), toonMat({ vertexColors: true, env: true })));
  for (const m of out) m.receiveShadow = true;
  return out;
}
