// Canvas HUD: drawn with the 2D API onto an offscreen canvas at the device pixel ratio, then shown
// inside the WebGL canvas as a full-screen textured quad (no DOM UI). Owns the button layout and
// answers hit tests for the pointer device with UI action names (see input/intents.ts).
//
// Flows: joining -> battle intro banner (non-blocking) -> fight (kill feed, point toasts, damage
// flash, minimap) -> destroyed (who got you, pick the next vehicle, deploy countdown) -> round over
// (who took which district, your score, the next battle) -> next map. The menu (button, Esc or P)
// holds sound, graphics and how-to-play; the war keeps going underneath it and it never blocks play.
import * as THREE from 'three';
import { MAP_H, MAP_W, SIDE_NAMES, TDM_ARENAS, YARD, inYard, SIDE_SHORT, districtName, rectCorners, type GameMap, type Rect as MapRect, type Side } from '../../sim/map';
import { DISTRICTS, TERRITORIES, owner } from '../../sim/campaign';
import { TUNE, VEHICLE_NAMES, VEHICLE_TYPES, type VehicleType } from '../../sim/tune';
import type { GameMode, WorldEvent } from '../../sim/world';
import { VERSION_STAMP } from '../version.generated';
import { STICK_R, aimR, sticks } from '../input/intents';
import type { BoardRow, GameState, Snapshot } from '../view';
import type { LobbyState } from '../net/client';
import { SIDE_COL } from './scene3d';
import { ALT_BLURB, MAX_LEVEL, SKIN_NAMES, UNLOCKS, altKey, altName, levelOf, perkSummary, unlockLevel, unlockName, type CareerStats, type ProgressState } from '../progress';
import { ALTS_PER_VEHICLE, TDM_ALTS, PERKS_PER_VEHICLE, SKINS_PER_VEHICLE, perkDef, unaimed, weaponOf, type WeaponStats } from '../../sim/tune';
import { COMMANDERS, TDM_COMMANDERS, abilityTimes, loadoutStats, visionRange } from '../../sim/commanders';
import { shapePath } from './shapes';
import { fill, hasUi, loadUiArt, nine, onUiArt, sprite, spriteAt, sweep, uiTexture, UI_SPEC, UI_TINT, type UiName } from './uiArt';

/** The title intro's overlay state (intro.ts TitleIntro.overlay). */
export interface TitleOverlay {
  logo: number; flash: number; black: number; bars: number;
  /** Logo centre height as a fraction of the screen (default: in the sky on portrait, mid-screen otherwise). */
  logoY?: number;
  /** Paints a 2D intro under the logo (logical pixels). */
  backdrop?: (c: CanvasRenderingContext2D, W: number, H: number) => void;
}
/** The game fading in from black after the title intro. */
const FADE_IN_MS = 450;

/**
 * Code-drawn WARFIELD logo, centred on (0, 0) and `w` wide: heavy slanted capitals with a gold
 * gradient, a dark outline and drop shadow, between two chevron wings. Codex's PNG
 * (loose/ui-title-logo.png) replaces it once uploaded.
 */
function drawLogo(c: CanvasRenderingContext2D, w: number) {
  const text = 'WARFIELD';
  let size = w / 5.2;
  c.font = `italic 900 ${size}px "Arial Black", Impact, system-ui, sans-serif`;
  const tw = c.measureText(text).width;
  size *= Math.min(1, (w * 0.8) / tw);
  c.font = `italic 900 ${size}px "Arial Black", Impact, system-ui, sans-serif`;
  const half = c.measureText(text).width / 2;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  // Wings: three chevron bars each side.
  c.fillStyle = '#e8b54a';
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const x = s * (half + 14 + i * size * 0.2), h = size * (0.5 - i * 0.1);
    c.beginPath();
    c.moveTo(x, -h / 2); c.lineTo(x + s * size * 0.12, 0); c.lineTo(x, h / 2);
    c.lineTo(x + s * size * 0.07, h / 2); c.lineTo(x + s * size * 0.19, 0); c.lineTo(x + s * size * 0.07, -h / 2);
    c.closePath(); c.fill();
  }
  c.save();
  c.shadowColor = 'rgba(0,0,0,0.65)'; c.shadowBlur = size * 0.18; c.shadowOffsetY = size * 0.06;
  c.lineJoin = 'round';
  c.lineWidth = size * 0.14;
  c.strokeStyle = '#17120c';
  c.strokeText(text, 0, 0);
  c.restore();
  const g = c.createLinearGradient(0, -size / 2, 0, size / 2);
  g.addColorStop(0, '#fff7dd'); g.addColorStop(0.45, '#ffd76e'); g.addColorStop(0.55, '#e0a032'); g.addColorStop(1, '#b8741c');
  c.fillStyle = g;
  c.fillText(text, 0, 0);
  // A thin rule under the word.
  c.fillStyle = '#e8b54a';
  c.fillRect(-half * 0.7, size * 0.58, half * 1.4, Math.max(2, size * 0.05));
}

const SHAPE: Record<number, 'square' | 'circle' | 'diamond'> = { 0: 'diamond', 1: 'square', 2: 'circle' };

interface Rect { x: number; y: number; w: number; h: number }

/**
 * The HUD canvas is a 2D layer over the game, redrawn only when something on it changes: every
 * frame while an animation runs (capped at BUSY_HZ), otherwise at this rate (countdowns, cooldown
 * bars). What moves every frame lives elsewhere: health bars and point badges in the 3D scene, the
 * screen edge and your health bar in a GPU layer under the HUD, minimap dots and touch sticks on a
 * thin live layer over it.
 */
const IDLE_HZ = 12;
/** Redraw rate while something on the HUD animates. */
const BUSY_HZ = 30;
const MAX_DOTS = 64;
const inside = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;

const SHORT_NAME: Record<VehicleType, string> = { tank: 'Tank', apc: 'APC', heli: 'Heli', aa: 'AA' };
const ROLE: Record<VehicleType, string> = { tank: 'beats ground', apc: 'kills infantry', heli: 'beats tanks', aa: 'beats helis' };
const SHORT: Record<VehicleType, string> = { tank: 'Tank', apc: 'APC', heli: 'Heli', aa: 'AA' };
const other = (s: Side): Side => (s === 1 ? 2 : 1);

// Easing for HUD animation (t in 0..1, clamped).
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const easeOut = (t: number) => 1 - (1 - clamp01(t)) ** 3;
const easeBack = (t: number) => { const y = clamp01(t) - 1; return 1 + y * y * (2.7 * y + 1.7); };
/** Fraction to move toward a target this frame, frame-rate independent. */
const follow = (dt: number, rate: number) => 1 - Math.exp(-rate * dt);

interface FeedLine { parts: { t: string; c: string }[]; until: number; mine: boolean; born: number; y: number }
interface Toast { text: string; color: string; until: number; born: number; y: number; big: boolean }
/** The room-code keys: the code letters (no I or O), then delete. */
const ROOM_KEYS = [...'ABCDEFGHJKLMNPQRSTUVWXYZ', 'del'];

type Overlay = '' | 'menu' | 'help' | 'loadout' | 'commander' | 'start';

export interface HudSettings { sound: boolean; quality: 'high' | 'low' }

export class Hud {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  /** The HUD: a 2D canvas laid over the game's WebGL canvas (owner, 19 Dec 2026: drawing it on
   *  its own layer beats uploading it as a texture, which cost a full-screen copy per redraw). The
   *  browser composites it; it is redrawn only when something on it changes. */
  private canvas = document.createElement('canvas');
  private ctx = this.canvas.getContext('2d')!;
  /** A thin layer above the HUD for what moves every frame over it: minimap dots, touch sticks. */
  private live = document.createElement('canvas');
  private lctx = this.live.getContext('2d')!;
  /** Something is on the live layer (it is cleared only when it was drawn on). */
  private liveDrawn = false;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private buttons: { r: Rect; a: string }[] = [];
  private panel: Rect | null = null;
  private hintUntil = 0;
  /** Shows the controls hint for 10 s (only in the player's first game). */
  showHint() { this.hintUntil = performance.now() + 10000; }
  private introUntil = 0;
  /** The title intro's overlay while it plays (main.ts sets it each frame), else null. */
  title: TitleOverlay | null = null;
  private titleWas = false;
  private fadeInUntil = 0;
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
  /** Frame-rate readout, always shown next to the version stamp (owner request, 6 Dec 2026). */
  menuOpen = false;
  /** The start screen (single player or multiplayer). An offline war runs behind it. */
  startOpen = false;
  /** Landing pages (owner, 10 Dec 2026): the landing itself, private room, campaign, career, how to play. */
  startPage: 'start' | 'multi' | 'lobby' | 'campaign' | 'career' | 'howto' = 'start';
  /** The private room's lobby (page 'lobby'), from the server. */
  lobby: LobbyState | null = null;
  /** Page number on a paged landing page (career unlocks, how to play). */
  pageAt = 0;
  /** A game server is configured (private rooms possible). */
  online = false;
  /** The tutorial's current step, drawn as a card at the top (null outside the tutorial). */
  tutorial: { step: number; total: number; title: string; text: string; done: boolean } | null = null;
  /** The "Fill empty seats with bots" box on the create-room page. */
  roomBots = true;
  /** Letters typed so far for joining a room. */
  codeEntry = '';
  /** The room you are in ('' offline): the menu then offers the invite link and leaving. */
  room = '';
  helpOpen = false;
  settings: HudSettings = { sound: true, quality: 'high' };
  progress: ProgressState | null = null;
  loadoutOpen = false;
  commanderOpen = false;
  loadoutTab: VehicleType = 'tank';
  private roundXp = 0;
  private myCommander = 0;

  // Animation state. Everything eases toward the game state; nothing here changes the game.
  private ga = 1;
  private lastNow = 0;
  private dt = 0;
  private hover: { x: number; y: number } | null = null;
  private pressed: { r: Rect; at: number } | null = null;
  private ov: { kind: Overlay; a: number } = { kind: '', a: 0 };
  private deadAt = 0;
  private deadTotal = 1;
  private wasDead = false;
  private deployAt = 0;
  private mapAt = 0;
  private overAt = 0;
  private wasOver = false;
  private tDisp: Record<Side, number> = { 1: 1, 2: 1 };
  private hpDisp = 1;
  private hpTrail = 1;
  private hpHold = 0;
  private xpDisp = -1;
  private lastLevel = 0;
  private levelAt = 0;
  private pointFlash: number[] = [];
  private killMarks: { x: number; y: number; h: number; at: number }[] = [];
  /** Your hits on an enemy's rear armour: a short popup over the target. */
  private rearMarks: { x: number; y: number; at: number }[] = [];
  /** Whole ammo pips last drawn (a pip spent or loaded redraws at once). */
  private lastPips = '';
  private readyAt = 0;
  private lastCd = 0;
  // Redraw control (see IDLE_HZ) and the GPU layer.
  /** Canvas redraws so far (the debug panel shows the rate). */
  redraws = 0;
  private busy = true;
  private dirty = true;
  private lastDraw = 0;
  private lastPointer = '';
  private lastPhase = '';
  private mm: Rect | null = null;
  private readonly unit = new THREE.PlaneGeometry(1, 1);
  private readonly mat4 = new THREE.Matrix4();
  private readonly col = new THREE.Color();
  private readonly qId = new THREE.Quaternion();
  private readonly vp = new THREE.Vector3();
  private readonly vs = new THREE.Vector3();
  /** Last frame's world-to-screen projection and input kind (the GPU layer places marks with them). */
  private project: ((x: number, y: number, h: number) => { x: number; y: number; visible: boolean }) | null = null;
  private touch = false;
  private gpuAt = 0;
  /** GPU-layer pieces that animate every frame, so the HUD canvas need not re-upload for them. */
  private readonly edge: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly hpBar: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[];
  private readonly markPool: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly markTex: { kill: THREE.Texture; rear: THREE.Texture; hit: THREE.Texture };
  /** Your shots that landed on an enemy: a small cross for a moment (owner, 9 Dec 2026). */
  private hitMarks: { x: number; y: number; h: number; at: number }[] = [];
  /** Hit markers shown so far (the test hook reads it). */
  hitCount = 0;

  constructor() {
    for (const cv of [this.canvas, this.live]) {
      // Input goes to the game canvas underneath (intents.ts); these layers only show.
      cv.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none';
    }
    // The GPU layer under the HUD canvas: red screen edge, health bar, world marks.
    const flat = (color: string, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false });
    // Red screen edge (damage taken, low health), the health bar, and kill / rear / hit marks.
    const layer = (m: THREE.Mesh, order: number) => { m.renderOrder = order; m.frustumCulled = false; m.visible = false; m.matrixAutoUpdate = false; this.scene.add(m); return m; };
    this.edge = layer(new THREE.Mesh(this.unit, new THREE.MeshBasicMaterial({ map: edgeTexture(), color: '#ff281e', transparent: true, depthTest: false, depthWrite: false })), 1) as typeof this.edge;
    this.hpBar = ['#000000', '#fff0dc', UI_TINT.self, '#ffffff'].map((c) => layer(new THREE.Mesh(this.unit, flat(c)), 1) as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>);
    this.markTex = { kill: crossTexture('#ffe14d', 2.5), hit: crossTexture('#ffffff', 2), rear: rearTexture() };
    for (let i = 0; i < 24; i++) this.markPool.push(layer(new THREE.Mesh(this.unit, new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false })), 1) as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>);
    // Codex's UI sprites, when the art is present; until each loads the code-drawn HUD shows.
    onUiArt(() => { this.dirty = true; });
    loadUiArt();
  }

  /** Put the HUD's layers over the game canvas (in `parent`, which positions them). */
  mount(parent: HTMLElement) { parent.append(this.canvas, this.live); }

  resize(w: number, h: number, dpr: number) {
    this.w = w; this.h = h; this.dpr = dpr;
    for (const cv of [this.canvas, this.live]) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    this.liveDrawn = true; // resizing cleared it; draw it afresh
    this.dirty = true;
  }

  /** A new round map: show the battle intro and redraw the minimap. `dir` >= 0 marks fallen buildings. */
  /** Phone action buttons as laid out now (test hook: tests tap the real positions). */
  get pads() { return touchPads(this.w, this.h, Math.min(this.w, this.h) < 500); }

  setMap(map: GameMap, dir: number[]) {
    this.map = map;
    this.fallen = new Set(dir.flatMap((d, i) => (d >= 0 ? [i] : [])));
    this.miniDirty = true;
    this.mapAt = performance.now();
    this.introUntil = this.mapAt + 5500;
    this.pointFlash = [];
    this.feed = [];
    this.roundXp = 0;
    this.dirty = true;
  }

  /** XP gained: a small toast, and a big one per level gained with what it unlocked. */
  onXp(g: { xp: number; reason: string }, before: number, after: number) {
    this.roundXp += g.xp;
    this.toast(`+${g.xp} XP · ${g.reason}`, '#9fe8ff');
    for (let lv = before + 1; lv <= after; lv++) {
      const u = UNLOCKS.find((x) => x.level === lv);
      this.toast(`LEVEL ${lv}${u ? ` · unlocked ${unlockName(u)}` : ''}`, '#ffe14d', true);
    }
  }

  /** A short message (also used for locked loadout picks). */
  notify(text: string) { this.toast(text, '#ffd27a'); }

  /** CSS px -> UI action, or null (the press goes to the game). */
  /** The buttons drawn last frame, by action (tests press them by name). */
  get buttonList(): { a: string; x: number; y: number }[] { return this.buttons.map((b) => ({ a: b.a, x: b.r.x + b.r.w / 2, y: b.r.y + b.r.h / 2 })); }

  hitTest(x: number, y: number): string | null {
    // Last drawn is on top: an open panel's buttons win over the battle buttons under them (the
    // pause menu's bottom rows sit over the fire button on a landscape phone).
    for (let i = this.buttons.length - 1; i >= 0; i--) {
      const b = this.buttons[i];
      if (inside(b.r, x, y)) { this.pressed = { r: b.r, at: performance.now() }; return b.a; }
    }
    if (this.startOpen) return 'noop';
    if (this.menuOpen || this.loadoutOpen || this.commanderOpen) return this.panel && inside(this.panel, x, y) ? 'noop' : 'outside';
    return null;
  }

  /** One of your shots landed on an enemy at (x, y), height h: a small hit cross there. */
  hitMark(x: number, y: number, h: number) {
    const now = performance.now();
    this.hitCount++;
    if (this.hitMarks.length >= 12) this.hitMarks.shift();
    this.hitMarks.push({ x, y, h, at: now });
  }

  /** World events that the HUD reports: kills, point changes, collapses (for the minimap). */
  onEvent(e: WorldEvent, st: GameState | null, snap: Snapshot | null) {
    const now = performance.now();
    if (e.k === 'collapse') { this.fallen.add(e.id); this.miniDirty = true; this.dirty = true; return; }
    if (!st) return;
    if (e.k === 'point' && this.map) {
      const name = this.map.points[e.id]?.name ?? '?';
      const text = e.owner ? `Point ${name} captured by ${SIDE_NAMES[e.owner]}` : `Point ${name} neutralised`;
      this.toast(text, e.owner ? SIDE_COL[e.owner] : '#e8e8e8');
      this.pointFlash[e.id] = now;
      return;
    }
    if (e.k === 'rear') {
      if (e.by !== st.me.player) return;
      if (this.rearMarks.some((m) => now - m.at < 500 && Math.hypot(m.x - e.x, m.y - e.y) < 4)) return;
      this.rearMarks.push({ x: e.x, y: e.y, at: now });
      this.dirty = true;
      return;
    }
    if (e.k !== 'kill' || e.type === 'creep') return;
    const killerV = e.killer ? snap?.vehicles.find((v) => v.player === e.killer) : undefined;
    const ks = other(e.side);
    const killer = killerV ? `${SIDE_SHORT[ks]} ${SHORT[killerV.type]}` : `${SIDE_SHORT[ks]} infantry`;
    const victim = `${SIDE_SHORT[e.side]} ${SHORT[e.type]}`;
    const mine = e.killer === st.me.player || e.victim === st.me.player;
    this.dirty = true;
    if (e.killer === st.me.player) this.killMarks.push({ x: e.x, y: e.y, h: e.type === 'heli' ? (TUNE.vehicles.heli.altitude ?? 14) : 2, at: now });
    this.feed.push({ born: now, y: -1, parts: [{ t: e.killer === st.me.player ? 'You' : killer, c: SIDE_COL[ks] }, { t: ' destroyed ', c: 'rgba(255,255,255,0.75)' }, { t: e.victim === st.me.player ? 'you' : victim, c: SIDE_COL[e.side] }], until: now + 6000, mine });
    if (this.feed.length > 3) this.feed.shift();
    if (e.victim === st.me.player) this.killedBy = killerV ? `${SIDE_SHORT[ks]} ${VEHICLE_NAMES[killerV.type]}` : `${SIDE_SHORT[ks]} infantry`;
    else if (e.killer === st.me.player) this.toast(`You destroyed a ${victim}`, '#ffe14d');
  }

  private toast(text: string, color: string, big = false) {
    const now = performance.now();
    this.dirty = true;
    this.toasts.push({ text, color, until: now + (big ? 3400 : 2600), born: now, y: -1, big });
    if (this.toasts.length > 3) this.toasts.shift();
  }

  draw(st: GameState | null, snap: Snapshot | null, map: GameMap | null, project: (x: number, y: number, h: number) => { x: number; y: number; visible: boolean }, touch: boolean, pointer: { x: number; y: number } | null = null) {
    const c = this.ctx, W = this.w, H = this.h;
    const now = performance.now();
    this.project = project;
    this.touch = touch;
    if (this.title) { this.drawGpuLayer(null, null); this.drawTitle(this.title, touch); return; }
    if (this.titleWas) {
      // The game fades in; the round's battle banner starts over so it is not lost under the intro.
      this.titleWas = false;
      this.fadeInUntil = now + FADE_IN_MS;
      if (this.map && now < this.introUntil) this.introUntil = now + 5500;
    }
    if (now < this.fadeInUntil) this.dirty = true;
    // The landing hides the battle HUD (its GPU layer too): the war holds still behind the menu.
    const landing = this.startOpen && (!!st || this.startPage === 'lobby');
    if (landing) this.drawGpuLayer(null, null); else this.drawGpuLayer(st, snap);
    // Redraw the canvas only when due (see IDLE_HZ).
    // The landing's pages show nothing that changes on its own (their animations set busy), so
    // they redraw only on a change: this key holds everything else they show that can change.
    const kind = this.startOpen ? `s${this.startPage}${this.pageAt}${this.startPage === 'lobby' ? JSON.stringify(this.lobby) : ''}|${this.codeEntry}|${this.room}|${this.status}|${this.online}|${this.roomBots}|${this.settings.sound}${this.settings.quality}|${this.progress?.xp}|${this.toasts.length}` : this.commanderOpen ? 'c' : this.loadoutOpen ? 'l' : this.menuOpen ? (this.helpOpen ? 'h' : 'm') : '';
    const phase = st || kind ? `${st?.phase}:${st?.me.vehicle}:${map ? map.w : 0}:${kind}:${this.tutorial ? this.tutorial.step + this.tutorial.text : ''}` : '';
    const ptr = pointer ? `${Math.round(pointer.x)},${Math.round(pointer.y)}` : '';
    const hoverMatters = !!kind || (!!st && !st.me.vehicle);
    if (phase !== this.lastPhase || (hoverMatters && ptr !== this.lastPointer)) this.dirty = true;
    this.lastPhase = phase;
    this.lastPointer = ptr;
    // State changes redraw at once; animations at BUSY_HZ, so a busy fight does not redraw the
    // whole HUD every frame; otherwise at IDLE_HZ (the battle HUD's clock, cooldowns, pulses).
    // The landing has no such idle changes, so it waits for one (measured: 215 of 216 idle
    // redraws there were identical).
    const idle = landing ? Infinity : 1000 / IDLE_HZ;
    const wait = this.dirty ? 0 : this.busy || this.pressed ? 1000 / BUSY_HZ : idle;
    if (now - this.lastDraw < wait - 1) return;
    this.lastDraw = now;
    this.redraws++;
    this.busy = false;
    this.dirty = false;
    this.dt = this.lastNow ? Math.min(0.1, (now - this.lastNow) / 1000) : 0;
    this.lastNow = now;
    this.hover = pointer;
    this.ga = 1;
    c.globalAlpha = 1;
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
    if (landing) {
      this.drawOverlay(st!, touch, small);
      // Notices on a landing page sit along the bottom edge, clear of the title.
      this.drawToasts(now, small, H - 30);
      this.drawPress(now);
      this.flush();
      return;
    }

    const top = small ? 16 : 8, mid = W / 2;
    // Layout (owner, 6 Dec 2026): minimap top-left under the version stamp; scores, K/D and the kill
    // feed top-right next to the menu button; ammo on the right; the ability on the left; your
    // health as a strip along the whole bottom edge. The middle stays clear for the fight.
    const menuBtn = { x: W - 44, y: top, w: 36, h: small ? 28 : 30 };

    if (st) this.myCommander = st.me.commander;
    if (!st || !map) {
      const dots = '.'.repeat(1 + (Math.floor(now / 400) % 3));
      if (!spriteAt(c, 'warfield-logo', mid, H / 2 - 8, 1)) this.label(mid, H / 2 - 20, 'WARFIELD', 30, '#ffe9a8', 'center');
      this.label(mid, H / 2 + 20, this.status || `Joining the war${dots}`, 15, '#ffffff', 'center');
      this.flush();
      return;
    }

    // Damage flash: a red edge when your vehicle takes a hit.
    const meV = snap?.vehicles.find((v) => v.id === st.me.vehicle);
    if (meV) {
      if (meV.id === this.lastVehicle && meV.hp < this.lastHp - 0.005) this.hurt = Math.min(1, this.hurt + 0.35 + (this.lastHp - meV.hp) * 3);
      this.lastHp = meV.hp;
    }
    if (st.me.vehicle && st.me.vehicle !== this.lastVehicle) {
      this.killedBy = '';
      this.deployAt = now;
      this.hpDisp = this.hpTrail = meV?.hp ?? 1;
    }
    this.lastVehicle = st.me.vehicle;
    // The red edge itself is drawn on the GPU layer (drawGpuLayer), so it never re-uploads the canvas.

    // Health bars and point badges over the world are drawn in 3D (scene3d.ts).
    // Kill, rear-hit and hit marks are drawn on the GPU layer (drawGpuLayer).

    // Top-centre (owner, 6 Dec 2026: back in the centre, kept small): one compact strip, the point
    // badges with both sides' ticket bars just under them, numbers inside the bars.
    const step = small ? 24 : 28, br0 = small ? 9 : 10, bw = 5 * step, br = W - 8;
    // On a narrow screen the strip centres in the gap between the minimap and the menu button.
    const mmRight = 10 + (small ? 120 : 180) + 6, menuLeft = W - 44 - 6, need = bw + 32;
    const sm = mid - need / 2 < mmRight || mid + need / 2 > menuLeft ? (mmRight + menuLeft) / 2 : mid;
    const bx = sm - bw / 2;
    const tdm = st.mode === 'tdm';
    if (tdm) {
      // TDM: the round clock where the point badges sit.
      const left = Math.ceil(st.timeLeft), clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      this.label(sm, top + 2, clock, small ? 15 : 17, left <= 30 && st.phase === 'battle' ? '#ff8f80' : '#ffffff', 'center');
    }
    for (let i = 0; i < map.points.length && !tdm; i++) {
      const ps = st.points[i], px = bx + step / 2 + i * step;
      this.badge(px, top + br0 + 2, map.points[i].name, ps.owner, ps.owner ? SIDE_COL[ps.owner] : '#bdbdbd', br0, ps.contested, ps.progress);
      this.captureRing(i, px, top + br0 + 2, br0, ps.owner ? SIDE_COL[ps.owner] : '#ffffff');
    }
    const half = Math.min(bw / 2 + 14, (menuLeft - mmRight) / 2 - 2), th = 12, tky = top + br0 * 2 + 8;
    for (const side of [1, 2] as Side[]) {
      const t = Math.max(0, st.tickets[side]);
      this.tDisp[side] += (t / (tdm ? TUNE.tdm.tickets : TUNE.round.tickets) - this.tDisp[side]) * follow(this.dt, 6);
      const frac = clamp01(this.tDisp[side]);
      const x = side === 1 ? sm - 2 - half : sm + 2;
      if (nine(c, side === 1 ? 'tickets-left' : 'tickets-right', x, tky - 1, half, th + 2)) {
        fill(c, 'tickets-fill', x + 2, tky + 1, half - 4, th - 2, frac, SIDE_COL[side], side === 1);
      } else {
        c.fillStyle = 'rgba(0,0,0,0.5)';
        c.fillRect(x, tky, half, th);
        c.fillStyle = SIDE_COL[side];
        if (side === 1) c.fillRect(x + half * (1 - frac), tky, half * frac, th);
        else c.fillRect(x, tky, half * frac, th);
      }
      // Each side's tickets sit inside its bar, at the outer end.
      this.label(side === 1 ? x + 4 : x + half - 4, tky + 1, `${Math.ceil(t)}`, 10, '#ffffff', side === 1 ? 'left' : 'right');
    }
    // Top-right: your K/D under the menu button, then the kill feed.
    this.label(br, top + 38, `K ${st.me.kills}  D ${st.me.deaths}`, 10, 'rgba(255,255,255,0.7)', 'right');

    // Menu button.
    this.iconButton(menuBtn, this.menuOpen);
    this.buttons.push({ r: menuBtn, a: 'menu' });

    // Minimap: top-left, under the version stamp.
    const mh = (small ? 120 : 180) * (MAP_H / MAP_W), mw = mh * (map.w / MAP_H); // a TDM arena is narrower
    const mm = { x: 10, y: 20, w: mw, h: mh };
    this.minimap(st, snap, map, mm);

    // Kill feed: top-right, under your K/D.
    const fx = W - 8, fy0 = top + 54;
    // Lines slide in from the right, glide up as older ones leave, and fade out.
    let fy = fy0;
    this.feed = this.feed.filter((f) => f.until > now);
    for (const f of this.feed.slice(-3)) {
      if (now - f.born < 240) this.busy = true; // slide-in only; the glide and fade run at the idle rate
      f.y = f.y < 0 ? fy : f.y + (fy - f.y) * follow(this.dt, 14);
      const ain = easeOut((now - f.born) / 240);
      this.alpha(ain * clamp01((f.until - now) / 450));
      c.font = `600 ${small ? 10 : 11}px system-ui, sans-serif`;
      const widths = f.parts.map((p) => c.measureText(p.t).width);
      const total = widths.reduce((a, b) => a + b, 0);
      const ox = (1 - ain) * 40;
      if (!nine(c, 'feed-line', fx - total - 10 + ox, f.y - 2, total + 12, small ? 15 : 17)) {
        c.fillStyle = f.mine ? 'rgba(255,225,77,0.28)' : 'rgba(0,0,0,0.4)';
        c.fillRect(fx - total - 8 + ox, f.y - 2, total + 8, small ? 15 : 17);
      } else if (f.mine) {
        c.fillStyle = 'rgba(255,225,77,0.22)';
        c.fillRect(fx - total - 8 + ox, f.y, total + 8, small ? 11 : 13);
      }
      let x = fx - total - 4 + ox;
      f.parts.forEach((p, i) => { this.label(x, f.y, p.t, small ? 10 : 11, p.c, 'left'); x += widths[i]; });
      fy += small ? 16 : 18;
    }
    this.alpha(1);

    this.drawToasts(now, small);

    // Bottom-centre: your health bar is drawn on the GPU layer (drawGpuMarks); its row anchors the widgets.
    if (meV) {
      const sh = touch ? 8 : 9, hw = Math.round(Math.min(260, Math.max(150, W * (touch ? 0.4 : 0.22)))), hx = mid - hw / 2, y = H - sh - (touch ? 10 : 12);
      // Home yard (owner, 6 Dec 2026): safe ground where a changed loadout swaps in at once.
      if (inYard(meV.side, meV.x, map.w)) this.yardRow(st, touch, small, y - 2 - (touch ? 6 : 8));
      this.abilityWidget(st, meV.cmd, touch, small, y - 8);
      this.weaponWidget(st, meV, touch, small, y - 8);
    }

    // Vehicle choice: big cards while waiting to deploy, a small row otherwise.
    const dead = !st.me.vehicle && st.phase === 'battle';
    if (dead && !this.wasDead) { this.deadAt = now; this.deadTotal = Math.max(0.5, st.me.respawnIn); }
    this.wasDead = dead;
    if (dead) {
      // The band fades in, the title drops in, and the cards rise in one after another.
      const age = now - this.deadAt, a = easeOut(age / 300);
      if (age < 700) this.busy = true;
      // TDM is tanks only (owner, 10 Dec 2026): one card.
      const types = st.mode === 'tdm' ? (['tank'] as VehicleType[]) : VEHICLE_TYPES;
      const cw = Math.min(110, (W - 40) / 4 - 8), ch = small ? 54 : 64;
      const total = cw * types.length + 8 * (types.length - 1);
      const y = H * 0.62;
      c.fillStyle = `rgba(0,0,0,${0.35 * a})`;
      c.fillRect(0, y - 74, W, ch + 132);
      const sy = (1 - a) * -10;
      this.alpha(a);
      if (this.killedBy) this.label(mid, y - 66 + sy, `Destroyed by ${this.killedBy}`, 14, '#ff8f80', 'center');
      this.label(mid, y - 44 + sy, `Deploying in ${st.me.respawnIn.toFixed(1)}s${types.length > 1 ? ' · pick your vehicle' : ''}`, 17, '#ffffff', 'center');
      const bw = Math.min(220, W - 60), prog = clamp01(1 - st.me.respawnIn / this.deadTotal);
      if (nine(c, 'respawn-frame', mid - bw / 2, y - 21, bw, 8)) fill(c, 'respawn-fill', mid - bw / 2 + 2, y - 19, bw - 4, 4, prog);
      else {
        c.fillStyle = 'rgba(0,0,0,0.5)';
        c.fillRect(mid - bw / 2, y - 18, bw, 3);
        c.fillStyle = '#ffe14d';
        c.fillRect(mid - bw / 2, y - 18, bw * prog, 3);
      }
      types.forEach((t, j) => {
        const i = VEHICLE_TYPES.indexOf(t);
        const r = { x: mid - total / 2 + j * (cw + 8), y, w: cw, h: ch };
        const k = (age - 80 - j * 60) / 300;
        c.save();
        c.translate(0, (1 - easeBack(k)) * 24);
        this.alpha(clamp01(k * 1.6));
        this.card(r, `${touch ? '' : `${i + 1} `}${VEHICLE_NAMES[t]}`, ROLE[t], t === st.me.choice, false, `class-${t}`);
        c.restore();
        this.buttons.push({ r, a: `choose:${i}` });
      });
      this.alpha(clamp01((age - 380) / 250));
      const lo = this.progress?.loadouts[st.me.choice];
      if (lo) {
        const perk = perkDef(st.me.choice, lo.perk)?.name ?? 'No perk';
        const cmd = COMMANDERS[st.me.commander] ?? COMMANDERS[0];
        const text = `${cmd.name} (${cmd.role}) · ${perk} · ${altName(st.me.choice, st.mode === 'tdm' ? st.me.alt : lo.alt)} · ${SKIN_NAMES[st.me.choice][lo.skin]} shape`;
        this.label(mid, y + ch + 8, text, 12, 'rgba(255,255,255,0.85)', 'center');
        const r = { x: mid - 126, y: y + ch + 26, w: 120, h: 26 };
        this.card(r, 'Loadout', '', false, true);
        this.buttons.push({ r, a: 'loadout' });
        const r2 = { x: mid + 6, y: y + ch + 26, w: 120, h: 26 };
        this.card(r2, 'Commander', '', false, true);
        this.buttons.push({ r: r2, a: 'commander' });
      }
      this.alpha(1);
    }

    // Battle intro: names the fight and the goal, fades out; play continues underneath.
    // The band opens from the centre, the title slides in, then all of it fades out.
    if (now < this.introUntil && st.phase === 'battle' && !dead && !this.startOpen) {
      const age = now - (this.introUntil - 5500);
      const out = Math.min(1, (this.introUntil - now) / 700);
      if (age < 1000 || out < 1) this.busy = true;
      const open = easeOut((age - 250) / 400);
      const bh = small ? 70 : 76;
      this.alpha(out);
      const bannerW = Math.min(W - 16, small ? 520 : 680);
      if (open > 0 && !nine(c, 'battle-banner', mid - (bannerW / 2) * open, H * 0.3, bannerW * open, bh)) {
        c.fillStyle = 'rgba(0,0,0,0.45)';
        c.fillRect(mid - (W / 2) * open, H * 0.3, W * open, bh);
        c.fillStyle = 'rgba(255,225,77,0.85)';
        c.fillRect(mid - (W / 2) * open, H * 0.3, W * open, 2);
        c.fillRect(mid - (W / 2) * open, H * 0.3 + bh - 2, W * open, 2);
      }
      const t1 = easeOut((age - 450) / 350), t2 = easeOut((age - 600) / 350);
      this.alpha(out * t1);
      const tdmB = st.mode === 'tdm';
      this.label(mid - (1 - t1) * 40, H * 0.3 + 10, tdmB ? `Team Deathmatch in ${districtName(map.districts[0])}${map.arena < 0 ? ` and ${districtName(map.districts[1])}` : ''}` : `Battle for ${districtName(map.districts[0])} and ${districtName(map.districts[1])}`, small ? 18 : 22, '#ffe9a8', 'center');
      this.alpha(out * t2);
      this.label(mid + (1 - t2) * 40, H * 0.3 + (small ? 40 : 44), tdmB ? `Every vehicle lost costs a ticket. First to empty the other side's ${TUNE.tdm.tickets} wins.` : 'Capture points, destroy what stands in the way. The winner takes the district.', small ? 11 : 13, '#ffffff', 'center');
      this.alpha(1);
    }

    const over = st.phase === 'over' && (!!st.winner || st.mode === 'tdm');
    if (over && !this.wasOver) this.overAt = now;
    this.wasOver = over;
    if (over) {
      // The band opens, the result stamps in, and the lines below follow.
      const r = st.result;
      const won = st.winner === st.me.side, draw = !st.winner;
      const age = now - this.overAt, open = easeOut(age / 320);
      if (age < 900) this.busy = true;
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.fillRect(0, H * 0.32 + 62 * (1 - open), W, 124 * open);
      c.fillStyle = won || draw ? 'rgba(255,225,77,0.85)' : 'rgba(255,143,128,0.85)';
      c.fillRect(0, H * 0.32 + 62 * (1 - open), W, 2);
      const k = 1.8 - 0.8 * easeBack((age - 150) / 420);
      c.save();
      c.translate(mid, H * 0.32 + 10 + (small ? 12 : 15));
      c.scale(k, k);
      this.alpha(clamp01((age - 150) / 200));
      this.label(0, -(small ? 12 : 15), draw ? 'DRAW' : won ? 'VICTORY' : 'DEFEAT', small ? 24 : 30, won || draw ? '#ffe14d' : '#ff8f80', 'center');
      c.restore();
      this.alpha(clamp01((age - 500) / 300));
      const head = !st.winner ? `Round ${st.round} ends level, ${Math.ceil(st.tickets[1])} to ${Math.ceil(st.tickets[2])}` : r ? `${SIDE_NAMES[st.winner]} takes ${districtName(r.taken)}` : `${SIDE_NAMES[st.winner]} wins round ${st.round}`;
      this.label(mid, H * 0.32 + 46, head, small ? 15 : 17, st.winner ? SIDE_COL[st.winner] : '#ffffff', 'center');
      if (st.mode === 'tdm') {
        this.label(mid, H * 0.32 + 70, `Team Deathmatch: ${Math.ceil(st.tickets[1])} to ${Math.ceil(st.tickets[2])} tickets left`, 12, '#ffffff', 'center');
      } else if (r?.campaignWon) {
        if (small) {
          this.label(mid, H * 0.32 + 66, `${SIDE_NAMES[st.winner as Side]} holds all ${TERRITORIES} districts`, 12, '#ffe14d', 'center');
          this.label(mid, H * 0.32 + 80, `and wins campaign ${st.campaign.number - 1}. The war resets to 4-4.`, 12, '#ffe14d', 'center');
        } else {
          this.label(mid, H * 0.32 + 70, `${SIDE_NAMES[st.winner as Side]} holds all ${TERRITORIES} districts and wins campaign ${st.campaign.number - 1}. The war resets to 4-4.`, 12, '#ffe14d', 'center');
        }
      } else {
        const [l, rr] = [st.campaign.front, st.campaign.front + 1];
        this.label(mid, H * 0.32 + 70, `The front moves. Next battle: ${districtName(l)} vs ${districtName(rr)}`, 12, '#ffffff', 'center');
      }
      const next = st.mode === 'tdm' && st.online ? `back to the lobby in ${Math.ceil(st.overLeft)}s` : `next round in ${Math.ceil(st.overLeft)}s`;
      this.label(mid, H * 0.32 + (small ? 98 : 92), `Your round: ${st.me.kills} kills, ${st.me.deaths} deaths, +${this.roundXp} XP · ${next}`, 12, 'rgba(255,255,255,0.8)', 'center');
      // TDM scoreboard (owner, 12 Dec 2026): every player's kills and deaths this round.
      if (st.board?.length) {
        const bw = Math.min(W - 24, 420);
        this.boardTable(st.board, mid - bw / 2, H * 0.32 + (small ? 118 : 114), bw, { player: st.me.player }, small);
      }
      this.alpha(1);
    }

    if (now < this.hintUntil && !dead && !(meV && inYard(meV.side, meV.x, map.w)) && !this.startOpen && !this.menuOpen && !this.loadoutOpen && !this.commanderOpen) {
      const hint = touch ? 'Left thumb: drive · Fire button: tap to shoot the red target, drag to aim' : 'WASD drive · mouse aim · LMB main · RMB/Q alternate · E ability · Esc menu';
      this.label(mid, H - (small ? 42 : 44), hint, 12, 'rgba(255,255,255,0.8)', 'center');
    }
    if (this.status) this.label(mid, top + 66, this.status, 12, '#ffd27a', 'center');

    // Deploy: a quick fade from dark hides the camera cut, and a ring marks your new vehicle.
    const dAge = now - this.deployAt;
    if (this.deployAt && dAge < 600) {
      this.busy = true;
      const u = dAge / 600;
      c.fillStyle = `rgba(8,10,14,${0.6 * (1 - easeOut(u * 1.4))})`;
      c.fillRect(0, 0, W, H);
      if (meV) {
        const p = project(meV.x, meV.y, meV.type === 'heli' ? (TUNE.vehicles.heli.altitude ?? 14) : 1);
        if (p.visible) {
          const s = toPx(p);
          this.alpha(1 - u);
          if (!spriteAt(c, 'player-ring', s.x, s.y, (32 + 140 * easeOut(u)) / 64)) {
            c.strokeStyle = `rgba(255,225,77,${1 - u})`;
            c.lineWidth = 3 * (1 - u) + 1;
            c.beginPath(); c.arc(s.x, s.y, 16 + 70 * easeOut(u), 0, Math.PI * 2); c.stroke();
          }
          this.alpha(1);
        }
      }
    }
    if (this.tutorial && st) this.drawTutorial(this.tutorial, small);
    this.drawOverlay(st, touch, small);
    this.drawPress(now);
    // New map: fade in from dark (covers the map swap at a round change).
    const mAge = now - this.mapAt;
    if (mAge < 900) {
      this.busy = true;
      c.fillStyle = `rgba(8,10,14,${0.95 * (1 - easeOut(mAge / 900))})`;
      c.fillRect(0, 0, W, H);
    }
    this.flush();
  }

  /** Set the alpha for what is drawn next, on top of the current layer's fade. */
  private alpha(a: number) { this.ctx.globalAlpha = this.ga * a; }

  /** Toasts: points changing hands, your kills, notices (also over the landing pages). */
  private drawToasts(now: number, small: boolean, y0?: number) {
    const c = this.ctx, H = this.h, mid = this.w / 2;
    // Toasts drop in, reflow smoothly and fade; level-ups pop in larger.
    this.toasts = this.toasts.filter((t) => t.until > now);
    // From the bottom (y0 given), a stack grows upward so every toast stays on screen.
    const ty0 = y0 !== undefined ? y0 - (this.toasts.length - 1) * 24 : H * (small ? 0.24 : 0.2);
    let ty = ty0;
    for (const t of this.toasts) {
      if (now - t.born < 600 || t.until - now < 350 || Math.abs(t.y - ty) > 0.5) this.busy = true;
      t.y = t.y < 0 ? ty : t.y + (ty - t.y) * follow(this.dt, 14);
      const age = now - t.born, ain = easeOut(age / 220);
      const k = t.big ? 0.6 + 0.4 * easeBack(age / 380) : 1;
      c.save();
      c.translate(mid, t.y - (1 - ain) * 12);
      c.scale(k, k);
      this.alpha(ain * clamp01((t.until - now) / 350));
      if (!t.big && hasUi('toast')) {
        c.font = '600 14px system-ui, sans-serif';
        const w = c.measureText(t.text).width + 28;
        nine(c, 'toast', -w / 2, -3, w, 22);
      }
      if (t.big) {
        c.font = '600 16px system-ui, sans-serif';
        const w = c.measureText(t.text).width + 28;
        if (!nine(c, 'toast-big', -w / 2, -6, w, 30)) {
          c.fillStyle = 'rgba(20,16,4,0.6)';
          c.fillRect(-w / 2, -3, w, 24);
        }
        c.fillStyle = `rgba(255,225,77,${0.9 * (1 - clamp01(age / 600))})`;
        c.fillRect(-w / 2, -3, w * easeOut(age / 400), 2);
      }
      this.label(0, 0, t.text, t.big ? 16 : 14, t.color, 'center');
      c.restore();
      this.alpha(1);
      ty += t.big ? (hasUi('toast-big') ? 32 : 26) : hasUi('toast') ? 24 : 20;
    }
  }

  /**
   * The open panel (menu, help, loadout, commander) scales and fades in over a light dim, and fades
   * out when closed. Buttons answer only while it is open.
   */
  private drawOverlay(st: GameState, touch: boolean, small: boolean) {
    const kind: Overlay = this.startOpen ? 'start' : this.commanderOpen ? 'commander' : this.loadoutOpen ? 'loadout' : this.menuOpen ? (this.helpOpen ? 'help' : 'menu') : '';
    if (kind && kind !== this.ov.kind) { this.ov.a = this.ov.kind ? Math.min(this.ov.a, 0.55) : this.ov.a; this.ov.kind = kind; }
    this.ov.a = clamp01(this.ov.a + (kind ? this.dt / 0.2 : -this.dt / 0.14));
    // Still fading in or out (a fade can start at 0 on a frame with no elapsed time).
    if (kind ? this.ov.a < 1 : this.ov.a > 0) this.busy = true;
    if (this.ov.a <= 0) { this.ov.kind = ''; return; }
    const c = this.ctx, W = this.w, H = this.h;
    const open = !!kind, e = easeOut(this.ov.a);
    c.fillStyle = `rgba(4,6,10,${(this.ov.kind === 'start' ? 0.6 : 0.3) * e})`;
    c.fillRect(0, 0, W, H);
    const k = 0.94 + 0.06 * (open ? easeBack(this.ov.a) : e);
    c.save();
    c.translate(W / 2, H / 2); c.scale(k, k); c.translate(-W / 2, -H / 2);
    this.ga = e;
    this.alpha(1);
    const n = this.buttons.length, help = this.helpOpen;
    this.helpOpen = this.ov.kind === 'help';
    if (this.ov.kind === 'start') this.drawStart(st, small);
    else if (this.ov.kind === 'commander') this.drawCommanders(st, small);
    else if (this.ov.kind === 'loadout') this.drawLoadout(st, small);
    else this.drawMenu(st, touch, small);
    this.helpOpen = help;
    if (!open) { this.buttons.length = n; this.panel = null; }
    c.restore();
    this.ga = 1;
    this.alpha(1);
  }

  /** A pressed button flashes and its outline swells for a moment. */
  private drawPress(now: number) {
    const p = this.pressed;
    if (!p) return;
    const u = (now - p.at) / 260;
    if (u >= 1) { this.pressed = null; return; }
    this.busy = true;
    const c = this.ctx, g = 5 * easeOut(u);
    c.fillStyle = `rgba(255,255,255,${0.28 * (1 - u)})`;
    c.fillRect(p.r.x, p.r.y, p.r.w, p.r.h);
    c.strokeStyle = `rgba(255,225,77,${0.9 * (1 - u)})`;
    c.lineWidth = 2;
    c.strokeRect(p.r.x - g, p.r.y - g, p.r.w + g * 2, p.r.h + g * 2);
  }

  /** A point that just changed hands sends out two rings in the new owner's colour. */
  private captureRing(i: number, x: number, y: number, r: number, color: string) {
    const at = this.pointFlash[i];
    if (!at) return;
    const age = performance.now() - at;
    if (age > 900) return;
    this.busy = true;
    const c = this.ctx;
    c.strokeStyle = color;
    for (const d of [0, 220]) {
      const u = (age - d) / 680;
      if (u < 0 || u > 1) continue;
      this.alpha(1 - u);
      c.lineWidth = 3 * (1 - u) + 1;
      c.beginPath(); c.arc(x, y, r + 3 + 20 * easeOut(u), 0, Math.PI * 2); c.stroke();
    }
    this.alpha(1);
  }

  /** Ammo pips: full ones bright, the one refilling drawn in part. */
  private pips(x: number, y: number, W: WeaponStats, ammo: number, pw: number, ph: number) {
    const c = this.ctx;
    for (let i = 0; i < W.mag; i++) {
      const px = x + i * (pw + 3), f = clamp01(ammo - i);
      if (sprite(c, f >= 1 ? 'ammo-full' : f > 0 ? 'ammo-refilling' : 'ammo-empty', px, y, pw, ph)) continue;
      c.fillStyle = 'rgba(0,0,0,0.55)';
      c.fillRect(px, y, pw, ph);
      if (f <= 0) continue;
      c.fillStyle = f >= 1 ? '#fff6cc' : 'rgba(200,205,215,0.6)';
      c.fillRect(px, y + (1 - f) * ph, pw, f * ph);
    }
  }

  /** Seconds until the next pip loads (shown only while the magazine is empty). */
  private refillText(W: WeaponStats, ammo: number): string {
    return ammo >= 1 ? '' : `${((1 - (ammo % 1)) * W.refillSec).toFixed(1)}s`;
  }

  /**
   * Weapon status, bottom-left: main and alternate weapon, their ammo pips and the refill time when
   * empty. On phones the alternate weapon also has its own drag-to-aim button on the right.
   */
  private weaponWidget(st: GameState, meV: { type: VehicleType; perk: number; cmd: number }, touch: boolean, small: boolean, bottom: number) {
    const c = this.ctx, W = this.w, H = this.h;
    const ls = loadoutStats(meV.type, meV.perk, meV.cmd);
    const wpn = [weaponOf(ls, 0), weaponOf(ls, 1, st.me.alt)];
    const ammo = st.me.ammo;
    // A lock-on missile shows its lock instead of a reload time while it has a pip.
    const lockText = wpn[1].lockSec > 0 && ammo[1] >= 1 ? (st.me.lock ? (st.me.lockT >= 1 ? 'LOCKED' : `lock ${Math.floor(st.me.lockT * 10) * 10}%`) : 'no lock') : '';
    const key = `${Math.floor(ammo[0])}:${Math.floor(ammo[1])}:${lockText}`;
    if (key !== this.lastPips) { this.lastPips = key; this.dirty = true; }
    // Weapon rows on the right. Desktop: both, bottom-right. Phone: the main weapon only, above the
    // alternate weapon's button (which shows its own ammo).
    const L = touchPads(W, H, small);
    const r = L.altR, cx = L.altX, cy = L.altY;
    const keys = ['LMB', 'RMB'];
    for (let i = 0; i < (touch ? 0 : 2); i++) {
      const Wp = wpn[i], y = touch ? cy - r - 34 : bottom - (2 - i) * 18;
      const rw = touch ? 152 : 210, x0 = W - 8 - rw;
      const name = `${keys[i] ? keys[i] + ' ' : ''}${Wp.name}`;
      if (!nine(c, 'weapon-row', x0, y - 2, rw, 18)) {
        c.fillStyle = 'rgba(20,24,30,0.55)';
        c.fillRect(x0 + 2, y - 1, rw - 4, 16);
      }
      this.label(x0 + 6, y, name, 11, i ? '#ffc29a' : '#ffffff', 'left');
      const pw = Wp.mag > 4 ? 9 : 14;
      this.pips(x0 + rw - 78, y + 3, Wp, ammo[i], pw, 8);
      const t = (i === 1 && lockText) || this.refillText(Wp, ammo[i]);
      if (t) this.label(x0 + rw - 6, y, t, 10, t === 'LOCKED' ? '#A6F03A' : 'rgba(255,255,255,0.8)', 'right');
    }
    if (!touch) return;
    // Phone: the main weapon's fire button, bottom-right (owner, 9 Dec 2026: Mobile Legends style).
    // Tap: one shot at the target outlined in red. Press and drag: aim by hand, release to fire.
    {
      const P = wpn[0], a = ammo[0], ready = a >= 1, held = !!sticks.aim, R = L.fireR, fx = L.fireX, fy = L.fireY;
      c.fillStyle = held ? 'rgba(70,60,20,0.9)' : ready ? 'rgba(20,24,30,0.82)' : 'rgba(20,24,30,0.6)';
      c.beginPath(); c.arc(fx, fy, R, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 3;
      c.beginPath(); c.arc(fx, fy, R, 0, Math.PI * 2); c.stroke();
      c.strokeStyle = ready ? '#ffe14d' : 'rgba(255,255,255,0.45)'; c.lineWidth = 4;
      c.beginPath(); c.arc(fx, fy, R, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (a >= P.mag ? 1 : a % 1)); c.stroke();
      // Crosshair icon.
      const k = R * 0.34;
      c.strokeStyle = ready ? '#ffffff' : 'rgba(255,255,255,0.5)'; c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath(); c.arc(fx, fy - R * 0.12, k, 0, Math.PI * 2);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(fx + dx * k * 0.55, fy - R * 0.12 + dy * k * 0.55); c.lineTo(fx + dx * k * 1.5, fy - R * 0.12 + dy * k * 1.5); }
      c.stroke(); c.lineCap = 'butt';
      const pw = P.mag > 4 ? 6 : 9;
      this.pips(fx - (P.mag * (pw + 3) - 3) / 2, fy + R * 0.42, P, a, pw, 6);
      const t = this.refillText(P, a);
      this.label(fx, fy + R + 4, t ? `${P.name} ${t}` : P.name, 10, '#ffffff', 'center');
      const pad = 14;
      this.buttons.push({ r: { x: fx - R - pad, y: fy - R - pad, w: R * 2 + pad * 2, h: R * 2 + pad * 2 }, a: 'firestick' });
    }
    // Phone: the alternate weapon's button. Press and drag to aim, release to fire; tap: nearest target.
    const A = wpn[1], a = ammo[1], ready = a >= 1;
    const held = !!sticks.alt;
    const art = spriteAt(c, held ? 'alt-held' : ready ? 'alt-normal' : 'alt-empty', cx, cy, (r * 2) / 72 * 1.12);
    if (!art) {
      c.fillStyle = ready ? 'rgba(60,30,14,0.82)' : 'rgba(20,24,30,0.7)';
      c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
    }
    c.strokeStyle = ready ? '#ff9a5a' : 'rgba(255,255,255,0.3)'; c.lineWidth = 3;
    c.beginPath(); c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (a >= A.mag ? 1 : a % 1)); c.stroke();
    const pw = A.mag > 4 ? 6 : 9;
    const t = lockText || this.refillText(A, a);
    if (art) {
      // The sprite carries the icon: pips low inside the button, the weapon name underneath.
      this.pips(cx - (A.mag * (pw + 3) - 3) / 2, cy + r * 0.5, A, a, pw, 6);
      this.label(cx, cy + r + 4, t ? `${A.name} ${t}` : A.name, 10, '#ffffff', 'center');
    } else {
      this.fitText(A.name, cx - r + 4, cy - 12, r * 2 - 8, 10, 600, '#ffffff', 'center');
      this.pips(cx - (A.mag * (pw + 3) - 3) / 2, cy + 4, A, a, pw, 7);
      this.label(cx, cy + r + 4, t || (unaimed(A) ? 'tap: use' : 'drag · tap'), 10, '#ffffff', 'center');
    }
    // A generous touch margin: a near miss used to start the main aim stick and fire the main gun.
    const pad = 16;
    this.buttons.push({ r: { x: cx - r - pad, y: cy - r - pad, w: r * 2 + pad * 2, h: r * 2 + pad * 2 }, a: 'altstick' });
  }

  private drawMenu(st: GameState, touch: boolean, small: boolean) {
    const c = this.ctx, W = this.w, H = this.h;
    const pw = Math.min(340, W - 32);
    const rows = this.helpOpen ? [] : ['resume', 'loadout', 'commander', 'sound', 'quality', 'help', ...(this.room ? ['room:copy', 'room:leave'] : []), 'home'];
    const helpLines = touch
      ? ['Left thumb: drive', 'Big fire button: tap to shoot the red-outlined target; drag to aim by hand', 'Orange button: alternate weapon (drag or tap)', 'Round button above: commander ability', 'Pick your next vehicle on the respawn screen']
      : ['WASD or arrows: drive', 'Mouse: aim · left click or Space: main weapon', 'Right click or Q: alternate weapon', 'E or Shift: commander ability', '1-4: next vehicle (shown when you respawn) · L: loadout · C: commander · M: sound'];
    const rules = [
      'Hold capture points (A-E) with your infantry.',
      'Deaths and lost points drain tickets; at zero the',
      'round is lost and so is the district.',
      'Tank beats ground · Heli beats tanks · AA beats helis',
      'APC shreds infantry. Shoot buildings to open lanes.',
    ];
    // The campaign map and your level live here rather than on the battle screen (owner, 6 Dec 2026).
    // Short screens (a landscape phone) drop the campaign strip and tighten the rows so all fit.
    const short = H < 480;
    const extra = this.helpOpen || short ? 0 : 58;
    const step = Math.max(32, Math.min(50, Math.floor((H - 16 - 84 - extra) / Math.max(1, rows.length))));
    const ph = this.helpOpen ? 84 + (helpLines.length + rules.length) * 18 + 58 : 84 + extra + rows.length * step;
    const p = { x: (W - pw) / 2, y: Math.max(8, (H - ph) / 2), w: pw, h: ph };
    this.panel = p;
    this.panelBg(p, 0.92);
    if (this.helpOpen || !spriteAt(c, 'warfield-logo', W / 2, p.y + 23, small ? 0.48 : 0.55)) this.label(W / 2, p.y + 14, this.helpOpen ? 'How to play' : 'WARFIELD', small ? 20 : 22, '#ffe9a8', 'center');
    if (!short) this.label(W / 2, p.y + 44, 'The war goes on while this menu is open', 11, 'rgba(255,255,255,0.6)', 'center');
    let y = p.y + 72;
    if (this.helpOpen) {
      for (const l of helpLines) { this.fitText(l, p.x + 18, y, p.w - 36, 12, 500, '#ffffff'); y += 18; }
      y += 6;
      for (const l of rules) { this.label(p.x + 18, y, l, 12, 'rgba(255,255,255,0.8)', 'left'); y += 18; }
      const r = { x: p.x + 16, y: y + 8, w: p.w - 32, h: 38 };
      this.card(r, 'Back', '', false);
      this.buttons.push({ r, a: 'help' });
      return;
    }
    if (this.map && extra) {
      const tw = TERRITORIES * 20 + (TERRITORIES - 1) * 2; // the tiles at 20 px with 2 px gaps
      this.macro(st, this.map, p.x + Math.max(16, (p.w - tw) / 2), y - 4, false);
    }
    if (extra) this.xpBar(p.x + Math.max(16, (p.w - 120) / 2), y + 26);
    y += extra;
    const text: Record<string, string> = {
      resume: 'Resume',
      loadout: 'Loadout: perks, weapons, shapes',
      commander: `Commander: ${COMMANDERS[this.myCommander]?.name ?? '?'}`,
      sound: `Sound: ${this.settings.sound ? 'On' : 'Off'}`,
      quality: `Graphics: ${this.settings.quality === 'high' ? 'High (shadows)' : 'Low (faster)'}`,
      help: 'How to play',
      'room:copy': `Room ${this.room} · copy invite link`,
      'room:leave': 'Leave room (play solo)',
      home: this.room ? 'Main menu (leaves the room)' : 'Main menu',
    };
    for (const a of rows) {
      const r = { x: p.x + 16, y, w: p.w - 32, h: step - 10 };
      this.card(r, text[a], '', a === 'resume');
      this.buttons.push({ r, a: a === 'resume' ? 'close' : a });
      y += step;
    }
  }

  /**
   * The start screen. Page 'start': single player or multiplayer. Page 'multi': create a room (with
   * the bots box) or type a 4-letter code to join one. Letters come from the on-screen keys or the
   * keyboard, so phones need no text field.
   */
  private drawStart(st: GameState, small: boolean) {
    if (this.startPage === 'lobby') return this.drawLobby(small);
    if (this.startPage === 'start') return this.drawLanding(st, small);
    if (this.startPage === 'campaign') return this.drawCampaignPage(st, small);
    if (this.startPage === 'career') return this.drawCareerPage(small);
    if (this.startPage === 'howto') return this.drawHowto(small);
    const c = this.ctx, W = this.w, H = this.h;
    const pw = Math.min(340, W - 24);
    const multi = this.startPage === 'multi';
    // A short screen (landscape phone) drops the subtitle and shrinks the key height so it all fits.
    const short = H < 480;
    const head = short ? 44 : 66;
    const cols = 9, key = Math.min(34, (pw - 32 - (cols - 1) * 4) / cols), rows = Math.ceil(ROOM_KEYS.length / cols);
    const fixed = head + 44 + 34 + 22 + 40 + 8 + 44;
    const kh = Math.max(22, Math.min(key, (H - 12 - fixed) / rows - 4));
    const ph = multi ? fixed + rows * (kh + 4) : head + 2 * 54 + 30;
    const p = { x: (W - pw) / 2, y: Math.max(6, (H - ph) / 2), w: pw, h: ph };
    this.panel = p;
    this.panelBg(p, 0.94);
    if (multi || !spriteAt(c, 'warfield-logo', W / 2, p.y + 23, small ? 0.48 : 0.55)) this.label(W / 2, p.y + 14, multi ? 'Private room' : 'WARFIELD', small ? 20 : 22, '#ffe9a8', 'center');
    if (!short) this.label(W / 2, p.y + 44, multi ? 'Invite friends with a room code' : 'Choose how to play', 11, 'rgba(255,255,255,0.65)', 'center');
    let y = p.y + head;
    const btn = (a: string, text: string, sel: boolean, h = 44, x = p.x + 16, w = p.w - 32) => {
      const r = { x, y, w, h };
      this.card(r, text, '', sel);
      this.buttons.push({ r, a });
      return r;
    };
    btn('room:create', 'Create a room', true, 38); y += 44;
    // The bots box.
    const box = { x: p.x + 16, y, w: p.w - 32, h: 28 };
    c.strokeStyle = '#ffe14d'; c.lineWidth = 1.5;
    c.strokeRect(box.x + 2.5, y + 6.5, 15, 15);
    if (this.roomBots) {
      c.beginPath(); c.moveTo(box.x + 6, y + 14); c.lineTo(box.x + 9.5, y + 18); c.lineTo(box.x + 16, y + 9); c.stroke();
    }
    this.label(box.x + 26, y + 7, this.roomBots ? 'Fill empty seats with bots' : 'Humans only', 13, '#ffffff', 'left');
    this.buttons.push({ r: box, a: 'room:bots' });
    y += 34;
    this.label(W / 2, y + 2, 'or join a room', 11, 'rgba(255,255,255,0.65)', 'center');
    y += 22;
    // The four code slots.
    const sw = 30, sg = 8, sx = W / 2 - (4 * sw + 3 * sg) / 2;
    for (let i = 0; i < 4; i++) {
      const x = sx + i * (sw + sg);
      c.fillStyle = 'rgba(255,255,255,0.08)';
      c.fillRect(x, y, sw, 32);
      c.fillStyle = i === this.codeEntry.length ? '#ffe14d' : 'rgba(255,255,255,0.4)';
      c.fillRect(x, y + 30, sw, 2);
      if (this.codeEntry[i]) this.label(x + sw / 2, y + 7, this.codeEntry[i], 18, '#ffffff', 'center');
    }
    y += 40;
    // On-screen letter keys, then delete.
    const kx = p.x + (p.w - (cols * key + (cols - 1) * 4)) / 2;
    ROOM_KEYS.forEach((k, i) => {
      const r = { x: kx + (i % cols) * (key + 4), y: y + Math.floor(i / cols) * (kh + 4), w: key, h: kh };
      this.card(r, k === 'del' ? '⌫' : k, '', false, true);
      this.buttons.push({ r, a: `key:${k}` });
    });
    y += rows * (kh + 4) + 8;
    const half = (p.w - 32 - 8) / 2;
    btn('start:back', 'Back', false, 38, p.x + 16, half);
    btn('room:join', this.codeEntry.length === 4 ? `Join ${this.codeEntry}` : 'Join', this.codeEntry.length === 4, 38, p.x + 16 + half + 8, half);
  }

  /** A TDM scoreboard: Cobalt on the left, Crimson on the right; name, kills, deaths; you in
   *  yellow. Returns the height drawn. */
  private boardTable(rows: BoardRow[], x: number, y: number, w: number, me: { player?: number; conn?: number }, small: boolean): number {
    const c = this.ctx, gap = 26, colW = (w - gap) / 2, rh = small ? 16 : 18;
    const most = Math.max(...([1, 2] as Side[]).map((s) => rows.filter((r) => r.s === s).length), 1);
    c.fillStyle = 'rgba(12,15,20,0.72)';
    c.fillRect(x - 6, y - 4, w + 12, 20 + most * rh + 8);
    ([1, 2] as Side[]).forEach((side, i) => {
      const cx = x + i * (colW + gap);
      this.label(cx, y, SIDE_SHORT[side], 12, SIDE_COL[side], 'left');
      this.label(cx + colW - 34, y, 'K', 11, 'rgba(255,255,255,0.6)', 'right');
      this.label(cx + colW, y, 'D', 11, 'rgba(255,255,255,0.6)', 'right');
      rows.filter((r) => r.s === side).forEach((r, j) => {
        const ry = y + 18 + j * rh, mine = r.id === me.player || (!!me.conn && r.c === me.conn), col = mine ? '#ffe14d' : '#ffffff';
        this.fitText(r.b ? `${r.n} (bot)` : r.n, cx, ry, colW - 60, 12, mine ? 700 : 500, col);
        this.label(cx + colW - 34, ry, String(r.k), 12, col, 'right');
        this.label(cx + colW, ry, String(r.d), 12, col, 'right');
      });
    });
    return 20 + most * rh + 8;
  }

  /** The private room's lobby: mode and bots (the host sets them), both teams with a button to
   *  switch, and Leave, Invite and Start (host only) along the bottom. */
  private drawLobby(small: boolean) {
    const c = this.ctx, W = this.w, H = this.h;
    const L = this.lobby;
    const host = !!L && L.you === L.host;
    const pw = Math.min(W > H && H < 560 ? 600 : 380, W - 20);
    const rows = L?.perSide ?? 4, rowH = Math.max(20, Math.min(26, (H - 250) / rows));
    const arenaRow = L?.mode === 'tdm' ? 34 : 0;
    // After a TDM round the lobby shows its scoreboard (owner, 12 Dec 2026).
    const last = L?.last?.length ? L.last : null;
    const lastRows = last ? Math.max(...([1, 2] as Side[]).map((s) => last.filter((r) => r.s === s).length), 1) : 0;
    const lastH = last ? 18 + 20 + lastRows * (small ? 16 : 18) + 8 + 6 : 0;
    const ph = (H < 480 ? 42 : 62) + 42 + arenaRow + 34 + 26 + rows * rowH + 6 + lastH + 56;
    const { p, y: y0 } = this.pagePanel(`Room ${this.room}`, !L ? 'Connecting...' : host ? 'You are the host: pick the mode, then start' : 'Waiting for the host to start', pw, ph, small);
    let y = y0;
    if (!L) { this.pageFoot(p); return; }
    // Mode: two cards; only the host's are buttons.
    const half = (p.w - 40) / 2;
    const modes: [GameMode, string, string][] = [['conquest', 'Conquest', 'Points, infantry, districts'], ['tdm', 'Team Deathmatch', `Tanks only · ${TUNE.tdm.perSide}v${TUNE.tdm.perSide} · ${TUNE.tdm.tickets} tickets`]];
    modes.forEach(([m, t, sub], i) => {
      const r = { x: p.x + 16 + i * (half + 8), y, w: half, h: 36 };
      this.card(r, t, H < 480 ? '' : sub, L.mode === m, H < 480);
      if (host) this.buttons.push({ r, a: `lobby:mode:${m}` });
    });
    y += 42;
    // TDM arena (owner, 10 Dec 2026): one district from the campaign; the host steps through them.
    if (arenaRow) {
      const r = { x: p.x + 16, y, w: p.w - 32, h: 28 };
      c.fillStyle = 'rgba(255,255,255,0.06)'; c.fillRect(r.x, r.y, r.w, r.h);
      this.label(W / 2, y + 7, `Map: ${districtName(L.arena)}`, 13, '#ffe9a8', 'center');
      if (host && TDM_ARENAS.length > 1) {
        const bw = 44;
        const prev = { x: r.x, y, w: bw, h: 28 }, next = { x: r.x + r.w - bw, y, w: bw, h: 28 };
        this.card(prev, '<', '', false, true); this.card(next, '>', '', false, true);
        this.buttons.push({ r: prev, a: 'lobby:map:prev' }, { r: next, a: 'lobby:map:next' });
      }
      y += arenaRow;
    }
    // Bots box.
    const box = { x: p.x + 16, y, w: p.w - 32, h: 28 };
    c.strokeStyle = host ? '#ffe14d' : 'rgba(255,255,255,0.4)'; c.lineWidth = 1.5;
    c.strokeRect(box.x + 2.5, y + 6.5, 15, 15);
    if (L.bots) { c.beginPath(); c.moveTo(box.x + 6, y + 14); c.lineTo(box.x + 9.5, y + 18); c.lineTo(box.x + 16, y + 9); c.stroke(); }
    this.label(box.x + 26, y + 7, L.bots ? 'Fill empty seats with bots' : 'Humans only', 13, '#ffffff', 'left');
    if (host) this.buttons.push({ r: box, a: 'lobby:bots' });
    y += 34;
    // The two teams.
    for (const side of [1, 2] as Side[]) {
      const x = p.x + 16 + (side - 1) * (half + 8);
      const team = L.players.filter((q) => q.side === side);
      const mine = L.players.find((q) => q.id === L.you)?.side === side;
      this.label(x + 4, y + 4, `${SIDE_SHORT[side]} ${team.length}/${L.perSide}`, 13, SIDE_COL[side], 'left');
      if (!mine && team.length < L.perSide) {
        const r = { x: x + half - 64, y, w: 64, h: 22 };
        this.card(r, 'Join', '', false, true);
        this.buttons.push({ r, a: `lobby:team:${side}` });
      }
      for (let i = 0; i < L.perSide; i++) {
        const q = team[i], ry = y + 26 + i * rowH;
        c.fillStyle = q?.id === L.you ? 'rgba(255,225,77,0.14)' : 'rgba(255,255,255,0.05)';
        c.fillRect(x, ry, half, rowH - 3);
        const name = q ? `${q.name}${q.id === L.you ? ' (you)' : ''}${q.id === L.host ? ' · host' : ''}` : L.bots ? 'Bot' : 'Empty';
        this.label(x + 8, ry + (rowH - 3) / 2 - 7, name, 12, q ? '#ffffff' : 'rgba(255,255,255,0.4)', 'left');
      }
    }
    y += 26 + rows * rowH + 6;
    if (last) {
      this.label(p.x + 16, y, 'Last round', 12, 'rgba(255,255,255,0.7)', 'left');
      this.boardTable(last, p.x + 16, y + 22, p.w - 32, { conn: L.you }, small);
    }
    // Footer: Leave, Invite, Start.
    const fw = (p.w - 48) / 3, fy = p.y + p.h - 48;
    const foot: [string, string, boolean][] = [['room:leave', 'Leave', false], ['room:copy', 'Invite', false], ['lobby:start', host ? 'Start' : 'Waiting...', host]];
    foot.forEach(([a, t, sel], i) => {
      const r = { x: p.x + 16 + i * (fw + 8), y: fy, w: fw, h: 36 };
      this.card(r, t, '', sel);
      if (a !== 'lobby:start' || host) this.buttons.push({ r, a });
    });
  }

  /** A landing page's panel, title and subtitle; returns the panel and where content starts. */
  private pagePanel(title: string, sub: string, pw: number, ph: number, small: boolean, logo = false): { p: Rect; y: number } {
    const c = this.ctx, W = this.w, H = this.h;
    const p = { x: (W - pw) / 2, y: Math.max(6, (H - ph) / 2), w: pw, h: Math.min(ph, H - 12) };
    this.panel = p;
    this.panelBg(p, 0.95);
    if (!logo || !spriteAt(c, 'warfield-logo', W / 2, p.y + 23, small ? 0.48 : 0.55)) this.label(W / 2, p.y + 12, title, small ? 19 : 22, '#ffe9a8', 'center');
    const short = H < 480;
    if (sub && !short) this.fitText(sub, p.x + 16, p.y + 42, p.w - 32, 11, 500, 'rgba(255,255,255,0.65)', 'center');
    return { p, y: p.y + (short ? 42 : 62) };
  }

  /** A landing button; a disabled one is dimmed and says why in its second line. */
  private entry(r: Rect, a: string, title: string, sub: string, primary: boolean, disabled = false) {
    const c = this.ctx;
    this.card(r, title, sub, primary && !disabled);
    if (disabled) {
      c.fillStyle = 'rgba(8,10,14,0.55)';
      c.fillRect(r.x, r.y, r.w, r.h);
    }
    this.buttons.push({ r, a });
  }

  /** Back (and optional extra) buttons along a page's bottom edge. */
  private pageFoot(p: Rect, extra?: { a: string; text: string }) {
    const y = p.y + p.h - 48, w = extra ? (p.w - 40) / 2 : p.w - 32;
    const back = { x: p.x + 16, y, w, h: 36 };
    this.card(back, 'Back', '', false);
    this.buttons.push({ r: back, a: 'start:back' });
    if (extra) {
      const r = { x: p.x + 24 + w, y, w, h: 36 };
      this.card(r, extra.text, '', true);
      this.buttons.push({ r, a: extra.a });
    }
  }

  /** The landing menu: modes, then the campaign, career and how-to-play pages, then settings. */
  private drawLanding(st: GameState, small: boolean) {
    const W = this.w, H = this.h;
    const lv = this.progress ? levelOf(this.progress.xp).level : 1;
    const [a, b] = [st.campaign.front, st.campaign.front + 1];
    const items: { a: string; t: string; s: string; primary?: boolean; off?: boolean }[] = [
      { a: 'start:war', t: 'Join the War', s: 'The persistent war · coming soon', off: true },
      { a: 'start:solo', t: 'Conquest', s: `vs bots · ${DISTRICTS[a]} vs ${DISTRICTS[b]}`, primary: true },
      { a: 'start:multi', t: 'Private room', s: this.online ? 'Conquest or TDM with friends, by room code' : 'Needs the game server', off: !this.online },
      { a: 'start:tutorial', t: 'Tutorial', s: 'Learn the controls on a practice ground' },
      { a: 'page:campaign', t: 'Campaign', s: `Campaign ${st.campaign.number} · the district war` },
      { a: 'page:career', t: 'Career', s: `Level ${lv} · XP, stats and unlocks` },
      { a: 'page:howto', t: 'How to play', s: 'Controls, rules and vehicles' },
    ];
    const cols = W > H && H < 560 ? 2 : 1;
    const pw = Math.min(cols === 2 ? 600 : 360, W - 20);
    const rowsN = Math.ceil(items.length / cols);
    const head = H < 480 ? 42 : 62, foot = 44;
    const rowH = Math.max(36, Math.min(50, Math.floor((H - 20 - head - foot - 10) / rowsN) - 6));
    const ph = head + rowsN * (rowH + 6) + foot + 10;
    const { p, y } = this.pagePanel('WARFIELD', 'Top-down vehicle war · pick how to play', pw, ph, small, true);
    const cw = (p.w - 32 - (cols - 1) * 8) / cols;
    items.forEach((it, i) => {
      const r = { x: p.x + 16 + (i % cols) * (cw + 8), y: y + Math.floor(i / cols) * (rowH + 6), w: cw, h: rowH };
      this.entry(r, it.a, it.t, rowH >= 42 ? it.s : '', !!it.primary, it.off);
    });
    // Settings, along the bottom.
    const fy = y + rowsN * (rowH + 6) + 4, half = (p.w - 40) / 2;
    const s1 = { x: p.x + 16, y: fy, w: half, h: 30 }, s2 = { x: p.x + 24 + half, y: fy, w: half, h: 30 };
    this.card(s1, `Sound: ${this.settings.sound ? 'On' : 'Off'}`, '', false, true);
    this.buttons.push({ r: s1, a: 'sound' });
    this.card(s2, `Graphics: ${this.settings.quality === 'high' ? 'High' : 'Low'}`, '', false, true);
    this.buttons.push({ r: s2, a: 'quality' });
  }

  /** Campaign page: the 8-district chain, who holds what, the next battle and the tally. */
  private drawCampaignPage(st: GameState, small: boolean) {
    const c = this.ctx, W = this.w, H = this.h;
    const camp = st.campaign, [fa, fb] = [camp.front, camp.front + 1];
    const wide = W > H && H < 560;
    const pw = Math.min(wide ? 600 : 360, W - 20);
    const rowH = wide ? 24 : Math.max(22, Math.min(30, Math.floor((H - 260) / TERRITORIES)));
    const listH = wide ? Math.ceil(TERRITORIES / 2) * (rowH + 4) : TERRITORIES * (rowH + 4);
    const ph = (H < 480 ? 42 : 62) + listH + 74 + 56;
    const { p, y: y0 } = this.pagePanel(`Campaign ${camp.number}`, 'Win a round to take the enemy district. Hold all 8 to win the campaign.', pw, ph, small);
    let y = y0;
    const cols = wide ? 2 : 1, cw = (p.w - 32 - (cols - 1) * 10) / cols;
    for (let i = 0; i < TERRITORIES; i++) {
      // Wide: west half in the left column, east half in the right, so the chain still reads in order.
      const col = wide ? Math.floor(i / (TERRITORIES / 2)) : 0, row = wide ? i % (TERRITORIES / 2) : i;
      const x = p.x + 16 + col * (cw + 10), ry = y + row * (rowH + 4);
      const o = owner(camp, i), front = i === fa || i === fb;
      c.fillStyle = SIDE_COL[o];
      this.alpha(front ? 0.95 : 0.55);
      c.fillRect(x, ry, cw, rowH);
      this.alpha(1);
      if (front) { c.strokeStyle = '#ffe14d'; c.lineWidth = 2; c.strokeRect(x + 1, ry + 1, cw - 2, rowH - 2); }
      this.label(x + 8, ry + rowH / 2 - 7, `${i + 1}. ${DISTRICTS[i]}`, 12, '#ffffff', 'left');
      this.label(x + cw - 8, ry + rowH / 2 - 7, front ? 'FRONT' : SIDE_SHORT[o], 11, front ? '#ffe14d' : 'rgba(255,255,255,0.85)', 'right');
    }
    y += listH + 6;
    this.fitText(`Next battle: ${DISTRICTS[fa]} (${SIDE_SHORT[1]}) vs ${DISTRICTS[fb]} (${SIDE_SHORT[2]})`, p.x + 16, y, p.w - 32, 12, 700, '#ffffff', 'center');
    y += 20;
    const held = { 1: fa + 1, 2: TERRITORIES - fa - 1 };
    this.fitText(`Held: ${SIDE_NAMES[1]} ${held[1]} · ${SIDE_NAMES[2]} ${held[2]}`, p.x + 16, y, p.w - 32, 11, 500, 'rgba(255,255,255,0.75)', 'center');
    y += 18;
    this.fitText(`Campaigns won: ${SIDE_SHORT[1]} ${camp.tally[1]} · ${SIDE_SHORT[2]} ${camp.tally[2]}`, p.x + 16, y, p.w - 32, 11, 500, 'rgba(255,255,255,0.75)', 'center');
    this.pageFoot(p, { a: 'start:solo', text: 'Fight this battle' });
  }

  /** Career page: level and XP, lifetime numbers, and the whole unlock track (paged). */
  private drawCareerPage(small: boolean) {
    const c = this.ctx, W = this.w, H = this.h;
    const prog = this.progress;
    if (!prog) return;
    const { level } = levelOf(prog.xp);
    const wide = W > H && H < 560;
    const pw = Math.min(wide ? 620 : 380, W - 16);
    const head = H < 480 ? 42 : 62;
    const statH = wide ? 38 : 76, xpH = 30, foot = 56, pager = 30;
    const lineH = 18, cols = wide ? 2 : 1;
    const perPage = Math.max(cols * 3, cols * Math.floor((H - 20 - head - statH - xpH - foot - pager) / lineH));
    const pages = Math.ceil(UNLOCKS.length / perPage);
    this.pageAt = Math.min(this.pageAt, pages - 1);
    const ph = head + xpH + statH + pager + Math.ceil(Math.min(perPage, UNLOCKS.length) / cols) * lineH + foot;
    const { p, y: y0 } = this.pagePanel('Career', `${prog.xp} XP earned · level ${level} of ${MAX_LEVEL}`, pw, ph, small);
    let y = y0;
    this.xpBar(p.x + (p.w - 120) / 2, y);
    y += xpH;
    // Lifetime numbers in a grid.
    const st: CareerStats = prog.stats;
    const cells: [string, number][] = [['Vehicles destroyed', st.kills], ['Infantry', st.infantry], ['Deaths', st.deaths], ['Points captured', st.captures], ['Rounds', st.rounds], ['Rounds won', st.wins]];
    const sc = wide ? 6 : 3, sw = (p.w - 32) / sc;
    cells.forEach(([name, v], i) => {
      const x = p.x + 16 + (i % sc) * sw, cy = y + Math.floor(i / sc) * 38;
      this.label(x + sw / 2, cy, String(v), 16, '#ffe14d', 'center');
      this.fitText(name, x + 2, cy + 19, sw - 4, 10, 500, 'rgba(255,255,255,0.7)', 'center');
    });
    y += statH;
    // The unlock track.
    this.label(p.x + 16, y + 4, `Unlocks (${UNLOCKS.filter((u) => u.level <= level).length} of ${UNLOCKS.length})`, 12, '#ffffff', 'left');
    if (pages > 1) {
      const pr = { x: p.x + p.w - 16 - 92, y, w: 44, h: 24 }, nx = { x: p.x + p.w - 16 - 44, y, w: 44, h: 24 };
      this.card(pr, '<', '', false, true); this.buttons.push({ r: pr, a: 'page:prev' });
      this.card(nx, '>', '', false, true); this.buttons.push({ r: nx, a: this.pageAt < pages - 1 ? 'page:next' : 'noop' });
      this.label(pr.x - 8, y + 5, `${this.pageAt + 1}/${pages}`, 10, 'rgba(255,255,255,0.6)', 'right');
    }
    y += pager;
    const cw = (p.w - 32 - (cols - 1) * 12) / cols, rowsPer = Math.ceil(perPage / cols);
    UNLOCKS.slice(this.pageAt * perPage, (this.pageAt + 1) * perPage).forEach((u, i) => {
      const x = p.x + 16 + Math.floor(i / rowsPer) * (cw + 12), ly = y + (i % rowsPer) * lineH;
      const got = u.level <= level, next = u.level === level + 1;
      c.fillStyle = got ? '#A6F03A' : next ? '#ffe14d' : 'rgba(255,255,255,0.3)';
      c.fillRect(x, ly + 4, 6, 6);
      this.fitText(`Lv ${u.level} · ${unlockName(u)}`, x + 12, ly, cw - 12, 11, got ? 600 : 500, got ? '#ffffff' : next ? '#ffe9a8' : 'rgba(255,255,255,0.5)', 'left');
    });
    this.pageFoot(p);
  }

  /** How to play: controls for this device, the rules, the vehicles and the modes (paged). */
  private drawHowto(small: boolean) {
    const W = this.w, H = this.h, touch = this.touch;
    const sections: [string, string[]][] = [
      ['Controls', touch
        ? ['Left thumb: drive (drag anywhere on the left half)', 'Big fire button: tap to shoot the red-outlined target', 'Press and drag the fire button to aim by hand, release to fire', 'Orange button: alternate weapon (tap, or drag to aim)', 'Round button above: your commander\'s ability']
        : ['WASD or arrows: drive', 'Mouse: aim · left click or Space: main weapon', 'Right click or Q: alternate weapon', 'E or Shift: commander ability', '1-4: next vehicle · L: loadout · C: commander · Esc: menu']],
      ['Conquest', ['Hold capture points A to E; your infantry walk to them.', 'Deaths and lost points drain your tickets.', 'A side at zero tickets loses the round and its district.', 'Your home yard is safe: swap vehicle or loadout there.']],
      ['Team Deathmatch', ['Private rooms only: the host picks it and its map in the lobby.', 'The map is one district from the campaign, between the two yards.', `${TUNE.tdm.perSide}v${TUNE.tdm.perSide}, tanks only, no points or infantry. Each side has ${TUNE.tdm.tickets} tickets.`, 'Pick one of three free alternates: AT missile, mines or smoke. Perks and shapes come from your Career; commanders are the four combat ones.', 'Every vehicle lost costs its side one ticket.', `At zero tickets, or after ${Math.round(TUNE.tdm.timeSec / 60)} minutes, the side with more left wins.`, 'Then everyone sees the scoreboard and goes back to the lobby: the host starts a rematch or changes the map.']],
      ['Vehicles', ['Tank: heavy cannon, beats other ground vehicles.', 'APC: fast, shreds infantry, AT missiles vs armour.', 'Heli: flies over walls, rockets wreck tanks.', 'AA: shreds helis, lays mines behind it.', 'Off-role weapons only chip. Shoot buildings to open lanes.']],
      ['Modes', ['Conquest: the district battle above, vs bots.', 'Private room: Conquest or TDM with friends, by a code.', 'Join the War: the persistent war, coming soon.', 'Career: XP unlocks perks, shapes and weapons.']],
    ];
    const wide = W > H && H < 560;
    const pw = Math.min(wide ? 640 : 380, W - 16);
    const head = H < 480 ? 42 : 62, foot = 56, lineH = 17, secH = 24;
    // Pages: as many sections as fit the height (two columns on a wide, short screen).
    const avail = H - 20 - head - foot - 30;
    const pagesList: [string, string[]][][] = [];
    let cur: [string, string[]][] = [], used = 0, colsUsed = 0;
    const cols = wide ? 2 : 1;
    for (const sec of sections) {
      const h = secH + sec[1].length * lineH + 6;
      if (used + h > avail && cur.length) { colsUsed++; used = 0; if (colsUsed >= cols) { pagesList.push(cur); cur = []; colsUsed = 0; } }
      cur.push(sec); used += h;
    }
    if (cur.length) pagesList.push(cur);
    this.pageAt = Math.min(this.pageAt, pagesList.length - 1);
    const page = pagesList[this.pageAt];
    const { p, y: y0 } = this.pagePanel('How to play', touch ? 'Phone controls shown' : 'Keyboard and mouse controls shown', pw, H - 12, small);
    const cw = (p.w - 32 - (cols - 1) * 16) / cols;
    let x = p.x + 16, y = y0;
    for (const [title, lines] of page) {
      const h = secH + lines.length * lineH + 6;
      if (y + h > y0 + avail + 4 && cols === 2 && x === p.x + 16) { x += cw + 16; y = y0; }
      this.label(x, y, title, 13, '#ffe14d', 'left');
      y += secH;
      for (const l of lines) { this.fitText(l, x, y, cw, 11, 500, '#ffffff', 'left'); y += lineH; }
      y += 6;
    }
    if (pagesList.length > 1) {
      const by = p.y + p.h - 48 - 34;
      const pr = { x: p.x + 16, y: by, w: 60, h: 28 }, nx = { x: p.x + p.w - 76, y: by, w: 60, h: 28 };
      this.card(pr, '<', '', false, true); this.buttons.push({ r: pr, a: 'page:prev' });
      this.card(nx, '>', '', false, true); this.buttons.push({ r: nx, a: this.pageAt < pagesList.length - 1 ? 'page:next' : 'noop' });
      this.label(W / 2, by + 7, `Page ${this.pageAt + 1} of ${pagesList.length}`, 11, 'rgba(255,255,255,0.7)', 'center');
    }
    this.pageFoot(p);
  }

  /** The tutorial step card, top centre under the scores; the finished tutorial gets its own panel. */
  private drawTutorial(t: { step: number; total: number; title: string; text: string; done: boolean }, small: boolean) {
    const c = this.ctx, W = this.w, H = this.h;
    if (t.done) {
      if (this.menuOpen || this.startOpen) return;
      const pw = Math.min(340, W - 24), ph = 150;
      const p = { x: (W - pw) / 2, y: Math.max(8, H * 0.3 - ph / 2), w: pw, h: ph };
      this.panel = p;
      this.panelBg(p, 0.94);
      this.label(W / 2, p.y + 14, t.title, small ? 18 : 20, '#ffe9a8', 'center');
      this.fitText(t.text, p.x + 16, p.y + 46, p.w - 32, 12, 500, '#ffffff', 'center');
      const half = (p.w - 40) / 2, y = p.y + p.h - 52;
      const r1 = { x: p.x + 16, y, w: half, h: 38 }, r2 = { x: p.x + 24 + half, y, w: half, h: 38 };
      this.card(r1, 'Main menu', '', false); this.buttons.push({ r: r1, a: 'tut:menu' });
      this.card(r2, 'Play Conquest', '', true); this.buttons.push({ r: r2, a: 'start:solo' });
      return;
    }
    const pw = Math.min(380, W - 24), x = (W - pw) / 2, y = small ? 116 : 66, h = 58;
    c.fillStyle = 'rgba(14,18,24,0.86)';
    c.fillRect(x, y, pw, h);
    c.strokeStyle = 'rgba(255,225,77,0.8)'; c.lineWidth = 1.5;
    c.strokeRect(x + 0.5, y + 0.5, pw - 1, h - 1);
    // Step progress along the top edge.
    c.fillStyle = '#ffe14d';
    c.fillRect(x, y, pw * ((t.step - 1) / t.total), 3);
    this.label(x + 10, y + 7, `${t.step}/${t.total} · ${t.title}`, 13, '#ffe14d', 'left');
    this.wrapText(t.text, x + 10, y + 25, pw - 20 - 50, 11, 15, '#ffffff');
    const sk = { x: x + pw - 52, y: y + 6, w: 44, h: 22 };
    this.card(sk, 'Skip', '', false, true);
    this.buttons.push({ r: sk, a: 'tut:skip' });
  }

  /** Text wrapped to `w` over at most two lines. */
  private wrapText(text: string, x: number, y: number, w: number, size: number, lh: number, color: string) {
    const c = this.ctx;
    c.font = `500 ${size}px system-ui, sans-serif`;
    const words = text.split(' '), lines: string[] = [];
    let cur = '';
    for (const wd of words) {
      const t = cur ? `${cur} ${wd}` : wd;
      if (c.measureText(t).width > w && cur) { lines.push(cur); cur = wd; } else cur = t;
    }
    if (cur) lines.push(cur);
    lines.slice(0, 2).forEach((l, i) => this.fitText(l, x, y + i * lh, w, size, 500, color, 'left'));
  }

  /** Level and XP to the next level, under the campaign tally. */
  private xpBar(x: number, y: number) {
    if (!this.progress) return;
    const { level, into, need } = levelOf(this.progress.xp);
    const c = this.ctx, w = 120, now = performance.now();
    const target = need ? into / need : 1;
    if (this.lastLevel && level > this.lastLevel) { this.levelAt = now; this.xpDisp = 0; }
    this.lastLevel = level;
    this.xpDisp = this.xpDisp < 0 ? target : this.xpDisp + (target - this.xpDisp) * follow(this.dt, 5);
    const glow = 1 - clamp01((now - this.levelAt) / 1200);
    if (glow > 0 || Math.abs(target - this.xpDisp) > 0.002) this.busy = true;
    const badge = spriteAt(c, 'level-badge', x + 6, y + 5, 0.5);
    this.label(x + (badge ? 15 : 0), y, level >= MAX_LEVEL ? `Level ${level} (max)` : `Level ${level} · ${into}/${need} XP`, 10, glow > 0 ? '#ffe14d' : '#9fe8ff', 'left');
    if (glow > 0) {
      c.fillStyle = `rgba(255,225,77,${0.5 * glow})`;
      c.fillRect(x - 2, y + 12, w + 4, 8);
    }
    if (nine(c, 'xp-frame', x, y + 13, w, 6)) fill(c, 'xp-fill', x + 2, y + 14.5, w - 4, 3, clamp01(this.xpDisp));
    else {
      c.fillStyle = 'rgba(0,0,0,0.5)';
      c.fillRect(x, y + 14, w, 4);
      c.fillStyle = '#9fe8ff';
      c.fillRect(x, y + 14, w * clamp01(this.xpDisp), 4);
    }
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
    const tdm = st.mode === 'tdm';
    const t = tdm ? 'tank' : this.loadoutTab;
    const lo = prog.loadouts[t];
    // TDM (owner, 10 Dec 2026): tank only; the alternate is one of three, all free.
    const alts = tdm ? TDM_ALTS : Array.from({ length: ALTS_PER_VEHICLE }, (_, i) => i);
    const altSel = tdm ? prog.tdm.alt : lo.alt;
    const pw = Math.min(420, W - 16);
    const rowH = small ? 30 : 34;
    // Short screens (a landscape phone) lay the perks out two to a row so the panel fits.
    const cols = H < 520 ? 2 : 1;
    const perkH = cols === 2 ? rowH + 8 : rowH;
    const perkRows = Math.ceil((PERKS_PER_VEHICLE + 1) / cols);
    const ph = 96 + perkRows * (perkH + 4) + 30 + (rowH + 8) + 74 + 24 + (rowH + 12);
    const p = { x: (W - pw) / 2, y: Math.max(4, (H - ph) / 2), w: pw, h: ph };
    this.panel = p;
    this.panelBg(p, 0.94);
    this.label(W / 2, p.y + 10, 'Loadout', small ? 18 : 20, '#ffe9a8', 'center');
    this.label(W / 2, p.y + 34, tdm ? `Level ${level} · Team Deathmatch: tanks only` : `Level ${level} · used from your next deploy in that vehicle`, 11, 'rgba(255,255,255,0.65)', 'center');

    // Vehicle tabs (TDM: the tank only).
    let y = p.y + 54;
    const tabs = tdm ? (['tank'] as VehicleType[]) : VEHICLE_TYPES;
    const tw = (p.w - 32 - 3 * 6) / 4;
    tabs.forEach((v, j) => {
      const r = { x: tdm ? p.x + (p.w - tw) / 2 : p.x + 16 + j * (tw + 6), y, w: tw, h: 28 };
      this.card(r, SHORT[v] + (v === st.me.choice ? ' •' : ''), '', v === t, true);
      if (!tdm) this.buttons.push({ r, a: `lo:tab:${j}` });
    });
    y += 40;

    // Perk slot.
    this.label(p.x + 16, y, 'Perk (one slot, each trades something)', 11, 'rgba(255,255,255,0.7)', 'left');
    y += 16;
    const cw = (p.w - 32 - (cols - 1) * 6) / cols;
    for (let i = 0; i <= PERKS_PER_VEHICLE; i++) {
      const need = unlockLevel(t, 'perk', i);
      const locked = need > level;
      const r = { x: p.x + 16 + (i % cols) * (cw + 6), y, w: cw, h: perkH };
      const name = i === 0 ? 'No perk' : perkDef(t, i)?.name ?? '?';
      this.option(r, name, locked ? `Unlocks at level ${need}` : perkSummary(t, i), i === lo.perk, locked, small, cols === 2);
      this.buttons.push({ r, a: `lo:perk:${i}` });
      if (i % cols === cols - 1 || i === PERKS_PER_VEHICLE) y += perkH + 4;
    }
    y += 8;

    // Alternate weapon: the standard one or the sidegrade (owner, 6 Dec 2026).
    this.label(p.x + 16, y, tdm ? 'Alternate weapon (all free in TDM)' : 'Alternate weapon (sidegrade)', 11, 'rgba(255,255,255,0.7)', 'left');
    y += 16;
    const aw = (p.w - 32 - (alts.length - 1) * 6) / alts.length;
    alts.forEach((i, j) => {
      const need = tdm ? 1 : unlockLevel(t, 'alt', i);
      const locked = need > level;
      const r = { x: p.x + 16 + j * (aw + 6), y, w: aw, h: rowH + 8 };
      this.option(r, altName(t, i), locked ? `Unlocks at level ${need}` : ALT_BLURB[altKey(t, i)] ?? '', i === altSel, locked, small, true);
      this.buttons.push({ r, a: `lo:alt:${i}` });
    });
    y += rowH + 20;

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
    this.alpha(locked ? 0.5 : 1);
    const hot = !selected && !locked && this.isHover(r);
    const art = nine(c, selected ? 'loadout-selected' : locked ? 'loadout-locked' : 'loadout-normal', r.x, r.y, r.w, r.h);
    if (art) {
      if (hot) { c.strokeStyle = 'rgba(255,225,77,0.6)'; c.lineWidth = 1.5; c.strokeRect(r.x + 2.5, r.y + 2.5, r.w - 5, r.h - 5); }
    } else {
      c.fillStyle = selected ? 'rgba(255,225,77,0.92)' : hot ? 'rgba(46,54,66,0.9)' : 'rgba(20,24,30,0.78)';
      c.fillRect(r.x, r.y, r.w, r.h);
      c.strokeStyle = selected ? '#fff' : hot ? 'rgba(255,225,77,0.8)' : 'rgba(255,255,255,0.35)';
      c.lineWidth = 1.5;
      c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    }
    c.textBaseline = 'middle';
    const dark = selected && !art;
    const fg = dark ? '#111' : selected ? '#ffe14d' : '#fff', sub = dark ? '#333' : 'rgba(255,255,255,0.72)';
    const lockArt = locked && hasUi('lock');
    const lockMark = locked && !lockArt ? '🔒 ' : '';
    if (centred) {
      c.textAlign = 'center';
      c.font = `700 ${small ? 11 : 12}px system-ui, sans-serif`;
      c.fillStyle = fg;
      c.fillText(lockMark + title, r.x + r.w / 2, r.y + (detail ? r.h * 0.36 : r.h / 2));
      if (lockArt) spriteAt(c, 'lock', r.x + r.w / 2 - c.measureText(title).width / 2 - 9, r.y + (detail ? r.h * 0.36 : r.h / 2), 0.5, '#ffffff');
      if (detail) {
        c.font = '500 10px system-ui, sans-serif';
        c.fillStyle = sub;
        c.fillText(detail, r.x + r.w / 2, r.y + r.h * 0.72, r.w - 8);
      }
    } else {
      c.textAlign = 'left';
      c.font = `700 ${small ? 11 : 12}px system-ui, sans-serif`;
      c.fillStyle = fg;
      if (lockArt) spriteAt(c, 'lock', r.x + 16, r.y + r.h / 2, 0.5, '#ffffff');
      c.fillText(lockMark + title, r.x + (lockArt ? 28 : 10), r.y + r.h / 2);
      c.textAlign = 'right';
      c.font = `500 ${small ? 9 : 10}px system-ui, sans-serif`;
      c.fillStyle = sub;
      c.fillText(detail, r.x + r.w - 10, r.y + r.h / 2);
    }
    this.alpha(1);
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

  /** Placeholder portrait: the commander's colour and initial (2D portrait art comes later). */
  private portrait(x: number, y: number, size: number, cmd: number, dim = false) {
    const c = this.ctx, d = COMMANDERS[cmd] ?? COMMANDERS[0];
    this.alpha(dim ? 0.55 : 1);
    if (sprite(c, `portrait-${d.key}` as UiName, x, y, size, size)) { this.alpha(1); return; }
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
    this.alpha(1);
  }

  /** Your ability: a panel bottom-left on desktop (click or E); a round button on the right on phones. */
  private abilityWidget(st: GameState, cmd: number, touch: boolean, small: boolean, bottom: number) {
    const c = this.ctx, W = this.w, H = this.h, now = performance.now();
    const d = COMMANDERS[cmd] ?? COMMANDERS[0];
    const { cooldown } = abilityTimes(cmd);
    const cd = st.me.abilityCd, on = st.me.abilityLeft > 0, ready = cd <= 0;
    // Coming off cooldown: a ring bursts out once; while ready the edge breathes; while active it pulses.
    if (this.lastCd > 0 && ready) this.readyAt = now;
    this.lastCd = cd;
    const fu = (now - this.readyAt) / 650;
    if (fu >= 0 && fu < 1) this.busy = true;
    const breathe = 0.5 + 0.5 * Math.sin((now / 1000) * Math.PI * (on ? 4 : 1.6));
    if (touch) {
      // Right side with the fire buttons (owner, 9 Dec 2026), above them.
      const L = touchPads(W, H, small), r = L.abR, cx = L.abX, cy = L.abY;
      const k = (r * 2) / 68;
      if (spriteAt(c, 'ability-socket', cx, cy, k)) {
        // The portrait sits in a circle inside the socket; the rings sweep around it.
        c.save(); c.beginPath(); c.arc(cx, cy, r * 0.84, 0, Math.PI * 2); c.clip();
        this.portrait(cx - r * 0.84, cy - r * 0.84, r * 1.68, cmd, !ready && !on);
        c.restore();
        if (on) { this.alpha(0.7 + 0.3 * breathe); spriteAt(c, 'ability-active', cx, cy, k); this.alpha(1); }
        else if (ready) { this.alpha(0.7 + 0.3 * breathe); spriteAt(c, 'ability-ready', cx, cy, k); this.alpha(1); }
        else sweep(c, 'ability-cooldown', cx, cy, k, 1 - cd / cooldown);
      } else {
        c.fillStyle = on ? 'rgba(255,225,77,0.9)' : 'rgba(20,24,30,0.78)';
        c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
        this.portrait(cx - r * 0.55, cy - r * 0.62, r * 1.1, cmd, !ready && !on);
        c.strokeStyle = ready ? '#ffe14d' : 'rgba(255,255,255,0.35)'; c.lineWidth = ready ? 3 + breathe * 1.5 : 3;
        c.beginPath(); c.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (ready ? 1 : 1 - cd / cooldown)); c.stroke();
      }
      if (on) {
        c.strokeStyle = `rgba(255,225,77,${0.4 + 0.5 * breathe})`; c.lineWidth = 2;
        c.beginPath(); c.arc(cx, cy, r + 5 + breathe * 3, 0, Math.PI * 2); c.stroke();
      }
      if (fu >= 0 && fu < 1) {
        c.strokeStyle = `rgba(255,225,77,${1 - fu})`; c.lineWidth = 3 * (1 - fu) + 1;
        c.beginPath(); c.arc(cx, cy, r + 26 * easeOut(fu), 0, Math.PI * 2); c.stroke();
      }
      this.label(cx, cy + r + 4, ready ? d.active : `${Math.ceil(cd)}s`, 10, '#ffffff', 'center');
      const pad = 16;
      this.buttons.push({ r: { x: cx - r - pad, y: cy - r - pad, w: r * 2 + pad * 2, h: r * 2 + pad * 2 }, a: 'ability' });
      return;
    }
    const r = { x: 12, y: bottom - 38, w: 190, h: 38 };
    // Active: the panel stays dark (labels carry a dark outline) with a yellow border and a draining bar.
    const { duration } = abilityTimes(cmd);
    c.fillStyle = 'rgba(20,24,30,0.7)';
    c.fillRect(r.x, r.y, r.w, r.h);
    if (on || ready) {
      c.strokeStyle = on ? `rgba(255,225,77,${0.6 + 0.4 * breathe})` : `rgba(255,225,77,${0.3 + 0.4 * breathe})`;
      c.lineWidth = on ? 2 + breathe : 1.5;
      c.strokeRect(r.x + 1, r.y + 1, r.w - 2, r.h - 2);
    }
    if (fu >= 0 && fu < 1) {
      const g = 10 * easeOut(fu);
      c.fillStyle = `rgba(255,240,180,${0.3 * (1 - fu)})`;
      c.fillRect(r.x, r.y, r.w, r.h);
      c.strokeStyle = `rgba(255,225,77,${1 - fu})`; c.lineWidth = 2;
      c.strokeRect(r.x - g, r.y - g, r.w + g * 2, r.h + g * 2);
    }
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
    // TDM (owner, 10 Dec 2026): only the commanders that matter tank against tank.
    const tdm = st.mode === 'tdm';
    const list = tdm ? TDM_COMMANDERS : COMMANDERS.map((_, i) => i);
    const rows = Math.ceil(list.length / 2);
    const pw = Math.min(480, W - 16);
    const cw = (pw - 32 - 8) / 2, ch = small ? 54 : 60;
    const ph = 64 + rows * (ch + 6) + 34 + 46;
    const p = { x: (W - pw) / 2, y: Math.max(4, (H - ph) / 2), w: pw, h: ph };
    this.panel = p;
    this.panelBg(p, 0.94);
    this.label(W / 2, p.y + 10, 'Commander', small ? 18 : 20, '#ffe9a8', 'center');
    this.label(W / 2, p.y + 34, tdm ? 'Team Deathmatch: combat commanders · from your next deploy' : 'Free pick · any vehicle · from your next deploy', 11, 'rgba(255,255,255,0.65)', 'center');
    const sel = st.me.commander;
    list.forEach((i, j) => {
      const d = COMMANDERS[i];
      const r = { x: p.x + 16 + (j % 2) * (cw + 8), y: p.y + 56 + Math.floor(j / 2) * (ch + 6), w: cw, h: ch };
      const on = i === sel, hot = !on && this.isHover(r);
      const art = nine(c, on ? 'loadout-selected' : 'loadout-normal', r.x, r.y, r.w, r.h);
      if (!art) {
        c.fillStyle = on ? 'rgba(255,225,77,0.92)' : hot ? 'rgba(46,54,66,0.9)' : 'rgba(20,24,30,0.78)';
        c.fillRect(r.x, r.y, r.w, r.h);
        c.strokeStyle = on ? '#fff' : hot ? 'rgba(255,225,77,0.8)' : 'rgba(255,255,255,0.3)'; c.lineWidth = 1.5;
        c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      } else if (hot) { c.strokeStyle = 'rgba(255,225,77,0.6)'; c.lineWidth = 1.5; c.strokeRect(r.x + 2.5, r.y + 2.5, r.w - 5, r.h - 5); }
      const dark = on && !art;
      const ps = ch - 12;
      this.portrait(r.x + 6, r.y + 6, ps, i);
      const tx = r.x + ps + 14, tw = r.w - ps - 20;
      this.fitText(`${d.name} · ${d.role}`, tx, r.y + 6, tw, 12, 700, dark ? '#111' : on ? '#ffe14d' : '#fff');
      this.fitText(`Active: ${d.active}`, tx, r.y + 6 + ch * 0.32, tw, 10, 500, dark ? '#333' : 'rgba(255,255,255,0.8)');
      this.fitText(`Passive: ${d.passive}`, tx, r.y + 6 + ch * 0.56, tw, 10, 500, dark ? '#333' : 'rgba(255,255,255,0.8)');
      this.buttons.push({ r, a: `cmd:${i}` });
    });
    const d = COMMANDERS[sel] ?? COMMANDERS[0];
    const ty = p.y + 56 + rows * (ch + 6) + 4;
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
    const k = r.w / map.w;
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
      // Turned footprints (diagonal avenues and the buildings along them) are drawn as polygons.
      const poly = (r: MapRect) => {
        m.beginPath();
        for (const [x, y] of rectCorners(r)) m.lineTo(x * s, y * s);
        m.fill();
      };
      m.fillStyle = '#4c5056';
      for (const a of map.layout.avenues) poly(a);
      for (const b of map.buildings) {
        if (b.kind === 'car' || b.kind === 'fence') continue;
        if (b.kind !== 'building' && this.fallen.has(b.id)) continue;
        m.fillStyle = b.kind !== 'building' ? '#8c8576' : this.fallen.has(b.id) ? '#6f6a60' : '#b9b4a8';
        if (b.ang !== undefined) poly(b);
        else m.fillRect(b.x0 * s, b.y0 * s, Math.max(1, (b.x1 - b.x0) * s), Math.max(1, (b.y1 - b.y0) * s));
      }
      // Home yards: each side's safe strip behind its map edge, tinted in its colour.
      m.globalAlpha = 0.45;
      m.fillStyle = SIDE_COL[1]; m.fillRect(0, 0, YARD * s, cv.height);
      m.fillStyle = SIDE_COL[2]; m.fillRect((map.w - YARD) * s, 0, YARD * s, cv.height);
      m.globalAlpha = 1;
      // The border between the two districts (a one-district arena has none).
      m.fillStyle = 'rgba(224,201,94,0.8)';
      if (map.arena < 0) m.fillRect((map.w / 2) * s - 0.5, 0, 1, cv.height);
      this.miniMap = cv;
    }
    this.alpha(0.88);
    c.drawImage(this.miniMap, r.x, r.y, r.w, r.h);
    this.alpha(1);
    if (!nine(c, 'minimap-frame', r.x - 4, r.y - 4, r.w + 8, r.h + 8)) {
      c.strokeStyle = 'rgba(255,255,255,0.45)';
      c.lineWidth = 1;
      c.strokeRect(r.x - 0.5, r.y - 0.5, r.w + 1, r.h + 1);
    }
    for (let i = 0; i < map.points.length && st.mode !== 'tdm'; i++) {
      const p = map.points[i], ps = st.points[i];
      const pn = `map-point-${SHAPE[ps.owner]}` as UiName;
      if (hasUi(pn)) {
        spriteAt(c, pn, r.x + p.x * k, r.y + p.y * k, 12 / 8, ps.owner ? SIDE_COL[ps.owner] : '#e8e8e8');
        c.font = '700 7px system-ui, sans-serif';
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = '#111';
        c.fillText(p.name, r.x + p.x * k, r.y + p.y * k + 0.5);
        continue;
      }
      c.fillStyle = 'rgba(0,0,0,0.5)';
      shapePath(c, ps.owner, r.x + p.x * k, r.y + p.y * k, 5.5); c.fill();
      c.fillStyle = ps.owner ? SIDE_COL[ps.owner] : '#e8e8e8';
      shapePath(c, ps.owner, r.x + p.x * k, r.y + p.y * k, 4.5); c.fill();
      c.font = '700 7px system-ui, sans-serif';
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = '#111';
      c.fillText(p.name, r.x + p.x * k, r.y + p.y * k + 0.5);
    }
    this.mm = r; // vehicle dots are drawn every frame on the GPU layer (drawGpuLayer)
  }

  /**
   * Every frame, without touching the canvas: minimap vehicle dots (fog applies) and the touch
   * sticks, as flat quads over the HUD in clip space.
   */
  private drawGpuLayer(st: GameState | null, snap: Snapshot | null) {
    const W = this.w, H = this.h;
    const put = (x: number, y: number, sx: number, sy: number) =>
      this.mat4.compose(this.vp.set((x / W) * 2 - 1, 1 - (y / H) * 2, 0), this.qId, this.vs.set((sx / W) * 2, (sy / H) * 2, 1));
    // The live layer: cleared and redrawn each frame only while something is on it.
    const c = this.lctx;
    if (this.liveDrawn) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.live.width, this.live.height); this.liveDrawn = false; }
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const r = this.mm;
    // A panel over the minimap (phones) hides the dots while it is open.
    if (st && snap && r && this.map && !(this.ov.a > 0 && Math.min(W, H) < 500)) {
      const seen = this.spotted(st, snap), k = r.w / this.map.w;
      let n = 0;
      for (const v of snap.vehicles) {
        if (n >= MAX_DOTS) break;
        if (v.side !== st.me.side && !seen.has(v.id)) continue; // fog: unseen enemies stay off the map
        const me = v.id === st.me.vehicle, size = me ? 6.4 : 4;
        c.fillStyle = me ? UI_TINT.self : SIDE_COL[v.side];
        c.fillRect(r.x + v.x * k - size / 2, r.y + v.y * k - size / 2, size, size);
        n++;
      }
      if (n) this.liveDrawn = true;
    }
    const art = hasUi('stick-base') && hasUi('stick-knob');
    const disc = (x: number, y: number, rad: number, col: string, a: number) => {
      c.globalAlpha = a; c.fillStyle = col; c.beginPath(); c.arc(x, y, rad, 0, Math.PI * 2); c.fill();
    };
    const ring = (x: number, y: number, rad: number, width: number, col: string, a: number) => {
      c.globalAlpha = a; c.strokeStyle = col; c.lineWidth = width; c.beginPath(); c.arc(x, y, rad - width / 2, 0, Math.PI * 2); c.stroke();
    };
    [sticks.move, sticks.aim, sticks.alt].forEach((s, i) => {
      if (!s) return;
      this.liveDrawn = true;
      const R = i === 0 ? STICK_R : aimR(), alt = i === 2;
      // Aim sticks stay put, so their knob stops at the rim while the thumb goes further.
      let kx = s.x, ky = s.y;
      const d = Math.hypot(kx - s.ox, ky - s.oy);
      if (i > 0 && d > R) { kx = s.ox + ((kx - s.ox) / d) * R; ky = s.oy + ((ky - s.oy) / d) * R; }
      if (art) {
        const tint = alt ? '#ffc29a' : undefined;
        c.globalAlpha = 0.75; sprite(c, 'stick-base', s.ox - R, s.oy - R, R * 2, R * 2, tint);
        c.globalAlpha = 0.9; sprite(c, 'stick-knob', kx - 20, ky - 20, 40, 40, tint);
      } else {
        const col = alt ? '#ff9a5a' : '#ffffff';
        ring(s.ox, s.oy, R, 2, col, alt ? 0.45 : 0.35);
        disc(kx, ky, 20, col, alt ? 0.7 : i === 0 ? 0.45 : 0.6);
      }
      if (i === 0) return;
      // The aim sticks' centre dead zone: letting go inside it does not fire (red while it cancels).
      const dr = R * TUNE.aim.deadZone, cancel = s.far && d <= dr;
      if (hasUi('aim-dead-zone') && !cancel) { c.globalAlpha = 0.6; sprite(c, 'aim-dead-zone', s.ox - dr, s.oy - dr, dr * 2, dr * 2); }
      else ring(s.ox, s.oy, dr, dr * (2.5 / (STICK_R * 0.3)), cancel ? '#ff5a5a' : '#ffffff', cancel ? 0.8 : 0.3);
    });
    c.globalAlpha = 1;
    this.drawGpuMarks(st, snap, put);
  }

  /** Every frame on the GPU layer: the red screen edge, your health bar and the world marks. */
  private drawGpuMarks(st: GameState | null, snap: Snapshot | null, put: (x: number, y: number, sx: number, sy: number) => THREE.Matrix4) {
    const W = this.w, H = this.h, now = performance.now();
    const dt = this.gpuAt ? Math.min(0.1, (now - this.gpuAt) / 1000) : 0;
    this.gpuAt = now;
    const meV = st && snap ? snap.vehicles.find((v) => v.id === st.me.vehicle) : undefined;
    const panel = this.ov.a > 0.01 || !!this.title;
    // Health: eases to its value; a light trail shows the damage just taken, then drains.
    const hp = meV ? clamp01(meV.hp) : 1;
    this.hpDisp += (hp - this.hpDisp) * follow(dt, 16);
    if (hp >= this.hpTrail) { this.hpTrail = hp; this.hpHold = 0.35; }
    else if ((this.hpHold -= dt) <= 0) this.hpTrail = Math.max(hp, this.hpTrail - dt * 0.7);
    const low = meV && hp <= 0.35 ? 0.5 + 0.5 * Math.sin(now / 1000 * Math.PI * 4) : 0;
    const showHp = !!meV && !panel;
    this.hpBar.forEach((m) => { m.visible = showHp; });
    if (showHp) {
      const touch = this.touch, mid = W / 2;
      const sh = touch ? 8 : 9, hw = Math.round(Math.min(260, Math.max(150, W * (touch ? 0.4 : 0.22)))), hx = mid - hw / 2, y = H - sh - (touch ? 10 : 12);
      const [bg, trail, fillM, rim] = this.hpBar;
      rim.material.opacity = 0.35;
      rim.matrix.copy(put(mid, y + sh / 2, hw + 4, sh + 4));
      bg.material.opacity = 0.75;
      bg.matrix.copy(put(mid, y + sh / 2, hw + 2, sh + 2));
      const tw = hw * Math.max(0, this.hpTrail - this.hpDisp);
      trail.visible = tw > 0.5;
      trail.material.opacity = 0.85;
      trail.matrix.copy(put(hx + hw * this.hpDisp + tw / 2, y + sh / 2, tw, sh));
      const fw = hw * this.hpDisp;
      fillM.visible = fw > 0.5;
      fillM.material.color.set(hp > 0.35 ? UI_TINT.self : `rgb(255,${Math.round(90 + 60 * low)},${Math.round(77 + 40 * low)})`);
      fillM.matrix.copy(put(hx + fw / 2, y + sh / 2, fw, sh));
    }
    // The red edge: a hit you just took, and a steady pulse while health is low.
    this.hurt = Math.max(0, this.hurt - dt * 1.8);
    const edgeA = panel || !meV ? 0 : Math.max(0.45 * this.hurt * 2, low ? 0.24 + 0.2 * low : 0);
    this.edge.visible = edgeA > 0.01;
    if (this.edge.visible) {
      // Codex's vignette sprite when it has loaded, else the code-drawn mask tinted red.
      const art = uiTexture('damage-vignette');
      if (art && this.edge.material.map !== art) { this.edge.material.map = art; this.edge.material.color.set('#ffffff'); this.edge.material.needsUpdate = true; }
      this.edge.material.opacity = Math.min(1, edgeA);
      this.edge.matrix.copy(put(W / 2, H / 2, W, H));
    }
    // World marks: your kills (a cross that snaps in), rear hits (rising), your hits (a small cross).
    let n = 0;
    const proj = this.project;
    const mark = (tex: THREE.Texture, x: number, y: number, h: number, size: number, a: number, dy = 0, tint = '#ffffff') => {
      if (!proj || n >= this.markPool.length || a <= 0.01) return;
      const p = proj(x, y, h);
      if (!p.visible) return;
      const m = this.markPool[n++];
      m.visible = true;
      if (m.material.map !== tex) { m.material.map = tex; m.material.needsUpdate = true; }
      m.material.opacity = a;
      m.material.color.set(tint);
      const img = tex.image as { width: number; height: number };
      m.matrix.copy(put((p.x + 1) / 2 * W, (1 - p.y) / 2 * H + dy, size, size * img.height / img.width));
    };
    if (!panel) {
      this.killMarks = this.killMarks.filter((m) => now - m.at < 900);
      const killArt = uiTexture('kill-marker'), rearArt = uiTexture('rear-hit-marker');
      for (const m of this.killMarks) {
        const age = now - m.at;
        mark(killArt ?? this.markTex.kill, m.x, m.y, m.h, 8 + 22 * easeBack(Math.min(1, age / 200)), 1 - clamp01((age - 450) / 450), 0, killArt ? UI_TINT.player : '#ffffff');
      }
      this.rearMarks = this.rearMarks.filter((m) => now - m.at < 800);
      for (const m of this.rearMarks) {
        const age = now - m.at;
        if (rearArt) mark(rearArt, m.x, m.y, 5, 24, 1 - clamp01((age - 450) / 350), -38 - 16 * easeOut(age / 800), '#ff9a5a');
        mark(this.markTex.rear, m.x, m.y, 5, 84 * (1 + 0.2 * (1 - clamp01(age / 150))), 1 - clamp01((age - 450) / 350), -22 - 16 * easeOut(age / 800));
      }
      this.hitMarks = this.hitMarks.filter((m) => now - m.at < 320);
      for (const m of this.hitMarks) { const age = now - m.at; mark(this.markTex.hit, m.x, m.y, m.h, 16 + 6 * (1 - clamp01(age / 90)), 1 - clamp01((age - 160) / 160)); }
    }
    for (let i = n; i < this.markPool.length; i++) this.markPool[i].visible = false;
  }

  /** The macro map: the 8-district chain, coloured by owner, with the front marked; and the tally. */
  private macro(st: GameState, map: GameMap, x: number, y: number, small: boolean) {
    const c = this.ctx;
    const w = small ? 15 : 20, h = small ? 9 : 11, gap = 2;
    for (let i = 0; i < TERRITORIES; i++) {
      const o = owner(st.campaign, i);
      const fighting = i === map.districts[0] || i === map.districts[1];
      this.alpha(fighting ? 1 : 0.6);
      if (!sprite(c, 'territory-tile', x + i * (w + gap), y, w, h, SIDE_COL[o])) {
        c.fillStyle = SIDE_COL[o];
        c.fillRect(x + i * (w + gap), y, w, h);
      }
      this.alpha(1);
      if (fighting) {
        c.strokeStyle = '#ffe14d'; c.lineWidth = 1.5;
        c.strokeRect(x + i * (w + gap) - 1, y - 1, w + 2, h + 2);
      }
    }
    const t = st.campaign.tally;
    this.label(x, y + h + 3, `Campaign ${st.campaign.number} · won ${SIDE_SHORT[1]} ${t[1]} : ${SIDE_SHORT[2]} ${t[2]}`, 10, 'rgba(255,255,255,0.7)', 'left');
  }

  private flush() {
    // The game fading in from black after the title intro.
    const k = (this.fadeInUntil - performance.now()) / FADE_IN_MS;
    if (k > 0) {
      const c = this.ctx;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      c.globalAlpha = 1;
      c.fillStyle = `rgba(0,0,0,${Math.min(1, k).toFixed(3)})`;
      c.fillRect(0, 0, this.w, this.h);
    }
  }

  /**
   * The title intro's overlay: letterbox bars, the WARFIELD logo landing with a white hit, a skip
   * hint, and the fades. The whole screen is one button (intro:skip), and any key skips too.
   */
  private drawTitle(o: TitleOverlay, touch: boolean) {
    const c = this.ctx, W = this.w, H = this.h;
    this.titleWas = true;
    c.globalAlpha = 1;
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, W, H);
    o.backdrop?.(c, W, H);
    this.buttons = [{ r: { x: 0, y: 0, w: W, h: H }, a: 'intro:skip' }];
    this.panel = null;
    const bar = Math.round(H * 0.085 * o.bars);
    c.fillStyle = '#000';
    c.fillRect(0, 0, W, bar);
    c.fillRect(0, H - bar, W, bar);
    if (o.logo > 0) {
      // Lands from big and blurred-fast to its size with a small overshoot, then a camera-hit shake.
      const e = o.logo, back = 1 + 2.2 * Math.pow(1 - e, 3) - 0.06 * Math.sin(e * Math.PI);
      const shake = o.flash * 6;
      c.save();
      // Portrait: the logo sits in the sky above the vehicles; landscape: across the middle.
      c.translate(W / 2 + (Math.random() - 0.5) * shake, H * (o.logoY ?? (H > W ? 0.27 : 0.44)) + (Math.random() - 0.5) * shake);
      c.scale(back, back);
      c.globalAlpha = Math.min(1, e * 1.6);
      // A dark band behind the logo keeps it readable over the vehicles.
      const band = c.createLinearGradient(0, -70, 0, 70);
      band.addColorStop(0, 'rgba(0,0,0,0)'); band.addColorStop(0.5, 'rgba(0,0,0,0.5)'); band.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = band;
      c.fillRect(-W, -70, W * 2, 140);
      const fit = Math.min(2, (W * 0.88) / UI_SPEC['title-logo'].w);
      if (!spriteAt(c, 'title-logo', 0, 0, fit)) drawLogo(c, Math.min(W * 0.88, 760));
      c.restore();
    }
    if (o.flash > 0) {
      c.globalAlpha = 1;
      c.fillStyle = `rgba(255,248,230,${(o.flash * 0.7).toFixed(3)})`;
      c.fillRect(0, 0, W, H);
    }
    c.globalAlpha = 1;
    this.ga = 1;
    this.label(W / 2, H - bar + Math.max(4, bar / 2 - 8), touch ? 'Tap to skip' : 'Press any key to skip', 12, 'rgba(255,255,255,0.7)', 'center');
    if (o.black > 0) {
      c.fillStyle = `rgba(0,0,0,${Math.min(1, o.black).toFixed(3)})`;
      c.fillRect(0, 0, W, H);
    }
    // Version stamp stays on (repo rule): tiny, low contrast, top-left.
    c.font = '10px system-ui, sans-serif';
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.textAlign = 'left';
    c.textBaseline = 'top';
    c.fillText(VERSION_STAMP, 4, 3);
  }

  private label(x: number, y: number, text: string, size: number, color: string, align: CanvasTextAlign) {
    const c = this.ctx;
    c.font = `600 ${size}px system-ui, sans-serif`;
    c.textAlign = align;
    c.textBaseline = 'top';
    // Round joins: mitred outlines spike on sharp glyph corners and smear small text.
    c.lineWidth = 3;
    c.lineJoin = 'round';
    c.strokeStyle = 'rgba(0,0,0,0.6)';
    c.strokeText(text, x, y);
    c.lineJoin = 'miter';
    c.fillStyle = color;
    c.fillText(text, x, y);
  }

  private badge(x: number, y: number, text: string, owner: Side | 0, color: string, r: number, blink: boolean, progress?: number) {
    const c = this.ctx;
    const shape = `objective-${SHAPE[owner]}` as UiName;
    const art = spriteAt(c, shape, x, y, ((r + 3) * 2) / 30, color);
    if (!art) {
      c.fillStyle = 'rgba(0,0,0,0.55)';
      shapePath(c, owner, x, y, r + 2); c.fill();
      c.fillStyle = color;
      shapePath(c, owner, x, y, r); c.fill();
    }
    if (progress !== undefined && Math.abs(progress) < 1) {
      const pc = progress < 0 ? SIDE_COL[1] : SIDE_COL[2];
      if (!sweep(c, 'capture-progress', x, y, ((r + 5) * 2) / 34, Math.abs(progress), pc)) {
        c.strokeStyle = pc;
        c.lineWidth = 3;
        c.beginPath(); c.arc(x, y, r + 4, -Math.PI / 2, -Math.PI / 2 + Math.abs(progress) * Math.PI * 2); c.stroke();
      }
    }
    if (blink) {
      // Contested: a smooth pulse rather than a hard blink.
      const u = 0.5 + 0.5 * Math.sin((performance.now() / 1000) * Math.PI * 3);
      c.strokeStyle = `rgba(255,225,77,${0.35 + 0.65 * u})`; c.lineWidth = 2;
      c.beginPath(); c.arc(x, y, r + 2 + u * 1.5, 0, Math.PI * 2); c.stroke();
    }
    c.font = `700 ${Math.round(r * 1.1)}px system-ui, sans-serif`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#111';
    c.fillText(text, x, y + 1);
  }

  private iconButton(r: Rect, active: boolean) {
    const c = this.ctx;
    if (nine(c, active ? 'menu-pressed' : 'menu-normal', r.x, r.y, r.w, r.h)) return;
    c.fillStyle = active ? 'rgba(255,225,77,0.92)' : 'rgba(20,24,30,0.78)';
    c.fillRect(r.x, r.y, r.w, r.h);
    c.strokeStyle = 'rgba(255,255,255,0.45)';
    c.lineWidth = 1.5;
    c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    c.fillStyle = active ? '#111' : '#fff';
    for (let i = 0; i < 3; i++) c.fillRect(r.x + 9, r.y + r.h / 2 - 6 + i * 5, r.w - 18, 2.5);
  }

  private isHover(r: Rect): boolean {
    return !!this.hover && inside(r, this.hover.x, this.hover.y);
  }

  /** Menu, loadout and commander panel background. */
  private panelBg(p: Rect, opacity: number) {
    const c = this.ctx;
    if (nine(c, 'pause-panel', p.x, p.y, p.w, p.h)) return;
    c.fillStyle = `rgba(14,18,24,${opacity})`;
    c.fillRect(p.x, p.y, p.w, p.h);
    c.strokeStyle = 'rgba(255,225,77,0.7)';
    c.lineWidth = 2;
    c.strokeRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2);
  }

  /** A button: vehicle cards (with a class icon) on the death screen, small vehicle buttons in
   *  battle, and menu rows; each uses its sprite set when loaded. */
  /** The in-yard bar above the health bar: a vehicle chip each, then Loadout and Commander. */
  private yardRow(st: GameState, touch: boolean, small: boolean, bottom: number) {
    const W = this.w, mid = W / 2;
    const types = st.mode === 'tdm' ? (['tank'] as VehicleType[]) : VEHICLE_TYPES;
    const ch = small ? 28 : 30, cw = small ? 52 : 70, bw = small ? 74 : 92, gap = 4;
    const total = types.length * cw + (types.length - 1) * gap + 10 + 2 * bw + gap;
    const twoRows = total > W - (touch ? 24 : 460);
    const y1 = bottom - ch, y0 = twoRows ? y1 - ch - gap : y1;
    const chipsW = types.length * cw + (types.length - 1) * gap, btnW = 2 * bw + gap;
    let x = twoRows ? mid - chipsW / 2 : mid - total / 2;
    this.label(mid, y0 - 18, types.length > 1 ? 'Home yard: safe · pick a vehicle to swap' : 'Home yard: safe · change your loadout here', 12, '#A6F03A', 'center');
    types.forEach((t, j) => {
      const i = VEHICLE_TYPES.indexOf(t);
      const r = { x: x + j * (cw + gap), y: y0, w: cw, h: ch };
      const short = `${touch ? '' : `${i + 1} `}${SHORT_NAME[t]}`;
      this.card(r, short, '', t === st.me.choice, true, `class-${t}`);
      this.buttons.push({ r, a: `choose:${i}` });
    });
    x = twoRows ? mid - btnW / 2 : x + chipsW + 10;
    const r1 = { x, y: y1, w: bw, h: ch }, r2 = { x: x + bw + gap, y: y1, w: bw, h: ch };
    this.card(r1, 'Loadout', '', false, true);
    this.buttons.push({ r: r1, a: 'loadout' });
    this.card(r2, 'Commander', '', false, true);
    this.buttons.push({ r: r2, a: 'commander' });
  }

  private card(r: Rect, title: string, sub: string, selected: boolean, compact = false, icon?: string) {
    const c = this.ctx;
    const hot = !selected && this.isHover(r);
    const pressed = !!this.pressed && this.pressed.r.x === r.x && this.pressed.r.y === r.y;
    const set = icon ? (compact ? 'vehicle-select' : 'deploy') : 'pause-row';
    const state = selected ? 'selected' : set === 'vehicle-select' ? (pressed ? 'pressed' : 'normal') : set === 'pause-row' && hot ? 'hover' : 'normal';
    const art = nine(c, `${set}-${state}` as UiName, r.x, r.y, r.w, r.h);
    if (!art) {
      c.fillStyle = selected ? 'rgba(255,225,77,0.92)' : hot ? 'rgba(46,54,66,0.9)' : 'rgba(20,24,30,0.78)';
      c.fillRect(r.x, r.y, r.w, r.h);
      c.strokeStyle = selected ? '#fff' : hot ? 'rgba(255,225,77,0.8)' : 'rgba(255,255,255,0.35)';
      c.lineWidth = 1.5;
      c.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
    } else if (hot && set !== 'pause-row') {
      c.strokeStyle = 'rgba(255,225,77,0.6)'; c.lineWidth = 1.5;
      c.strokeRect(r.x + 2.5, r.y + 2.5, r.w - 5, r.h - 5);
    }
    const dark = selected && !art;
    const fg = dark ? '#111' : selected ? '#ffe14d' : '#fff';
    const iconName = icon as UiName | undefined;
    // A small button too narrow for icon and name shows the name only.
    const showIcon = !!iconName && art && hasUi(iconName) && (!compact || (c.font = `700 11px system-ui, sans-serif`, c.measureText(title).width + 17 <= r.w - 6));
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `700 ${compact ? 11 : 13}px system-ui, sans-serif`;
    if (showIcon && compact) {
      // Small vehicle button: the class icon left of the short name (name only if both do not fit).
      const tw = c.measureText(title).width, iw = 14, gx = r.x + r.w / 2 - (tw + iw + 3) / 2;
      sprite(c, iconName!, gx, r.y + r.h / 2 - iw / 2, iw, iw, fg);
      c.fillStyle = fg;
      c.textAlign = 'left';
      c.fillText(title, gx + iw + 3, r.y + r.h / 2);
      return;
    }
    const ty = showIcon ? r.y + r.h * 0.5 : r.y + (sub ? r.h * 0.38 : r.h / 2);
    if (showIcon) spriteAt(c, iconName!, r.x + r.w / 2, r.y + r.h * 0.24, r.h < 60 ? 0.65 : 0.8, fg);
    c.fillStyle = fg;
    c.fillText(title, r.x + r.w / 2, ty);
    if (sub) {
      c.font = '500 11px system-ui, sans-serif';
      c.fillStyle = dark ? '#333' : 'rgba(255,255,255,0.7)';
      c.fillText(sub, r.x + r.w / 2, showIcon ? r.y + r.h * 0.78 : r.y + r.h * 0.7);
    }
  }
}

/** A soft red-edge mask (white, tinted by the material): clear in the middle, strong at the rim. */
function edgeTexture(): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 128;
  const c = cv.getContext('2d')!;
  const g = c.createRadialGradient(64, 64, 64 * 0.62, 64, 64, 64 * 1.42);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(1, 'rgba(255,255,255,1)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A hit / kill cross: four strokes round an open centre, with a dark edge so it reads on any ground. */
function crossTexture(color: string, width: number): THREE.Texture {
  const S = 64, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d')!;
  c.lineCap = 'round';
  const k = S / 24;
  for (const [w, col] of [[width + 2.5, 'rgba(0,0,0,0.6)'], [width, color]] as const) {
    c.strokeStyle = col; c.lineWidth = w * k;
    c.beginPath();
    for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { c.moveTo(S / 2 + dx * 3.5 * k, S / 2 + dy * 3.5 * k); c.lineTo(S / 2 + dx * 9.5 * k, S / 2 + dy * 9.5 * k); }
    c.stroke();
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** "REAR HIT" in orange with a dark outline, drawn once at 3x for sharp text on any screen. */
function rearTexture(): THREE.Texture {
  const k = 3, cv = document.createElement('canvas');
  cv.width = 84 * k; cv.height = 22 * k;
  const c = cv.getContext('2d')!;
  c.scale(k, k);
  c.font = '700 14px system-ui, sans-serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,0.7)'; c.lineJoin = 'round';
  c.strokeText('REAR HIT', 42, 11);
  c.fillStyle = '#ff9a5a';
  c.fillText('REAR HIT', 42, 11);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Phone layout of the action buttons, a MOBA arc (owner, 10 Dec 2026): the big fire button pulled
 *  in from the corner so a full aim drag fits on every side, the alternate weapon on an arc up and
 *  to the left with its own drag room, and the commander ability small on the right edge above. */
function touchPads(W: number, H: number, small: boolean) {
  const fireR = small ? 38 : 44, altR = small ? 28 : 32, abR = small ? 24 : 28;
  // A drag reaches aimR() from the button's centre; keep that plus a wide thumb margin on screen
  // (owner, 11 Dec 2026: the edge of a phone is no place to aim from).
  const reach = aimR() + (small ? 66 : 74);
  const fireX = W - Math.max(fireR + 18, reach), fireY = H - Math.max(fireR + (small ? 96 : 104), reach + 40);
  const a = (215 * Math.PI) / 180, d = fireR + altR + (small ? 30 : 40);
  const altX = fireX + Math.cos(a) * d, altY = fireY + Math.sin(a) * d;
  const abX = W - abR - 12, abY = fireY - fireR - abR - (small ? 34 : 46);
  return { fireR, fireX, fireY, altR, altX, altY, abR, abX, abY };
}
