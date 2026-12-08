// Facade atlas for the buildings (top-down modelling rule, owner 8 Dec 2026: side details are
// textures, not polygons). One cell per district (rows: Harbor .. Airfield) and look (columns:
// windowed facade, plain wall, loading door, container ribs). Cells are drawn near-white and take
// the building's colour from its instance tint. Codex's tex-facade-<district> and
// tex-wall-<district> PNGs replace the code-drawn cells when they load; they are divided by their
// base tone first, so the tint still sets the colour.
import * as THREE from 'three';
import { onTexArt, texImage } from './texArt';

export const FACADE = { facade: 0, wall: 1, door: 2, ribs: 3 } as const;
const COLS = 4, ROWS = 8, CELL = 256;
const NAMES = ['harbor', 'industrial', 'old-town', 'downtown', 'civic', 'riverside', 'suburbs', 'airfield'];
/** Base tones of codex's facade textures (textures.py), used to normalise them. */
const BASE = ['B3BAB5', 'B0ACA1', 'C2B5A5', 'B9BEBC', 'CBC8B9', 'B5C2BE', 'C9C5B7', 'B2B7AD'];

/** One storey of wall: a coping band at the top and a plinth at the foot. */
function wall(c: CanvasRenderingContext2D, x: number, y: number) {
  c.fillStyle = '#ffffff'; c.fillRect(x, y, CELL, CELL);
  c.fillStyle = '#f4f2ec'; c.fillRect(x, y, CELL, 10);
  c.fillStyle = '#e2ded5'; c.fillRect(x, y + CELL - 12, CELL, 12);
}

function drawCell(c: CanvasRenderingContext2D, row: number, col: number) {
  const x = col * CELL, y = row * CELL;
  const png = col <= 1 ? texImage(`${col === 0 ? 'facade' : 'wall'}-${NAMES[row]}`) : null;
  if (png) {
    // Draw the PNG and divide out its base tone, so the result is near-white detail.
    c.drawImage(png, x, y, CELL, CELL);
    const d = c.getImageData(x, y, CELL, CELL), b = BASE[row];
    const k = [parseInt(b.slice(0, 2), 16), parseInt(b.slice(2, 4), 16), parseInt(b.slice(4, 6), 16)];
    for (let i = 0; i < d.data.length; i += 4) for (let j = 0; j < 3; j++) d.data[i + j] = Math.min(255, (d.data[i + j] / k[j]) * 245);
    c.putImageData(d, x, y);
    return;
  }
  wall(c, x, y);
  if (col === FACADE.facade) {
    // Four windows per bay on one storey: deep reveal, glass, a pale sill (codex's facade layout).
    for (let k = 0; k < 4; k++) {
      const wx = x + 16 + k * 64;
      c.fillStyle = '#cfccc4'; c.fillRect(wx, y + 77, 41, 74);
      c.fillStyle = '#7d8a8c'; c.fillRect(wx + 4, y + 81, 33, 64);
      c.fillStyle = '#93a0a1'; c.fillRect(wx + 4, y + 81, 33, 12);
      c.fillStyle = '#f6f3ec'; c.fillRect(wx - 2, y + 150, 45, 4);
    }
  } else if (col === FACADE.door) {
    // A broad closed loading door with pale seams between its leaves.
    c.fillStyle = '#6b7274'; c.fillRect(x + 12, y + 46, CELL - 24, CELL - 58);
    c.fillStyle = '#7b8284'; for (let k = 0; k < 6; k++) c.fillRect(x + 12, y + 56 + k * 32, CELL - 24, 4);
    c.fillStyle = '#c4c9c3'; c.fillRect(x + CELL / 2 - 2, y + 46, 4, CELL - 58);
    c.fillRect(x + 8, y + 40, CELL - 16, 8);
  } else if (col === FACADE.ribs) {
    // Container corrugation: bold vertical ribs.
    c.fillStyle = '#ffffff'; c.fillRect(x, y, CELL, CELL);
    for (let k = 0; k < 8; k++) {
      c.fillStyle = '#dcd9d1'; c.fillRect(x + k * 32 + 4, y + 8, 12, CELL - 16);
      c.fillStyle = '#f7f5f0'; c.fillRect(x + k * 32 + 16, y + 8, 4, CELL - 16);
    }
    c.fillStyle = '#c9c5bc'; c.fillRect(x, y, CELL, 8); c.fillRect(x, y + CELL - 8, CELL, 8);
  }
}

let atlas: THREE.CanvasTexture | null = null;

/** The shared facade atlas (built once, redrawn when codex's PNGs arrive). */
export function facadeAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const cv = document.createElement('canvas');
  cv.width = COLS * CELL; cv.height = ROWS * CELL;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  const draw = () => { for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) drawCell(c, r, k); };
  draw();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  onTexArt(() => { draw(); t.needsUpdate = true; });
  atlas = t;
  return t;
}

/** Vertex shader patch: picks the atlas cell per instance (aCell: row, side column, front column;
 *  aPlain 1 = untextured) and per face (top and bottom faces show the plain wall). Expects the
 *  box geometry's own 0..1 face UVs and its aSide / aFront vertex flags. */
export function facadeShader(sh: { vertexShader: string }) {
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 aCell;\nattribute float aPlain;\nattribute float aSide;\nattribute float aFront;')
    .replace('#include <uv_vertex>', `#include <uv_vertex>
      {
        float col = mix(aCell.y, aCell.z, aFront);
        vec2 local = mix(vec2(0.5), 0.02 + 0.96 * vMapUv, aSide * (1.0 - aPlain));
        col = mix(col, ${FACADE.wall.toFixed(1)}, aPlain);
        vMapUv = vec2((col + local.x) / ${COLS.toFixed(1)}, (${(ROWS - 1).toFixed(1)} - aCell.x + local.y) / ${ROWS.toFixed(1)});
      }`);
}
