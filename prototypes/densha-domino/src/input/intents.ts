import type Phaser from 'phaser';
import { IntentBus, bindKeys } from 'dig-kit';
import type { Dir } from '../game/types';

export type Intent =
  | { type: 'tap'; x: number; y: number }
  | { type: 'swipe'; x: number; y: number; dx: number; dy: number }
  | { type: 'drag'; x: number; y: number; dx: number; dy: number }
  | { type: 'dragEnd' }
  | { type: 'press'; x: number; y: number }
  | { type: 'tapTrain'; train: number }
  | { type: 'run'; train: number; dir: Dir }
  | { type: 'restart' }
  | { type: 'next' }
  | { type: 'levels' }
  | { type: 'select'; level: number }
  | { type: 'arrow'; dc: number; dr: number }
  | { type: 'confirm' };

export { IntentBus };

/** Keyboard device binding: arrows move a cursor (or pick a direction), Space taps the train under it. */
export function bindKeyboard(scene: Phaser.Scene, bus: IntentBus<Intent>): void {
  bindKeys<Intent>(scene, bus, {
    LEFT: { type: 'arrow', dc: -1, dr: 0 },
    RIGHT: { type: 'arrow', dc: 1, dr: 0 },
    UP: { type: 'arrow', dc: 0, dr: -1 },
    DOWN: { type: 'arrow', dc: 0, dr: 1 },
    SPACE: { type: 'confirm' },
    ENTER: { type: 'confirm' },
    R: { type: 'restart' },
    L: { type: 'levels' },
  });
}

/**
 * Pointer/touch device binding. A press and release in place is a tap at that
 * point; a drag past the threshold is a swipe from where it started. While the
 * finger is down, 'drag' reports the offset so the scene can preview the swipe;
 * dragging past the threshold and back before release cancels (no tap, no swipe).
 */
export function bindPointer(scene: Phaser.Scene, bus: IntentBus<Intent>, threshold: () => number): void {
  let down: { x: number; y: number } | null = null;
  let far = 0;
  scene.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
    // A press that lands on a button belongs to the button, not to the board: without
    // this, tapping "Next level" would also tap whatever train sits under the button.
    down = over.length > 0 ? null : scene.cameras.main.getWorldPoint(p.x, p.y);
    far = 0;
    if (down) bus.emit({ type: 'press', x: down.x, y: down.y });
  });
  scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
    if (!down || !p.isDown) return;
    const w = scene.cameras.main.getWorldPoint(p.x, p.y);
    const dx = w.x - down.x, dy = w.y - down.y;
    far = Math.max(far, Math.abs(dx), Math.abs(dy));
    bus.emit({ type: 'drag', x: down.x, y: down.y, dx, dy });
  });
  // A release outside the canvas (a desktop drag that leaves the window) still ends the swipe.
  const release = (p: Phaser.Input.Pointer) => {
    if (!down) return;
    const w = scene.cameras.main.getWorldPoint(p.x, p.y);
    const dx = w.x - down.x;
    const dy = w.y - down.y;
    const d = down;
    down = null;
    bus.emit({ type: 'dragEnd' });
    const dist = Math.max(Math.abs(dx), Math.abs(dy));
    if (dist >= threshold()) bus.emit({ type: 'swipe', x: d.x, y: d.y, dx, dy });
    else if (far < threshold()) bus.emit({ type: 'tap', x: w.x, y: w.y });
  };
  scene.input.on('pointerup', release);
  scene.input.on('pointerupoutside', release);
}
