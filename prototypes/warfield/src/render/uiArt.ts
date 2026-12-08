// Codex's UI sprite set (2026-12-06 delivery): 87 PNGs at 2x, fetched from R2 with the rest of
// Warfield's art (warfield_assets.zip, loose/ui-<name>.png) and never committed. An art-free
// checkout, or any single missing file, falls back to the code-drawn HUD: every draw helper here
// returns false when its sprite is not loaded, and the caller then draws the old shapes.
//
// Sizes and 9-slice insets come from codex's ui-manifest.json (logical pixels). Team-tinted
// sprites are white and take their colour at draw time.
import * as THREE from 'three';

type Insets = [number, number, number, number]; // left, top, right, bottom
interface Spec { w: number; h: number; inset: Insets; tint: boolean }

const S = (w: number, h: number, i = 0, tint = false): Spec => ({ w, h, inset: [i, i, i, i], tint });

/** Logical size, insets and tint mode per sprite (from ui-manifest.json). */
export const UI_SPEC = {
  'tickets-left': S(180, 10, 3), 'tickets-right': S(180, 10, 3), 'tickets-fill': S(176, 6, 0, true),
  'objective-square': S(30, 30, 0, true), 'objective-circle': S(30, 30, 0, true), 'objective-diamond': S(30, 30, 0, true),
  'capture-progress': S(34, 34, 0, true), 'district-plate': S(210, 22, 4),
  'health-frame': S(150, 8, 3), 'health-fill': S(146, 4, 0, true), 'health-trail': S(146, 4),
  'weapon-row': S(180, 18, 4), 'ammo-full': S(14, 9), 'ammo-refilling': S(14, 9), 'ammo-empty': S(14, 9),
  'class-tank': S(24, 24, 0, true), 'class-apc': S(24, 24, 0, true), 'class-heli': S(24, 24, 0, true), 'class-aa': S(24, 24, 0, true),
  'vehicle-select-normal': S(58, 24, 4), 'vehicle-select-selected': S(58, 24, 4), 'vehicle-select-pressed': S(58, 24, 4),
  'menu-normal': S(36, 36, 4), 'menu-pressed': S(36, 36, 4),
  'ability-socket': S(68, 68), 'ability-cooldown': S(68, 68), 'ability-ready': S(74, 74), 'ability-active': S(74, 74),
  'alt-normal': S(72, 72), 'alt-held': S(72, 72), 'alt-empty': S(72, 72),
  'stick-base': S(112, 112), 'stick-knob': S(44, 44), 'aim-dead-zone': S(38, 38),
  'minimap-frame': S(200, 120, 6), 'map-own': S(12, 12), 'map-friendly': S(8, 8, 0, true), 'map-enemy': S(8, 8, 0, true),
  'map-point-square': S(8, 8, 0, true), 'map-point-circle': S(8, 8, 0, true), 'map-point-diamond': S(8, 8, 0, true),
  'feed-line': S(260, 16, 3), toast: S(220, 30, 4), 'toast-big': S(280, 44, 8), 'battle-banner': S(320, 58, 8),
  'damage-vignette': S(180, 180), 'warfield-logo': S(280, 60), 'title-logo': S(320, 120),
  'pause-panel': S(270, 310, 10), 'pause-row-normal': S(218, 34, 6), 'pause-row-hover': S(218, 34, 6), 'pause-row-selected': S(218, 34, 6),
  'deploy-normal': S(104, 76, 6), 'deploy-selected': S(104, 76, 6), 'deploy-locked': S(104, 76, 6),
  'loadout-normal': S(110, 56, 6), 'loadout-selected': S(110, 56, 6), 'loadout-locked': S(110, 56, 6),
  'respawn-frame': S(160, 8, 3), 'respawn-fill': S(156, 4), lock: S(24, 24, 0, true),
  'commander-card': S(96, 94, 6),
  'portrait-blitz': S(64, 64), 'portrait-wrench': S(64, 64), 'portrait-lifeline': S(64, 64), 'portrait-ghost': S(64, 64),
  'portrait-flak': S(64, 64), 'portrait-breaker': S(64, 64), 'portrait-rush': S(64, 64), 'portrait-ace': S(64, 64),
  'xp-frame': S(160, 8, 3), 'xp-fill': S(156, 4), 'level-badge': S(28, 28),
  'territory-tile': S(20, 11, 0, true), 'player-ring': S(64, 64),
  'unit-health-frame': S(36, 6, 2), 'unit-health-fill': S(32, 2, 0, true),
  'building-damage-frame': S(36, 6, 2), 'building-damage-fill': S(32, 2, 0, true),
  'point-floor': S(96, 96, 0, true), 'point-flag': S(24, 32, 0, true),
  'aim-line-normal': S(72, 6), 'fire-arc-normal': S(72, 72), 'aim-line-locked': S(72, 6), 'fire-arc-locked': S(72, 72),
  'tank-splash': S(64, 64), 'kill-marker': S(24, 24, 0, true), 'rear-hit-marker': S(24, 24, 0, true),
} satisfies Record<string, Spec>;

export type UiName = keyof typeof UI_SPEC;

/** Codex's team tints (the HUD keeps its own SIDE_COL for live text). */
export const UI_TINT = { player: '#FFE14D', neutral: '#929da5', self: '#A6F03A' };
/* `self`: lime, marks your own vehicle everywhere (outline, health, minimap dot; owner, 6 Dec 2026). */

const images = new Map<UiName, HTMLImageElement>();
const tinted = new Map<string, HTMLCanvasElement>();
const listeners: (() => void)[] = [];
let started = false;

/** Runs `changed` each time a sprite arrives (the HUD redraws, the 3D scene swaps textures). */
export function onUiArt(changed: () => void) { listeners.push(changed); }

/** Starts loading the sprites listed in the packed art manifest (once). */
export function loadUiArt() {
  if (started) return;
  started = true;
  fetch('assets/manifest.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : []))
    .then((list: { path: string; hash?: string }[]) => {
      for (const e of Array.isArray(list) ? list : []) {
        const m = /^loose\/ui-([a-z-]+)\.png$/.exec(e.path);
        if (!m || !(m[1] in UI_SPEC)) continue;
        const name = m[1] as UiName;
        const img = new Image();
        img.onload = () => { images.set(name, img); for (const f of listeners) f(); };
        img.src = `assets/${e.path}${e.hash ? `?v=${e.hash.slice(0, 10)}` : ''}`;
      }
    })
    .catch(() => { /* no art: the code-drawn HUD stays */ });
}

/** True when the sprite has loaded. */
export const hasUi = (n: UiName) => images.has(n);

/** How many sprites are loaded (the debug panel and tests read it). */
export const uiArtCount = () => images.size;

function source(n: UiName, tint?: string): CanvasImageSource | null {
  const img = images.get(n);
  if (!img) return null;
  if (!tint || !UI_SPEC[n].tint) return img;
  const key = `${n}|${tint}`;
  let c = tinted.get(key);
  if (!c) {
    c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d')!;
    // Multiply the white sprite by the tint, keeping its alpha and shading.
    g.drawImage(img, 0, 0);
    g.globalCompositeOperation = 'multiply';
    g.fillStyle = tint;
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(img, 0, 0);
    tinted.set(key, c);
  }
  return c;
}

/** Draws a sprite stretched to (x, y, w, h); w and h default to its logical size. */
export function sprite(c: CanvasRenderingContext2D, n: UiName, x: number, y: number, w?: number, h?: number, tint?: string): boolean {
  const s = source(n, tint);
  if (!s) return false;
  c.drawImage(s, x, y, w ?? UI_SPEC[n].w, h ?? UI_SPEC[n].h);
  return true;
}

/** Draws a sprite centred on (x, y) at `scale` times its logical size. */
export function spriteAt(c: CanvasRenderingContext2D, n: UiName, x: number, y: number, scale = 1, tint?: string): boolean {
  const w = UI_SPEC[n].w * scale, h = UI_SPEC[n].h * scale;
  return sprite(c, n, x - w / 2, y - h / 2, w, h, tint);
}

/** Draws a 9-slice panel: the corners keep their size, the edges and centre stretch. */
export function nine(c: CanvasRenderingContext2D, n: UiName, x: number, y: number, w: number, h: number, tint?: string): boolean {
  const s = source(n, tint);
  if (!s) return false;
  const spec = UI_SPEC[n];
  const [l, t, r, b] = spec.inset;
  if (!l && !t && !r && !b) { c.drawImage(s, x, y, w, h); return true; }
  const img = images.get(n)!;
  const k = img.naturalWidth / spec.w; // source pixels per logical pixel (2 for this set)
  const sw = img.naturalWidth, sh = img.naturalHeight;
  // Shrink the insets if the target is smaller than the corners.
  const f = Math.min(1, w / (l + r), h / (t + b));
  const L = l * f, T = t * f, R = r * f, B = b * f;
  const xs = [0, l * k, sw - r * k, sw], ys = [0, t * k, sh - b * k, sh];
  const xd = [x, x + L, x + w - R, x + w], yd = [y, y + T, y + h - B, y + h];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
    const sW = xs[i + 1] - xs[i], sH = ys[j + 1] - ys[j], dW = xd[i + 1] - xd[i], dH = yd[j + 1] - yd[j];
    if (sW > 0 && sH > 0 && dW > 0 && dH > 0) c.drawImage(s, xs[i], ys[j], sW, sH, xd[i], yd[j], dW, dH);
  }
  return true;
}

/** Draws the left `frac` of a fill sprite into (x, y, w, h), or the right part when `fromRight`. */
export function fill(c: CanvasRenderingContext2D, n: UiName, x: number, y: number, w: number, h: number, frac: number, tint?: string, fromRight = false): boolean {
  const s = source(n, tint);
  if (!s) return false;
  const f = Math.max(0, Math.min(1, frac));
  if (f <= 0) return true;
  const img = images.get(n)!;
  const sw = img.naturalWidth * f;
  if (fromRight) c.drawImage(s, img.naturalWidth - sw, 0, sw, img.naturalHeight, x + w * (1 - f), y, w * f, h);
  else c.drawImage(s, 0, 0, sw, img.naturalHeight, x, y, w * f, h);
  return true;
}

/** Draws a sprite masked to a clockwise sweep of `frac` from 12 o'clock (cooldown and capture rings). */
export function sweep(c: CanvasRenderingContext2D, n: UiName, x: number, y: number, scale: number, frac: number, tint?: string): boolean {
  if (!hasUi(n)) return false;
  const f = Math.max(0, Math.min(1, frac));
  if (f <= 0) return true;
  const r = (Math.max(UI_SPEC[n].w, UI_SPEC[n].h) * scale) / 2 + 2;
  c.save();
  c.beginPath();
  c.moveTo(x, y);
  c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + f * Math.PI * 2);
  c.closePath();
  c.clip();
  spriteAt(c, n, x, y, scale, tint);
  c.restore();
  return true;
}

/** The loaded image itself (for GPU textures such as the touch sticks). */
export const uiImage = (n: UiName) => images.get(n) ?? null;

const textures = new Map<UiName, THREE.Texture>();
/** A GPU texture of the sprite once loaded (shared; callers must not dispose it). */
export function uiTexture(n: UiName): THREE.Texture | null {
  let t = textures.get(n);
  if (t) return t;
  const img = images.get(n);
  if (!img) return null;
  t = new THREE.Texture(img);
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  textures.set(n, t);
  return t;
}
