// Tutorial v2 (owner, 6 December 2026): five short lessons, each about one idea, replayable from the
// lesson list. Each lesson sets up one moment in the in-page room; failing restarts only that moment,
// and success shows one line on why it works before the next lesson (Play all) or the list.
import type Phaser from 'phaser';
import type { ShipState } from '../../sim/ship';
import { hullCapacity, maxShield } from '../../sim/ship';
import { upgradeTotal } from '../../sim/chassis';
import { xpForLevel } from '../../sim/levels';
import { TUNE } from '../../sim/tune';
import type { WorldEvents } from '../../sim/world';
import { wrap, wrapDelta } from '../../sim/wrap';
import { intents } from '../input/intents';
import { text } from '../scenes/common';
import { panel, UI, controlClearRight } from '../render/ui';
import { tutorialRoom } from './localServer';
import { DEBUG } from '../base';
import { loadSave, writeSave } from '../save';
import { LESSON_COUNT, tutorialPolicy, crossedTutorialGate, missileOutcome } from './policy';
import type { MissileOutcome } from './policy';
const W = TUNE.world.width, H = TUNE.world.height;
type Point = { x: number; y: number };
export interface GuideView {
 myId: number; predicted: ShipState | null; g: Phaser.GameObjects.Graphics; w: number; h: number;
 toScreen: (x: number, y: number) => { x: number; y: number; scale: number; visible: boolean };
 targets?: { shop: Point | null; upgrade: (Point & { dir?: 'left' | 'right' }) | null; warp: Point | null };
}
export const LESSONS = [
 { title: 'TURNING', blurb: 'No brakes: turn early' },
 { title: 'FIGHTING', blurb: 'Lead your shots, mind the heat' },
 { title: 'LEVELLING', blurb: 'Minerals and upgrade cards' },
 { title: 'THREATS', blurb: 'Beat an incoming missile' },
 { title: 'BANKING', blurb: 'Warp out to keep your haul' },
] as const;
const WHY_MS = 2800;
const ahead = (s: ShipState, d: number, turn = 0): Point => ({ x: wrap(s.x + Math.cos(s.heading + turn) * d, W), y: wrap(s.y + Math.sin(s.heading + turn) * d, H) });
const dist = (a: Point, b: Point) => Math.hypot(wrapDelta(a.x, b.x, W), wrapDelta(a.y, b.y, H));
function controls() {
 if (intents.touch) return { steer: 'Drag the stick to steer', brake: 'pull the stick back over a pad to dock', fire: 'Hold FIRE', dash: 'tap DASH', mine: 'tap MINE', buy: 'Tap a level card', warp: 'Tap WARP' };
 if (intents.pad) {
  const n = intents.padNames, tank = intents.padLayout === 'tank';
  return { steer: tank ? 'Push the left stick left or right to turn' : 'Push the left stick the way you want to fly', brake: tank ? 'pull the left stick back over a pad to dock' : `hold ${n.brake} over a pad to dock`, fire: `Hold ${n.fire}`, dash: `${n.dash} to dash`, mine: `${n.mine} drops a mine`, buy: 'Pick a level card with the D-pad', warp: `Press ${n.warp}` };
 }
 const marker = intents.scheme === 'marker';
 return { steer: marker ? 'Point the mouse to steer' : 'Use A/D to steer', brake: 'hold S over a pad to dock', fire: 'Hold SPACE or left click', dash: 'SHIFT to dash', mine: 'E drops a mine', buy: 'Click a level card, or press 1–3', warp: 'Press R' };
}
const METHOD: Record<Exclude<MissileOutcome, 'hit'>, [string, string]> = {
 shot: ['SHOT DOWN', 'Missiles are fragile: one gun hit destroys one before it reaches you.'],
 mined: ['MINED', 'A mine left behind you blows up missiles chasing you.'],
 outran: ['OUTRAN IT', 'Missiles burn out after 2 seconds. A dash or a sharp turn buys the time.'],
};

export class TutorialGuide {
 objectiveArrows: { kind: string; x: number; y: number }[] = [];
 /** Current lesson, 0..4. */
 lesson = 0;
 /** Play all: go on to the next lesson after each success. */
 sequence = false;
 /** Set when the lesson list should open (the flight scene reads it). */
 wantsExit = false;
 private pilot = 0;
 private title!: Phaser.GameObjects.Text;
 private body!: Phaser.GameObjects.Text;
 private previous: Point | null = null;
 private done = false;
 /** Success shown until this time (ms), then the next lesson or the list. */
 private whyUntil = 0;
 private why: [string, string] | null = null;
 /** A short note after a failed attempt ("Missed, try again"). */
 private note = '';
 private noteUntil = 0;
 // Per-lesson state.
 private ring: Point | null = null;
 private rings = 0;
 private enemy = 0;
 private pickups: number[] = [];
 private upgrades = 0;
 private missile = 0;
 private missileLife = 0;
 private launchAt = 0;
 private hunterAt = 0;
 private overheatSeen = false;

 get policy() { return tutorialPolicy(this.lesson); }
 get finished() { return this.done; }
 private get room() { return tutorialRoom(); }
 private get world() { return this.room.sim; }

 /** Choose the lesson before the flight scene starts. */
 start(lesson: number, sequence: boolean) {
  this.lesson = Math.max(0, Math.min(LESSON_COUNT - 1, lesson));
  this.sequence = sequence;
  this.noteUntil = 0;
  this.reset();
 }

 reset() {
  this.pilot = 0;
  this.done = false;
  this.wantsExit = false;
  this.why = null;
  this.whyUntil = 0;
 }

 syncRules() { this.room.setTutorialRules(this.policy); }

 attach(scene: Phaser.Scene) {
  this.reset();
  this.title = text(scene, 0, 0, '', 12, '#ffd27a').setOrigin(.5, 0).setDepth(955);
  this.body = text(scene, 0, 0, '', 11, '#dfe8ff').setOrigin(.5, 0).setDepth(955).setAlign('center');
  this.syncRules();
  this.room.onTutorialTick = (id, ship, events) => this.advance(id, ship, events);
  scene.events.once('shutdown', () => {
   this.room.onTutorialTick = undefined;
   this.world.clearTutorialRock();
   this.room.setTutorialRules({ shop: false, fire: false, warp: false, minerals: false });
   this.clearStage();
   this.pilot = 0;
  });
 }

 hide() { this.title?.setVisible(false); this.body?.setVisible(false); }
 /** The pilot warped out (lesson 5): mark it done; the end screen shows why. */
 complete() {
  if (!this.done) this.markDone();
  this.done = true; this.objectiveArrows = []; this.hide();
 }
 /** The line the end screen shows after warping out. */
 get endLine() { return 'Warping out banks everything you carry. Die first and you drop it.'; }

 private markDone() {
  const done = new Set(loadSave().lessonsDone ?? []);
  done.add(this.lesson);
  writeSave({ lessonsDone: [...done].sort() });
 }

 private clearStage() {
  for (const id of this.room.tutorialBots) this.room.removeTutorialBot(id);
  for (const id of this.pickups) this.world.pickups.delete(id);
  this.pickups = [];
  this.enemy = 0;
  this.missile = 0;
 }

 private heal(s: ShipState) {
  s.hp = hullCapacity(s, TUNE);
  s.shield = maxShield(s, TUNE);
 }

 private fail(s: ShipState, note: string) {
  this.note = note;
  this.noteUntil = performance.now() + 2600;
  this.enter(s);
 }

 private succeed(why: [string, string]) {
  this.markDone();
  this.why = why;
  this.whyUntil = performance.now() + WHY_MS;
  this.ring = null;
 }

 /** Set up the current lesson's moment around ship s. */
 private enter(s: ShipState) {
  this.clearStage();
  this.why = null;
  this.previous = { x: s.x, y: s.y };
  this.heal(s);
  s.lockdown = 0;
  const L = this.lesson;
  if (L === 0) { this.rings = 0; this.placeRing(s); }
  if (L === 1) {
   this.overheatSeen = false;
   const p = ahead(s, 480, .5);
   this.enemy = this.room.addTutorialBot('drone', p.x, p.y, 'DRONE');
   const d = this.world.ships.get(this.enemy);
   if (d) { d.shield = maxShield(d, TUNE); d.hp = hullCapacity(d, TUNE) * .35; }
  }
  if (L === 2) {
   this.upgrades = upgradeTotal(s);
   const need = Math.max(1, xpForLevel(1, TUNE) - (s.xp ?? 0));
   for (let i = 0; i < 4; i++) {
    const p = ahead(s, 260 + i * 110, (i % 2 ? -1 : 1) * .25);
    this.pickups.push(this.world.spawnPickup('mineral', p.x, p.y, Math.ceil(need / 4) + 1));
   }
  }
  if (L === 3) {
   s.mineTier = Math.max(1, s.mineTier);
   s.mineCharges = Math.max(2, s.mineCharges);
   const p = ahead(s, -950);
   this.enemy = this.room.addTutorialBot('target', p.x, p.y, 'LAUNCHER');
   this.launchAt = performance.now() + 3000;
  }
  if (L === 4) {
   for (let i = 0; i < 3; i++) {
    const p = ahead(s, 240 + i * 120, (i - 1) * .3);
    this.pickups.push(this.world.spawnPickup('mineral', p.x, p.y, 5));
   }
   this.hunterAt = performance.now() + 4000;
  }
  this.syncRules();
 }

 private placeRing(s: ShipState) {
  // A sharp turn well off the nose: ships cannot brake in flight (owner, 19 December 2026), so it
  // takes starting the turn early. It stays outside the cruise turning circle, so it can always be made.
  this.ring = ahead(s, 280, (this.rings % 2 ? -1 : 1) * 1.9);
 }

 private advance(id: number, s: ShipState, events: WorldEvents) {
  if (this.done || s.hp <= 0 || (s.arrival ?? 0) > 0) return;
  if (this.pilot !== id) { this.pilot = id; this.enter(s); return; }
  const now = performance.now();
  if (this.why) {
   if (now < this.whyUntil) return;
   if (this.sequence && this.lesson < LESSON_COUNT - 1) { this.lesson++; this.noteUntil = 0; this.enter(s); }
   else { this.done = true; this.wantsExit = true; }
   return;
  }
  const previous = this.previous ?? s;
  this.previous = { x: s.x, y: s.y };
  const L = this.lesson;
  if (L === 0) {
   if (!this.ring) return;
   if (crossedTutorialGate(previous, s, this.ring, W, H, 75)) {
    if (++this.rings >= 2) this.succeed(['TURNING', 'No brakes: turn early. Boost, then let go to drift: the nose swings round fast.']);
    else this.placeRing(s);
   } else if (dist(s, this.ring) > 900) { this.note = 'Missed. Turn earlier to fly inside it.'; this.noteUntil = now + 2600; this.placeRing(s); }
  } else if (L === 1) {
   if (s.overheated) this.overheatSeen = true;
   if (s.hp < hullCapacity(s, TUNE) * .5) this.heal(s);
   const d = this.world.ships.get(this.enemy);
   if (events.deaths.some((x) => x.id === this.enemy) || !d || d.hp <= 0) this.succeed(['FIGHTING', 'Shields soak damage first, then the hull. Short bursts keep your gun from overheating.']);
   else if (dist(s, d) > 1500) this.fail(s, 'Lost it. Here is a new one.');
  } else if (L === 2) {
   if (upgradeTotal(s) > this.upgrades) { this.succeed(['LEVELLING', 'Minerals level you up mid-run. Every level is one upgrade card.']); return; }
   this.pickups = this.pickups.filter((p) => this.world.pickups.has(p));
   if (!this.pickups.length && !this.cardsReady()) {
    const p = ahead(s, 220);
    this.pickups.push(this.world.spawnPickup('mineral', p.x, p.y, Math.max(1, xpForLevel(1, TUNE) - (s.xp ?? 0)) + 1));
   }
  } else if (L === 3) {
   const launcher = this.world.ships.get(this.enemy);
   if (!launcher || launcher.hp <= 0) { this.fail(s, 'Launcher down. Now beat its missile.'); return; }
   if (!this.missile) {
    if (now >= this.launchAt) {
     // Launch from the launcher's side, close enough that doing nothing gets hit and far enough to react
     // after it appears: turn to face it and shoot, drop a mine (it needs time to arm) or dash aside.
     const W = TUNE.world.width, H = TUNE.world.height;
     const bearing = Math.atan2(wrapDelta(launcher.y, s.y, H), wrapDelta(launcher.x, s.x, W));
     const p = { x: wrap(s.x + Math.cos(bearing) * 900, W), y: wrap(s.y + Math.sin(bearing) * 900, H) };
     Object.assign(launcher, { x: p.x, y: p.y, kx: 0, ky: 0 });
     this.missile = this.world.spawnTutorialMissile(this.enemy, id);
     this.missileLife = this.world.ordnance.get(this.missile)?.life ?? 0;
    }
    return;
   }
   const m = this.world.ordnance.get(this.missile);
   if (m) { this.missileLife = m.life; return; }
   const how = missileOutcome(this.missileLife, events.hits.some((h) => h.id === id && h.by === this.enemy), events.blasts.some((b) => b.kind === 'mine'));
   if (how === 'hit') { this.fail(s, 'Hit. Shoot it, drop a mine behind you, or dash aside.'); return; }
   this.succeed(METHOD[how]);
  } else if (L === 4) {
   s.lockdown = 0;
   if (!this.enemy && now >= this.hunterAt) {
    const p = ahead(s, 650, Math.PI * .8);
    this.enemy = this.room.addTutorialBot('noob', p.x, p.y, 'HUNTER');
   }
   if (s.hp < hullCapacity(s, TUNE) * .25) { this.fail(s, 'Shot down. Warp out sooner, or fight back.'); return; }
   if (this.enemy && events.deaths.some((x) => x.id === this.enemy)) this.succeed(['BANKING', 'You won the fight, but only warping out banks your minerals.']);
  }
 }

 private cardsReady() { return (this.world.cards.get(this.pilot)?.length ?? 0) > 0; }

 private prompt(s: ShipState): string {
  const k = controls(), L = this.lesson;
  if (L === 0) return `${k.steer} into the ring. Start your turn early: ships can't brake in flight.`;
  if (L === 1) return s.overheated || (this.overheatSeen && s.heat > .5) ? 'Overheated! Let go of fire to cool the gun.' : `Aim at the white diamond ahead of the enemy. ${k.fire} in short bursts.`;
  if (L === 2) return this.cardsReady() ? `Level up! ${k.buy}.` : 'Fly through the gold minerals to collect them.';
  if (L === 3) return this.missile ? `Missile! Shoot it, ${k.mine}, or ${k.dash} aside.` : `A missile is coming from behind. Turn to face it and shoot, ${k.mine}, or ${k.dash} aside.`;
  if (s.warping) return 'Keep flying until the warp completes.';
  return this.enemy ? `A hunter! ${k.warp} to warp out and keep your minerals, or fight it.` : 'Collect the minerals. You carry them until you warp out.';
 }

 update(v: GuideView) {
  this.objectiveArrows = []; this.hide(); if (this.done) return;
  const s = this.world.ships.get(v.myId);
  if (!s || s.hp <= 0 || this.pilot !== v.myId) return;
  const now = performance.now();
  const touch = intents.touch, pw = touch ? Math.min(300, v.w * .42) : Math.min(460, v.w - 40);
  const header = this.why ? `✓ ${this.why[0]}` : `LESSON ${this.lesson + 1}/${LESSON_COUNT} · ${LESSONS[this.lesson].title}${this.lesson === 0 ? `  ${this.rings}/2` : ''}`;
  const body = this.why ? this.why[1] : now < this.noteUntil ? `${this.note}\n${this.prompt(s)}` : this.prompt(s);
  this.title.setVisible(true).setFontSize(touch ? 10 : 12).setColor(this.why ? '#7dffc4' : '#ffd27a').setText(header);
  this.body.setVisible(true).setFontSize(touch ? 10 : 12).setWordWrapWidth(pw - 20).setText(body);
  const ph = (touch ? 27 : 31) + this.body.height, px = touch ? 8 + pw / 2 : v.w / 2, py = touch ? v.h - ph - 8 : 84;
  this.title.setPosition(px, py + 6); this.body.setPosition(px, py + (touch ? 20 : 24)); panel(v.g, px - pw / 2, py, pw, ph, this.why ? UI.uiAccent : UI.uiGold);
  if (this.why) return;
  const L = this.lesson;
  if (L === 0 && this.ring) this.drawMark(v, this.ring, 75, 0x7dffc4, 'ring');
  if (L === 1 || L === 3 || L === 4) { const e = this.world.ships.get(this.enemy); if (e && e.hp > 0) this.drawMark(v, e, 60, 0xff6b5e, L === 3 ? 'launcher' : 'enemy'); }
  if (L === 3) { const m = this.world.ordnance.get(this.missile); if (m) this.drawMark(v, m, 30, 0xff9b54, 'missile'); }
  if (L === 2 || L === 4) {
   const near = this.pickups.map((id) => this.world.pickups.get(id)).filter((p): p is NonNullable<typeof p> => !!p).sort((a, b) => dist(s, a) - dist(s, b))[0];
   if (near) this.drawMark(v, near, 40, 0xffd27a, 'minerals');
  }
  if (L === 2 && this.cardsReady()) { const p = v.targets?.upgrade ?? v.targets?.shop; if (p) this.drawUiArrow(v, p, v.targets?.upgrade ? 'upgrade' : 'shop'); }
  if (L === 4 && this.enemy && !s.warping && v.targets?.warp) this.drawUiArrow(v, v.targets.warp, 'warp');
 }
 private drawUiArrow(v: GuideView, at: Point & { dir?: 'left' | 'right' }, kind: string) {
  if (at.dir) { const d = at.dir === 'right' ? 1 : -1, g = v.g; g.lineStyle(3, 0x101e31, 1).lineBetween(at.x - d * 16, at.y, at.x, at.y); g.lineStyle(2, 0xffdb87, 1).lineBetween(at.x - d * 16, at.y, at.x, at.y); g.fillStyle(0xffdb87, 1).fillTriangle(at.x + d * 7, at.y, at.x - d * 3, at.y - 7, at.x - d * 3, at.y + 7); this.objectiveArrows.push({ kind, x: at.x, y: at.y }); return; }
  const g = v.g, y = at.y + 28; g.lineStyle(3, 0x101e31, 1).lineBetween(at.x, y + 16, at.x, y);
  g.lineStyle(2, 0xffdb87, 1).lineBetween(at.x, y + 16, at.x, y);
  g.fillStyle(0xffdb87, 1).fillTriangle(at.x, y - 7, at.x - 7, y + 3, at.x + 7, y + 3);
  this.objectiveArrows.push({ kind, x: at.x, y });
 }
 private drawMark(v: GuideView, at: Point, r: number, colour: number, kind: string) {
  const p = v.toScreen(at.x, at.y), g = v.g;
  if (p.visible && p.x > 20 && p.x < v.w - 20 && p.y > 20 && p.y < v.h - 20) {
   g.lineStyle(2, colour, .8).strokeCircle(p.x, p.y, r * p.scale);
   const a = Math.atan2(p.y - v.h / 2, p.x - v.w / 2), c = Math.cos(a), s = Math.sin(a), x = p.x - c * (r * p.scale + 14), y = p.y - s * (r * p.scale + 14);
   g.lineStyle(3, 0x101e31, 1).lineBetween(x - c * 16, y - s * 16, x, y); g.lineStyle(2, colour, 1).lineBetween(x - c * 16, y - s * 16, x, y);
   g.fillStyle(colour, 1).fillTriangle(x + c * 8, y + s * 8, x - c * 5 - s * 7, y - s * 5 + c * 7, x - c * 5 + s * 7, y - s * 5 - c * 7); this.objectiveArrows.push({ kind, x, y }); return;
  }
  const me = v.predicted; if (!me) return;
  const a = Math.atan2(wrapDelta(at.y, me.y, H), wrapDelta(at.x, me.x, W)), c = Math.cos(a), s = Math.sin(a); let x = v.w / 2 + c * v.w * .38, y = Math.max(108, Math.min(v.h - 32, v.h / 2 + s * v.h * .34));
  if (intents.touch && y > v.h * .4) x = Math.min(x, controlClearRight(v.w, v.h) - 16);
  g.fillStyle(colour, .9); g.fillTriangle(x + c * 12, y + s * 12, x - c * 5 - s * 8, y - s * 5 + c * 8, x - c * 5 + s * 8, y - s * 5 - c * 8);
  this.objectiveArrows.push({ kind, x, y });
 }
}
export const guide = new TutorialGuide();
if (DEBUG) (window as unknown as { __tutorial: unknown }).__tutorial = { guide, room: tutorialRoom };
