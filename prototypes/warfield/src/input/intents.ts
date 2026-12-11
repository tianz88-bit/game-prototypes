// Intent layer. Devices write intents; game code only reads `intents` (and drains `choices`), never
// a key, mouse or touch directly.
//   move      vector in screen space (x right, y down), length 0..1
//   aimScreen pointer aim in CSS px (mouse), or null
//   aimDir    stick aim direction (screen space) while an aim stick is dragged, or null
//   aimMag    how far that stick is pushed, 0..1 (aimed weapons throw that share of their range)
//   aimSlot   which weapon the dragged stick aims: 0 main, 1 alternate
//   primary   main weapon held (mouse / Space)
//   altHeld   alternate weapon held (right mouse / Q)
//   actions   UI actions, drained once per frame: 'choose:0'..'choose:3' (vehicle for the next
//             spawn: Tank, APC, Heli, AA), 'menu' (the pause intent: opens or closes the menu; the
//             live war never pauses), 'loadout', 'lo:tab|perk|skin:i', 'commander', 'cmd:i',
//             'ability' (the secondary intent: the commander ability), 'sound', 'quality', 'help', 'close', 'outside' (a tap off
//             an open menu panel), 'fire:0|1' (an aim stick released: fire that weapon where it aimed),
//             'tap:0|1' (an aim stick tapped: fire that weapon at the nearest target, infantry first)
// PC: WASD / arrows move, mouse aims, left click (or Space) fires the main weapon, right click or Q
// the alternate, E / Shift ability, 1-4 choose, Esc or P menu, M sound, L loadout, C commander.
// Touch (Mobile Legends style, owner 9 Dec 2026): the left half is a floating move stick. The fire
// button (HUD hit 'firestick') starts an aim stick for the main weapon and the alt button
// ('altstick') one for the alternate; empty ground on the right does nothing. A press that never
// leaves the centre fires at the auto target when released (a tap, however long); a drag aims by
// hand and fires on release; dragging out and back into the centre cancels. The aim stick's base
// stays where the thumb landed (pushing past the rim only holds full throw), so the aim does not
// drift. Taps on HUD buttons go to `hitTest` first.
import { TUNE } from '../../sim/tune';

export interface Intents {
  move: { x: number; y: number };
  aimScreen: { x: number; y: number } | null;
  aimDir: { x: number; y: number } | null;
  aimMag: number;
  aimSlot: 0 | 1;
  primary: boolean;
  altHeld: boolean;
  touch: boolean;
}

/** A touch stick; `far`: it has left the dead zone (an aim, not a tap); `at`: when it was pressed (event time, so a slow frame between press and release does not turn a tap into a hold). */
export interface Stick { id: number; ox: number; oy: number; x: number; y: number; far: boolean; at: number }

export const intents: Intents = { move: { x: 0, y: 0 }, aimScreen: null, aimDir: null, aimMag: 0, aimSlot: 0, primary: false, altHeld: false,
  // Touch screens start in touch mode, so the phone controls (the alternate weapon button) are there
  // before the first touch rather than appearing after it.
  touch: typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches };
export const sticks: { move: Stick | null; aim: Stick | null; alt: Stick | null } = { move: null, aim: null, alt: null };
/** Inside this share of the stick radius (TUNE.aim.deadZone) a release never fires an aim. */
const dead = () => TUNE.aim.deadZone;
const actionQueue: string[] = [];
/** Called on any key or pointer press (audio can only start from a user gesture). */
let onGesture: () => void = () => {};

/** While a room-code entry is on screen, letter keys type (key:A..Z, key:del, room:join) instead of driving. */
let typing = false;
export function setTyping(on: boolean) {
  if (on && !typing) { keys.clear(); updateKeyMove(); }
  typing = on;
}

export function drainActions(): string[] {
  return actionQueue.splice(0, actionQueue.length);
}

const keys = new Set<string>();
let mouseFire = false;
let keyFire = false;
let mouseAlt = false;
let keyAlt = false;
/** Stick radius in CSS px. */
export const STICK_R = 56;
/** Aim stick radius in CSS px (TUNE.aim.stickPx): a full aim takes less drag than a full drive, so
 *  the fire button's drag stays clear of the screen edge (owner, 11 Dec 2026). */
export const aimR = () => TUNE.aim.stickPx;
export const stickR = (which: 'move' | 'aim' | 'alt') => (which === 'move' ? STICK_R : aimR());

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
  intents.primary = mouseFire || keyFire;
  intents.altHeld = mouseAlt || keyAlt;
}

export function bindDevices(el: HTMLElement, hitTest: (x: number, y: number) => string | null, gesture: () => void) {
  onGesture = gesture;
  window.addEventListener('keydown', (e) => {
    onGesture();
    if (typing) {
      if (/^Key[A-Z]$/.test(e.code)) { actionQueue.push(`key:${e.code.slice(3)}`); return; }
      if (e.code === 'Backspace') { actionQueue.push('key:del'); e.preventDefault(); return; }
      if (e.code === 'Enter') { if (!e.repeat) actionQueue.push('room:join'); return; }
      if (e.code === 'Escape') { if (!e.repeat) actionQueue.push('start:back'); e.preventDefault(); return; }
      return;
    }
    if (/^Digit[1-4]$/.test(e.code)) { actionQueue.push(`choose:${Number(e.code.slice(5)) - 1}`); return; }
    if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) actionQueue.push('menu'); e.preventDefault(); return; }
    if (e.code === 'KeyM') { if (!e.repeat) actionQueue.push('sound'); return; }
    if (e.code === 'KeyL') { if (!e.repeat) actionQueue.push('loadout'); return; }
    if (e.code === 'KeyC') { if (!e.repeat) actionQueue.push('commander'); return; }
    // Secondary intent: the commander ability.
    if (e.code === 'KeyE' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') { if (!e.repeat) actionQueue.push('ability'); return; }
    if (e.code === 'Space') { keyFire = true; updateFire(); e.preventDefault(); return; }
    if (e.code === 'KeyQ') { keyAlt = true; updateFire(); return; }
    keys.add(e.code);
    updateKeyMove();
    if (e.code.startsWith('Arrow')) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space') { keyFire = false; updateFire(); return; }
    if (e.code === 'KeyQ') { keyAlt = false; updateFire(); return; }
    keys.delete(e.code);
    updateKeyMove();
  });
  window.addEventListener('blur', () => {
    keys.clear(); mouseFire = keyFire = mouseAlt = keyAlt = false; sticks.move = sticks.aim = sticks.alt = null;
    intents.aimDir = null; updateKeyMove(); updateFire();
  });

  const local = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width };
  };
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('pointerdown', (e) => {
    onGesture();
    const p = local(e);
    const hit = hitTest(p.x, p.y);
    const s: Stick = { id: e.pointerId, ox: p.x, oy: p.y, x: p.x, y: p.y, far: false, at: e.timeStamp };
    if ((hit === 'altstick' || hit === 'firestick') && e.pointerType !== 'mouse') {
      intents.touch = true;
      if (hit === 'altstick' && !sticks.alt) sticks.alt = s;
      if (hit === 'firestick' && !sticks.aim) sticks.aim = s;
      el.setPointerCapture?.(e.pointerId);
      e.preventDefault();
      return;
    }
    if (hit !== null && hit !== 'altstick' && hit !== 'firestick') { actionQueue.push(hit); e.preventDefault(); return; }
    if (e.pointerType === 'mouse') {
      intents.touch = false;
      intents.aimScreen = { x: p.x, y: p.y };
      if (e.button === 0) mouseFire = true;
      if (e.button === 2) mouseAlt = true;
    } else {
      intents.touch = true;
      // The left half is the move stick; the main weapon fires from its button (owner, 9 Dec 2026).
      if (p.x < p.w / 2) { if (!sticks.move) sticks.move = s; }
      else { e.preventDefault(); return; }
    }
    el.setPointerCapture?.(e.pointerId);
    updateFire();
    e.preventDefault();
  });
  el.addEventListener('pointermove', (e) => {
    const p = local(e);
    if (e.pointerType === 'mouse') { intents.aimScreen = { x: p.x, y: p.y }; return; }
    for (const which of ['move', 'aim', 'alt'] as const) {
      const s = sticks[which];
      if (!s || s.id !== e.pointerId) continue;
      s.x = p.x; s.y = p.y;
      let dx = s.x - s.ox, dy = s.y - s.oy;
      const d = Math.hypot(dx, dy);
      // The move stick's base follows a finger dragged past the rim; aim sticks stay put.
      if (which === 'move' && d > STICK_R) { s.ox = s.x - (dx / d) * STICK_R; s.oy = s.y - (dy / d) * STICK_R; dx = s.x - s.ox; dy = s.y - s.oy; }
      const m = Math.min(1, d / stickR(which));
      const len = Math.hypot(dx, dy) || 1;
      if (which === 'move') { intents.move = m < 0.15 ? { x: 0, y: 0 } : { x: (dx / len) * m, y: (dy / len) * m }; continue; }
      if (m > dead()) s.far = true;
      if (m <= dead()) { if (s.far) intents.aimDir = null; continue; }
      { intents.aimDir = { x: dx / len, y: dy / len }; intents.aimMag = m; intents.aimSlot = which === 'alt' ? 1 : 0; }
    }
    updateFire();
  });
  const end = (e: PointerEvent) => {
    onGesture();
    if (e.pointerType === 'mouse') { if (e.button === 0) mouseFire = false; if (e.button === 2) mouseAlt = false; updateFire(); return; }
    if (sticks.move?.id === e.pointerId) { sticks.move = null; intents.move = { x: 0, y: 0 }; updateKeyMove(); }
    for (const [which, slot] of [['aim', 0], ['alt', 1]] as const) {
      const st = sticks[which];
      if (st?.id !== e.pointerId) continue;
      sticks[which] = null;
      // Released outside the dead zone: fire where it aims. A quick tap that never left the centre:
      // fire at the nearest target. Any other release in the centre, or a cancelled gesture: no shot.
      if (e.type === 'pointerup') {
        const inside = Math.hypot(st.x - st.ox, st.y - st.oy) <= aimR() * dead();
        if (!inside) actionQueue.push(`fire:${slot}`);
        // Any press that never left the centre is a tap, however long it was held (owner, 9 Dec
        // 2026: Mobile Legends style, a tap always shoots).
        else if (!st.far) actionQueue.push(`tap:${slot}`);
      }
      if (!sticks.aim && !sticks.alt) intents.aimDir = null;
    }
    updateFire();
  };
  el.addEventListener('pointerup', end);
  el.addEventListener('pointercancel', end);
}
