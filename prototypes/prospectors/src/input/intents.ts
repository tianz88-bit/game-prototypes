// The only place that reads the pointer, touches or keys (CLAUDE.md "Input"). Scenes read intents.
//   primary    tap (or Space / Enter): activates the tapped control, or the scene's main action
//   secondary  long press: details on the pressed control
//   move       drag (dy in logical pixels) for scrolling lists; arrow keys step selections
//   pause      Escape / Backspace: back, close a sheet
// Controls register hit zones in logical coordinates; a tap goes to the top-most zone under it.
import { HEIGHT, WIDTH } from '../env';

export type IntentKind = 'primary' | 'secondary' | 'move' | 'pause';

export interface Intent {
  kind: IntentKind;
  /** The control's id, or undefined when nothing was under the pointer (or for keys). */
  target?: string;
  dx?: number;
  dy?: number;
  /** Logical position of the tap. */
  x?: number;
  y?: number;
}

export interface Zone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Registered extends Zone {
  owner: string;
  layer: number;
  order: number;
}

const TAP_SLOP = 12;
const LONG_PRESS_MS = 480;

export class Intents {
  private zones: Registered[] = [];
  private listeners: ((i: Intent) => void)[] = [];
  private canvas: HTMLCanvasElement | null = null;
  private order = 0;
  private down: { x: number; y: number; at: number; lastY: number; moved: boolean; target?: string; timer: ReturnType<typeof setTimeout> | null } | null = null;

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', () => this.cancel());
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => this.onKey(e));
  }

  on(fn: (i: Intent) => void): () => void {
    this.listeners.push(fn);
    return () => (this.listeners = this.listeners.filter((f) => f !== fn));
  }

  /** Registers a control. Higher layers win; within a layer, the latest wins. */
  zone(owner: string, layer: number, z: Zone): void {
    this.zones.push({ ...z, owner, layer, order: this.order++ });
  }

  clear(owner: string): void {
    this.zones = this.zones.filter((z) => z.owner !== owner);
  }

  hasOwner(owner: string): boolean {
    return this.zones.some((z) => z.owner === owner);
  }

  private emit(i: Intent): void {
    for (const fn of [...this.listeners]) fn(i);
  }

  private toLogical(e: PointerEvent): { x: number; y: number } {
    const r = this.canvas!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) * WIDTH) / r.width, y: ((e.clientY - r.top) * HEIGHT) / r.height };
  }

  /** Top-most zone at a logical point. */
  hit(x: number, y: number): string | undefined {
    let best: Registered | undefined;
    for (const z of this.zones) {
      if (x < z.x || y < z.y || x > z.x + z.w || y > z.y + z.h) continue;
      if (!best || z.layer > best.layer || (z.layer === best.layer && z.order > best.order)) best = z;
    }
    return best?.id;
  }

  private onDown(e: PointerEvent): void {
    const p = this.toLogical(e);
    const target = this.hit(p.x, p.y);
    const timer = setTimeout(() => {
      if (this.down && !this.down.moved) {
        this.emit({ kind: 'secondary', target: this.down.target, x: this.down.x, y: this.down.y });
        this.down = null;
      }
    }, LONG_PRESS_MS);
    this.down = { x: p.x, y: p.y, at: performance.now(), lastY: p.y, moved: false, target, timer };
  }

  private onMove(e: PointerEvent): void {
    if (!this.down) return;
    const p = this.toLogical(e);
    if (!this.down.moved && Math.hypot(p.x - this.down.x, p.y - this.down.y) > TAP_SLOP) this.down.moved = true;
    if (this.down.moved) {
      this.emit({ kind: 'move', dx: 0, dy: p.y - this.down.lastY, target: this.down.target });
      this.down.lastY = p.y;
    }
  }

  private onUp(e: PointerEvent): void {
    const d = this.down;
    this.down = null;
    if (!d) return;
    if (d.timer) clearTimeout(d.timer);
    if (d.moved) return;
    const p = this.toLogical(e);
    // A modal registers a full-screen backdrop zone on its layer, so taps never fall through it.
    this.emit({ kind: 'primary', target: this.hit(p.x, p.y) ?? d.target, x: p.x, y: p.y });
  }

  private cancel(): void {
    if (this.down?.timer) clearTimeout(this.down.timer);
    this.down = null;
  }

  private onKey(e: KeyboardEvent): void {
    if (e.repeat) return;
    if (e.key === ' ' || e.key === 'Enter') this.emit({ kind: 'primary', target: 'key:main' });
    else if (e.key === 'Escape' || e.key === 'Backspace') this.emit({ kind: 'pause' });
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') this.emit({ kind: 'move', dx: -1, dy: 0, target: 'key:step' });
    else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') this.emit({ kind: 'move', dx: 1, dy: 0, target: 'key:step' });
    else return;
    e.preventDefault();
  }
}

export const intents = new Intents();
