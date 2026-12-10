// Basic tutorial (owner, 10 Dec 2026): a guided practice ground on the offline map. No bots and no
// infantry waves; still enemy vehicles appear as targets. Each step says what to do on this device
// and moves on by itself once it is done. It never blocks play: the player can drive, shoot or skip
// at any time.
import { inYard, type GameMap } from '../sim/map';
import { TUNE } from '../sim/tune';
import type { WorldEvent } from '../sim/world';
import type { LocalGame } from './localGame';
import type { GameState, VVehicle } from './view';

type Step = 'drive' | 'tap' | 'aim' | 'alt' | 'ability' | 'capture' | 'done';
const STEPS: Step[] = ['drive', 'tap', 'aim', 'alt', 'ability', 'capture', 'done'];

export interface TutorialPrompt { step: number; total: number; title: string; text: string; done: boolean }

export class Tutorial {
  private i = 0;
  /** The current practice target's player id (0 none) and whether it was destroyed. */
  private target = 0;
  private targetDown = false;
  /** Shots aimed by hand during the aim step. */
  private manual = 0;
  private altAt = -1;
  private point = -1;

  constructor(private readonly game: LocalGame) {}

  get step(): Step { return STEPS[this.i]; }
  get finished(): boolean { return this.step === 'done'; }

  /** A shot aimed by hand (a dragged fire button, or a mouse click on desktop). */
  noteManual() { if (this.step === 'aim') this.manual++; }

  onEvent(e: WorldEvent) {
    if (e.k === 'kill' && this.target && e.victim === this.target) this.targetDown = true;
    if (e.k === 'point' && this.step === 'capture' && e.id === this.point && e.owner === 1) this.next();
  }

  /** Called each frame with your vehicle (undefined while respawning). */
  update(st: GameState, me: VVehicle | undefined, map: GameMap | null) {
    if (!me || this.finished) return;
    switch (this.step) {
      case 'drive':
        if (!inYard(me.side, me.x, map?.w ?? 0)) this.next(me, map);
        break;
      case 'tap':
        if (this.targetDown) this.next(me, map);
        break;
      case 'aim':
        if (this.targetDown) {
          // Destroyed without a hand-aimed shot: a fresh target, so the step teaches what it says.
          if (this.manual > 0) this.next(me, map);
          else this.spawnTarget(me, 'apc', 0.7);
        }
        break;
      case 'alt':
        if (this.altAt < 0) this.altAt = st.me.ammo[1];
        else if (st.me.ammo[1] < this.altAt - 0.5) this.next(me, map);
        else this.altAt = Math.max(this.altAt, st.me.ammo[1]);
        break;
      case 'ability':
        if (st.me.abilityLeft > 0 || st.me.abilityCd > 0) this.next(me, map);
        break;
      case 'capture':
        // Already ours (taken some other way): pick the next one.
        if (this.point >= 0 && st.points[this.point]?.owner === 1) this.pickPoint(st, me, map);
        break;
    }
  }

  private next(me?: VVehicle, map?: GameMap | null) {
    if (this.target) { this.game.removeTarget(this.target); this.target = 0; }
    this.i = Math.min(STEPS.length - 1, this.i + 1);
    if (!me) return;
    if (this.step === 'tap') this.spawnTarget(me, 'tank', 0);
    if (this.step === 'aim') this.spawnTarget(me, 'apc', 0.7);
    if (this.step === 'capture') this.pickPoint(null, me, map ?? null);
  }

  /** A still enemy vehicle 28 m ahead of you (turned by `turn` radians), easy to finish. */
  private spawnTarget(me: VVehicle, type: 'tank' | 'apc', turn: number) {
    if (this.target) this.game.removeTarget(this.target);
    const a = me.heading + turn, d = 28;
    const x = me.x + Math.cos(a) * d, y = me.y + Math.sin(a) * d;
    this.target = this.game.addTarget(type, x, y, a + Math.PI, TUNE.vehicles[type].hp * 0.35);
    this.targetDown = false;
  }

  /** The nearest point you do not hold. */
  private pickPoint(st: GameState | null, me: VVehicle, map: GameMap | null) {
    if (!map) return;
    let best = -1, bd = Infinity;
    map.points.forEach((p, i) => {
      if (st && st.points[i]?.owner === 1) return;
      const d = Math.hypot(p.x - me.x, p.y - me.y);
      if (d < bd) { bd = d; best = i; }
    });
    this.point = best;
    if (best < 0) this.i = STEPS.indexOf('done');
  }

  prompt(touch: boolean, map: GameMap | null): TutorialPrompt {
    const n = STEPS.length - 1;
    const p = (title: string, text: string): TutorialPrompt => ({ step: Math.min(this.i + 1, n), total: n, title, text, done: this.finished });
    const pt = this.point >= 0 ? map?.points[this.point]?.name ?? '' : '';
    switch (this.step) {
      case 'drive': return p('Drive', touch ? 'Drag your left thumb to drive out of your home yard.' : 'Drive with WASD or the arrow keys, out of your home yard.');
      case 'tap': return p('Shoot', touch ? 'Tap the big fire button: it shoots the red-outlined target. Destroy the tank.' : 'Aim at the tank with the mouse and left click (or Space) to fire. Destroy it.');
      case 'aim': return p('Aim by hand', touch ? 'Press the fire button and drag to aim, then let go to fire. Destroy the APC.' : 'Point the mouse at the APC and click to fire. Destroy it.');
      case 'alt': return p('Alternate weapon', touch ? 'Use the orange button: tap it, or drag it to aim.' : 'Right click (or Q) fires your alternate weapon.');
      case 'ability': return p('Commander ability', touch ? 'Tap the round commander button for your ability.' : 'Press E (or Shift) for your commander\'s ability.');
      case 'capture': return p('Capture a point', `Drive onto point ${pt} and stay inside its ring until it turns blue.`);
      default: return p('Training complete', 'You know the basics. Play Conquest, or go back to the menu.');
    }
  }
}
