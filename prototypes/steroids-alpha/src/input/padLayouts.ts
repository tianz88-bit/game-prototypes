// Gamepad layouts in flight. Owner, 19 December 2026 (player feedback): two layouts, Directional by
// default (the left stick points the ship, like the phone stick) and Tank (the stick turns and
// throttles), picked in Settings > Controls (menu or the in-flight menu). Racing and Twin-stick were
// dropped; saves that chose them fly Directional. Pure mapping, so node tests can check it.

export type PadLayout = 'direct' | 'tank';
export const PAD_LAYOUTS: readonly PadLayout[] = ['direct', 'tank'];
export const DEFAULT_PAD_LAYOUT: PadLayout = 'direct';

export function padLayoutOf(v: unknown): PadLayout {
  return v === 'tank' ? 'tank' : DEFAULT_PAD_LAYOUT;
}

/** What a layout's buttons are called, for prompts, key hints and lessons. */
export interface PadNames {
  name: string;
  steer: string;
  faster: string;
  brake: string;
  fire: string;
  missile: string;
  dash: string;
  mine: string;
  warp: string;
  /** One line for Settings: how this layout flies. */
  summary: string;
}

export const PAD_NAMES: Record<PadLayout, PadNames> = {
  direct: { name: 'DIRECTIONAL', steer: 'L-STICK', faster: 'LT', brake: 'LB', fire: 'RT', missile: 'RB', dash: 'A', mine: 'B', warp: 'Y', summary: 'Push the left stick the way you want to fly, like the phone stick. LT boost, LB docks on a pad. RT fire, RB missile.' },
  tank: { name: 'TANK', steer: 'L-STICK ◀▶', faster: 'L-STICK ▲', brake: 'L-STICK ▼', fire: 'RT', missile: 'RB', dash: 'A', mine: 'B', warp: 'Y', summary: 'Left stick: left and right turn, up speeds up, down docks on a pad. RT fire, RB missile.' },
};

/** One frame of the gamepad, already deadzoned by the caller where noted. */
export interface PadFrame {
  /** Raw left and right stick axes, -1..1 (y down). */
  lx: number;
  ly: number;
  rx: number;
  ry: number;
  /** Trigger values 0..1 and held buttons. */
  lt: number;
  rt: number;
  lb: boolean;
  rb: boolean;
  x: boolean;
}

export interface PadFlight {
  turn: number;
  aim: number;
  thrust: number;
  fire: boolean;
  missile: boolean;
}

/** Deadzone one axis and rescale what is left to 0..1. */
function axis(v: number, dead: number): number {
  const a = Math.abs(v);
  return a < dead ? 0 : (Math.sign(v) * (a - dead)) / (1 - dead);
}

/** Deadzone a stick radially; returns its direction and how far it is pushed (0..1). */
function stick(x: number, y: number, dead: number): { x: number; y: number; m: number } {
  const m = Math.min(1, Math.hypot(x, y));
  if (m < dead) return { x: 0, y: 0, m: 0 };
  const k = (m - dead) / (1 - dead) / m;
  return { x: x * k, y: y * k, m: m * k };
}

/** The move and weapon intent for one frame of flight in the chosen layout. */
export function padFlight(layout: PadLayout, f: PadFrame, dead: number, triggerThreshold: number): PadFlight {
  const fire = f.rt > triggerThreshold;
  const clamp = (v: number): number => Math.max(-1, Math.min(1, v));
  if (layout === 'tank') {
    // Craft-relative: the stick's sideways part turns, its forward part is the throttle.
    return { turn: axis(f.lx, dead), aim: NaN, thrust: clamp(axis(-f.ly, dead)), fire, missile: f.rb || f.x || f.lt > triggerThreshold };
  }
  // Directional: the ship turns to face where the left stick points; LT boosts, LB brakes (docking).
  const l = stick(f.lx, f.ly, dead);
  return { turn: 0, aim: l.m > 0 ? Math.atan2(l.y, l.x) : NaN, thrust: (f.lt > triggerThreshold ? 1 : 0) - (f.lb ? 1 : 0), fire, missile: f.rb || f.x };
}
