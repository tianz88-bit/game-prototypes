// Vehicle bots. They fill every empty driver seat so the war is always full, and they drive
// through the same PlayerInput a human sends: pick a point to fight for, follow the flow field
// there (helis fly straight), and shoot the best target their weapon can hurt.
import { BASES, type Side } from './map';
import { TUNE, VEHICLE_TYPES, stats, type VehicleType } from './tune';
import { frontPoint, type Player, type PlayerInput, type Vehicle, type World } from './world';

export interface Brain {
  goal: number;
  think: number;
  target: number;
  stuck: number;
  reverse: number;
  orbit: number;
  turn: number;
}

export function newBrain(): Brain {
  return { goal: -1, think: 0, target: 0, stuck: 0, reverse: 0, orbit: 1, turn: 0 };
}

/** Target mix of a side's vehicles, before countering what the enemy fields. */
const MIX: Record<VehicleType, number> = { tank: 0.36, apc: 0.3, heli: 0.16, aa: 0.18 };

/** Pick the vehicle a bot respawns in: fill the mix, and answer the enemy's helis with AA. */
export function pickVehicle(w: World, side: Side): VehicleType {
  const own: Record<VehicleType, number> = { tank: 0, apc: 0, heli: 0, aa: 0 };
  const foe: Record<VehicleType, number> = { tank: 0, apc: 0, heli: 0, aa: 0 };
  for (const v of w.vehicles.values()) (v.side === side ? own : foe)[v.type]++;
  const n = TUNE.bots.vehiclesPerSide;
  const want: Record<VehicleType, number> = {
    tank: MIX.tank * n, apc: MIX.apc * n, heli: MIX.heli * n,
    aa: Math.max(MIX.aa * n * 0.6, foe.heli * 0.8),
  };
  // More helis when the enemy fields many tanks and little AA.
  if (foe.tank > foe.aa * 2) want.heli += 1;
  let best: VehicleType = 'tank', bs = -Infinity;
  for (const t of VEHICLE_TYPES) {
    const s = want[t] - own[t] + w.rng() * 0.8;
    if (s > bs) { bs = s; best = t; }
  }
  return best;
}

function chooseGoal(w: World, v: Vehicle): number {
  let best = -1, bd = Infinity;
  const layer = 'veh';
  const points = w.map.points;
  for (let i = 0; i < points.length; i++) {
    const ps = w.points[i];
    if (ps.owner === v.side && !ps.contested) continue;
    const d = v.type === 'heli' ? Math.hypot(points[i].x - v.x, points[i].y - v.y) / 4 : w.nav.dist(layer, i, v.x, v.y);
    // Spread out: bots weigh a little randomness so they do not all pick the same point.
    const score = d * (0.8 + w.rng() * 0.5);
    if (score < bd) { bd = score; best = i; }
  }
  return best >= 0 ? best : frontPoint(w, v.side);
}

function canHurt(type: VehicleType, target: Vehicle | 'creep'): number {
  const c = TUNE.counters[type];
  if (target === 'creep') return c.creep;
  return target.type === 'heli' ? c.air : c.ground;
}

export function botInput(w: World, p: Player, v: Vehicle, b: Brain): PlayerInput {
  const st = stats(v.type);
  const dt = w.dt;
  if (--b.think <= 0 || b.goal < 0) {
    b.think = Math.round(TUNE.net.tickHz * (1.5 + w.rng()));
    b.goal = chooseGoal(w, v);
    if (w.rng() < 0.25) b.orbit = -b.orbit;
  }
  // Target: the enemy this weapon hurts most, weighed by distance.
  const reach = st.range * TUNE.bots.engageMult;
  let tx = NaN, ty = NaN, tvx = 0, tvy = 0, bestScore = 0, tDist = Infinity;
  for (const o of w.vehicles.values()) {
    if (o.side === v.side) continue;
    const m = canHurt(v.type, o);
    if (m <= 0) continue;
    const d = Math.hypot(o.x - v.x, o.y - v.y);
    if (d > reach) continue;
    const score = (m * 2) / (1 + d / 20);
    if (score > bestScore) { bestScore = score; tx = o.x; ty = o.y; tvx = o.vx; tvy = o.vy; tDist = d; }
  }
  const cm = canHurt(v.type, 'creep');
  if (cm > 0) {
    for (const c of w.creeps.values()) {
      if (c.side === v.side) continue;
      const d = Math.hypot(c.x - v.x, c.y - v.y);
      if (d > reach) continue;
      const score = cm / (1 + d / 20);
      if (score > bestScore) { bestScore = score; tx = c.x; ty = c.y; tvx = 0; tvy = 0; tDist = d; }
    }
  }
  const hasTarget = !Number.isNaN(tx);

  // Movement toward the goal point.
  const pt = w.map.points[b.goal] ?? BASES[v.side];
  const toPt = Math.hypot(pt.x - v.x, pt.y - v.y);
  let mx = 0, my = 0;
  if (v.type === 'heli') {
    if (hasTarget && tDist < st.range * 0.75) {
      // Strafe around the target at a stand-off distance.
      const ax = (tx - v.x) / tDist, ay = (ty - v.y) / tDist;
      const pull = tDist < st.range * 0.45 ? -0.6 : 0.2;
      mx = -ay * b.orbit + ax * pull;
      my = ax * b.orbit + ay * pull;
    } else if (toPt > 8) {
      mx = (pt.x - v.x) / toPt; my = (pt.y - v.y) / toPt;
    } else { mx = Math.cos(w.tick * 0.02 + p.id) * 0.4; my = Math.sin(w.tick * 0.02 + p.id) * 0.4; }
  } else {
    const hold = toPt < TUNE.capture.radius * 0.6;
    if (!hold) {
      const d = w.nav.dir('veh', b.goal, v.x, v.y);
      if (d) { mx = d.x; my = d.y; }
    } else {
      // Circle slowly on the point so the capture zone stays covered.
      const a = Math.atan2(v.y - pt.y, v.x - pt.x) + b.orbit * 0.6;
      mx = (pt.x + Math.cos(a) * 6 - v.x) * 0.15; my = (pt.y + Math.sin(a) * 6 - v.y) * 0.15;
    }
    if (hasTarget && v.type === 'tank' && tDist < st.range * 0.6) { mx *= 0.35; my *= 0.35; }
    // Unstick: wanting to move but not moving -> reverse and turn for a moment.
    const wants = Math.hypot(mx, my) > 0.3;
    if (wants && Math.abs(v.speed) < 1) b.stuck += dt; else b.stuck = Math.max(0, b.stuck - dt);
    if (b.stuck > TUNE.bots.stuckSec) { b.reverse = 1.1; b.stuck = 0; b.turn = w.rng() < 0.5 ? -1 : 1; }
    if (b.reverse > 0) {
      b.reverse -= dt;
      const back = v.heading + Math.PI + b.turn * 0.6;
      mx = Math.cos(back); my = Math.sin(back);
    }
  }

  // Aim with lead and a little jitter.
  let ax = pt.x, ay = pt.y, fire = false;
  if (hasTarget) {
    const lead = tDist / st.shotSpeed;
    const j = TUNE.bots.aimJitter * tDist;
    ax = tx + tvx * lead + (w.rng() - 0.5) * j;
    ay = ty + tvy * lead + (w.rng() - 0.5) * j;
    fire = true;
  } else {
    const h = Math.hypot(mx, my) > 0.1 ? Math.atan2(my, mx) : v.heading;
    ax = v.x + Math.cos(h) * 20; ay = v.y + Math.sin(h) * 20;
  }
  return { mx, my, ax, ay, fire };
}
