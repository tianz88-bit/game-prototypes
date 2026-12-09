// 2D convoy title intro (owner trial, 9 Dec 2026, from codex's layered art e4cfc452): codex's
// painted boulevard (loose/intro-boulevard.webp) with the tank, APC, AA and heli as separate
// transparent layers (loose/intro-<name>.png). Each layer starts at 60% of its final size and
// offset from the vanishing point and grows to its final place over `intro.growSec`; the heli
// drifts on its own; ground vehicles get separate contact shadows; dust and smoke drift behind.
// Then the WARFIELD logo lands (the HUD draws it) and the game fades in. Everything is painted into
// the HUD canvas through `backdrop`; the WebGL view behind it is an empty black scene.
// Without the art, flat placeholder shapes stand in (placeholder-first).
import * as THREE from 'three';
import { TUNE } from '../../sim/tune';
import type { TitleOverlay } from './hud';

type Name = 'tank' | 'apc' | 'aa' | 'heli';
/** Final bottom-centre (x, y) and width, as fractions of the screen (codex's layout). */
interface Slot { x: number; y: number; w: number }
const DESKTOP: Record<Name, Slot> = {
  tank: { x: 0.49, y: 0.82, w: 0.225 }, apc: { x: 0.30, y: 0.745, w: 0.16 }, aa: { x: 0.685, y: 0.732, w: 0.15 }, heli: { x: 0.18, y: 0.46, w: 0.16 },
};
/** Portrait phones: flankers wider apart and everything larger (tank about a third of the width). */
const PHONE: Record<Name, Slot> = {
  tank: { x: 0.51, y: 0.80, w: 0.33 }, apc: { x: 0.19, y: 0.74, w: 0.235 }, aa: { x: 0.81, y: 0.73, w: 0.22 }, heli: { x: 0.24, y: 0.47, w: 0.235 },
};
/** Vanishing point the layers grow from. */
const VP = { x: 0.5, y: 0.61 };
/** Draw order: far flankers, the tank in front, the heli above all. */
const ORDER: Name[] = ['aa', 'apc', 'tank', 'heli'];
/** Placeholder colours and aspect (height / width) while the art is missing. */
const STAND_IN: Record<Name, [string, number]> = { tank: ['#3f6fb0', 0.69], apc: ['#4a78b4', 0.61], aa: ['#3c67a3', 0.78], heli: ['#5583bf', 0.63] };

const art = new Map<string, HTMLImageElement>();
let loading = false;
/** True once the manifest is read and every listed intro layer has loaded or failed. */
let settled = false;

/** Loads the intro layers listed in the packed art manifest (once). */
function loadArt() {
  if (loading) return;
  loading = true;
  fetch('assets/manifest.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? r.json() : []))
    .then((list: { path: string; hash?: string }[]) => {
      let pending = 0;
      const done = () => { if (--pending === 0) settled = true; };
      for (const e of Array.isArray(list) ? list : []) {
        const m = /^loose\/intro-([a-z]+)\.(png|webp)$/.exec(e.path);
        if (!m) continue;
        pending++;
        const img = new Image();
        img.onload = () => { art.set(m[1], img); done(); };
        img.onerror = done;
        img.src = `assets/${e.path}${e.hash ? `?v=${e.hash.slice(0, 10)}` : ''}`;
      }
      if (pending === 0) settled = true;
    })
    .catch(() => { settled = true; /* placeholders stay */ });
}

/** How many intro layers have loaded (tests read it). */
export const convoyArtCount = () => art.size;

interface Puff { x: number; y: number; r: number; vx: number; vy: number; grow: number; a: number; dark: boolean; t0: number; follow?: Name; side?: number }

const easeOut = (p: number) => 1 - Math.pow(1 - p, 3);

export class ConvoyIntro {
  /** Empty: the intro is painted into the HUD canvas, over black. */
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.1, 10);
  private t = 0;
  /** Seconds spent waiting for the art before the convoy starts (it holds on black meanwhile). */
  private wait = 0;
  private started = false;
  private outT: number | null = null;
  private done = false;
  private portrait = false;
  private readonly puffs: Puff[] = [];

  constructor() {
    this.scene.background = new THREE.Color('#000000');
    loadArt();
    // Smoke columns far behind the convoy, and dust kicked up behind each ground vehicle.
    let k = 1;
    const rnd = () => { k = (k * 16807) % 2147483647; return k / 2147483647; };
    for (let i = 0; i < 10; i++) this.puffs.push({ x: 0.12 + rnd() * 0.2, y: 0.5 - i * 0.035, r: 0.06 + rnd() * 0.05, vx: 0.004, vy: -0.01, grow: 0.025, a: 0.75, dark: true, t0: i * 0.12 });
    for (let i = 0; i < 8; i++) this.puffs.push({ x: 0.78 + rnd() * 0.12, y: 0.53 - i * 0.03, r: 0.04 + rnd() * 0.03, vx: -0.003, vy: -0.008, grow: 0.022, a: 0.65, dark: true, t0: 0.3 + i * 0.15 });
    // Sample equal travel distances. Invert the eased approach to get each emission time.
    for (const n of ['tank', 'apc', 'aa'] as const) {
      for (let distance = rnd() * 0.06; distance < 1; distance += 0.09 + rnd() * 0.06) {
        const t0 = TUNE.intro.growSec * (1 - Math.cbrt(1 - distance));
        for (const side of [-1, 1]) this.puffs.push({
          x: 0, y: 0, r: n === 'apc' ? 0.012 : 0.019, vx: side * (0.009 + rnd() * 0.008),
          vy: -0.008, grow: 0.022, a: 0.26 + rnd() * 0.12, dark: false, t0, follow: n, side,
        });
      }
    }
  }

  get active() { return !this.done; }

  /** Seconds since the intro started (tests read it). */
  get time() { return this.t; }

  skip() { if (this.outT === null) this.outT = 0; }

  resize(w: number, h: number) { this.portrait = h > w; }

  update(dt: number) {
    if (this.done) return;
    const I = TUNE.intro;
    // Hold on black until every layer has arrived, so a slow phone connection never plays the
    // convoy as half placeholder boxes. If the art is still missing after artWaitSec the intro
    // is dropped and the game starts. With no art listed at all, the placeholders play.
    if (!this.started) {
      this.wait += dt;
      if (settled) this.started = true;
      else if (this.wait >= I.artWaitSec) { this.done = true; return; }
      if (this.outT === null) return;
    }
    this.t += dt;
    if (this.outT === null && this.t >= I.growSec + I.logoSec + I.holdSec) this.outT = 0;
    if (this.outT !== null) { this.outT += dt; if (this.outT >= I.fadeSec) this.done = true; }
  }

  /** Growth 0.6 .. 1 of each layer at time t. */
  private grow(): number { return 0.6 + 0.4 * easeOut(Math.min(1, this.t / TUNE.intro.growSec)); }

  /** Paints the boulevard, smoke, shadows and the convoy into the HUD canvas (logical pixels). */
  private paint(c: CanvasRenderingContext2D, W: number, H: number) {
    const g = this.grow(), slots = this.portrait ? PHONE : DESKTOP;
    // The boulevard covers the screen and pushes in slowly about the vanishing point.
    const bg = art.get('boulevard');
    c.save();
    const push = 1 + 0.06 * easeOut(Math.min(1, this.t / (TUNE.intro.growSec + TUNE.intro.logoSec + TUNE.intro.holdSec)));
    c.translate(W * VP.x, H * VP.y); c.scale(push, push); c.translate(-W * VP.x, -H * VP.y);
    if (bg) {
      const s = Math.max(W / bg.naturalWidth, H / bg.naturalHeight);
      const bw = bg.naturalWidth * s, bh = bg.naturalHeight * s;
      // Keep the picture's vanishing point (.5, .61) on the screen's.
      c.drawImage(bg, W * VP.x - bw * VP.x, H * VP.y - bh * VP.y, bw, bh);
    } else {
      const sky = c.createLinearGradient(0, 0, 0, H * VP.y);
      sky.addColorStop(0, '#2b2d30'); sky.addColorStop(1, '#6a5a48');
      c.fillStyle = sky; c.fillRect(0, 0, W, H * VP.y);
      c.fillStyle = '#4b4339'; c.fillRect(0, H * VP.y, W, H * (1 - VP.y));
      c.fillStyle = '#5c5a56';
      c.beginPath(); c.moveTo(W * 0.48, H * VP.y); c.lineTo(W * 0.52, H * VP.y); c.lineTo(W * 0.95, H); c.lineTo(W * 0.05, H); c.closePath(); c.fill();
    }
    c.restore();

    const place = (n: Name, time = this.t) => {
      const g = 0.6 + 0.4 * easeOut(Math.min(1, time / TUNE.intro.growSec));
      const s = slots[n];
      let x = VP.x + (s.x - VP.x) * g, y = VP.y + (s.y - VP.y) * g;
      if (n === 'heli') { x += Math.sin(time * 1.3) * 0.006; y += Math.sin(time * 1.9 + 1) * 0.008; }
      const img = art.get(n);
      const w = s.w * g * W, h = img ? (w * img.naturalHeight) / img.naturalWidth : w * STAND_IN[n][1];
      return { x: x * W, y: y * H, w, h, img };
    };

    // Smoke and dust (soft round puffs that rise and spread).
    for (const p of this.puffs) {
      const age = this.t - p.t0;
      if (age < 0 || (p.follow && age > 0.95)) continue;
      let x = p.x * W, y = p.y * H;
      if (p.follow) { const v = place(p.follow, p.t0); x = v.x + (p.side ?? 1) * v.w * 0.31 + (p.vx * age) * W; y = v.y - v.h * 0.1 + p.vy * age * H; }
      else { x += p.vx * age * W; y += p.vy * age * H; }
      const r = (p.r + p.grow * age) * Math.min(W, H) * (p.follow ? g : 1);
      const a = p.a * Math.max(0, 1 - age / (p.follow ? 0.95 : 7)) * Math.min(1, age * 3);
      if (a <= 0.01) continue;
      c.save();
      if (p.follow) { c.translate(x, y); c.scale(1, 0.42); x = 0; y = 0; }
      const grad = c.createRadialGradient(x, y, 0, x, y, r);
      const col = p.dark ? '40,38,36' : '150,132,110';
      grad.addColorStop(0, `rgba(${col},${a.toFixed(3)})`); grad.addColorStop(1, `rgba(${col},0)`);
      c.fillStyle = grad;
      c.fillRect(x - r, y - r, r * 2, r * 2);
      c.restore();
    }

    const heli = place('heli');
    const roadY = H * (VP.y + (slots.tank.y - VP.y) * g * 0.72);
    const lift = Math.max(0, (roadY - heli.y) / H);
    for (let i = 0; i < 7; i++) {
      const u = (this.t * 1.15 + i / 7) % 1;
      const angle = i * 2.4 + Math.floor(this.t * 1.15 + i / 7) * 0.8;
      const reach = heli.w * (0.32 + u * 0.7);
      c.fillStyle = `rgba(183,169,150,${Math.max(0, 0.38 - lift) * Math.sin(Math.PI * u)})`;
      c.beginPath();
      c.ellipse(heli.x + Math.cos(angle) * reach, roadY + Math.sin(angle) * reach * 0.23,
        heli.w * (0.06 + u * 0.11), heli.w * 0.018, 0, 0, Math.PI * 2);
      c.fill();
    }

    // Contact shadows, drawn apart from the vehicles so they stay on the road.
    for (const n of ORDER) {
      if (n === 'heli') continue;
      const v = place(n);
      c.fillStyle = 'rgba(0,0,0,0.38)';
      c.beginPath(); c.ellipse(v.x, v.y - v.h * 0.03, v.w * 0.48, v.h * 0.09, 0, 0, Math.PI * 2); c.fill();
    }
    for (const n of ORDER) {
      const v = place(n);
      if (v.img && n === 'heli') {
        // Clip the static blades from the source illustration, retaining the mast and fuselage.
        c.save();
        c.translate(v.x - v.w / 2, v.y - v.h);
        c.scale(v.w, v.h);
        c.save();
        c.beginPath();
        c.moveTo(0, 0.59); c.lineTo(0.29, 0.41); c.lineTo(0.45, 0.37);
        c.lineTo(0.45, 0.32); c.lineTo(0.54, 0.32); c.lineTo(0.55, 0.37);
        c.lineTo(0.66, 0.48); c.lineTo(0.73, 0.59); c.lineTo(0.77, 0.485);
        c.lineTo(0.805, 0.50); c.lineTo(0.82, 0.58); c.lineTo(1, 0.58);
        c.lineTo(1, 1); c.lineTo(0, 1); c.closePath(); c.clip();
        c.drawImage(v.img, 0, 0, 1, 1);
        c.restore();
        c.translate(0.50, 0.312); c.scale(1, 0.26);
        c.rotate(this.t * 19);
        for (let blade = 0; blade < 4; blade++) {
          c.rotate(Math.PI / 2);
          c.fillStyle = '#303040'; c.beginPath(); c.moveTo(0, -0.026);
          c.lineTo(0.48, -0.045); c.lineTo(0.49, 0.018); c.lineTo(0, 0.028); c.fill();
          c.fillStyle = '#d5ad78'; c.fillRect(0.43, -0.035, 0.035, 0.05);
        }
        c.restore();
      } else if (v.img) c.drawImage(v.img, v.x - v.w / 2, v.y - v.h, v.w, v.h);
      else {
        c.fillStyle = STAND_IN[n][0];
        c.fillRect(v.x - v.w / 2, v.y - v.h, v.w, v.h * (n === 'heli' ? 0.6 : 0.8));
      }
    }
  }

  /** What the HUD draws: the painted scene first, then the logo, flash, bars and fades. */
  overlay(): TitleOverlay | null {
    if (this.done) return null;
    const I = TUNE.intro;
    const after = this.t - I.growSec;
    const logo = after < 0 ? 0 : Math.min(1, after / I.logoSec);
    const logoHit = after < I.logoSec ? 0 : Math.max(0, 1 - (after - I.logoSec) / 0.3) * 0.7;
    const cutIn = Math.max(0, 1 - this.t / 0.25);
    if (!this.started) return { logo: 0, flash: 0, black: 1, bars: 1, logoY: 0.37, backdrop: () => {} };
    const black = this.outT === null ? cutIn : Math.min(1, this.outT / I.fadeSec);
    return { logo, flash: logoHit, black, bars: 1, logoY: 0.37, backdrop: (c, W, H) => this.paint(c, W, H) };
  }

  dispose() { /* nothing GPU-side: the layers are plain images shared across loads */ }
}
