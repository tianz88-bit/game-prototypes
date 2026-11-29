// A ship blowing up: a white flash, an orange fireball, two expanding shock rings, a spray of hot
// rectangular sparks and some slower dark debris. Lives in world units around the blast point, so it is drawn
// through the planet projection like everything else. Pure: no Phaser.

export interface Spark {
  hot: boolean;
  /** Offset from the blast centre, world units. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  angle: number;
  spin: number;
  life: number;
  colour: number;
}

export class Explosion {
  age = 0;
  readonly sparks: Spark[] = [];
  readonly life: number;

  constructor(
    readonly x: number,
    readonly y: number,
    random: () => number = Math.random,
    readonly scale=1,
    readonly capital=false,
  ) {
    this.life = capital ? 1.65 : 1.15;
    for (let i = 0; i < (capital ? 90 : 62); i++) {
      const a = random() * Math.PI * 2;
      const hot = i < (capital ? 66 : 46);
      const speed = (hot ? 120 + random() * 260 : 50 + random() * 110) * (0.6 + random() * 0.6);
      const q = random();
      this.sparks.push({
        hot,
        x: Math.cos(a) * 6,
        y: Math.sin(a) * 6,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        w: hot ? 5 + random() * 7 : 8 + random() * 12,
        h: hot ? 10 + random() * 18 : 6 + random() * 10,
        angle: a,
        spin: (random() - 0.5) * (hot ? 2 : 10),
        life: hot ? 0.34 + random() * (capital ? .64 : .46) : this.life * (.74 + random() * .26),
        colour: hot ? (q < 0.3 ? 0xfff6d8 : q < 0.7 ? 0xffb347 : 0xff6a2b) : q < 0.5 ? 0x3d3a45 : 0x5a5363,
      });
      const spark=this.sparks[this.sparks.length-1];spark.x*=scale;spark.y*=scale;spark.vx*=scale;spark.vy*=scale;spark.w*=scale;spark.h*=scale;
    }
  }

  get done(): boolean {
    return this.age >= this.life;
  }

  update(dt: number): void {
    this.age += dt;
    const drag = Math.exp(-dt * 2.2);
    for (const s of this.sparks) {
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= drag;
      s.vy *= drag;
      s.angle += s.spin * dt;
    }
  }
}
