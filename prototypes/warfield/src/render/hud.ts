// Canvas HUD: drawn with the 2D API onto an offscreen canvas at the device pixel ratio, then shown
// inside the WebGL canvas as a full-screen textured quad (no DOM UI). Owns the button layout and
// answers hit tests for the pointer device.
import * as THREE from 'three';
import { SIDE_NAMES, districtName, type GameMap, type Side } from '../../sim/map';
import { TERRITORIES, owner } from '../../sim/campaign';
import { TUNE, VEHICLE_NAMES, VEHICLE_TYPES, type VehicleType } from '../../sim/tune';
import { VERSION_STAMP } from '../version.generated';
import { STICK_R, sticks } from '../input/intents';
import type { GameState, Snapshot } from '../view';
import { SIDE_COL } from './scene3d';

interface Rect { x: number; y: number; w: number; h: number }
const inside = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

const ROLE: Record<VehicleType, string> = { tank: 'beats ground', apc: 'kills infantry', heli: 'beats tanks', aa: 'beats helis' };

export class Hud {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!;
  private tex = new THREE.CanvasTexture(this.canvas);
  private w = 1;
  private h = 1;
  private dpr = 1;
  private buttons: { r: Rect; i: number }[] = [];
  private hintUntil = 0;
  status = '';

  constructor() {
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = false;
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false }));
    this.scene.add(quad);
    this.hintUntil = performance.now() + 9000;
  }

  resize(w: number, h: number, dpr: number) {
    this.w = w; this.h = h; this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.tex.dispose();
    this.tex.image = this.canvas;
    this.tex.needsUpdate = true;
  }

  /** CSS px -> vehicle button index, or null. */
  hitTest(x: number, y: number): number | null {
    for (const b of this.buttons) if (inside(b.r, x, y)) return b.i;
    return null;
  }

  draw(st: GameState | null, snap: Snapshot | null, map: GameMap | null, project: (x: number, y: number, h: number) => { x: number; y: number; visible: boolean }, touch: boolean) {
    const c = this.ctx, W = this.w, H = this.h;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    this.buttons = [];
    const small = Math.min(W, H) < 500;
    const toPx = (p: { x: number; y: number }) => ({ x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H });

    // Version stamp: tiny, low contrast, top-left.
    c.font = '10px system-ui, sans-serif';
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(VERSION_STAMP, 4, 3);

    if (!st || !map) {
      this.label(W / 2, H / 2, this.status || 'Joining the war...', 18, '#ffffff', 'center');
      this.flush();
      return;
    }

    // World-anchored: health bars over vehicles, point letters over flags.
    if (snap) {
      for (const v of snap.vehicles) {
        const p = project(v.x, v.y, v.type === 'heli' ? (TUNE.vehicles.heli.altitude ?? 14) + 3 : 4.5);
        if (!p.visible) continue;
        const s = toPx(p);
        const bw = 26;
        c.fillStyle = 'rgba(0,0,0,0.55)';
        c.fillRect(s.x - bw / 2 - 1, s.y - 1, bw + 2, 5);
        c.fillStyle = v.id === st.me.vehicle ? '#ffe14d' : SIDE_COL[v.side];
        c.fillRect(s.x - bw / 2, s.y, bw * Math.max(0, Math.min(1, v.hp)), 3);
      }
    }
    for (let i = 0; i < map.points.length; i++) {
      const p = project(map.points[i].x, map.points[i].y, 11);
      if (!p.visible) continue;
      const s = toPx(p);
      const ps = st.points[i];
      this.badge(s.x, s.y, map.points[i].name, ps.owner ? SIDE_COL[ps.owner] : '#d8d8d8', 13, ps.contested);
    }

    // Top bar: tickets and points.
    const top = small ? 16 : 8, mid = W / 2;
    const barW = Math.min(150, W * 0.26);
    for (const side of [1, 2] as Side[]) {
      const t = Math.max(0, st.tickets[side]);
      const frac = t / TUNE.round.tickets;
      const x = side === 1 ? mid - 92 - barW : mid + 92;
      c.fillStyle = 'rgba(0,0,0,0.5)';
      c.fillRect(x, top + 16, barW, 8);
      c.fillStyle = SIDE_COL[side];
      if (side === 1) c.fillRect(x + barW * (1 - frac), top + 16, barW * frac, 8);
      else c.fillRect(x, top + 16, barW * frac, 8);
      this.label(side === 1 ? x + barW : x, top, `${SIDE_NAMES[side]} ${Math.ceil(t)}`, 13, '#ffffff', side === 1 ? 'right' : 'left');
    }
    for (let i = 0; i < map.points.length; i++) {
      const ps = st.points[i];
      this.badge(mid + (i - 2) * 34, top + 14, map.points[i].name, ps.owner ? SIDE_COL[ps.owner] : '#bdbdbd', 12, ps.contested, ps.progress);
    }
    const youSide = `You: ${SIDE_NAMES[st.me.side]}`;
    this.macro(st, map, small ? 8 : 12, top + (small ? 86 : 40), small);
    this.label(mid, top + 34, `${districtName(map.districts[0])} vs ${districtName(map.districts[1])}`, 12, '#ffe9a8', 'center');
    this.label(mid, small ? H - 14 : top + 50, `${youSide} · ${st.online ? `online · ${st.humans[1] + st.humans[2]} ${st.humans[1] + st.humans[2] === 1 ? 'player' : 'players'}` : 'offline (bots)'}`, 11, 'rgba(255,255,255,0.75)', 'center');

    // Bottom-left: my vehicle.
    const meV = snap?.vehicles.find((v) => v.id === st.me.vehicle);
    if (meV) {
      const y = H - (touch ? 30 : 44);
      this.label(12, y - 18, `${VEHICLE_NAMES[meV.type]} · ${ROLE[meV.type]}`, 13, '#ffffff', 'left');
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.fillRect(12, y, 150, 9);
      c.fillStyle = meV.hp > 0.35 ? '#ffe14d' : '#ff5a4d';
      c.fillRect(12, y, 150 * Math.max(0, meV.hp), 9);
      this.label(12, y + 12, `K ${st.me.kills}  D ${st.me.deaths}`, 11, 'rgba(255,255,255,0.7)', 'left');
    }

    // Vehicle choice: big cards while waiting to deploy, a small row otherwise.
    const dead = !st.me.vehicle && st.phase === 'battle';
    if (dead) {
      const cw = Math.min(110, (W - 40) / 4 - 8), ch = small ? 54 : 64;
      const total = cw * 4 + 8 * 3;
      const y = H * 0.62;
      this.label(mid, y - 30, `Deploying in ${st.me.respawnIn.toFixed(1)}s`, 18, '#ffffff', 'center');
      VEHICLE_TYPES.forEach((t, i) => {
        const r = { x: mid - total / 2 + i * (cw + 8), y, w: cw, h: ch };
        this.card(r, `${i + 1} ${VEHICLE_NAMES[t]}`, ROLE[t], t === st.me.choice);
        this.buttons.push({ r, i });
      });
    } else {
      const bw = small ? 46 : 58, bh = 24;
      const y = top + 46;
      VEHICLE_TYPES.forEach((t, i) => {
        const r = { x: W - 8 - (4 - i) * (bw + 4), y, w: bw, h: bh };
        this.card(r, t === 'heli' ? 'Heli' : VEHICLE_NAMES[t].replace('Mobile ', ''), '', t === st.me.choice, true);
        this.buttons.push({ r, i });
      });
      this.label(W - 8, y + bh + 4, 'next spawn', 10, 'rgba(255,255,255,0.6)', 'right');
    }

    if (st.phase === 'over' && st.winner) {
      const r = st.result;
      c.fillStyle = 'rgba(0,0,0,0.5)';
      c.fillRect(0, H * 0.34, W, 98);
      const head = r ? `${SIDE_NAMES[st.winner]} takes ${districtName(r.taken)}` : `${SIDE_NAMES[st.winner]} wins round ${st.round}`;
      this.label(mid, H * 0.34 + 10, head, small ? 22 : 26, SIDE_COL[st.winner], 'center');
      if (r?.campaignWon) {
        this.label(mid, H * 0.34 + 44, `${SIDE_NAMES[st.winner]} holds all ${TERRITORIES} districts and wins campaign ${st.campaign.number - 1}! The war resets to 4-4.`, 13, '#ffe14d', 'center');
      } else {
        const [l, rr] = [st.campaign.front, st.campaign.front + 1];
        this.label(mid, H * 0.34 + 44, `The front moves: next battle ${districtName(l)} vs ${districtName(rr)}`, 13, '#ffffff', 'center');
      }
      this.label(mid, H * 0.34 + 70, `Next round in ${Math.ceil(st.overLeft)}s`, 12, 'rgba(255,255,255,0.8)', 'center');
    }

    if (performance.now() < this.hintUntil && !dead) {
      const hint = touch ? 'Left thumb: drive · Right thumb: aim and fire' : 'WASD drive · mouse aim · click fire · 1-4 pick vehicle';
      this.label(mid, H - 26, hint, 12, 'rgba(255,255,255,0.8)', 'center');
    }
    if (this.status) this.label(mid, top + 66, this.status, 12, '#ffd27a', 'center');

    // Touch sticks.
    for (const s of [sticks.move, sticks.aim]) {
      if (!s) continue;
      c.strokeStyle = 'rgba(255,255,255,0.35)';
      c.lineWidth = 2;
      c.beginPath(); c.arc(s.ox, s.oy, STICK_R, 0, Math.PI * 2); c.stroke();
      c.fillStyle = s === sticks.aim ? 'rgba(255,120,90,0.55)' : 'rgba(255,255,255,0.45)';
      c.beginPath(); c.arc(s.x, s.y, 20, 0, Math.PI * 2); c.fill();
    }
    this.flush();
  }

  /** The macro map: the 8-district chain, coloured by owner, with the front marked; and the tally. */
  private macro(st: GameState, map: GameMap, x: number, y: number, small: boolean) {
    const c = this.ctx;
    const w = small ? 15 : 20, h = small ? 9 : 11, gap = 2;
    for (let i = 0; i < TERRITORIES; i++) {
      const o = owner(st.campaign, i);
      const fighting = i === map.districts[0] || i === map.districts[1];
      c.fillStyle = SIDE_COL[o];
      c.globalAlpha = fighting ? 1 : 0.6;
      c.fillRect(x + i * (w + gap), y, w, h);
      c.globalAlpha = 1;
      if (fighting) {
        c.strokeStyle = '#ffe14d'; c.lineWidth = 1.5;
        c.strokeRect(x + i * (w + gap) - 1, y - 1, w + 2, h + 2);
      }
    }
    const t = st.campaign.tally;
    this.label(x, y + h + 3, `Campaign ${st.campaign.number} · won B ${t[1]} : R ${t[2]}`, 10, 'rgba(255,255,255,0.7)', 'left');
  }

  private flush() {
    this.tex.needsUpdate = true;
  }

  private label(x: number, y: number, text: string, size: number, color: string, align: CanvasTextAlign) {
    const c = this.ctx;
    c.font = `600 ${size}px system-ui, sans-serif`;
    c.textAlign = align;
    c.textBaseline = 'top';
    c.lineWidth = 3;
    c.strokeStyle = 'rgba(0,0,0,0.6)';
    c.strokeText(text, x, y);
    c.fillStyle = color;
    c.fillText(text, x, y);
  }

  private badge(x: number, y: number, text: string, color: string, r: number, blink: boolean, progress?: number) {
    const c = this.ctx;
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.beginPath(); c.arc(x, y, r + 2, 0, Math.PI * 2); c.fill();
    c.fillStyle = color;
    c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
    if (progress !== undefined && Math.abs(progress) < 1) {
      c.strokeStyle = progress < 0 ? SIDE_COL[1] : SIDE_COL[2];
      c.lineWidth = 3;
      c.beginPath(); c.arc(x, y, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.abs(progress) * Math.PI * 2); c.stroke();
    }
    if (blink && Math.floor(performance.now() / 250) % 2) {
      c.strokeStyle = '#ffe14d'; c.lineWidth = 2;
      c.beginPath(); c.arc(x, y, r + 2, 0, Math.PI * 2); c.stroke();
    }
    c.font = `700 ${Math.round(r * 1.1)}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#111';
    c.fillText(text, x, y + 1);
  }

  private card(r: Rect, title: string, sub: string, selected: boolean, compact = false) {
    const c = this.ctx;
    c.fillStyle = selected ? 'rgba(255,225,77,0.92)' : 'rgba(20,24,30,0.78)';
    c.fillRect(r.x, r.y, r.w, r.h);
    c.strokeStyle = selected ? '#fff' : 'rgba(255,255,255,0.35)';
    c.lineWidth = 1.5;
    c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    c.fillStyle = selected ? '#111' : '#fff';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `700 ${compact ? 11 : 13}px system-ui, sans-serif`;
    c.fillText(title, r.x + r.w / 2, r.y + (sub ? r.h * 0.38 : r.h / 2));
    if (sub) {
      c.font = '500 11px system-ui, sans-serif';
      c.fillStyle = selected ? '#333' : 'rgba(255,255,255,0.7)';
      c.fillText(sub, r.x + r.w / 2, r.y + r.h * 0.7);
    }
  }
}
