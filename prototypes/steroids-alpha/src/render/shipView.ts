import { classicLaser, drawLaserMuzzle } from './laserArt';
// One ship on screen, drawn with the approved Human Nomad rig: twelve parts in fixed Z order with
// the kit's 3% per-layer shading, parent-accumulated facing offsets, engine rattle, canopy lean on turns,
// hover lift and a hard ground shadow cast away from the planet's sun. CombatHud draws the pilot's instruments.
// Guns kick with the kit's recoil curve when they fire. Thruster exhaust comes from the nozzles.
// Per-part control FFD uses the lab relief mesh; the original Images remain the fallback.
import Phaser from 'phaser';
import { depth, layerBrightness, pose, recoilPose, rigAngle } from './shipRig';
import type { RigModule } from './shipRig';
import { PartFFD } from './partFFD';
import { advanceTilt, projectTiltPoint, tiltBasis } from './shipTilt';
import type { FFDControl, TiltBasis } from './shipTilt';
import { paletteTexture, profileFor, shadowKey } from './shipArt';
import type { ShipProfile } from './shipProfiles';
import { chassisStats,shipMotion } from '../../sim/chassis';
import { clientTune } from '../clientTune';
import { TUNE } from '../../sim/tune';
import { PALETTES } from './palette';
import { hoverLightTexture } from './hoverLight';
import { PRISMATIC } from '../../sim/unlocks';
import { ThrusterVFX,exhaustSpeedBand } from './thrusters';
import type { NozzleOrigin, ThrusterInput } from './thrusters';
import { quality } from './quality';
import { energyFxFor } from './energyFx';
import { celFxFor } from './celFx';
import type { BlownPartFlight as BlownPart } from './shipDestruction';

const spectrum = [0xffffff,0x73ffff,0x35ffc0,0xe8ff73,0xffb637,0xff6969,0xff46de,0xb772ff,0x6772ff];
const SHIP_DEPTH = 20;

// Project once onto a unit hemisphere. Every ship draws the same geometry at its
// own radius, so a volley never allocates per-cell paths or reprojects vertices.
function shieldCells() {
  const cells = [];
  const project = (u: number, v: number) => {
    const d = Math.hypot(u, v);
    const k = d ? Math.sin(d * Math.PI / 2) / d : 1;
    return new Phaser.Math.Vector2(u * k, v * k);
  };
  for (let row = -3; row <= 3; row++) {
    for (let col = -3; col <= 3; col++) {
      const u = (col + (row & 1) * .5) * .2 * Math.sqrt(3), v = row * .3;
      if (u*u + v*v > .93**2) continue;
      const pts = [];
      for (let i = 0; i < 6; i++) {
        const a = Math.PI / 6 + i * Math.PI / 3;
        const x = u + Math.cos(a) * .172, y = v + Math.sin(a) * .172;
        if (x*x + y*y >= 1) break;
        pts.push(project(x, y));
      }
      if (pts.length === 6) cells.push({ centre: project(u,v), pts });
    }
  }
  return cells;
}
const facets = shieldCells();

/** Where and how to draw a ship this frame, from the planet projection and lighting. */
export interface ShipPlacement {
  wingman?:boolean;
  x: number;
  y: number;
  /** Screen pixels per world unit at the ship. */
  scale: number;
  /** False when the ship is over the horizon. */
  visible: boolean;
  /** How bright to draw the ship: 1 in daylight, slightly dimmer on the night side. */
  brightness: number;
  /** Screen position of the hard ground shadow, and its strength (0 at night). */
  shadowX: number;
  shadowY: number;
  shadowAlpha: number;
  /**
   * 0 in flight, 1 when docked on a landing pad (owner, 15 November 2026): a landed ship shrinks to
   * its shadow's size and sits on it, and its hover glow fades out.
   */
  landed?: number;
  enginesOff?: boolean;
  /** Orbital arrival/departure: visual height in screen pixels; ground anchors stay fixed. */
  orbitalLift?: number;
  orbitalGroundAlpha?: number;
  opacity?: number;
  destroying?:boolean;
  /**
   * Crash look while destroying: a fixed pitch/bank (degrees, through the part tilt) and the rig parts
   * blown off so far. Each blown part flies from where it was, in rig-local units a second, spins and fades.
   */
  crash?: { pitch: number; bank: number; blown: readonly BlownPart[] };
  /** Keep the pilot above the temporary hyperspace background, below the existing UI. */
  warpForeground?: boolean;
  warpDrive?: number;
  /** Draw the ship as a white silhouette this frame: one of our shots just hit it. */
  flash?: boolean;
}


export class ShipView {
  /** Parts blown off in a crash: where they left the rig (with their child parts) and how they fly. */
  private detached = new Map<string, { img: Phaser.GameObjects.Image; ffd: PartFFD | null; x: number; y: number; rot: number; b: BlownPart; trail: { x: number; y: number }[] }>();
  private container: Phaser.GameObjects.Container;
  private parts: { m: RigModule; img: Phaser.GameObjects.Image; scale: number; shade: number; ffd: PartFFD | null }[] = [];
  private tilt = { pitch: 0, bank: 0 };
  private tiltProjection: TiltBasis | null = null;
  private slowMs = 0;
  private healthyMs = 0;
  private reducedFFD = false;
  private failedFFD = false;
  private motionAccel = 0;
  private motionYawRate = 0;
  /** Which ship this draws (sim/chassis.ts) and its rig. */
  readonly profile: ShipProfile;
  private sizeRatio = 1;
  private lastBrightness = -1;
  private exhaust = new ThrusterVFX();
  private drivePower=0;
  private exhaustHeading: [number | null, number | null] = [null, null];
  /** Shield impacts: the direction the hit came from (screen radians) and when. */
  private shieldHits: { angle: number; at: number; dx: number; dy: number }[] = [];
  private shieldGfx: Phaser.GameObjects.Graphics;
  private exhaustGfx: Phaser.GameObjects.Graphics;
  private lastSpeed: number | null = null;
  /** Until when (ms) each thruster demand stays on after it was last seen, so jitter cannot retrigger bursts. */
  private demandUntil = { throttle: 0, left: 0, right: 0 };
  /** When each gun last fired (ms), by side: -1 left, 1 right. */
  private firedAt: Record<number, number> = { [-2]: -1e9, [-1]: -1e9, 1: -1e9, 2: -1e9 };
  private now = 0;
  private activeTurrets = 0;
  private turretAngles: readonly number[] = [];
  private turretFiredAt: readonly number[] = [];

  /** Capital deck turrets use authoritative equipment and observed aim, inside the part rig. */
  setTurrets(count: number, angles: readonly number[], firedAt: readonly number[]): boolean {
    this.activeTurrets = Math.max(0, Math.min(4, Math.floor(count)));
    this.turretAngles = angles; this.turretFiredAt = firedAt;
    return this.profile.modules.some(m => m.asset === 'turret-head');
  }
  private normalDepth = SHIP_DEPTH;
  /** Pixel edge highlight around the whole rig (owner, 13 December 2026), coloured by side; WebGL only. */
  private outline: Phaser.FX.Glow | null = null;

  /** Outline colour for this ship (you, ally, enemy), or null for none. Cheap to call every frame. */
  setOutline(colour: number | null): void {
    const t = clientTune.render;
    if (colour === null || t.outlineStrength <= 0 || this.scene.game.renderer.type !== Phaser.WEBGL) { if (this.outline) this.outline.active = false; return; }
    if (!this.outline) {
      const fx = this.container.postFX;
      if (!fx) return;
      fx.setPadding(Math.ceil(t.outlineDistance) + 2);
      this.outline = fx.addGlow(colour, t.outlineStrength, 0, false, .1, Math.max(1, Math.round(t.outlineDistance)));
    }
    this.outline.active = true;
    this.outline.color = colour;
    this.outline.outerStrength = t.outlineStrength;
  }
  private shadow: Phaser.GameObjects.Image;
  private hoverLight: Phaser.GameObjects.Image;
  private ring: Phaser.GameObjects.Graphics;
  private lastAngle: number | null = null;
  private lastTime = 0;
  /** Bought cosmetics (sim/unlocks.ts): hull tint (multiplies the art) and the shield's colours. */
  private tint = 0xffffff;
  private flashing = false;
  private shield = { body: 0x0b2a6a, rim: 0x3a8cff, flash: 0xc9f7ff, cell: 0x6fd0ff, edge: 0x5aa8ff, edgeHot: 0xd6f4ff };
  private lookKey = '';

  /** Wear a look: tint (or null), flame palette (or null), shield colour (or null). Cheap to call every frame. */
  setLook(tint: number | null, palette: number[] | null, shield: number | null): void {
    const key = `${tint}|${palette?.join(',')}|${shield}`;
    if (key === this.lookKey) return;
    this.lookKey = key;
    this.tint = tint ?? 0xffffff;
    this.lastBrightness = -1; // retint on the next update
    this.exhaust.palette = palette;
    const mix = (c: number, w: number, k: number): number => {
      const ch = (s: number): number => Math.round(((c >> s) & 255) * (1 - k) + ((w >> s) & 255) * k);
      return (ch(16) << 16) | (ch(8) << 8) | ch(0);
    };
    this.shield = shield === null
      ? { body: 0x0b2a6a, rim: 0x3a8cff, flash: 0xc9f7ff, cell: 0x6fd0ff, edge: 0x5aa8ff, edgeHot: 0xd6f4ff }
      : { body: mix(shield, 0x000000, 0.8), rim: shield, flash: mix(shield, 0xffffff, 0.75), cell: mix(shield, 0xffffff, 0.35), edge: mix(shield, 0xffffff, 0.15), edgeHot: mix(shield, 0xffffff, 0.8) };
  }

  constructor(private scene: Phaser.Scene, mine: boolean, readonly chassis = 0, readonly palette = 0, profile?: ShipProfile) {
    this.normalDepth = mine ? SHIP_DEPTH + 1 : SHIP_DEPTH;
    this.profile = profile ?? profileFor(chassis);
    const cal = this.profile.calibration;
    const mods = this.profile.modules;
    this.ring = scene.add.graphics().setDepth(SHIP_DEPTH - 2);
    // Bigger ships (sim/chassis.ts radius) get a bigger ring and shield bubble.
    this.sizeRatio = chassisStats(chassis, TUNE).radius / TUNE.ship.radius;
    // The pilot's two instrument halves are drawn by CombatHud, outside the ship silhouette.
    const colour = Number.parseInt((PALETTES[palette] ?? PALETTES[0]).glow.slice(1),16);
    // Ground-only self-light is separate from the sun-driven silhouette and selection ring.
    this.hoverLight = scene.add.image(0,0,hoverLightTexture(scene,colour)).setDepth(13).setBlendMode(Phaser.BlendModes.ADD);
    this.shadow = scene.add.image(0, 0, shadowKey(this.profile.shipId)).setDepth(SHIP_DEPTH - 1).setAlpha(cal.shadow.opacity);
    this.exhaustGfx = scene.add.graphics().setDepth(SHIP_DEPTH - 0.5);
    this.shieldGfx = scene.add.graphics().setDepth(SHIP_DEPTH + 2).setBlendMode(Phaser.BlendModes.ADD);
    this.container = scene.add.container(0, 0).setDepth(mine ? SHIP_DEPTH + 1 : SHIP_DEPTH);
    // Fixed Z: sort once by the calibrated order; container children draw in list order.
    const sorted = [...mods].sort((a, b) => depth(a, cal, mods) - depth(b, cal, mods));
    for (const m of sorted) {
      const img = scene.add.image(0, 0, paletteTexture(scene, this.profile, m.asset, palette)).setFlipX(!!m.mirror);
      const scale = cal.modules[m.id].width / img.width;
      img.setScale(scale);
      this.container.add(img);
      const ffd = scene.game.renderer.type === Phaser.WEBGL ? new PartFFD(scene, this.container, m, img) : null;
      this.parts.push({ m, img, scale, shade: layerBrightness(m, cal, mods), ffd });
    }
  }

  /**
   * headingRad uses game convention (0 = +x). timeMs drives idle motion. speed (world units a second)
   * and boosting (dash) drive the thrusters: accelerating fires both engines, turning fires the outside one.
   */
  /** top: this ship's own top speed (power and chassis lower it); the plume is longest near it. */
  update(at: ShipPlacement, headingRad: number, timeMs: number, speed: number, boosting: boolean, control?: FFDControl | 'observed', top = TUNE.ship.maxSpeed): void {
    const groundY=at.y;
    const groundAlpha=at.orbitalGroundAlpha??1;
    if(at.orbitalLift)at={...at,y:at.y-at.orbitalLift};
    const alpha=at.opacity??1,visible=at.visible&&alpha>.001;
    this.container.setDepth(at.warpForeground?899.2:this.normalDepth).setAlpha(alpha).setVisible(visible);
    this.exhaustGfx.setDepth(at.warpForeground?899.1:SHIP_DEPTH-.5).setAlpha(alpha).setVisible(visible);
    this.shadow.setVisible(visible && at.shadowAlpha > .01);
    this.ring.setVisible(visible&&!at.destroying&&!at.wingman);
    this.hoverLight.setVisible(visible&&!at.destroying&&!at.wingman);
    this.shieldGfx.setVisible(visible&&!at.warpForeground&&!at.destroying).setAlpha(alpha);
    if (!visible) return;
    const x = at.x;
    const y = at.y;
    // In flight the shadow is drawn smaller than the ship (render.shadowScale, owner); a docked ship
    // comes down to the shadow's size (landed).
    const landed = Math.max(0, Math.min(1, at.landed ?? 0));
    const shadowScale = clientTune.render.shadowScale;
    const scale = clientTune.render.shipScale * at.scale * (1 + (shadowScale - 1) * landed);
    const shadowDrawScale = clientTune.render.shipScale * at.scale * shadowScale;
    // Approved placement: +2 X / +35 Y at a 1600x900 reference view, under the craft.
    const light = clientTune.render;
    const groundScale = at.scale * light.referenceHeight / 900;
    const night = Math.max(0, Math.min(1, (1-at.brightness) / .3));
    this.hoverLight.setPosition(x+light.hoverLightX*groundScale,groundY+light.hoverLightY*groundScale)
      .setDisplaySize(light.hoverLightWidth*groundScale*this.sizeRatio,light.hoverLightHeight*groundScale*this.sizeRatio)
      .setAlpha(light.hoverLightOpacity*(.7+.3*night)*(1-landed)*groundAlpha);
    // Sunlight scales every layer's 3% step shade together; retint only when it changes visibly.
    const flash = !!at.flash && !at.destroying;
    if (flash !== this.flashing) {
      this.flashing = flash;
      for (const p of this.parts) { if (flash) p.img.setTintFill(0xffffff); else p.img.clearTint(); p.ffd?.setFlash(flash); }
      this.lastBrightness = -1;
    }
    if (!flash && Math.abs(at.brightness - this.lastBrightness) > 0.004) {
      this.lastBrightness = at.brightness;
      for (const p of this.parts) {
        const k = p.shade * at.brightness;
        const ch = (s: number): number => Math.round(((this.tint >> s) & 255) * k);
        p.img.setTint((ch(16) << 16) | (ch(8) << 8) | ch(0));
      }
    }
    const angle = rigAngle(headingRad);
    // Canopy/cockpit lean from turn rate, as in the kit lab: degrees per ms x 20, clamped.
    const dt = Math.max(1, timeMs - this.lastTime);
    const dA = this.lastAngle === null ? 0 : ((angle - this.lastAngle + 540) % 360) - 180;
    const turn = Math.max(-1, Math.min(1, (dA / dt) * 20));
    // Thruster demand, read from how the ship is actually moving, so it works the same for your own
    // ship and for other players'.
    const t = clientTune.render;
    const accel = this.lastSpeed === null ? 0 : ((speed - this.lastSpeed) / dt) * 1000;
    const degPerSec = (dA / dt) * 1000;
    // Simulation ticks can be slower than display frames. Filter the alternating zero/spike
    // derivatives so a steady held manoeuvre produces a steady tilt rather than a vibration.
    const motionEase = 1 - Math.exp(-t.ffdResponse * Math.min(.05, dt / 1000));
    this.motionAccel = dt > 250 ? 0 : this.motionAccel + (accel - this.motionAccel) * motionEase;
    this.motionYawRate = dt > 250 ? 0 : this.motionYawRate + (degPerSec - this.motionYawRate) * motionEase;
    // Drop to the unchanged rig during sustained slow frames, then recover after healthy pacing.
    // A hidden-tab gap is not evidence of a slow GPU.
    if (dt < 250) {
      if (dt > t.ffdSlowFrameMs) { this.slowMs += dt; this.healthyMs = 0; }
      else { this.slowMs = Math.max(0, this.slowMs - dt); this.healthyMs += dt; }
      if (this.slowMs >= t.ffdSlowSeconds * 1000) this.reducedFFD = true;
      if (this.healthyMs >= t.ffdRecoverySeconds * 1000) this.reducedFFD = false;
    }
    if (dt > 250 || t.ffdEnabled < .5 || this.reducedFFD) this.tilt.pitch = this.tilt.bank = 0;
    else if (at.crash) { this.tilt.pitch = at.crash.pitch; this.tilt.bank = at.crash.bank; }
    else advanceTilt(this.tilt, control, this.motionAccel, this.motionYawRate, boosting, dt / 1000, t);
    const gl = this.scene.game.renderer.type === Phaser.WEBGL ? (this.scene.game.renderer as Phaser.Renderer.WebGL.WebGLRenderer).gl : null;
    let activeFFD = !!gl && !gl.isContextLost() && !this.failedFFD && t.ffdEnabled >= .5 && !this.reducedFFD && at.scale >= t.ffdMinScale && (this.tilt.pitch !== 0 || this.tilt.bank !== 0);
    if (activeFFD) {
      try { for (const p of this.parts) if (!p.ffd?.ensure()) activeFFD = false; }
      catch { this.failedFFD = true; activeFFD = false; console.warn('Ship deformation unavailable; retaining the sprite rig.'); }
    }
    this.tiltProjection = activeFFD ? tiltBasis(this.tilt.pitch, this.tilt.bank, angle) : null;
    if (boosting || (control && control!=='observed' && control.thrust>0) || accel > t.thrusterAccel) this.demandUntil.throttle = timeMs + t.thrusterHoldMs;
    if (degPerSec < -t.thrusterTurnDegPerSec) this.demandUntil.left = timeMs + t.thrusterHoldMs;
    if (degPerSec > t.thrusterTurnDegPerSec) this.demandUntil.right = timeMs + t.thrusterHoldMs;
    // The plume lengthens over the top of this ship's own speed range (owner: heavier ships are slower,
    // so a fixed 350 never showed the full plume) and is longest at its top speed or in a dash.
    const from = top * (1 - (1 - TUNE.ship.cruiseSpeed / TUNE.ship.maxSpeed) / 2);
    const speedTrail = boosting ? 1 : Math.max(0, Math.min(1, (speed - from) / Math.max(1, top - 1 - from)));
    const motion=shipMotion(this.chassis,TUNE),cruise=top*motion.cruiseSpeed/motion.maxSpeed;
    const demand: ThrusterInput = { throttle: timeMs < this.demandUntil.throttle, left: timeMs < this.demandUntil.left, right: timeMs < this.demandUntil.right, speedTrail, speedBand:exhaustSpeedBand(speed,cruise,top),dashing: boosting };
    this.lastSpeed = speed;
    this.lastAngle = angle;
    this.lastTime = timeMs;

    const cal = this.profile.calibration;
    const mods = this.profile.modules;
    const hover = cal.hoverLift * (1 - landed); // a landed ship sits on the ground
    this.now = timeMs;
    if (at.crash) for (const b of at.crash.blown) if (!this.detached.has(b.id)) this.blowOff(b);
    for (const { m, img, scale, ffd } of this.parts) {
      if (this.detached.has(m.id)) continue;
      const head = m.asset === 'turret-head';
      const turretIndex = head ? Number(m.id.slice(-1)) : -1;
      if (head && turretIndex >= this.activeTurrets) { ffd?.show(false); img.setVisible(false); continue; }
      img.setVisible(true);
      const gun = m.asset === 'gun';
      const k = gun ? recoilPose(timeMs - (this.firedAt[m.side ?? 1] ?? -1e9)) : null;
      const kick = k ? (k.kick * (m.recoilScale ?? 1)) / 7 : 0;
      const p = pose(m, angle, cal, timeMs, 1, turn, kick, mods);
      if (head) {
        p.rotation = Number.isFinite(this.turretAngles[turretIndex]) ? this.turretAngles[turretIndex] + Math.PI / 2 : p.rotation;
        const age = timeMs - (this.turretFiredAt[turretIndex] ?? -1e9), recoil = recoilPose(age).kick * .3;
        p.x -= Math.cos(p.rotation - Math.PI / 2) * recoil;
        p.y -= Math.sin(p.rotation - Math.PI / 2) * recoil;
      }
      img.setPosition(p.x, p.y - hover).setRotation(p.rotation);
      if (k) img.setScale(scale * k.scaleX, scale * k.scaleY);
      ffd?.show(activeFFD);
      if (this.tiltProjection) ffd!.draw(p, cal.modules[m.id].width, k?.scaleX ?? 1, k?.scaleY ?? 1, hover, this.tiltProjection);
    }
    for (const d of this.detached.values()) {
      const k = Math.max(0, timeMs - d.b.at) / 1000, life = Math.max(0, 1 - (k * 1000) / d.b.lifeMs);
      d.ffd?.show(false);
      // Torn-off parts burn: hot orange cooling to char as they fly and fade.
      const mix = (a: number, b: number): number => Math.round(a + (b - a) * (1 - life));
      d.img.setTint((mix(0xff, 0x40) << 16) | (mix(0xa8, 0x26) << 8) | mix(0x50, 0x1c));
      d.img.setPosition(d.x + d.b.vx * k, d.y + d.b.vy * k).setRotation(d.rot + d.b.spin * k).setAlpha(life).setVisible(life > 0);
    }
    this.container.setPosition(x, y).setScale(scale);
    this.updateExhaust(dt / 1000, at.enginesOff||at.destroying||landed > 0.3 ? { ...demand, throttle: false, left: false, right: false, off: true } : demand, angle, timeMs, at, boosting && landed <= 0.3&&!at.destroying);
    // Torn-off parts burn as they fly: a fire-to-smoke trail behind each one (owner, 10 December 2026).
    for (const d of this.detached.values()) {
      const life = Math.max(0, 1 - Math.max(0, timeMs - d.b.at) / d.b.lifeMs);
      if (life <= 0) { d.trail.length = 0; continue; }
      d.trail.push({ x: x + d.img.x * scale, y: y + d.img.y * scale });
      if (d.trail.length > 12) d.trail.shift();
      const n = d.trail.length, size = Math.max(1.5, 7 * at.scale);
      for (let i = 0; i < n - 1; i++) {
        const f = (i + 1) / n, p = d.trail[i], hot = f > .6;
        this.exhaustGfx.fillStyle(hot ? (f > .85 ? 0xfff0b0 : 0xff8a30) : 0x5d5753, life * f * (hot ? .85 : .45));
        this.exhaustGfx.fillCircle(p.x, p.y, size * (hot ? .55 + .5 * f : 1.4 - .6 * f));
      }
    }
    const cel = !at.destroying && !at.warpForeground ? celFxFor(this.scene) : undefined;
    if (!at.destroying && !at.warpForeground) for (const { m, img } of this.parts) {
      if (m.asset !== 'gun') continue;
      const age = timeMs - (this.firedAt[m.side ?? 1] ?? -1e9);
      if (age < 0 || age >= 94) continue;
      const a = img.rotation - Math.PI / 2, reach = img.displayHeight * .46;
      const px = x + (img.x + Math.cos(a) * reach) * scale, py = y + (img.y + Math.sin(a) * reach) * scale;
      if(classicLaser)cel?.draw('muzzle',px,py,45*at.scale,26*at.scale,a,age/94,alpha);
      else drawLaserMuzzle(this.exhaustGfx,px,py,at.scale,a,age,alpha);
    }
    // Short square muzzle glints share the existing exhaust Graphics and its transit opacity.
    for (const {m,img} of this.parts) if (!at.destroying&&m.asset === 'turret-head' && Number(m.id.slice(-1)) < this.activeTurrets) {
      const age=timeMs-(this.turretFiredAt[Number(m.id.slice(-1))]??-1e9);
      if(age>=0 && age<70){const a=img.rotation-Math.PI/2,reach=img.displayHeight*.5;
        const px=x+(img.x+Math.cos(a)*reach)*scale,py=y+(img.y+Math.sin(a)*reach)*scale;
        this.exhaustGfx.fillStyle(0xb4f8ff,.8).fillRect(px-3*at.scale,py-3*at.scale,6*at.scale,6*at.scale);
        this.exhaustGfx.fillStyle(0xffffff,1).fillRect(px-at.scale,py-at.scale,2*at.scale,2*at.scale);
      }
    }
    this.drawShield(at, timeMs);
    this.shadow
      .setPosition(at.shadowX + (x - at.shadowX) * landed, at.shadowY + (y - at.shadowY) * landed)
      .setScale(shadowDrawScale)
      .setAlpha(cal.shadow.opacity * at.shadowAlpha * groundAlpha)
      .setRotation((angle * Math.PI) / 180);
    this.ring.setPosition(x, groundY).setScale(scale).setAlpha(groundAlpha);
  }

  /** Fit the live rig after its first pose, leaving room aft for the exhaust. */
  fitHangar(layer: Phaser.GameObjects.Layer, x:number, y:number, size:number) {
    layer.add([this.shadow,this.ring,this.hoverLight,this.exhaustGfx,this.container,this.shieldGfx]);
    const bounds=this.container.getBounds();
    const scale=size/Math.max(1,bounds.width,bounds.height);
    return {x:x-bounds.centerX*scale,y:y-bounds.centerY*scale,scale};
  }

  /** Parts a crash may blow off (wings, engines, cowlings, guns, live turret heads; never the hull core), at their rig-local spot. */
  crashCandidates(): { id: string; x: number; y: number }[] {
    const core = new Set(['chassis', 'armour', 'cockpit', 'canopy']);
    return this.parts.filter(p => !core.has(p.m.id) && !this.detached.has(p.m.id) && !(p.m.asset === 'turret-head' && Number(p.m.id.slice(-1)) >= this.activeTurrets)).map(p => ({ id: p.m.id, x: p.img.x, y: p.img.y }));
  }

  /** Every part still on the rig, hull core included: the final burst blows them all off. */
  remainingParts(): { id: string; x: number; y: number }[] {
    return this.parts.filter(p => !this.detached.has(p.m.id)).map(p => ({ id: p.m.id, x: p.img.x, y: p.img.y }));
  }

  /** Tear a part (and every part mounted on it) off the rig; it keeps its current pose as the start. */
  private blowOff(b: BlownPart): void {
    const ids = new Set([b.id]);
    for (let grew = true; grew;) { grew = false; for (const p of this.parts) if (p.m.parent && ids.has(p.m.parent) && !ids.has(p.m.id)) { ids.add(p.m.id); grew = true; } }
    for (const p of this.parts) if (ids.has(p.m.id) && !this.detached.has(p.m.id)) {
      // Child parts fly with their parent, slightly spread so the pieces separate.
      const spread = p.m.id === b.id ? 1 : .8 + Math.random() * .4;
      this.detached.set(p.m.id, { img: p.img, ffd: p.ffd, x: p.img.x, y: p.img.y, rot: p.img.rotation, b: { ...b, vx: b.vx * spread, vy: b.vy * spread, spin: b.spin * spread }, trail: [] });
    }
  }

  /** Nozzle of an engine core: 43% of the core's length aft of its centre, as in the handoff's lab. */
  private nozzle(id: string, angle: number, timeMs: number): NozzleOrigin {
    const part = this.parts.find((p) => p.m.id === id) as (typeof this.parts)[number];
    const cal = this.profile.calibration;
    const p = pose(part.m, angle, cal, timeMs, 1, 0, 0, this.profile.modules);
    const w = cal.modules[id].width;
    const h = (w * part.img.height) / part.img.width;
    const k = clientTune.render.shipScale;
    const x = p.x - Math.sin(p.rotation) * h * .43, y = p.y + Math.cos(p.rotation) * h * .43;
    const q = this.tiltProjection ? projectTiltPoint(x, y, 0, this.tiltProjection) : { x, y };
    let rotation = p.rotation, width = w;
    if (this.tiltProjection) {
      const aft = projectTiltPoint(x - Math.sin(p.rotation) * 10, y + Math.cos(p.rotation) * 10, 0, this.tiltProjection);
      const edge = projectTiltPoint(x + Math.cos(p.rotation) * w, y + Math.sin(p.rotation) * w, 0, this.tiltProjection);
      rotation = Math.atan2(-(aft.x - q.x), aft.y - q.y);
      width = Math.hypot(edge.x - q.x, edge.y - q.y);
    }
    return {
      x: q.x * k,
      y: (q.y - cal.hoverLift) * k,
      width: width * k * 0.7,
      particleScale: k / 0.48,
      angle: (rotation * 180) / Math.PI,
    };
  }

  /** Exhaust lives in ship-relative units and is drawn at the ship's place and scale on screen. */
  private updateExhaust(dt: number, demand: ThrusterInput, angle: number, timeMs: number, at: ShipPlacement, boosting: boolean): void {
    const nozzles=this.profile.calibration.modules.engineCentre
      ?[this.nozzle('engineCentre',angle,timeMs)]
      :[this.nozzle('engineL',angle,timeMs),this.nozzle('engineR',angle,timeMs)];
    this.exhaust.speedScale = clientTune.render.exhaustSpeedScale;
    this.exhaust.lifeScale = clientTune.render.exhaustLifeScale;
    this.exhaust.update(dt, demand, nozzles, clientTune.render.thrusterTopSpeedStretch, clientTune.render.thrusterDashStretch);
    const g = this.exhaustGfx;
    const energy = at.visible && !at.warpForeground && !at.destroying ? energyFxFor(this.scene) : undefined;
    const cel = !at.warpForeground && !at.destroying ? celFxFor(this.scene) : undefined;
    g.clear();
    const s = at.scale;
    const flight=!at.wingman&&!at.warpForeground&&!at.warpDrive&&!at.enginesOff&&!demand.off;
    const target=flight&&(demand.throttle||demand.speedBand==='fast')?1:0;
    // Quickly light on throttle and leave a short tail as the pilot releases.
    if(!flight)this.drivePower=0;
    else this.drivePower+=(target-this.drivePower)*(1-Math.exp(-dt*(target?24:10)));
    const dash=flight&&boosting;
    const power=this.drivePower;
    if(demand.off||(!flight&&!energy&&!cel))this.exhaustHeading=[null,null];
    const rect = (cx: number, cy: number, w: number, h: number, a: number, oy = 0): void => {
      // A rotated rectangle as four points; oy shifts it along its own length (for the flash blocks).
      const c = Math.cos(a);
      const sn = Math.sin(a);
      const pts: Phaser.Math.Vector2[] = [];
      for (const [u, v] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) {
        const lx = u * w;
        const ly = (v - 0.5) * h + oy;
        pts.push(new Phaser.Math.Vector2(at.x + (cx + c * lx - sn * ly) * s, at.y + (cy + sn * lx + c * ly) * s));
      }
      g.fillPoints(pts, true);
    };
    for(let i=0;i<nozzles.length && !demand.off;i++){
      const n=nozzles[i],a=n.angle*Math.PI/180,len=n.width*(this.exhaust.strong[i]?1.5: .7)*(boosting?1.6:1);
      const hot = power>.08 || boosting || this.exhaust.strong[i] || demand.speedBand === 'fast';
      const slow = demand.speedBand === 'slow' && !hot;
      const previous = this.exhaustHeading[i] ?? a;
      const lag = Phaser.Math.Clamp(Phaser.Math.Angle.Wrap(previous - a), -.95, .95);
      this.exhaustHeading[i] = a + lag * Math.exp(-dt * 12);
      if (cel) {
        const frame = (timeMs / (hot ? 220 : 310) + i*.13) % 1;
        const sputter = slow && frame > .63 ? .49 : 1;
        const px=at.x+n.x*s, py=at.y+n.y*s, width=n.width*s;
        const tail=a+Math.PI/2, reach=width*(dash?8.2:hot?3.9+power*2.1:slow?1.02:1.83)*sputter;
        cel.draw(hot ? 'thrust' : slow ? 'slow' : 'cruise', px, py, reach, width*(dash?2.18:hot?1.45+power*.32:slow?.66:.93),
          tail, frame, at.opacity??1, this.exhaust.palette);
        if (hot && Math.abs(lag) > .07 && frame < .82) {
          const drift=tail+lag, distance=reach*(.70+frame*.45);
          cel.draw('cruise', px+Math.cos(drift)*distance, py+Math.sin(drift)*distance,
            width*1.04, width*.49, drift, (frame+.29)%1, (1-frame/.82)*.64*(at.opacity??1));
        }
      }
      if (energy) {
        const flavour = hot ? 0x64caff : slow ? 0xa98eff : 0x51dec0;
        const colour = hot ? this.exhaust.palette?.[2] ?? flavour : flavour;
        energy.exhaust(at.x+n.x*s, at.y+n.y*s, len*s*(dash?4.2:hot?2.7+1.45*power:slow?.85:1.45),
          n.width*s*(dash?2.1:hot?1.26+.42*power:slow?.46:.75), a+Math.PI/2, lag, colour,
          (hot?.95:slow?.36:.50)*(cel?.enabled?.31:1)*(at.opacity??1), hot);
      }
      // Keep the bright core attached to the nozzle in both the flight and hyperspace layers.
      if (hot || at.warpForeground || at.warpDrive) {
        const drive=at.warpDrive??0, pulse=Math.sin(timeMs*.033+i*2.2);
        const w=n.width*s;
        // Limit capital-ship jets without shrinking small fighter trails on phones.
        const extension=dash?Math.min(210,n.width*14+36):Math.min(114,n.width*6+27)*power;
        const reach=(w*(boosting?6.8:3.7+drive*4.6)+extension*s)*(1+.055*pulse);
        const tint=this.exhaust.palette?.[2]??0x28aaff;
        const edge=this.exhaust.palette===PRISMATIC?spectrum[1+Math.floor(timeMs/90+i)%8]:tint;
        const alpha=hot||at.warpForeground?1:drive;
        g.save();g.translateCanvas(at.x+n.x*s,at.y+n.y*s);g.rotateCanvas(a);
        const bend=-Math.sin(lag)*reach*.48;
        if(power>.08||dash){
          const bloom=dash?1.48:1.09,stream=dash?1.26:1.48;
          g.fillStyle(edge,.20*power).fillTriangle(-w*bloom,0,w*bloom,0,bend*stream,reach*stream);
          g.fillStyle(edge,.66*power).fillTriangle(-w*.64,0,w*.64,0,bend*1.14,reach*1.14);
          // Travelling bright knots and shed fragments share the nozzle's bend and palette.
          const count=dash?8:5;
          for(let j=0;j<count;j++){
            const u=(timeMs*(dash?.0058:.0038)+j/count+i*.27)%1;
            const x=bend*u,y=reach*u,side=(j%2?1:-1)*w*(.48+u*.64);
            const r=Math.max(.85,w*(1-u)*.26);
            g.fillStyle(j%3?edge:0xffe2a8,power*(1-u)*.96);
            g.fillTriangle(x+side-r,y,x+side+r,y,x+side+side*.32+bend*.16,y+reach*.16);
            if(j%2===0){
              g.fillStyle(0xecffff,power*(1-u)*.92);
              g.fillTriangle(x-r,y,x+r,y,x+bend*.19,y+reach*.19);
            }
          }
        }
        if(!dash&&(drive>0 || boosting)){
          const wake=boosting?1:drive;
          g.fillStyle(edge,.18*wake);
          g.fillTriangle(-w,0,w,0,bend,reach*2.15);
          g.fillStyle(edge,.52*wake);
          g.fillTriangle(-w*.2,0,w*.2,0,bend,reach*1.85);
        }
        g.fillStyle(edge,.23*alpha);g.fillTriangle(-w*.85,0,w*.85,0,bend,reach*1.25);
        g.fillStyle(tint,.72*alpha);g.fillTriangle(-w*.51,0,w*.51,0,bend,reach);
        const core=w*(.31+.1*power),fraction=dash?.82:.56+.11*power;
        g.fillStyle(0xf1ffff,.95*alpha);g.fillTriangle(-core,0,core,0,bend*(power>.08?fraction:.34),reach*fraction);
        for(let j=0;j<2;j++){
          const u=(timeMs*.004+j*.5+i*.23)%1,x=bend*u,y=reach*u;
          g.fillStyle(0xffffff,alpha*(1-u)*.88);
          g.fillTriangle(x-w*.2,y,x+w*.2,y,x+bend*.18,y+reach*.18);
        }
        g.restore();
      } else if (!cel) {
        g.fillStyle(0x73d9ff,.25);rect(n.x,n.y,n.width*(demand.speedBand==='slow'?.3:.65),len,a,len*.4);
        g.fillStyle(0xe8fdff,.85);rect(n.x,n.y,n.width*.24,n.width*.38,a,n.width*.12);
      }
    }
    const prism = this.exhaust.palette === PRISMATIC;
    for (const p of this.exhaust.particles) {
      const a = 1 - p.age / p.life;
      if (prism && p.colour!==0xffffff && PRISMATIC.includes(p.colour)) {
        // Travelling colour bands follow the actual particles through turns.
        const band=Math.floor((1-a)*13+timeMs*.004+p.w*.15)%spectrum.length;
        g.fillStyle(spectrum[band],a);
      } else g.fillStyle(p.colour, a * a);
      rect(p.x, p.y, p.w, p.h, p.angle);
    }
    for (const f of this.exhaust.flashes) {
      const t = f.age / f.life;
      const size = Math.min(f.width,18*(f.particleScale??1)) * (0.8 + t * 1.2);
      const a = (f.angle * Math.PI) / 180;
      if(cel){
        cel.draw('ignition',at.x+f.x*s,at.y+f.y*s,size*s*2.4,size*s*1.75,a+Math.PI/2,t,at.opacity??1);
        continue;
      }
      energy?.burst(at.x+f.x*s,at.y+f.y*s,size*s*2.4,t,0x70d9ff);
      g.fillStyle(0x73cfff, (1 - t) * 0.85);
      rect(f.x, f.y, size, size * 0.5, a, size * 0.25);
      g.fillStyle(0xf0fcff, (1 - t) * 0.85);
      rect(f.x, f.y, size * 0.6, size * 0.26, a, size * 0.13);
      g.fillStyle(0xffb173, (1 - t) * 0.85);
      rect(f.x, f.y, size * 0.28, 4 * (f.particleScale ?? 1), a, 0);
    }
  }

  /** The shield blocked a hit coming from this screen direction (radians). */
  shieldHit(angle: number): void {
    if (this.shieldHits.length >= 8) this.shieldHits.shift();
    this.shieldHits.push({ angle, at: this.now, dx: Math.cos(angle), dy: Math.sin(angle) });
  }

  /**
   * Each hit sends a pulse across the sphere and along both sides of the rim.
   * Combine overlapping cell flashes by maximum so rapid fire preserves the hull silhouette.
   */
  private drawShield(at: ShipPlacement, timeMs: number): void {
    const g = this.shieldGfx;
    g.clear();
    const LIFE = 500;
    while (this.shieldHits.length && timeMs - this.shieldHits[0].at >= LIFE) this.shieldHits.shift();
    g.setVisible(at.visible && !at.destroying && !at.warpForeground && this.shieldHits.length > 0);
    if (!at.visible || at.destroying || at.warpForeground || !this.shieldHits.length) return;
    const R = clientTune.render.shipRingRadius * this.sizeRatio * clientTune.render.shipScale * at.scale * 1.2;
    if (R < 1) return;
    const cel=celFxFor(this.scene);
    let bubble = 0;
    for (const h of this.shieldHits) bubble = Math.max(bubble, 1 - (timeMs - h.at) / LIFE);
    // Body and rim glow.
    g.fillStyle(this.shield.body, (cel ? .083 : .16) * bubble);
    g.fillCircle(at.x, at.y, R);
    for (let k = 0; k < 3; k++) {
      g.lineStyle(6 - k * 1.4, this.shield.rim, (cel ? .5 : 1) * (0.12 + k * 0.12) * bubble);
      if (R > k*1.5) g.strokeCircle(at.x, at.y, R - k*1.5);
    }
    const latest = this.shieldHits[this.shieldHits.length-1];
    const high = quality.tier === 'high';
    for (const hit of this.shieldHits) {
      const t = Math.max(0, timeMs - hit.at) / LIFE;
      if (cel) cel.draw('shield', at.x+hit.dx*R*.94, at.y+hit.dy*R*.94,
        R*.95, R*1.55, hit.angle, t*LIFE/245, at.opacity??1);
      // Split the contact into two runners travelling around the actual shield.
      const front = 2.75 * t * (2-t);
      const fade = (1-t)**2;
      for (let sign = -1; sign <= 1; sign += 2) {
        const angle = hit.angle + sign*front;
        const back = angle - sign*Math.min(front+.12, .72);
        g.lineStyle(Math.max(1, at.scale*3), this.shield.cell, fade*.85);
        g.beginPath(); g.arc(at.x, at.y, R, Math.min(angle,back), Math.max(angle,back)); g.strokePath();
        if (high && hit === latest) {
          g.fillStyle(this.shield.flash, fade);
          g.fillCircle(at.x+Math.cos(angle)*R, at.y+Math.sin(angle)*R, Math.max(1,R*.061));
        }
      }
    }
    g.save(); g.translateCanvas(at.x, at.y); g.scaleCanvas(R, R);
    for (const { centre, pts } of facets) {
      let flash = 0;
      for (const hit of this.shieldHits) {
        // Chord distance on a unit sphere to an impact on its equator.
        const distance = Math.sqrt(Math.max(0, 2-2*(centre.x*hit.dx + centre.y*hit.dy)));
        const t = Math.max(0, timeMs-hit.at) / LIFE;
        const pulse = Math.max(0, 1 - Math.abs(distance - 1.94*t*(2-t)) / .46);
        flash = Math.max(flash, pulse*(1-t)*(1-t)*1.24);
      }
      flash = Math.min(1, flash);
      if (flash > .03) {
        g.fillStyle(this.shield.cell, .45*flash);
        g.fillPoints(pts,true);
      }
      g.lineStyle((flash > .25 ? 1.7 : 1)/R, flash > .03 ? this.shield.edgeHot : this.shield.edge, Math.max(.21*bubble, flash));
      g.strokePoints(pts,true);
    }
    g.restore();
  }

  /** A gun fired: side 1 right, -1 left. */
  fire(side: number): void {
    this.firedAt[side] = this.now;
  }

  /** Read-only inspection for the ship rig lab. */
  rigSnapshot() {
    return { parts: this.parts.length, tilt: { ...this.tilt }, bounds: this.container.getBounds() };
  }
  destroy(): void {
    for (const p of this.parts) p.ffd?.destroy();
    this.container.destroy();
    this.exhaustGfx.destroy();
    this.shieldGfx.destroy();
    this.shadow.destroy();
    this.hoverLight.destroy();
    this.ring.destroy();
  }
}
