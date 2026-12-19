// Ground textures from codex's surface sheets (64-71): asphalt, sidewalk slabs, plaza paving, the
// citadel's cobbles, grass, runway and apron, rail ballast. They tile in world space and only add
// detail: each PNG is divided by its own base tone, so the ground keeps the map's muted colours and
// a missing file just leaves the surface flat, as it was.
import * as THREE from 'three';
import { onTexArt, texImage } from './texArt';
import { MARKS_KEY, marksHook } from './groundMarks';

/** Texture per ground decor colour (sim/map.ts constants), with metres per tile. */
const BY_COLOUR: Record<string, [string, number]> = {
  '#7f8280': ['asphalt', 8], // street-grid floor (asphalt)
  '#878a88': ['asphalt', 8], // the map-wide road surface
  '#5f625f': ['asphalt', 8], // bridge decks
  '#a9aaa4': ['plaza-paving', 8], // Downtown plazas
  '#cbc2ab': ['plaza-paving', 8], // Civic squares
  '#a9a496': ['plaza-paving', 8], // Suburbs paving, Boathouse Square
  '#b3a78f': ['citadel-courtyard', 6], // Old Town squares and the citadel courtyard
  '#6e8a58': ['grass-park', 10],
  '#7a9a63': ['grass-suburbs', 10],
  '#86a86b': ['grass-suburbs', 10],
  '#6e7d5f': ['grass-airfield', 12],
  '#56664a': ['grass-suburbs', 12], // grass beyond the map edge
  '#3e4248': ['runway', 14],
  '#5a5e64': ['apron', 16],
  '#6b6458': ['rail-ballast', 6],
  '#9a8f78': ['apron', 16], // Harbor quays
  '#8f8a7c': ['sidewalk', 6], // embankments and shoulders
  '#8a8478': ['apron', 16], // the Foundry yard
};
/** Base tones of codex's ground PNGs (textures.py), divided out so they only carry detail. */
const BASE: Record<string, string> = {
  asphalt: '999C99', sidewalk: 'BABBB2', 'plaza-paving': 'C2BFB2', 'citadel-courtyard': 'A9A89C',
  'grass-suburbs': 'A4AB93', 'grass-airfield': 'A9AD98', 'grass-park': '9DA88E',
  runway: '949795', apron: 'B5B6AC', 'rail-ballast': 'A3A29A',
};

/** How much the PNG's variation is stretched. */
const DETAIL = 3;

const maps = new Map<string, THREE.CanvasTexture>();
const waiting = new Map<string, THREE.MeshToonMaterial[]>();

function detailTexture(name: string): THREE.CanvasTexture | null {
  const hit = maps.get(name);
  if (hit) return hit;
  const img = texImage(name);
  if (!img) return null;
  const cv = document.createElement('canvas');
  cv.width = img.naturalWidth; cv.height = img.naturalHeight;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(img, 0, 0);
  const d = c.getImageData(0, 0, cv.width, cv.height), b = BASE[name] ?? 'C0C0C0';
  const k = [0, 2, 4].map((i) => parseInt(b.slice(i, i + 2), 16));
  // Codex's tiles vary only about 4% from their base tone, which the toon ramp flattens away, so
  // the detail is stretched (x DETAIL) around white before it tints the ground.
  for (let i = 0; i < d.data.length; i += 4) for (let j = 0; j < 3; j++) d.data[i + j] = Math.max(0, Math.min(255, 232 * (1 + (d.data[i + j] / k[j] - 1) * DETAIL)));
  c.putImageData(d, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  maps.set(name, t);
  return t;
}

onTexArt(() => {
  for (const [name, mats] of waiting) {
    const t = detailTexture(name);
    if (!t) continue;
    for (const m of mats) { m.map = t; m.needsUpdate = true; }
    waiting.delete(name);
  }
});

/**
 * Give a ground material codex's texture for its colour, tiled in world metres (x, z). Until the
 * PNG loads, and without it, the material stays a flat colour. Returns the material.
 */
/**
 * Tone match to codex's city mockup (city-palettes.png, left intersection; 8 Dec 2026): a linear
 * multiplier on the ground colour per surface (by decor colour), measured on final rendered pixels in sunlight with
 * the lighting pass on. Reference: open asphalt #959697 (neutral), sidewalk slab #beb8b1 (warm).
 */
const ASPHALT_TONE = new THREE.Color(1.42, 1.46, 1.68);
const TONE: Record<string, THREE.Color> = {
  '#7f8280': ASPHALT_TONE, '#878a88': ASPHALT_TONE, '#5f625f': ASPHALT_TONE,
  '#8f8a7c': new THREE.Color(2.09, 2.19, 2.61), // embankments and shoulders: sidewalk concrete
};

export function groundSkin(mat: THREE.MeshToonMaterial, colour: string, name?: string, tile?: number): THREE.MeshToonMaterial {
  const hit = name ? [name, tile ?? 8] as [string, number] : BY_COLOUR[colour.toLowerCase()];
  if (!hit) return mat;
  const [tex, metres] = hit;
  const tone = TONE[colour.toLowerCase()];
  if (tone) mat.color.multiply(tone);
  mat.onBeforeCompile = marksHook((sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_MAP
        vMapUv = (modelMatrix * vec4(position, 1.0)).xz / ${metres.toFixed(2)};
      #endif`);
  });
  mat.customProgramCacheKey = () => `ground-${metres}-${MARKS_KEY}`;
  const t = detailTexture(tex);
  if (t) mat.map = t;
  else {
    if (!waiting.has(tex)) waiting.set(tex, []);
    waiting.get(tex)!.push(mat);
  }
  return mat;
}
