// Canvas HUD. Drawn with the 2D API onto an offscreen canvas at the device
// pixel ratio, then shown inside the WebGL canvas as a textured quad in front
// of the 3D view (no DOM UI). Owns the tap layout and answers hit tests for
// the pointer device. All the slot juice lives here: blurred spins, landing
// overshoot, super teases, tiles flying between reels and pocket, sparks.
import * as THREE from 'three';
import { tune } from '../tune';
import {
  actionPlan,
  autoLeft,
  executeMatches,
  isFlying,
  planPocket,
  pocketGroups,
  previewBurn,
  previewExecute,
  reelLandTime,
  reelWindow,
  REELS,
  superTracks,
  weakspot,
  type ActionPlan,
  type Combat,
  type CombatEvent,
  type LogEntry,
  type PocketTile,
  type Fighter,
  type Side,
} from '../sim/combat';
import {
  isMove,
  isTarget,
  MOVES,
  PARTS,
  reelOf,
  SLOT_ZONE,
  SLOTS,
  SOULS,
  STARTERS,
  tileLabel,
  tileRarity,
  ZONE_LABEL,
  type MonsterSpec,
  type MoveId,
  type PartId,
  type Rarity,
  type ReelIndex,
  type TileId,
} from '../sim/content';
import { entryBet, partNames, starterOptions, type Run } from '../sim/run';
import type { Intent } from '../input/intents';
import { BOTTOM_START, HEIGHT, TOP_END, WIDTH, type ViewSize } from './view';
import { VERSION_STAMP } from '../version.generated';
import { sfx } from '../audio/sfx';
import { drawIcon } from './icons';
import { fullscreenSupported, isFullscreen } from '../fullscreen';

interface Rect { x: number; y: number; w: number; h: number }
interface Popup { text: string; x: number; y: number; age: number; color: string; size: number; life: number; caption?: string; capColor?: string; sub?: string }
interface Fly { id: TileId; x0: number; y0: number; x1: number; y1: number; age: number; dur: number; drop: boolean; w: number; h: number; arc: number }
interface Spark { x: number; y: number; vx: number; vy: number; age: number; life: number; color: string; size: number }

const inside = (r: Rect, x: number, y: number) => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
const center = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
const FONT = 'system-ui, -apple-system, Segoe UI, sans-serif';
/** Chunky display face for hits and titles (system fonts only, no downloads). */
const DISPLAY = '"Arial Black", "Segoe UI Black", "Helvetica Neue", system-ui, sans-serif';

// Layout, logical pixels (390 x 844 portrait). Bands: enemy status 0-96,
// arena 96-408, player status 408-512, reels 512-668, pocket 668-732,
// controls 732-844. Tap targets are at least 44 px tall.
const L = {
  // The enemy's reels are not shown (the player cannot act on them); its pocket is a compact strip.
  enemy: { hpY: 30, cdY: 44, reelX: [16, 64, 112], reelY: 58, tileW: 44, tileH: 28, gap: 2, pocketX: 16, pocketY: 52, slot: 22, slotGap: 24 },
  player: { hpY: 432, cdY: 450, reelX: [16, 139, 262], reelY: 528, tileW: 112, tileH: 42, gap: 4, pocketX: 16, pocketY: 686, slot: 36, slotGap: 4.25 },
  execute: { x: 16, y: 758, w: 174, h: 78 },
  pocket: { x: 200, y: 758, w: 174, h: 78 },
  /** Auto countdown tab, attached to the top of the button Auto will press. */
  tabY: 736,
  auto: { x: 196, y: 462, w: 92, h: 48 },
  yield: { x: 296, y: 462, w: 78, h: 48 },
  parts: { x: 296, y: 414, w: 78, h: 44 },
  wide: { x: 16, y: 744, w: 358, h: 92 },
};
/** Popups stay inside the arena, clear of both HUD panels. */
const POP_TOP = TOP_END + 26;
const POP_BOTTOM = BOTTOM_START - 18;

const RARITY_COL: Record<Rarity, string | null> = { common: null, rare: '#58b0ff', epic: '#ffcc33' };
const DMG_COL: Record<string, string> = { slash: '#d4554b', pierce: '#c44a80', crush: '#9c6436', exotherm: '#e06a24' };
const TILE_COL: Record<string, string> = { power: '#d9a326', quick: '#3caf7c', shield: '#4b9fd4', target: '#3e6a8a', blank: '#2b2737', broken: '#1b1822' };

function tileColor(id: TileId): string {
  if (isMove(id)) return DMG_COL[MOVES[id].dmg];
  if (isTarget(id)) return TILE_COL.target;
  return TILE_COL[id];
}

function describe(id: TileId): string {
  if (isMove(id)) return `Attack, ${MOVES[id].dmg}, power ${(tune.moves[id] as { power: number }).power}`;
  if (id === 'power') return `Mutator: x${tune.mutators.power.mult} damage`;
  if (id === 'quick') return 'Mutator: next spin sooner';
  if (id === 'shield') return 'Mutator: gain shield points';
  return '';
}

/** Fixed column tints (WHAT, WHERE, HOW): backgrounds and headers only; tiles keep their own colours. */
const COLUMN_TINT = ['rgba(212,85,75,0.22)', 'rgba(75,159,212,0.22)', 'rgba(217,163,38,0.22)'];
const COLUMN_HEAD = ['#ff9a8a', '#8fd0ff', '#ffd66b'];

const pocketCount = (f: Fighter, id: TileId) => f.pocket.reduce((n, t) => n + (t.id === id ? 1 : 0), 0);

const easeOutBack = (t: number) => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);

export class Hud {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  private canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private texture = new THREE.CanvasTexture(this.canvas);
  private pxPerLogical = 1;
  private headPos: (side: Side) => { x: number; y: number } = () => ({ x: 0, y: 0 });
  private time = 0;
  private popups: Popup[] = [];
  private flies: Fly[] = [];
  private sparks: Spark[] = [];
  /** Pocket tiles still flying in (hidden in the pocket until they land), by tile. */
  private hidden = new Map<PocketTile, number>();
  /** Displayed x of each pocket tile, eased towards its slot so re-sorting slides. */
  private slotX = new Map<string, number>();
  private frameDt = 1 / 60;
  private landAge: Record<Side, number[]> = { player: [9, 9, 9], enemy: [9, 9, 9] };
  private lastTickRow = [0, 0, 0];
  private missedFlash = 0;
  private superFlash = 0;
  private superStamp = 0;
  private superStampName = '';
  private shake = 0;
  private press: Record<string, number> = {};
  private yieldArmed = 0;
  /** Starter shown on the select screen (0..3, 3 = random roll). */
  selectIndex = 0;
  /** Parts viewer state: open flag and the selected slot index. */
  viewerOpen = false;
  viewerSlot = 1;
  /** Title screen state, set by main. */
  title: { hasSave: boolean; best: number; floor: number; gold: number; name: string } | null = null;
  private newRunArmed = 0;
  /** Post-battle combat log state. */
  logOpen = false;
  logPage = 0;
  /** Auto-attack on (set by main from the save). */
  auto = true;
  /** The enemy threat shown last frame, to spot an interruption. */
  private lastThreat: { id: TileId; count: number } | null = null;
  /** First-fight hint dismissed (set by main from the save). */
  hintDone = true;
  /** Reduced motion: no shake, no full-screen flashes. */
  reduced = false;
  /** Loot screen: the card being previewed (0 = take the new part, 1 = keep). */
  lootPick = 0;
  /** A move stack just lost a tile: shown on the pocket caption for a moment. */
  private lostFlash: { move: MoveId; need: number; t: number } | null = null;
  /** The forecast for this roll, to spot (and explain) a change while deciding. */
  private lastForecast: { key: string; foeShield: number; foeBroken: number; pocket: number } | null = null;
  private forecastNote: { text: string; t: number } | null = null;
  /** The latest damage popup per side, so a break or super can join its caption. */
  private lastHitPop: Record<Side, Popup | null> = { player: null, enemy: null };
  /** A Super was fired at this side: its next hit gets the Super caption. */
  private superIncoming: Record<Side, string | null> = { player: null, enemy: null };
  /** Plan for this frame's landed roll (null while charging or spinning). */
  private plan: ActionPlan | null = null;
  /** Visible design rows of the arena band on this screen. */
  private arenaTop = TOP_END;

  constructor() {
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.minFilter = THREE.LinearFilter;
    this.texture.generateMipmaps = false;
    // Full-width panel backgrounds and a dimmer behind the HUD bands.
    const backMat = new THREE.MeshBasicMaterial({ color: 0x0e0b16, transparent: true, opacity: 0.88, depthTest: false, depthWrite: false });
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), backMat);
      this.backs.push(m);
      this.scene.add(m);
    }
    this.dim = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0x0a0810, transparent: true, opacity: 0.96, depthTest: false, depthWrite: false }));
    this.dim.position.set(0.5, 0.5, 0);
    this.scene.add(this.dim);
    // The HUD texture is shown as three bands (top, middle, bottom), placed per screen shape.
    const mat = new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false });
    for (let i = 0; i < 3; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      this.bands.push(m);
      this.scene.add(m);
    }
    // Full-screen overlays (the battle log) span all bands, so they are shown
    // as one uniformly scaled quad instead of three separately placed bands.
    this.whole = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
    this.whole.visible = false;
    this.scene.add(this.whole);
    // Version stamp: its own small texture, pinned to the screen's top-left corner.
    this.stampTex = new THREE.CanvasTexture(this.stampCanvas);
    this.stampTex.colorSpace = THREE.SRGBColorSpace;
    this.stampTex.minFilter = THREE.LinearFilter;
    this.stampTex.generateMipmaps = false;
    this.stamp = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.stampTex, transparent: true, depthTest: false, depthWrite: false }));
    this.scene.add(this.stamp);
  }

  private bands: THREE.Mesh[] = [];
  private whole: THREE.Mesh;
  private backs: THREE.Mesh[] = [];
  private dim: THREE.Mesh;
  private stamp: THREE.Mesh;
  private stampCanvas = document.createElement('canvas');
  private stampTex: THREE.CanvasTexture;

  /** Place a quad in normalised screen space from CSS px (y down). */
  private place(m: THREE.Mesh, v: ViewSize, x: number, y: number, w: number, h: number) {
    m.scale.set(w / v.cssW, h / v.cssH, 1);
    m.position.set((x + w / 2) / v.cssW, 1 - (y + h / 2) / v.cssH, 0);
  }

  /** Set a band quad's texture window to design rows [y0, y1). */
  private bandUv(m: THREE.Mesh, y0: number, y1: number) {
    const uv = m.geometry.getAttribute('uv') as THREE.BufferAttribute;
    const v0 = 1 - y1 / HEIGHT;
    const v1 = 1 - y0 / HEIGHT;
    // PlaneGeometry uv order: (0,1) (1,1) (0,0) (1,0).
    uv.setXY(0, 0, v1); uv.setXY(1, 1, v1); uv.setXY(2, 0, v0); uv.setXY(3, 1, v0);
    uv.needsUpdate = true;
  }

  setHeadLocator(fn: (side: Side) => { x: number; y: number }) {
    this.headPos = fn;
  }

  resize(v: ViewSize) {
    // Render at the larger of the band scales so the enlarged bottom band stays sharp.
    this.pxPerLogical = Math.max(v.scale, v.bottomScale) * v.pixelRatio;
    this.canvas.width = Math.round(WIDTH * this.pxPerLogical);
    this.canvas.height = Math.round(HEIGHT * this.pxPerLogical);
    this.texture.dispose();
    this.texture.needsUpdate = true;
    const colW = WIDTH * v.scale;
    const midH = (BOTTOM_START - TOP_END) * v.scale;
    this.place(this.bands[0], v, v.offX, 0, colW, v.topH);
    this.bandUv(this.bands[0], 0, TOP_END);
    this.place(this.bands[1], v, v.offX, v.midTop, colW, midH);
    this.bandUv(this.bands[1], TOP_END, BOTTOM_START);
    // On short screens the arena band is cropped at the top, behind the enemy panel.
    this.arenaTop = Math.max(TOP_END, TOP_END + (v.topH - v.midTop) / v.scale);
    this.place(this.bands[2], v, v.bottomOffX, v.cssH - v.bottomH, WIDTH * v.bottomScale, v.bottomH);
    this.bandUv(this.bands[2], BOTTOM_START, HEIGHT);
    this.place(this.backs[0], v, 0, 0, v.cssW, v.topH + 10 * v.scale);
    this.place(this.backs[1], v, 0, v.cssH - v.bottomH, v.cssW, v.bottomH);
    this.place(this.dim, v, 0, 0, v.cssW, v.cssH);
    // One quad for the whole design, fitted to the screen (used by the log).
    const fit = Math.min(v.cssW / WIDTH, v.cssH / HEIGHT);
    this.place(this.whole, v, (v.cssW - WIDTH * fit) / 2, (v.cssH - HEIGHT * fit) / 2, WIDTH * fit, HEIGHT * fit);
    // Version stamp, drawn once at this size.
    const pr = v.pixelRatio;
    const sw = 90 * Math.max(1, v.scale);
    const sh = 14 * Math.max(1, v.scale);
    this.stampCanvas.width = Math.round(sw * pr);
    this.stampCanvas.height = Math.round(sh * pr);
    const sg = this.stampCanvas.getContext('2d')!;
    sg.setTransform(pr * Math.max(1, v.scale), 0, 0, pr * Math.max(1, v.scale), 0, 0);
    sg.font = '9px monospace';
    sg.textBaseline = 'middle';
    sg.fillStyle = 'rgba(255,255,255,0.28)';
    sg.fillText(VERSION_STAMP, 4, 8);
    this.stampTex.dispose();
    this.stampTex.needsUpdate = true;
    this.place(this.stamp, v, 0, 0, sw, sh);
  }

  resetFight() {
    this.popups = [];
    this.flies = [];
    this.sparks = [];
    this.hidden.clear();
    this.landAge = { player: [9, 9, 9], enemy: [9, 9, 9] };
    this.superFlash = this.superStamp = 0;
    this.yieldArmed = 0;
  }

  pressed(button: string) {
    this.press[button] = 0.15;
  }

  // ------------------------------------------------------------ geometry

  private reelRect(side: Side, reel: number, row: number): Rect {
    const P = side === 'player' ? L.player : L.enemy;
    return { x: P.reelX[reel], y: P.reelY + row * (P.tileH + P.gap), w: P.tileW, h: P.tileH };
  }

  /** Pocket stack slot i when the pocket has n type slots; slots share one row. */
  private slotRect(side: Side, i: number, n = 6): Rect {
    if (side === 'enemy') {
      // Compact strip: a small chip per stack, its count and segments beside it.
      const E = L.enemy;
      return { x: E.pocketX + i * (E.slot + E.slotGap), y: E.pocketY, w: E.slot, h: E.slot };
    }
    const P = L.player;
    const total = 358;
    const maxW = 58;
    const w = Math.min(maxW, (total - (n - 1) * P.slotGap) / n);
    return { x: P.pocketX + i * (w + P.slotGap), y: P.pocketY, w, h: P.slot };
  }

  private choiceRect(i: number, n: number): Rect {
    const gap = n > 3 ? 6 : 8;
    const w = (358 - (n - 1) * gap) / n;
    return { x: 16 + i * (w + gap), y: 520, w, h: 196 };
  }

  private lootRect(i: number): Rect {
    return { x: 16 + i * 183, y: 466, w: 175, h: 266 };
  }

  private viewerRow(i: number): Rect {
    return { x: 16, y: 470 + i * 38, w: 150, h: 34 };
  }

  // ------------------------------------------------------------ input

  private viewerAvailable(run: Run) {
    return run.screen === 'select' || run.screen === 'prefight' || run.screen === 'loot' || run.screen === 'levelup';
  }

  private logButtons() {
    const y = L.wide.y + 20;
    return { prev: { x: 16, y, w: 100, h: 60 }, close: { x: 124, y, w: 142, h: 60 }, next: { x: 274, y, w: 100, h: 60 } };
  }

  logAvailable(run: Run) {
    return (run.screen === 'result' || run.screen === 'gameover') && !!run.combat;
  }

  private static readonly NEW_RUN: Rect = { x: 115, y: 766, w: 160, h: 44 };
  private static readonly FULLSCREEN: Rect = { x: 244, y: 22, w: 130, h: 44 };
  private static readonly MOTION: Rect = { x: 16, y: 22, w: 150, h: 44 };
  /** Fight: taps on the reels take this roll over from Auto. */
  private static readonly REELS: Rect = { x: 8, y: 514, w: 374, h: 156 };

  /** New run from the title replaces a saved run, so it needs a second tap. */
  armNewRun(): boolean {
    if (!this.title?.hasSave || this.newRunArmed > 0) {
      this.newRunArmed = 0;
      return true;
    }
    this.newRunArmed = 2;
    sfx.ui();
    return false;
  }

  hitTest(x: number, y: number, run: Run): Intent | null {
    if (this.title) {
      if (fullscreenSupported() && inside(Hud.FULLSCREEN, x, y)) return { type: 'fullscreen' };
      if (inside(Hud.MOTION, x, y)) return { type: 'motion' };
      return this.title.hasSave && inside(Hud.NEW_RUN, x, y) ? { type: 'choose', index: 0 } : { type: 'primary' };
    }
    if (this.logOpen) {
      const b = this.logButtons();
      if (inside(b.prev, x, y)) return { type: 'choose', index: 0 };
      if (inside(b.next, x, y)) return { type: 'choose', index: 1 };
      return inside(b.close, x, y) ? { type: 'log' } : null;
    }
    if (this.logAvailable(run) && inside(L.parts, x, y)) return { type: 'log' };
    if (this.viewerAvailable(run) && inside(L.parts, x, y)) return { type: 'viewer' };
    if (this.viewerOpen) {
      for (let i = 0; i <= SLOTS.length; i++) if (inside(this.viewerRow(i), x, y)) return { type: 'choose', index: i };
      return inside(L.wide, x, y) ? { type: 'viewer' } : null;
    }
    switch (run.screen) {
      case 'select': {
        const n = starterOptions(run).length;
        for (let i = 0; i < n; i++) if (inside(this.choiceRect(i, n), x, y)) return { type: 'choose', index: i };
        return inside(L.wide, x, y) ? { type: 'primary' } : null;
      }
      case 'loot':
        for (let i = 0; i < 2; i++) if (inside(this.lootRect(i), x, y)) return { type: 'choose', index: i };
        return inside(L.wide, x, y) ? { type: 'primary' } : null;
      case 'levelup':
        for (let i = 0; i < run.offers.length; i++) if (inside(this.choiceRect(i, run.offers.length), x, y)) return { type: 'choose', index: i };
        return null;
      case 'prefight':
      case 'result':
      case 'gameover':
        return inside(L.wide, x, y) ? { type: 'primary' } : null;
      case 'fight': {
        const c = run.combat;
        if (!c) return null;
        // During the finisher any tap skips to the result.
        if (c.winner) return { type: 'primary' };
        // The Auto tab above a button is part of that button.
        const tall = (r: Rect): Rect => ({ x: r.x, y: L.tabY, w: r.w, h: r.y + r.h - L.tabY });
        if (inside(tall(L.execute), x, y)) return { type: 'primary' };
        if (inside(tall(L.pocket), x, y)) return { type: 'secondary' };
        if (inside(L.yield, x, y)) return { type: 'yield' };
        if (inside(L.auto, x, y)) return { type: 'auto' };
        const f = c.fighters.player;
        const groups = pocketGroups(f);
        for (let i = 0; i < groups.length; i++) {
          const r = this.slotRect('player', i, f.pocketSize);
          if (inside({ x: r.x, y: r.y - 6, w: r.w, h: r.h + 14 }, x, y)) return { type: 'burn', group: i };
        }
        return inside(Hud.REELS, x, y) ? { type: 'hold' } : null;
      }
    }
  }

  /** First tap arms yield, a second tap within 2 seconds confirms. */
  armYield(): boolean {
    if (this.yieldArmed > 0) {
      this.yieldArmed = 0;
      return true;
    }
    this.yieldArmed = 2;
    sfx.ui();
    return false;
  }

  // ------------------------------------------------------------ events

  /** A popup anchored above a creature, kept inside the arena (clear of the HP bars and buttons). */
  private pop(side: Side, text: string, color: string, size = 18, dy = 0, life = tune.feel.popupSec): Popup {
    const p = this.headPos(side);
    const pop: Popup = { text, x: p.x, y: Math.max(POP_TOP, Math.min(POP_BOTTOM, p.y + dy)), age: 0, color, size, life };
    this.popups.push(pop);
    return pop;
  }

  /** Move counts in the player's pocket last frame, to name a tile a hit just took. */
  private prevCounts = new Map<TileId, number>();

  private noteLost(c: Combat) {
    const f = c.fighters.player;
    for (const [id, was] of this.prevCounts) {
      const now = pocketCount(f, id);
      if (!isMove(id) || now >= was) continue;
      if (f.stackCap >= 3 && was >= 2) this.lostFlash = { move: id as MoveId, need: 3 - now, t: 1.8 };
    }
  }

  private sparkBurst(x: number, y: number, n: number, colors: string[], speed = 160, size = 3) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.8);
      this.sparks.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - speed * 0.3, age: 0, life: 0.4 + Math.random() * 0.4, color: colors[i % colors.length], size: size * (0.6 + Math.random() * 0.8) });
    }
  }

  onEvent(e: CombatEvent, c: Combat) {
    const f = tune.feel;
    const small = e.type !== 'end' && 'side' in e && e.side === 'enemy';
    const tw = small ? 20 : 34;
    switch (e.type) {
      case 'spin':
        this.landAge[e.side] = [9, 9, 9];
        if (e.side === 'player' && e.tease) sfx.tease();
        break;
      case 'reelLand':
      case 'land': {
        const reels: ReelIndex[] = e.type === 'land' ? REELS : [e.reel];
        for (const r of reels) {
          if (this.landAge[e.side][r] < 9) continue;
          this.landAge[e.side][r] = 0;
          if (e.side === 'player') sfx.reelStop(r);
          if (e.side !== 'player') continue;
          const lr = this.reelRect(e.side, r, 1);
          this.sparkBurst(lr.x + lr.w / 2, lr.y + lr.h, e.side === 'player' ? 6 : 3, ['#ffe08a', '#ffffff'], 90, 2);
        }
        if (e.type === 'land' && e.side === 'player') {
          const m = executeMatches(c.fighters.player);
          if (m.tier) sfx.match(m.tier);
          else sfx.land();
          this.lastForecast = null;
          this.forecastNote = null;
          if (m.tier >= 3) {
            this.superStamp = 1.2;
            this.superStampName = MOVES[m.move as MoveId].label.toUpperCase();
            const lr = this.reelRect('player', 0, 1);
            this.sparkBurst(lr.x + lr.w, lr.y + lr.h / 2, 30, ['#ffe24a', '#ff8a3a', '#ffffff'], 260, 4);
          }
        }
        break;
      }
      case 'action': {
        const name = MOVES[e.move].label.toUpperCase();
        const foeSide: Side = e.side === 'player' ? 'enemy' : 'player';
        if (e.isSuper) {
          // One distinctive impact: the Super's name rides on the damage number of its hit.
          this.superIncoming[foeSide] = `SUPER ${name}`;
          this.superFlash = 0.35;
          this.shake = 0.4;
          this.superStamp = 0;
          sfx.super();
        } else {
          // The player's own Execute was already named on the button; label the foe's moves and burns.
          const head = e.burn ? `BURN ${name} x${e.tier}` : `${name}${'+'.repeat(e.tier)}`;
          if (e.side === 'enemy' || e.burn) this.pop(e.side, `${head} > ${ZONE_LABEL[e.zone].toUpperCase()}`, '#ffffff', 14, -34, tune.feel.popupSec * 0.7);
          if (!e.burn) sfx.execute();
        }
        const fl = c.fighters[e.side];
        e.consumed.forEach(({ id, from: slot }, k) => {
          const from = center(this.slotRect(e.side, slot, fl.pocketSize));
          // A Super's saved tiles fly into the attacker; other matches fly to their reel.
          const to = e.side === 'player' && !e.isSuper ? center(this.reelRect(e.side, reelOf(id), 1)) : this.headPos(e.side);
          const size = e.isSuper ? tw * 1.3 : tw;
          this.flies.push({ id, x0: from.x, y0: from.y, x1: to.x, y1: to.y, age: -k * (e.isSuper ? 0.09 : 0.05), dur: f.tileFlySec * (e.isSuper ? 1.4 : 1), drop: false, w: size, h: size, arc: e.isSuper ? -90 : -50 });
        });
        if (!e.burn && e.consumed.length) {
          const lr = e.side === 'player' ? this.reelRect(e.side, 0, 1) : { ...this.headPos('enemy'), w: 0, h: 0 };
          this.sparkBurst(lr.x + lr.w / 2, lr.y + lr.h / 2, 10 + e.tier * 8, ['#ffe08a', tileColor(e.move), '#ffffff'], 180 + e.tier * 40, 3);
        }
        break;
      }
      case 'hit': {
        const toHp = e.amount - e.shielded;
        const big = toHp >= f.bigHit;
        const absorbed = toHp <= 0;
        const superName = this.superIncoming[e.side];
        this.superIncoming[e.side] = null;
        // Biggest number first: HP lost. The caption names the one thing that mattered most.
        const caption = superName ?? (e.weak && !absorbed ? 'WEAK SPOT' : e.shielded > 0 && !absorbed ? `${e.shielded} BLOCKED` : undefined);
        const size = absorbed ? 22 : Math.min(54, 22 + toHp * 0.32 + (e.weak ? 4 : 0) + (superName ? 8 : 0));
        const color = absorbed ? '#bfefff' : superName ? '#ffe24a' : e.weak || big ? '#ffd84a' : '#ffffff';
        const p = this.pop(e.side, absorbed ? `BLOCKED ${e.shielded}` : String(toHp), color, size, -10, tune.feel.popupSec * (size > 40 || superName ? 1.6 : 1.1));
        if (caption) {
          p.caption = caption;
          p.capColor = superName ? '#ffe24a' : e.weak ? '#ffb36b' : '#bfefff';
        }
        this.lastHitPop[e.side] = p;
        if (!absorbed && (toHp >= f.bigHit * 3 || superName)) {
          const hp = this.headPos(e.side);
          this.sparkBurst(hp.x, Math.max(POP_TOP, hp.y), superName ? 48 : 36, ['#ffe24a', '#ff6a2a', '#ffffff'], superName ? 380 : 320, 4.5);
          this.shake = Math.max(this.shake, 0.45);
        }
        // Minor tags fade sooner and sit lower, clear of the number.
        const minor = [e.resist > 1.05 && 'EFFECTIVE', e.resist < 0.95 && 'RESISTED'].filter(Boolean).join(' ');
        if (minor) this.pop(e.side, minor, '#cfd6ff', 12, 30, tune.feel.popupSec * 0.55);
        if (absorbed) sfx.block();
        else sfx.hit(big);
        if (big) this.shake = Math.max(this.shake, 0.2);
        break;
      }
      case 'miss':
        this.pop(e.side, e.reason, '#cfd6ff', 16, -10);
        sfx.miss();
        break;
      case 'shield':
        this.pop(e.side, `+${e.amount} SHIELD`, '#9fe3ff', 16, 34);
        sfx.pocket();
        break;
      case 'drop': {
        this.checkInterrupt(e.side, c);
        // The loss is shown on the pocket it came from, not over the creature.
        if (e.side === 'player') this.noteLost(c);
        const fl = c.fighters[e.side];
        const r = center(this.slotRect(e.side, e.from, fl.pocketSize));
        this.sparkBurst(r.x, r.y, 10, ['#ffb36b', '#ffffff'], 140, 3);
        break;
      }
      case 'break': {
        const p = c.fighters[e.side].parts[e.part];
        const label = `${PARTS[p.id].name.toUpperCase()} BROKEN`;
        // Join the hit's number ("53 · HEAD BROKEN") rather than stacking a second caption.
        const hp = this.lastHitPop[e.side];
        if (hp && hp.age < 0.1 && this.popups.includes(hp)) {
          // A Super keeps its name as the caption; the break goes on a line below.
          if (hp.caption?.startsWith('SUPER')) hp.sub = label;
          else {
            hp.caption = label;
            hp.capColor = '#ff9a3a';
          }
          hp.life = Math.max(hp.life, 1.5);
        } else this.pop(e.side, label, '#ff9a3a', 20, -30, 1.4);
        if (e.cancelled) this.pop(e.side, 'MOVE CANCELLED', '#ff8a7a', 13, 92, 0.9);
        if (e.side === 'player') this.noteLost(c);
        this.checkInterrupt(e.side, c);
        this.shake = 0.35;
        sfx.break();
        break;
      }
      case 'pocket': {
        const fl = c.fighters[e.side];
        e.stored.forEach((s, k) => {
          const from = e.side === 'player' ? center(this.reelRect(e.side, Math.floor(s.from / 3), s.from % 3)) : this.headPos('enemy');
          const slot = this.slotRect(e.side, s.to, fl.pocketSize);
          const to = center(slot);
          this.hidden.set(s.tile, f.tileFlySec + k * 0.04);
          this.slotX.set(`${e.side}:${s.id}`, slot.x);
          this.flies.push({ id: s.id, x0: from.x, y0: from.y, x1: to.x, y1: to.y, age: -k * 0.04, dur: f.tileFlySec, drop: false, w: tw, h: tw, arc: -40 });
        });
        for (const slot of e.side === 'player' ? e.discarded : []) {
          const r = this.reelRect(e.side, Math.floor(slot / 3), slot % 3);
          const t = reelWindow(fl, Math.floor(slot / 3) as ReelIndex)[slot % 3];
          this.flies.push({ id: t.id, x0: r.x + r.w / 2, y0: r.y + r.h / 2, x1: r.x + r.w / 2 + (Math.random() - 0.5) * 60, y1: r.y + 160, age: 0, dur: 0.5, drop: true, w: tw, h: tw, arc: -30 });
        }
        if (e.side === 'player') sfx.pocket();
        this.pop(e.side, `POCKET +${e.stored.length}`, '#ffe08a', 14, -34, tune.feel.popupSec * 0.7);
        break;
      }
      case 'burn': {
        const fl = c.fighters[e.side];
        for (const slot of e.from) {
          const r = center(this.slotRect(e.side, slot, fl.pocketSize));
          this.sparkBurst(r.x, r.y, 14, ['#ff6a2a', '#ffd24a', '#fff2c2', tileColor(e.id)], 150, 3.5);
        }
        if (e.side === 'player') sfx.burn();
        break;
      }
      case 'lost':
        this.pop(e.side, 'ROLL LOST', '#ff8a7a', 14, -34, tune.feel.popupSec * 0.8);
        if (e.side === 'player') {
          this.missedFlash = 0.9;
          sfx.lost();
        }
        break;
      case 'end':
        if (e.winner === 'player') sfx.win();
        else sfx.lose();
        break;
    }
  }

  payout(amount: number) {
    for (let i = 0; i < Math.min(24, 6 + amount / 5); i++) {
      this.sparks.push({ x: 195 + (Math.random() - 0.5) * 60, y: 330, vx: (Math.random() - 0.5) * 260, vy: -200 - Math.random() * 200, age: 0, life: 0.9 + Math.random() * 0.4, color: '#ffd24a', size: 5 });
      sfx.coin(i % 6);
    }
  }

  update(dt: number, run: Run) {
    this.time += dt;
    this.frameDt = dt;
    for (const [k, v] of this.hidden) v - dt <= 0 ? this.hidden.delete(k) : this.hidden.set(k, v - dt);
    for (const p of this.popups) p.age += dt;
    this.popups = this.popups.filter((p) => p.age < p.life);
    for (const fl of this.flies) fl.age += dt;
    this.flies = this.flies.filter((fl) => fl.age < fl.dur);
    for (const s of this.sparks) {
      s.age += dt;
      s.vy += 520 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }
    this.sparks = this.sparks.filter((s) => s.age < s.life);
    for (const side of ['player', 'enemy'] as const) {

      for (const r of REELS) this.landAge[side][r] += dt;
    }
    for (const k of Object.keys(this.press)) this.press[k] = Math.max(0, this.press[k] - dt);
    this.missedFlash = Math.max(0, this.missedFlash - dt);
    this.superFlash = Math.max(0, this.superFlash - dt);
    this.superStamp = Math.max(0, this.superStamp - dt);
    this.shake = Math.max(0, this.shake - dt);
    this.yieldArmed = Math.max(0, this.yieldArmed - dt);
    this.newRunArmed = Math.max(0, this.newRunArmed - dt);
    if (this.lostFlash) this.lostFlash = this.lostFlash.t - dt > 0 ? { ...this.lostFlash, t: this.lostFlash.t - dt } : null;
    if (this.forecastNote) this.forecastNote = this.forecastNote.t - dt > 0 ? { ...this.forecastNote, t: this.forecastNote.t - dt } : null;
    const c = run.combat;
    this.plan = run.screen === 'fight' && c ? actionPlan(c) : null;
    if (run.screen === 'fight' && c) {
      const f = c.fighters.player;
      this.prevCounts.clear();
      for (const g of pocketGroups(f)) this.prevCounts.set(g.id, g.count);
      this.trackForecast(c);
      if (f.spinLeft > 0) {
        const el = f.spinTotal - f.spinLeft;
        for (const r of REELS) {
          if (el >= reelLandTime(f, r)) continue;
          const row = Math.floor(el * tune.feel.reelScrollSpeed);
          if (row !== this.lastTickRow[r]) {
            this.lastTickRow[r] = row;
            if (r === 0) sfx.tick(1);
          }
        }
      }
    }
  }

  /** Explain a forecast that changes while the player is deciding (foe shielded, tile lost, part broken). */
  private trackForecast(c: Combat) {
    const plan = this.plan;
    if (!plan) {
      this.lastForecast = null;
      return;
    }
    const ex = plan.execute;
    const key = ex ? `${ex.hit.toHp}|${ex.hit.toShield}|${ex.breaks}|${ex.isSuper}|${ex.zone}` : plan.miss ?? '';
    const foe = c.fighters.enemy;
    const now = { key, foeShield: foe.shield, foeBroken: foe.parts.filter((p) => p.broken).length, pocket: c.fighters.player.pocket.length };
    const was = this.lastForecast;
    this.lastForecast = now;
    if (!was || was.key === key) return;
    const reason = now.foeBroken > was.foeBroken ? 'Part broken' : now.foeShield > was.foeShield ? 'Foe shielded' : now.pocket < was.pocket ? 'Tile lost' : now.foeShield < was.foeShield ? 'Foe shield down' : '';
    this.forecastNote = { text: reason ? `${reason} · forecast updated` : 'Forecast updated', t: 2 };
  }

  // ------------------------------------------------------------ drawing

  draw(run: Run) {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const shake = this.reduced ? 0 : this.shake;
    const sx = shake > 0 ? (Math.random() - 0.5) * 8 * shake : 0;
    const sy = shake > 0 ? (Math.random() - 0.5) * 8 * shake : 0;
    g.setTransform(this.pxPerLogical, 0, 0, this.pxPerLogical, sx * this.pxPerLogical, sy * this.pxPerLogical);
    g.textBaseline = 'middle';
    const panels = !this.title;
    for (const b of this.backs) b.visible = panels;
    this.dim.visible = this.logOpen;
    this.whole.visible = this.logOpen;
    for (const b of this.bands) b.visible = !this.logOpen;
    if (this.title) {
      this.drawTitle();
      this.finishFrame();
      return;
    }
    // Panel backgrounds are full-width quads behind the HUD (see resize).

    if (this.logOpen && run.combat) this.drawLog(run.combat);
    else if (this.viewerOpen) this.drawViewer(run);
    else {
      switch (run.screen) {
        case 'select': this.drawSelect(run); break;
        case 'prefight': this.drawPrefight(run); break;
        case 'fight': if (run.combat) this.drawFight(run.combat); break;
        case 'result': this.drawResult(run); break;
        case 'loot': this.drawLoot(run); break;
        case 'levelup': this.drawLevelUp(run); break;
        case 'gameover': this.drawGameOver(run); break;
      }
    }
    if (this.logAvailable(run) && !this.logOpen) {
      this.button(L.parts, 'parts', 'rgba(255,255,255,0.12)', false);
      this.text('Battle log', L.parts.x + L.parts.w / 2, L.parts.y + L.parts.h / 2 + 1, 13, '#fff', 'center', '800');
    }
    if (this.viewerAvailable(run)) {
      this.button(L.parts, 'parts', this.viewerOpen ? '#ffe08a' : 'rgba(255,255,255,0.12)', false);
      this.text(this.viewerOpen ? 'Close' : 'Parts', L.parts.x + L.parts.w / 2, L.parts.y + L.parts.h / 2 + 1, 14, this.viewerOpen ? '#1a1424' : '#fff', 'center', '800');
    }
    this.drawFlies();
    this.drawSparks();
    this.drawPopups();
    if (this.superFlash > 0 && !this.reduced) {
      g.fillStyle = `rgba(255,246,210,${(this.superFlash / 0.35) * 0.55})`;
      g.fillRect(-10, -10, WIDTH + 20, HEIGHT + 20);
    }
    this.texture.needsUpdate = true;
  }

  /** Title overlay: the 3D title scene carries the art, this adds the prompts. */
  private drawTitle() {
    const t = this.title!;
    const pulse = 0.6 + 0.4 * Math.sin(this.time * 4);
    const g = this.g;
    g.globalAlpha = pulse;
    this.outlined(t.hasSave ? 'TAP TO CONTINUE' : 'TAP TO START', 195, 700, 26, '#ffe08a', 1 + 0.04 * Math.sin(this.time * 4));
    g.globalAlpha = 1;
    if (t.hasSave) {
      this.text(`${t.name}  ·  Floor ${t.floor}  ·  ${t.gold} gold`, 195, 734, 12, '#cfc7d9', 'center', '700');
      const r = Hud.NEW_RUN;
      this.button(r, 'newrun', this.newRunArmed > 0 ? '#e2574c' : 'rgba(255,255,255,0.12)', false);
      this.text(this.newRunArmed > 0 ? 'Tap again: lose save' : 'New run', r.x + r.w / 2, r.y + r.h / 2 + 1, 14, '#fff', 'center', '800');
    }
    if (t.best) this.text(`Best streak ${t.best}`, 195, 830, 11, '#a89fbc', 'center', '700');
    // Build label, so this version and Prep are told apart at a glance.
    this.rr({ x: 120, y: 664, w: 150, h: 18 }, 9, 'rgba(14,11,22,0.7)', 'rgba(255,224,138,0.5)', 1);
    this.text('CHIMERAS! · real-time', 195, 673, 10, '#ffe08a', 'center', '800');
    if (fullscreenSupported()) {
      const r = Hud.FULLSCREEN;
      this.button(r, 'fullscreen', 'rgba(255,255,255,0.12)', false);
      this.text(isFullscreen() ? 'Exit fullscreen' : 'Fullscreen', r.x + r.w / 2, r.y + r.h / 2 + 1, 13, '#fff', 'center', '800');
    }
    const mr = Hud.MOTION;
    this.button(mr, 'motion', this.reduced ? 'rgba(120,230,255,0.3)' : 'rgba(255,255,255,0.12)', false);
    this.text(this.reduced ? 'Motion: reduced' : 'Motion: full', mr.x + mr.w / 2, mr.y + mr.h / 2 + 1, 13, '#fff', 'center', '800');
  }

  private finishFrame() {
    const g = this.g;
    this.texture.needsUpdate = true;
  }

  private text(s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', weight = '600') {
    const g = this.g;
    g.font = `${weight} ${size}px ${FONT}`;
    g.textAlign = align;
    g.fillStyle = color;
    g.fillText(s, x, y);
  }

  private outlined(s: string, x: number, y: number, size: number, color: string, scale = 1) {
    const g = this.g;
    g.save();
    g.translate(x, y);
    g.scale(scale, scale);
    g.font = `900 ${size}px ${DISPLAY}`;
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.lineWidth = Math.max(3, size / 6);
    g.strokeStyle = 'rgba(20,10,30,0.85)';
    g.strokeText(s, 0, 0);
    g.fillStyle = color;
    g.fillText(s, 0, 0);
    g.restore();
  }

  private rr(r: Rect, radius: number, fill: string | CanvasGradient, stroke?: string, lw = 2) {
    const g = this.g;
    g.beginPath();
    g.roundRect(r.x, r.y, r.w, r.h, radius);
    g.fillStyle = fill;
    g.fill();
    if (stroke) {
      g.lineWidth = lw;
      g.strokeStyle = stroke;
      g.stroke();
    }
  }

  /** A chunky slot tile: colour = category, icon, optional label, rarity border. */
  /** A jagged crack across a rect centred on the origin (weak spots, broken parts). */
  private crack(rr: Rect, color: string, width: number) {
    const g = this.g;
    g.save();
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineJoin = 'round';
    g.beginPath();
    const pts = [[-0.5, -0.38], [-0.18, -0.08], [-0.3, 0.12], [0.05, 0.02], [0.14, 0.3], [0.32, 0.12], [0.5, 0.4]];
    pts.forEach(([px, py], i) => (i ? g.lineTo(px * rr.w, py * rr.h) : g.moveTo(px * rr.w, py * rr.h)));
    g.stroke();
    g.restore();
  }

  private tile(r: Rect, id: TileId, o: { dim?: boolean; label?: boolean; broken?: boolean; scale?: number; alpha?: number; glow?: string; badge?: string; weak?: boolean; dup?: number }) {
    const g = this.g;
    g.save();
    g.globalAlpha = o.alpha ?? 1;
    const s = o.scale ?? 1;
    g.translate(r.x + r.w / 2, r.y + r.h / 2);
    g.scale(s, s);
    const rr = { x: -r.w / 2, y: -r.h / 2, w: r.w, h: r.h };
    const rad = Math.min(8, r.h / 4);
    this.rr(rr, rad, o.broken ? TILE_COL.broken : tileColor(id));
    if (!o.broken && id !== 'blank') {
      const grad = g.createLinearGradient(0, rr.y, 0, rr.y + rr.h);
      grad.addColorStop(0, 'rgba(255,255,255,0.3)');
      grad.addColorStop(0.45, 'rgba(255,255,255,0.03)');
      grad.addColorStop(1, 'rgba(0,0,0,0.25)');
      this.rr(rr, rad, grad);
      const rc = RARITY_COL[tileRarity(id)];
      if (rc) this.rr(rr, rad, 'rgba(0,0,0,0)', rc, 2);
    }
    if (o.glow) this.rr({ x: rr.x - 2, y: rr.y - 2, w: rr.w + 4, h: rr.h + 4 }, rad + 2, 'rgba(0,0,0,0)', o.glow, 2.5);
    const col = o.dim ? 'rgba(255,255,255,0.55)' : '#ffffff';
    if (o.broken) {
      // Broken part: grey tile with its icon faint under a crack.
      if (id !== 'blank') drawIcon(g, id, 0, 0, Math.min(r.w, r.h) * 0.6, 'rgba(255,255,255,0.14)');
      this.crack(rr, 'rgba(210,205,220,0.55)', 2.5);
    } else if (o.label && id !== 'blank') {
      drawIcon(g, id, -r.w * 0.22, 0, r.h * 0.62, col);
      this.text(tileLabel(id), r.w * 0.12, 1, Math.min(13, r.h * 0.3), col, 'center', '800');
    } else drawIcon(g, id, 0, 0, Math.min(r.w, r.h) * 0.72, col);
    // Target on the enemy weak spot: a gold reticle (an opportunity, not a cross-out).
    if (o.weak && !o.broken) {
      this.rr(rr, rad, 'rgba(0,0,0,0)', '#ffd84a', 2.5);
      const cx = o.label ? -r.w * 0.22 : 0;
      this.reticle(cx, 0, Math.min(r.w, r.h) * 0.42, 'rgba(255,216,74,0.95)');
      if (o.label) {
        this.rr({ x: rr.x + rr.w - 34, y: rr.y + 2, w: 32, h: 13 }, 5, '#ffd84a');
        this.text('WEAK', rr.x + rr.w - 18, rr.y + 9, 9, '#3c1400', 'center', '900');
      }
    }
    if (o.badge) {
      this.rr({ x: rr.x + rr.w - 22, y: rr.y + rr.h - 12, w: 24, h: 13 }, 4, 'rgba(10,8,18,0.85)');
      this.text(o.badge, rr.x + rr.w - 10, rr.y + rr.h - 5, 9, '#ffe08a', 'center', '800');
    }
    // Duplicate of a held pocket tile: "x2" (or x3) in the top-right corner.
    if (o.dup && !o.broken) {
      this.rr({ x: rr.x + rr.w - 24, y: rr.y + 2, w: 22, h: 13 }, 5, '#ffe24a');
      this.text(`x${o.dup}`, rr.x + rr.w - 13, rr.y + 9, 9, '#1a1424', 'center', '900');
    }
    g.restore();
  }

  /** Text with fixed-width digit cells (tabular numerals), so changing numbers do not jitter. */
  private tab(s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', weight = '800') {
    const g = this.g;
    g.font = `${weight} ${size}px ${FONT}`;
    const cell = g.measureText('0').width;
    const chars = [...s];
    const widths = chars.map((ch) => (ch >= '0' && ch <= '9' ? cell : g.measureText(ch).width));
    const total = widths.reduce((a, b) => a + b, 0);
    let cx = align === 'center' ? x - total / 2 : align === 'right' ? x - total : x;
    g.fillStyle = color;
    g.textAlign = 'center';
    chars.forEach((ch, i) => {
      g.fillText(ch, cx + widths[i] / 2, y);
      cx += widths[i];
    });
    return total;
  }

  /** Text shrunk (not below `min`) to fit `maxW`. */
  private fit(s: string, x: number, y: number, size: number, min: number, maxW: number, color: string, align: CanvasTextAlign = 'center', weight = '800') {
    const g = this.g;
    let sz = size;
    for (; sz > min; sz -= 0.5) {
      g.font = `${weight} ${sz}px ${FONT}`;
      if (g.measureText(s).width <= maxW) break;
    }
    this.text(s, x, y, sz, color, align, weight);
  }

  /** Name, HP (and shield) and the charge bar. The charge bar fills while the next spin charges. */
  private bars(f: Fighter, y: number, cdY: number, side: Side) {
    const player = side === 'player';
    const barH = player ? 12 : 10;
    const hpFrac = f.hp / f.maxHp;
    this.text(f.name, 16, y - 12, 14, '#f4efe6', 'left', '800');
    if (isFlying(f)) {
      this.g.font = `800 14px ${FONT}`;
      const w = this.g.measureText(f.name).width;
      this.rr({ x: 22 + w, y: y - 20, w: 50, h: 16 }, 8, 'rgba(159,227,255,0.18)', '#9fe3ff', 1);
      this.text('FLYING', 47 + w, y - 11.5, 10, '#bfefff', 'center', '900');
    }
    const hpW = this.tab(`${f.hp}/${f.maxHp}`, 374, y - 12, 14, hpFrac > 0.35 ? '#f4efe6' : '#ff8a7a', 'right', '800');
    if (f.shield > 0) this.tab(`+${f.shield} shield`, 374 - hpW - 8, y - 12, 13, '#9fe3ff', 'right', '800');
    this.rr({ x: 16, y, w: 358, h: barH }, barH / 2, '#2d2738');
    if (hpFrac > 0) this.rr({ x: 16, y, w: 358 * hpFrac, h: barH }, barH / 2, hpFrac > 0.35 ? '#5fd08b' : '#e2574c');
    if (f.shield > 0) {
      const w = Math.min(358, (358 * f.shield) / f.maxHp);
      this.rr({ x: 16, y: y - 2, w, h: barH + 4 }, barH / 2 + 1, 'rgba(159,227,255,0.45)', '#bfefff', 1.5);
    }
    const frac = f.spinLeft > 0 ? 1 : 1 - Math.max(0, f.cooldown) / tune.timing.baseCooldownSec;
    const cdH = player ? 6 : 4;
    this.rr({ x: 16, y: cdY, w: 358, h: cdH }, cdH / 2, '#231e2d');
    this.rr({ x: 16, y: cdY, w: Math.max(4, 358 * Math.min(1, frac)), h: cdH }, cdH / 2, f.landed ? '#8a7a4a' : '#e8c15a');
  }

  /** The 3x3 reel window: blurred scroll while spinning, overshoot on landing. */
  private drawReels(f: Fighter, side: Side, foe: Fighter) {
    const g = this.g;
    const P = side === 'player' ? L.player : L.enemy;
    const big = side === 'player';
    const h = P.tileH + P.gap;
    const el = f.spinTotal - f.spinLeft;
    const w = weakspot(foe);
    const weakTile = w >= 0 && foe.parts[w].zone ? `t_${foe.parts[w].zone}` : '';
    for (const reel of REELS) {
      const x = P.reelX[reel];
      const spinning = f.spinLeft > 0 && el < reelLandTime(f, reel);
      const teasing = spinning && f.tease && reel === 0 && el > reelLandTime(f, 2);
      g.save();
      g.beginPath();
      g.rect(x - 3, P.reelY - 3, P.tileW + 6, h * 3 + 4);
      g.clip();
      this.rr({ x: x - 3, y: P.reelY - 3, w: P.tileW + 6, h: h * 3 + 4 }, 6, 'rgba(0,0,0,0.35)');
      if (big) this.rr({ x: x - 3, y: P.reelY - 3, w: P.tileW + 6, h: h * 3 + 4 }, 6, COLUMN_TINT[reel]);
      const strip = f.strips[reel];
      const n = strip.length;
      if (spinning) {
        const speed = teasing ? tune.feel.reelScrollSpeed * 0.35 : tune.feel.reelScrollSpeed;
        const scroll = el * speed;
        const base = Math.floor(scroll);
        const frac = scroll - base;
        for (let row = -1; row < 3; row++) {
          const t = strip[(((f.reelPos[reel] - base + row) % n) + n) % n];
          this.tile({ x, y: P.reelY + (row + frac) * h - 3, w: P.tileW, h: P.tileH + 6 }, t.id, { dim: true, label: big, broken: t.broken, alpha: teasing ? 0.95 : 0.7 });
        }
        g.fillStyle = 'rgba(255,255,255,0.08)';
        for (let i = 0; i < 3; i++) g.fillRect(x + 8 + i * (P.tileW / 3), P.reelY, 2, h * 3);
      } else {
        const age = this.landAge[side][reel];
        const t = Math.min(1, age / tune.feel.reelLandSec);
        const bounce = age < tune.feel.reelLandSec ? Math.sin(t * Math.PI) * (1 - t) * tune.feel.reelOvershoot * h : 0;
        reelWindow(f, reel).forEach((st, row) => {
          const pop = row === 1 && age < 0.25 ? 1 + 0.15 * Math.sin((age / 0.25) * Math.PI) : 1;
          // Duplicates of held pocket tiles glow and show their stack size if kept.
          const held = big && f.landed && st.id !== 'blank' && !st.broken ? pocketCount(f, st.id) : 0;
          const dup = held ? Math.min(f.stackCap, held + 1) : 0;
          const glow = dup ? `rgba(255,226,74,${0.65 + 0.35 * Math.sin(this.time * 9)})` : undefined;
          // The middle row is the hero; the side rows are context (dimmed).
          this.tile({ x, y: P.reelY + row * h + bounce, w: P.tileW, h: P.tileH }, st.id, {
            dim: row !== 1, alpha: row !== 1 && big ? 0.5 : 1, label: big, broken: st.broken, scale: pop, glow,
            weak: reel === 1 && st.id === weakTile, dup: row === 1 ? dup : 0,
          });
        });
      }
      const grad = g.createLinearGradient(0, P.reelY - 3, 0, P.reelY + h * 3);
      grad.addColorStop(0, 'rgba(10,8,18,0.7)');
      grad.addColorStop(0.22, 'rgba(10,8,18,0)');
      grad.addColorStop(0.78, 'rgba(10,8,18,0)');
      grad.addColorStop(1, 'rgba(10,8,18,0.7)');
      g.fillStyle = grad;
      g.fillRect(x - 3, P.reelY - 3, P.tileW + 6, h * 3 + 4);
      g.restore();
      if (teasing) {
        const pulse = 0.5 + 0.5 * Math.sin(this.time * 30);
        this.rr({ x: x - 4, y: P.reelY - 4, w: P.tileW + 8, h: h * 3 + 6 }, 8, 'rgba(0,0,0,0)', `rgba(255,${180 + pulse * 70},60,1)`, 3);
        if (big) this.outlined('!!!', x + P.tileW / 2, P.reelY + h * 1.5, 22, '#ffe24a', 1 + pulse * 0.2);
      }
    }
    // The active middle row: a bright frame, so the line reads first.
    const lineY = P.reelY + h - 1;
    const glow = f.landed ? 0.7 + 0.3 * Math.sin(this.time * 8) : 0.4;
    g.lineWidth = big ? 3 : 2;
    g.strokeStyle = `rgba(255,224,138,${glow})`;
    g.beginPath();
    g.roundRect(P.reelX[0] - 6, lineY - 4, P.reelX[2] + P.tileW - P.reelX[0] + 12, P.tileH + 9, 9);
    g.stroke();
    if (big) {
      for (const [i, name] of ['WHAT', 'WHERE', 'HOW'].entries()) this.text(name, P.reelX[i] + P.tileW / 2, P.reelY - 9, 10, COLUMN_HEAD[i], 'center', '900');
    }
  }

  /** The enemy's biggest charged move stack (a super in the making) and the part it came from. */
  private threat(c: Combat): { id: TileId; count: number; part: number; text: string } | null {
    const e = c.fighters.enemy;
    if (e.stackCap < 3) return null;
    const g = pocketGroups(e).filter((x) => isMove(x.id) && x.count >= 2).sort((a, b) => b.count - a.count)[0];
    if (!g) return null;
    const from = new Map<number, number>();
    for (const t of e.pocket) if (t.id === g.id && t.part !== undefined) from.set(t.part, (from.get(t.part) ?? 0) + 1);
    const part = [...from.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? -1;
    const name = MOVES[g.id as MoveId].label.toUpperCase();
    return { id: g.id, count: g.count, part, text: g.count >= 3 ? `SUPER ${name} READY` : `SUPER ${name} ${Math.min(3, g.count)}/3` };
  }

  /** A hit knocked tiles out of the threat stack: celebrate the interruption. */
  private checkInterrupt(side: Side, c: Combat) {
    const t = this.lastThreat;
    if (side !== 'enemy' || !t) return;
    if (pocketCount(c.fighters.enemy, t.id) >= t.count) return;
    this.lastThreat = null;
    const p = this.pop('enemy', 'INTERRUPTED!', '#78e6ff', 28, -46, 1.6);
    p.caption = 'SUPER STOPPED';
    p.capColor = '#78e6ff';
    const hp = this.headPos('enemy');
    this.sparkBurst(hp.x, Math.max(POP_TOP, hp.y), 30, ['#78e6ff', '#ffffff', '#ffe24a'], 280, 4);
    this.superFlash = Math.max(this.superFlash, 0.2);
    sfx.super();
  }

  /** The enemy band's last line: one immediate threat with how to stop it, else the weak spot. */
  private drawThreat(c: Combat, plan: ActionPlan | null) {
    const t = this.threat(c);
    this.lastThreat = t ? { id: t.id, count: t.count } : null;
    const e = c.fighters.enemy;
    const y = 82;
    if (!t) {
      const w = weakspot(e);
      if (w >= 0) {
        this.reticle(22, y, 6, '#ffd84a');
        this.text(`Weak spot: ${PARTS[e.parts[w].id].name}`, 34, y + 0.5, 12, '#ffd84a', 'left', '800');
      }
      this.text(`Armour: ${e.armour}`, 374, y + 0.5, 12, '#cfc7d9', 'right', '700');
      return;
    }
    const part = t.part >= 0 ? e.parts[t.part] : null;
    const breakable = !!part && !!part.zone && !part.broken;
    const now = breakable && !!plan?.execute && plan.execute.hit.toHp > 0 && plan.execute.hit.part === t.part;
    const pulse = 0.75 + 0.25 * Math.sin(this.time * 8);
    this.rr({ x: 12, y: y - 10, w: 366, h: 20 }, 10, `rgba(226,87,76,${0.28 * pulse})`, '#ff6a5a', 1.5);
    this.fit(`DANGER · ${t.text}`, 22, y + 0.5, 12.5, 10, 190, '#ffd0c8', 'left', '900');
    const hint = now ? 'EXECUTE NOW TO STOP IT' : breakable ? `Hit its ${PARTS[part!.id].name} to stop it` : 'Shield up!';
    this.fit(hint, 370, y + 0.5, 12.5, 10, 160, now ? '#ffe24a' : '#ffffff', 'right', '900');
  }

  /** A target reticle (weak spots): ring plus four ticks, never a cross-out. */
  private reticle(x: number, y: number, r: number, color: string) {
    const g = this.g;
    g.save();
    g.strokeStyle = color;
    g.lineWidth = Math.max(1.5, r / 4);
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      g.moveTo(x + dx * r * 0.55, y + dy * r * 0.55);
      g.lineTo(x + dx * r * 1.45, y + dy * r * 1.45);
    }
    g.stroke();
    g.restore();
  }

  /** Stack segments under a pocket tile: solid = stored, gold = incoming if you Pocket, outline = missing. */
  private segments(x: number, y: number, w: number, cap: number, stored: number, incoming: number, armed: boolean) {
    const gap = 3;
    const sw = (w - gap * (cap - 1)) / cap;
    for (let i = 0; i < cap; i++) {
      const r = { x: x + i * (sw + gap), y, w: sw, h: 6 };
      if (i < stored) this.rr(r, 3, armed ? '#ffd24a' : '#f4efe6', armed ? '#fff3b0' : undefined, 1);
      else if (i < stored + incoming) this.rr(r, 3, `rgba(255,210,74,${0.45 + 0.35 * Math.sin(this.time * 10)})`, '#ffd24a', 1.5);
      else this.rr(r, 3, 'rgba(255,255,255,0.04)', 'rgba(255,255,255,0.45)', 1);
    }
  }

  /** A charge bolt: marks an armed Super stack. */
  private bolt(x: number, y: number, s: number) {
    const g = this.g;
    this.rr({ x: x - s, y: y - s, w: s * 2, h: s * 2 }, s, '#ffd24a', '#fff3b0', 1.5);
    g.fillStyle = '#5a1a00';
    g.beginPath();
    g.moveTo(x + s * 0.15, y - s * 0.75);
    g.lineTo(x - s * 0.45, y + s * 0.1);
    g.lineTo(x - s * 0.02, y + s * 0.1);
    g.lineTo(x - s * 0.2, y + s * 0.75);
    g.lineTo(x + s * 0.45, y - s * 0.15);
    g.lineTo(x + s * 0.02, y - s * 0.15);
    g.closePath();
    g.fill();
  }

  private drawPocket(c: Combat, f: Fighter, side: Side, aimPart = -1) {
    const player = side === 'player';
    const m = f.landed ? executeMatches(f) : null;
    const groups = pocketGroups(f);
    const n = f.pocketSize;
    const cap = f.stackCap;
    const plan = player ? this.plan : null;
    // Tiles Pocket would store right now (shown as gold incoming segments while deciding).
    const incoming = new Map<TileId, number>();
    if (plan) for (const t of planPocket(f).store) incoming.set(t.id, (incoming.get(t.id) ?? 0) + 1);
    if (player) for (let i = 0; i < n; i++) this.rr(this.slotRect(side, i, n), 7, 'rgba(255,255,255,0.05)', 'rgba(255,255,255,0.13)', 1);
    const superMove = plan?.execute?.isSuper ? plan.execute.move : null;
    groups.forEach((g, i) => {
      const slot = this.slotRect(side, i, n);
      // Stacks ease towards their sorted slot, so re-ordering reads as a slide.
      const key = `${side}:${g.id}`;
      const x0 = this.slotX.get(key) ?? slot.x;
      const x = x0 + (slot.x - x0) * Math.min(1, this.frameDt * 14);
      this.slotX.set(key, x);
      const tiles = f.pocket.filter((t) => t.id === g.id);
      const shown = tiles.filter((t) => !this.hidden.has(t)).length;
      if (shown <= 0) return;
      const armed = isMove(g.id) && cap >= 3 && shown >= 3;
      if (!player) {
        // Compact enemy strip: chip, count, segments.
        this.tile({ x, y: slot.y, w: slot.w, h: slot.h }, g.id, { glow: armed ? 'rgba(255,106,90,0.95)' : undefined });
        this.tab(`x${shown}`, x + slot.w + 3, slot.y + 7, 11, armed ? '#ff8a7a' : '#f4efe6', 'left', '900');
        this.segments(x + slot.w + 3, slot.y + 15, 19, Math.min(3, cap), Math.min(cap, shown), 0, false);
        const risk = aimPart >= 0 ? tiles.filter((t) => t.part === aimPart).length : 0;
        if (risk) {
          const pulse = 0.6 + 0.4 * Math.sin(this.time * 12);
          this.rr({ x: x - 2, y: slot.y - 2, w: slot.w + 4, h: slot.h + 4 }, 5, 'rgba(0,0,0,0)', `rgba(120,230,255,${pulse})`, 2);
        }
        return;
      }
      const match = m && (g.id === m.move || g.id === m.target || g.id === m.mut);
      const wob = match ? Math.sin(this.time * 14 + i) * 1.5 : 0;
      let badge: string | undefined;
      if (f.landed) {
        const b = previewBurn(c, 'player', g.id);
        if (b) badge = String(b.damage);
      }
      const linked = superMove === g.id;
      const glow = linked || armed ? `rgba(255,226,74,${0.7 + 0.3 * Math.sin(this.time * 10)})` : match ? `rgba(255,224,138,${0.6 + 0.4 * Math.sin(this.time * 10)})` : undefined;
      this.tile({ x, y: slot.y + wob, w: slot.w, h: slot.h }, g.id, { scale: linked ? 1.1 : match ? 1.06 : 1, glow, badge });
      if (armed) this.bolt(x + slot.w - 6, slot.y + 4, 8);
      const inc = Math.max(0, Math.min(cap - shown, incoming.get(g.id) ?? 0));
      this.segments(x + 2, slot.y + slot.h + 4, slot.w - 4, cap, Math.min(cap, shown), inc, armed);
      // A lost tile flashes as a red empty segment for a moment.
      if (this.lostFlash && this.lostFlash.move === g.id) {
        const a = Math.min(1, this.lostFlash.t);
        this.rr({ x: x - 2, y: slot.y - 2, w: slot.w + 4, h: slot.h + 14 }, 7, 'rgba(0,0,0,0)', `rgba(255,106,90,${a})`, 2);
      }
    });
    // New stacks Pocket would open: ghost tiles with gold segments.
    if (plan) {
      let k = groups.length;
      for (const [id, count] of incoming) {
        if (groups.some((g) => g.id === id) || k >= n) continue;
        const slot = this.slotRect(side, k++, n);
        // Ghost: what Pocket would add (faint, dashed), not a stored tile.
        this.tile(slot, id, { alpha: 0.25 });
        const g = this.g;
        g.save();
        g.setLineDash([4, 3]);
        this.rr(slot, 7, 'rgba(0,0,0,0)', `rgba(255,210,74,${0.55 + 0.3 * Math.sin(this.time * 10)})`, 1.5);
        g.restore();
        this.text('+', slot.x + slot.w / 2, slot.y + slot.h / 2 + 1, 18, 'rgba(255,226,140,0.9)', 'center', '900');
        this.segments(slot.x + 2, slot.y + slot.h + 4, slot.w - 4, cap, 0, Math.min(cap, count), false);
      }
    }
    // A Super on the line: link its saved tiles to the Execute button.
    if (superMove) {
      const i = groups.findIndex((g) => g.id === superMove);
      if (i >= 0) {
        const s = center(this.slotRect(side, i, n));
        const ex = L.execute;
        const g = this.g;
        g.save();
        g.strokeStyle = `rgba(255,226,74,${0.7 + 0.3 * Math.sin(this.time * 10)})`;
        g.lineWidth = 3;
        g.setLineDash([6, 5]);
        g.lineDashOffset = -this.time * 40;
        g.beginPath();
        g.moveTo(s.x, s.y + 24);
        g.quadraticCurveTo(s.x, L.tabY, ex.x + ex.w / 2, ex.y + 2);
        g.stroke();
        g.restore();
      }
    }
  }

  /** One line over the pocket: how close the Super is, in plain words. */
  private pocketCaption(f: Fighter): { text: string; color: string } {
    const plan = this.plan;
    const name = (m: MoveId) => MOVES[m].label;
    if (this.lostFlash) return { text: `${name(this.lostFlash.move)} lost · ${this.lostFlash.need} needed`, color: '#ff8a7a' };
    if (plan?.execute?.isSuper) return { text: `Super ${name(plan.execute.move)} on the line!`, color: '#ffe24a' };
    const tracks = superTracks(f);
    const armed = tracks.find((t) => t.armed);
    if (armed) return { text: `${name(armed.move)} armed · roll ${name(armed.move)}`, color: '#ffe24a' };
    if (plan?.pocket.charges) return { text: `Pocket to charge ${name(plan.pocket.charges)}`, color: '#ffe24a' };
    const two = tracks.find((t) => t.count === 2);
    if (two) return { text: `Need 1 ${name(two.move)}`, color: '#ffffff' };
    if (f.stackCap < 3) return { text: `Stacks of ${f.stackCap} power up your hits`, color: '#a89fbc' };
    return { text: 'Save 3 of one move for a Super', color: '#a89fbc' };
  }

  /** Bank (display), Auto and Yield: grouped in the status band, away from the thumb's tap path. */
  private drawStatusRow(p: Fighter) {
    const cap = tune.bank.maxRolls;
    const cy = L.auto.y + L.auto.h / 2;
    this.text('BANK', 16, cy + 0.5, 11, '#e8c15a', 'left', '900');
    for (let i = 0; i < cap; i++) {
      const on = i < p.banked;
      const r = { x: 54 + i * 24, y: cy - 9, w: 18, h: 18 };
      if (on) this.rr({ x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 }, 11, `rgba(255,226,74,${0.25 + 0.2 * Math.sin(this.time * 6 + i)})`);
      this.rr(r, 9, on ? '#ffd24a' : 'rgba(255,255,255,0.08)', on ? '#fff3b0' : 'rgba(255,255,255,0.3)', 1.5);
    }
    const bx = 54 + cap * 24 + 2;
    if (this.missedFlash > 0) this.text('Bank full!', bx, cy + 0.5, 12, '#ff8a7a', 'left', '800');
    else if (p.banked) this.text(`${p.banked} ready`, bx, cy + 0.5, 12, '#ffe08a', 'left', '800');
    const a = L.auto;
    const sa = 1 - (this.press.auto ?? 0) * 0.6;
    const ar = { x: a.x + (a.w * (1 - sa)) / 2, y: a.y + 7, w: a.w * sa, h: a.h - 14 };
    this.rr(ar, 10, this.auto ? 'rgba(95,208,139,0.3)' : 'rgba(255,255,255,0.08)', this.auto ? '#5fd08b' : 'rgba(255,255,255,0.3)', 1.5);
    this.text(this.auto ? 'AUTO ON' : 'AUTO OFF', a.x + a.w / 2, cy + 0.5, 13, this.auto ? '#b6ffd9' : 'rgba(255,255,255,0.7)', 'center', '900');
    const y = L.yield;
    this.rr({ x: y.x, y: y.y + 7, w: y.w, h: y.h - 14 }, 10, this.yieldArmed > 0 ? '#e2574c' : 'rgba(255,255,255,0.08)', 'rgba(255,255,255,0.3)', 1.5);
    this.text(this.yieldArmed > 0 ? 'SURE?' : 'Yield', y.x + y.w / 2, cy + 0.5, 13, '#fff', 'center', '800');
  }

  /** First fight only: where Auto acts and how to take over. Drawn over the pocket; never takes input. */
  private drawHint() {
    if (this.hintDone || !this.auto) return;
    const r = { x: 16, y: 662, w: 358, h: 60 };
    this.rr(r, 12, 'rgba(14,11,22,0.94)', '#ffe08a', 2);
    this.text('Auto plays each roll for you.', 195, r.y + 19, 14, '#ffe08a', 'center', '900');
    this.text('Tap Execute or Pocket to take over.', 195, r.y + 41, 14, '#ffffff', 'center', '800');
    const g = this.g;
    g.fillStyle = '#ffe08a';
    g.beginPath();
    g.moveTo(186, r.y + r.h);
    g.lineTo(204, r.y + r.h);
    g.lineTo(195, r.y + r.h + 9);
    g.fill();
  }

  private drawFight(c: Combat, frozen = false) {
    const e = c.fighters.enemy;
    const p = c.fighters.player;
    const plan = frozen ? null : this.plan;
    this.bars(e, L.enemy.hpY, L.enemy.cdY, 'enemy');
    this.drawPocket(c, e, 'enemy', plan?.execute ? plan.execute.hit.part : -1);
    if (!frozen) this.drawThreat(c, plan);
    this.bars(p, L.player.hpY, L.player.cdY, 'player');
    if (!frozen) this.drawStatusRow(p);
    this.drawReels(p, 'player', e);
    const cap = this.pocketCaption(p);
    const note = plan && this.forecastNote ? this.forecastNote.text : null;
    this.fit(cap.text, 16, L.player.pocketY - 11, 14, 11, note ? 190 : 230, cap.color, 'left', '900');
    if (note) {
      this.fit(note, 374, L.player.pocketY - 11, 12, 10, 160, '#78e6ff', 'right', '800');
    } else if (p.landed && p.pocket.length) this.text('tap stack = burn', 374, L.player.pocketY - 11, 12, '#e8c15a', 'right', '700');
    this.drawPocket(c, p, 'player');
    if (!frozen && c.winner) {
      // Finisher: let the KO read; any tap skips to the result.
      this.outlined(c.winner === 'player' ? 'K.O.!' : 'DOWN!', 195, L.execute.y + 22, 26, c.winner === 'player' ? '#ffe08a' : '#ff8a7a');
      this.text('Tap to continue', 195, L.execute.y + 54, 14, '#cfc7d9', 'center', '800');
    } else if (!frozen) {
      this.drawButtons(c, p);
      this.drawHint();
    }
    if (this.superStamp > 0) {
      const t = 1 - this.superStamp / 1.2;
      const s = t < 0.15 ? easeOutBack(t / 0.15) * 1.2 : 1.2 - (t - 0.15) * 0.25;
      this.g.globalAlpha = Math.min(1, this.superStamp * 3);
      this.outlined(`SUPER ${this.superStampName} READY!`, 195, POP_BOTTOM - 8, 24, '#ffe24a', s);
      this.g.globalAlpha = 1;
    }
  }

  private button(r: Rect, key: string, fill: string, live: boolean) {
    const g = this.g;
    const s = 1 - (this.press[key] ?? 0) * 0.6;
    g.save();
    g.translate(r.x + r.w / 2, r.y + r.h / 2);
    g.scale(s, s);
    const rr = { x: -r.w / 2, y: -r.h / 2, w: r.w, h: r.h };
    const rad = Math.min(16, r.h / 3);
    this.rr({ ...rr, y: rr.y + 4 }, rad, 'rgba(0,0,0,0.4)');
    this.rr(rr, rad, fill);
    if (live) {
      const grad = g.createLinearGradient(0, rr.y, 0, rr.y + rr.h);
      grad.addColorStop(0, 'rgba(255,255,255,0.3)');
      grad.addColorStop(0.5, 'rgba(255,255,255,0)');
      this.rr(rr, rad, grad);
      const sweep = ((this.time * 0.8) % 1.6) - 0.3;
      g.save();
      g.beginPath();
      g.roundRect(rr.x, rr.y, rr.w, rr.h, rad);
      g.clip();
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.beginPath();
      const gx = rr.x + sweep * rr.w;
      g.moveTo(gx, rr.y); g.lineTo(gx + 30, rr.y); g.lineTo(gx + 10, rr.y + rr.h); g.lineTo(gx - 20, rr.y + rr.h);
      g.fill();
      g.restore();
    }
    g.restore();
  }

  /** Execute's outcome line: HP lost first, then blocked, then a guaranteed break. */
  private executeOutcome(c: Combat, plan: ActionPlan): string {
    const ex = plan.execute;
    if (!ex) return plan.miss === 'whiff' ? 'No attack this roll' : 'Nothing to hit';
    const bits: string[] = [];
    if (ex.hit.toHp >= c.fighters.enemy.hp) bits.push('LETHAL');
    bits.push(ex.hit.toHp > 0 ? `${ex.hit.toHp} HP` : 'No HP');
    if (ex.hit.toShield > 0) bits.push(`${ex.hit.toShield} blocked`);
    if (ex.breaks) bits.push(`Breaks ${ex.breaks}`);
    return bits.join(' · ');
  }

  private drawButtons(c: Combat, f: Fighter) {
    const plan = this.plan;
    const live = !!plan;
    const ex = L.execute;
    const po = L.pocket;
    const exe = plan?.execute ?? null;
    const hot = !!exe?.isSuper;
    // Executing now would knock tiles out of the enemy's charging super: Execute gets a cyan ring.
    const t = live ? this.threat(c) : null;
    const interrupt = !!t && !!exe && exe.hit.toHp > 0 && exe.hit.part === t.part;
    if (interrupt) {
      const pulse = 0.55 + 0.45 * Math.sin(this.time * 12);
      this.rr({ x: ex.x - 3, y: ex.y - 3, w: ex.w + 6, h: ex.h + 6 }, 18, 'rgba(0,0,0,0)', `rgba(120,230,255,${pulse})`, 3);
    }
    this.button(ex, 'execute', !live ? '#3a2f3f' : hot ? '#f0b020' : '#d4554b', live);
    const charges = !!plan?.pocket.charges;
    if (charges) {
      const pulse = 0.55 + 0.45 * Math.sin(this.time * 9);
      this.rr({ x: po.x - 3, y: po.y - 3, w: po.w + 6, h: po.h + 6 }, 18, 'rgba(0,0,0,0)', `rgba(255,226,74,${pulse})`, 3);
    }
    this.button(po, 'pocket', live ? '#e0a83a' : '#3a3530', live);
    const dimText = 'rgba(255,255,255,0.4)';
    this.text('EXECUTE', ex.x + ex.w / 2, ex.y + 14, 11, live ? (hot ? 'rgba(60,20,0,0.8)' : 'rgba(255,255,255,0.8)') : dimText, 'center', '900');
    this.text('POCKET', po.x + po.w / 2, po.y + 14, 11, live ? 'rgba(26,20,36,0.75)' : dimText, 'center', '900');
    if (!plan) {
      // Charging (the bar fills) and spinning (the reels move) read differently from deciding.
      const state = f.spinLeft > 0 ? 'Spinning...' : 'Charging';
      this.text(state, ex.x + ex.w / 2, ex.y + 44, 15, dimText, 'center', '800');
      this.text(state, po.x + po.w / 2, po.y + 44, 15, dimText, 'center', '800');
      return;
    }
    // Execute: one action label, one outcome line (plus a small mutator tag).
    const ink = hot ? '#3c1400' : '#ffffff';
    const name = exe ? MOVES[exe.move].label : '';
    const action = exe
      ? exe.isSuper ? `SUPER ${name.toUpperCase()} · ${exe.hit.damage} DMG` : `${name}${'+'.repeat(exe.tier)} > ${ZONE_LABEL[exe.zone]}`
      : plan.miss === 'whiff' ? 'Whiff' : `${tileLabel(executeMatches(f).move)} · no target`;
    this.fit(action, ex.x + ex.w / 2, ex.y + 35, 16, 12, ex.w - 16, ink, 'center', '900');
    const outcome = exe?.isSuper ? `${ZONE_LABEL[exe.zone]} · ${this.executeOutcome(c, plan)}` : this.executeOutcome(c, plan);
    this.fit(outcome, ex.x + ex.w / 2, ex.y + 56, 14, 11, ex.w - 14, hot ? '#3c1400' : exe?.breaks ? '#ffe08a' : '#ffe8d0', 'center', '800');
    const mut = exe ? exe.mut : 'blank';
    const tag = mut === 'shield' ? '+ SHIELD' : mut === 'quick' ? (['+ QUICK 50%', '+ INSTANT NEXT SPIN', '+ DOUBLE MOVE'][Math.max(0, exe!.mutStack - 1)] ?? '') : '';
    if (tag) this.text(tag, ex.x + ex.w / 2, ex.y + 70, 10.5, hot ? '#3c1400' : mut === 'shield' ? '#bfefff' : '#b6ffd9', 'center', '900');
    // Pocket: what it stores and what that does.
    const pk = plan.pocket;
    const grow = pk.grows[0];
    this.fit(pk.store ? `Store ${pk.store}` : 'Nothing to store', po.x + po.w / 2, po.y + 35, 16, 12, po.w - 16, '#1a1424', 'center', '900');
    const pOut = pk.charges ? `Charges Super ${MOVES[pk.charges].label}` : grow ? `${MOVES[grow.move].label} ${grow.to}/${Math.min(3, f.stackCap)} stored` : pk.discard ? `lose ${pk.discard}` : 'Keep every tile';
    this.fit(pOut, po.x + po.w / 2, po.y + 56, 14, 11, po.w - 14, pk.charges ? '#5a1a00' : '#1a1424', 'center', '800');
    if ((pk.charges || grow) && pk.discard) this.text(`lose ${pk.discard}`, po.x + po.w / 2, po.y + 70, 10.5, 'rgba(26,20,36,0.75)', 'center', '800');
    // Auto: a high-contrast countdown tab on the button it will press, bound to the real timer.
    const left = autoLeft(c);
    if (left !== null) {
      const r = plan.auto === 'execute' ? ex : po;
      const tabR = { x: r.x + 12, y: L.tabY, w: r.w - 24, h: 20 };
      const frac = Math.max(0, Math.min(1, left / Math.max(0.01, tune.auto.decideSec)));
      this.rr(tabR, 7, '#ffffff', '#1a1424', 1.5);
      this.rr({ x: tabR.x + 2, y: tabR.y + 2, w: Math.max(0, (tabR.w - 4) * frac), h: tabR.h - 4 }, 5, 'rgba(95,208,139,0.55)');
      this.tab(`AUTO IN ${left.toFixed(1)}s`, tabR.x + tabR.w / 2, tabR.y + 10.5, 13, '#1a1424', 'center', '900');
      this.rr({ x: r.x - 2, y: r.y - 2, w: r.w + 4, h: r.h + 4 }, 17, 'rgba(0,0,0,0)', '#ffffff', 2);
    } else if (this.auto && f.autoHeld) {
      const tabR = { x: 100, y: L.tabY, w: 190, h: 20 };
      this.rr(tabR, 7, '#78e6ff', '#1a1424', 1.5);
      this.text('YOUR CALL · Auto next roll', tabR.x + tabR.w / 2, tabR.y + 10.5, 12, '#1a1424', 'center', '900');
    }
  }

  private drawFlies() {
    for (const fl of this.flies) {
      if (fl.age < 0) continue;
      const t = Math.min(1, fl.age / fl.dur);
      const e = fl.drop ? t : 1 - Math.pow(1 - t, 3);
      const x = fl.x0 + (fl.x1 - fl.x0) * e;
      const y = fl.y0 + (fl.y1 - fl.y0) * e + (fl.drop ? 0 : Math.sin(t * Math.PI) * fl.arc);
      const scale = fl.drop ? 1 - t * 0.4 : 1 + Math.sin(t * Math.PI) * 0.25;
      this.tile({ x: x - fl.w / 2, y: y - fl.h / 2, w: fl.w, h: fl.h }, fl.id, { scale, alpha: fl.drop ? 1 - t : 1 });
    }
  }

  private drawSparks() {
    const g = this.g;
    for (const s of this.sparks) {
      g.globalAlpha = 1 - s.age / s.life;
      g.fillStyle = s.color;
      g.beginPath();
      g.arc(s.x, s.y, s.size * (1 - (s.age / s.life) * 0.5), 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  private drawPopups() {
    const g = this.g;
    for (const p of this.popups) {
      const t = p.age / p.life;
      g.globalAlpha = 1 - Math.pow(t, 3);
      const s = Math.max(0.01, t < 0.12 ? easeOutBack(t / 0.12) : 1);
      const y = p.y - t * 30;
      // Number and caption share one line ("53 · HEAD BROKEN"), the number biggest.
      g.font = `900 ${p.size}px ${DISPLAY}`;
      const mainW = g.measureText(p.text).width;
      const capSize = Math.max(13, p.size * 0.46);
      let capW = 0;
      if (p.caption) {
        g.font = `900 ${capSize}px ${DISPLAY}`;
        capW = g.measureText(` · ${p.caption}`).width;
      }
      // Shrink a long line to fit, then keep it on screen.
      const k = s * Math.min(1, (WIDTH - 16) / Math.max(1, mainW + capW));
      const total = (mainW + capW) * k;
      const cx = Math.max(total / 2 + 8, Math.min(WIDTH - total / 2 - 8, p.x));
      const left = cx - total / 2;
      this.outlined(p.text, left + (mainW * k) / 2, y, p.size, p.color, k);
      if (p.caption) this.outlined(` · ${p.caption}`, left + mainW * k + (capW * k) / 2, y + p.size * 0.12, capSize, p.capColor ?? '#ffffff', k);
      if (p.sub) this.outlined(p.sub, cx, y + p.size * 0.5 * k + capSize * 0.8, capSize, '#ff9a3a', s);
    }
    g.globalAlpha = 1;
  }

  // ------------------------------------------------------------ run screens

  private bigButton(label: string, sub: string, color = '#e8c15a') {
    const r = L.wide;
    this.button(r, 'wide', color, true);
    this.text(label, 195, r.y + (sub ? 36 : r.h / 2), 22, '#1a1424', 'center', '900');
    if (sub) this.text(sub, 195, r.y + 64, 13, 'rgba(26,20,36,0.8)', 'center', '700');
  }

  private rarityName(id: PartId) {
    return RARITY_COL[PARTS[id].rarity] ?? '#cfc7d9';
  }

  private drawSelect(run: Run) {
    this.outlined('WOW! REEL CHIMERAS!', 195, 34, 24, '#ffe08a');
    this.text('Pick a starter chimera', 195, 64, 14, '#cfc7d9', 'center', '700');
    if (run.bestStreak) this.text(`Best streak: ${run.bestStreak}`, 195, 84, 12, '#ffe08a', 'center', '700');
    this.text('WHAT hits WHERE, HOW. Execute fires the middle row.', 16, 476, 12, '#cfc7d9', 'left', '700');
    this.text('Pocket saves the rest. 3 of a move = a Super.', 16, 496, 12, '#cfc7d9', 'left', '700');
    const opts = starterOptions(run);
    opts.forEach((s, i) => {
      const r = this.choiceRect(i, opts.length);
      const sel = i === this.selectIndex;
      const random = i === STARTERS.length;
      this.rr(r, 10, sel ? 'rgba(255,224,138,0.16)' : 'rgba(255,255,255,0.05)', sel ? '#ffe08a' : 'rgba(255,255,255,0.15)', sel ? 2.5 : 1);
      this.rr({ x: r.x + 6, y: r.y + 8, w: 14, h: 14 }, 7, s.palette.body);
      this.rr({ x: r.x + 15, y: r.y + 8, w: 9, h: 9 }, 5, s.palette.part);
      this.fit(random ? 'Random' : s.name, r.x + 28, r.y + 16, 12, 9, r.w - 32, '#fff', 'left', '800');
      partNames(s).forEach((n, k) => this.fit(n.replace(' body', '').replace(' head', '').replace(' legs', ''), r.x + 6, r.y + 42 + k * 19, 11, 9, r.w - 10, this.rarityName(s.build[SLOTS[k]]), 'left', '700'));
      this.fit(`Soul: ${SOULS[s.soul].name}`, r.x + 6, r.y + 162, 10, 8.5, r.w - 10, SOULS[s.soul].color, 'left', '900');
      if (random) this.text(sel ? 'tap: re-roll' : 'random parts', r.x + r.w / 2, r.y + r.h - 12, 10, '#ffe08a', 'center', '700');
    });
    const chosen = opts[this.selectIndex];
    this.bigButton(`CHOOSE ${(this.selectIndex === STARTERS.length ? 'RANDOM' : chosen.name).toUpperCase()}`, '');
  }

  private drawPrefight(run: Run) {
    const e = run.enemy!;
    this.text(`FLOOR ${run.floor}`, 16, 18, 13, '#ffe08a', 'left', '900');
    this.outlined(e.name, 195, 42, 22, '#ff9a8a');
    this.text('Enemy', 374, 18, 12, '#8a82a0', 'right', '700');
    SLOTS.forEach((slot, k) => this.fit(PARTS[e.build[slot]].name, 16 + (k % 3) * 122, 68 + Math.floor(k / 3) * 18, 12, 9, 116, this.rarityName(e.build[slot]), 'left', '700'));
    const m = run.monster!;
    this.text(m.name, 16, 430, 17, '#fff', 'left', '900');
    this.text(`Level ${run.level}   Soul: ${SOULS[m.soul].name}`, 16, 452, 13, '#ffe08a', 'left', '800');
    const stats: [string, string][] = [
      ['Gold', `${run.gold}`], ['Entry bet', `${entryBet(run)}`], ['Win pays', `${Math.round(entryBet(run) * tune.run.payoutMult)}`], ['Streak', `${run.streak}`],
    ];
    stats.forEach(([k, v], i) => {
      const x = 16 + (i % 2) * 180;
      const y = 500 + Math.floor(i / 2) * 52;
      this.text(k, x, y, 13, '#a89fbc', 'left', '700');
      this.tab(v, x, y + 22, 22, i === 0 ? '#ffd24a' : '#fff', 'left', '900');
    });
    if (m.extra.length) this.fit(`Bonus tiles: ${m.extra.map(tileLabel).join(', ')}`, 16, 630, 13, 10, 358, '#cfc7d9', 'left', '700');
    this.fit('Losing to the final hit loses the monster. Yield to keep it.', 16, 672, 13, 10, 358, '#ff9a8a', 'left', '700');
    this.bigButton('ENTER FIGHT', `pay ${entryBet(run)} gold`);
  }

  /** Result panel sits in the player panel, so the finisher stays visible in the arena. */
  private drawResult(run: Run) {
    const last = run.last!;
    const c = run.combat;
    if (c) this.bars(c.fighters.enemy, L.enemy.hpY, L.enemy.cdY, 'enemy');
    const label = last.won ? 'VICTORY' : last.yielded ? 'YIELDED' : 'DEFEAT';
    const color = last.won ? '#ffe08a' : last.yielded ? '#cfd6ff' : '#ff8a7a';
    this.rr({ x: 16, y: 470, w: 358, h: 258 }, 18, 'rgba(14,11,22,0.94)', color, 2);
    this.outlined(label, 195, 516, 36, color);
    const name = run.monster?.name ?? 'Your monster';
    const bet = entryBet(run);
    if (last.won) {
      this.tab(`+${last.payout} gold`, 195, 568, 20, '#ffd24a', 'center', '900');
      this.tab(`Streak ${run.streak}   Gold ${run.gold}`, 195, 600, 14, '#ffffff', 'center', '800');
      this.text(run.drop ? 'Next: a part drop, then a new tile' : 'Next: pick a new tile', 195, 640, 14, '#cfc7d9', 'center', '700');
    } else if (last.yielded) {
      // Say plainly what was lost and what happens next.
      this.fit(`Lost: the ${bet} gold entry bet. ${name} survives.`, 195, 572, 14, 11, 334, '#fff', 'center', '700');
      this.fit(run.gold >= bet ? `Next: retry floor ${run.floor} (bet ${bet}, you have ${run.gold}).` : `Next: run over, ${run.gold} gold is not enough for the ${bet} bet.`, 195, 602, 13, 10, 334, '#cfc7d9', 'center', '700');
    } else {
      this.fit(`Lost: ${name} and the ${bet} gold entry bet.`, 195, 572, 14, 11, 334, '#fff', 'center', '700');
      this.fit(`Next: the run ends on floor ${run.floor}. Start a new run.`, 195, 602, 13, 10, 334, '#cfc7d9', 'center', '700');
    }
    this.bigButton(last.won ? 'COLLECT' : 'CONTINUE', '');
  }

  /** Plain-language difference of part `id` against `other` ("Faster · less HP"). */
  private partSummary(id: PartId, other: PartId): string[] {
    const a = tune.parts.stats[id] as Record<string, number>;
    const b = tune.parts.stats[other] as Record<string, number>;
    const d = (k: string) => (a[k] ?? 0) - (b[k] ?? 0);
    const bits: string[] = [];
    const fa = !!PARTS[id].flight;
    const fb = !!PARTS[other].flight;
    if (fa !== fb) bits.push(fa ? 'Gain flight' : 'Lose flight');
    if (Math.abs(d('speed')) > 0.001) bits.push(d('speed') > 0 ? 'Faster' : 'Slower');
    if (d('hp')) bits.push(d('hp') > 0 ? 'More HP' : 'Less HP');
    if (Math.abs(d('atk')) > 0.001) bits.push(d('atk') > 0 ? 'Hits harder' : 'Hits softer');
    if (Math.abs(d('def')) > 0.001) bits.push(d('def') > 0 ? 'Tougher' : 'Frailer');
    if (Math.abs(d('shield')) > 0.001) bits.push(d('shield') > 0 ? 'Stronger shield' : 'Weaker shield');
    if (d('pocket')) bits.push(d('pocket') > 0 ? 'Bigger pocket' : 'Smaller pocket');
    return bits.length ? bits.slice(0, 3) : ['Same stats'];
  }

  /** Reel tiles in `a` but not in `b` (as a multiset). */
  private tilesMinus(a: PartId, b: PartId): TileId[] {
    const rest = [...PARTS[b].moves, ...PARTS[b].mutators] as TileId[];
    const out: TileId[] = [];
    for (const t of [...PARTS[a].moves, ...PARTS[a].mutators] as TileId[]) {
      const i = rest.indexOf(t);
      if (i >= 0) rest.splice(i, 1);
      else out.push(t);
    }
    return out;
  }

  private tileRow(tiles: TileId[], x: number, y: number, maxW: number, lost: boolean) {
    const w = Math.min(34, (maxW - (tiles.length - 1) * 4) / Math.max(1, tiles.length));
    tiles.forEach((t, i) => {
      const r = { x: x + i * (w + 4), y, w, h: 26 };
      this.tile(r, t, { alpha: lost ? 0.45 : 1 });
      if (lost) {
        const g = this.g;
        g.strokeStyle = '#ff8a7a';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(r.x + 2, r.y + r.h / 2);
        g.lineTo(r.x + r.w - 2, r.y + r.h / 2);
        g.stroke();
      }
    });
    if (!tiles.length) this.text('none', x, y + 13, 12, '#8a82a0', 'left', '700');
  }

  private lootCard(i: number, id: PartId, other: PartId, take: boolean) {
    const r = this.lootRect(i);
    const sel = this.lootPick === i;
    const def = PARTS[id];
    const rc = RARITY_COL[def.rarity];
    const accent = take ? '#ffb36b' : '#cfc7d9';
    this.rr(r, 12, sel ? 'rgba(255,224,138,0.14)' : 'rgba(255,255,255,0.04)', sel ? '#ffe08a' : 'rgba(255,255,255,0.18)', sel ? 3 : 1);
    this.text(take ? 'NEW PART' : 'YOUR PART', r.x + r.w / 2, r.y + 16, 12, accent, 'center', '900');
    this.fit(def.name, r.x + r.w / 2, r.y + 38, 17, 12, r.w - 12, '#fff', 'center', '900');
    this.text(`${def.slot.toUpperCase()} · ${def.rarity.toUpperCase()}`, r.x + r.w / 2, r.y + 58, 11, rc ?? '#8a82a0', 'center', '800');
    const sum = take ? this.partSummary(id, other) : ['No change'];
    sum.slice(0, 3).forEach((b, k) => this.fit(b, r.x + r.w / 2, r.y + 84 + k * 19, 14, 11, r.w - 12, take ? '#ffffff' : '#cfc7d9', 'center', '800'));
    if (take) {
      this.text('Reel tiles gained', r.x + 8, r.y + 152, 11, '#7be3a4', 'left', '800');
      this.tileRow(this.tilesMinus(id, other), r.x + 8, r.y + 160, r.w - 16, false);
      this.text('Reel tiles lost', r.x + 8, r.y + 200, 11, '#ff8a7a', 'left', '800');
      this.tileRow(this.tilesMinus(other, id), r.x + 8, r.y + 208, r.w - 16, true);
    } else {
      this.text('Reel tiles kept', r.x + 8, r.y + 152, 11, '#cfc7d9', 'left', '800');
      this.tileRow([...def.moves, ...def.mutators].slice(0, 4) as TileId[], r.x + 8, r.y + 160, r.w - 16, false);
    }
    if (sel) {
      this.rr({ x: r.x + r.w / 2 - 50, y: r.y + r.h - 24, w: 100, h: 18 }, 9, '#ffe08a');
      this.text('PREVIEWING', r.x + r.w / 2, r.y + r.h - 15, 11, '#1a1424', 'center', '900');
    } else this.text('tap to preview', r.x + r.w / 2, r.y + r.h - 15, 12, '#a89fbc', 'center', '700');
  }

  private drawLoot(run: Run) {
    const drop = run.drop!;
    const slot = PARTS[drop].slot;
    const current = run.monster!.build[slot];
    this.outlined('PART DROPPED!', 195, 30, 24, '#ffb36b');
    this.text(`The enemy left its ${PARTS[drop].name}.`, 195, 60, 14, '#cfc7d9', 'center', '700');
    this.text('Preview each choice, then confirm.', 195, 82, 13, '#a89fbc', 'center', '700');
    this.lootCard(0, drop, current, true);
    this.lootCard(1, current, drop, false);
    const take = this.lootPick === 0;
    this.bigButton(take ? `TAKE ${PARTS[drop].name.toUpperCase()}` : `KEEP ${PARTS[current].name.toUpperCase()}`, 'confirm');
  }

  private partStats(id: PartId, x: number, y: number, align: CanvasTextAlign) {
    const st = tune.parts.stats[id] as Record<string, number>;
    const bits = (['hp', 'speed', 'atk', 'def', 'weak', 'shield', 'pocket'] as const)
      .filter((k) => st[k])
      .map((k) => `${k.toUpperCase()} ${st[k] > 0 ? '+' : ''}${st[k]}`);
    if (PARTS[id].flight) bits.push('FLIGHT');
    bits.forEach((b, i) => this.text(b, x, y + i * 15, 12, '#cfc7d9', align, '700'));
  }

  private drawLevelUp(run: Run) {
    this.outlined(`LEVEL ${run.level}!`, 195, 32, 26, '#ffe08a');
    this.text('Pick one tile to add to your reels', 195, 62, 14, '#cfc7d9', 'center', '700');
    this.tab(`Gold ${run.gold}   Streak ${run.streak}`, 195, 82, 13, '#ffd24a', 'center', '800');
    run.offers.forEach((id, i) => {
      const r = this.choiceRect(i, run.offers.length);
      const bob = Math.sin(this.time * 3 + i) * 3;
      const rc = RARITY_COL[tileRarity(id)];
      this.rr(r, 12, 'rgba(255,255,255,0.06)', rc ?? 'rgba(255,224,138,0.5)', rc ? 2.5 : 1.5);
      this.tile({ x: r.x + 12, y: r.y + 18 + bob, w: r.w - 24, h: 54 }, id, { label: true });
      this.text(tileRarity(id).toUpperCase(), r.x + r.w / 2, r.y + 88, 11, rc ?? '#8a82a0', 'center', '800');
      this.text(isMove(id) ? 'Move reel' : 'Mutator reel', r.x + r.w / 2, r.y + 106, 12, '#ffe08a', 'center', '800');
      const words = describe(id).split(' ');
      let line = '';
      let row = 0;
      for (const w of words) {
        if ((line + ' ' + w).length > 16) {
          this.text(line, r.x + r.w / 2, r.y + 128 + row * 17, 12, '#cfc7d9', 'center', '700');
          line = w;
          row++;
        } else line = line ? `${line} ${w}` : w;
      }
      if (line) this.text(line, r.x + r.w / 2, r.y + 128 + row * 17, 12, '#cfc7d9', 'center', '700');
    });
  }

  private drawGameOver(run: Run) {
    this.outlined('RUN OVER', 195, 34, 30, '#ff8a7a');
    this.fit(run.gameOverReason, 195, 64, 13, 10, 358, '#cfc7d9', 'center', '700');
    this.tab(`Reached floor ${run.floor}   Best streak ${run.bestStreak}`, 195, 84, 13, '#ffe08a', 'center', '800');
    this.bigButton('NEW RUN', '');
  }

  private static readonly LOG_LINES = 15;

  logPages(c: Combat) {
    return Math.max(1, Math.ceil(c.log.length / Hud.LOG_LINES));
  }

  private logAction(e: LogEntry): string {
    const name = tileLabel(e.tile) || 'Whiff';
    let a = e.kind === 'burn' ? `Burn ${name} x${e.count}` : e.tier >= 3 ? `SUPER ${name}` : `${name}${'+'.repeat(e.tier)}`;
    if (e.zone) a += ` > ${ZONE_LABEL[e.zone]}`;
    if (e.kind === 'execute' && e.mut !== 'blank') a += ` + ${tileLabel(e.mut)}${e.mutStack > 1 ? ` x${e.mutStack}` : ''}`;
    return a;
  }

  private logOutcome(e: LogEntry): string {
    const bits: string[] = [];
    if (e.miss) bits.push(e.miss === 'whiff' ? 'whiff, no attack' : 'missed, no target');
    if (e.damage) {
      bits.push(`${e.damage} dmg${e.shielded ? ` (${e.shielded} to shield)` : ''}`);
      if (e.weak) bits.push('weak spot');
      if (e.resist > 1.05) bits.push('effective');
      if (e.resist < 0.95) bits.push('resisted');
    }
    if (e.broke) bits.push(`${e.broke} BROKEN`);
    if (e.knockedOut) bits.push('knocked out a tile');
    if (e.shieldGain) bits.push(`+${e.shieldGain} shield`);
    const quicks = e.kind === 'burn' ? (e.tile === 'quick' ? e.count : 0) : e.mut === 'quick' ? e.mutStack : 0;
    if (quicks) bits.push(['next spin -50%', 'instant next spin', 'double move'][Math.min(3, quicks) - 1]);
    return bits.join(', ') || 'no effect';
  }

  private drawLog(c: Combat) {
    const g = this.g;
    g.fillStyle = 'rgba(10,8,16,0.96)';
    g.fillRect(-10, -10, WIDTH + 20, HEIGHT + 20);
    this.outlined('BATTLE LOG', 195, 34, 24, '#ffe08a');
    const sum = (side: Side) => c.log.filter((e) => e.side === side).reduce((s, e) => s + e.damage, 0);
    const breaks = (side: Side) => c.log.filter((e) => e.side === side && e.broke).length;
    const supers = (side: Side) => c.log.filter((e) => e.side === side && e.kind === 'execute' && e.tier >= 3).length;
    this.text(`${c.time.toFixed(0)}s   ${c.log.length} actions`, 195, 62, 11, '#a89fbc', 'center', '700');
    const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const line = (side: Side) => `${sum(side)} dmg  ${plural(breaks(side), 'break')}  ${plural(supers(side), 'super')}`;
    this.text(`YOU  ${line('player')}`, 16, 86, 11, '#7be3a4', 'left', '800');
    this.text(`FOE  ${line('enemy')}`, 16, 104, 11, '#ff9a8a', 'left', '800');
    const pages = this.logPages(c);
    this.logPage = Math.min(this.logPage, pages - 1);
    const start = this.logPage * Hud.LOG_LINES;
    c.log.slice(start, start + Hud.LOG_LINES).forEach((e, i) => {
      const y = 126 + i * 40;
      const you = e.side === 'player';
      this.rr({ x: 12, y, w: 366, h: 36 }, 6, you ? 'rgba(123,227,164,0.07)' : 'rgba(255,154,138,0.07)');
      this.text(`${e.t.toFixed(1)}s`, 18, y + 11, 9, '#8a82a0', 'left', '700');
      this.text(you ? 'YOU' : 'FOE', 18, y + 25, 9, you ? '#7be3a4' : '#ff9a8a', 'left', '900');
      if (e.tile !== 'blank') this.tile({ x: 52, y: y + 4, w: 28, h: 28 }, e.tile, {});
      this.text(this.logAction(e), 88, y + 11, 11, e.tier >= 3 ? '#ffe24a' : '#fff', 'left', '800');
      const outcome = this.logOutcome(e);
      this.text(outcome, 88, y + 26, outcome.length > 50 ? 8 : 9.5, e.broke ? '#ffb36b' : '#cfc7d9', 'left', '600');
    });
    if (!c.log.length) this.text('No actions this fight.', 195, 200, 12, '#a89fbc', 'center');
    const b = this.logButtons();
    this.button(b.prev, 'prev', this.logPage > 0 ? '#e8c15a' : '#3a3530', false);
    this.button(b.close, 'close', 'rgba(255,224,138,0.85)', false);
    this.button(b.next, 'next', this.logPage < pages - 1 ? '#e8c15a' : '#3a3530', false);
    this.text('< Prev', b.prev.x + b.prev.w / 2, b.prev.y + 30, 14, '#1a1424', 'center', '900');
    this.text(`Close  ${this.logPage + 1}/${pages}`, b.close.x + b.close.w / 2, b.close.y + 30, 14, '#1a1424', 'center', '900');
    this.text('Next >', b.next.x + b.next.w / 2, b.next.y + 30, 14, '#1a1424', 'center', '900');
  }

  /** Which monster the parts viewer shows on this screen. */
  viewerSpec(run: Run): MonsterSpec | null {
    if (run.screen === 'select') return starterOptions(run)[this.selectIndex];
    return run.monster;
  }

  private drawViewer(run: Run) {
    const spec = this.viewerSpec(run);
    if (!spec) return;
    this.outlined(spec.name, 195, 30, 24, '#ffe08a');
    this.text('Parts viewer: tap a part to inspect it', 195, 60, 13, '#cfc7d9', 'center', '700');
    const soul = tune.souls[spec.soul] as Record<string, number>;
    let hp = soul.hp;
    let spd = soul.speed;
    for (const s of SLOTS) {
      const st = tune.parts.stats[spec.build[s]] as Record<string, number>;
      hp += st.hp ?? 0;
      spd += st.speed ?? 0;
    }
    this.tab(`HP ${hp}   SPEED ${spd.toFixed(2)}`, 195, 82, 13, '#ffe08a', 'center', '800');
    SLOTS.forEach((slot, i) => {
      const r = this.viewerRow(i);
      const id = spec.build[slot];
      const sel = i === this.viewerSlot;
      this.rr(r, 8, sel ? 'rgba(255,224,138,0.18)' : 'rgba(255,255,255,0.05)', sel ? '#ffe08a' : this.rarityName(id), sel ? 2 : 1);
      this.text(slot.toUpperCase(), r.x + 8, r.y + 10, 9, '#8a82a0', 'left', '800');
      this.fit(PARTS[id].name, r.x + 8, r.y + 24, 13, 10, r.w - 14, this.rarityName(id), 'left', '800');
    });
    // The Soul: a fixed 7th row.
    const sr = this.viewerRow(SLOTS.length);
    const sd = SOULS[spec.soul];
    const soulSel = this.viewerSlot === SLOTS.length;
    this.rr(sr, 8, soulSel ? 'rgba(255,224,138,0.18)' : 'rgba(255,255,255,0.05)', soulSel ? '#ffe08a' : sd.color, soulSel ? 2 : 1.5);
    this.text('SOUL', sr.x + 8, sr.y + 10, 9, '#8a82a0', 'left', '800');
    this.text(sd.name, sr.x + 8, sr.y + 24, 13, sd.color, 'left', '900');
    if (soulSel) {
      const x = 180;
      this.text(`${sd.name} soul`, x, 482, 15, sd.color, 'left', '900');
      this.text('FIXED: cannot be hit, broken or swapped', x, 502, 10, '#8a82a0', 'left', '800');
      const words = sd.ability.split(' ');
      let line = '';
      let row = 0;
      for (const w of words) {
        if ((line + ' ' + w).length > 30) {
          this.text(line, x, 526 + row * 16, 12, '#fff', 'left', '700');
          line = w;
          row++;
        } else line = line ? `${line} ${w}` : w;
      }
      if (line) this.text(line, x, 526 + row * 16, 12, '#fff', 'left', '700');
      const bits = (['hp', 'atk', 'def', 'speed', 'shield', 'pocket'] as const).filter((k) => soul[k]).map((k) => `${k.toUpperCase()} +${soul[k]}`);
      bits.forEach((b, i) => this.text(b, x, 610 + i * 15, 12, '#cfc7d9', 'left', '700'));
      this.bigButton('CLOSE', '', 'rgba(255,224,138,0.85)');
      return;
    }
    const id = spec.build[SLOTS[this.viewerSlot]];
    const def = PARTS[id];
    const x = 180;
    this.text(def.name, x, 482, 16, '#fff', 'left', '900');
    this.text(`${def.rarity.toUpperCase()}${SLOT_ZONE[def.slot] ? `  hit zone: ${ZONE_LABEL[SLOT_ZONE[def.slot]!]}` : '  armour'}`, x, 502, 11, RARITY_COL[def.rarity] ?? '#8a82a0', 'left', '800');
    this.partStats(id, x, 524, 'left');
    const tiles = [...def.moves, ...def.mutators];
    tiles.slice(0, 6).forEach((t, i) => this.tile({ x: x + (i % 3) * 64, y: 650 + Math.floor(i / 3) * 36, w: 60, h: 32 }, t, { label: false }));
    if (!tiles.length) this.text('No reel tiles', x, 666, 12, '#8a82a0');
    this.bigButton('CLOSE', '', 'rgba(255,224,138,0.85)');
  }
}

