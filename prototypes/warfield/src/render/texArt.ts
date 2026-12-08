// Codex's surface textures (sheets 64-72, 8 Dec 2026): 512 px tiling PNGs fetched from R2 with the
// rest of Warfield's art (warfield_assets.zip, loose/tex-<name>.png) and never committed. Until a
// file is there, every surface keeps its code-drawn look: callers ask texImage() and fall back
// when it returns null, and onTexArt() tells them to swap textures in once a file arrives.

const images = new Map<string, HTMLImageElement>();
const listeners: (() => void)[] = [];
let started = false;

/** Runs `changed` each time a texture arrives. */
export function onTexArt(changed: () => void) { listeners.push(changed); }

/** Starts loading the textures listed in the packed art manifest (once). */
export function loadTexArt() {
  if (started) return;
  started = true;
  fetch('assets/manifest.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : []))
    .then((list: { path: string; hash?: string }[]) => {
      for (const e of Array.isArray(list) ? list : []) {
        const m = /^loose\/tex-([a-z-]+)\.png$/.exec(e.path);
        if (!m) continue;
        const img = new Image();
        img.onload = () => { images.set(m[1], img); for (const f of listeners) f(); };
        img.src = `assets/${e.path}${e.hash ? `?v=${e.hash.slice(0, 10)}` : ''}`;
      }
    })
    .catch(() => { /* no art: code-drawn surfaces stay */ });
}

/** A loaded texture by name (without the tex- prefix), or null. */
export const texImage = (name: string): HTMLImageElement | null => images.get(name) ?? null;

/** How many textures are loaded (tests read it). */
export const texArtCount = () => images.size;
