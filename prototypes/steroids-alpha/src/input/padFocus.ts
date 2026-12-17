// Gamepad cursor snaps between buttons (owner, 17 December 2026: "snap-to, instead of free roam").
// Scenes list what can be pressed (intents.setFocus) each frame; the stick or D-pad moves the cursor to
// the nearest button in that direction, and A presses the one under it. A screen that lists nothing
// keeps the free cursor. Pure geometry, so node tests can check it.

export interface FocusBox { x: number; y: number; w: number; h: number }

/** The button the point is on, else the nearest one (by centre). -1 if there are none. */
export function nearestFocus(boxes: readonly FocusBox[], x: number, y: number): number {
  let best = -1, bestD = Infinity;
  for (const [i, b] of boxes.entries()) {
    if (Math.abs(x - b.x) <= b.w / 2 && Math.abs(y - b.y) <= b.h / 2) return i;
    const d = (x - b.x) ** 2 + (y - b.y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}

/**
 * The next button from `from` in a direction (dx, dy each -1, 0 or 1, one of them 0; y down): the
 * closest one ahead. Distances are between edges, and being out of line counts three times as much
 * as being far ahead, so a row stays a row and a wide button next to a narrow one is still its
 * neighbour. -1 if nothing is that way.
 */
export function stepFocus(boxes: readonly FocusBox[], from: number, dx: number, dy: number): number {
  const a = boxes[from];
  if (!a) return -1;
  const across = dx !== 0;
  let best = -1, bestScore = Infinity;
  for (const [i, b] of boxes.entries()) {
    if (i === from) continue;
    const along = across ? (b.x - a.x) * Math.sign(dx) : (b.y - a.y) * Math.sign(dy);
    if (along <= 0.5) continue;
    const offset = across ? Math.abs(b.y - a.y) : Math.abs(b.x - a.x);
    const gap = Math.max(0, along - (across ? a.w + b.w : a.h + b.h) / 2);
    const outOfLine = Math.max(0, offset - (across ? a.h + b.h : a.w + b.w) / 2);
    const score = gap + outOfLine * 3 + offset * 0.1;
    if (score < bestScore) { bestScore = score; best = i; }
  }
  return best;
}

/** Turns a held direction into steps: one at once, then repeats after a pause (like a key held down). */
export class FocusRepeat {
  private dir = '';
  private next = 0;
  constructor(private readonly delayMs = 380, private readonly repeatMs = 150) {}
  /** dx, dy are -1, 0 or 1; returns true when the cursor should move this frame. */
  tick(dx: number, dy: number, now: number): boolean {
    const dir = dx || dy ? `${dx},${dy}` : '';
    if (!dir) { this.dir = ''; return false; }
    if (dir !== this.dir) { this.dir = dir; this.next = now + this.delayMs; return true; }
    if (now >= this.next) { this.next = now + this.repeatMs; return true; }
    return false;
  }
  reset(): void { this.dir = ''; }
}
