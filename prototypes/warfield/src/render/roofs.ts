// Roof atlas (owner, 8 Dec 2026: "textures to add designs to roof tops to make buildings more
// interesting and recognisable"). The camera looks almost straight down, so roofs are most of what
// a building shows. Rows are districts (Harbor .. Airfield), columns two roof variants per
// district. Each cell is a seamless tile covering TILE metres of roof, drawn near-white so the
// roof's own colour (its instance tint) still sets the tone. Codex's tex-roof-<district>-<a|b> PNGs
// replace the code-drawn cells when they load; they are painted on a #D8D8D8 base, which is
// divided out so they stay tintable.
//
// Equipment masks (codex, 8 Dec 2026): tex-roof-<district>-<a|b>-mask.png, linear grayscale on the
// same UVs, black = roof, white = equipment (vents, plant, panels). A second atlas carries them; the
// roof's own colour tints only the roof, and equipment takes EQUIP_TINT, so vents read as metal on
// any roof colour. A missing mask is all roof (black), which is how the code-drawn cells look.
import * as THREE from 'three';
import { onTexArt, texImage } from './texArt';

export const ROOF_VARIANTS = 2;
const ROWS = 8, CELL = 256;
const NAMES = ['harbor', 'industrial', 'old-town', 'downtown', 'civic', 'riverside', 'suburbs', 'airfield'];
/** Metres of roof one cell covers. */
const TILE = 9;
const ART_BASE = 0xd8;
/** Tint for roof equipment (mask white): a cool steel grey, darker than every roof tone, the same on every roof colour. */
const EQUIP_TINT = '#8e989f';

type Ctx = CanvasRenderingContext2D;
const rect = (c: Ctx, col: string, x: number, y: number, w: number, h: number) => { c.fillStyle = col; c.fillRect(x, y, w, h); };

/** Corrugated sheet: ribs across the tile. */
function corrugated(c: Ctx, x: number, y: number, pitch: number) {
  for (let k = 0; k < CELL; k += pitch) { rect(c, '#e4e2dc', x + k, y, pitch * 0.4, CELL); rect(c, '#fbfaf7', x + k + pitch * 0.4, y, pitch * 0.15, CELL); }
}
/** Rows of overlapping tiles or shingles, offset every other row. */
function tiles(c: Ctx, x: number, y: number, w: number, h: number, dark: string) {
  for (let r = 0; r * h < CELL; r++) {
    rect(c, dark, x, y + r * h + h - 5, CELL, 5);
    for (let k = (r % 2) * (w / 2); k < CELL + w; k += w) rect(c, dark, x + k - 2, y + r * h, 3, h);
  }
}
/** Gravel membrane: speckles. */
function gravel(c: Ctx, x: number, y: number, seed: number) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 900; i++) rect(c, rnd() > 0.5 ? '#e6e3dc' : '#f9f8f4', x + rnd() * (CELL - 3), y + rnd() * (CELL - 3), 3, 3);
}
/** A rooftop unit: a box with a fan disc or a vent grille. */
function unit(c: Ctx, x: number, y: number, w: number, h: number, fan: boolean) {
  rect(c, '#bdbab3', x + 4, y + 4, w, h); // shadow
  rect(c, '#efede8', x, y, w, h);
  rect(c, '#d2cfc8', x, y + h - 4, w, 4);
  if (fan) {
    c.fillStyle = '#9e9b95'; c.beginPath(); c.arc(x + w / 2, y + h / 2, Math.min(w, h) * 0.32, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#cfccc5'; c.beginPath(); c.arc(x + w / 2, y + h / 2, Math.min(w, h) * 0.1, 0, Math.PI * 2); c.fill();
  } else for (let k = 6; k < h - 6; k += 6) rect(c, '#b5b2ab', x + 6, y + k, w - 12, 2);
}

function drawCell(c: Ctx, row: number, col: number) {
  const x = col * CELL, y = row * CELL;
  const png = texImage(`roof-${NAMES[row]}-${col ? 'b' : 'a'}`);
  if (png) {
    c.drawImage(png, x, y, CELL, CELL);
    const d = c.getImageData(x, y, CELL, CELL);
    for (let i = 0; i < d.data.length; i += 4) for (let j = 0; j < 3; j++) d.data[i + j] = Math.min(255, (d.data[i + j] / ART_BASE) * 245);
    c.putImageData(d, x, y);
    return;
  }
  rect(c, '#f5f4f0', x, y, CELL, CELL);
  const v = col;
  switch (row) {
    case 0: // Harbor: corrugated sheds / tarred gravel with vents
      if (v === 0) corrugated(c, x, y, 32); else { gravel(c, x, y, 11); unit(c, x + 40, y + 60, 60, 44, false); unit(c, x + 160, y + 160, 48, 48, true); }
      break;
    case 1: // Industrial: wide-rib sheeting with a skylight strip / gravel with big fans
      if (v === 0) { corrugated(c, x, y, 40); rect(c, '#c9d1d2', x, y + 104, CELL, 48); rect(c, '#e9eef0', x, y + 110, CELL, 8); }
      else { gravel(c, x, y, 23); unit(c, x + 30, y + 30, 80, 80, true); unit(c, x + 150, y + 140, 70, 70, true); }
      break;
    case 2: // Old Town: clay pantiles / slate
      if (v === 0) tiles(c, x, y, 32, 24, '#d9d3c9'); else tiles(c, x, y, 40, 20, '#cfcbc4');
      break;
    case 3: // Downtown: gravel with HVAC plant / paved deck with a lift-room hatch and pavers
      if (v === 0) { gravel(c, x, y, 37); unit(c, x + 26, y + 40, 90, 60, true); unit(c, x + 150, y + 30, 60, 40, false); unit(c, x + 140, y + 150, 80, 70, true); }
      else {
        for (let i = 0; i < CELL; i += 64) { rect(c, '#e2dfd8', x + i, y, 3, CELL); rect(c, '#e2dfd8', x, y + i, CELL, 3); }
        unit(c, x + 90, y + 90, 76, 76, false);
      }
      break;
    case 4: // Civic Plaza: standing-seam copper / stone paving with a lantern
      if (v === 0) for (let k = 0; k < CELL; k += 32) { rect(c, '#dcdcd2', x + k, y, 4, CELL); rect(c, '#fbfbf6', x + k + 4, y, 2, CELL); }
      else {
        for (let i = 0; i < CELL; i += 48) for (let j = 0; j < CELL; j += 32) rect(c, (i + j) % 96 ? '#ebe8e1' : '#f8f6f1', x + i + 2, y + j + 2, 44, 28);
        rect(c, '#c6ced0', x + 96, y + 96, 64, 64); rect(c, '#e7eef0', x + 104, y + 104, 48, 48);
      }
      break;
    case 5: // Riverside: solar panels / green roof
      if (v === 0) {
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
          rect(c, '#bdbab3', x + 10 + i * 62, y + 12 + j * 62, 52, 50);
          rect(c, '#8d989e', x + 8 + i * 62, y + 8 + j * 62, 50, 48);
          for (let k = 1; k < 4; k++) rect(c, '#a7b1b6', x + 8 + i * 62 + k * 12.5, y + 8 + j * 62, 1.5, 48);
        }
      } else {
        let s = 5;
        const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < 260; i++) { c.fillStyle = rnd() > 0.5 ? '#d6dccd' : '#e7ebe0'; c.beginPath(); c.arc(x + rnd() * CELL, y + rnd() * CELL, 6 + rnd() * 10, 0, Math.PI * 2); c.fill(); }
      }
      break;
    case 6: // Suburbs: asphalt shingles / concrete tiles
      if (v === 0) tiles(c, x, y, 28, 18, '#dedad3'); else tiles(c, x, y, 48, 28, '#d6d2ca');
      break;
    default: // Airfield: hangar sheeting / membrane with walkways
      if (v === 0) corrugated(c, x, y, 24);
      else { rect(c, '#e9e7e1', x + 112, y, 32, CELL); rect(c, '#e9e7e1', x, y + 112, CELL, 32); unit(c, x + 30, y + 30, 50, 40, false); }
  }
}

let atlas: THREE.CanvasTexture | null = null;
let maskAtlas: THREE.CanvasTexture | null = null;

/** The shared equipment-mask atlas, same layout as the roof atlas; black where there is no mask. */
export function roofMaskAtlas(): THREE.CanvasTexture {
  if (maskAtlas) return maskAtlas;
  const cv = document.createElement('canvas');
  cv.width = ROOF_VARIANTS * CELL; cv.height = ROWS * CELL;
  const c = cv.getContext('2d')!;
  const draw = () => {
    for (let r = 0; r < ROWS; r++) for (let k = 0; k < ROOF_VARIANTS; k++) {
      const png = texImage(`roof-${NAMES[r]}-${k ? 'b' : 'a'}-mask`);
      if (png) c.drawImage(png, k * CELL, r * CELL, CELL, CELL); else rect(c, '#000', k * CELL, r * CELL, CELL, CELL);
    }
  };
  draw();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.NoColorSpace; // linear data, not colour
  t.generateMipmaps = false; // same filtering as the albedo atlas
  t.minFilter = THREE.LinearFilter;
  onTexArt(() => { draw(); t.needsUpdate = true; });
  maskAtlas = t;
  return t;
}

/** The shared roof atlas (built once, redrawn when codex's PNGs arrive). */
export function roofAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const cv = document.createElement('canvas');
  cv.width = ROOF_VARIANTS * CELL; cv.height = ROWS * CELL;
  const c = cv.getContext('2d', { willReadFrequently: true })!;
  const draw = () => { for (let r = 0; r < ROWS; r++) for (let k = 0; k < ROOF_VARIANTS; k++) drawCell(c, r, k); };
  draw();
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  // Cells repeat with fract() in the shader, so mip levels would bleed across cell edges.
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  onTexArt(() => { draw(); t.needsUpdate = true; });
  atlas = t;
  return t;
}

/**
 * Shader patch for the untextured building shapes: up-facing faces of roof parts (aRoof.x >= 0:
 * district row, aRoof.y: variant) wear the roof atlas, tiled every TILE metres in the part's own
 * plane, so a long roof repeats the design instead of stretching it. Everything else is unchanged.
 */
export function roofShader(sh: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }) {
  sh.uniforms.uRoofAtlas = { value: roofAtlas() };
  sh.uniforms.uRoofMask = { value: roofMaskAtlas() };
  sh.uniforms.uEquipTint = { value: new THREE.Color(EQUIP_TINT) }; // Color() converts to linear
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec2 aRoof;\nvarying vec2 vRoofUv;\nvarying vec3 vRoofCell;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        float up = step(0.35, normal.y) * step(0.0, aRoof.x);
        vRoofUv = position.xz * sc.xz / ${TILE.toFixed(1)};
        vRoofCell = vec3(aRoof, up);
      }`);
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform sampler2D uRoofAtlas;\nuniform sampler2D uRoofMask;\nuniform vec3 uEquipTint;\nvarying vec2 vRoofUv;\nvarying vec3 vRoofCell;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      if (vRoofCell.z > 0.5) {
        vec2 f = 0.004 + 0.992 * fract(vRoofUv);
        vec2 uv = vec2((vRoofCell.y + f.x) / ${ROOF_VARIANTS.toFixed(1)}, (${(ROWS - 1).toFixed(1)} - vRoofCell.x + f.y) / ${ROWS.toFixed(1)});
        // diffuseColor holds the roof's tint here (once); equipment swaps it for uEquipTint.
        float m = texture2D(uRoofMask, uv).r;
        diffuseColor.rgb = texture2D(uRoofAtlas, uv).rgb * mix(diffuseColor.rgb, uEquipTint, m);
      }`);
}
