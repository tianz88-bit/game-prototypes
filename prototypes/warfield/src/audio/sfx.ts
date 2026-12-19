// Synthesised machine audio (WebAudio, no sound files), in the spirit of Chimera Reels' sfx.ts:
// every gun, engine, explosion and collapse is built from oscillators and filtered noise at play
// time. Sounds are placed relative to the camera focus (volume falls off with distance, stereo pan
// by side), and a voice cap keeps a 32-vehicle firefight from turning into noise or eating CPU.
// The context starts on the first tap or key press, as browsers require.
import { TUNE, type VehicleType, type WeaponKey } from '../../sim/tune';

const SOUND_OF: Record<WeaponKey, VehicleType | null> = {
  cannon: 'tank', hmg: 'apc', autocannon: 'apc', atm: 'heli', gunpod: 'apc', rockets: 'heli', aagun: 'aa', mines: null,
  aamissile: 'heli', sam: 'heli', smoke: null, squaddrop: null,
};
import type { WorldEvent } from '../../sim/world';

const MAX_VOICES = 26;

export class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private voices = 0;
  private last = new Map<string, number>();
  private engine: { type: VehicleType; nodes: AudioNode[]; gain: GainNode; osc: OscillatorNode | null; filt: BiquadFilterNode } | null = null;
  enabled = true;
  /** Listener position (sim metres): the camera focus. */
  lx = 0;
  ly = 0;

  /** Call from a user gesture. Safe to call repeatedly. */
  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const ctx = new AudioContext();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 6;
      this.master = ctx.createGain();
      this.master.gain.value = this.enabled ? TUNE.audio.volume : 0;
      this.master.connect(comp).connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    } catch {
      this.ctx = null;
    }
  }

  get running() { return !!this.ctx && this.ctx.state === 'running'; }

  setEnabled(on: boolean) {
    this.enabled = on;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(on ? TUNE.audio.volume : 0, this.ctx.currentTime, 0.05);
  }

  // ------------------------------------------------------------------ building blocks

  /** Output node for a sound at (x, y), or null when it is too far, muted or over the voice cap. */
  /** Distance from the listener to (x, y), metres. */
  private dist(x: number, y: number) { return Math.hypot(x - this.lx, y - this.ly); }

  private out(x: number | null, y: number | null, vol: number, life: number, key?: string, gapMs = 0, delay = 0): { c: AudioContext; dst: AudioNode; t: number } | null {
    const c = this.ctx;
    if (!c || !this.master || !this.enabled || c.state !== 'running') return null;
    if (this.voices >= MAX_VOICES) return null;
    const now = performance.now();
    if (key && gapMs) {
      if (now - (this.last.get(key) ?? -1e9) < gapMs) return null;
      this.last.set(key, now);
    }
    let gain = vol, pan = 0;
    if (x !== null && y !== null) {
      const dx = x - this.lx, dy = y - this.ly, d = Math.hypot(dx, dy);
      const k = 1 - d / TUNE.audio.hearRange;
      if (k <= 0) return null;
      gain *= k * k;
      pan = Math.max(-0.8, Math.min(0.8, dx / 45));
    }
    const g = c.createGain();
    g.gain.value = gain;
    const p = c.createStereoPanner();
    p.pan.value = pan;
    g.connect(p).connect(this.master);
    this.voices++;
    setTimeout(() => { this.voices--; g.disconnect(); }, (life + delay + 0.1) * 1000);
    return { c, dst: g, t: c.currentTime + delay };
  }

  private tone(o: { c: AudioContext; dst: AudioNode; t: number }, freq: number, dur: number, opt: { type?: OscillatorType; vol?: number; slide?: number; delay?: number } = {}) {
    const t = o.t + (opt.delay ?? 0);
    const osc = o.c.createOscillator();
    const g = o.c.createGain();
    osc.type = opt.type ?? 'square';
    osc.frequency.setValueAtTime(freq, t);
    if (opt.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freq * opt.slide), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(opt.vol ?? 0.3, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(o.dst);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private hiss(o: { c: AudioContext; dst: AudioNode; t: number }, dur: number, opt: { vol?: number; freq?: number; to?: number; q?: number; delay?: number; type?: BiquadFilterType; attack?: number } = {}) {
    if (!this.noise) return;
    const t = o.t + (opt.delay ?? 0);
    const src = o.c.createBufferSource();
    src.buffer = this.noise;
    src.loop = dur > 0.9;
    const f = o.c.createBiquadFilter();
    f.type = opt.type ?? 'bandpass';
    f.frequency.setValueAtTime(opt.freq ?? 1200, t);
    if (opt.to) f.frequency.exponentialRampToValueAtTime(opt.to, t + dur);
    f.Q.value = opt.q ?? 1;
    const g = o.c.createGain();
    const a = opt.attack ?? 0.003;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(opt.vol ?? 0.3, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(o.dst);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  // ------------------------------------------------------------------ sounds

  shot(key: WeaponKey, x: number, y: number, mine: boolean) {
    const boost = mine ? 1.25 : 1;
    // Each weapon borrows its family's sound: shells, rapid fire, missiles and rockets, flak.
    const weapon = SOUND_OF[key];
    if (!weapon) return;
    if (weapon === 'tank') {
      const o = this.out(x, y, 0.9 * boost, 0.9);
      if (!o) return;
      this.tone(o, 95, 0.45, { type: 'sine', vol: 0.9, slide: 0.35 });
      this.hiss(o, 0.6, { vol: 0.7, freq: 1400, to: 180, type: 'lowpass' });
      this.hiss(o, 0.06, { vol: 0.5, freq: 3500, q: 0.7 });
    } else if (weapon === 'apc') {
      const o = this.out(x, y, 0.45 * boost, 0.2, `apc${mine ? 'm' : ''}`, mine ? 0 : 45);
      if (!o) return;
      this.tone(o, 150, 0.07, { type: 'square', vol: 0.35, slide: 0.5 });
      this.hiss(o, 0.09, { vol: 0.5, freq: 1700, q: 0.9 });
    } else if (weapon === 'heli') {
      const o = this.out(x, y, 0.55 * boost, 0.6, `rk${mine ? 'm' : ''}`, 60);
      if (!o) return;
      this.hiss(o, 0.45, { vol: 0.5, freq: 500, to: 2600, q: 1.5, attack: 0.04 });
      this.tone(o, 210, 0.12, { type: 'sawtooth', vol: 0.15, slide: 0.6 });
    } else {
      const o = this.out(x, y, 0.45 * boost, 0.2, `aa${mine ? 'm' : ''}`, mine ? 0 : 50);
      if (!o) return;
      this.tone(o, 320, 0.05, { type: 'square', vol: 0.25, slide: 0.6 });
      this.hiss(o, 0.07, { vol: 0.45, freq: 2600, q: 1.2 });
    }
  }

  rifle(x: number, y: number) {
    const o = this.out(x, y, 0.16, 0.08, 'rifle', 55);
    if (!o) return;
    this.hiss(o, 0.04, { vol: 0.6, freq: 3000 + Math.random() * 800, q: 1.5 });
  }

  /**
   * A blast. Close by it cracks; further off the crack drops away, the rumble is darker and it
   * arrives after the flash (sound travels at audio.soundSpeed, capped at 0.2 s so a far fight
   * never feels out of step).
   */
  boom(x: number, y: number, size: number) {
    const d = this.dist(x, y), A = TUNE.audio;
    const far = Math.max(0, Math.min(1, (d - A.muffleFromM) / Math.max(1, A.hearRange - A.muffleFromM)));
    const o = this.out(x, y, Math.min(1.2, 0.35 + size * 0.15), 1.6, 'boom', 30, Math.min(0.2, d / Math.max(1, A.soundSpeed)));
    if (!o) return;
    this.tone(o, 70 - far * 18, 0.6 + far * 0.25, { type: 'sine', vol: 0.9, slide: 0.4 });
    this.hiss(o, 0.4 + size * 0.15 + far * 0.3, { vol: 0.8, freq: 900 - far * 520, to: 120 - far * 50, type: 'lowpass' });
    if (far < 0.6) this.hiss(o, 0.15, { vol: 0.4 * (1 - far / 0.6), freq: 2400, q: 0.6, delay: 0.01 });
  }

  collapse(x: number, y: number, size: number) {
    const o = this.out(x, y, Math.min(1.3, 0.6 + size * 0.02), 3.4);
    if (!o) return;
    this.hiss(o, 3, { vol: 0.9, freq: 260, to: 70, type: 'lowpass', attack: 0.15 });
    this.tone(o, 45, 1.6, { type: 'sine', vol: 0.6, slide: 0.6 });
    for (let i = 0; i < 7; i++) this.hiss(o, 0.25, { vol: 0.35, freq: 600 + Math.random() * 1500, q: 2, delay: 0.2 + Math.random() * 1.8 });
  }

  /** A commander ability: a rising chime, coloured by what it does (repair, pulse, flares, ...). */
  ability(cmd: number, x: number, y: number) {
    const o = this.out(x, y, 0.55, 1.2, `ab${cmd}`, 100);
    if (!o) return;
    const base = [330, 392, 523, 262, 440, 196, 294, 587][cmd] ?? 330;
    [1, 1.25, 1.5].forEach((m, i) => this.tone(o, base * m, 0.16, { type: cmd === 5 ? 'square' : 'triangle', vol: 0.4, delay: i * 0.06 }));
    if (cmd === 3) this.tone(o, 880, 0.9, { type: 'sine', vol: 0.3, slide: 0.5, delay: 0.15 }); // sonar ping
    if (cmd === 7) for (let i = 0; i < 4; i++) this.hiss(o, 0.25, { vol: 0.4, freq: 3000, q: 1, delay: i * 0.07 }); // flares
    if (cmd === 1) this.hiss(o, 0.5, { vol: 0.3, freq: 5000, q: 4, delay: 0.1 }); // welding fizz
  }

  /** A smoke screen: a soft pop and a long hiss. */
  smokePop(x: number, y: number) {
    const o = this.out(x, y, 0.6, 1.4, 'smoke', 200);
    if (!o) return;
    this.tone(o, 120, 0.12, { type: 'sine', vol: 0.5, slide: 0.5 });
    this.hiss(o, 1.2, { vol: 0.5, freq: 1200, to: 400, type: 'lowpass', attack: 0.05 });
  }

  /** A loadout swap in the home yard: a quick rising refit chime. */
  swap(x: number, y: number) {
    const o = this.out(x, y, 0.5, 0.6, 'swap', 150);
    if (!o) return;
    this.tone(o, 440, 0.08, { type: 'triangle', vol: 0.4 });
    this.tone(o, 660, 0.1, { type: 'triangle', vol: 0.4, delay: 0.07 });
    this.hiss(o, 0.25, { vol: 0.3, freq: 2400, to: 900, type: 'lowpass' });
  }

  /** A squad drop: the rear door clanks and boots hit the ground. */
  squadDrop(x: number, y: number) {
    const o = this.out(x, y, 0.5, 0.8, 'squad', 200);
    if (!o) return;
    this.tone(o, 140, 0.15, { type: 'square', vol: 0.3, slide: 0.6 });
    for (let i = 0; i < 4; i++) this.hiss(o, 0.05, { vol: 0.35, freq: 700, q: 1, delay: 0.15 + i * 0.07 });
  }

  /** A prop going down: metal crunch (car), wood snap (fence), thud (wall, sandbags). */
  crunch(x: number, y: number, kind: string) {
    const o = this.out(x, y, 0.45, 0.6, 'prop', 70);
    if (!o) return;
    if (kind === 'car') {
      this.hiss(o, 0.35, { vol: 0.6, freq: 1800, to: 500, q: 1.5 });
      this.tone(o, 160, 0.25, { type: 'square', vol: 0.25, slide: 0.5 });
    } else if (kind === 'fence') {
      for (let i = 0; i < 3; i++) this.hiss(o, 0.05, { vol: 0.45, freq: 2600 + i * 500, q: 3, delay: i * 0.04 });
    } else {
      this.tone(o, 85, 0.3, { type: 'sine', vol: 0.6, slide: 0.5 });
      this.hiss(o, 0.4, { vol: 0.5, freq: 500, to: 150, type: 'lowpass' });
    }
  }

  /** A point flipped: rising for us, falling for them. */
  point(good: boolean) {
    const o = this.out(null, null, 0.35, 0.7, 'point', 200);
    if (!o) return;
    const notes = good ? [523, 659, 784] : [523, 415, 330];
    notes.forEach((f, i) => this.tone(o, f, 0.18, { type: 'triangle', vol: 0.5, delay: i * 0.09 }));
  }

  /** Round end: a rising fanfare for a win, a falling one for a loss, and for a draw (TDM, owner
   *  12 Dec 2026) two even phrases that end where they began. */
  round(outcome: 'won' | 'lost' | 'draw') {
    const o = this.out(null, null, 0.5, 1.6);
    if (!o) return;
    const notes = outcome === 'won' ? [392, 523, 659, 784, 1047] : outcome === 'draw' ? [440, 523, 440, 523, 440] : [440, 392, 349, 294];
    notes.forEach((f, i) => this.tone(o, f, 0.3, { type: 'square', vol: 0.25, delay: i * 0.13 }));
  }

  /** You destroyed a vehicle. */
  confirm() {
    const o = this.out(null, null, 0.35, 0.3);
    if (!o) return;
    this.tone(o, 880, 0.08, { type: 'triangle', vol: 0.5 });
    this.tone(o, 1320, 0.12, { type: 'triangle', vol: 0.45, delay: 0.07 });
  }

  /** Your vehicle was destroyed. */
  down() {
    const o = this.out(null, null, 0.45, 0.9);
    if (!o) return;
    this.tone(o, 300, 0.7, { type: 'sawtooth', vol: 0.3, slide: 0.25 });
  }

  spawn() {
    const o = this.out(null, null, 0.3, 0.5);
    if (!o) return;
    this.tone(o, 110, 0.35, { type: 'sawtooth', vol: 0.3, slide: 2.2 });
  }

  /** A trigger pulled on an empty weapon. */
  dry() {
    const o = this.out(null, null, 0.3, 0.1);
    if (!o) return;
    this.tone(o, 180, 0.05, { type: 'square', vol: 0.25 });
  }

  click() {
    const o = this.out(null, null, 0.3, 0.1);
    if (!o) return;
    this.tone(o, 900, 0.04, { type: 'triangle', vol: 0.4 });
  }

  /** Every world event that makes a sound. `resolve` gives a collapsing building's centre and size. */
  event(e: WorldEvent, me: { player: number; side: number; vehicle: number }, resolve: (id: number) => { x: number; y: number; size: number; kind: string } | null) {
    switch (e.k) {
      case 'shot': this.shot(e.weapon, e.x, e.y, Math.hypot(e.x - this.lx, e.y - this.ly) < 4); break;
      case 'tracer': this.rifle(e.x0, e.y0); break;
      case 'boom': this.boom(e.x, e.y, e.size); break;
      case 'collapse': { const b = resolve(e.id); if (b) { if (b.kind === 'building') this.collapse(b.x, b.y, b.size); else this.crunch(b.x, b.y, b.kind); } break; }
      case 'point': if (e.owner) this.point(e.owner === me.side); break;
      case 'ability': this.ability(e.c, e.x, e.y); break;
      case 'smoke': this.smokePop(e.x, e.y); break;
      case 'squad': this.squadDrop(e.x, e.y); break;
      case 'swap': this.swap(e.x, e.y); break;
      case 'round': this.round(e.winner === 0 ? 'draw' : e.winner === me.side ? 'won' : 'lost'); break;
      case 'kill':
        if (e.type === 'creep') break;
        if (e.victim === me.player) this.down();
        else if (e.killer === me.player) this.confirm();
        break;
      default: break;
    }
  }

  // ------------------------------------------------------------------ engine

  /** Your own vehicle's engine: a loop whose pitch follows speed. null stops it. */
  setEngine(type: VehicleType | null, speed01: number) {
    const c = this.ctx;
    if (!c || !this.master) return;
    if (this.engine && this.engine.type !== type) {
      const old = this.engine;
      old.gain.gain.setTargetAtTime(0, c.currentTime, 0.08);
      setTimeout(() => old.nodes.forEach((n) => { try { (n as OscillatorNode).stop?.(); } catch { /* already stopped */ } n.disconnect(); }), 400);
      this.engine = null;
    }
    if (!type) return;
    if (!this.engine) this.engine = this.makeEngine(c, type);
    const e = this.engine;
    const s = Math.max(0, Math.min(1, speed01));
    const t = c.currentTime;
    const base = type === 'heli' ? 0 : type === 'tank' ? 34 : type === 'apc' ? 52 : 42;
    if (e.osc) e.osc.frequency.setTargetAtTime(base * (1 + s * 0.9), t, 0.15);
    e.filt.frequency.setTargetAtTime((type === 'heli' ? 500 : 260) + s * 700, t, 0.15);
    e.gain.gain.setTargetAtTime(TUNE.audio.engine * (0.55 + s * 0.45), t, 0.1);
  }

  private makeEngine(c: AudioContext, type: VehicleType) {
    const gain = c.createGain();
    gain.gain.value = 0;
    gain.connect(this.master!);
    const filt = c.createBiquadFilter();
    filt.type = 'lowpass';
    filt.connect(gain);
    const nodes: AudioNode[] = [gain, filt];
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    nodes.push(src);
    let osc: OscillatorNode | null = null;
    if (type === 'heli') {
      // Rotor: noise chopped by a fast amplitude wobble.
      const chop = c.createGain();
      chop.gain.value = 0.5;
      const lfo = c.createOscillator();
      lfo.frequency.value = 15;
      const depth = c.createGain();
      depth.gain.value = 0.5;
      lfo.connect(depth).connect(chop.gain);
      src.connect(chop).connect(filt);
      lfo.start();
      nodes.push(chop, lfo, depth);
    } else {
      osc = c.createOscillator();
      osc.type = 'sawtooth';
      const og = c.createGain();
      og.gain.value = 0.6;
      osc.connect(og).connect(filt);
      const ng = c.createGain();
      ng.gain.value = type === 'tank' || type === 'aa' ? 0.5 : 0.25;
      src.connect(ng).connect(filt);
      osc.start();
      nodes.push(osc, og, ng);
    }
    src.start();
    return { type, nodes, gain, osc, filt };
  }
}

export const sfx = new Sfx();
