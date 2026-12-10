// Vehicle bots. They fill every empty driver seat so the war is always full, and they drive
// through the same PlayerInput a human sends: pick a point to fight for, follow the flow field
// there (helis fly straight), and shoot the best target their weapon can hurt.
import { baseOf, type Side } from './map';
import { TUNE, VEHICLE_TYPES, pipDamage, unaimed, type Slot, type VehicleType, type WeaponStats } from './tune';
import { frontPoint, type Player, type PlayerInput, type Vehicle, type World } from './world';

export interface Brain {
  goal: number;
  think: number;
  target: number;
  stuck: number;
  reverse: number;
  orbit: number;
  turn: number;
  /** 0 front (nearest point to take), 1 raider (an enemy point behind the front), 2 defender. */
  role: number;
}

export function newBrain(): Brain {
  return { goal: -1, think: 0, target: 0, stuck: 0, reverse: 0, orbit: 1, turn: 0, role: -1 };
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

/** Where a bot fights. Front bots take the nearest point they do not hold. Raiders go past a
 *  contested point to an enemy-held one, so the front does not jam on one flag. Defenders return to
 *  a held point under attack. Each weighs a little randomness so they spread out. */
function chooseGoal(w: World, v: Vehicle, role: number): number {
  const points = w.map.points;
  const dist = (i: number) => w.nav.dist(v.type === 'heli' ? 'air' : 'veh', i, v.x, v.y);
  const pick = (ok: (i: number) => boolean): number => {
    let best = -1, bd = Infinity;
    for (let i = 0; i < points.length; i++) {
      if (!ok(i)) continue;
      const score = dist(i) * (0.8 + w.rng() * 0.5);
      if (score < bd) { bd = score; best = i; }
    }
    return best;
  };
  // TDM: no points to win, so hunt. Front bots and raiders head for the point nearest an enemy
  // vehicle (raiders pick one further off); defenders hold the middle point.
  if (w.mode === 'tdm') {
    if (role === 2) return Math.floor(points.length / 2);
    const foes = [...w.vehicles.values()].filter((o) => o.side !== v.side);
    if (!foes.length) return Math.floor(points.length / 2);
    const prey = foes[role === 1 ? Math.floor(w.rng() * foes.length) : 0];
    let near = foes[0], nd = Infinity;
    if (role !== 1) for (const o of foes) { const d = Math.hypot(o.x - v.x, o.y - v.y); if (d < nd) { nd = d; near = o; } }
    const t = role === 1 ? prey : near;
    let best = 0, bd = Infinity;
    for (let i = 0; i < points.length; i++) { const d = Math.hypot(points[i].x - t.x, points[i].y - t.y); if (d < bd) { bd = d; best = i; } }
    return best;
  }
  const ps = w.points;
  let goal = -1;
  if (role === 2) goal = pick((i) => ps[i].owner === v.side && (ps[i].contested || w.underAttack(i, v.side)));
  if (role === 1 && goal < 0) goal = pick((i) => ps[i].owner !== 0 && ps[i].owner !== v.side && !ps[i].contested);
  if (goal < 0) goal = pick((i) => ps[i].owner !== v.side || ps[i].contested);
  return goal >= 0 ? goal : frontPoint(w, v.side);
}

/** Bot roles by seat (0 front, 1 raider, 2 defender). */
const ROLE_ORDER = [0, 1, 0, 2, 1, 0, 1, 2];

const vsOf = (target: Vehicle | 'creep') => (target === 'creep' ? 'vsCreep' : target.type === 'heli' ? 'vsAir' : 'vsGround');

export function botInput(w: World, p: Player, v: Vehicle, b: Brain): PlayerInput {
  const dt = w.dt;
  const main = v.wpn[0], range = main.range;
  if (b.role < 0) {
    // Roles by seat on the bot's own side, so even a small side has all three: front, raider,
    // front, defender, then raider, front, raider, defender.
    let k = 0;
    for (const o of w.players.values()) if (o.bot && o.side === p.side && o.id < p.id) k++;
    b.role = ROLE_ORDER[k % ROLE_ORDER.length];
  }
  if (--b.think <= 0 || b.goal < 0) {
    b.think = Math.round(w.hz * (1.5 + w.rng()));
    b.goal = chooseGoal(w, v, b.role);
    if (w.rng() < 0.25) b.orbit = -b.orbit;
  }
  // Target and weapon: the enemy one of its loaded weapons hurts most per pip, weighed by distance.
  // Mines are not aimed: they are dropped below.
  // Mines, smoke and squad drops are not aimed: they are used below.
  const slots: Slot[] = v.ws[1].ammo >= 1 && !unaimed(v.wpn[1]) ? [0, 1] : [0];
  let tx = NaN, ty = NaN, tvx = 0, tvy = 0, bestScore = 0, tDist = Infinity, slot = 0 as Slot;
  const consider = (o: Vehicle | 'creep', x: number, y: number, vx: number, vy: number) => {
    const d = Math.hypot(x - v.x, y - v.y);
    for (const i of slots) {
      const W: WeaponStats = v.wpn[i];
      if (d > W.range * TUNE.bots.engageMult) continue;
      const score = (pipDamage(W, vsOf(o)) * (o === 'creep' ? 1 : 2)) / (1 + d / 20);
      if (score > bestScore) { bestScore = score; tx = x; ty = y; tvx = vx; tvy = vy; tDist = d; slot = i; }
    }
  };
  for (const o of w.vehicles.values()) if (o.side !== v.side) consider(o, o.x, o.y, o.vx, o.vy);
  for (const c of w.creeps.values()) if (c.side !== v.side) consider('creep', c.x, c.y, 0, 0);
  const hasTarget = !Number.isNaN(tx);

  // Movement toward the goal point.
  const pt = w.map.points[b.goal] ?? baseOf(v.side, w.map.w);
  const toPt = Math.hypot(pt.x - v.x, pt.y - v.y);
  let mx = 0, my = 0;
  if (v.type === 'heli') {
    if (hasTarget && tDist < range * 0.75) {
      // Strafe around the target at a stand-off distance.
      const ax = (tx - v.x) / tDist, ay = (ty - v.y) / tDist;
      const pull = tDist < range * 0.45 ? -0.6 : 0.2;
      mx = -ay * b.orbit + ax * pull;
      my = ax * b.orbit + ay * pull;
    } else if (toPt > 8) {
      // Round towers taller than the flight height (the air flow field), else straight there.
      const d = w.nav.dir('air', b.goal, v.x, v.y);
      if (d) { mx = d.x; my = d.y; } else { mx = (pt.x - v.x) / toPt; my = (pt.y - v.y) / toPt; }
    } else { const a = (w.tick / w.hz) * 0.4 + p.id; mx = Math.cos(a) * 0.4; my = Math.sin(a) * 0.4; }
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
    if (hasTarget && v.type === 'tank' && tDist < range * 0.6) { mx *= 0.35; my *= 0.35; }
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
  let ax = pt.x, ay = pt.y, fire = false, alt = false;
  if (hasTarget) {
    const lead = tDist / Math.max(1, v.wpn[slot].shotSpeed);
    const j = TUNE.bots.aimJitter * tDist;
    ax = tx + tvx * lead + (w.rng() - 0.5) * j;
    ay = ty + tvy * lead + (w.rng() - 0.5) * j;
    fire = slot === 0;
    alt = slot === 1;
  } else {
    const h = Math.hypot(mx, my) > 0.1 ? Math.atan2(my, mx) : v.heading;
    ax = v.x + Math.cos(h) * 20; ay = v.y + Math.sin(h) * 20;
  }
  // Mine layers drop mines when an enemy ground vehicle comes close, or now and then on a point they hold.
  const W1 = v.wpn[1];
  if (unaimed(W1) && v.ws[1].ammo >= 1) {
    let near = false;
    for (const o of w.vehicles.values()) if (o.side !== v.side && o.type !== 'heli' && Math.hypot(o.x - v.x, o.y - v.y) < 30) { near = true; break; }
    // Smoke when hurt with an enemy close; a squad when near a point; mines as before.
    if (W1.smoke) alt = (near || hasTarget) && v.hp < v.maxHp * 0.6;
    else if (W1.squad) alt = toPt < TUNE.capture.radius * 2.5;
    else if (near || (toPt < TUNE.capture.radius && w.rng() < 0.01)) alt = true;
  }
  return { mx, my, ax, ay, fire, alt };
}
