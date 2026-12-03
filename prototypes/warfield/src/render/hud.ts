// Canvas HUD: drawn with the 2D API onto an offscreen canvas at the device pixel ratio, then shown
// inside the WebGL canvas as a full-screen textured quad (no DOM UI). Owns the button layout and
// answers hit tests for the pointer device with UI action names (see input/intents.ts).
//
// Flows: joining -> battle intro banner (non-blocking) -> fight (kill feed, point toasts, damage
// flash, minimap) -> destroyed (who got you, pick the next vehicle, deploy countdown) -> round over
// (who took which district, your score, the next battle) -> next map. The menu (button, Esc or P)
// holds sound, graphics and how-to-play; the war keeps going underneath it and it never blocks play.
import * as THREE from 'three';
import { MAP_H, MAP_W, SIDE_NAMES, SIDE_SHORT, districtName, type GameMap, type Side } from '../../sim/map';
import { TERRITORIES, owner } from '../../sim/campaign';
import { TUNE, VEHICLE_NAMES, VEHICLE_TYPES, type VehicleType } from '../../sim/tune';
import type { WorldEvent } from '../../sim/world';
import { VERSION_STAMP } from '../version.generated';
import { STICK_R, sticks } from '../input/intents';
import type { GameState, Snapshot } from '../view';
import { SIDE_COL } from './scene3d';
import { MAX_LEVEL, SKIN_NAMES, UNLOCKS, levelOf, perkSummary, unlockLevel, unlockName, type ProgressState } from '../progress';
import { PERKS_PER_VEHICLE, SKINS_PER_VEHICLE, perkDef } from '../../sim/tune';
import { COMMANDERS, abilityTimes, visionRange } from '../../sim/commanders';

interface Rect { x: number; y: number; w: number; h: number }
const inside = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

const ROLE: Record<VehicleType, string> = { tank: 'beats ground', apc: 'kills infantry', heli: 'beats tanks', aa: 'beats helis' };
const SHORT: Record<VehicleType, string> = { tank: 'Tank', apc: 'APC', heli: 'Heli', aa: 'AA' };
const other = (s: Side): Side => (s === 1 ? 2 : 1);

interface FeedLine { parts: { t: string; c: string }[]; until: number; mine: boolean }
interface Toast { text: string; color: string; until: number }

export interface HudSettings { sound: boolean; quality: 'high' | 'low' }

export class Hud {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!;
  private tex = new THREE.CanvasTexture(this.canvas);
  private w = 1;
  private h = 1;
  private dpr = 1;
  private buttons: { r: Rect; a: string }[] = [];
  private panel: Rect | null = null;
  private hintUntil = 0;
  private introUntil = 0;
  private feed: FeedLine[] = [];
  private toasts: Toast[] = [];
  private killedBy = '';
  private lastHp = 1;
  private lastVehicle = 0;
  private hurt = 0;
  private miniMap: HTMLCanvasElement | null = null;
  private miniDirty = true;
  private map: GameMap | null = null;
  private fallen = new Set<number>();
  status = '';
  menuOpen = false;
  helpOpen = false;
  settings: HudSettings = { sound: true, quality: 'high' };
  progress: ProgressState | null = null;
  loadoutOpen = false;
  commanderOpen = false;
  loadoutTab: VehicleType = 'tank';
  private roundXp = 0;
  private myCommander = 0;

  constructor() {
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.minFilter = THREE.LinearFilter;
    this.tex.generateMipmaps = false;
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false }));
    this.scene.add(quad);
    this.hintUntil = performance.now() + 10000;
  }

  resize(w: number, h: number, dpr: number) {
    this.w = w; this.h = h; this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr);
    this.canvas.height = Math.round(h * dpr);
    this.tex.dispose();
    this.tex.image = this.canvas;
    this.tex.needsUpdate = true;
  }

  /** A new round map: show the battle intro and redraw the minimap. `dir` >= 0 marks fallen buildings. */
  setMap(map: GameMap, dir: number[]) {
    this.map = map;
    this.fallen = new Set(dir.flatMap((d, i) => (d >= 0 ? [i] : [])));
    this.miniDirty = true;
    this.introUntil = performance.now() + 5500;
    this.feed = [];
    this.roundXp = 0;
  }

  /** XP gained: a small toast, and a big one per level gained with what it unlocked. */
  onXp(g: { xp: number; reason: string }, before: number, after: number) {
    this.roundXp += g.xp;
    this.toast(`+${g.xp} XP · ${g.reason}`, '#9fe8ff');
    for (let lv = before + 1; lv <= after; lv++) {
      const u = UNLOCKS.find((x) => x.level === lv);
      this.toast(`LEVEL ${lv}${u ? ` · unlocked ${unlockName(u)}` : ''}`, '#ffe14d');
    }
  }

  /** A short message (also used for locked loadout picks). */
  notify(text: string) { this.toast(text, '#ffd27a'); }

  /** CSS px -> UI action, or null (the press goes to the game). */
  hitTest(x: number, y: number): string | null {
    for (const b of this.buttons) if (inside(b.r, x, y)) return b.a;
    if (this.menuOpen || this.loadoutOpen || this.commanderOpen) return this.panel && inside(this.panel, x, y) ? 'noop' : 'outside';
    return null;
  }

  /** World events that the HUD reports: kills, point changes, collapses (for the minimap). */
  onEvent(e: WorldEvent, st: GameState | null, snap: Snapshot | null) {
    const now = performance.now();
    if (e.k === 'collapse') { this.fallen.add(e.id); this.miniDirty = true; return; }
    if (!st) return;
    if (e.k === 'point' && this.map) {
      const name = this.map.points[e.id]?.name ?? '?';
      const text = e.owner ? `Point ${name} captured by ${SIDE_NAMES[e.owner]}` : `Point ${name} neutralised`;
      this.toast(text, e.owner ? SIDE_COL[e.owner] : '#e8e8e8');
      return;
    }
    if (e.k !== 'kill' || e.type === 'creep') return;
    const killerV = e.killer ? snap?.vehicles.find((v) => v.player === e.killer) : undefined;
    const ks = other(e.side);
    const killer = killerV ? `${SIDE_SHORT[ks]} ${SHORT[killerV.type]}` : `${SIDE_SHORT[ks]} infantry`;
    const victim = `${SIDE_SHORT[e.side]} ${SHORT[e.type]}`;
    const mine = e.killer === st.me.player || e.victim === st.me.player;
    this.feed.push({ parts: [{ t: e.killer === st.me.player ? 'You' : killer, c: SIDE_COL[ks] }, { t: ' destroyed ', c: 'rgba(255,255,255,0.75)' }, { t: e.victim === st.me.player ? 'you' : victim, c: SIDE_COL[e.side] }], until: now + 6000, mine });
    if (this.feed.length > 5) this.feed.shift();
    if (e.victim === st.me.player) this.killedBy = killerV ? `${SIDE_SHORT[ks]} ${VEHICLE_NAMES[killerV.type]}` : `${SIDE_SHORT[ks]} infantry`;
    else if (e.killer === st.me.player) this.toast(`You destroyed a ${victim}`, '#ffe14d');
  }

  private toast(text: string, color: string) {
    this.toasts.push({ text, color, until: performance.now() + 2600 });
    if (this.toasts.length > 3) this.toasts.shift();
  }

  draw(st: GameState | null, snap: Snapshot | null, map: GameMap | null, project: (x: number, y: number, h: number) => { x: number; y: number; visible: boolean }, touch: boolean) {
    const c = this.ctx, W = this.w, H = this.h;
    const now = performance.now();
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    this.buttons = [];
    this.panel = null;
    const small = Math.min(W, H) < 500;
    const toPx = (p: { x: number; y: number }) => ({ x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H });

    // Version stamp: tiny, low contrast, top-left.
    c.font = '10px system-ui, sans-serif';
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(VERSION_STAMP, 4, 3);

    const top = small ? 16 : 8, mid = W / 2;
    const menuBtn = small ? { x: W - 44, y: top + 86, w: 36, h: 28 } : { x: W - 44, y: top, w: 36, h: 30 };

    if (st) this.myCommander = st.me.commander;
    if (!st || !map) {
      this.label(mid, H / 2 - 20, 'WARFIELD', 30, '#ffe9a8', 'center');
      this.label(mid, H / 2 + 20, this.status || 'Joining the war...', 15, '#ffffff', 'center');
      this.flush();
      return;
    }

    // Damage flash: a red edge when your vehicle takes a hit.
    const meV = snap?.vehicles.find((v) => v.id === st.me.vehicle);
    if (meV) {
      if (meV.id === this.lastVehicle && meV.hp < this.lastHp - 0.005) this.hurt = Math.min(1, this.hurt + 0.35 + (this.lastHp - meV.hp) * 3);
      this.lastHp = meV.hp;
    }
    if (st.me.vehicle && st.me.vehicle !== this.lastVehicle) this.killedBy = '';
    this.lastVehicle = st.me.vehicle;
    this.hurt = Math.max(0, this.hurt - 0.03);
    if (this.hurt > 0.01) {
      const g = c.createRadialGradient(mid, H / 2, Math.min(W, H) * 0.35, mid, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, 'rgba(255,40,30,0)');
      g.addColorStop(1, `rgba(255,40,30,${0.45 * this.hurt})`);
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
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
      this.label(side === 1 ? x + barW : x, top, `${SIDE_SHORT[side]} ${Math.ceil(t)}`, 13, '#ffffff', side === 1 ? 'right' : 'left');
    }
    for (let i = 0; i < map.points.length; i++) {
      const ps = st.points[i];
      this.badge(mid + (i - 2) * 34, top + 14, map.points[i].name, ps.owner ? SIDE_COL[ps.owner] : '#bdbdbd', 12, ps.contested, ps.progress);
    }
    const youSide = `You: ${SIDE_NAMES[st.me.side]}`;
    this.macro(st, map, small ? 8 : 12, top + (small ? 86 : 40), small);
    this.xpBar(small ? 8 : 12, top + (small ? 86 : 40) + 30);
    this.label(mid, top + 34, `${districtName(map.districts[0])} vs ${districtName(map.districts[1])}`, 12, '#ffe9a8', 'center');
    this.label(mid, small ? H - 14 : top + 50, `${youSide} · ${st.online ? `online · ${st.humans[1] + st.humans[2]} ${st.humans[1] + st.humans[2] === 1 ? 'player' : 'players'}` : 'offline (bots)'}`, 11, 'rgba(255,255,255,0.75)', 'center');

    // Menu button.
    this.iconButton(menuBtn, this.menuOpen);
    this.buttons.push({ r: menuBtn, a: 'menu' });

    // Minimap: top-right under the buttons on small screens, bottom-right on large ones.
    const mw = small ? 128 : 200, mh = mw * (MAP_H / MAP_W);
    const mm = small ? { x: W - 8 - mw, y: top + 122, w: mw, h: mh } : { x: W - 12 - mw, y: H - 12 - mh, w: mw, h: mh };
    this.minimap(st, snap, map, mm);

    // Kill feed: under the minimap on small screens, under the vehicle row on large ones.
    const fx = W - (small ? 8 : 12), fy0 = small ? mm.y + mm.h + 6 : top + 90;
    let fy = fy0;
    this.feed = this.feed.filter((f) => f.until > now);
    for (const f of this.feed.slice(small ? -3 : -5)) {
      c.font = `600 ${small ? 10 : 11}px system-ui, sans-serif`;
      const widths = f.parts.map((p) => c.measureText(p.t).width);
      const total = widths.reduce((a, b) => a + b, 0);
      c.fillStyle = f.mine ? 'rgba(255,225,77,0.28)' : 'rgba(0,0,0,0.4)';
      c.fillRect(fx - total - 8, fy - 2, total + 8, small ? 15 : 17);
      let x = fx - total - 4;
      f.parts.forEach((p, i) => { this.label(x, fy, p.t, small ? 10 : 11, p.c, 'left'); x += widths[i]; });
      fy += small ? 16 : 18;
    }

    // Toasts: points changing hands, your kills.
    this.toasts = this.toasts.filter((t) => t.until > now);
    this.toasts.forEach((t, i) => this.label(mid, H * (small ? 0.24 : 0.2) + i * 20, t.text, 14, t.color, 'center'));

    // Bottom-left: my vehicle.
    if (meV) {
      const y = H - (touch ? 30 : 44);
      this.label(12, y - 18, `${VEHICLE_NAMES[meV.type]} · ${ROLE[meV.type]}`, 13, '#ffffff', 'left');
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.fillRect(12, y, 150, 9);
      c.fillStyle = meV.hp > 0.35 ? '#ffe14d' : '#ff5a4d';
      c.fillRect(12, y, 150 * Math.max(0, meV.hp), 9);
      this.label(12, y + 12, `K ${st.me.kills}  D ${st.me.deaths}`, 11, 'rgba(255,255,255,0.7)', 'left');
      this.abilityWidget(st, meV.cmd, touch, small, y - 18);
    }
    this.markRevealed(st, snap, project, toPx);

    // Vehicle choice: big cards while waiting to deploy, a small row otherwise.
    const dead = !st.me.vehicle && st.phase === 'battle';
    if (dead) {
      const cw = Math.min(110, (W - 40) / 4 - 8), ch = small ? 54 : 64;
      const total = cw * 4 + 8 * 3;
      const y = H * 0.62;
      c.fillStyle = 'rgba(0,0,0,0.35)';
      c.fillRect(0, y - 74, W, ch + 132);
      if (this.killedBy) this.label(mid, y - 66, `Destroyed by ${this.killedBy}`, 14, '#ff8f80', 'center');
      this.label(mid, y - 44, `Deploying in ${st.me.respawnIn.toFixed(1)}s · pick your vehicle`, 17, '#ffffff', 'center');
      VEHICLE_TYPES.forEach((t, i) => {
        const r = { x: mid - total / 2 + i * (cw + 8), y, w: cw, h: ch };
        this.card(r, `${touch ? '' : `${i + 1} `}${VEHICLE_NAMES[t]}`, ROLE[t], t === st.me.choice);
        this.buttons.push({ r, a: `choose:${i}` });
      });
      const lo = this.progress?.loadouts[st.me.choice];
      if (lo) {
        const perk = perkDef(st.me.choice, lo.perk)?.name ?? 'No perk';
        const cmd = COMMANDERS[st.me.commander] ?? COMMANDERS[0];
        const text = `${cmd.name} (${cmd.role}) · ${perk} · ${SKIN_NAMES[st.me.choice][lo.skin]} shape`;
        this.label(mid, y + ch + 8, text, 12, 'rgba(255,255,255,0.85)', 'center');
        const r = { x: mid - 126, y: y + ch + 26, w: 120, h: 26 };
        this.card(r, 'Loadout', '', false, true);
        this.buttons.push({ r, a: 'loadout' });
        const r2 = { x: mid + 6, y: y + ch + 26, w: 120, h: 26 };
        this.card(r2, 'Commander', '', false, true);
        this.buttons.push({ r: r2, a: 'commander' });
      }
    } else {
      const bw = small ? 46 : 58, bh = 24;
      const y = top + 46;
      VEHICLE_TYPES.forEach((t, i) => {
        const r = { x: W - 8 - (4 - i) * (bw + 4), y, w: bw, h: bh };
        this.card(r, SHORT[t], '', t === st.me.choice, true);
        this.buttons.push({ r, a: `choose:${i}` });
      });
      this.label(W - 8, y + bh + 4, 'next spawn', 10, 'rgba(255,255,255,0.6)', 'right');
    }

    // Battle intro: names the fight and the goal, fades out; play continues underneath.
    if (now < this.introUntil && st.phase === 'battle' && !dead) {
      const a = Math.min(1, (this.introUntil - now) / 800);
      c.globalAlpha = a;
      c.fillStyle = 'rgba(0,0,0,0.45)';
      c.fillRect(0, H * 0.3, W, small ? 70 : 76);
      this.label(mid, H * 0.3 + 10, `Battle for ${districtName(map.districts[0])} and ${districtName(map.districts[1])}`, small ? 18 : 22, '#ffe9a8', 'center');
      this.label(mid, H * 0.3 + (small ? 40 : 44), 'Capture points, destroy what stands in the way. The winner takes the district.', small ? 11 : 13, '#ffffff', 'center');
      c.globalAlpha = 1;
    }

    if (st.phase === 'over' && st.winner) {
      const r = st.result;
      const won = st.winner === st.me.side;
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.fillRect(0, H * 0.32, W, 124);
      this.label(mid, H * 0.32 + 10, won ? 'VICTORY' : 'DEFEAT', small ? 24 : 30, won ? '#ffe14d' : '#ff8f80', 'center');
      const head = r ? `${SIDE_NAMES[st.winner]} takes ${districtName(r.taken)}` : `${SIDE_NAMES[st.winner]} wins round ${st.round}`;
      this.label(mid, H * 0.32 + 46, head, small ? 15 : 17, SIDE_COL[st.winner], 'center');
      if (r?.campaignWon) {
        if (small) {
          this.label(mid, H * 0.32 + 66, `${SIDE_NAMES[st.winner]} holds all ${TERRITORIES} districts`, 12, '#ffe14d', 'center');
          this.label(mid, H * 0.32 + 80, `and wins campaign ${st.campaign.number - 1}. The war resets to 4-4.`, 12, '#ffe14d', 'center');
        } else {
          this.label(mid, H * 0.32 + 70, `${SIDE_NAMES[st.winner]} holds all ${TERRITORIES} districts and wins campaign ${st.campaign.number - 1}. The war resets to 4-4.`, 12, '#ffe14d', 'center');
        }
      } else {
        const [l, rr] = [st.campaign.front, st.campaign.front + 1];
        this.label(mid, H * 0.32 + 70, `The front moves. Next battle: ${districtName(l)} vs ${districtName(rr)}`, 12, '#ffffff', 'center');
      }
      this.label(mid, H * 0.32 + (small ? 98 : 92), `Your round: ${st.me.kills} kills, ${st.me.deaths} deaths, +${this.roundXp} XP · next round in ${Math.ceil(st.overLeft)}s`, 12, 'rgba(255,255,255,0.8)', 'center');
    }

    if (now < this.hintUntil && !dead && !this.menuOpen && !this.loadoutOpen && !this.commanderOpen) {
      const hint = touch ? 'Left thumb: drive · Right thumb: aim and fire' : 'WASD drive · mouse aim · click fire · E ability · 1-4 vehicle · Esc menu';
      this.label(mid, H - (small ? 34 : 26), hint, 12, 'rgba(255,255,255,0.8)', 'center');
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

    if (this.commanderOpen) this.drawCommanders(st, small);
    else if (this.loadoutOpen) this.drawLoadout(st, small);
    else if (this.menuOpen) this.drawMenu(touch, small);
    this.flush();
  }

  private drawMenu(touch: boolean, small: boolean) {
    const c = this.ctx, W = this.w, H = this.h;
    const pw = Math.min(340, W - 32);
    const rows = this.helpOpen ? [] : ['resume', 'loadout', 'commander', 'sound', 'quality', 'help'];
    const helpLines = touch
      ? ['Left thumb: drive', 'Right thumb: aim; push past the ring to fire', 'Round button: commander ability', 'Tap a vehicle button to pick your next spawn']
      : ['WASD or arrows: drive', 'Mouse: aim · click or Space: fire', 'E, Shift or right-click: commander ability', '1-4: next vehicle · L: loadout · C: commander · M: sound'];
    const rules = [
      'Hold capture points (A-E) with your infantry.',
      'Deaths and lost points drain tickets; at zero the',
      'round is lost and so is the district.',
      'Tank beats ground · Heli beats tanks · AA beats helis',
      'APC shreds infantry. Shoot buildings to open lanes.',
    ];
    const ph = this.helpOpen ? 84 + (helpLines.length + rules.length) * 18 + 58 : 84 + rows.length * 50;
    const p = { x: (W - pw) / 2, y: Math.max(8, (H - ph) / 2), w: pw, h: ph };
    this.panel = p;
    c.fillStyle = 'rgba(14,18,24,0.92)';
    c.fillRect(p.x, p.y, p.w, p.h);
    c.strokeStyle = 'rgba(255,225,77,0.7)';
    c.lineWidth = 2;
    c.strokeRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2);
    this.label(W / 2, p.y + 14, this.helpOpen ? 'How to play' : 'WARFIELD', small ? 20 : 22, '#ffe9a8', 'center');
    this.label(W / 2, p.y + 44, 'The war goes on while this menu is open', 11, 'rgba(255,255,255,0.6)', 'center');
    let y = p.y + 72;
    if (this.helpOpen) {
      for (const l of helpLines) { this.label(p.x + 18, y, l, 12, '#ffffff', 'left'); y += 18; }
      y += 6;
      for (const l of rules) { this.label(p.x + 18, y, l, 12, 'rgba(255,255,255,0.8)', 'left'); y += 18; }
      const r = { x: p.x + 16, y: y + 8, w: p.w - 32, h: 38 };
      this.card(r, 'Back', '', false);
      this.buttons.push({ r, a: 'help' });
      return;
    }
    const text: Record<string, string> = {
      resume: 'Resume',
      loadout: 'Loadout: perks and shapes',
      commander: `Commander: ${COMMANDERS[this.myCommander]?.name ?? '?'}`,
      sound: `Sound: ${this.settings.sound ? 'On' : 'Off'}`,
      quality: `Graphics: ${this.settings.quality === 'high' ? 'High (shadows)' : 'Low (faster)'}`,
      help: 'How to play',
    };
    for (const a of rows) {
      const r = { x: p.x + 16, y, w: p.w - 32, h: 40 };
      this.card(r, text[a], '', a === 'resume');
      this.buttons.push({ r, a: a === 'resume' ? 'close' : a });
      y += 50;
    }
  }

  /** Level and XP to the next level, under the campaign tally. */
  private xpBar(x: number, y: number) {
    if (!this.progress) return;
    const { level, into, need } = levelOf(this.progress.xp);
    const c = this.ctx, w = 120;
    this.label(x, y, level >= MAX_LEVEL ? `Level ${level} (max)` : `Level ${level} · ${into}/${need} XP`, 10, '#9fe8ff', 'left');
    c.fillStyle = 'rgba(0,0,0,0.5)';
    c.fillRect(x, y + 14, w, 4);
    c.fillStyle = '#9fe8ff';
    c.fillRect(x, y + 14, need ? (w * into) / need : w, 4);
  }

  /**
   * Loadout screen (menu row, death screen button, or L): per vehicle, one perk slot (sidegrades)
   * and the shape skin. Locked picks show the level that unlocks them. Play goes on underneath.
   */
  private drawLoadout(st: GameState, small: boolean) {
    const c = this.ctx, W = this.w, H = this.h;
    const prog = this.progress;
    if (!prog) return;
    const level = levelOf(prog.xp).level;
    const t = this.loadoutTab;
    const lo = prog.loadouts[t];
    const pw = Math.min(420, W - 16);
    const rowH = small ? 30 : 34;
    const ph = 96 + (PERKS_PER_VEHICLE + 1) * (rowH + 4) + 30 + (small ? 1 : 0) * 0 + (rowH + 8) + 74;
    const p = { x: (W - pw) / 2, y: Math.max(4, (H - ph) / 2), w: pw, h: ph };
    this.panel = p;
    c.fillStyle = 'rgba(14,18,24,0.94)';
    c.fillRect(p.x, p.y, p.w, p.h);
    c.strokeStyle = 'rgba(255,225,77,0.7)';
    c.lineWidth = 2;
    c.strokeRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2);
    this.label(W / 2, p.y + 10, 'Loadout', small ? 18 : 20, '#ffe9a8', 'center');
    this.label(W / 2, p.y + 34, `Level ${level} · used from your next deploy in that vehicle`, 11, 'rgba(255,255,255,0.65)', 'center');

    // Vehicle tabs.
    let y = p.y + 54;
    const tw = (p.w - 32 - 3 * 6) / 4;
    VEHICLE_TYPES.forEach((v, i) => {
      const r = { x: p.x + 16 + i * (tw + 6), y, w: tw, h: 28 };
      this.card(r, SHORT[v] + (v === st.me.choice ? ' •' : ''), '', v === t, true);
      this.buttons.push({ r, a: `lo:tab:${i}` });
    });
    y += 40;

    // Perk slot.
    this.label(p.x + 16, y, 'Perk (one slot, each trades something)', 11, 'rgba(255,255,255,0.7)', 'left');
    y += 16;
    for (let i = 0; i <= PERKS_PER_VEHICLE; i++) {
      const need = unlockLevel(t, 'perk', i);
      const locked = need > level;
      const r = { x: p.x + 16, y, w: p.w - 32, h: rowH };
      const name = i === 0 ? 'No perk' : perkDef(t, i)?.name ?? '?';
      this.option(r, name, locked ? `Unlocks at level ${need}` : perkSummary(t, i), i === lo.perk, locked, small);
      this.buttons.push({ r, a: `lo:perk:${i}` });
      y += rowH + 4;
    }
    y += 8;

    // Shape skin (team colour stays).
    this.label(p.x + 16, y, 'Shape (team colour stays)', 11, 'rgba(255,255,255,0.7)', 'left');
    y += 16;
    const sw = (p.w - 32 - (SKINS_PER_VEHICLE - 1) * 6) / SKINS_PER_VEHICLE;
    for (let i = 0; i < SKINS_PER_VEHICLE; i++) {
      const need = unlockLevel(t, 'skin', i);
      const locked = need > level;
      const r = { x: p.x + 16 + i * (sw + 6), y, w: sw, h: rowH + 4 };
      this.option(r, SKIN_NAMES[t][i], locked ? `Level ${need}` : '', i === lo.skin, locked, small, true);
      this.buttons.push({ r, a: `lo:skin:${i}` });
    }
    y += rowH + 16;

    const r = { x: p.x + 16, y, w: p.w - 32, h: 36 };
    this.card(r, 'Done', '', true);
    this.buttons.push({ r, a: 'loadout' });
  }

  /** A selectable row: title left, detail right (or below when centred). Locked rows are dimmed. */
  private option(r: Rect, title: string, detail: string, selected: boolean, locked: boolean, small: boolean, centred = false) {
    const c = this.ctx;
    c.globalAlpha = locked ? 0.5 : 1;
    c.fillStyle = selected ? 'rgba(255,225,77,0.92)' : 'rgba(20,24,30,0.78)';
    c.fillRect(r.x, r.y, r.w, r.h);
    c.strokeStyle = selected ? '#fff' : 'rgba(255,255,255,0.35)';
    c.lineWidth = 1.5;
    c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    c.textBaseline = 'middle';
    const fg = selected ? '#111' : '#fff', sub = selected ? '#333' : 'rgba(255,255,255,0.72)';
    if (centred) {
      c.textAlign = 'center';
      c.font = `700 ${small ? 11 : 12}px system-ui, sans-serif`;
      c.fillStyle = fg;
      c.fillText((locked ? '🔒 ' : '') + title, r.x + r.w / 2, r.y + (detail ? r.h * 0.36 : r.h / 2));
      if (detail) {
        c.font = '500 10px system-ui, sans-serif';
        c.fillStyle = sub;
        c.fillText(detail, r.x + r.w / 2, r.y + r.h * 0.72);
      }
    } else {
      c.textAlign = 'left';
      c.font = `700 ${small ? 11 : 12}px system-ui, sans-serif`;
      c.fillStyle = fg;
      c.fillText((locked ? '🔒 ' : '') + title, r.x + 10, r.y + r.h / 2);
      c.textAlign = 'right';
      c.font = `500 ${small ? 9 : 10}px system-ui, sans-serif`;
      c.fillStyle = sub;
      c.fillText(detail, r.x + r.w - 10, r.y + r.h / 2);
    }
    c.globalAlpha = 1;
  }

  /** Enemy vehicles your side can see: near a friendly vehicle (Ghost sees further), near a point
   *  you hold, or inside a friendly Ghost's spotting pulse. Decides what the minimap shows. */
  private spotted(st: GameState, snap: Snapshot): Set<number> {
    const out = new Set<number>();
    const C = TUNE.commanders;
    const eyes: { x: number; y: number; r: number }[] = [];
    for (const v of snap.vehicles) {
      if (v.side !== st.me.side) continue;
      eyes.push({ x: v.x, y: v.y, r: visionRange(v.cmd) });
      if (v.active && v.cmd === 3) eyes.push({ x: v.x, y: v.y, r: C.ghost.pulseRadius });
    }
    if (this.map) this.map.points.forEach((p, i) => { if (st.points[i]?.owner === st.me.side) eyes.push({ x: p.x, y: p.y, r: C.pointVision }); });
    for (const v of snap.vehicles) {
      if (v.side === st.me.side) continue;
      if (eyes.some((e) => (e.x - v.x) ** 2 + (e.y - v.y) ** 2 < e.r * e.r)) out.add(v.id);
    }
    return out;
  }

  /** While a friendly Ghost's pulse runs, enemies inside it get a marker, even behind buildings. */
  private markRevealed(st: GameState, snap: Snapshot | null, project: (x: number, y: number, h: number) => { x: number; y: number; visible: boolean }, toPx: (p: { x: number; y: number }) => { x: number; y: number }) {
    if (!snap) return;
    const ghosts = snap.vehicles.filter((v) => v.side === st.me.side && v.active && v.cmd === 3);
    if (!ghosts.length) return;
    const c = this.ctx, R = TUNE.commanders.ghost.pulseRadius;
    for (const v of snap.vehicles) {
      if (v.side === st.me.side || !ghosts.some((g) => Math.hypot(g.x - v.x, g.y - v.y) < R)) continue;
      const p = project(v.x, v.y, v.type === 'heli' ? (TUNE.vehicles.heli.altitude ?? 14) : 2);
      if (!p.visible) continue;
      const s = toPx(p);
      c.strokeStyle = '#ff6b5a'; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(s.x, s.y - 14); c.lineTo(s.x + 11, s.y); c.lineTo(s.x, s.y + 14); c.lineTo(s.x - 11, s.y); c.closePath(); c.stroke();
    }
  }

  /** Placeholder portrait: the commander's colour and initial (2D portrait art comes later). */
  private portrait(x: number, y: number, size: number, cmd: number, dim = false) {
    const c = this.ctx, d = COMMANDERS[cmd] ?? COMMANDERS[0];
    c.globalAlpha = dim ? 0.55 : 1;
    c.fillStyle = d.color;
    c.fillRect(x, y, size, size);
    c.fillStyle = 'rgba(0,0,0,0.18)';
    c.fillRect(x, y + size * 0.62, size, size * 0.38);
    c.strokeStyle = 'rgba(0,0,0,0.6)'; c.lineWidth = 1.5;
    c.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
    c.fillStyle = '#111';
    c.font = `800 ${Math.round(size * 0.5)}px system-ui, sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(d.name[0], x + size / 2, y + size * 0.45);
    c.globalAlpha = 1;
  }

  /** Your ability: a panel bottom-left on desktop (click or E); a round button on the right on phones. */
  private abilityWidget(st: GameState, cmd: number, touch: boolean, small: boolean, bottom: number) {
    const c = this.ctx, W = this.w, H = this.h;
    const d = COMMANDERS[cmd] ?? COMMANDERS[0];
    const { cooldown } = abilityTimes(cmd);
    const cd = st.me.abilityCd, on = st.me.abilityLeft > 0, ready = cd <= 0;
    if (touch) {
      const r = small ? 30 : 34;
      const cx = W - r - 22, cy = H * 0.5;
      c.fillStyle = on ? 'rgba(255,225,77,0.9)' : 'rgba(20,24,30,0.78)';
      c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
      this.portrait(cx - r * 0.55, cy - r * 0.62, r * 1.1, cmd, !ready && !on);
      c.strokeStyle = ready ? '#ffe14d' : 'rgba(255,255,255,0.35)'; c.lineWidth = 3;
      c.beginPath(); c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (ready ? 1 : 1 - cd / cooldown)); c.stroke();
      this.label(cx, cy + r + 4, ready ? d.active : `${Math.ceil(cd)}s`, 10, '#ffffff', 'center');
      this.buttons.push({ r: { x: cx - r, y: cy - r, w: r * 2, h: r * 2 }, a: 'ability' });
      return;
    }
    const r = { x: 12, y: bottom - 44, w: 190, h: 38 };
    // Active: the panel stays dark (labels carry a dark outline) with a yellow border and a draining bar.
    const { duration } = abilityTimes(cmd);
    c.fillStyle = 'rgba(20,24,30,0.7)';
    c.fillRect(r.x, r.y, r.w, r.h);
    if (on) { c.strokeStyle = '#ffe14d'; c.lineWidth = 2; c.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2); }
    this.portrait(r.x + 3, r.y + 3, 32, cmd, !ready && !on);
    this.label(r.x + 42, r.y + 3, `${d.name} · E: ${d.active}`, 11, on ? '#ffe14d' : '#ffffff', 'left');
    c.fillStyle = 'rgba(0,0,0,0.5)';
    c.fillRect(r.x + 42, r.y + 24, r.w - 50, 6);
    c.fillStyle = on || ready ? '#ffe14d' : '#9fe8ff';
    const frac = on ? (duration > 0 ? Math.min(1, st.me.abilityLeft / duration) : 1) : ready ? 1 : 1 - cd / cooldown;
    c.fillRect(r.x + 42, r.y + 24, (r.w - 50) * frac, 6);
    if (!ready && !on) this.label(r.x + r.w - 6, r.y + 3, `${Math.ceil(cd)}s`, 11, 'rgba(255,255,255,0.8)', 'right');
    this.buttons.push({ r, a: 'ability' });
  }

  /** Commander pick (menu row, C, or the death screen): 8 cards, free pick, from your next deploy. */
  private drawCommanders(st: GameState, small: boolean) {
    const c = this.ctx, W = this.w, H = this.h;
    const pw = Math.min(480, W - 16);
    const cw = (pw - 32 - 8) / 2, ch = small ? 54 : 60;
    const ph = 64 + 4 * (ch + 6) + 34 + 46;
    const p = { x: (W - pw) / 2, y: Math.max(4, (H - ph) / 2), w: pw, h: ph };
    this.panel = p;
    c.fillStyle = 'rgba(14,18,24,0.94)';
    c.fillRect(p.x, p.y, p.w, p.h);
    c.strokeStyle = 'rgba(255,225,77,0.7)'; c.lineWidth = 2;
    c.strokeRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2);
    this.label(W / 2, p.y + 10, 'Commander', small ? 18 : 20, '#ffe9a8', 'center');
    this.label(W / 2, p.y + 34, 'Free pick · any vehicle · from your next deploy', 11, 'rgba(255,255,255,0.65)', 'center');
    const sel = st.me.commander;
    COMMANDERS.forEach((d, i) => {
      const r = { x: p.x + 16 + (i % 2) * (cw + 8), y: p.y + 56 + Math.floor(i / 2) * (ch + 6), w: cw, h: ch };
      const on = i === sel;
      c.fillStyle = on ? 'rgba(255,225,77,0.92)' : 'rgba(20,24,30,0.78)';
      c.fillRect(r.x, r.y, r.w, r.h);
      c.strokeStyle = on ? '#fff' : 'rgba(255,255,255,0.3)'; c.lineWidth = 1.5;
      c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      const ps = ch - 12;
      this.portrait(r.x + 6, r.y + 6, ps, i);
      const tx = r.x + ps + 14, tw = r.w - ps - 20;
      this.fitText(`${d.name} · ${d.role}`, tx, r.y + 6, tw, 12, 700, on ? '#111' : '#fff');
      this.fitText(`Active: ${d.active}`, tx, r.y + 6 + ch * 0.32, tw, 10, 500, on ? '#333' : 'rgba(255,255,255,0.8)');
      this.fitText(`Passive: ${d.passive}`, tx, r.y + 6 + ch * 0.56, tw, 10, 500, on ? '#333' : 'rgba(255,255,255,0.8)');
      this.buttons.push({ r, a: `cmd:${i}` });
    });
    const d = COMMANDERS[sel] ?? COMMANDERS[0];
    const ty = p.y + 56 + 4 * (ch + 6) + 4;
    this.fitText(`${d.active}: ${d.activeText} (${abilityTimes(sel).cooldown}s cooldown)`, p.x + 16, ty, p.w - 32, 11, 500, '#9fe8ff', 'center');
    const r = { x: p.x + 16, y: ty + 24, w: p.w - 32, h: 34 };
    this.card(r, 'Done', '', true);
    this.buttons.push({ r, a: 'commander' });
  }

  /** Text that shrinks (down to 8 px) and then truncates to fit a width. */
  private fitText(text: string, x: number, y: number, w: number, size: number, weight: number, color: string, align: CanvasTextAlign = 'left') {
    const c = this.ctx;
    let s = size;
    c.font = `${weight} ${s}px system-ui, sans-serif`;
    while (s > 8 && c.measureText(text).width > w) { s--; c.font = `${weight} ${s}px system-ui, sans-serif`; }
    let t = text;
    while (t.length > 3 && c.measureText(t).width > w) t = t.slice(0, -2);
    if (t !== text) t = t.slice(0, -1) + '…';
    c.textAlign = align; c.textBaseline = 'top'; c.fillStyle = color;
    c.fillText(t, align === 'center' ? x + w / 2 : x, y);
  }

  private minimap(st: GameState, snap: Snapshot | null, map: GameMap, r: Rect) {
    const c = this.ctx;
    const k = r.w / MAP_W;
    if (this.miniDirty || !this.miniMap) {
      this.miniDirty = false;
      const cv = this.miniMap ?? document.createElement('canvas');
      cv.width = Math.round(r.w * this.dpr);
      cv.height = Math.round(r.h * this.dpr);
      const m = cv.getContext('2d')!;
      const s = k * this.dpr;
      m.fillStyle = '#3e4247';
      m.fillRect(0, 0, cv.width, cv.height);
      m.fillStyle = '#5a7fa0';
      for (const w of map.water) m.fillRect(w.x0 * s, w.y0 * s, (w.x1 - w.x0) * s, (w.y1 - w.y0) * s);
      for (const b of map.buildings) {
        if (b.kind === 'car' || b.kind === 'fence') continue;
        if (b.kind !== 'building' && this.fallen.has(b.id)) continue;
        m.fillStyle = b.kind !== 'building' ? '#8c8576' : this.fallen.has(b.id) ? '#6f6a60' : '#b9b4a8';
        m.fillRect(b.x0 * s, b.y0 * s, Math.max(1, (b.x1 - b.x0) * s), Math.max(1, (b.y1 - b.y0) * s));
      }
      m.fillStyle = 'rgba(224,201,94,0.8)';
      m.fillRect((MAP_W / 2) * s - 0.5, 0, 1, cv.height);
      this.miniMap = cv;
    }
    c.globalAlpha = 0.88;
    c.drawImage(this.miniMap, r.x, r.y, r.w, r.h);
    c.globalAlpha = 1;
    c.strokeStyle = 'rgba(255,255,255,0.45)';
    c.lineWidth = 1;
    c.strokeRect(r.x - 0.5, r.y - 0.5, r.w + 1, r.h + 1);
    for (let i = 0; i < map.points.length; i++) {
      const p = map.points[i], ps = st.points[i];
      c.fillStyle = ps.owner ? SIDE_COL[ps.owner] : '#e8e8e8';
      c.beginPath(); c.arc(r.x + p.x * k, r.y + p.y * k, 4.5, 0, Math.PI * 2); c.fill();
      c.font = '700 7px system-ui, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#111';
      c.fillText(p.name, r.x + p.x * k, r.y + p.y * k + 0.5);
    }
    if (!snap) return;
    const seen = this.spotted(st, snap);
    for (const v of snap.vehicles) {
      if (v.side !== st.me.side && !seen.has(v.id)) continue; // fog: unseen enemies stay off the map
      const me = v.id === st.me.vehicle;
      c.fillStyle = me ? '#ffe14d' : SIDE_COL[v.side];
      const s = me ? 3.2 : 2;
      c.fillRect(r.x + v.x * k - s, r.y + v.y * k - s, s * 2, s * 2);
    }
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
    this.label(x, y + h + 3, `Campaign ${st.campaign.number} · won ${SIDE_SHORT[1]} ${t[1]} : ${SIDE_SHORT[2]} ${t[2]}`, 10, 'rgba(255,255,255,0.7)', 'left');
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

  private iconButton(r: Rect, active: boolean) {
    const c = this.ctx;
    c.fillStyle = active ? 'rgba(255,225,77,0.92)' : 'rgba(20,24,30,0.78)';
    c.fillRect(r.x, r.y, r.w, r.h);
    c.strokeStyle = 'rgba(255,255,255,0.45)';
    c.lineWidth = 1.5;
    c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    c.fillStyle = active ? '#111' : '#fff';
    for (let i = 0; i < 3; i++) c.fillRect(r.x + 9, r.y + r.h / 2 - 6 + i * 5, r.w - 18, 2.5);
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
