// Warfield client. No lobby: on load it joins the live war on the server, or, if the server does
// not answer in time (or with ?offline=1), starts an offline war already in progress with bots.
import * as THREE from 'three';
import { TUNE, VEHICLE_TYPES, stats } from '../sim/tune';
import type { PlayerInput } from '../sim/world';
import { BASES, buildMap, type GameMap } from '../sim/map';
import { roundPair } from '../sim/campaign';
import { WarScene } from './render/scene3d';
import { Hud } from './render/hud';
import { bindDevices, drainActions, intents } from './input/intents';
import { LocalGame } from './localGame';
import { NetGame, serverUrl } from './net/client';
import { mountDebugPanel } from './debug/panel';
import { loadChoice, loadOfflineCampaign, loadSettings, saveChoice, saveOfflineCampaign, saveSettings } from './save';
import { sfx } from './audio/sfx';
import type { GameSource } from './view';

// Pixel ratio cap per graphics setting (repo DPR rule): sharp on phones without paying for 3x.
const MAX_PIXEL_RATIO = { high: 2, low: 1.5 };
const app = document.getElementById('app')!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.autoClear = false;
renderer.info.autoReset = false;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
app.appendChild(renderer.domElement);

const scene = new WarScene();
const hud = new Hud();
const params = new URLSearchParams(location.search);
let choice = loadChoice();
let source: GameSource;
let focus = { x: BASES[1].x, y: BASES[1].y };
let lastVehicle = 0;
let map: GameMap | null = null;
const settings = loadSettings();
hud.settings = settings;
sfx.enabled = settings.sound;
scene.setQuality(settings.quality === 'high');
let lastFrameVehicle = 0;
/** Shots fired by your own vehicle (read by the controls test). */
let myShots = 0;

function startOffline(note = '') {
  source?.dispose();
  // ?front=0..6 starts the offline war at that front (playtesting a district pair); it is not saved
  // until a round there ends.
  const campaign = loadOfflineCampaign();
  const front = Number(params.get('front'));
  if (params.has('front') && Number.isInteger(front) && front >= 0 && front <= 6) campaign.front = front;
  source = new LocalGame(Number(params.get('seed')) || Math.floor(Math.random() * 1e9), choice, campaign, saveOfflineCampaign);
  hud.status = note;
}

function start() {
  const url = serverUrl();
  if (params.get('offline') === '1' || !url) { startOffline(); return; }
  const net = new NetGame(url, choice, (reason) => {
    // Never leave the player waiting: fall back to the offline war.
    if (source === net) startOffline(`Server unavailable (${reason}): playing offline with bots`);
  });
  source = net;
}
start();

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO[settings.quality]);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h);
  scene.setAspect(w / h);
  hud.resize(w, h, dpr);
}
window.addEventListener('resize', resize);
resize();

bindDevices(renderer.domElement, (x, y) => hud.hitTest(x, y), () => sfx.unlock());

/** UI actions from the HUD buttons and keys (intent layer). */
function handleAction(a: string) {
  if (a.startsWith('choose:')) {
    const t = VEHICLE_TYPES[Number(a.slice(7))];
    if (!t) return;
    choice = t;
    saveChoice(t);
    source.choose(t);
    sfx.click();
    return;
  }
  switch (a) {
    case 'menu': hud.menuOpen = !hud.menuOpen; hud.helpOpen = false; break;
    case 'close': case 'outside': hud.menuOpen = false; hud.helpOpen = false; break;
    case 'help': hud.helpOpen = !hud.helpOpen; break;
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
mountDebugPanel(() => { if (source instanceof LocalGame) startOffline(); }, () => { if (source instanceof LocalGame) source.selfDestruct(); });

function currentInput(meX: number, meY: number, alive: boolean, range: number): PlayerInput {
  const mv = intents.move;
  let ax = meX + 20, ay = meY;
  if (intents.touch) {
    const d = intents.aimDir;
    if (d) { ax = meX + d.x * range * 0.75; ay = meY + d.y * range * 0.75; }
    else if (Math.hypot(mv.x, mv.y) > 0.1) { ax = meX + mv.x * 20; ay = meY + mv.y * 20; }
  } else if (intents.aimScreen) {
    const r = renderer.domElement.getBoundingClientRect();
    const g = scene.groundAt((intents.aimScreen.x / r.width) * 2 - 1, -(intents.aimScreen.y / r.height) * 2 + 1);
    if (g) { ax = g.x; ay = g.y; }
  }
  return { mx: alive ? mv.x : 0, my: alive ? mv.y : 0, ax, ay, fire: alive && intents.primary };
}

let last = performance.now();
let aimPoint: { x: number; y: number } | null = null;
function frame() {
  const now = performance.now();
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;

  for (const a of drainActions()) handleAction(a);

  const st = source.state();
  const snap = source.sample(now);
  const me = st && snap ? snap.vehicles.find((v) => v.id === st.me.vehicle) : undefined;
  if (me) {
    if (me.id !== lastVehicle) scene.snapCamera(me.x, me.y);
    focus = { x: me.x, y: me.y };
  }
  lastVehicle = me?.id ?? 0;
  if (st && st.me.vehicle && st.me.vehicle !== lastFrameVehicle) sfx.spawn();
  lastFrameVehicle = st?.me.vehicle ?? 0;
  sfx.lx = focus.x; sfx.ly = focus.y;
  const engineSpeed = me ? Math.hypot(intents.move.x, intents.move.y) : 0;
  sfx.setEngine(me ? me.type : null, engineSpeed);
  const input = currentInput(focus.x, focus.y, !!me, me ? stats(me.type).range : 50);
  aimPoint = me ? { x: input.ax, y: input.ay } : null;
  source.update(now, input);

  const reset = source.takeMapReset();
  if (reset) {
    const [left, right] = roundPair(reset.campaign);
    map = buildMap(left, right);
    scene.loadMap(map, reset.hp, reset.dir);
    hud.setMap(map, reset.dir);
  }
  const meInfo = st ? { player: st.me.player, side: st.me.side, vehicle: st.me.vehicle } : null;
  for (const e of source.takeEvents()) {
    scene.applyEvent(e, focus.x, focus.y);
    if (e.k === 'shot' && st && e.side === st.me.side && st.me.vehicle && Math.hypot(e.x - focus.x, e.y - focus.y) < 6) myShots++;
    hud.onEvent(e, st, snap);
    if (meInfo) sfx.event(e, meInfo, buildingAt);
  }

  scene.update(dt, snap, st?.points ?? null, st?.me.vehicle ?? 0, focus, intents.touch ? null : aimPoint);
  renderer.info.reset();
  renderer.clear();
  renderer.render(scene.scene, scene.camera);
  hud.draw(st, snap, map, (x, y, h) => scene.project(x, y, h), intents.touch);
  renderer.clearDepth();
  renderer.render(hud.scene, hud.camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function buildingAt(id: number) {
  const b = scene.buildings?.city[id];
  return b ? { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, size: Math.max(b.x1 - b.x0, b.y1 - b.y0) } : null;
}

// Test hook for the Playwright check (read-only state).
(window as unknown as { __warfield: () => unknown }).__warfield = () => {
  const st = source.state();
  return {
    online: st?.online ?? false, state: st, tickHz: TUNE.net.tickHz, focus, map: scene.mapKey, buildings: scene.buildings?.city.length ?? 0,
    menuOpen: hud.menuOpen, myShots, helpOpen: hud.helpOpen, settings: { ...settings }, audio: sfx.running, choice,
    drawCalls: renderer.info.render.calls, triangles: renderer.info.render.triangles, puffs: scene.fx.puffCount, shadows: scene.qualityHigh,
  };
};
