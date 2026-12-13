// Responsive layout. The HUD is designed in a fixed 390 x 844 space (WIDTH x
// HEIGHT) split into three bands: the top panel (enemy), the middle band
// (popups, results, over the arena) and the bottom panel (player). On any
// screen the canvas fills the whole window and the 3D arena fills the canvas;
// the HUD column is scaled to fit, its top band pinned to the top, its bottom
// band pinned to the bottom and its middle band centred in the gap.
//   Tall phones (20:9, 21:9): the extra height goes to the arena.
//   Short or wide screens (16:9, foldable inner screens, landscape): the HUD
//   column is centred and the arena shows around it.
// The pixel buffer is CSS size x a capped devicePixelRatio, so text stays sharp.
// Portrait budget (design rows): enemy status 0-96 (about 11%), arena
// 96-408 (37%), then the player panel: status 408-512, reels 512-668,
// pocket 668-732 and the Execute / Pocket controls 732-844.
export const WIDTH = 390;
export const HEIGHT = 844;
/** Design-space y where the middle band starts and the bottom panel starts. */
export const TOP_END = 96;
export const BOTTOM_START = 408;
const MAX_PIXEL_RATIO = 2;

export interface ViewSize {
  /** Canvas size in CSS pixels (the whole window). */
  cssW: number;
  cssH: number;
  /** CSS pixels per design pixel. */
  scale: number;
  pixelRatio: number;
  /** Left edge of the HUD column, CSS px. */
  offX: number;
  /** CSS px height of the top and bottom HUD bands. */
  topH: number;
  bottomH: number;
  /**
   * Scale and left edge of the bottom (player) band. On short screens it is
   * larger than `scale`, so the buttons, reels and pocket stay big; the
   * arena gap gives up the space.
   */
  bottomScale: number;
  bottomOffX: number;
  /** CSS px top of the middle HUD band (centred in the gap). */
  midTop: number;
  /** The free band between the panels, where the arena is framed (CSS px). */
  bandTop: number;
  bandBottom: number;
}

export function pixelRatio(): number {
  return Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
}

export function fitView(): ViewSize {
  const cssW = window.innerWidth;
  const cssH = window.innerHeight;
  const scale = Math.min(cssW / WIDTH, cssH / HEIGHT);
  const topH = TOP_END * scale;
  // Player panel: as big as the width allows, keeping at least MIN_GAP of
  // the screen height for the arena and at most MAX_BOOST times the base scale.
  const MIN_GAP = 0.24;
  const MAX_BOOST = 1.3;
  const byHeight = (cssH * (1 - MIN_GAP) - topH) / (HEIGHT - BOTTOM_START);
  // Only portrait screens (phones) enlarge the player panel; on wide screens the arena keeps the height.
  const boost = cssW < cssH ? MAX_BOOST : 1;
  const bottomScale = Math.max(scale, Math.min(cssW / WIDTH, byHeight, scale * boost));
  const bottomH = (HEIGHT - BOTTOM_START) * bottomScale;
  const midH = (BOTTOM_START - TOP_END) * scale;
  const gap = cssH - topH - bottomH;
  return {
    cssW, cssH, scale, pixelRatio: pixelRatio(),
    offX: (cssW - WIDTH * scale) / 2,
    topH, bottomH, bottomScale,
    bottomOffX: (cssW - WIDTH * bottomScale) / 2,
    midTop: topH + (gap - midH) / 2,
    bandTop: topH,
    bandBottom: cssH - bottomH,
  };
}

/** CSS px on the canvas -> design coordinates (for taps). */
export function screenToDesign(v: ViewSize, x: number, y: number): { x: number; y: number } {
  const dx = (x - v.offX) / v.scale;
  if (y < v.topH) return { x: dx, y: y / v.scale };
  if (y >= v.cssH - v.bottomH) return { x: (x - v.bottomOffX) / v.bottomScale, y: BOTTOM_START + (y - (v.cssH - v.bottomH)) / v.bottomScale };
  return { x: dx, y: TOP_END + (y - v.midTop) / v.scale };
}

/** CSS px in the arena -> design coordinates of the middle band (for popups). */
export function arenaToDesign(v: ViewSize, x: number, y: number): { x: number; y: number } {
  return { x: (x - v.offX) / v.scale, y: TOP_END + (y - v.midTop) / v.scale };
}

/** CSS px -> design coordinates when the HUD is shown as one fitted image (battle log). */
export function wholeToDesign(v: ViewSize, x: number, y: number): { x: number; y: number } {
  const fit = Math.min(v.cssW / WIDTH, v.cssH / HEIGHT);
  return { x: (x - (v.cssW - WIDTH * fit) / 2) / fit, y: (y - (v.cssH - HEIGHT * fit) / 2) / fit };
}
