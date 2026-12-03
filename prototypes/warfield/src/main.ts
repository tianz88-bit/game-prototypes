// Warfield client. No lobby: on load it joins the live war on the server, or, if the server does
// not answer in time (or with ?offline=1), starts an offline war already in progress with bots.
import * as THREE from 'three';
import { TUNE, VEHICLE_TYPES, stats } from '../sim/tune';
import type { PlayerInput } from '../sim/world';
import { BASES, buildMap, type GameMap } from '../sim/map';
import { roundPair } from '../sim/campaign';
import { WarScene } from './render/scene3d';
import { Hud } from './render/hud';
import { bindDevices, drainChoices, intents } from './input/intents';
import { LocalGame } from './localGame';
import { NetGame, serverUrl } from './net/client';
import { mountDebugPanel } from './debug/panel';
import { loadChoice, loadOfflineCampaign, saveChoice, saveOfflineCampaign } from './save';
import type { GameSource } from './view';

const MAX_PIXEL_RATIO = 2;
const app = document.getElementById('app')!;
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.autoClear = false;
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
  const dpr = Math.min(window.devicePixelRatio || 1, MAX_PIXEL_RATIO);
  renderer.setPixelRatio(dpr);
  renderer.setSize(w, h);
  scene.setAspect(w / h);
  hud.resize(w, h, dpr);
}
window.addEventListener('resize', resize);
resize();

bindDevices(renderer.domElement, (x, y) => hud.hitTest(x, y));
mountDebugPanel(() => { if (source instanceof LocalGame) startOffline(); });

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

  for (const i of drainChoices()) {
    const t = VEHICLE_TYPES[i];
    if (!t) continue;
    choice = t;
    saveChoice(t);
    source.choose(t);
  }

  const st = source.state();
  const snap = source.sample(now);
  const me = st && snap ? snap.vehicles.find((v) => v.id === st.me.vehicle) : undefined;
  if (me) {
    if (me.id !== lastVehicle) scene.snapCamera(me.x, me.y);
    focus = { x: me.x, y: me.y };
  }
  lastVehicle = me?.id ?? 0;
  const input = currentInput(focus.x, focus.y, !!me, me ? stats(me.type).range : 50);
  aimPoint = me ? { x: input.ax, y: input.ay } : null;
  source.update(now, input);

  const reset = source.takeMapReset();
  if (reset) {
    const [left, right] = roundPair(reset.campaign);
    map = buildMap(left, right);
    scene.loadMap(map, reset.hp, reset.dir);
  }
  for (const e of source.takeEvents()) scene.applyEvent(e, focus.x, focus.y);

  scene.update(dt, snap, st?.points ?? null, st?.me.vehicle ?? 0, focus, intents.touch ? null : aimPoint);
  renderer.clear();
  renderer.render(scene.scene, scene.camera);
  hud.draw(st, snap, map, (x, y, h) => scene.project(x, y, h), intents.touch);
  renderer.clearDepth();
  renderer.render(hud.scene, hud.camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Test hook for the Playwright check (read-only state).
(window as unknown as { __warfield: () => unknown }).__warfield = () => {
  const st = source.state();
  return { online: st?.online ?? false, state: st, tickHz: TUNE.net.tickHz, focus, map: scene.mapKey, buildings: scene.buildings?.city.length ?? 0 };
};
