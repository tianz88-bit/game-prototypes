// Railway track (codex, 9 Dec 2026): each line of track is one textured strip, 3.2 m wide, with
// codex's loose/tex-train-track.png (ballast, sleepers and two rails running along U, about
// 1.43 m between rail centres). The texture maps across the bed once (V) and repeats along the
// length (U). The sim lays track as plain decor stripes (rails in the Industrial yard, sleepers on
// Riverside's rail bridge); those stripes are replaced by the strip so nothing is drawn twice.
// Until the PNG is on R2, a code-drawn texture with the same layout stands in.
import * as THREE from 'three';
import type { Rect } from '../../sim/map';
import { onTexArt, texImage } from './texArt';

/** Track bed width in metres (the PNG spans it once). */
export const TRACK_W = 3.2;
/** Decor colours the sim uses for track (sim/map.ts): Industrial rails, Riverside bridge sleepers. */
const RAIL = '#8d8a84', SLEEPER = '#7a6a55';

export interface Track { r: Rect; alongX: boolean }

/**
 * Track lines read from the map decor, and the decor stripes they replace.
 * Rails come in pairs 1.4 m apart (one track between them); sleepers run across one track.
 */
export function findTracks(decor: (Rect & { color: string })[]): { tracks: Track[]; replaced: Set<Rect> } {
  const replaced = new Set<Rect>(), tracks: Track[] = [];
  const rails = decor.filter((d) => d.color.toLowerCase() === RAIL);
  const used = new Set<Rect>();
  for (const a of rails) {
    if (used.has(a)) continue;
    const alongX = a.x1 - a.x0 > a.y1 - a.y0;
    const mid = (r: Rect) => (alongX ? (r.y0 + r.y1) / 2 : (r.x0 + r.x1) / 2);
    const b = rails.find((o) => o !== a && !used.has(o) && Math.abs(mid(o) - mid(a) - 1.4) < 0.2 &&
      (alongX ? Math.abs(o.x0 - a.x0) < 0.5 && Math.abs(o.x1 - a.x1) < 0.5 : Math.abs(o.y0 - a.y0) < 0.5 && Math.abs(o.y1 - a.y1) < 0.5));
    if (!b) continue;
    used.add(a); used.add(b); replaced.add(a); replaced.add(b);
    const c = (mid(a) + mid(b)) / 2, h = TRACK_W / 2;
    tracks.push({ alongX, r: alongX ? { x0: a.x0, y0: c - h, x1: a.x1, y1: c + h } : { x0: c - h, y0: a.y0, x1: c + h, y1: a.y1 } });
  }
  // Sleepers: neighbours in a row make one track along the row.
  const sleepers = decor.filter((d) => d.color.toLowerCase() === SLEEPER);
  const rows = new Map<string, Rect[]>();
  for (const s of sleepers) {
    const alongX = s.y1 - s.y0 > s.x1 - s.x0; // a sleeper lies across the track
    const key = alongX ? `x:${s.y0}:${s.y1}` : `y:${s.x0}:${s.x1}`;
    if (!rows.has(key)) rows.set(key, []);
    rows.get(key)!.push(s);
  }
  for (const [key, row] of rows) {
    const alongX = key.startsWith('x');
    for (const s of row) replaced.add(s);
    const lo = Math.min(...row.map((s) => (alongX ? s.x0 : s.y0))), hi = Math.max(...row.map((s) => (alongX ? s.x1 : s.y1)));
    const c = alongX ? (row[0].y0 + row[0].y1) / 2 : (row[0].x0 + row[0].x1) / 2, h = TRACK_W / 2;
    tracks.push({ alongX, r: alongX ? { x0: lo, y0: c - h, x1: hi, y1: c + h } : { x0: c - h, y0: lo, x1: c + h, y1: hi } });
  }
  return { tracks, replaced };
}

/** Code-drawn stand-in with the PNG's layout: ballast, sleepers across, two rails along U. */
function fallback(c: CanvasRenderingContext2D, n: number) {
  c.fillStyle = '#6b6458'; c.fillRect(0, 0, n, n);
  for (let i = 0; i < 900; i++) { // ballast grit
    const v = 90 + ((i * 53) % 40);
    c.fillStyle = `rgb(${v + 6},${v},${v - 8})`;
    c.fillRect((i * 97) % n, (i * 61) % n, 2, 2);
  }
  const sleepers = 5;
  for (let k = 0; k < sleepers; k++) {
    const x = ((k + 0.5) / sleepers) * n;
    c.fillStyle = '#5a4b3c'; c.fillRect(x - n * 0.045, n * 0.1, n * 0.09, n * 0.8);
  }
  const gauge = 1.43 / TRACK_W;
  for (const s of [-1, 1]) {
    const y = n * (0.5 + (s * gauge) / 2);
    c.fillStyle = '#3d3d3b'; c.fillRect(0, y - n * 0.022, n, n * 0.044);
    c.fillStyle = '#c9c6bd'; c.fillRect(0, y - n * 0.008, n, n * 0.016);
  }
}

let shared: THREE.CanvasTexture | null = null;

/** The track texture: U along the track, V across the bed. Swaps to codex's PNG when it loads. */
function trackTexture(): THREE.CanvasTexture {
  if (shared) return shared;
  const n = 256, cv = document.createElement('canvas');
  cv.width = cv.height = n;
  const c = cv.getContext('2d')!;
  const draw = () => {
    const img = texImage('train-track');
    if (img) c.drawImage(img, 0, 0, n, n); else fallback(c, n);
  };
  draw();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.anisotropy = 4;
  onTexArt(() => { draw(); t.needsUpdate = true; });
  shared = t;
  return t;
}

/** A flat strip for one track (x,z in metres; y is set by the caller). U repeats every TRACK_W m. */
export function trackGeometry(t: Track): THREE.BufferGeometry {
  const w = t.r.x1 - t.r.x0, d = t.r.y1 - t.r.y0;
  const g = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2);
  const len = (t.alongX ? w : d) / TRACK_W;
  const uv = g.getAttribute('uv') as THREE.BufferAttribute, pos = g.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) {
    const px = pos.getX(i) / w + 0.5, pz = pos.getZ(i) / d + 0.5; // 0..1 across x and z
    uv.setXY(i, (t.alongX ? px : pz) * len, t.alongX ? pz : px);
  }
  return g;
}

export const trackMap = trackTexture;
