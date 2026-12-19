import Phaser from 'phaser';
import { clientTune } from './clientTune';
import { DEBUG, DPR, PX, logicalSize, placeContainer, refreshDpr, refreshSideways, sideways } from './base';
import { intents } from './input/intents';
import { BootScene } from './scenes/boot';
import { MenuScene } from './scenes/menu';
import { FlightScene } from './scenes/flight';
import { HangarScene } from './scenes/hangar';
import { RigReviewScene } from './scenes/rigReview';
import { ArenaLobbyScene } from './scenes/arenaLobby';
import { LessonsScene } from './scenes/lessons';
import { PadCursorScene } from './scenes/padCursor';
import { FlightMenuScene } from './scenes/flightMenu';
import { FeedbackScene } from './scenes/feedback';
import { audioWaiting, installAudioUnlock, unlockAudio } from './audio/sfx';
import { installErrorReporting } from './net/errorReport';
import { installTextGuard } from './perf/textGuard';
import { mountDebugPanelIfRequested } from './debug/debugPanel';
import { quality } from './render/quality';
import { shipArtStatus } from './render/shipArt';
import { rockCoverage } from './render/rockPainted';
import { TUNE } from '../sim/tune';
import { topSpeed } from '../sim/ship';

// The pixel buffer is logical size x DPR; Scale zoom of 1/DPR shows it at CSS size,
// and every scene's camera zoom of DPR maps logical coordinates back onto it.
const app = document.getElementById('app') as HTMLElement;
placeContainer(app);
// WebGL2 when the browser has it (owner, 29 November 2026): the 3D rocks (render/rocks3d.ts) share
// Phaser's context, and Three.js needs WebGL2. Phaser takes the context as given; the attributes match
// the ones Phaser asks for itself. Without WebGL2 Phaser picks as before.
const MIN_LAYOUT = 16;
const rendererOptions = new URLSearchParams(location.search);
const forceCanvas = rendererOptions.get('renderer') === 'canvas';
let game!: Phaser.Game;

/**
 * Builds the game once the frame has a real size. The itch.io iframe on phones starts at 0x0, and
 * WebGL cannot create its render targets at that size: the boot threw "Framebuffer status: Incomplete
 * Attachment", the startup guard reloaded in Canvas mode, and phones lost the 3D rocks and ship
 * outlines (owner report, 13 December 2026). Until then nothing runs; the next resize starts it.
 */
function start(): void {
  const { w, h } = logicalSize();
  if (game || w < MIN_LAYOUT || h < MIN_LAYOUT) return;
  placeContainer(app);
  installTextGuard();
  const canvas = document.createElement('canvas');
  const gl2 = forceCanvas || rendererOptions.get('rocks3d') === '0' ? null : canvas.getContext('webgl2', { alpha: false, depth: true, antialias: true, premultipliedAlpha: true, stencil: true, preserveDrawingBuffer: false, powerPreference: 'default' });
  game = new Phaser.Game({
    ...(gl2 ? { type: Phaser.WEBGL, canvas, context: gl2 as unknown as CanvasRenderingContext2D } : { type: forceCanvas ? Phaser.CANVAS : Phaser.AUTO }),
    parent: 'app',
    width: Math.round(w * PX),
    height: Math.round(h * PX),
    backgroundColor: '#05070d',
    scale: { mode: Phaser.Scale.NONE, zoom: 1 / DPR },
    // Phaser input is off: all input goes through the intent layer.
    input: { mouse: false, touch: false, keyboard: false, gamepad: false },
    render: { antialias: true, roundPixels: false },
    scene: [BootScene, MenuScene, FlightScene, HangarScene, RigReviewScene, ArenaLobbyScene, LessonsScene, FlightMenuScene, FeedbackScene, PadCursorScene],
  });
  lastLayout = { w, h, sideways: sideways() };
  game.events.once(Phaser.Core.Events.READY, () => {
    intents.attach(game.canvas);
    // Last input wins: scenes that lay out once rebuild for the new device's buttons and prompts. The
    // rebuild waits until the scenes have handled this frame, so the tap or click that switched the
    // device still lands on the button it was aimed at in the old layout.
    intents.onDeviceChange(() => { deviceChanged = true; });
  });
  let deviceChanged = false;
  let padPressSeen = -Infinity;
  game.events.on(Phaser.Core.Events.POST_STEP, () => {
    if (!deviceChanged) return;
    deviceChanged = false;
    game.events.emit('inputdevice');
  });
  // Gamepads are polled, not evented: read them once per frame before the scenes update. Flight says
  // itself whether its end-of-run screen wants the cursor; every other scene is a menu.
  game.events.on(Phaser.Core.Events.PRE_STEP, (_time: number, delta: number) => {
    if (!game.scene.isActive('flight')) intents.padMenu = true;
    intents.pollPads(Math.min(delta, 100));
    // A pad press may start sound where the browser counts it as a gesture (owner, 19 December 2026:
    // no sound on a controller); elsewhere the pad cursor scene shows a hint to click once.
    if (intents.pad && intents.padPressAt > padPressSeen) { padPressSeen = intents.padPressAt; if (audioWaiting()) unlockAudio(); }
    if (intents.pad && !game.scene.isActive('pad-cursor')) game.scene.run('pad-cursor');
  });
  game.events.on(Phaser.Core.Events.POST_RENDER, reportFirstGameFrame);
}
function reportFirstGameFrame(): void {
  if (!game.scene.isActive('menu') && !game.scene.isActive('flight') && !game.scene.isActive('rig-review')) return;
  game.events.off(Phaser.Core.Events.POST_RENDER, reportFirstGameFrame);
  window.dispatchEvent(new Event('steroids:ready'));
}

installAudioUnlock();
installErrorReporting(() => game?.scene.getScenes(true).map((s) => s.scene.key).join('+') || 'boot');
let lastLayout = { ...logicalSize(), sideways: sideways() };
function fit(): void {
  if (!game) { refreshDpr(); refreshSideways(); start(); return; }
  const dprChanged = refreshDpr();
  if (dprChanged) game.scale.setZoom(1 / DPR);
  refreshSideways();
  const { w, h } = logicalSize();
  const turned = sideways();
  // A frame not laid out yet (the itch.io iframe at boot can report 0x0) is not a real size: wait for
  // the next resize rather than laying every scene out at zero (black-screen report, 12 December 2026).
  if (w < MIN_LAYOUT || h < MIN_LAYOUT) return;
  if (w === lastLayout.w && h === lastLayout.h && turned === lastLayout.sideways && !dprChanged) return;
  if (w !== lastLayout.w || h !== lastLayout.h || turned !== lastLayout.sideways) intents.resetViewport();
  lastLayout = { w, h, sideways: turned };
  placeContainer(app);
  game.scale.resize(Math.round(w * PX), Math.round(h * PX));
  game.events.emit('dpr');
}
window.addEventListener('resize', fit);
// A text field closing ends the hold on the quarter turn (base.refreshSideways).
window.addEventListener('focusout', () => setTimeout(fit, 0));
function watchDpr(): void {
  matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener(
    'change',
    () => {
      fit();
      watchDpr();
    },
    { once: true },
  );
}
watchDpr();
start();

function flight(): FlightScene | null {
  if (!game) return null; // the frame has no size yet (start)
  const s = game.scene.getScene('flight') as FlightScene | null;
  return s && game.scene.isActive('flight') ? s : null;
}

function stats(): Record<string, unknown> {
  const n = flight()?.net, q = quality.stats();
  return {
    status: n?.status ?? 'menu',
    rttMs: Math.round(n?.rttMs ?? 0),
    pending: n?.pendingCount ?? 0,
    correction: Number((n?.lastCorrection ?? 0).toFixed(2)),
    remotes: n?.remoteCount ?? 0,
    interpDelayMs: Math.round(n?.interpDelay ?? 0),
    snapshots: n?.snapshots ?? 0,
    kBytesIn: Number(((n?.bytesIn ?? 0) / 1024).toFixed(1)),
    inputSeq: n?.inputSeq ?? 0,
    lastAck: n?.lastAck ?? 0,
    serverTick: n?.serverTick ?? 0,
    fps: q.fps,
    frameP95Ms: q.p95Ms,
    quality: q.tier,
    qualityDrops: q.drops,
  };
}

if (new URLSearchParams(location.search).get('rigReview') !== '1') mountDebugPanelIfRequested(stats);

// Handle for the Playwright check (debug builds only).
if (DEBUG) {
  Object.assign(window, {
    __steroids: {
      stats,
      scene: () => (flight() ? 'flight' : !game || game.scene.isActive('boot') ? 'boot' : 'menu'),
      shipArt: () => shipArtStatus,
      /** Debug-only visual compatibility switch; server gameplay remains authoritative. */
      renderTune: () => clientTune.render,
      /** Debug only: level card timings, so a check can slow the slide and wave. */
      levelTune: () => clientTune.levelNudge,
      /** Debug only: net smoothing settings, so a check can compare the old fixed delay with the adaptive one. */
      netTune: () => clientTune.net,
      scheme: () => intents.scheme,
      /** Debug only: the input device in use, whether the gamepad drives the menu cursor, and the cursor. */
      input: () => ({ device: intents.device, padMenu: intents.padMenu, cursor: intents.cursor, heading: flight()?.net.predicted?.heading ?? null }),
      light: () => flight()?.lighting() ?? null,
      arena: () => flight()?.net.arena ?? null,
      /** Debug only: the chat panel's boxes (typing box, SEND, feed lines to tap, the popup's buttons). */
      chat: () => flight()?.chatDebug() ?? null,
      station: () => { const f = flight(); return f ? { shown: f.stationShown(), orient: f.stationOrientation() } : null; },
      /** Debug only: add a kill feed line on this client, to review its look. */
      fakeKillFeed: (killer: string, victim: string, killerSide: number, victimSide: number, weapon: 'gun' | 'missile' | 'mine' | 'chain' | 'ram' | 'rock' | 'turret' = 'gun') => { const n = flight()?.net; if (n) n.killFeed = [...n.killFeed, { killerId: -1, killer, killerSide, victimId: -1, victim, victimSide, weapon, at: performance.now() }].slice(-5); },
      /** Debug only: pin a staged Arena state on this client, to review the summary without a full round. */
      stageArena: (v: unknown) => { const n = flight()?.net; if (n) Object.defineProperty(n, 'arena', { get: () => v, set: () => {}, configurable: true }); },
      rocks: () => flight()?.rockMode() ?? null,
      roster: () => [...(flight()?.net.roster.values() ?? [])],
      board: () => flight()?.boardOrder() ?? [],
      /** Debug only: bump a player's kills on this client, to review the leaderboard animation. */
      fakeKill: (id: number) => {
        const r = flight()?.net.roster.get(id);
        if (r) r.kills++;
      },
      death: () => flight()?.net.death ?? null,
      deathButtons: () => flight()?.deathButtonZones() ?? [],
      explosions: () => flight()?.explosionCount() ?? 0,
      pickups: () => flight()?.net.pickups.size ?? 0,
      pickupList: () => [...(flight()?.net.pickups.values() ?? [])],
      shieldHits: () => flight()?.shieldHitCount ?? 0,
      rams: () => flight()?.ramCount ?? 0,
      dashChargeFrames: () => flight()?.dashChargeFrames ?? 0,
      /** Debug only: an explosion at your ship, to review the effect. */
      boom: () => flight()?.debugExplosion(),
      /** Debug only: a missile blast beside your ship (no damage), to review the ground light and ripple. */
      blast: (dx?: number, dy?: number, ms?: number, follow?: boolean) => flight()?.debugBlast(dx, dy, ms, follow),
      groundFx: () => flight()?.groundFx() ?? null,
      quality: () => quality.stats(),
      /** Debug only: a blocked hit on your ship, to review the shield effect. */
      shieldHit: (angle?: number) => flight()?.debugShieldHit(angle),
      nameBox: () => (game.scene.getScene('menu') as MenuScene).nameBox,
      /** Debug-only menu handle for map selection, resize and lifecycle checks. */
      lessonsScene: () => game.scene.isActive('lessons') ? game.scene.getScene('lessons') as LessonsScene : null,
      menuScene: () => game.scene.isActive('menu') ? game.scene.getScene('menu') as MenuScene : null,
      reviewScene: () => game.scene.isActive('rig-review') ? game.scene.getScene('rig-review') as RigReviewScene : null,
      menuCredits: () => (game.scene.getScene('menu') as MenuScene).credits,
      hangarButton: () => (game.scene.getScene('menu') as MenuScene).hangarButton,
      hangar: () => { const h = game.scene.getScene('hangar') as HangarScene; return game.scene.isActive('hangar') ? { credits: h.credits, unlocks: h.unlocks, cards: h.cards.map((c) => ({ id: c.u.id, x: c.x, y: c.y })), tabs: h.tabs, subs: h.subTabs, back: h.backButton } : null; },
      accountButton: () => (game.scene.getScene('menu') as MenuScene).accountButton,
      sideways: () => sideways(),
      docked: () => flight()?.net.docked ?? false,
      treasury: () => flight()?.net.treasury ?? null,
      layout: () => flight()?.net.layout ?? null,
      asteroids: () => flight()?.net.asteroidRender().map((r) => ({ id: r.a.id, size: r.a.size, hp: r.a.hp, x: r.x, y: r.y })) ?? [],
      splits: () => flight()?.net.splits ?? 0,
      ordnance: () => [...(flight()?.net.ordnance.values() ?? [])],
      /** Debug only: the flight scene itself, for render checks that stage state. */
      flightScene: () => flight(),
      rockCoverage: () => rockCoverage(),
      weaponButtons: () => ({ missile: intents.missileButton, mine: intents.mineButton }),
      warpButton: () => intents.warpButton,
      bullets: () => flight()?.net.bullets.length ?? 0,
      status: () => flight()?.net.status ?? 'menu',
      zones: () => ({ dash: intents.dashButton, scheme: intents.schemeButton, fire: intents.fireButton }),
      menuButtons: () => (game.scene.getScene('menu') as MenuScene).buttons,
      menuCounts: () => (game.scene.getScene('menu') as MenuScene).countLabels(),
      shareBox: () => (game.scene.getScene('menu') as MenuScene).shareBox,
      own: () => flight()?.net.ownRender() ?? null,
      /** Your ship's top speed now (power lowers it). */
      topSpeed: () => { const o = flight()?.net.predicted; return o ? topSpeed(o.hullMax, TUNE, o.chassis) : 0; },
      corrections: () => ({ ...(flight()?.net.corrections ?? { snapshots: 0, count: 0, max: 0 }) }),
      resetCorrections: () => {
        const n = flight()?.net;
        if (n) n.corrections = { snapshots: 0, count: 0, max: 0 };
      },
      myId: () => flight()?.net.myId ?? 0,
      remotes: () => flight()?.net.remoteRender() ?? [],
    },
  });
}
