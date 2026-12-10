// Own-vehicle prediction for the online war. The client moves its own vehicle at once with the
// same sim code the server runs (World.moveVehicle against a local copy of the map), one command
// per client tick. Each snapshot carries the last command the server applied (ack) and the
// vehicle's exact state after it: the predictor resets to that state and replays the commands the
// server has not applied yet. Any difference left (other vehicles pushing, a collapse, a ram) is
// blended out over a few frames rather than snapped.
import { World, wrapAngle, type PlayerInput, type Vehicle } from '../../sim/world';
import { loadoutStats } from '../../sim/commanders';
import type { SnapshotMsg } from '../../sim/protocol';
import { TUNE } from '../../sim/tune';
import type { MapReset } from '../view';

type Own = NonNullable<SnapshotMsg['me']['own']>;
type Pose = { x: number; y: number; heading: number; turret: number };

export class Predictor {
  private world: World | null = null;
  private v: Vehicle | null = null;
  private cmds: { seq: number; input: PlayerInput }[] = [];
  private seq = 0;
  /** Pose before and after the latest client tick, for drawing between ticks. */
  private prev: Pose | null = null;
  /** What was drawn minus what is predicted, after a correction; decays to zero. */
  private err = { x: 0, y: 0, heading: 0, turret: 0 };

  /** A new map (round start or join): a local world to collide against. */
  reset(r: MapReset) {
    this.world = new World(1, r.campaign, TUNE.net.tickHz, r.arena >= 0 ? 'tdm' : 'conquest', r.arena);
    r.dir.forEach((d, i) => { if (d >= 0) this.world!.mirrorCollapse(i, d); });
    this.v = null;
  }

  collapse(id: number, dir: number) {
    this.world?.mirrorCollapse(id, dir);
  }

  /** One client tick: number the command, move the own vehicle with it, and return the seq. */
  step(input: PlayerInput): number {
    const seq = ++this.seq;
    this.cmds.push({ seq, input });
    if (this.cmds.length > 120) this.cmds.shift();
    if (this.world && this.v) {
      this.prev = pose(this.v);
      this.world.moveVehicle(this.v, input, 1 / TUNE.net.tickHz);
      this.world.takeEvents();
    }
    return seq;
  }

  /** A snapshot arrived: take the server's state at `ack` and replay the newer commands. */
  reconcile(me: SnapshotMsg['me'], info: SnapshotMsg['vehicles'][number] | undefined, alpha: number) {
    this.cmds = this.cmds.filter((c) => c.seq > me.ack);
    if (!this.world || !me.own || !info || info.id !== me.vehicle) { this.v = null; return; }
    const drawn = this.v && this.v.id === info.id ? this.draw(alpha) : null;
    const v = this.v && this.v.id === info.id ? this.v : this.make(info);
    v.abilityLeft = info.active ? 1 : 0;
    set(v, me.own);
    const dt = 1 / TUNE.net.tickHz;
    this.prev = pose(v);
    for (const c of this.cmds) { this.prev = pose(v); this.world.moveVehicle(v, c.input, dt); }
    this.world.takeEvents();
    this.v = v;
    if (drawn) {
      const now = this.draw(alpha);
      this.err.x += drawn.x - now.x; this.err.y += drawn.y - now.y;
      this.err.heading = wrapAngle(this.err.heading + drawn.heading - now.heading);
      this.err.turret = wrapAngle(this.err.turret + drawn.turret - now.turret);
      // A big jump (respawn, swap, a shove) is not worth smoothing.
      if (Math.hypot(this.err.x, this.err.y) > 6) this.err = { x: 0, y: 0, heading: 0, turret: 0 };
    } else this.err = { x: 0, y: 0, heading: 0, turret: 0 };
  }

  /** The own vehicle's pose to draw: `alpha` (0..1) of the way through the current client tick. */
  draw(alpha: number): Pose & { id: number } {
    const v = this.v!, a = this.prev ?? pose(v), k = Math.max(0, Math.min(1, alpha));
    return {
      id: v.id,
      x: a.x + (v.x - a.x) * k + this.err.x,
      y: a.y + (v.y - a.y) * k + this.err.y,
      heading: a.heading + wrapAngle(v.heading - a.heading) * k + this.err.heading,
      turret: a.turret + wrapAngle(v.turret - a.turret) * k + this.err.turret,
    };
  }

  /** Decay the correction blend (about 0.1 s). */
  decay(dt: number) {
    const k = Math.exp(-dt * TUNE.net.predictBlend);
    this.err.x *= k; this.err.y *= k; this.err.heading *= k; this.err.turret *= k;
  }

  get active(): boolean { return !!this.v; }

  private make(info: SnapshotMsg['vehicles'][number]): Vehicle {
    // Only the fields movement reads; weapons and health stay with the server.
    return { id: info.id, side: info.side, type: info.type, player: info.player, x: 0, y: 0, vx: 0, vy: 0, speed: 0, heading: 0, turret: 0,
      hp: 1, maxHp: 1, perk: info.perk, skin: info.skin, cmd: info.cmd, st: loadoutStats(info.type, info.perk, info.cmd),
      abilityCd: 0, abilityLeft: 0, rammed: [], alt: 0, squadId: 0, combatAt: 0 } as unknown as Vehicle;
  }
}

function pose(v: Pose): Pose { return { x: v.x, y: v.y, heading: v.heading, turret: v.turret }; }
function set(v: Vehicle, o: Own) { v.x = o.x; v.y = o.y; v.heading = o.heading; v.turret = o.turret; v.speed = o.speed; v.vx = o.vx; v.vy = o.vy; }
