// Team shapes, so ownership never rests on colour alone: Cobalt is a square, Crimson a circle and
// neutral a diamond. Used by the HUD's point badges, the minimap and the badges over the points.
import type { Side } from '../../sim/map';

/** Trace (begin a new path for) the owner's shape at (x, y) with size `r` (the circle's radius). */
export function shapePath(c: CanvasRenderingContext2D, owner: Side | 0, x: number, y: number, r: number) {
  c.beginPath();
  if (owner === 2) { c.arc(x, y, r, 0, Math.PI * 2); return; }
  if (owner === 1) {
    // Square of about the circle's visual weight, with slightly rounded corners.
    const h = r * 0.9, k = r * 0.22;
    c.moveTo(x - h + k, y - h);
    c.arcTo(x + h, y - h, x + h, y + h, k);
    c.arcTo(x + h, y + h, x - h, y + h, k);
    c.arcTo(x - h, y + h, x - h, y - h, k);
    c.arcTo(x - h, y - h, x + h, y - h, k);
    c.closePath();
    return;
  }
  const d = r * 1.2;
  c.moveTo(x, y - d); c.lineTo(x + d, y); c.lineTo(x, y + d); c.lineTo(x - d, y);
  c.closePath();
}
