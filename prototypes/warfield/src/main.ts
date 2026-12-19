// Warfield client. On load an offline war with bots starts at once. When a server is configured,
// the start screen sits over it: Single player keeps that war, Multiplayer creates or joins a room
// (one Durable Object per 4-letter code). A link with ?room=CODE joins that room directly. If a room
// cannot be reached, play falls back to the offline war.
import * as THREE from 'three';
import { bakeRubble } from './render/rubble';
import { TDM_ALTS, TUNE, VEHICLE_TYPES, unaimed, weaponOf, type Slot, type VehicleStats, type WeaponKey, type WeaponStats } from '../sim/tune';
import type { PlayerInput } from '../sim/world';
import { TDM_ARENAS, baseOf, buildMap, segRect, type GameMap } from '../sim/map';
import { roundPair } from '../sim/campaign';
import { WarScene, type Aiming } from './render/scene3d';
import { Hud } from './render/hud';
import { TitleIntro } from './render/intro';
import { ConvoyIntro } from './render/intro2d';
import { bindDevices, drainActions, intents, setTyping } from './input/intents';
import { LocalGame } from './localGame';
import { NetGame, newRoomCode, parseRoomCode, serverUrl } from './net/client';
import { mountDebugPanel, type PerfStats } from './debug/panel';
import { loadCommander, saveCommander, loadChoice, loadOfflineCampaign, loadProgress, loadSettings, saveChoice, saveOfflineCampaign, saveProgress, saveSettings, loadHinted, saveHinted } from './save';
import { COMMANDER_COUNT, TDM_COMMANDERS, loadoutStats } from '../sim/commanders';
import { careerFor, levelOf, loadoutFor, unlockLevel, xpFor } from './progress';
import { Tutorial } from './tutorial';
import { newCampaign } from '../sim/campaign';
import { sfx } from './audio/sfx';
import type { GameSource, GameState, Snapshot, VVehicle } from './view';

// Pixel ratio caps (repo DPR rule). The 3D scene is capped per graphics setting, so phones do not
// pay 3x fill rate for it; the HUD (text, bars, buttons) draws at the screen's own ratio up to
// UI_MAX_PIXEL_RATIO, so text stays sharp on every screen. When the scene's ratio is lower, it renders
// into an offscreen target that is scaled up behind the HUD.
const MAX_PIXEL_RATIO = { high: 2, low: 1.25 };
/** Multisampling of the offscreen scene target per graphics setting (low: half the samples). */
const MSAA_SAMPLES = { high: 4, low: 2 };
/** Touch screens cap the HUD at 2x: its canvas is redrawn whole when it changes, and a 3x
 *  phone-sized canvas costs 2.25 times as much to draw for a barely visible gain. */
const UI_MAX_PIXEL_RATIO = window.matchMedia('(pointer: coarse)').matches ? 2 : 3;
/**
 * Adaptive resolution, aiming at 60 fps: while frames run slower than that, the 3D scene renders at
 * a lower resolution (down to MIN_WORLD_SCALE of its cap) and climbs back when there is headroom. If a drop does not help (the
 * frame is not limited by pixels, or the screen runs at 30 Hz), it is undone and not retried for a while.
 */
const MIN_WORLD_SCALE = 0.6;
let worldScale = 1;
const app = document.getElementById('app')!;
const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true });
renderer.autoClear = false;
renderer.info.autoReset = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
app.appendChild(renderer.domElement);
// Render the rubble texture once; collapsed buildings project it onto their heaps.
bakeRubble(renderer);

const scene = new WarScene();
// Dev builds: tests can play effects into the scene directly (scripts/fx-warfield.mjs).
if (import.meta.env.DEV) Object.assign(window, { __warfieldScene: scene, __warfieldRenderer: renderer });
const hud = new Hud();
// The HUD's 2D layers sit over the game canvas; #app positions them.
app.style.position = 'relative';
hud.mount(app);
const params = new URLSearchParams(location.search);
// Title intro on every load (owner, 8 Dec 2026); any tap or key skips it. ?intro=0 leaves it out
// (test scripts that drive the game from the first frame). The 2D convoy is on trial (owner,
// 9 Dec 2026); ?intro=3d plays the 3D snap-and-freeze intro instead.
const introMode = params.get('intro');
let intro: TitleIntro | ConvoyIntro | null = introMode === '0' ? null : introMode === '3d' ? new TitleIntro() : new ConvoyIntro();
// The first-run controls hint waits for the intro to finish.
let hintPending = !loadHinted();
if (hintPending) saveHinted();
let choice = loadChoice();
const progress = loadProgress();
hud.progress = progress;
let commander = loadCommander();
/** TDM rooms are tanks only with their own alternate and commander picks. */
const isTdm = () => source instanceof NetGame ? source.mode === 'tdm' : source?.state()?.mode === 'tdm';
const loadout = () => loadoutFor(progress, choice, commander, isTdm());
let lastMode = false;
let source: GameSource;
let focus = baseOf(1, 0);
let lastVehicle = 0;
let map: GameMap | null = null;
const settings = loadSettings();
hud.settings = settings;
sfx.enabled = settings.sound;
scene.setQuality(settings.quality === 'high');
let lastFrameVehicle = 0;
/** Shots fired by your own vehicle (read by the controls test). */
let myShots = 0;
/** Your vehicle as the game reports it (read by the tests). */
let mine: { type: string; perk: number; skin: number; cmd: number; hp: number; heading: number } | null = null;

/** The basic tutorial while it runs (its own practice ground, see tutorial.ts). */
let tutorial: Tutorial | null = null;

function startTutorial() {
  source?.dispose();
  const game = new LocalGame(Math.floor(Math.random() * 1e9), loadoutFor(progress, 'tank', commander), newCampaign(), () => {}, { tutorial: true });
  source = game;
  tutorial = new Tutorial(game);
  if (import.meta.env.DEV) (window as unknown as { __warfieldWorld: unknown }).__warfieldWorld = game.world;
  hud.status = '';
  hud.startOpen = false;
  setTyping(false);
}

function startOffline(note = '') {
  tutorial = null;
  source?.dispose();
  // ?front=0..6 starts the offline war at that front (playtesting a district pair); it is not saved
  // until a round there ends.
  const campaign = loadOfflineCampaign();
  const front = Number(params.get('front'));
  if (params.has('front') && Number.isInteger(front) && front >= 0 && front <= 6) campaign.front = front;
  source = new LocalGame(Number(params.get('seed')) || Math.floor(Math.random() * 1e9), loadout(), campaign, saveOfflineCampaign);
  // Dev server only: the offline World, so screenshot scripts can stage a scene (never in a build).
  if (import.meta.env.DEV) (window as unknown as { __warfieldWorld: unknown }).__warfieldWorld = (source as LocalGame).world;
  hud.status = note;
}

/** Keeps ?room=CODE in the address bar while in a room, so a reload rejoins and the link shares it. */
function setRoomParam(code: string) {
  const u = new URL(location.href);
  if (code) u.searchParams.set('room', code); else u.searchParams.delete('room');
  history.replaceState(null, '', u.toString());
}

/** Joins (or, if nobody is in it, creates) the room `code`. */
function joinRoom(code: string, bots: boolean) {
  const url = serverUrl();
  if (!url) return;
  source?.dispose();
  const net = new NetGame(url, code, bots, loadout(), (reason) => {
    // Never leave the player waiting: fall back to the offline war.
    if (source !== net) return;
    const inLobby = hud.startOpen && hud.startPage === 'lobby';
    hud.room = '';
    hud.lobby = null;
    setRoomParam('');
    startOffline(`Room ${code} unavailable (${reason}): playing offline with bots`);
    // Lost from the lobby (no war to fall back into yet): back to the landing, saying why.
    if (inLobby) { openLanding(); hud.status = ''; hud.notify(`Room ${code}: ${reason}`); }
  });
  source = net;
  hud.room = code;
  hud.status = '';
  // The room's lobby shows until the host starts (or at once closes, if the war is already on).
  hud.startOpen = true;
  hud.startPage = 'lobby';
  hud.lobby = null;
  setTyping(false);
  setRoomParam(code);
}

/** Leaves the room (from its lobby or the war) for the offline war; from the lobby, back to the landing. */
function leaveRoom() {
  const fromLobby = hud.startOpen && hud.startPage === 'lobby';
  hud.room = '';
  hud.lobby = null;
  setRoomParam('');
  hud.menuOpen = false;
  startOffline();
  if (fromLobby) openLanding();
}

/** The invite link for the room you are in (this page with ?room=CODE). */
function inviteLink(): string {
  const u = new URL(location.href);
  u.search = '';
  u.searchParams.set('room', hud.room);
  return u.toString();
}

async function shareInvite() {
  const link = inviteLink();
  try {
    if (intents.touch && navigator.share) { await navigator.share({ title: 'Warfield', text: `Join my Warfield room ${hud.room}`, url: link }); return; }
    await navigator.clipboard.writeText(link);
    hud.notify(`Invite link copied (room ${hud.room})`);
  } catch {
    hud.notify(`Room ${hud.room}: ${link}`);
  }
}

/** The landing menu (owner, 10 Dec 2026: "dont jump straight to the game"). The offline war is
 *  built behind it and holds still until a mode is picked. */
function openLanding() {
  hud.startOpen = true;
  hud.startPage = 'start';
  hud.menuOpen = false; hud.helpOpen = false; hud.loadoutOpen = false; hud.commanderOpen = false;
  setTyping(false);
}

function start() {
  const url = serverUrl();
  hud.online = !!url;
  const room = parseRoomCode(params.get('room'));
  if (url && room && params.get('offline') !== '1') { joinRoom(room, true); return; }
  startOffline();
  // ?offline=1 (tests, playtest links) goes straight into the offline war.
  if (params.get('offline') !== '1') openLanding();
}
start();

/** The 3D scene at a lower pixel ratio than the HUD: an offscreen target, drawn with one quad. */
let sceneTarget: THREE.WebGLRenderTarget | null = null;
const blitScene = new THREE.Scene();
const blitCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const blitMat = new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false });
blitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blitMat));

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const device = window.devicePixelRatio || 1;
  const ui = Math.min(device, UI_MAX_PIXEL_RATIO);
  renderer.setPixelRatio(ui);
  renderer.setSize(w, h);
  scene.setAspect(w / h);
  intro?.resize(w, h);
  hud.resize(w, h, ui);
  resizeScene();
}

/** Size the offscreen scene target for the current render scale. Adaptive resolution calls only
 *  this, so a step leaves the canvas and the HUD alone (reallocating those caused a hitch). */
function resizeScene() {
  const w = window.innerWidth, h = window.innerHeight;
  const device = window.devicePixelRatio || 1;
  const ui = Math.min(device, UI_MAX_PIXEL_RATIO);
  const world = Math.min(device, MAX_PIXEL_RATIO[settings.quality]) * worldScale;
  if (world < ui - 0.01) {
    const tw = Math.max(1, Math.round(w * world)), th = Math.max(1, Math.round(h * world));
    const samples = MSAA_SAMPLES[settings.quality];
    if (sceneTarget && sceneTarget.samples !== samples) { sceneTarget.dispose(); sceneTarget = null; }
    if (!sceneTarget) {
      sceneTarget = new THREE.WebGLRenderTarget(tw, th, { samples, stencilBuffer: true });
      sceneTarget.texture.colorSpace = THREE.SRGBColorSpace;
      blitMat.map = sceneTarget.texture;
      blitMat.needsUpdate = true;
    } else sceneTarget.setSize(tw, th);
  } else if (sceneTarget) {
    sceneTarget.dispose();
    sceneTarget = null;
    blitMat.map = null;
  }
}
window.addEventListener('resize', resize);
resize();

// Any key or press is a gesture: it unlocks audio and skips the title intro.
bindDevices(renderer.domElement, (x, y) => hud.hitTest(x, y), () => { sfx.unlock(); intro?.skip(); });

/** UI actions from the HUD buttons and keys (intent layer). */
function handleAction(a: string) {
  if (a.startsWith('choose:')) {
    const t = VEHICLE_TYPES[Number(a.slice(7))];
    if (!t || isTdm()) return;
    choice = t;
    saveChoice(t);
    source.choose(loadout());
    sfx.click();
    return;
  }
  if (a.startsWith('lo:')) { loadoutAction(a); return; }
  if (a.startsWith('cmd:')) {
    const k = Number(a.slice(4));
    if (!Number.isInteger(k) || k < 0 || k >= COMMANDER_COUNT) return;
    if (isTdm()) {
      if (!TDM_COMMANDERS.includes(k)) return;
      progress.tdm.commander = k;
      saveProgress(progress);
      source.choose(loadout());
      sfx.click();
      return;
    }
    commander = k;
    saveCommander(k);
    source.choose(loadout());
    sfx.click();
    return;
  }
  if (a.startsWith('key:')) {
    const k = a.slice(4);
    if (k === 'del') hud.codeEntry = hud.codeEntry.slice(0, -1);
    else if (hud.codeEntry.length < 4 && /^[A-Z]$/.test(k)) hud.codeEntry += k;
    sfx.click();
    return;
  }
  if (a === 'ability') { source.ability(); return; }
  if (a.startsWith('fire:') || a.startsWith('tap:')) { fireQueue.push(a); return; }
  switch (a) {
    case 'menu':
      // Esc on a landing page goes back to the landing.
      if (hud.startOpen && hud.startPage === 'lobby') { leaveRoom(); break; }
      if (hud.startOpen) { if (hud.startPage !== 'start') { hud.startPage = 'start'; hud.pageAt = 0; setTyping(false); break; } return; }
      if (hud.loadoutOpen || hud.commanderOpen) { hud.loadoutOpen = false; hud.commanderOpen = false; break; }
      hud.menuOpen = !hud.menuOpen; hud.helpOpen = false; break;
    case 'close': case 'outside': hud.menuOpen = false; hud.helpOpen = false; hud.loadoutOpen = false; hud.commanderOpen = false; break;
    case 'loadout':
      hud.loadoutOpen = !hud.loadoutOpen;
      hud.menuOpen = false; hud.helpOpen = false; hud.commanderOpen = false;
      if (hud.loadoutOpen) hud.loadoutTab = choice;
      break;
    case 'commander':
      hud.commanderOpen = !hud.commanderOpen;
      hud.menuOpen = false; hud.helpOpen = false; hud.loadoutOpen = false;
      break;
    case 'help': hud.helpOpen = !hud.helpOpen; break;
    case 'start:solo':
      // From the tutorial (or its end screen): a fresh offline war.
      if (tutorial || (source instanceof LocalGame && source.tutorial)) startOffline();
      hud.startOpen = false; setTyping(false); break;
    case 'start:tutorial': startTutorial(); break;
    case 'tut:skip': case 'tut:menu': startOffline(); openLanding(); break;
    case 'start:war':
      hud.notify('Join the War is coming soon');
      break;
    case 'start:multi':
      if (!hud.online) { hud.notify('Private rooms need the game server'); return; }
      hud.startPage = 'multi'; hud.codeEntry = ''; setTyping(true); break;
    case 'start:back': hud.startPage = 'start'; hud.pageAt = 0; setTyping(false); break;
    case 'page:campaign': case 'page:career': case 'page:howto':
      hud.startPage = a.slice(5) as typeof hud.startPage; hud.pageAt = 0; break;
    case 'page:prev': hud.pageAt = Math.max(0, hud.pageAt - 1); break;
    case 'page:next': hud.pageAt++; break;
    case 'home':
      // Pause menu: back to the landing. A room or the tutorial is left; the offline war is kept.
      if (hud.room) { hud.room = ''; setRoomParam(''); startOffline(); }
      else if (tutorial) startOffline();
      openLanding();
      break;
    case 'room:bots': hud.roomBots = !hud.roomBots; break;
    case 'room:create': joinRoom(newRoomCode(), hud.roomBots); void shareInvite(); break;
    case 'room:join': {
      const code = parseRoomCode(hud.codeEntry);
      if (!code) { hud.notify('Room codes have 4 letters'); return; }
      joinRoom(code, true);
      break;
    }
    case 'room:copy': void shareInvite(); break;
    case 'room:leave': leaveRoom(); break;
    case 'lobby:map:prev': case 'lobby:map:next':
      if (source instanceof NetGame && source.lobby) {
        const i = TDM_ARENAS.indexOf(source.lobby.arena), n = TDM_ARENAS.length;
        source.lobbyMap(TDM_ARENAS[((i < 0 ? 0 : i) + (a.endsWith('next') ? 1 : n - 1)) % n]);
      }
      sfx.click();
      return;
    case 'lobby:mode:conquest': case 'lobby:mode:tdm':
      if (source instanceof NetGame) {
        // TDM is 3v3: the server refuses it with more than 6 in the room.
        if (a === 'lobby:mode:tdm' && (source.lobby?.players.length ?? 0) > TUNE.tdm.perSide * 2) hud.notify(`TDM is ${TUNE.tdm.perSide}v${TUNE.tdm.perSide}: ${TUNE.tdm.perSide * 2} players at most`);
        else source.lobbyMode(a === 'lobby:mode:tdm' ? 'tdm' : 'conquest');
      }
      break;
    case 'lobby:bots': if (source instanceof NetGame && source.lobby) source.lobbyBots(!source.lobby.bots); break;
    case 'lobby:team:1': case 'lobby:team:2': if (source instanceof NetGame) source.lobbyTeam(a.endsWith('2') ? 2 : 1); break;
    case 'lobby:start': if (source instanceof NetGame) source.lobbyStart(); break;
    case 'sound':
      settings.sound = !settings.sound;
      sfx.setEnabled(settings.sound);
      saveSettings(settings);
      break;
    case 'quality':
      settings.quality = settings.quality === 'high' ? 'low' : 'high';
      scene.setQuality(settings.quality === 'high');
      saveSettings(settings);
      resize();
      break;
    default: return;
  }
  sfx.click();
}
/** Loadout screen picks: lo:tab:i, lo:perk:i, lo:skin:i. Locked picks only say what unlocks them. */
function loadoutAction(a: string) {
  const [, what, n] = a.split(':');
  const i = Number(n);
  if (what === 'tab') {
    const t = VEHICLE_TYPES[i];
    if (t) hud.loadoutTab = t;
    sfx.click();
    return;
  }
  if (what !== 'perk' && what !== 'skin' && what !== 'alt') return;
  const tdm = isTdm();
  if (tdm && what === 'alt') {
    // TDM alternates are all free (owner, 10 Dec 2026).
    if (!TDM_ALTS.includes(i)) return;
    progress.tdm.alt = i;
    saveProgress(progress);
    source.choose(loadout());
    sfx.click();
    return;
  }
  const t = tdm ? 'tank' : hud.loadoutTab;
  const need = unlockLevel(t, what, i);
  if (!Number.isFinite(need)) return;
  if (need > levelOf(progress.xp).level) { hud.notify(`Unlocks at level ${need}`); return; }
  progress.loadouts[t][what] = i;
  saveProgress(progress);
  if (t === choice || tdm) source.choose(loadout());
  sfx.click();
}
const perf: PerfStats = { fps: 0, frameMs: 0, worstMs: 0, hitchesPerSec: 0, renderScale: 1, hudRedrawsPerSec: 0, drawCalls: 0, triangles: 0 };
mountDebugPanel(() => { if (source instanceof LocalGame) startOffline(); }, () => { if (source instanceof LocalGame) source.selfDestruct(); }, perf);

let perfAt = performance.now(), perfFrames = 0, perfRedraws = 0, perfWorst = 0, perfHitches = 0;
function perfTick(now: number, frameMs: number) {
  perfFrames++;
  perfWorst = Math.max(perfWorst, frameMs);
  if (frameMs > 25) perfHitches++;
  if (now - perfAt < 500) return;
  const sec = (now - perfAt) / 1000;
  perf.fps = Math.round(perfFrames / sec);
  perf.frameMs = Math.round(adapt.ema * 10) / 10;
  perf.worstMs = Math.round(perfWorst);
  perf.hitchesPerSec = Math.round((perfHitches / sec) * 10) / 10;
  perfWorst = 0; perfHitches = 0;
  perf.renderScale = worldScale;
  perf.hudRedrawsPerSec = Math.round((hud.redraws - perfRedraws) / sec);
  perf.drawCalls = renderer.info.render.calls;
  perf.triangles = renderer.info.render.triangles;
  perfAt = now; perfFrames = 0; perfRedraws = hud.redraws;
}

const adapt = { ema: 16.7, t: 0, start: performance.now(), good: 0, drop: null as null | { ema: number; scale: number }, holdUntil: 0 };
/** Once a second: lower the 3D resolution while frames are slow, raise it while there is headroom. */
function adaptResolution(frameMs: number, dt: number, now: number) {
  adapt.ema += (Math.min(100, frameMs) - adapt.ema) * 0.05;
  adapt.t += dt;
  if (adapt.t < 1 || now - adapt.start < 4000) return;
  adapt.t = 0;
  // 60 Hz frames are 16.7 ms: slower than about 58 fps lowers the resolution; frames at the refresh rate
  // (or faster, on 90/120 Hz screens) let it climb back.
  const slow = adapt.ema > 17.8, fast = adapt.ema < 17.0;
  if (adapt.drop) {
    // The last drop did not help: undo it and leave the resolution alone for a while.
    if (adapt.ema > adapt.drop.ema * 0.95) { worldScale = adapt.drop.scale; adapt.holdUntil = now + 30000; resizeScene(); }
    adapt.drop = null;
    return;
  }
  if (slow && worldScale > MIN_WORLD_SCALE + 0.01 && now > adapt.holdUntil) {
    adapt.drop = { ema: adapt.ema, scale: worldScale };
    worldScale = Math.max(MIN_WORLD_SCALE, worldScale - 0.1);
    adapt.good = 0;
    resizeScene();
  } else if (fast && worldScale < 1) {
    if (++adapt.good >= 4) { worldScale = Math.min(1, worldScale + 0.1); adapt.good = 0; resizeScene(); }
  } else adapt.good = 0;
}

/** Stick releases and taps waiting for this frame's snapshot (they need your vehicle and targets). */
const fireQueue: string[] = [];
/** After a trigger, the turret keeps aiming at the released point until the shot can leave. */
/** A tap's aim, held a moment so the turret can come round. `id` follows a vehicle (a lock-on
 *  missile has to keep its target in front while the lock builds). */
/** Where a tap aims until its shot (and burst) has left: it follows the tapped unit (`id`, a creep
 *  when `creep`), and lets go TUNE.aim.releaseSec after the burst instead of holding a fixed point. */
let aimLock: { x: number; y: number; until: number; id?: number; creep?: boolean; slot?: Slot; ammo?: number; fired?: boolean } | null = null;

/** Where unit `id` is now (a vehicle, or a creep when `creep`), or undefined once it is gone. */
function unitAt(snap: Snapshot | null, id: number, creep: boolean): { x: number; y: number } | undefined {
  if (!snap) return undefined;
  return creep ? snap.creeps.find((c) => c.id === id) : snap.vehicles.find((v) => v.id === id);
}
/** Your alternate weapon pick (0 standard, 1 the sidegrade), from the game state. */
let myAlt = 0;
/** The last drawn snapshot (for the test hook). */
let lastSnap: Snapshot | null = null;
/** The world point the dragged aim stick points at (what a release fires at). `locked` is always
 *  false now that aim snapping is gone (owner, 6 Dec 2026); the scene still accepts it. */
let stickAim: { x: number; y: number; locked: boolean } | null = null;
let myStats: { key: string; st: VehicleStats } | null = null;

/** Your vehicle's weapons, with its perk and commander applied. */
function myWeapons(me: VVehicle): [WeaponStats & { key: WeaponKey }, WeaponStats & { key: WeaponKey }] {
  const key = `${me.type}:${me.perk}:${me.cmd}`;
  if (myStats?.key !== key) myStats = { key, st: loadoutStats(me.type, me.perk, me.cmd) };
  return [weaponOf(myStats.st, 0), weaponOf(myStats.st, 1, myAlt)];
}

/** How far an aim stick throws: aimed weapons land where the stick says (from the dead zone's edge
 *  to the rim), others fly their full range. */
function stickReach(W: WeaponStats, mag: number): number {
  const dz = TUNE.aim.deadZone;
  return W.toAimPoint ? Math.max(6, W.range * Math.min(1, Math.max(0.1, (mag - dz) / (1 - dz)))) : W.range;
}

/** Standing-building state for tap targeting's line of sight: ids of the fallen ones. */
const fallen = new Set<number>();
/** Enemy vehicles that shot at you lately: vehicle id -> time (ms). */
const threats = new Map<number, number>();
/** The last vehicle a tap picked, kept while it stays a good target (no flip-flopping). */
let tapTarget = 0;

/** Your shots in flight (ids), so their impacts can show a hit marker. */
const myShotIds = new Set<number>();

/** One of your rounds ended here: a hit marker if it landed on an enemy unit, armoured or not
 *  (owner, 9 Dec 2026). The impact sits on the hull, so a unit within its own size of it was hit. */
function noteHit(e: { x: number; y: number; air: boolean }, side: number, snap: Snapshot) {
  for (const v of snap.vehicles) {
    if (v.side === side || (v.type === 'heli') !== e.air) continue;
    const vs = TUNE.vehicles[v.type];
    const reach = Math.max(vs.hullFront ?? vs.radius, vs.hullBack ?? vs.radius, vs.radius) + 0.6;
    if (Math.hypot(v.x - e.x, v.y - e.y) <= reach) { hud.hitMark(e.x, e.y, v.type === 'heli' ? (TUNE.vehicles.heli.altitude ?? 14) : 2); return; }
  }
  if (e.air) return;
  for (const c of snap.creeps) if (c.side !== side && Math.hypot(c.x - e.x, c.y - e.y) <= 1.4) { hud.hitMark(e.x, e.y, 1.2); return; }
}

/** No standing building between two ground points (client copy of the sim's rule). */
function clearLine(x0: number, y0: number, x1: number, y1: number): boolean {
  if (!map) return true;
  for (const b of map.buildings) if (b.kind === 'building' && !fallen.has(b.id) && segRect(x0, y0, x1, y1, b) >= 0) return false;
  return true;
}

/** An enemy shot whose line passes close to you marks the enemy vehicle that fired it as a threat. */
function noteThreat(e: { side: number; x: number; y: number; dx: number; dy: number; dist: number }, me: VVehicle, snap: Snapshot | null, now: number) {
  const t = (me.x - e.x) * e.dx + (me.y - e.y) * e.dy;
  if (t < 0 || t > e.dist + 4) return;
  if (Math.hypot(e.x + e.dx * t - me.x, e.y + e.dy * t - me.y) > 5) return;
  let best = 0, bd = 6;
  for (const v of snap?.vehicles ?? []) {
    if (v.side === e.side && Math.hypot(v.x - e.x, v.y - e.y) < bd) { bd = Math.hypot(v.x - e.x, v.y - e.y); best = v.id; }
  }
  if (best) threats.set(best, now);
}

/**
 * A tap: the best target for this weapon in range, scored on (owner, 6 Dec 2026):
 * how much the weapon is made for it (its damage multiplier), whether it shot at you in the last
 * 4 s, how hurt it is, how close it is, how far the turret has to turn, and whether it is the
 * target you tapped last. Anything behind a standing building is skipped (helis see over them).
 * Splash weapons count the infantry bunched around a soldier.
 */
function autoTarget(me: VVehicle, W: WeaponStats, st: GameState, snap: Snapshot, now: number, commit = true): { x: number; y: number; id: number; creep: boolean } | null {
  let best: { x: number; y: number; id: number; creep: boolean } | null = null, bs = 0, bestId = 0;
  const turnOf = (x: number, y: number) => {
    const a = Math.atan2(y - me.y, x - me.x) - me.turret;
    return Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) / Math.PI;
  };
  const consider = (x: number, y: number, eff: number, hp: number, threat: boolean, sticky: boolean, air: boolean, id: number, creep = false) => {
    if (eff <= 0) return;
    const d = Math.hypot(x - me.x, y - me.y);
    if (d > W.range || d < 2) return;
    if (!air && me.type !== 'heli' && !clearLine(me.x, me.y, x, y)) return;
    const score = eff * (threat ? 2.5 : 1) * (1 + 0.8 * (1 - hp)) * (1 - 0.4 * (d / W.range)) * (1 - 0.35 * turnOf(x, y)) * (sticky ? 1.3 : 1);
    if (score > bs) { bs = score; best = { x, y, id, creep }; bestId = creep ? 0 : id; }
  };
  for (const v of snap.vehicles) {
    if (v.side === st.me.side) continue;
    // Enemy smoke hides what is inside it from tap targeting (aim by hand to shoot into it).
    if (v.type !== 'heli' && snap.smokes.some((m) => m.side === v.side && Math.hypot(m.x - v.x, m.y - v.y) < TUNE.smoke.radius)) continue;
    const recent = (threats.get(v.id) ?? -1e9) > now - 4000;
    consider(v.x, v.y, v.type === 'heli' ? W.vsAir : W.vsGround, v.hp, recent, v.id === tapTarget, v.type === 'heli', v.id);
  }
  if (W.vsCreep > 0) {
    for (const c of snap.creeps) {
      if (c.side === st.me.side) continue;
      let n = 1;
      if (W.splash > 0) for (const o of snap.creeps) if (o !== c && o.side === c.side && Math.hypot(o.x - c.x, o.y - c.y) < W.splash) n++;
      consider(c.x, c.y, W.vsCreep * (1 + 0.3 * (n - 1)), 1, false, false, false, c.id, true);
    }
  }
  if (commit) tapTarget = bestId;
  return best;
}

/** The ground footprint of the shot being aimed (owner, 6 Dec 2026: aiming like Brawl Stars):
 *  aimed shells show a lane to the aim point and their blast circle, straight guns a lane to full
 *  range, spread guns and lock-on missiles a cone, smoke and squads a circle round the vehicle. */
function aimShape(me: VVehicle, W: WeaponStats, slot: Slot, aim: { x: number; y: number; locked: boolean }): Aiming {
  const base = { x0: me.x, y0: me.y, x1: aim.x, y1: aim.y, slot, turret: me.turret, locked: aim.locked, range: W.range, splash: 0, width: 1, radius: 0 };
  if (unaimed(W)) return { ...base, shape: 'self', radius: W.smoke ? TUNE.smoke.radius : 4 };
  if (W.lockSec > 0) return { ...base, shape: 'cone', width: Math.acos(TUNE.aim.lockCos) };
  if (W.toAimPoint) return { ...base, shape: 'lob', splash: Math.max(2, W.splash), width: 0.6 };
  if (W.spread * W.range > 1.6) return { ...base, shape: 'cone', width: W.spread };
  return { ...base, shape: 'strip', width: 1 };
}

function handleFire(a: string, me: VVehicle | undefined, st: GameState | null, snap: Snapshot | null, now: number) {
  if (!me || !st || !snap) return;
  const slot = (a.endsWith('1') ? 1 : 0) as Slot;
  const W = myWeapons(me)[slot];
  // Empty: a dry click and nothing queued (an empty pull used to fire later on its own).
  if (st.me.ammo[slot] < 1) { sfx.dry(); return; }
  let at: { x: number; y: number; id?: number; creep?: boolean } | null = null;
  if (a.startsWith('fire:')) { at = stickAim; if (slot === 0) tutorial?.noteManual(); }
  else if (!unaimed(W)) at = autoTarget(me, W, st, snap, now) ?? { x: me.x + Math.cos(me.turret) * W.range * 0.6, y: me.y + Math.sin(me.turret) * W.range * 0.6 };
  // The aim follows the tapped unit until the shot has gone (a lock-on missile: until it locks and
  // fires). It used to hold the unit's old spot for 2 s, so the turret (and a heli's whole body)
  // swung toward empty ground as you drove past it, then snapped back.
  if (at) aimLock = {
    x: at.x, y: at.y, until: now + (W.lockSec > 0 ? W.lockSec + 1 : 2) * 1000,
    id: at.id || undefined, creep: !!at.creep, slot, ammo: st.me.ammo[slot],
  };
  source.trigger(slot);
}

function currentInput(me: VVehicle | undefined, meX: number, meY: number, now: number, st: GameState | null, snap: Snapshot | null): PlayerInput {
  const mv = intents.move;
  // With no aim and no move input the turret holds its current bearing (it used to swing to 0 rad).
  const hold = me ? me.turret : 0;
  let ax = meX + Math.cos(hold) * 20, ay = meY + Math.sin(hold) * 20;
  stickAim = null;
  if (intents.touch) {
    const d = intents.aimDir;
    if (d && me) {
      const W = myWeapons(me)[intents.aimSlot];
      const reach = stickReach(W, intents.aimMag);
      ax = meX + d.x * reach; ay = meY + d.y * reach;
      stickAim = { x: ax, y: ay, locked: false };
    } else if (aimLock && now < aimLock.until) {
      const t = aimLock.id ? unitAt(snap, aimLock.id, !!aimLock.creep) : undefined;
      if (t) { aimLock.x = t.x; aimLock.y = t.y; }
      // Once the pip has left, keep the aim for the rest of the burst plus releaseSec, then let go.
      if (!aimLock.fired && st && aimLock.slot !== undefined && aimLock.ammo !== undefined && st.me.ammo[aimLock.slot] <= aimLock.ammo - 0.5 && me) {
        const W = myWeapons(me)[aimLock.slot];
        aimLock.fired = true;
        aimLock.until = Math.min(aimLock.until, now + ((W.burst - 1) * W.burstGap + TUNE.aim.releaseSec) * 1000);
      }
      ax = aimLock.x; ay = aimLock.y;
    } else {
      // Left stick only (owner, 9 Dec 2026): a ground vehicle's turret follows the outlined auto
      // target, so a tap fires without the turret coming round; with no target it faces the way you
      // drive. The heli faces where it flies (its whole body turns with the aim).
      const tg = me && me.type !== 'heli' ? scene.currentTarget : null;
      const t = tg ? unitAt(snap, tg.id, tg.creep) : undefined;
      if (t) { ax = t.x; ay = t.y; }
      else if (Math.hypot(mv.x, mv.y) > 0.1) { ax = meX + mv.x * 20; ay = meY + mv.y * 20; }
    }
  } else if (intents.aimScreen) {
    const r = renderer.domElement.getBoundingClientRect();
    const g = scene.groundAt((intents.aimScreen.x / r.width) * 2 - 1, -(intents.aimScreen.y / r.height) * 2 + 1);
    if (g) { ax = g.x; ay = g.y; }
  }
  const alive = !!me;
  return { mx: alive ? mv.x : 0, my: alive ? mv.y : 0, ax, ay, fire: alive && intents.primary, alt: alive && intents.altHeld };
}

let last = performance.now();
let prewarmed = false;
/** On the landing pages and the lobby the battle behind the menu holds still, so frames are drawn
 *  at most this often: half a 60 Hz phone's GPU work while a menu is open. */
const MENU_FPS = 30;
let aimPoint: { x: number; y: number } | null = null;
/** `t`: the frame's vsync time from requestAnimationFrame. Using it (not the moment this code
 *  happens to run) keeps motion steps even from frame to frame. */
function frame(t?: number) {
  const now = t ?? performance.now();
  const menu = hud.startOpen && !intro && !tutorial;
  // 2 ms of slack, so a 60 Hz display does not drop to 20 fps when vsync lands a hair early.
  if (menu && now - last < 1000 / MENU_FPS - 2) { requestAnimationFrame(frame); return; }
  const frameMs = Math.max(0, now - last);
  const dt = Math.min(0.1, frameMs / 1000);
  last = now;
  // Menu frames are slow on purpose: they must not lower the 3D resolution.
  if (!menu) adaptResolution(frameMs, dt, now);

  const actions = drainActions();
  if (intro) {
    // Any tap, click, key or stick skips the intro; nothing else acts until it is over.
    if (actions.length || intents.primary || intents.altHeld || intents.move.x || intents.move.y) intro.skip();
    intro.update(dt);
    if (!intro.active) { intro.dispose(); intro = null; }
  } else for (const a of actions) handleAction(a);
  if (!intro && hintPending) { hintPending = false; hud.showHint(); }

  const st = source.state();
  // A room switching to or from TDM gets the matching loadout.
  if (isTdm() !== lastMode) { lastMode = isTdm(); source.choose(loadout()); }
  myAlt = st?.me.alt ?? 0;
  const snap = source.sample(now);
  lastSnap = snap;
  const me = st && snap ? snap.vehicles.find((v) => v.id === st.me.vehicle) : undefined;
  if (me) {
    if (me.id !== lastVehicle) scene.snapCamera(me.x, me.y);
    focus = { x: me.x, y: me.y };
  }
  lastVehicle = me?.id ?? 0;
  mine = me ? { type: me.type, perk: me.perk, skin: me.skin, cmd: me.cmd, hp: me.hp, heading: me.heading } : null;
  if (st && st.me.vehicle && st.me.vehicle !== lastFrameVehicle) sfx.spawn();
  lastFrameVehicle = st?.me.vehicle ?? 0;
  sfx.lx = focus.x; sfx.ly = focus.y;
  const engineSpeed = me ? Math.hypot(intents.move.x, intents.move.y) : 0;
  sfx.setEngine(me ? me.type : null, engineSpeed);
  for (const a of fireQueue.splice(0)) handleFire(a, me, st, snap, now);
  const input = currentInput(me, focus.x, focus.y, now, st, snap);
  aimPoint = me ? { x: input.ax, y: input.ay } : null;
  if (source instanceof LocalGame) source.paused = hud.startOpen;
  source.update(now, input);

  const reset = source.takeMapReset();
  if (reset) {
    const [left, right] = roundPair(reset.campaign);
    map = reset.arena >= 0 ? buildMap(reset.arena, -1) : buildMap(left, right);
    fallen.clear();
    reset.dir.forEach((d, i) => { if (d >= 0) fallen.add(i); });
    threats.clear();
    scene.loadMap(map, reset.hp, reset.dir);
    hud.setMap(map, reset.dir);
    if (!prewarmed) { scene.prewarm(renderer); prewarmed = true; }
  }
  const meInfo = st ? { player: st.me.player, side: st.me.side, vehicle: st.me.vehicle } : null;
  for (const e of source.takeEvents()) {
    scene.applyEvent(e, focus.x, focus.y);
    if (e.k === 'collapse') fallen.add(e.id);
    if (e.k === 'shot' && st && me && e.side !== st.me.side) noteThreat(e, me, snap, now);
    if (e.k === 'shot' && st && me && e.side === st.me.side && myWeapons(me).some((W) => W.key === e.weapon) && Math.hypot(e.x - focus.x, e.y - focus.y) < 4) {
      myShots++;
      myShotIds.add(e.id);
      if (myShotIds.size > 64) myShotIds.delete(myShotIds.values().next().value!);
    }
    if (e.k === 'boom' && e.shot !== undefined && myShotIds.delete(e.shot) && st && snap) noteHit(e, st.me.side, snap);
    hud.onEvent(e, st, snap);
    if (meInfo) sfx.event(e, meInfo, buildingAt);
    tutorial?.onEvent(e);
    // Practice targets in the tutorial give no XP and do not count on the career.
    if (meInfo && !tutorial) gainXp(xpFor(e, meInfo, me ? { x: me.x, y: me.y } : null, map?.points ?? null));
    if (meInfo && !tutorial) tallyCareer(careerFor(e, meInfo, me ? { x: me.x, y: me.y } : null, map?.points ?? null));
  }

  const aiming = me && stickAim ? aimShape(me, myWeapons(me)[intents.aimSlot], intents.aimSlot, stickAim) : null;
  // On touch, the target a tap on the fire button would shoot wears a red outline (owner, 9 Dec 2026).
  const W0 = me ? myWeapons(me)[0] : null;
  scene.setTarget(intents.touch && me && st && snap && W0 && !stickAim && !unaimed(W0) ? autoTarget(me, W0, st, snap, now, false) : null);
  const ammo = me && st ? { mag: myWeapons(me)[0].mag, ammo: st.me.ammo[0] } : null;
  if (source instanceof NetGame) {
    hud.lobby = source.lobby;
    // The host started (or the war was already on): the lobby closes and the war shows.
    if (hud.startOpen && hud.startPage === 'lobby' && source.started) { hud.startOpen = false; hud.startPage = 'start'; }
    // A TDM round ended and the room went back to its lobby: show it (closing any open panel).
    else if (source.lobby && !source.started && !(hud.startOpen && hud.startPage === 'lobby')) {
      hud.menuOpen = hud.loadoutOpen = hud.commanderOpen = false;
      hud.startOpen = true; hud.startPage = 'lobby';
    }
  }
  scene.update(dt, snap, st && st.mode !== 'tdm' ? st.points : null, st?.me.vehicle ?? 0, focus, intents.touch ? null : aimPoint, st?.me.side ?? 0, aiming, ammo, st?.me.lock ? { id: st.me.lock, t: st.me.lockT } : null);
  renderer.info.reset();
  scene.beforeRender(renderer);
  // While the title intro plays it is drawn in place of the battlefield.
  const view = intro ? intro.scene : scene.scene, eye = intro ? intro.camera : scene.camera;
  if (sceneTarget) {
    renderer.setRenderTarget(sceneTarget);
    renderer.clear();
    renderer.render(view, eye);
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(blitScene, blitCamera);
  } else {
    renderer.clear();
    renderer.render(view, eye);
  }
  hud.title = intro?.overlay() ?? null;
  if (tutorial && st) {
    // Desktop: every mouse shot is aimed by hand.
    if (!intents.touch && intents.primary) tutorial.noteManual();
    tutorial.update(st, me, map);
  }
  hud.tutorial = tutorial ? tutorial.prompt(intents.touch, map) : null;
  hud.draw(st, snap, map, (x, y, h) => scene.project(x, y, h), intents.touch, intents.touch ? null : intents.aimScreen);
  renderer.clearDepth();
  renderer.render(hud.scene, hud.camera);
  perfTick(now, frameMs);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

/** Add XP, save at once (repo persistence rule) and tell the HUD (gain toast, level-up). */
/** Career numbers (Career page): one event can add to more than one (a won round). */
function tallyCareer(k: ReturnType<typeof careerFor>) {
  if (!k) return;
  for (const key of Array.isArray(k) ? k : [k]) progress.stats[key]++;
  saveProgress(progress);
}

function gainXp(g: { xp: number; reason: string } | null) {
  if (!g || g.xp <= 0) return;
  const before = levelOf(progress.xp).level;
  progress.xp += g.xp;
  saveProgress(progress);
  hud.onXp(g, before, levelOf(progress.xp).level);
}

function buildingAt(id: number) {
  const b = scene.buildings?.city[id];
  return b ? { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, size: Math.max(b.x1 - b.x0, b.y1 - b.y0), kind: b.kind } : null;
}

// Test hook for the Playwright check (read-only state).
(window as unknown as { __warfield: () => unknown }).__warfield = () => {
  const st = source.state();
  return {
    online: st?.online ?? false, state: st, tickHz: TUNE.net.tickHz, focus, map: scene.mapKey, buildings: scene.buildings?.city.length ?? 0,
    intro: !!intro, introLogo: intro?.overlay()?.logo ?? 0, introT: intro instanceof ConvoyIntro ? intro.time : 0, startOpen: hud.startOpen, startPage: hud.startPage, buttons: hud.buttonList, paused: source instanceof LocalGame && source.paused, tutorial: hud.tutorial, simT: source instanceof LocalGame ? source.simTime : 0, room: hud.room, codeEntry: hud.codeEntry, lobby: hud.lobby, mode: st?.mode, timeLeft: st?.timeLeft,
    menuOpen: hud.menuOpen, loadoutOpen: hud.loadoutOpen, commanderOpen: hud.commanderOpen, commander, myShots, helpOpen: hud.helpOpen, settings: { ...settings }, audio: sfx.running, choice, loadout: loadout(), mine, xp: progress.xp, level: levelOf(progress.xp).level,
    helis: (lastSnap?.vehicles ?? []).filter((v) => v.type === 'heli' && v.side !== st?.me.side).map((v) => Math.round(Math.hypot(v.x - focus.x, v.y - focus.y))),
    own: (() => { const v = lastSnap?.vehicles.find((q) => q.id === st?.me.vehicle); return v ? { x: v.x, y: v.y, turret: v.turret, heading: v.heading } : null; })(),
    target: scene.currentTarget, hitMarks: hud.hitCount, follow: scene.followMarks(st?.me.vehicle ?? 0), pads: hud.pads,
    perf: { ...perf }, drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, puffs: scene.fx.puffCount, shadows: scene.qualityHigh,
  };
};
