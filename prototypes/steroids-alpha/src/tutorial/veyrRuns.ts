import type { ShipInput, ShipState } from '../../sim/ship';
import { canDash, dashMeter } from '../../sim/ship';
import { TUNE } from '../../sim/tune';
import { angleDelta, wrapDelta } from '../../sim/wrap';

// Behaviour belongs to the local Survival director, never to the multiplayer bot brain.
export const flights = ['Dart', 'Fan', 'Hook', 'Lance', 'Sickle'] as const;
export type Flight = typeof flights[number] | 'Prime' | 'Hive';
const hz = TUNE.net.tickHz;
const plans = {
  // Seconds from lock. One trigger per round, with a quiet stretch before the turn.
  Dart:  { shots: [.16, .36, .56], exit: .32, turn: .61 },
  Fan:   { shots: [.18, .38, .58], exit: .44, turn: 1.25 },
  Hook:  { shots: [.14, .34, .78, .98], exit: -.41, turn: 1.16 },
  Lance: { shots:[.5,.72], exit:-.8, turn:.8 },
  Sickle:{ shots:[.2,.49,.78,1.07], exit:.8, turn:1.22 },
  Hive: { shots:[.25,.55,.85,1.45,1.75,2.05], exit:-.6, turn:2.3 },
  Prime: { shots: [.13, .33, .53, .92, 1.12, 1.32], exit: .36, turn: 1.38 },
};

export class VeyrRun {
  private phase: 'align' | 'pass' | 'bank' = 'align';
  private age = 0;
  private lane = 0;
  private shot = 0;
  private passTicks = 0;
  private bankAngle = 0;
  private side: number;

  constructor(readonly kind: Flight, id: number) {
    this.side = id % 2 ? 1 : -1;
  }

  private resting = false;
  step(b: ShipState, pilot: ShipState): ShipInput {
    // Boost drains the dash meter (owner, 19 December 2026): on an empty meter the bot lets go of
    // thrust until it is back to half, as a pilot would, instead of holding it and never refilling.
    const meter = dashMeter(b,TUNE);
    if (meter <= 0) this.resting = true; else if (meter >= .5) this.resting = false;
    const input: ShipInput = {seq:0, turn:0, aim:b.heading, thrust:this.resting ? 0 : 1, fire:false,
      dash:false, missile:false, mine:false, warp:false};
    if (b.arrival) return input;
    const plan = plans[this.kind];
    if (this.phase === 'bank') {
      // A fixed turn, always silent. Never flip the turn direction to chase a dodge.
      input.aim = this.bankAngle;
      if (Math.abs(angleDelta(input.aim,b.heading)) < .09 || ++this.age >= 1.5*hz) {
        this.phase = 'align';
        this.side *= -1;
        this.age = 0;
      }
      return input;
    }
    if (this.phase === 'align') {
      const x = wrapDelta(pilot.x,b.x,TUNE.world.width);
      const y = wrapDelta(pilot.y,b.y,TUNE.world.height);
      const distance = Math.hypot(x,y);
      const travel = pilot.travelHeading ?? pilot.heading;
      const lead = Math.min(.48,distance/TUNE.weapon.bulletSpeed)*pilot.speed*.65;
      const bearing = Math.atan2(y+Math.sin(travel)*lead,x+Math.cos(travel)*lead);
      input.aim = bearing;
      // If the pilot crosses behind during the turn, fly clear instead of orbiting them.
      const closing = TUNE.ship.maxSpeed-pilot.speed*Math.cos(travel-bearing);
      // A distant chase is just a reposition. Boost down the lane without firing.
      if (distance > 680 && closing < 160 && Math.abs(angleDelta(bearing,b.heading)) < .16 && canDash(b,TUNE))
        input.dash = true;
      if (b.dashTime>0 || b.dashCharge>0 || input.dash) return input;
      this.age = distance < 360 ? this.age + 1 : 0;
      if (distance < 175 || this.age > 1.5*hz) {
        this.lane = b.heading;
        this.shot = plan.shots.length;
        this.passTicks = Math.round(.95*hz);
      } else {
        if (distance > 680 || Math.abs(angleDelta(bearing,b.heading)) > .28) return input;
        this.lane = bearing;
        this.shot = 0;
        this.passTicks = Math.round(hz*Math.max(plan.turn+.23,distance/Math.max(TUNE.ship.maxSpeed,closing)+.51));
      }
      this.phase = 'pass';
      this.age = 0;
    }

    // No pilot coordinates below this point. The attack stays readable even after a dash.
    const t = this.age++ / hz;
    let offset = 0;
    if (this.kind === 'Fan') offset = Math.max(-.27,Math.min(.27,(t-.38)*1.25));
    if (this.kind === 'Hook') offset = .31*Math.cos(Math.PI*(t-.24)/.64);
    if (this.kind === 'Sickle') offset = .46-.8*t;
    if (this.kind === 'Hive') offset = .32*Math.cos((t-.25)*Math.PI/.9);
    if (this.kind === 'Prime') offset = .25*Math.sin((t-.33)*Math.PI/.79*2);
    // Peel away after the last shot, exposing the flank.
    if (t >= plan.turn) offset = plan.exit;
    input.aim = this.lane + this.side*offset;
    if (this.shot < plan.shots.length && t >= plan.shots[this.shot]) {
      if (b.fireCd <= 1 && !b.overheated && t < plan.turn) {
        input.fire = true;
        this.shot++;
      }
    }
    if (this.age >= this.passTicks) {
      this.phase = 'bank';
      this.bankAngle = input.aim + this.side*1.94;
      this.age = 0;
    }
    return input;
  }
}
