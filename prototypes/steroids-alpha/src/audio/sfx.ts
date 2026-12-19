// Sampled Web Audio with the lightweight synth retained for slow or failed downloads.
import { drive, prepare, sample, selectMusic, stopEngine } from './score';
// Phones only allow audio after a tap, so the context starts (or resumes) on the first gesture.
// Volumes live in client.tune.json audio.*; the player's mute choice is saved (Settings, or M).
import { clientTune } from '../clientTune';
import { loadSave, writeSave } from '../save';

type Recipe =
  | 'shot' | 'hitShield' | 'hitHull' | 'kill' | 'hurt' | 'shieldBreak' | 'explosion' | 'rock' | 'blast' | 'ram'
  | 'pickup' | 'levelUp' | 'dash' | 'missile' | 'mine'
  | 'beep' | 'beepHigh' | 'fight' | 'victory' | 'defeat' | 'draw' | 'tap';

const fallback = {
  drone: 'shot', ciws: 'shot', spread: 'shot', chain: 'missile', gravity: 'mine', equip: 'tap', purchase: 'tap',
  shieldDamage: 'hurt', fuel: 'pickup', salvage: 'pickup', turn: 'dash', boost: 'dash', warp: 'dash', evolve: 'levelUp',
} as const;
export type SoundName = Recipe | keyof typeof fallback;
interface PlayOptions {
  /** -1 (left) to 1 (right). */
  pan?: number;
  /** Extra volume factor, 0..1 (distance, remote ships). */
  volume?: number;
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noise: AudioBuffer | null = null;
const saved = loadSave();
let muted = saved.muted === true;
export type Channel = 'music' | 'sfx';
const buses: Partial<Record<Channel, GainNode>> = {};
const clampLevel = (n: number) => Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 100;
const mix = {
  music: { level: clampLevel(saved.musicVolume ?? 100), muted: saved.musicMuted === true },
  sfx: { level: clampLevel(saved.sfxVolume ?? 100), muted: saved.sfxMuted === true },
};
export function channelState(id: Channel) { return { ...mix[id] }; }
function level(id: Channel) { return mix[id].muted ? 0 : mix[id].level / 100; }
export function changeChannel(id: Channel, action: -1 | 0 | 1) {
  const channel = mix[id];
  if (action === 0) channel.muted = !channel.muted;
  else {
    channel.level = clampLevel(channel.level + action * 10);
    channel.muted = false;
  }
  writeSave({ musicVolume: mix.music.level, musicMuted: mix.music.muted,
    sfxVolume: mix.sfx.level, sfxMuted: mix.sfx.muted });
  if (ctx) buses[id]?.gain.setTargetAtTime(level(id), ctx.currentTime, .015);
}
const voices = new Map<string, number>();
const lastAt = new Map<string, number>();

function context(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = (globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
    master = ctx.createGain();
    master.gain.value = muted ? 0 : clientTune.audio.master;
    for (const id of ['music', 'sfx'] as const) {
      const bus = buses[id] = ctx.createGain();
      bus.gain.value = level(id);
      bus.connect(master);
    }
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -7;
    limiter.knee.value = 5;
    limiter.ratio.value = 10;
    limiter.attack.value = .003;
    limiter.release.value = .16;
    master.connect(limiter).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  } catch {
    ctx = null;
  }
  return ctx;
}

/** Start (or resume) audio: on a tap, click or key, and on a gamepad press (main.ts). */
export function unlockAudio(): void {
  const c = context();
  if (c && master && !muted) prepare(c, buses.music!);
  if (c && !document.hidden && c.state !== 'running') void c.resume().catch(() => {});
}

/**
 * Sound is on but the browser has not let it start. A gamepad press does not count as a gesture in
 * most browsers, so a player on a controller alone hears nothing until one click, tap or key.
 */
export function audioWaiting(): boolean {
  return !muted && (!ctx || ctx.state !== 'running');
}

/** Start (or resume) audio on the first tap, click or key: browsers block it before a gesture. */
export function installAudioUnlock(): void {
  const unlock = unlockAudio;
  document.addEventListener('visibilitychange', () => {
    if (!ctx) return;
    if (document.hidden) void ctx.suspend().catch(() => {});
    else unlock();
  });
  for (const type of ['pointerdown', 'touchend', 'keydown'] as const) addEventListener(type, unlock, { capture: true, passive: true });
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(on: boolean): void {
  muted = on;
  writeSave({ muted: on });
  if (!on && ctx && master) prepare(ctx, buses.music!);
  if (master && ctx) master.gain.setTargetAtTime(on ? 0 : clientTune.audio.master, ctx.currentTime, 0.02);
}

export function flightMusic(flying: boolean) {
  stopEngine();
  selectMusic(flying ? 'combat' : 'hangar');
  if (!muted && ctx && master) prepare(ctx, buses.music!);
  previousBoost = false;
  previousTurn = 0;
}

let previousBoost = false, previousTurn = 0, lastJet = -1;
export function engineSound(thrust: number | null, turn: number) {
  if (thrust === null || muted || !ctx || !master || ctx.state !== 'running') {
    stopEngine();
    previousBoost = false;
    previousTurn = 0;
    return;
  }
  drive(ctx, buses.sfx!, Math.max(-1, Math.min(1, thrust)));
  const boost = thrust > .35, side = Math.abs(turn) > .35 ? Math.sign(turn) : 0;
  if (boost && !previousBoost) play('boost');
  else if (side && side !== previousTurn && ctx.currentTime - lastJet > .28) {
    play('turn', { pan: -side * .62, volume: .52 });
    lastJet = ctx.currentTime;
  }
  previousTurn = side;
  previousBoost = boost;
}

/** Envelope helper: a gain node that rises in `attack` s, then decays to silence by `length` s. */
function envelope(c: AudioContext, out: AudioNode, at: number, peak: number, attack: number, length: number): GainNode {
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  g.connect(out);
  return g;
}

function tone(c: AudioContext, out: AudioNode, at: number, type: OscillatorType, from: number, to: number, peak: number, length: number, attack = 0.005): number {
  const o = c.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, at);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + length);
  o.connect(envelope(c, out, at, peak, attack, length));
  o.start(at);
  o.stop(at + length + 0.02);
  return length;
}

function hiss(c: AudioContext, out: AudioNode, at: number, filter: BiquadFilterType, from: number, to: number, peak: number, length: number, attack = 0.005, q = 0.8): number {
  const s = c.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(from, at);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, to), at + length);
  s.connect(f);
  f.connect(envelope(c, out, at, peak, attack, length));
  s.start(at, Math.random() * 0.5);
  s.stop(at + length + 0.02);
  return length;
}

/** Each recipe schedules its sound from `at` and returns how long it lasts (s). r: pitch jitter. */
const RECIPES: Record<Recipe, (c: AudioContext, out: AudioNode, at: number, r: number) => number> = {
  // Gunshot: a bright snap, a short crack of noise and a low thump underneath, so it has weight.
  shot: (c, o, t, r) => Math.max(tone(c, o, t, 'square', 1150 * r, 320 * r, 0.15, 0.08), hiss(c, o, t, 'bandpass', 4200 * r, 1400, 0.16, 0.045, 0.002, 1.2), tone(c, o, t, 'sine', 190 * r, 70, 0.3, 0.07, 0.002)),
  // Our shot hit a shield: a clear metallic ting that rings briefly.
  hitShield: (c, o, t, r) => Math.max(tone(c, o, t, 'sine', 2650 * r, 2450 * r, 0.3, 0.16, 0.002), tone(c, o, t, 'triangle', 3950 * r, 3700 * r, 0.12, 0.07, 0.002), hiss(c, o, t, 'highpass', 6500, 5000, 0.14, 0.03, 0.001)),
  // Our shot hit the hull: a heavy thud with a crunch on top.
  hitHull: (c, o, t, r) => Math.max(tone(c, o, t, 'sine', 150 * r, 50, 0.7, 0.16, 0.002), hiss(c, o, t, 'lowpass', 3200 * r, 280, 0.5, 0.1, 0.001), tone(c, o, t, 'square', 560 * r, 170, 0.12, 0.05, 0.001)),
  // We destroyed a ship: a rising two-note sting over the explosion.
  kill: (c, o, t) => { tone(c, o, t, 'triangle', 784, 784, 0.32, 0.1); tone(c, o, t + 0.08, 'triangle', 1175, 1175, 0.34, 0.32); return tone(c, o, t + 0.08, 'sawtooth', 587, 587, 0.08, 0.3, 0.01) + 0.08; },
  hurt: (c, o, t, r) => Math.max(tone(c, o, t, 'sawtooth', 160 * r, 60, 0.45, 0.18), hiss(c, o, t, 'lowpass', 1800, 300, 0.35, 0.14)),
  // A shield breaking: a glassy shatter, a falling three-note chime and a dropping tone.
  shieldBreak: (c, o, t, r) => { [1760, 1319, 988].forEach((f, i) => tone(c, o, t + i * 0.045, 'triangle', f * r, f * r * 0.97, 0.2, 0.14, 0.002)); return Math.max(hiss(c, o, t, 'bandpass', 7200 * r, 1100, 0.55, 0.4, 0.002, 3), tone(c, o, t, 'sine', 1500 * r, 220, 0.32, 0.38), 0.25); },
  explosion: (c, o, t, r) => Math.max(hiss(c, o, t, 'lowpass', 2400 * r, 90, 0.9, 0.75, 0.004), tone(c, o, t, 'sine', 110 * r, 34, 0.8, 0.6)),
  rock: (c, o, t, r) => Math.max(hiss(c, o, t, 'lowpass', 1500 * r, 160, 0.45, 0.3), tone(c, o, t, 'triangle', 180 * r, 70, 0.25, 0.2)),
  blast: (c, o, t, r) => Math.max(hiss(c, o, t, 'lowpass', 3000 * r, 140, 0.7, 0.45, 0.003), tone(c, o, t, 'sine', 150 * r, 45, 0.5, 0.35)),
  ram: (c, o, t, r) => Math.max(tone(c, o, t, 'sine', 90 * r, 40, 0.9, 0.3), hiss(c, o, t, 'lowpass', 900, 120, 0.5, 0.22)),
  pickup: (c, o, t, r) => { tone(c, o, t, 'sine', 1046 * r, 1046 * r, 0.22, 0.08); return tone(c, o, t + 0.06, 'sine', 1568 * r, 1568 * r, 0.22, 0.12); },
  levelUp: (c, o, t) => { [523, 659, 784, 1046].forEach((f, i) => tone(c, o, t + i * 0.07, 'triangle', f, f, 0.3, 0.22)); return 0.5; },
  dash: (c, o, t, r) => hiss(c, o, t, 'bandpass', 500 * r, 3800 * r, 0.55, 0.32, 0.03, 1.2),
  missile: (c, o, t, r) => Math.max(hiss(c, o, t, 'bandpass', 900 * r, 2600, 0.4, 0.45, 0.02, 1), tone(c, o, t, 'sawtooth', 220 * r, 520 * r, 0.12, 0.35)),
  mine: (c, o, t, r) => { tone(c, o, t, 'square', 880 * r, 880 * r, 0.14, 0.05); return tone(c, o, t + 0.09, 'square', 660 * r, 660 * r, 0.14, 0.06); },
  beep: (c, o, t) => tone(c, o, t, 'sine', 660, 660, 0.35, 0.14),
  beepHigh: (c, o, t) => tone(c, o, t, 'sine', 990, 990, 0.45, 0.3),
  fight: (c, o, t) => { [392, 494, 587].forEach((f) => tone(c, o, t, 'sawtooth', f, f * 1.02, 0.16, 0.55, 0.01)); return hiss(c, o, t, 'highpass', 3000, 6000, 0.15, 0.3); },
  victory: (c, o, t) => { [523, 659, 784, 1046, 1318].forEach((f, i) => tone(c, o, t + i * 0.11, 'triangle', f, f, 0.32, 0.4)); return 0.9; },
  defeat: (c, o, t) => { [523, 466, 392, 311].forEach((f, i) => tone(c, o, t + i * 0.16, 'triangle', f, f * 0.98, 0.3, 0.45)); return 1.0; },
  draw: (c, o, t) => { [523, 523, 392].forEach((f, i) => tone(c, o, t + i * 0.14, 'triangle', f, f, 0.28, 0.3)); return 0.7; },
  tap: (c, o, t) => tone(c, o, t, 'sine', 1800, 1200, 0.12, 0.03),
};

/**
 * Play a sound. Drops it when muted, before the first gesture, while too many copies already play
 * (audio.maxVoices per sound) or if the same sound started a moment ago, so a big fight stays clear.
 */
export function play(name: SoundName, opts: PlayOptions = {}): void {
  const a = clientTune.audio;
  if (muted || !ctx || ctx.state !== 'running' || !master || !noise) return;
  const recipe = name in fallback ? fallback[name as keyof typeof fallback] : name as Recipe;
  const volume = (opts.volume ?? 1) * ((a.sounds as Record<string, number>)[recipe] ?? 1);
  if (volume < 0.03) return;
  const now = ctx.currentTime;
  // Share a pulse across simultaneous mounts, without letting distant ships mask ours.
  const turret = name === 'ciws' || name === 'drone';
  const key = turret && (opts.volume ?? 1) < 1 ? name + '-remote' : name;
  const minGap = Math.max(a.minGapSeconds, name === 'boost' ? .3 : turret ? .045 : 0);
  if ((voices.get(key) ?? 0) >= a.maxVoices || now - (lastAt.get(key) ?? -1) < minGap) return;
  lastAt.set(key, now);
  const gain = ctx.createGain();
  gain.gain.value = volume;
  if (opts.pan && ctx.createStereoPanner) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, opts.pan));
    gain.connect(p);
    p.connect(buses.sfx!);
  } else gain.connect(buses.sfx!);
  const jitter = 1 + (Math.random() * 2 - 1) * a.pitchJitter;
  const length = sample(ctx, gain, name, jitter) || (name === 'ciws' || name === 'drone'
    ? hiss(ctx, gain, now + .005, 'bandpass', 1850 * jitter, 610, .09, name === 'ciws' ? .073 : .044)
    : RECIPES[recipe](ctx, gain, now + 0.005, jitter));
  voices.set(key, (voices.get(key) ?? 0) + 1);
  setTimeout(() => { voices.set(key, Math.max(0, (voices.get(key) ?? 1) - 1)); try { gain.disconnect(); } catch { /* done */ } }, (length + 0.1) * 1000);
}

/** Volume and pan for a sound at a screen position: quieter with distance from the centre, silent off screen. */
export function spatial(x: number, y: number, w: number, h: number, visible = true): PlayOptions {
  if (!visible) return { volume: 0 };
  const dx = (x - w / 2) / (w / 2), dy = (y - h / 2) / (h / 2), d = Math.hypot(dx, dy);
  return { pan: Math.max(-1, Math.min(1, dx)) * 0.8, volume: Math.max(0, 1 - d * 0.6) * clientTune.audio.others };
}
