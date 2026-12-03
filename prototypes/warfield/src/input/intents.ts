// Intent layer. Devices write intents; game code only reads `intents` (and drains `choices`), never
// a key, mouse or touch directly.
//   move      vector in screen space (x right, y down), length 0..1
//   aimScreen pointer aim in CSS px (mouse), or null
//   aimDir    stick aim direction (screen space), or null
//   primary   fire held
//   choose    vehicle picked for the next spawn (0 Tank, 1 APC, 2 Heli, 3 AA)
//   pause     reserved (no pause in a live war)
// PC: WASD / arrows move, mouse aims, click (or Space) fires, 1-4 choose.
// Touch: left half is a floating move stick; right half is a floating aim stick that fires while
// pushed past the dead zone. Taps on HUD buttons go to `hitTest` first.

export interface Intents {
  move: { x: number; y: number };
  aimScreen: { x: number; y: number } | null;
  aimDir: { x: number; y: number } | null;
  primary: boolean;
  touch: boolean;
}

export interface Stick { id: number; ox: number; oy: number; x: number; y: number }

export const intents: Intents = { move: { x: 0, y: 0 }, aimScreen: null, aimDir: null, primary: false, touch: false };
export const sticks: { move: Stick | null; aim: Stick | null } = { move: null, aim: null };
const choiceQueue: number[] = [];

export function drainChoices(): number[] {
  return choiceQueue.splice(0, choiceQueue.length);
}

const keys = new Set<string>();
let mouseFire = false;
let keyFire = false;
/** Stick radius in CSS px. */
export const STICK_R = 56;

function updateKeyMove() {
  if (sticks.move) return;
  let x = 0, y = 0;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) x -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) x += 1;
  if (keys.has('KeyW') || keys.has('ArrowUp')) y -= 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) y += 1;
  const l = Math.hypot(x, y) || 1;
  intents.move = { x: x / l, y: y / l };
}

function updateFire() {
  const stickFire = !!sticks.aim && Math.hypot(sticks.aim.x - sticks.aim.ox, sticks.aim.y - sticks.aim.oy) > STICK_R * 0.35;
  intents.primary = mouseFire || keyFire || stickFire;
}

export function bindDevices(el: HTMLElement, hitTest: (x: number, y: number) => number | null) {
  window.addEventListener('keydown', (e) => {
    if (/^Digit[1-4]$/.test(e.code)) { choiceQueue.push(Number(e.code.slice(5)) - 1); return; }
    if (e.code === 'Space') { keyFire = true; updateFire(); e.preventDefault(); return; }
    keys.add(e.code);
    updateKeyMove();
    if (e.code.startsWith('Arrow')) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') { keyFire = false; updateFire(); return; }
    keys.delete(e.code);
    updateKeyMove();
  });
  window.addEventListener('blur', () => {
    keys.clear(); mouseFire = keyFire = false; sticks.move = sticks.aim = null;
    intents.aimDir = null; updateKeyMove(); updateFire();
  });

  const local = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width };
  };
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => {
    const p = local(e);
    const hit = hitTest(p.x, p.y);
    if (hit !== null) { choiceQueue.push(hit); e.preventDefault(); return; }
    if (e.pointerType === 'mouse') {
      intents.touch = false;
      intents.aimScreen = { x: p.x, y: p.y };
      if (e.button === 0) mouseFire = true;
    } else {
      intents.touch = true;
      const s: Stick = { id: e.pointerId, ox: p.x, oy: p.y, x: p.x, y: p.y };
      if (p.x < p.w / 2) { if (!sticks.move) sticks.move = s; }
      else if (!sticks.aim) sticks.aim = s;
    }
    el.setPointerCapture?.(e.pointerId);
    updateFire();
    e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => {
    const p = local(e);
    if (e.pointerType === 'mouse') { intents.aimScreen = { x: p.x, y: p.y }; return; }
    for (const which of ['move', 'aim'] as const) {
      const s = sticks[which];
      if (!s || s.id !== e.pointerId) continue;
      s.x = p.x; s.y = p.y;
      let dx = s.x - s.ox, dy = s.y - s.oy;
      const d = Math.hypot(dx, dy);
      // The stick base follows a finger dragged past the rim.
      if (d > STICK_R) { s.ox = s.x - (dx / d) * STICK_R; s.oy = s.y - (dy / d) * STICK_R; dx = s.x - s.ox; dy = s.y - s.oy; }
      const m = Math.min(1, d / STICK_R);
      const len = Math.hypot(dx, dy) || 1;
      if (which === 'move') intents.move = m < 0.15 ? { x: 0, y: 0 } : { x: (dx / len) * m, y: (dy / len) * m };
      else if (m > 0.2) intents.aimDir = { x: dx / len, y: dy / len };
    }
    updateFire();
  });
  const end = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') { if (e.button === 0) mouseFire = false; updateFire(); return; }
    if (sticks.move?.id === e.pointerId) { sticks.move = null; intents.move = { x: 0, y: 0 }; updateKeyMove(); }
    if (sticks.aim?.id === e.pointerId) sticks.aim = null;
    updateFire();
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
