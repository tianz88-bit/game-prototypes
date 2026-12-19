import { ammoPips, mark, pad, slotColour } from '../render/slotArt';
import { discharge, gravity, repair, spreadBolt } from '../render/slotEffects';
import { classicLaser, drawLaserPulse, drawPulseContact } from '../render/laserArt';
import { missileRefillSeconds, mineRefillSeconds } from '../../sim/ship';
import {resourceGlyph,RESOURCE_ART} from '../render/resources';
import { rankPilots, mineralCount } from '../../sim/leaderboard';
import { MissileWake } from '../render/missileWake';
import { drawCombatImpact, drawShieldShatter,drawRamAttack,drawOrdnanceBlast,drawShotFizzle } from '../render/combatEffects';
import { EnergyFx } from '../render/energyFx';
import { CelFx } from '../render/celFx';
import { shipDestructionPose,rollDeathCrash,SHIP_DESTRUCTION_MS } from '../render/shipDestruction';
import type { DeathCrash } from '../render/shipDestruction';
import type { CombatImpact } from '../render/combatEffects';
import {drawEvolve,drawWarpCharge,drawWarpLaunch,drawCapitalEscort,shipTagClearance,EVOLVE_ART_MS,WARP_LAUNCH_ART_MS} from '../render/progressionArt';
import { CombatHud, classicCombatHud } from '../render/combatHud';
import type { CombatHudAnchor } from '../render/combatHud';
import { drawTargetMeter, drawNoseMarker, drawSalvageZoneRing, drawConnectionBanner, drawWeakLink } from '../render/flightIndicators';
import { CombatSprites } from '../render/combatSprites';
import { CrystalChips } from '../render/crystalChips';
import { BuildingRigs } from '../render/buildingRig';
import { Station3D, STATION_REACH, drawFlatStation } from '../render/station3d';
import { OrbitalTransition, remoteArrivalPose } from '../render/orbitalTransition';
import type { OrbitalPose } from '../render/orbitalTransition';
import { drawOrbitalEffects, drawArrivalTrail, drawLandingSpark, LANDING_SPARK_MS } from '../render/orbitalEffects';
import {flightHeader,flightControls,objectiveBox,combatNotice,hintBox,levelStrip} from '../render/hudLayout';
import type { FFDControl } from '../render/shipTilt';
import {configVersion} from '../liveConfig';
// On a planet. The view is centred on your ship. Gameplay is a flat wrapping map; everything is
// drawn through the planet projection (render/planet.ts) so the map reads as a ball seen from above,
// lit by one fixed sun as the planet turns and you travel over it.
import Phaser from 'phaser';
import { TUNE } from '../../sim/tune';
import { PLANETS } from '../../sim/planets';
import type { PlanetId } from '../../sim/planets';
import { TUTORIAL } from '../../sim/planets';
import { CLOSE } from '../../sim/protocol';
import { engineSound, flightMusic, isMuted, play, setMuted, spatial } from '../audio/sfx';
import { guide } from '../tutorial/guide';
import { ContextTips } from '../tutorial/contextTips';
import { primaryLife } from '../../sim/ship';
import { SurvivalRun, clockText } from '../tutorial/survival';
import { veyrProfile } from '../render/veyr';
import { localTransport } from '../tutorial/localServer';
import { maxShield, hullCapacity, shipRadius, powerGrowth, topSpeed, haulBonus, shipVelocity, assistPick, mineralBalance, dashMeter, canDash } from '../../sim/ship';
import { turretMount, turretCount } from '../../sim/turrets';
import { BATTLECRUISER, MISSILE_CRUISER, CARRIER, isCapital, chassisStats, upgradeTotal,GUNS } from '../../sim/chassis';
import { SHOP_ITEMS, SHOP_TIERS, shopTier } from '../../sim/shop';
import { LevelCardArt } from '../render/levelCardArt';
import type { CardFace } from '../render/levelCardArt';
import { cardText, pendingPicks, levelsEarned } from '../../sim/levels';
import { RunResults, runBests } from '../render/runResults';
import type { RunSummary, ResultsButton } from '../render/runResults';
import { ensureAccount } from '../net/account';
import { cruiserTraits } from '../render/evolutionCard';
import { SLOTS, isEvolveCard, weaponIn, offeredVariant } from '../../sim/weapons';
import { nextUnlock } from '../../sim/unlocks';
import type { ShipState } from '../../sim/ship';
import { wrap, wrapDelta, angleDelta } from '../../sim/wrap';
import { DEBUG, DEBUG_ROTATION, logicalSize, toCss } from '../base';
import { clientTune } from '../clientTune';
import { intents } from '../input/intents';
import { NetClient, closeReason } from '../net/client';
import { reportError } from '../net/errorReport';
import type { NetFx } from '../net/client';
import { CLANS, clanName, planetClan, isWarPlanet, isArenaPlanet, isTeamPlanet } from '../../sim/planets';
import { isDocked, padUnder, insideDome } from '../../sim/clanBase';
import { fitCamera, text, versionStamp } from './common';
import { ShipView } from '../render/shipView';
import {gunTint,gunScale} from '../render/laserArt';
import { escorts,shipArtStatus,buildShadow,CALIBRATION,SHADOW_ANCHOR } from '../render/shipArt';
import { horizonDistance, lightingRadius, planetFrame, projectOffset, shipShadow, sunState } from '../render/planet';
import type { PlanetFrame } from '../render/planet';
import { PlanetGround, type GroundLight, type GroundRing } from '../render/planetGround';
import { quality } from '../render/quality';
import { buildingStackLean, towerMuzzle, towerLaunchWeight } from '../render/buildingGeometry';
import { drawClanBase, styleClanBanner } from '../render/clanBaseArt';
import { Explosion } from '../render/explosion';
import { loadSave, recordRun, pilotName, writeSave } from '../save';
import { objectiveTag } from '../tutorial/objectiveTags';
import { findRun } from '../net/tabRun';
import type { ShipPlacement } from '../render/shipView';
import { missileLock,missileStructureLock } from '../../sim/ordnance';
import { UI, css, panel, flightButton, controlClearRight } from '../render/ui';
import { unlockById } from '../../sim/unlocks';
import type { Look } from '../../sim/unlocks';
import { drawOrdnance, drawExplosionCore, drawBullet, drawDrone, drawHitSpark } from '../render/worldArt';
import { PixelRocks } from '../render/rockPixels';
import { PaintedRocks, paintedRocksReady } from '../render/rockPainted';
import { ProjectedRocks, Rocks3D, rocks3dAvailable } from '../render/rocks3d';
import { asteroidRadius } from '../../sim/asteroids';
import type { FlightMenuData } from './flightMenu';
import { KillFeed } from '../render/killFeed';
import { QuickChatView } from '../render/quickChat';
import type { QuickPick, FeedLine, FeedHit, PopupButton, Rect } from '../render/quickChat';
import { quickText } from '../../sim/quickChat';
import { chatPlanet, isTavern } from '../../sim/planets';

const W = TUNE.world.width;
const H = TUNE.world.height;
const SPACE = 0x060b17;

/** How long a target's health bar stays after your last hit on it. */
const TARGET_BAR_MS = 5000;
/** Shield hit sounds: one server tick's shield damage below this is silent (turrets 1.2, CIWS 2.5, base turrets 6). */
const SHIELD_SFX_MIN_DAMAGE = 10;
/** Shield hit sounds play at this share of their earlier volume (owner, 17 Dec 2026). */
const SHIELD_SFX_VOLUME = 0.55;

/** Placeholder clan planet skins (owner, Clan planets v0): the ground tinted in the clan's hue. */
const PLANET_TINT: Record<number, [number, number, number]> = { 1: [1.35, 0.72, 0.74], 2: [0.55, 0.82, 1.55] };

/**
 * The chat typing box: one see-through field over the canvas-drawn box in the chat panel, like the
 * pilot-name field (menu.ts), so phones open their keyboard. The canvas draws the text and caret.
 */
let chatInput: HTMLInputElement | null = null;
let chatKeys: ((e: KeyboardEvent) => void) | null = null;
function chatField(): HTMLInputElement {
  if (!chatInput) {
    const f = document.createElement('input');
    f.type = 'text';
    f.maxLength = TUNE.chat.maxChars;
    f.autocomplete = 'off';
    f.spellcheck = true;
    f.enterKeyHint = 'send';
    f.setAttribute('aria-label', 'Chat message');
    f.style.cssText =
      'position:fixed;display:none;margin:0;padding:0;border:0;outline:none;background:transparent;' +
      'color:transparent;caret-color:transparent;font-size:16px;z-index:5;touch-action:manipulation;';
    f.addEventListener('keydown', (e) => chatKeys?.(e));
    // Keys held when the box took the keyboard would never see their key-up (intents.onKey skips fields).
    f.addEventListener('focus', () => intents.releaseKeys());
    (document.getElementById('app') ?? document.body).appendChild(f);
    chatInput = f;
  }
  return chatInput;
}
const TOUCH_CHAT_RADIUS = 24;
const touchChatY = (h: number): number => Math.round(h / 2);

/** The pad shares the touch-control styling, with a separate unread lamp. */
function drawChatPad(g: Phaser.GameObjects.Graphics, x: number, y: number, open: boolean, unread: boolean): void {
  pad(g, 'chat', x, y, TOUCH_CHAT_RADIUS, 0x94baff, open, true);
  if (unread) {
    g.fillStyle(0x090f1c).fillCircle(x + 16, y - 16, 7);
    g.fillStyle(0xffcb75).fillCircle(x + 16, y - 16, 4.5);
  }
}

/** Left edge of the chat panel from its picks (the open feed keeps clear of it). */
function quickPanelLeft(picks: readonly QuickPick[]): number {
  return picks.length ? Math.min(...picks.map((p) => p.x - p.w / 2)) - 8 : Infinity;
}
function hideChatField(): void {
  if (!chatInput) return;
  chatInput.blur();
  chatInput.style.display = 'none';
  if (intents.textBox?.field === chatInput) intents.textBox = null;
}

export class FlightScene extends Phaser.Scene {
  private energyFx!: EnergyFx;
  private celFx!: CelFx;
  net!: NetClient;
  private planet!: PlanetId;
  private ground!: PlanetGround;
  private frame: PlanetFrame = planetFrame(0, 0, 0, lightingRadius(W), sunState(TUNE.planet.sunAzimuthDeg,TUNE.planet.sunElevationDeg));
  private view = { cx: 0, cy: 0, w: 1, h: 1, k: 1 };
  private rotationDeg = 0;
  private overlay!: Phaser.GameObjects.Graphics;
  private strikeViews=new Map<number,{view:ShipView,shots:number}>();
  private ships = new Map<number, DrawnShip>();
  private status!: Phaser.GameObjects.Text;
  private message!: Phaser.GameObjects.Text;
  private linkText!: Phaser.GameObjects.Text;
  private coords!: Phaser.GameObjects.Text;
  private schemeLabel!: Phaser.GameObjects.Text;
  private world!: Phaser.GameObjects.Graphics;
  /** Ground-level layer for the mineral (hot) zone ring: above the planet surface, below rocks, buildings and ships. */
  private zoneGround!: Phaser.GameObjects.Graphics;
  private ordnanceCues!: Phaser.GameObjects.Graphics;
  /** Native or software 3D, with painted and pixel art for the explicit 2D mode. */
  private rocks!: PixelRocks | PaintedRocks | Rocks3D | ProjectedRocks;
  private hullBorder!: Phaser.GameObjects.Graphics;
  private hullHitAt=-1e9;
  private missileTrails = new Map<number,MissileWake>();
  private mineMotion = new Map<number,{x:number;y:number;movedAt:number}>();
  /** Ground light and ripple lists, rebuilt every frame (feedGround). */
  private readonly groundLights: GroundLight[] = [];
  private readonly groundRings: GroundRing[] = [];
  /** Recent muzzle flashes, lighting the ground for a few frames. */
  private muzzleFlashes: { x: number; y: number; at: number; own: boolean }[] = [];
  private effects: { x: number; y: number; at: number; r: number; ms: number; colour: number; chips?: number; heal?: boolean; sparkAngle?: number; ownHullHit?:boolean; shatter?: boolean; combat?:CombatImpact; heavy?:boolean; fizzle?:{angle:number;colour:number;small:boolean}; progression?:'evolve'|'warp'; palette?:number; followId?:number }[] = [];
  private explosions: Explosion[] = [];
  private dyingShips=new Map<number,{ship:DrawnShip;state:ShipState;at:number;blasts:number;killer:number;x:number;y:number;vx:number;vy:number;crash:DeathCrash}>();
  private deathSeen=new Map<number,number>();
  shipDeathSmall=0;shipDeathFinals=0;ramAttackFrames=0;
  private spentRams=new Set<number>();
  /** Where each ship was last drawn (world), to aim shield hits. */
  private shipAt = new Map<number, { x: number; y: number; chassis: number }>();
  /** Shield hits shown so far (test hook). */
  shieldHitCount = 0;
  ramCount = 0;
  /** Frames the dash charge effect was drawn (test hook). */
  dashChargeFrames = 0;
  /** Name tags under ships, by ship id. */
  private tags = new Map<number, Phaser.GameObjects.Text>();
  /** Leaderboard chips by ship id; each slides to its rank's position. */
  private board = new Map<number, BoardChip>();
  /** Board peek on our kill (drawBoard): our kills last seen, the peek's window in time, and the order before it. */
  private peekKills = -1;
  private peekStart = -1e9;
  private peekUntil = -1e9;
  private peekFrom = 0;
  private peekOld = new Map<number, number>();
  private lastRanks = new Map<number, number>();
  private killFeed: KillFeed | null = null;
  /** Quick chat (owner, 18 December 2026): the pick panel is open, its picks, and the view. */
  private quickChat: QuickChatView | null = null;
  private chatOpen = false;
  private chatReadAt = -Infinity;
  private chatUnread = false;
  private chatPicks: QuickPick[] = [];
  /** Text chat (owner, 18 December 2026): the typing box and SEND in the panel, feed lines to tap, the Mute/Report popup. */
  private chatBox: Rect | null = null;
  private chatSend: Rect | null = null;
  private chatHits: FeedHit[] = [];
  private chatPopup: { mid: number; id: number; name: string; x: number; y: number } | null = null;
  private popupButtons: PopupButton[] = [];
  /** Settings > Chat, read when the run starts and when the in-flight menu closes. */
  private chatSetting = true;
  private mutedPilots = new Set<string>();
  /** Where each ship is on screen this frame (just above it), for quick-chat bubbles. */
  private shipScreen = new Map<number, { x: number; y: number; visible: boolean }>();
  /** How far the board sits below its own top while kill feed rows show above it (eased). */
  private boardShift = 0;
  private boardTitle!: Phaser.GameObjects.Text;
  private combatHud!: CombatHud;
  private contextTips?:ContextTips;
  private hudAnchor:CombatHudAnchor={x:0,y:0,radius:40,visible:false};
  private combatSprites!: CombatSprites;
  private crystalChips!:CrystalChips;
  private buildingRigs!:BuildingRigs;
  /** Space Tavern centrepiece (owner, 18 December 2026): the 3D station, or a flat stand-in without WebGL2. */
  private station:Station3D|null=null;
  private stationFlat:Phaser.GameObjects.Graphics|null=null;
  /** Last view centre the station rolled from (null until the first frame, and after a jump). */
  private stationFrom:{x:number;y:number}|null=null;
  private orbital=new OrbitalTransition();
  private orbit:OrbitalPose=this.orbital.update(0,false,false,false);
  private remoteArrivals=new Map<number,{settledAt:number}>();
  private orbitalUi=new Map<Phaser.GameObjects.GameObject & {alpha:number;setAlpha(v:number):unknown},number>();
  private survival?: SurvivalRun;
  private orbitGfx!:Phaser.GameObjects.Graphics;
  private landingGfx!:Phaser.GameObjects.Graphics;
  /** Pickup readability (owner, 10 December 2026): glints over the drops, last positions for the magnet streak, and "+N" pops. */
  private pickupGlint!:Phaser.GameObjects.Graphics;
  /** Slot weapons on screen (owner, 13 December 2026): chain lightning arcs, and gravity wells by ship. */
  private zaps:{points:{x:number;y:number}[];at:number}[]=[];
  private wellUntil=new Map<number,number>();
  private pickupHalo!:Phaser.GameObjects.Graphics;
  private pickupPrev=new Map<number,{x:number;y:number;at:number}>();
  private gains:{x:number;y:number;sx:number;sy:number;text:string;colour:string;at:number;toCounter:boolean}[]=[];
  private gainTexts:Phaser.GameObjects.Text[]=[];
  /** "HULL FULL" above the nearest repair pod you cannot take yet (owner, 10 December 2026). */
  private hullFullTag!:Phaser.GameObjects.Text;
  private hullFullAlpha=0;
  private landingSparks:{x:number;y:number;heading:number;at:number}[]=[];
  private lastOwn:ShipState|null=null;
  private mobilePanel: 'shop' | 'board' | null = null;
  private mobileButtons: { action: 'shop' | 'board' | 'menu' | 'chat'; x: number; y: number; w: number }[] = [];
  private mobileNavLabels: Phaser.GameObjects.Text[] = [];
  /** Charge counts on the missile and mine buttons. */
  private lastCast = [-Infinity, -Infinity];
  /** The key or button for each weapon slot, on its own cap above the slot so it never reads as part of the count. */
  private weaponKeys: Phaser.GameObjects.Text[] = [];
  /** Bounty label: over the holder's ship, at the edge tracker, or "BOUNTY ON YOU". */
  private bountyText!: Phaser.GameObjects.Text;
  /** Label on the warp button: lockdown countdown, WARP, or warp progress and CANCEL. */
  private warpText!: Phaser.GameObjects.Text;
  /** Hot zone label: on the zone when in view, else on its edge tracker. */
  private hotZoneText!: Phaser.GameObjects.Text;
  /** Edge markers for clan base landmarks (treasury, gate). */
  private baseMarkerTexts: Phaser.GameObjects.Text[] = [];
  /** PC key hints, bottom left (owner, 16 November 2026; menu setting KEY HINTS). */
  private keyHints!: Phaser.GameObjects.Text;
  private keyHintsOn = true;
  /** Objective tags (owner, 17 December 2026): Settings > Controls, on unless switched off. */
  private objectiveTagsOn = true;
  private objectiveTexts: Phaser.GameObjects.Text[] = [];
  private shopHeader!:Phaser.GameObjects.Text;
  private combatState!:Phaser.GameObjects.Text;
  private urgentMessage=false;
  private tipActive=false;
  private lockedOnMe = false;
  /** Shown to a pilot with a missile locked on them in flight. */
  private lockText!: Phaser.GameObjects.Text;
  private shopKeys: Phaser.GameObjects.Text[] = [];
  private levelCardArt!: LevelCardArt;
  private levelCardGraphics!: Phaser.GameObjects.Graphics;
  private cardFaces: CardFace[] = [];
  /** Top of the bottom-centre level-card row while it shows (hints sit above it), else null. */
  private cardRowTop: number | null = null;
  /** Level cards waiting on screen (either device); cardRowTop is only set where the row is at the bottom. */
  private cardsShowing = false;
  /** The cards last shown, drawn while the row slides out after the last pick. */
  private leavingCards: number[] = [];
  private lastCardPick = -1;
  /** When the level cards last appeared (scene time), for the level-up nudge. */
  private nudgeTitle!: Phaser.GameObjects.Text;
  private pendingCardFace: { face: CardFace; pick: number; evolution: boolean } | null = null;
  private shopTexts: { title: Phaser.GameObjects.Text; sub: Phaser.GameObjects.Text }[] = [];
  /** Turrets, drawn over the ships. Aim per ship and turret comes from the shots the server reports. */
  private turretGfx!: Phaser.GameObjects.Graphics;
  private turretAim = new Map<number, { angle: number[]; firedAt: number[] }>();
  /** Buttons on the death screen, in logical pixels. */
  private deathButtons: { id: 'respawn' | 'menu'; x: number; y: number; w: number; h: number; label: Phaser.GameObjects.Text }[] = [];
  /** End-of-run results (owner, 13 December 2026): best place, highest level and pilots seen this run. */
  private currentRank = 0;
  private peakRank = Infinity;
  private peakPilots = 0;
  private peakLevel = 0;
  private results: RunResults | null = null;
  private summary: RunSummary | null = null;
  private resultButtons: ResultsButton[] = [];
  private deathShownAt = 0;

  constructor() {
    super('flight');
  }

  /** Arena: the match and seat ticket from the lobby, and our side. */
  private arenaSeat: { match: string; ticket: string; side: number } | null = null;
  /**
   * Launch heading from the title's hangar launch (screen radians), until the arrival has swung the
   * view to the ship's real heading. Hyperspace and the approach keep moving this way at first.
   */
  private launchHeading: number | null = null;
  private displayBearing = 0;
  /** A run handed over from another tab of this browser (src/net/tabRun.ts). */
  private takeOverToken: string | null = null;
  init(data: { planet: PlanetId; survival?:boolean; trial?:'carrier'|'kestrel'|'puffin'|'spread'|'missiles'; owned?:string[]; match?: string; ticket?: string; side?: number; resume?: string; launch?: number }): void {
    this.planet = data.planet;
    this.missileTrails.clear();
    this.survival=data.survival ? new SurvivalRun(data.owned,import.meta.env.VITE_FLEET_LAB==='1'?data.trial:undefined) : undefined;
    this.chatReadAt = -Infinity;
    this.chatUnread = false;
    this.launchHeading = typeof data.launch === 'number' && Number.isFinite(data.launch) ? data.launch : null;
    this.takeOverToken = data.resume ?? null;
    this.arenaSeat = isArenaPlanet(data.planet) && data.match && data.ticket ? { match: data.match, ticket: data.ticket, side: data.side === 2 ? 2 : 1 } : null;
  }

  /** When this run started (for the run history). */
  private runStartedAt = 0;

  create(): void {
    flightMusic(true);
    this.soundPrev = { dash: 0, missiles: -1, mines: -1, cards: 0, arenaPhase: '', arenaLeft: -1 };
    this.enteredAt = performance.now();
    this.stuck = false;
    this.stuckLabels = [];
    this.hudAnchor.visible=false;
    this.orbital.reset();
    this.zaps = []; this.wellUntil.clear(); this.lastCast = [-Infinity, -Infinity];
    this.remoteArrivals.clear();
    this.landingSparks=[];
    this.orbitalUi.clear();
    this.lastOwn=null;
    this.contextTips=undefined;
    this.deathSeen.clear();
    this.runStartedAt = Date.now();
    this.mobilePanel = null;
    this.ships.clear();
    // The tutorial planet plays against a room running in this page (src/tutorial).
    this.net = this.survival ? new NetClient(TUTORIAL, pilotName(), 0, this.survival.connect) : this.planet === TUTORIAL ? new NetClient(this.planet, pilotName(), 0, localTransport) : this.arenaSeat ? new NetClient(this.planet, pilotName(), this.arenaSeat.side, undefined, this.arenaSeat) : new NetClient(this.planet, pilotName(), loadSave().clan ?? 0);
    this.explosions = [];
    this.effects = [];
    this.hullHitAt=-1e9;
    this.deathShownAt = 0;
    // One live run per browser: before joining, ask the other tabs whether one is already flying and,
    // if so, take that run over here (owner, 12 December 2026). Tutorial and Arena are not shared.
    const net = this.net, shared = !this.survival && this.planet !== TUTORIAL && !this.arenaSeat;
    net.shareRun = shared;
    if (this.takeOverToken) net.takeOver(this.takeOverToken);
    else if (!shared) net.connect();
    else void findRun().then((run) => {
      if (this.net !== net || !this.scene.isActive()) return;
      if (run && run.planet !== this.planet) { this.scene.restart({ planet: run.planet as PlanetId, resume: run.token }); return; }
      if (run) net.takeOver(run.token);
      else net.connect();
    });
    this.build();
    if(this.launchHeading!==null)this.cameras.main.fadeIn(380,0,0,0);
    this.game.events.on('dpr', this.build, this);
    this.menuOpen = false;
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      flightMusic(false);
      this.closeMenu();
      hideChatField();
      chatKeys = null;
      this.game.events.off('dpr', this.build, this);
      this.net.close();
      this.combatSprites?.destroy();
      this.crystalChips?.destroy();
      this.buildingRigs?.destroy();
      this.station?.destroy();this.station=null;
      if(this.rocks instanceof Rocks3D || this.rocks instanceof ProjectedRocks)this.rocks.destroy();
      for(const d of this.dyingShips.values())d.ship.destroy();this.dyingShips.clear();
      for(const ship of this.ships.values())ship.destroy();
      this.clearStrikeViews();
      this.ships.clear();this.orbitalUi.clear();
      intents.dashButton = null;
      intents.schemeButton = null;
      intents.fireButton = null;
      intents.missileButton = null;
      intents.mineButton = null;intents.clearThrottle();
      intents.fireLatched = false;intents.autoFireReady = false;
      intents.warpButton = null;
      intents.shopZones = [];
      intents.uiZones = [];
    });
    intents.drainTaps();
  }

  private build(): void {
    this.clearStrikeViews();
    const falling=[...this.dyingShips.entries()];
    this.combatSprites?.destroy();
    this.crystalChips?.destroy();
    this.buildingRigs?.destroy();
    this.station?.destroy();this.station=null;this.stationFlat=null;this.stationFrom=null;
    for(const d of this.dyingShips.values())d.ship.destroy();this.dyingShips.clear();
    for(const ship of this.ships.values())ship.destroy();
    if(this.rocks instanceof Rocks3D || this.rocks instanceof ProjectedRocks)this.rocks.destroy();
    this.children.getAll().forEach(child=>child.destroy());
    // Every text made on demand goes with the children above: a kept reference would be a destroyed
    // Text, and setText on one throws (WebGL texture gone), which stops the game loop (freeze, 17 Dec).
    this.siegeTexts=[];this.objectiveTexts=[];this.stuckLabels=[];
    this.killFeed?.clear();this.killFeed=null;
    this.quickChat=null;this.chatOpen=false;this.chatPicks=[];this.shipScreen.clear();this.chatPopup=null;this.chatHits=[];hideChatField();
    this.arenaLeaveText=null;this.killFeedTexts=[];this.warBig=null;this.warSub=null;this.killText=null;
    this.orbitalUi.clear();
    this.ships.clear();
    this.tags.clear();
    this.board.clear();
    this.deathButtons = [];
    this.currentRank = 0; this.peakRank = Infinity; this.peakPilots = 0; this.peakLevel = 0; this.results?.destroy(); this.results = null; this.summary = null; this.resultButtons = [];
    fitCamera(this);
    this.killFeed = new KillFeed(this);
    this.quickChat = new QuickChatView(this);
    this.cameras.main.setBackgroundColor(SPACE);
    this.ground = new PlanetGround(this, 1, PLANET_TINT[planetClan(this.planet)] ?? [1, 1, 1], isTavern(this.planet)?'station':isWarPlanet(this.planet)?'warzone':undefined,this.survival?.biome);
    this.world = this.add.graphics().setDepth(15);
    this.zoneGround = this.add.graphics().setDepth(2);
    this.energyFx = new EnergyFx(this);
    this.celFx = new CelFx(this);
    this.ordnanceCues = this.add.graphics().setDepth(27);
    // 3D rocks on WebGL2 (owner, 29 November 2026); painted, then pixel rocks, otherwise.
    this.rocks = rocks3dAvailable(this) ? new Rocks3D(this) :
      clientTune.render.rocks3d===1 && new URLSearchParams(location.search).get('rocks3d')!=='0'
        ? new ProjectedRocks(this) : paintedRocksReady() ? new PaintedRocks(this) : new PixelRocks(this);
    this.turretGfx = this.add.graphics().setDepth(23);
    this.orbitGfx=this.add.graphics().setDepth(899);
    this.landingGfx=this.add.graphics().setDepth(26).setBlendMode(Phaser.BlendModes.ADD);
    this.pickupGlint=this.add.graphics().setDepth(18.5).setBlendMode(Phaser.BlendModes.ADD);
    this.pickupHalo=this.add.graphics().setDepth(17.6).setBlendMode(Phaser.BlendModes.ADD);
    this.hullFullTag=text(this,0,0,'HULL FULL',12,'#a6f2bd').setOrigin(.5).setDepth(31).setStroke('#0d1a12',4).setVisible(false);
    this.gainTexts=Array.from({length:8},()=>text(this,0,0,'',17,'#ffe3a0').setOrigin(.5).setDepth(31).setStroke('#1b1208',4).setVisible(false));
    this.overlay = this.add.graphics().setDepth(900);
    if (this.planet === TUTORIAL) guide.attach(this);
    this.hullBorder=this.add.graphics().setDepth(940);
    const { w } = logicalSize();
    this.status = text(this, w / 2, 6, '', 12, '#b8c6e6').setOrigin(0.5, 0).setDepth(950);
    this.coords = text(this, 8, 16, '', 10, '#7d8db0').setDepth(950).setVisible(DEBUG);
    this.schemeLabel = text(this, 0, 0, '', 11, '#dfe8ff').setOrigin(0.5).setDepth(951).setVisible(false);
    this.message = text(this, w / 2, logicalSize().h * 0.3, '', 18, '#ffffff').setOrigin(0.5).setDepth(950);
    this.linkText = text(this, 0, 0, 'WEAK CONNECTION', 12, '#ffd9a0').setFontStyle('bold').setOrigin(0, .5).setDepth(950).setVisible(false);
    // Clan planets v0 labels: treasury, gate, and the arrival / docking banner.
    this.treasuryText = text(this, 0, 0, '', 12, '#ffe7b0').setOrigin(0.5).setDepth(31).setAlign('center').setVisible(false);
    this.gateText = text(this, 0, 0, 'GATE', 12, '#ffb4a2').setOrigin(0.5).setDepth(31).setVisible(false);
    this.banner = text(this, w / 2, 86, '', 14, '#ffe2b8').setOrigin(0.5).setDepth(951).setAlign('center').setVisible(false);
    this.arrivedAt = performance.now();
    this.baseAim = [];
    this.baseFiredAt = [];
    this.baseBarrels = [];
    this.boardTitle = text(this, 0, 0, 'LEVEL · KO · MINERALS', 10, '#8fa2c8').setOrigin(1, 0).setDepth(950);

    this.hotZoneText = text(this, 0, 0, '', 11, '#7dffc4').setOrigin(0.5).setDepth(953).setVisible(false);
    this.keyHintsOn = loadSave().keyHints !== false;
    this.objectiveTagsOn = loadSave().objectiveTags !== false;
    this.readChatSettings();
    chatKeys = (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); this.sendTyped(); }
      else if (e.key === 'Escape') { e.preventDefault(); this.closeChat(); }
    };
    this.keyHints = text(this, 0, 0, '', 10, '#8fa2c8').setOrigin(0, 1).setDepth(950).setAlpha(0.75).setVisible(false);
    this.baseMarkerTexts = [0, 1].map(() => text(this, 0, 0, '', 10, '#ffffff').setOrigin(0.5).setDepth(953).setVisible(false));
    this.warpText = text(this, 0, 0, '', 12, '#ffffff').setOrigin(0.5).setDepth(953).setVisible(false);
    this.bountyText = text(this, 0, 0, '', 11, '#ffd23a').setOrigin(0.5).setDepth(953).setVisible(false);
    this.lockText = text(this, 0, 0, 'INCOMING MISSILE', 12, '#ff5a3a').setOrigin(0.5).setDepth(953).setVisible(false);
    this.weaponKeys = [0, 1].map(() => text(this, 0, 0, '', 11, '#cfdbe6').setFontStyle('bold').setOrigin(0.5).setDepth(952).setVisible(false));
    this.shopHeader=text(this,0,0,'',11,'#dfe8ff').setDepth(954).setVisible(false);
    this.nudgeTitle=text(this,0,0,'LEVEL UP',17,'#ffe08a').setFontStyle('bold').setStroke('#1a1206',4).setOrigin(.5).setDepth(954).setVisible(false);
    this.combatState=text(this,0,0,'',11,'#ffb28c').setOrigin(.5).setDepth(956).setVisible(false);
    this.combatHud = new CombatHud(this);
    this.contextTips=new ContextTips(this,this.contextTips?.model);
    this.combatSprites = new CombatSprites(this);
    this.crystalChips=new CrystalChips(this);
    this.buildingRigs=new BuildingRigs(this);
    if(isTavern(this.planet)){
      // The Tavern has no planet surface: the station is the planet (owner, 18 December 2026).
      this.ground.setVisible(false);
      this.station=Station3D.create(this,16);if(!this.station)this.stationFlat=this.add.graphics().setDepth(16);
    }
    this.mobileNavLabels = [0,1,2].map(() => text(this,0,0,'',11).setOrigin(.5).setDepth(954).setVisible(false));
    this.levelCardGraphics = this.add.graphics().setDepth(953.5);
    this.levelCardArt = new LevelCardArt(this);
    this.shopKeys = Array.from({ length: 3 }, () => text(this, 0, 0, '', 13, '#f6dfa8').setOrigin(.5).setDepth(954));
    this.pendingCardFace = null;
    this.lastCardPick = -1;
    this.cardFaces = [];
    this.shopTexts = Array.from({ length: 3 }, () => ({
      title: text(this, 0, 0, '', 12, '#ffffff').setFontStyle('bold').setOrigin(0, 0.5).setDepth(954).setVisible(false),
      sub: text(this, 0, 0, '', 10, '#c9d6f2').setOrigin(0, 0.5).setDepth(954).setVisible(false),
    }));
    versionStamp(this);
    for(const [id,d] of falling){
      const ship=this.makeShip(id,id===this.net.myId,d.state.chassis,d.ship.palette);
      ship.setLook(this.net.roster.get(id)?.look??{});
      this.dyingShips.set(id,{...d,ship});
    }
  }

  private lastConfigVersion='';
  /**
   * Phaser stops its frame loop for good when a scene's update throws: the screen freezes while the
   * music plays on (owner report, 17 December 2026). One failing piece must not end the run, so the
   * error is reported like an uncaught one and the next frame carries on.
   */
  update(): void {
    try { this.updateFrame(); } catch (e) { reportError(e); }
  }

  private updateFrame(): void {
    if(this.survival?.won){
      intents.padMenu=true;
      if(this.menuOpen)this.closeMenu();
      this.overlay.clear();
      this.status.setVisible(false);
      const {w,h}=logicalSize();
      this.deathScreen(w,h);
      return;
    }
    quality.sample(this.game.loop.delta);
    // The server was updated under this run (or the game is out of date): back to the hangar with why.
    if (this.net.status === 'restarted' || this.net.status === 'outdated') {
      this.scene.start('menu', { notice: this.net.status === 'outdated' ? 'The game was updated. Reload the page to keep playing.' : 'The server was updated, so this run ended. Warp in again to keep playing.' });
      return;
    }
    if(this.planet===TUTORIAL&&!guide.policy.shop&&this.mobilePanel==='shop')this.mobilePanel=null;
    if(this.lastConfigVersion!==configVersion){for(const ship of this.ships.values())ship.destroy();this.ships.clear();if(shipArtStatus==='ready')buildShadow(this);this.lastConfigVersion=configVersion;}
    const dead = !!this.net.death || this.net.status === 'destroyed';
    const dash = intents.consume('secondary');
    const missile = intents.consume('missile') || (this.net.predicted?.chassis === MISSILE_CRUISER && intents.missileHeld);
    const mine = intents.consume('mine');
    const over = dead || !!this.net.extracted || this.net.status === 'extracted' || this.net.status === 'lost';
    // The run ended (or the connection went) under the in-flight menu: its own screen takes over.
    if (this.menuOpen && (over || this.stuck || this.net.status === 'closed' || this.net.status === 'full')) this.closeMenu();
    const menuOpen = this.menuOpen;
    // A gamepad drives a cursor on the end-of-run screens and flies the ship otherwise (intents.ts).
    // Also on the screens that stand in for the run: connection closed, room full, ship lost, stuck.
    intents.padMenu = menuOpen || this.chatOpen || over || this.stuck || this.net.status === 'lost' || this.net.status === 'closed' || this.net.status === 'full';
    // R is Warp in flight and Respawn on the death screen, which reads it itself.
    const warpPressed=!over&&intents.consume('warp')&&!menuOpen;
    const warp=!this.survival&&warpPressed&&(this.planet!==TUTORIAL||guide.policy.warp);
    // The in-flight menu reads Esc, Start and B itself while it shows (flightMenu.ts).
    if (!over && !menuOpen) {
      intents.consume('primary');
      // Esc or Start opens the menu (owner, 17 December 2026). Leaving a run is still by warping out;
      // the menu offers Leave only in a lesson and in an Arena match.
      if (this.chatOpen && intents.consume('pause')) this.closeChat();
      if (intents.consume('pause')) this.openMenu();
    }
    // Quick chat: C, the right stick click or the CHAT button opens the pick panel; play goes on.
    // Enter opens it with the typing box ready, where typed chat is on (the Tavern, clan home planets).
    const say = intents.consume('say');
    if (intents.consume('chat') && !over && !menuOpen && this.quickChatAllowed()) { if (this.chatOpen) this.closeChat(); else this.openChat(false); }
    if (say && !over && !menuOpen && this.textChatOn()) this.openChat(true);
    if (this.chatOpen && (over || menuOpen || !this.quickChatAllowed())) this.closeChat();
    if (intents.consume('scheme')) intents.toggleScheme();
    intents.consume('shop');
    if(intents.consume('board')&&!this.survival)this.mobilePanel=this.mobilePanel==='board'?null:'board';
    const heading = this.net.predicted?.heading ?? 0;
    // The mouse marker steers from where our ship is on screen (last frame's projection).
    const shipAt = this.net.predicted && !over ? this.toScreen(this.net.predicted.x, this.net.predicted.y) : null;
    intents.mouseOrigin = shipAt && shipAt.visible ? { x: shipAt.x, y: shipAt.y } : null;
    const move = menuOpen ? { turn: 0, aim: NaN, thrust: 0 } : intents.flight(this.net.predicted?.speed ?? TUNE.ship.cruiseSpeed, this.net.speedFloorNow);
    const weaponsOnline = !menuOpen && !isTavern(this.planet)
      && (this.planet !== TUTORIAL || guide.policy.fire) && !this.shieldBlocksFire(this.net.predicted);
    // The in-memory room advances only on input. Hold both prediction and simulation while choosing.
    if(this.survival && (menuOpen || this.net.shownCards.length>0)) this.net.holdLocalFrame();
    else this.net.update({ ...move, dash: dash && !menuOpen, fire: weaponsOnline && (intents.fire || (!!this.survival && intents.autoFireReady && (this.net.predicted?.heat??0)<.87)), missile: weaponsOnline && missile, mine: weaponsOnline && mine, warp });
    // Level cards: a tap or 1/2/3 picks that card; the server checks it is still on offer.
    for (const i of intents.consumeBuys()) {
      if((this.planet===TUTORIAL&&!guide.policy.shop)||menuOpen)continue;
      if (i >= 0 && i < 3) {
        const face = this.cardFaces[i], pilot = this.net.predicted;
        const card = this.net.shownCards[i];
        if (pilot && face && card !== undefined) this.pendingCardFace = { face, pick: pilot.picks, evolution: isEvolveCard(card) };
        this.net.pickCard(i);
      }
    }

    const { w, h } = logicalSize();
    const own = this.net.ownRender();
    if(own&&!dead&&!this.net.warDown&&!this.dyingShips.has(this.net.myId))this.deathSeen.delete(this.net.myId);
    const extracted=!!this.net.extracted || this.net.status==='extracted';
    if(own && !extracted && !dead){
      this.lastOwn={...own};
      // Results screen: track the best place and level reached this run.
      const ranked=rankPilots(this.net.roster.values()),place=ranked.findIndex((r)=>r.id===this.net.myId);
      this.currentRank=place+1;
      if(place>=0){this.peakRank=Math.min(this.peakRank,place+1);this.peakPilots=Math.max(this.peakPilots,ranked.length);}
      this.peakLevel=Math.max(this.peakLevel,levelsEarned(own.xp??0,TUNE));
    }
    const previousOrbit=this.orbit.phase;
    this.orbit=this.orbital.update(this.time.now,!!own,extracted,dead,own?.arrival);
    if(previousOrbit==='entry'&&this.orbit.phase==='flight'&&own&&!dead&&!extracted)this.landingSpark(own);
    const leaving=extracted && !dead && this.orbit.phase==='exit';
    const cameraShip=leaving?this.lastOwn:own;
    // After our ship is destroyed the view stays on the wreck.
    let bearing=(extracted?this.lastOwn:cameraShip)?.heading??0;
    // Fresh from the hangar launch: hyperspace flows the way the ship left, then the approach swings to
    // the ship's real heading over the first launchBlendShare of the arrival (no sudden turn).
    if(this.launchHeading!==null){
      const phase=this.orbit.phase,real=bearing;
      if(phase==='waiting'||(phase==='entry'&&!own))bearing=this.launchHeading;
      else if(phase==='entry'){const k=Math.max(0,Math.min(1,this.orbit.progress/Math.max(.05,clientTune.render.launchBlendShare))),e=k*k*(3-2*k);bearing=this.launchHeading+angleDelta(real,this.launchHeading)*e;}
      else this.launchHeading=null;
    }
    this.displayBearing=bearing;
    drawOrbitalEffects(this.orbitGfx,this.orbit,w,h,bearing,this.time.now);
    // Look-ahead (owner, 6 December 2026): the view leans toward where the ship is flying, eased.
    const nowMs = performance.now(), lookDt = Math.min(0.1, (nowMs - (this.look.at || nowMs)) / 1000), la = clientTune.camera;
    this.look.at = nowMs;
    const lookShip = !extracted && !dead && this.orbit.phase === 'flight' ? own : null;
    const lookSpeed = lookShip ? Math.max(0, Math.min(1.3, lookShip.speed / Math.max(1, TUNE.ship.cruiseSpeed))) : 0;
    const lookDir = lookShip?.travelHeading ?? lookShip?.heading ?? 0, ease = Math.min(1, lookDt * la.lookAheadResponse);
    this.look.x += (Math.cos(lookDir) * la.lookAhead * lookSpeed - this.look.x) * ease;
    this.look.y += (Math.sin(lookDir) * la.lookAhead * lookSpeed - this.look.y) * ease;
    const cx = ((extracted?this.lastOwn:cameraShip)?.x ?? this.net.death?.x ?? W / 2)+Math.cos(bearing)*this.orbit.travel+this.look.x;
    const cy = ((extracted?this.lastOwn:cameraShip)?.y ?? this.net.death?.y ?? H / 2)+Math.sin(bearing)*this.orbit.travel+this.look.y;
    // One frame for everything drawn this tick: where the view is on the ball and how the sun falls.
    // The planet's turn comes from the server's clock, so players in the same place see the same light.
    // Travel is measured from the middle of the map, so the drop zone starts in daylight.
    const rotationDeg = DEBUG_ROTATION ?? (this.net.asteroidTick() / TUNE.net.tickHz) * TUNE.planet.rotationDegPerSec;
    this.rotationDeg = rotationDeg;
    this.frame = planetFrame(cx - W / 2, cy - H / 2, rotationDeg, lightingRadius(W), sunState(TUNE.planet.sunAzimuthDeg, TUNE.planet.sunElevationDeg));
    this.view = { cx, cy, w, h, k: (intents.touch ? Math.min(h, w * 1.05) : h) / clientTune.render.referenceHeight * this.orbit.zoom };
    this.ground.update(w, h, this.view.k, this.frame);

    this.energyFx.begin();
    this.celFx.begin();
    this.turretGfx.clear();
    const alive = new Set<number>();
    // Live ships follow snapshots; departure briefly retains only a cached visual after extraction.
    if (own && !dead && !this.net.extracted && this.net.status !== 'extracted' && !this.net.warDown) {
      alive.add(this.net.myId);
      this.placeShip(this.net.myId, own, true, move);
    }
    if(leaving && this.lastOwn){alive.add(this.net.myId);this.placeShip(this.net.myId,this.lastOwn,true);}
    for (const r of this.net.remoteRender()) {
      alive.add(r.id);
      this.placeShip(r.id, r.s, false);
    }
    if(this.survival||this.net.wings.size||this.strikeViews.size){
      if(!dead&&this.orbit.phase==='flight')this.drawStrikeWings();
      else if(this.strikeViews.size)this.clearStrikeViews();
    }
    const fx=this.net.drainFx();
    for(const f of fx)if(f.kind==='explosion')this.startShipDeath(f);
    if((dead||this.net.warDown)&&this.lastOwn&&!this.deathSeen.has(this.net.myId))this.startShipDeath({kind:'explosion',id:this.net.myId,ship:this.lastOwn,x:this.lastOwn.x,y:this.lastOwn.y,killer:0});
    for (const [id, ship] of this.ships) {
      if (!alive.has(id)) {
        ship.destroy();
        this.ships.delete(id); this.spentRams.delete(id);
        this.tags.get(id)?.destroy();
        this.tags.delete(id);
        this.turretAim.delete(id);
        this.remoteArrivals.delete(id);
      }
    }

    if (previousOrbit !== this.orbit.phase && (this.orbit.phase === 'entry' || this.orbit.phase === 'exit')) play('warp');
    const flying = own && own.hp > 0 && !dead && !extracted && !this.net.warDown && this.net.status === 'open' && this.orbit.phase === 'flight';
    const delta = move.aim - heading;
    engineSound(flying ? move.thrust : null, Number.isFinite(delta) ? Math.atan2(Math.sin(delta), Math.cos(delta)) * 3 : move.turn);
    this.playSounds(fx);
    this.noteCombat(fx);
    for (const f of fx) {
      if (f.kind === 'collected') {
        // Own pickup: a "+N" pops from the ship and (minerals, salvage) a sparkle flies to the counter.
        if(f.pickup&&f.x!==undefined&&f.y!==undefined){
          const s=this.toScreen(f.x,f.y),art=RESOURCE_ART[f.pickup];
          const label=f.pickup==='heal'?'+REPAIR':f.pickup==='fuel'?'+FUEL':`+${Math.max(1,Math.round(f.value??0))}`;
          this.gains.push({x:f.x,y:f.y,sx:s.x,sy:s.y,text:label,colour:'#'+art.colour.toString(16).padStart(6,'0'),at:this.time.now,toCounter:f.pickup==='mineral'||f.pickup==='salvage'});
          if(this.gains.length>8)this.gains.shift();
        }
        continue;
      }
      if (f.kind === 'landed') continue; // sound only
      if(f.kind==='crystal'){
        if(this.toScreen(f.x,f.y).visible)this.crystalChips.emit(f,this.time.now,TUNE.asteroid.radius[f.size]);
        continue;
      }
      if (f.kind === 'shot') {
        this.ships.get(f.id)?.fire(f.side);
        const p = this.shipAt.get(f.id);
        if (p) { this.muzzleFlashes.push({ x: p.x, y: p.y, at: this.time.now, own: f.id === this.net.myId }); if (this.muzzleFlashes.length > 16) this.muzzleFlashes.shift(); }
      }
      else if (f.kind === 'baseTurret') {
        this.baseAim[f.index] = f.angle;
        this.baseFiredAt[f.index] = this.time.now;
        this.baseBarrels[f.index] = f.barrel;
      }
      else if (f.kind === 'turret') {
        let aim = this.turretAim.get(f.id);
        if (!aim) this.turretAim.set(f.id, (aim = { angle: [], firedAt: [] }));
        aim.angle[f.index] = f.angle;
        aim.firedAt[f.index] = this.time.now;
      }
      else if (f.kind === 'hull') {
        if(f.id===this.net.myId)this.hullHitAt=this.time.now;
        const ship=this.shipAt.get(f.id);
        const angle=ship?Math.atan2(wrapDelta(f.y,ship.y,H),wrapDelta(f.x,ship.x,W)):0;
        this.effects.push({x:f.x,y:f.y,at:this.time.now,r:30,ms:220,colour:0xffd49c,sparkAngle:angle,ownHullHit:f.id===this.net.myId});
      } else if(f.kind==='fizzle'){
        // Shot out of range: a small disintegration in the bolt's own colour (owner, 17 Dec 2026).
        const colour=f.spread?(f.mine?0xff992d:0xff475d):f.mine?(f.look===1?0xa7a0ff:0x54cdff):(f.tower?0xffae6d:0xff745d);
        if(this.toScreen(f.x,f.y).visible)this.effects.push({x:f.x,y:f.y,at:this.time.now,r:8,ms:f.spread?105:f.small?200:280,colour,fizzle:{angle:f.angle,colour,small:f.small||f.spread}});
      } else if(f.kind==='spark')this.effects.push({x:f.x,y:f.y,at:this.time.now,r:24,ms:190,colour:0xffdfa3,sparkAngle:f.angle??0});
      else if (f.kind === 'explosion') {
        continue; // Staged collapse owns the small blasts and final explosion.
      }
      else if (f.kind === 'shieldBreak') {
        // Broken shield cells drift outward rather than using the brown debris chips.
        const at = this.shipAt.get(f.id);
        if (at) {
          const s=f.id===this.net.myId?this.net.predicted:this.net.remoteRender().find(r=>r.id===f.id)?.s;
          const size=chassisStats(s?.chassis??0,TUNE).radius/TUNE.ship.radius;
          this.effects.push({ x: at.x, y: at.y, at: this.time.now, r: 70*size, ms: 420, colour: 0x9fe8ff, shatter: true });
        }
      } else if (f.kind === 'shield') {
        // Direction from the ship to the impact, on screen.
        const ship = this.shipAt.get(f.id);
        if (ship) {
          const hit = this.toScreen(f.x, f.y);
          const at = this.toScreen(ship.x, ship.y);
          this.ships.get(f.id)?.shieldHit(Math.atan2(hit.y - at.y, hit.x - at.x));
          this.shieldHitCount++;
        }
      }
      else if (f.kind === 'gold') this.effects.push({ x: f.x, y: f.y, at: this.time.now, r: 30, ms: 450, colour: 0xbd7cf6, chips: 6 });
      else if (f.kind === 'warpout') {
        // A ship launching off the planet: a bright cyan flash and a wide ring.
        this.effects.push({ x:f.x,y:f.y,at:this.time.now,r:150,ms:WARP_LAUNCH_ART_MS,colour:0x7fe9ff,progression:'warp' });
      } else if (f.kind === 'blast') {
        // Shot down: a small white pop. Went off: an orange ring the size of the blast.
        if (f.shot) this.effects.push({ x: f.x, y: f.y, at: this.time.now, r: Math.min(24,f.r), ms: 240, colour: 0xffffff, combat:'shot' });
        else {
          // Heavier detonation (owner, 17 Dec 2026): bigger, longer, and a light shake when it is close by.
          const mine=f.ordnance==='mine';
          this.effects.push({ x: f.x, y: f.y, at: this.time.now, r: mine ? f.r * 1.1 : Math.max(40, f.r) * 1.6, ms: mine ? 700 : 560, colour: 0xff8a3a, combat:mine?'mine':'missile', heavy:true });
          const own=this.net.predicted,rt=clientTune.render;
          if(own&&Math.hypot(wrapDelta(f.x,own.x,W),wrapDelta(f.y,own.y,H))<rt.deathShakeRange*.45)
            for(const cam of this.cameras.cameras)cam.shake(rt.deathShakeMs*.6,rt.deathShakeIntensity*(mine?.45:.3));
        }
      } else if (f.kind === 'ram') {
        this.spentRams.add(f.id);
        this.ramCount++;
        this.effects.push({ x:f.x,y:f.y,at:this.time.now,r:100,ms:440,colour:0xffa04a,combat:'ram' });
      } else if (f.kind === 'mineral') this.effects.push({ x: f.x, y: f.y, at: this.time.now, r: 24, ms: 420, colour: 0xffc14a, chips: 8 });
      else if(f.kind==='zap')this.zaps.push({points:f.points,at:this.time.now});
      else if(f.kind==='well')this.wellUntil.set(f.id,this.time.now+f.seconds*1000);
      else if(f.kind==='fuel')this.effects.push({x:f.x,y:f.y,at:this.time.now,r:24,ms:360,colour:0x4de0ed,chips:5});
      else if (f.kind === 'heal') this.effects.push({ x: f.x, y: f.y, at: this.time.now, r: TUNE.asteroid.pickupRadius, ms: 500, colour: 0x7dff9a, heal: true });
      else this.effects.push({ x: f.x, y: f.y, at: this.time.now, r: f.kind === 'burst' ? TUNE.asteroid.radius[f.size] : 9, ms: f.kind === 'burst' ? 420 : 180, colour: 0xffc78a, chips: f.kind === 'burst' ? 10 : 4, combat:f.kind==='burst'?'asteroid':undefined });
    }
    this.drawShipDeaths();
    this.pickupGlint.clear();this.pickupHalo.clear();
    this.drawWorld();
    this.feedGround(this.time.now);
    this.energyFx.end();
    this.celFx.end();
    this.landingGfx.clear();
    this.landingSparks=this.landingSparks.filter(s=>this.time.now-s.at<LANDING_SPARK_MS);
    for(const spark of this.landingSparks){const at=this.toScreen(spark.x,spark.y);if(at.visible)drawLandingSpark(this.landingGfx,at.x,at.y,at.scale,this.time.now-spark.at,spark.heading);}
    this.drawTouch(w, h);
    this.drawHullBorder(w,h);
    this.drawStatus(own);
    if(!this.survival)this.drawBoard(w);
    if(this.survival&&!dead&&this.orbit.phase==='flight'){
      const run=this.survival,hive=run.hive;
      const info=hive&&hive.hp>0?'HIVE  '+Math.ceil(hive.hp)+' HP':run.trial?'PRACTICE':run.chain>1?'CHAIN '+run.chain:'BEST '+Math.max(run.score,run.record);
      this.status.setVisible(true).setOrigin(.5,0).setPosition(w/2,52).setFontSize(intents.touch?12:15)
        .setBackgroundColor('#101527').setPadding(8,3)
        .setText(this.net.shownCards.length?'PAUSED  ·  CHOOSE AN UPGRADE':'W'+run.wave+' / 20    '+clockText(run.seconds)+'    '+run.score+' PTS    '+info);
    }
    // A refused or closed connection (planet full, war lockdown) must show its message, never an endless hyperspace.
    const refused=this.net.status==='closed'||this.net.status==='full'||this.net.status==='lost';
    this.maskOrbitalUi(!refused&&!this.stuck&&(this.orbit.phase==='entry'||this.orbit.phase==='exit'||this.orbit.phase==='waiting'));
    // Safety net (owner, 17 November 2026: never trap a pilot in hyperspace): no ship after 10 s
    // shows what it waits for, with RETRY and BACK TO MENU.
    this.stuck = !own && !dead && !extracted && this.orbit.phase === 'waiting' && (this.net.status === 'connecting' || this.net.status === 'open' || this.net.status === 'reconnecting') && performance.now() - this.enteredAt > 10000;
    if (this.stuck) {
      const bw = 150, by = h * 0.3 + 70;
      const btns = [{ id: 'retry', x: w / 2 - bw / 2 - 8, label: 'RETRY' }, { id: 'menu', x: w / 2 + bw / 2 + 8, label: 'BACK TO MENU' }];
      if (!this.stuckLabels.length) this.stuckLabels = btns.map((b) => text(this, 0, 0, b.label, 14).setOrigin(0.5).setDepth(961));
      btns.forEach((b, i) => { panel(this.overlay, b.x - bw / 2, by - 20, bw, 40, i ? UI.uiBorder : UI.uiAccent, !i); this.stuckLabels[i].setVisible(true).setPosition(b.x, by); });
      intents.setFocus(btns.map((b) => ({ x: b.x, y: by, w: bw, h: 40 })));
      for (const t of intents.drainTaps()) {
        const hit = btns.find((b) => Math.abs(t.x - b.x) <= bw / 2 && Math.abs(t.y - by) <= 20);
        if (!hit) continue;
        this.net.close();
        if (hit.id === 'retry') this.scene.restart({ planet: this.planet, survival:!!this.survival,owned:this.survival?.owned,trial:this.survival?.trial });
        else this.scene.start(this.planet === TUTORIAL ? 'lessons' : 'menu');
        return;
      }
    } else this.stuckLabels.forEach((t) => t.setVisible(false));

    if ((this.net.extracted || this.net.status === 'extracted') && !dead) {
      if(this.planet===TUTORIAL)guide.complete();
      if (this.orbit.phase==='complete' && this.deathScreen(w, h, true)) return;
    } else if (this.net.death || this.net.status === 'destroyed') {
      if (this.deathScreen(w, h)) return;
    } else if (this.net.status === 'lost') {
      // The ship was lost while the connection was down (or the server restarted): drop in again.
      if (intents.consume('primary') || intents.consume('warp') || intents.drainTaps().length) {
        // An Arena seat is single use: a lost Arena ship goes back to the lobby instead.
        if (isArenaPlanet(this.planet)) this.scene.start('arena-lobby');
        else this.scene.restart({ planet: this.planet, survival:!!this.survival,owned:this.survival?.owned,trial:this.survival?.trial });
        return;
      }
    } else if (isArenaPlanet(this.planet) && (this.net.status === 'closed' || this.net.status === 'full')) {
      // Arena (owner, 29 November 2026): the match is over (or our seat is gone): back to its lobby.
      if (this.net.closeInfo?.code === CLOSE.ARENA_OVER || intents.drainTaps().length) {
        this.scene.start('arena-lobby');
        return;
      }
    } else if (this.net.status === 'closed' || this.net.status === 'full') {
      for (const _ of intents.drainTaps()) {
        this.scene.start('menu');
        return;
      }
    } else if (!menuOpen) {
      for (const tap of intents.drainTaps()) {
        if (this.arenaLeave && Math.abs(tap.x - this.arenaLeave.x) <= this.arenaLeave.w / 2 && Math.abs(tap.y - this.arenaLeave.y) <= this.arenaLeave.h / 2) {
          if (this.requestArenaLeave()) return;
          continue;
        }
        if (this.chatOpen && this.chatTap(tap)) continue;
        const button = this.mobileButtons.find(b => Math.abs(tap.x-b.x)<=b.w/2 && Math.abs(tap.y-b.y)<=22);
        if (button?.action === 'menu') { this.closeChat(); this.openMenu(); return; }
        if (button?.action === 'chat') { if (this.chatOpen) this.closeChat(); else this.openChat(false); continue; }
        if (button) this.mobilePanel = this.mobilePanel === button.action ? null : button.action;
      }
    }
  }

  /** How far each ship has come down onto a landing pad (0 flying, 1 landed), eased per frame. */
  private landedLevel = new Map<number, number>();
  private treasuryText!: Phaser.GameObjects.Text;
  private gateText!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Text;
  private arrivedAt = 0;

  private landingSpark(s:ShipState):void {
    this.landingSparks.push({x:s.x,y:s.y,heading:s.heading,at:this.time.now});
    if(this.landingSparks.length>32)this.landingSparks.shift();
  }

  /** Let the pilot and travel read clearly; restore each UI object's original opacity on release. */
  private maskOrbitalUi(active:boolean):void {
    if(active){
      for(const child of this.children.getAll()){
        const o=child as Phaser.GameObjects.GameObject & {depth:number;alpha:number;setAlpha(v:number):unknown};
        if(o.depth<900||o.depth>=1000||typeof o.setAlpha!=='function')continue;
        if(!this.orbitalUi.has(o))this.orbitalUi.set(o,o.alpha);
        o.setAlpha(0);
      }
    }else{
      for(const [o,alpha] of this.orbitalUi)if(o.scene)o.setAlpha(alpha);
      this.orbitalUi.clear();
    }
  }
  private baseAim: number[] = [];
  private baseFiredAt: number[] = [];
  private baseBarrels:number[]=[];

  /** Hyperspace safety net state. */
  private stuck = false;
  private stuckLabels: Phaser.GameObjects.Text[] = [];
  private enteredAt = 0;
  private stuckText(): string {
    const s = this.net.status;
    return s === 'connecting' ? 'Still connecting to the planet…\nThe server is not answering yet.' : s === 'reconnecting' ? 'Connection lost. Still reconnecting…' : 'Connected, but your ship has not arrived yet.\nThe planet may be busy.';
  }

  /** Warzone HUD texts (siege v0). */
  private siegeTexts: Phaser.GameObjects.Text[] = [];
  /** Warzone moments (owner, 28 November 2026): big centre text for the countdown, start and outcome. */
  private warBig: Phaser.GameObjects.Text | null = null;
  private warSub: Phaser.GameObjects.Text | null = null;
  private lastWarPhase = '';
  private warStartAt = -1e9;

  /**
   * Warzone (owner, 16 November 2026, placeholder look): the round panel at the top (phase,
   * countdowns, tickets, timer, tower/shield/Nexus health), destroyed towers and the shield's
   * strength drawn over the base, and the respawn countdown while destroyed at war. Display only.
   */
  private drawSiege(w:number,h:number):void{
    if(!this.siegeTexts.length)this.siegeTexts=[0,1,2].map(()=>text(this,0,0,'',11,'#ffffff').setOrigin(.5,0).setDepth(955).setVisible(false));
    this.siegeTexts.forEach(t=>t.setVisible(false));this.warBig?.setVisible(false);this.warSub?.setVisible(false);
    const sg=this.net.siege,L=this.net.layout;if(!sg||!L||this.net.status!=='open'||this.net.extracted)return;
    const [t1,t2,t3]=this.siegeTexts,box=objectiveBox(w,intents.touch,this.mobilePanel),g=this.overlay;
    const active=sg.phase==='war'||sg.phase==='release',role=this.net.clan===L.clan?'DEFEND NEXUS':'ATTACK NEXUS';
    const time=`${Math.floor(sg.left/60)}:${String(sg.left%60).padStart(2,'0')}`,ph=box.compact?38:48;
    if(sg.phase!=='over')panel(g,box.x-box.w/2,box.y,box.w,ph,active?UI.uiDanger:UI.uiBorder);
    const line=(t:Phaser.GameObjects.Text,y:number,message:string,size=11)=>t.setVisible(true).setPosition(box.x,y).setFontSize(size).setText(message).setColor('#dfe8ff');
    const phase=sg.phase==='peace'?'WAITING FOR BOTH SIDES':sg.phase==='countdown'?`STARTS IN ${sg.left}s`:sg.phase==='over'?`${clanName(sg.winner).toUpperCase()} WINS`:`⏱ ${time} · ATTACKER TICKETS ${sg.tickets}`;
    line(t1,box.y+3,`${role} · ${phase}`,box.compact?11:13);
    if(active&&(sg.left<=30||sg.tickets<=3))t1.setColor('#ffb394');
    if(active){
      const pct=(v:number,max:number)=>Math.round(100*Math.max(0,v)/Math.max(1,max));
      const detail=`TOWERS ${sg.turrets.filter(v=>v>0).length}/${sg.turrets.length} · SH ${sg.broken?'DOWN':pct(sg.shield,TUNE.siege.shieldHp)+'%'} · NEXUS ${pct(sg.treasury,TUNE.siege.treasuryHp)}%`;
      line(t2,box.y+(box.compact?21:32),detail,box.compact?10:10);
      if(!box.compact){const x=box.x-box.w/2+12,y=box.y+22,n=sg.turrets.length+2,bw=(box.w-24-(n-1)*5)/n;[...sg.turrets.map(hp=>hp/TUNE.siege.turretHp),sg.shield/TUNE.siege.shieldHp,sg.treasury/TUNE.siege.treasuryHp].forEach((f,i)=>{g.fillStyle(0x0a1424,1).fillRect(x+i*(bw+5),y,bw,5);g.fillStyle(i<n-2?0xff9a6a:i===n-2?0x5ad3ff:0xffd27a,.9).fillRect(x+i*(bw+5),y,bw*Math.max(0,Math.min(1,f)),5);});}
    }else line(t2,box.y+21,`Crimson ${sg.crimson} · Azure ${sg.azure}`,10);
    if(box.w<260){
      const shortRole=this.net.clan===L.clan?'DEFEND':'ATTACK',shortPhase=active?time:sg.phase==='peace'?'WAITING':sg.phase==='countdown'?`${sg.left}s`:'ROUND END';
      line(t1,box.y+4,`${shortRole} · ${shortPhase}`,10);
      line(t2,box.y+21,active?`NX ${Math.round(100*sg.treasury/Math.max(1,TUNE.siege.treasuryHp))}% · ${sg.tickets} TIX`:`C ${sg.crimson} · A ${sg.azure}`,10);
    }
    if(this.net.warDown){const secs=Math.max(0,Math.ceil((this.net.warDown.until-performance.now())/1000));line(t3,h*.42,secs?`RESPAWNING IN ${secs}`:'RESPAWNING…',16);}
    const tagH=sg.phase==='over'?0:this.drawObjectiveTag(box.x,box.y+ph+6,box.w);
    this.drawWarMoments(sg,w,h,box.y+ph+tagH);
    // The outcome summary replaces the status box.
    if(sg.phase==='over')this.siegeTexts.forEach(t=>t.setVisible(false));
  }

  // --- Dogfight aids (owner, 6 December 2026): readability only, no rule changes ---
  private hitMarks: { x: number; y: number; at: number; id: number; kill: boolean; hull?: boolean }[] = [];
  /** When each ship last took one of our shots: it flashes white for dogfight.hitFlashMs. */
  private shipFlash = new Map<number, number>();
  private hitFrom: { angle: number; at: number; shield: boolean }[] = [];
  private killConfirm: { name: string; at: number } | null = null;
  private killText: Phaser.GameObjects.Text | null = null;
  private look = { x: 0, y: 0, at: 0 };

  /** This frame's effects: where our shots landed, our kills, and which side hits on us came from. */
  private noteCombat(fx: NetFx[]): void {
    const now = performance.now(), me = this.net.myId, own = this.net.predicted;
    for (const f of fx) {
      if (f.kind === 'landed') { this.hitMarks.push({ x: f.x, y: f.y, at: now, id: f.id, kill: false, hull: f.hull }); this.shipFlash.set(f.id, now); }
      else if (f.kind === 'explosion' && f.killer === me && f.id !== me) {
        this.hitMarks.push({ x: f.x, y: f.y, at: now, id: f.id, kill: true });
        this.killConfirm = { name: this.net.roster.get(f.id)?.name ?? '', at: now };
      } else if ((f.kind === 'hull' || f.kind === 'shield') && f.id === me && own) this.hitFrom.push({ angle: Math.atan2(wrapDelta(f.y, own.y, H), wrapDelta(f.x, own.x, W)), at: now, shield: f.kind === 'shield' });
    }
    this.hitMarks = this.hitMarks.filter((m) => now - m.at < (m.kill ? 600 : Math.max(320, clientTune.dogfight.hitMarkMs))).slice(-24);
    for (const [id, at] of this.shipFlash) if (now - at > clientTune.dogfight.hitFlashMs) this.shipFlash.delete(id);
    this.hitFrom = this.hitFrom.filter((x) => now - x.at < clientTune.dogfight.hitFromMs).slice(-6);
  }

  /**
   * Lead marker on the enemy you are pointing at, hit and kill markers, red arrows to enemies just
   * off screen, red arcs toward hits on you, a kill confirmation, and a flickering ring on ships still
   * protected by their drop-in. Also tells the input layer whether phone auto-fire has a target.
   */
  private drawDogfightAids(w: number, h: number): void {
    const g = this.overlay, now = performance.now(), d = clientTune.dogfight, me = this.net.myId;
    if (!this.killText) this.killText = text(this, 0, 0, '', 13, '#ffd98a').setOrigin(0.5).setDepth(957).setStroke('#081426', 4);
    this.killText.setVisible(false);
    // Drawn position, not the raw 30 Hz step: marks on our ship must move with the ship as drawn.
    const own = this.net.ownRender() ?? this.net.predicted, alive = !!own && own.hp > 0 && !this.net.death && !this.net.extracted && this.net.status === 'open' && !this.net.warDown;
    const enemies = this.net.remoteRender().filter((r) => r.s.hp > 0 && this.warSide(r.id) !== 'ally');
    const sizeOf = (s: ShipState) => chassisStats(s.chassis ?? 0, TUNE).radius / TUNE.ship.radius;
    const ringR = (s: ShipState, scale: number) => Math.max(clientTune.render.shipRingRadius * clientTune.render.shipScale, 28) * sizeOf(s) * scale;
    // Drop-in protection: a protected ship can neither shoot nor be hurt.
    for (const r of [...enemies, ...this.net.remoteRender().filter((x) => this.warSide(x.id) === 'ally'), ...(own ? [{ id: me, s: own }] : [])]) {
      if (!((r.s.arrival ?? 0) > 0)) continue;
      const at = this.toScreen(r.s.x, r.s.y);
      if (at.visible) g.lineStyle(2, 0x7fe9ff, 0.3 + 0.4 * Math.abs(Math.sin(now / 90))).strokeCircle(at.x, at.y, ringR(r.s, at.scale) * 1.35);
    }
    let leadId: number | undefined;
    if(classicCombatHud) for (const m of this.hitMarks) {
      const at = this.toScreen(m.x, m.y);
      if (!at.visible) continue;
      const age = (now - m.at) / (m.kill ? 600 : 320), s = m.kill ? 12 + 6 * age : 6, a = 1 - age;
      g.lineStyle(m.kill ? 3 : 2, m.kill ? 0xff5a5a : 0xffffff, a);
      for (const q of [1, -1]) { g.lineBetween(at.x - s, at.y - s * q, at.x - s * 0.4, at.y - s * 0.4 * q); g.lineBetween(at.x + s, at.y + s * q, at.x + s * 0.4, at.y + s * 0.4 * q); }
    }
    intents.autoFireReady = false;
    if (!alive || !own) return;
    const me2 = this.toScreen(own.x, own.y), range = (TUNE.weapon.bulletSpeed * primaryLife(own.chassis,TUNE,own.loadout ?? 0)) / TUNE.net.tickHz;
    // Phone auto-fire: whatever the aim help would lock onto (ships first, then rocks).
    const aimRange=own.chassis===CARRIER?840:own.chassis===8?180:TUNE.weapon.assistRange;
    intents.autoFireReady = !!assistPick(own.x, own.y, own.heading, [...enemies.map((r) => ({ x: r.s.x, y: r.s.y, ship: true })), ...this.net.asteroidRender({x:own.x,y:own.y,radius:aimRange}).map((r) => ({ x: r.x, y: r.y, ship: false }))], TUNE,aimRange,own.chassis===CARRIER?20:undefined);
    // Lead marker: where to aim at the nearest enemy ahead, inside gun range.
    if (d.leadPip) {
      let best: { s: ShipState; id: number; dist: number } | null = null;
      for (const r of enemies) {
        if ((r.s.arrival ?? 0) > 0) continue;
        const dx = wrapDelta(r.s.x, own.x, W), dy = wrapDelta(r.s.y, own.y, H), dist = Math.hypot(dx, dy);
        if (dist > range || Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - own.heading)) > (d.leadConeDeg * Math.PI) / 180) continue;
        if (!best || dist < best.dist) best = { s: r.s, id: r.id, dist };
      }
      if (best) {
        // Lead from where the enemy is drawn: the server checks our shots against what we saw.
        const v = shipVelocity(best.s);
        let px = best.s.x, py = best.s.y;
        for (let i = 0; i < 2; i++) { const t = Math.hypot(wrapDelta(px, own.x, W), wrapDelta(py, own.y, H)) / TUNE.weapon.bulletSpeed; px = best.s.x + v.vx * t; py = best.s.y + v.vy * t; }
        const pip = this.toScreen(px, py), at = this.toScreen(best.s.x, best.s.y);
        if (pip.visible && at.visible && !classicCombatHud) {
          leadId=best.id;
          // A hit on this target pops the diamond: bigger, filled, red-hot when it reached the hull.
          const last=this.hitMarks.slice().reverse().find(m=>!m.kill && m.id===leadId && now-m.at<d.hitMarkMs);
          const pop=last?1-(now-last.at)/d.hitMarkMs:0,hot=last?.hull?0xff6a4a:0xffffff;
          const r=7+6*pop;
          const points=[{x:pip.x,y:pip.y-r},{x:pip.x+r,y:pip.y},{x:pip.x,y:pip.y+r},{x:pip.x-r,y:pip.y}];
          if(last)g.fillStyle(hot,.45*pop).fillPoints(points,true);
          g.lineStyle(last?5:4,0x080e16,.94).strokePoints(points,true);
          g.lineStyle(last?2.4:1.6,last?hot:0xc9eeff,.98).strokePoints(points,true);
          if(last)for(const [sx,sy] of [[-1,0],[1,0],[0,-1],[0,1]]){
            g.lineStyle(4,0x080e16,.9*pop).lineBetween(pip.x+sx*(r+3),pip.y+sy*(r+3),pip.x+sx*(r+8),pip.y+sy*(r+8));
            g.lineStyle(2,hot,pop).lineBetween(pip.x+sx*(r+3),pip.y+sy*(r+3),pip.x+sx*(r+8),pip.y+sy*(r+8));
          }
        } else if (pip.visible && at.visible) {
          g.lineStyle(1, 0xffd27a, 0.35).lineBetween(at.x, at.y, pip.x, pip.y);
          g.lineStyle(2, 0xffd27a, 0.9).strokeCircle(pip.x, pip.y, 7);
          g.fillStyle(0xffd27a, 0.9).fillCircle(pip.x, pip.y, 1.8);
        }
      }
    }
    if(!classicCombatHud){
      // Every shot of ours that lands: a cel burst where it struck, popping outward. Shield hits are
      // white and small; hull hits are bigger, red-hot, with a bright core.
      for(const impact of this.hitMarks.filter(m=>!m.kill&&now-m.at<d.hitMarkMs).slice(-6)){
        const at=this.toScreen(impact.x,impact.y),age=(now-impact.at)/d.hitMarkMs,alpha=1-age*age;
        if(!at.visible||alpha<=0)continue;
        const hull=!!impact.hull,inner=(hull?5:3)+(hull?8:5)*age,outer=inner+(hull?9:6)*(1-age*.5),colour=hull?0xff6a4a:0xeaf9ff;
        for(const [width,c] of [[hull?6:5,0x080e16],[hull?3:2,colour]] as const){
          g.lineStyle(width,c,alpha);
          for(const [sx,sy] of [[1,1],[1,-1],[-1,1],[-1,-1]])g.lineBetween(at.x+sx*inner*.7,at.y+sy*inner*.7,at.x+sx*outer*.7,at.y+sy*outer*.7);
        }
        if(hull&&age<.45)g.fillStyle(0xfff3d6,1-age/.45).fillCircle(at.x,at.y,4*(1-age));
      }
    }
    // Enemies just off screen: red arrows on the edge, brighter when closer.
    const m = 34, list = enemies.map((r) => { const dx = wrapDelta(r.s.x, own.x, W), dy = wrapDelta(r.s.y, own.y, H); return { r, dx, dy, dist: Math.hypot(dx, dy), at: this.toScreen(r.s.x, r.s.y) }; })
      .filter((e) => e.dist <= d.offscreenRange && (!e.at.visible || e.at.x < m || e.at.x > w - m || e.at.y < m || e.at.y > h - m)).sort((a, b) => a.dist - b.dist).slice(0, classicCombatHud ? d.offscreenMax : Math.min(2,d.offscreenMax));
    for (const e of list) {
      const a = Math.atan2(e.dy, e.dx), ca = Math.cos(a), sa = Math.sin(a);
      const t = Math.min(Math.abs((w / 2 - m) / (ca || 1e-6)), Math.abs((h / 2 - m) / (sa || 1e-6)));
      const x = w / 2 + ca * t, y = h / 2 + sa * t, s = 9, alpha = 0.45 + 0.5 * (1 - e.dist / Math.max(1, d.offscreenRange));
      if(!classicCombatHud){
        const cy=Phaser.Math.Clamp(y,intents.touch?66:38,h-(intents.touch?88:44));
        const points=[{x:x-ca*6-sa*5,y:cy-sa*6+ca*5},{x:x+ca*5,y:cy+sa*5},{x:x-ca*6+sa*5,y:cy-sa*6-ca*5}];
        g.lineStyle(5,0x080e16,.9).strokePoints(points);
        g.lineStyle(2,0xff8a84,alpha+.12).strokePoints(points);
        continue;
      }
      g.fillStyle(0xff6b6b, alpha).fillTriangle(x + ca * s, y + sa * s, x - ca * s * 0.6 - sa * s * 0.7, y - sa * s * 0.6 + ca * s * 0.7, x - ca * s * 0.6 + sa * s * 0.7, y - sa * s * 0.6 - ca * s * 0.7);
    }
    // Hits on us: a red arc on the side they came from.
    const rr = ringR(own, me2.scale) * 1.55;
    for (const x of classicCombatHud?this.hitFrom:this.hitFrom.slice(-1)) {
      if(!classicCombatHud){
        const fade=Math.max(0,1-(now-x.at)/d.hitFromMs);
        if(!fade)continue;
        const from=this.toScreen(own.x+Math.cos(x.angle)*48,own.y+Math.sin(x.angle)*48);
        const a=Math.atan2(from.y-me2.y,from.x-me2.x),r=rr*.9;
        for(const [width,col] of [[7,0x080e16],[3,x.shield?0x7be3ff:0xff976e]]){
          g.lineStyle(width,col,fade).beginPath();
          g.arc(me2.x,me2.y,r,a-.24,a+.24,false);g.strokePath();
          g.lineBetween(me2.x+Math.cos(a)*(r-2),me2.y+Math.sin(a)*(r-2),me2.x+Math.cos(a)*(r+5),me2.y+Math.sin(a)*(r+5));
        }
        continue;
      }
      const a = 1 - (now - x.at) / d.hitFromMs;
      g.lineStyle(4, 0xff5a5a, 0.85 * a).beginPath();
      g.arc(me2.x, me2.y, rr, x.angle - 0.45, x.angle + 0.45, false);
      g.strokePath();
    }
    const kc = this.killConfirm;
    if (kc && now - kc.at < d.killConfirmMs) {
      const a = Math.min(1, (d.killConfirmMs - (now - kc.at)) / 400);
      if(!classicCombatHud){
        const x=w/2,y=h*(intents.touch?.73:.72),width=156;
        g.fillStyle(0x141a21,.92*a).fillRect(x-width/2,y-10,width,20);
        g.lineStyle(1,0x667583,a).strokeRect(x-width/2,y-10,width,20);
        this.killText.setVisible(true).setText(kc.name?'KILL · '+kc.name.slice(0,16):'KILL CONFIRMED').setPosition(x,y).setAlpha(a).setFontSize(11).setColor('#edf4f8');
        return;
      }
      this.killText.setVisible(true).setText(`+1 KILL${kc.name ? ` · ${kc.name}` : ''}`).setPosition(me2.x, me2.y - rr - 18 - 10 * ((now - kc.at) / d.killConfirmMs)).setAlpha(a);
    }
  }

  /**
   * Flight audio: one call per frame with this
   * frame's effects, plus edges in our own ship's state (dash, launches), level-ups and Arena moments.
   * Other ships' sounds are quieter and panned by where they are on screen. M toggles mute.
   */
  private soundPrev = { dash: 0, missiles: -1, mines: -1, cards: 0, arenaPhase: '', arenaLeft: -1 };
  private playSounds(fx: NetFx[]): void {
    if (intents.consume('mute')) setMuted(!isMuted());
    const { w, h } = logicalSize(), me = this.net.myId;
    const at = (x: number, y: number) => { const s = this.toScreen(x, y); return spatial(s.x, s.y, w, h, s.visible); };
    // Shield sounds (owner, 17 Dec 2026): quieter, and only when one server tick's shield damage reaches
    // SHIELD_SFX_MIN_DAMAGE, so drone turret, CIWS and base turret chip damage stays silent while gun
    // volleys, missiles, mines, rams and towers still ring. Servers without dmg keep the old behaviour.
    let ownShield = 0, landedShield = 0;
    for (const f of fx) {
      if (f.kind === 'shot') { if (f.id === me) play(this.net.predicted && weaponIn(this.net.predicted,0)===1?'spread':'shot'); else { const p = this.shipAt.get(f.id); if (p) play('shot', at(p.x, p.y)); } }
      else if (f.kind === 'turret') {
        const own = f.id === me;
        const ship = own ? this.net.predicted : this.shipAt.get(f.id);
        if (ship) {
          const pos = own ? { volume: 1, pan: 0 } : at(ship.x, ship.y);
          play(isCapital(ship.chassis) ? 'ciws' : 'drone', pos);
        }
      }
      else if (f.kind === 'landed') { if (f.hull) play('hitHull'); else landedShield += f.dmg ?? Infinity; }
      else if (f.kind === 'hull') { if (f.id === me) play('hurt'); }
      else if (f.kind === 'shield') { if (f.id === me) ownShield += f.dmg ?? Infinity; }
      else if (f.kind === 'shieldBreak') play('shieldBreak', f.id === me ? {} : at(f.x, f.y));
      else if (f.kind === 'explosion') { if (f.killer === me && f.id !== me) play('kill'); }
      else if (f.kind === 'burst') play('rock', at(f.x, f.y));
      else if (f.kind === 'blast') { if (!f.shot) play('blast', at(f.x, f.y)); }
      else if (f.kind === 'ram') play('ram', at(f.x, f.y));
      else if (f.kind === 'collected') play(f.pickup === 'salvage' || f.pickup === 'fuel' ? f.pickup : 'pickup');
    }
    if (landedShield >= SHIELD_SFX_MIN_DAMAGE) play('hitShield', { volume: SHIELD_SFX_VOLUME });
    if (ownShield >= SHIELD_SFX_MIN_DAMAGE) play('shieldDamage', { volume: SHIELD_SFX_VOLUME * 0.72 });
    const s = this.net.predicted, prev = this.soundPrev;
    if (s && s.hp > 0) {
      if (s.dashTime > 0 && prev.dash <= 0) play('dash');
      if (prev.missiles >= 0 && s.missileShots > prev.missiles) { this.lastCast[0]=this.time.now; play(weaponIn(s,1)===1?'chain':'missile'); }
      if (prev.mines >= 0 && s.mineShots > prev.mines) { this.lastCast[1]=this.time.now; play(weaponIn(s,3)===1?'gravity':'mine'); }
      prev.dash = s.dashTime; prev.missiles = s.missileShots; prev.mines = s.mineShots;
    } else { prev.dash = 0; prev.missiles = -1; prev.mines = -1; }
    const cards = this.net.cards.length;
    if (cards > 0 && prev.cards === 0) play('levelUp');
    prev.cards = cards;
    const av = this.net.arena;
    if (av) {
      if (av.phase === 'countdown' && av.left !== prev.arenaLeft && av.left > 0 && av.left <= 3) play('beep');
      if (prev.arenaPhase === 'countdown' && av.phase === 'live') { play('beepHigh'); play('fight'); }
      if (prev.arenaPhase === 'live' && av.phase === 'over') play(!av.winner ? 'draw' : av.winner === this.net.clan ? 'victory' : 'defeat');
      prev.arenaPhase = av.phase; prev.arenaLeft = av.left;
    }
  }

  /** The in-flight menu (flightMenu.ts) is open over the run; the ship's input is held neutral. */
  private menuOpen = false;
  private openMenu(): void {
    if (this.menuOpen) return;
    this.menuOpen = true;
    play('tap');
    const leave = this.survival ? {label:'END RUN',confirm:true,run:()=>{this.net.close();this.scene.start('menu');}} : this.planet === TUTORIAL ? { label: 'LEAVE LESSON', confirm: false, run: () => { this.net.close(); this.scene.start('lessons'); } }
      : isArenaPlanet(this.planet) ? { label: 'LEAVE MATCH', confirm: true, run: () => { this.net.close(); this.scene.start('arena-lobby'); } }
      : isTavern(this.planet) ? { label: 'LEAVE TAVERN', confirm: false, run: () => { this.net.close(); this.scene.start('menu'); } }
      : undefined;
    const data: FlightMenuData = { leave, planet: this.planet, onClose: () => { this.menuOpen = false; this.readChatSettings(); } };
    this.scene.launch('flight-menu', data);
  }
  private closeMenu(): void {
    if (this.scene.isActive('flight-menu')) this.scene.stop('flight-menu');
    this.menuOpen = false;
  }

  /** Arena Leave button (owner, 4 December 2026): the first press arms it, a second within 3 s leaves. */
  private arenaLeave: { x: number; y: number; w: number; h: number } | null = null;
  private arenaLeaveArmedAt = -1e9;
  private requestArenaLeave(): boolean {
    const now = performance.now();
    if (now - this.arenaLeaveArmedAt > 3000) { this.arenaLeaveArmedAt = now; play('tap'); return false; }
    this.net.close();
    this.scene.start('arena-lobby');
    return true;
  }

  private arenaLeaveText: Phaser.GameObjects.Text | null = null;
  private killFeedTexts: Phaser.GameObjects.Text[] = [];
  private arenaStartAt = -1e9;
  private lastArenaPhase = '';
  /**
   * Arena (owner, 29 November 2026): the status box (phase, round timer, team kills), big moments
   * (countdown, FIGHT!, the summary with the winner and MVP) and the respawn countdown. Display only.
   */
  private drawArena(w:number,h:number):void{
    if(!isArenaPlanet(this.planet))return;
    if(!this.siegeTexts.length)this.siegeTexts=[0,1,2].map(()=>text(this,0,0,'',11,'#ffffff').setOrigin(.5,0).setDepth(955).setVisible(false));
    if(!this.warBig){
      this.warBig=text(this,0,0,'',48,'#ffffff').setOrigin(.5).setDepth(958).setAlign('center').setStroke('#081426',6);
      this.warSub=text(this,0,0,'',15,'#dfe8ff').setOrigin(.5,0).setDepth(958).setAlign('center').setStroke('#081426',4);
    }
    const big=this.warBig!,sub=this.warSub!;
    this.siegeTexts.forEach(t=>t.setVisible(false));big.setVisible(false).setScale(1).setAlpha(1);sub.setVisible(false).setAlpha(1);
    if(!this.arenaLeaveText){this.arenaLeaveText=text(this,0,0,'',10,'#dfe8ff').setOrigin(.5).setDepth(956);this.killFeedTexts=[0,1,2].map(()=>text(this,0,0,'',11,'#dfe8ff').setOrigin(0,0).setDepth(955).setStroke('#081426',3));}
    this.arenaLeaveText.setVisible(false);this.killFeedTexts.forEach(t=>t.setVisible(false));this.arenaLeave=null;
    const av=this.net.arena;if(!av||this.net.status!=='open')return;
    const [t1,t2,t3]=this.siegeTexts,box=objectiveBox(w,intents.touch,this.mobilePanel),g=this.overlay,now=performance.now();
    const k=av.kills,mine=this.net.clan,live=av.phase==='live',ph=live&&!classicCombatHud?26:box.compact?38:48;
    const clock=(s:number)=>`${Math.floor(s/60)}:${String(Math.max(0,s)%60).padStart(2,'0')}`;
    const sideCss=(c:number)=>c===1?'#ff7a7f':'#7fc4ff';
    if(this.lastArenaPhase==='countdown'&&live)this.arenaStartAt=now;
    this.lastArenaPhase=av.phase;
    const line=(t:Phaser.GameObjects.Text,y:number,message:string,size=11)=>t.setVisible(true).setPosition(box.x,y).setFontSize(size).setText(message).setColor('#dfe8ff');
    if(live&&!classicCombatHud){
      const width=Math.min(174,box.w),x=box.x-width/2,y=box.y,side=width*.26;
      g.fillStyle(0x141a21,.94).fillRect(x,y,width,ph);
      g.lineStyle(1,0x56616c,.9).strokeRect(x,y,width,ph);
      g.fillStyle(0xff7a7f,.22).fillRect(x+1,y+1,side,ph-2);
      g.fillStyle(0x7fc4ff,.22).fillRect(x+width-side-1,y+1,side,ph-2);
      const score=(t:Phaser.GameObjects.Text,px:number,value:string,colour:string)=>line(t,y+6,value,11).setPosition(px,y+6).setColor(colour);
      score(t1,x+side/2,String(k[0]),sideCss(1));
      score(t2,box.x,clock(av.left),av.left<=30?'#ffb394':'#e7eff5');
      if(!this.net.warDown)score(t3,x+width-side/2,String(k[1]),sideCss(2));
    }else if(av.phase!=='over'){
      panel(g,box.x-box.w/2,box.y,box.w,ph,live?UI.uiDanger:UI.uiBorder);
      const phase=av.phase==='waiting'?`WAITING FOR PILOTS · ${av.left}s`:av.phase==='countdown'?`STARTS IN ${av.left}s`:`⏱ ${clock(av.left)}`;
      line(t1,box.y+3,box.w<260?phase:`ARENA · ${clanName(mine).toUpperCase()} · ${phase}`,box.compact?11:13);
      if(live&&av.left<=30)t1.setColor('#ffb394');
      line(t2,box.y+(box.compact?21:28),`${box.w<260?'C':'CRIMSON'} ${k[0]}  –  ${k[1]} ${box.w<260?'A':'AZURE'}${av.mvp===this.net.myId?' · ♛ YOU':''}`,box.compact?10:12);
    }
    if(this.net.warDown){const secs=Math.max(0,Math.ceil((this.net.warDown.until-now)/1000));line(t3,h*.42,secs?`RESPAWNING IN ${secs}`:'RESPAWNING…',16);}
    // The objective tag sits right under the status box; Leave and the kill feed move down for it.
    const tagH=av.phase==='over'?0:this.drawObjectiveTag(box.x,box.y+ph+6,box.w);
    // Leave (a two-press confirm) just under the status box, and the kill feed below it.
    this.arenaLeave=null;
    const armed=now-this.arenaLeaveArmedAt<3000,lw=armed?150:84,lh=intents.touch?30:26;
    if(av.phase!=='over'){
      const lx=box.x+box.w/2-lw/2,ly=box.y+ph+tagH+6+lh/2;
      panel(g,lx-lw/2,ly-lh/2,lw,lh,armed?UI.uiDanger:UI.uiBorder,armed);
      this.arenaLeaveText.setVisible(true).setPosition(lx,ly).setText(armed?'TAP AGAIN TO LEAVE':'LEAVE').setFontSize(intents.touch?11:10).setColor(armed?'#ffd0c8':'#dfe8ff');
      this.arenaLeave={x:lx,y:ly,w:lw,h:lh};
      intents.uiZones.push({x:lx,y:ly,hw:lw/2,hh:lh/2});
    }
    // The kill feed is drawn for every planet now, top right (render/killFeed.ts).
    // Big, centred moments; small screens put the detail line above a smaller title.
    const small=w<700||h<500,cx=w/2,below=box.y+ph+tagH,cy=Math.max(h*(small?.24:.3),below+(small?34:44));
    const show=(title:string,colour:string,size:number,detail='',detailColour='#dfe8ff')=>{
      big.setVisible(true).setText(title).setColor(colour).setFontSize(small?size*.6:size).setPosition(cx,cy);
      if(!detail)return;
      sub.setVisible(true).setText(detail).setColor(detailColour).setFontSize(small?12:15).setWordWrapWidth(Math.min(560,w-40));
      if(small){sub.setPosition(cx,below+6);big.setPosition(cx,below+12+sub.displayHeight+big.displayHeight/2);}
      else sub.setPosition(cx,cy+big.displayHeight/2+8);
    };
    if(av.phase==='countdown'){
      const urgent=av.left<=3;
      show(String(av.left),urgent?'#ff8a80':'#ffffff',urgent?72:60,`TEAM DEATHMATCH · you fly for ${clanName(mine).toUpperCase()}`,sideCss(mine));
      big.setScale(1+.12*Math.max(0,1-(now%1000)/300));
    }else if(live&&now-this.arenaStartAt<3000){
      const a=Math.min(1,(3000-(now-this.arenaStartAt))/600);
      show('FIGHT!','#ff5a5a',64,`Most kills in ${clock(TUNE.arena.roundSeconds)} wins`);
      big.setAlpha(a);sub.setAlpha(a);
      if(now-this.arenaStartAt<350)g.fillStyle(0xff3a3a,.22*(1-(now-this.arenaStartAt)/350)).fillRect(0,0,w,h);
    }else if(av.phase==='over'){
      const mvp=av.pilots.find(p=>p.id===av.mvp),me=av.pilots.find(p=>p.id===this.net.myId);
      const title=av.winner?`${clanName(av.winner).toUpperCase()} WINS`:'DRAW';
      const verdict=!av.winner?'DRAW':av.winner===mine?'VICTORY':'DEFEAT';
      const pw=Math.min(520,w-32),pht=small?170:200,px=cx-pw/2,py=small?Math.max(12,h/2-pht/2):cy-52;
      panel(g,px,py,pw,pht,av.winner===1?0xe35c65:av.winner===2?0x4aa8ff:UI.uiBorder,true);
      show(title,av.winner?sideCss(av.winner):'#ffd98a',44,
        `${verdict} · Kills: Crimson ${k[0]} · Azure ${k[1]}\n${mvp?`MVP ♛ ${mvp.name} · ${mvp.kills} kill${mvp.kills===1?'':'s'} · ${mvp.damage} damage`:'No MVP: nobody scored'}\n${me?`You: ${me.kills} kill${me.kills===1?'':'s'} · ${me.deaths} death${me.deaths===1?'':'s'} · ${me.damage} damage`:''}\nBack to the Arena lobby in ${av.left}s`,
        verdict==='VICTORY'?'#c7f1dd':verdict==='DEFEAT'?'#ffd0c8':'#dfe8ff');
      big.setPosition(cx,py+(small?24:36));sub.setPosition(cx,py+(small?44:68));
    }
  }

  /**
   * The Warzone's key moments, big and centred (owner, 28 November 2026): who is here before it starts,
   * the countdown, an unmistakable start, and a summary of the outcome. Text only: play and input go on.
   */
  private drawWarMoments(sg:NonNullable<NetClient['siege']>,w:number,h:number,below:number):void{
    if(!this.warBig){
      this.warBig=text(this,0,0,'',48,'#ffffff').setOrigin(.5).setDepth(958).setAlign('center').setStroke('#081426',6);
      this.warSub=text(this,0,0,'',15,'#dfe8ff').setOrigin(.5,0).setDepth(958).setAlign('center').setStroke('#081426',4);
    }
    const big=this.warBig!,sub=this.warSub!,now=performance.now(),g=this.overlay,L=this.net.layout!;
    big.setVisible(false).setScale(1);sub.setVisible(false);
    if(this.lastWarPhase==='countdown'&&sg.phase==='war')this.warStartAt=now;
    this.lastWarPhase=sg.phase;
    const defender=this.net.clan===L.clan,cx=w/2,small=w<700||h<500,cy=Math.max(h*(small?.24:.3),below+(small?34:44));
    // Small screens put the detail line above a smaller title, keeping both clear of the ship.
    const show=(title:string,colour:string,size:number,detail='',detailColour='#dfe8ff')=>{
      big.setVisible(true).setText(title).setColor(colour).setFontSize(small?size*.6:size).setPosition(cx,cy);
      if(!detail)return;
      sub.setVisible(true).setText(detail).setColor(detailColour).setFontSize(small?12:15).setWordWrapWidth(Math.min(560,w-40));
      if(small){sub.setPosition(cx,below+6);big.setPosition(cx,below+12+sub.displayHeight+big.displayHeight/2);}
      else sub.setPosition(cx,cy+big.displayHeight/2+8);
    };
    const clanCss=(c:number)=>c===1?'#ff7a7f':'#7fc4ff';
    if(sg.phase==='peace'){
      show('WARZONE','#ffd98a',30,`Waiting for pilots: Crimson ${sg.crimson} · Azure ${sg.azure}\nThe war starts when both sides have at least one pilot`);
    }else if(sg.phase==='countdown'){
      const urgent=sg.left<=5;
      show(String(sg.left),urgent?'#ff8a80':'#ffffff',urgent?72:60,`WAR STARTS IN · you ${defender?'DEFEND the Nexus':'ATTACK the Nexus'}`);
      big.setScale(1+.12*Math.max(0,1-(now%1000)/300));
    }else if(sg.phase==='war'&&now-this.warStartAt<3000){
      const a=Math.min(1,(3000-(now-this.warStartAt))/600);
      show('WAR!','#ff5a5a',64,defender?'Defend the Nexus: keep the towers and shield up':'Attack: destroy the towers, break the shield, destroy the Nexus');
      big.setAlpha(a);sub.setAlpha(a);
      if(now-this.warStartAt<350){g.fillStyle(0xff3a3a,.22*(1-(now-this.warStartAt)/350)).fillRect(0,0,w,h);}
    }else if(sg.phase==='release'){
      show(`${sg.left}`,'#ffd98a',40,'A side has no pilots left: the war ends if nobody returns');
    }else if(sg.phase==='over'){
      big.setAlpha(1);sub.setAlpha(1);
      const won=sg.winner===this.net.clan,why=sg.reason==='treasury'?'NEXUS DESTROYED':sg.reason==='tickets'?'ATTACKERS OUT OF TICKETS':'THE DEFENCE HELD';
      const k=sg.kills??[0,0],secs=sg.seconds??0,clock=`${Math.floor(secs/60)}:${String(secs%60).padStart(2,'0')}`;
      const towers=sg.turrets.filter(v=>v<=0).length;
      const pw=Math.min(520,w-32),ph=small?170:190,px=cx-pw/2,py=small?Math.max(12,h/2-ph/2):cy-52;
      panel(g,px,py,pw,ph,sg.winner===1?0xe35c65:0x4aa8ff,true);
      show(`${clanName(sg.winner).toUpperCase()} WINS`,clanCss(sg.winner),44,
        `${won?'VICTORY':'DEFEAT'} · ${why}\nRound ${clock} · Kills: Crimson ${k[0]} · Azure ${k[1]}\nTowers destroyed ${towers}/${sg.turrets.length} · Shield ${sg.broken?'broken':'held'} · Nexus ${Math.round(100*Math.max(0,sg.treasury)/Math.max(1,TUNE.siege.treasuryHp))}%${sg.mvp?`\nTop pilot: ${sg.mvp} (${sg.mvpKills} kills)`:''}\nThe Warzone resets in ${sg.left} s`,
        won?'#c7f1dd':'#ffd0c8');
      big.setPosition(cx,py+(small?24:36));sub.setPosition(cx,py+(small?44:68));
    }
  }

  /** Arrival warning (owner): what kind of planet this is and what to expect. */
  private arrivalNote(): string {
    if(this.survival?.trial==='missiles')return 'MISSILE TRIAL  ·  NO RECORD\nHold Q or the missile button.';
    if(this.survival?.trial==='spread')return 'SPREAD SHOT  ·  NO RECORD\nDash to ram while the nose glows.';
    if(this.survival?.trial==='puffin')return 'PUFFIN TRIAL  ·  NO RECORD\nCut up close for +50% minerals.';
    if(this.survival?.trial==='kestrel')return 'KESTREL TRIAL  ·  NO RECORD\nHeavy rounds. Time your shots.';
    if(this.survival?.trial)return 'CARRIER TRIAL  ·  NO RECORD\nFire within 40° to direct interceptors.';
    if(this.survival)return 'SURVIVAL · '+this.survival.biome.toUpperCase()+'\nSurvive 20 minutes. Aim to auto-fire.';
    const home = planetClan(this.planet);
    if (this.planet === TUTORIAL) return '';
    if (isArenaPlanet(this.planet)) return `ARENA · TEAM DEATHMATCH · ${clanName(this.net.clan).toUpperCase()}\nMost kills when the timer ends wins. Nothing banks here`;
    if (isWarPlanet(this.planet)) return this.net.clan === home ? 'WARZONE · YOU DEFEND\nKeep the Nexus alive; you cannot fire from inside your shield' : 'WARZONE · YOU ATTACK\nDestroy the towers, break the shield, destroy the Nexus';
    if (this.planet === 'alpha') return 'LAWLESS SPACE\nBots will hunt you down';
    if (isTavern(this.planet)) return 'SPACE TAVERN\nWeapons are offline. Meet pilots and chat';
    if (!home) return 'SATELLITE\nFarm and fight; no turrets, no shields';
    const owner = clanName(home).toUpperCase();
    return this.net.clan === home ? `${owner} HOME\nMine fuel for the Nexus; hold Down over a landing pad to dock and unload it` : `${owner} TERRITORY\nTheir turrets fire on sight. Their shield keeps you out`;
  }

  /** Seconds into this run (client clock from drop-in; the server's own count decides the bank). */
  private runSeconds(): number {
    return this.runStartedAt ? (Date.now() - this.runStartedAt) / 1000 : 0;
  }

  /** " ×1.2" on the warp button while the haul bonus is up, where minerals bank. */
  private warpBonusLabel(): string {
    if (this.net.layout || this.planet === TUTORIAL) return '';
    const bonus = haulBonus(this.runSeconds(), TUNE);
    return bonus > 0 ? ` ×${(1 + bonus).toFixed(1)}` : '';
  }

  /**
   * Clan home planet: the shield
   * dome over the treasury and pads, the landing pads, the treasury with the clan's total, the base
   * turrets, and the gate where non-members arrive. Arrival warning and the docked banner.
   */
  private drawBase(p: ShipState | null, w: number, h: number): void {
    const layout = this.net.layout;
    const now = this.time.now;
    // Banner: arrival note for 6 s, then docking status at home.
    let note = '';
    if (performance.now() - this.arrivedAt < 6000) note = this.arrivalNote();
    // Haul bonus starts (owner, 20 November 2026): a short note where minerals bank; play continues.
    const run = this.runSeconds(), start = TUNE.salvage.haulBonusStartSeconds;
    if (!this.net.layout && this.planet !== TUTORIAL && run >= start && run < start + 6) note = `HAUL BONUS\n+${Math.round(TUNE.salvage.haulBonusPerMinute * 100)}% to your bank every minute you stay (up to +${Math.round(TUNE.salvage.haulBonusMax * 100)}%)`;
    if (this.net.docked) {
      const d = this.net.deposited;
      note = 'DOCKED · REPAIRING' + (d && performance.now() - d.at < 3000 ? `\n+${d.amount} fuel to the ${clanName(this.net.clan)} Nexus` : '');
    }
    this.banner.setVisible(!this.cardsShowing&&!this.urgentMessage&&!this.tipActive&&!intents.helpHeld&&!isTeamPlanet(this.planet)&&!!note && this.net.status==='open' && !this.net.death && !this.net.extracted).setText(note).setPosition(hintBox(w,h,intents.touch,this.cardRowTop).x,hintBox(w,h,intents.touch,this.cardRowTop).bottom-42);
    styleClanBanner(this.banner,layout?.clan??0,this.net.clan===layout?.clan,!!this.net.docked,w,intents.touch);
    this.banner.setWordWrapWidth(hintBox(w,h,intents.touch,this.cardRowTop).w-20,true);
    this.treasuryText.setVisible(false);
    this.gateText.setVisible(false);
    if (!layout || !p) return;
    const labels=drawClanBase(this.world,{layout,own:p,member:this.net.clan===layout.clan,docked:!!this.net.docked,now,tune:TUNE,
      project:(x,y)=>this.toScreen(x,y),aim:this.baseAim,firedAt:this.baseFiredAt,barrels:this.baseBarrels,viewport:this.view,idleScan:!this.net.siege,impacts:this.effects,
      rigs:this.buildingRigs,sun:this.frame.sun,daylight:this.frame.daylight,brightness:this.objectLight(),
      siege:this.net.siege?{towers:this.net.siege.turrets.map(h=>h/TUNE.siege.turretHp),shield:this.net.siege.shield/TUNE.siege.shieldHp,nexus:this.net.siege.treasury/TUNE.siege.treasuryHp,broken:this.net.siege.broken}:undefined});
    if(labels.treasury){
      const at=labels.treasury,total=this.net.treasury?.total??0;
      const below=at.labelY??at.y+78*at.scale,labelY=!intents.touch&&below>h-138?at.y-220*at.scale:below;
      this.treasuryText.setVisible(true).setText(`${clanName(layout.clan).toUpperCase()} NEXUS\n${this.net.siege?`HEALTH ${Math.round(this.net.siege.treasury)} / ${TUNE.siege.treasuryHp}`:`FUEL ${total.toLocaleString('en-US')}`}`)
        .setPosition(at.x,labelY).setStroke('#102035',3);
    }
    if(labels.gate)this.gateText.setVisible(true).setPosition(labels.gate.x,labels.gate.y+145*labels.gate.scale).setStroke('#102035',3);
  }

  /**
   * The Tavern's station stands where the planet would be: centred, planet-sized, and rolling under the
   * pilot as they fly, as the planet surface would (render/station3d.ts).
   */
  private drawStation(w:number,h:number):void{
    if(!this.station&&!this.stationFlat)return;
    // Only real flying turns it: the warp-in and warp-out camera sweep (orbit travel) would tumble it.
    const cam=this.frame.camera,flying=this.orbit.phase==='flight',from=flying?this.stationFrom:null;
    if(from){
      const dx=wrapDelta(cam.x,from.x,W),dy=wrapDelta(cam.y,from.y,H),d=Math.hypot(dx,dy);
      // The surface facing the pilot moves opposite to their travel; a jump (respawn) does not spin it.
      if(d<TUNE.ship.maxSpeed)this.station?.roll(-dx,-dy,d/clientTune.render.planetRadius);
    }
    this.stationFrom=flying?{x:cam.x,y:cam.y}:null;
    const k=clientTune.render.planetRadius*this.view.k*clientTune.render.stationScale/STATION_REACH;
    if(this.station)this.station.draw({at:{x:w/2,y:h/2,scale:k,visible:true},spin:0,rolled:true,sun:this.frame.sun,daylight:this.frame.daylight,brightness:this.objectLight()});
    else if(this.stationFlat){
      this.stationFlat.clear();
      // Flat stand-in: turn it with the pilot's travel across the map.
      drawFlatStation(this.stationFlat,w/2,h/2,k,(cam.x/W-cam.y/H)*Math.PI*2);
    }
  }
  /** The Tavern station is on screen this frame (test hook). */
  stationShown():boolean{return !!this.station?.visible();}
  /** The Tavern station's rolled orientation as a quaternion [x, y, z, w] (test hook). */
  stationOrientation():number[]|null{return this.station?.orientation()??null;}

  /** Leaderboard names, top to bottom (test hook). */
  boardOrder(): string[] {
    return [...this.board.entries()].sort((a, b) => a[1].y - b[1].y).map(([id]) => this.net.roster.get(id)?.name ?? '');
  }

  /** Death-screen buttons once shown (test hook). */
  deathButtonZones(): { id: string; x: number; y: number }[] {
    if (this.summary) return this.resultButtons.map((b) => ({ id: b.id, x: b.x, y: b.y }));
    return this.time.now - this.deathShownAt > 700 ? this.deathButtons.map((b) => ({ id: b.id, x: b.x, y: b.y })) : [];
  }

  debugExplosion(): void {
    const p = this.net.predicted;
    if (p) this.explosions.push(new Explosion(p.x, p.y + 140));
  }

  /** Debug only: a missile blast beside your ship (no damage), to review its ground light and ripple. */
  debugBlast(dx = 160, dy = 60, ms = 560, follow = false): void {
    const p = this.net.predicted;
    if (p) this.effects.push({ x: wrap(p.x + dx, W), y: wrap(p.y + dy, H), at: this.time.now, r: 60 * 1.6, ms, colour: 0xff8a3a, combat: 'missile', heavy: true, followId: follow ? this.net.myId : undefined });
  }

  /** Debug only: ground light and ripple counts this frame and the quality tier (test hook). */
  groundFx(): { lights: number; rings: number; tier: string } {
    return { lights: this.groundLights.length, rings: this.groundRings.length, tier: quality.tier };
  }

  /** Debug only: a blocked hit on your ship from the given screen angle, to review the shield effect. */
  debugShieldHit(angle = 0): void {
    this.ships.get(this.net.myId)?.shieldHit(angle);
  }

  explosionCount(): number {
    return this.explosions.length;
  }

  /** Current sunlight at the view centre (test hook). */
  lighting(): { brightness: number; daylight: number; sun: { x: number; y: number; z: number }; rotationDeg: number } {
    return { brightness: this.frame.brightness, daylight: this.frame.daylight, sun: this.frame.sun, rotationDeg: this.rotationDeg };
  }

  /**
   * How bright ships and other game objects are drawn. The ground goes properly dark at night, but
   * things you need to see only dim a little (owner decisions: asteroids and pickups 10%, ships 30%).
   */
  private objectLight(dim = clientTune.render.nightObjectDim): number {
    const night = 1 - (this.frame.brightness - 0.3) / 0.7;
    return 1 - dim * Math.max(0, Math.min(1, night));
  }

  /** Which rock renderer is in use, and how many 3D rocks are drawn (test hook). */
  rockMode(): { mode: string; drawn: number } {
    if(this.rocks instanceof ProjectedRocks)return {mode:'projected',drawn:this.rocks.count()};
    return this.rocks instanceof Rocks3D ? { mode: 'rocks3d', drawn: this.rocks.count() } : { mode: this.rocks instanceof PaintedRocks ? 'painted' : 'pixel', drawn: 0 };
  }

  /** World position to screen, through the planet projection. scale is screen pixels per world unit there. */
  private toScreen(wx: number, wy: number): { x: number; y: number; scale: number; visible: boolean } {
    const v = this.view;
    const p = projectOffset(wrapDelta(wx, v.cx, W), wrapDelta(wy, v.cy, H), clientTune.render.planetRadius);
    return { x: v.w / 2 + p.x * v.k, y: v.h / 2 + p.y * v.k, scale: p.scale * v.k, visible: p.visible };
  }

  /** Chain lightning arcs (jagged, flickering, fading) and gravity well rings around their ships. */
  private drawSlotWeapons(now:number):void{
    const g=this.pickupGlint,ms=clientTune.render.zapMs;
    this.zaps=this.zaps.filter(z=>now-z.at<ms);
    for(const z of this.zaps){
      for(let i=1;i<z.points.length;i++){
        const p=this.toScreen(z.points[i-1].x,z.points[i-1].y),q=this.toScreen(z.points[i].x,z.points[i].y);
        if(p.visible||q.visible)discharge(g,p,q,(now-z.at)/ms,i-1,z.points.length-1,p.scale);
      }
    }
    for(const [id,until] of this.wellUntil){
      if(now>=until){this.wellUntil.delete(id);continue;}
      const at=this.shipAt.get(id);if(!at)continue;
      const s=this.toScreen(at.x,at.y);if(!s.visible)continue;
      gravity(g,s.x,s.y,(TUNE.asteroid.pickupMagnetReach+TUNE.weapons.wellReach)*s.scale,now,until-now);
    }
  }

  /** "+N" pops rising from collected drops, and sparkles that fly to the mineral counter. */
  private drawGains(now:number):void{
    const ms=clientTune.render.pickupPopMs;
    this.gains=this.gains.filter(g=>now-g.at<ms);
    this.gainTexts.forEach((t,i)=>{
      const gain=this.gains[i];if(!gain){t.setVisible(false);return;}
      const k=(now-gain.at)/ms,at=this.toScreen(gain.x,gain.y);
      t.setVisible(at.visible).setText(gain.text).setColor(gain.colour).setPosition(at.x,at.y-16-18*k).setAlpha(k<.7?1:(1-k)/.3).setScale(k<.15?.7+2*k:1);
      if(gain.toCounter&&k<.6){
        // Ease in toward the MIN counter (top-left), shrinking as it goes.
        const f=k/.6,e=f*f,x=gain.sx+(70-gain.sx)*e,y=gain.sy+(24-gain.sy)*e,size=5*(1-f*.6);
        this.pickupGlint.fillStyle(0xffe7a6,.95).fillTriangle(x-size*2,y,x,y-size*.5,x+size*2,y).fillTriangle(x-size*2,y,x,y+size*.5,x+size*2,y)
          .fillTriangle(x,y-size*2,x-size*.5,y,x,y+size*2).fillTriangle(x,y-size*2,x+size*.5,y,x,y+size*2);
      }
    });
  }

  /**
   * Combat light on the planet surface (mobile fidelity pass, 18 December 2026): blasts, deaths,
   * hits, muzzle flashes, warp launches and nearby bolts light the ground, and heavy blasts and
   * ship deaths send a ripple across it. Reads only what is already drawn; looks only.
   * The low quality tier (render/quality.ts) keeps three lights and drops the ripples.
   */
  private feedGround(now: number): void {
    const rt = clientTune.render, v = this.view, lights = this.groundLights, rings = this.groundRings;
    lights.length = 0; rings.length = 0;
    const low = quality.tier === 'low';
    const reach = Math.hypot(v.w, v.h) / Math.max(1e-6, v.k) * .6;
    const near = (x: number, y: number, r: number): { dx: number; dy: number } | null => {
      const dx = wrapDelta(x, v.cx, W), dy = wrapDelta(y, v.cy, H);
      return Math.hypot(dx, dy) - r > reach ? null : { dx, dy };
    };
    const light = (x: number, y: number, radius: number, strength: number, colour: number): void => {
      if (strength <= .01) return;
      const at = near(x, y, radius);
      if (at) lights.push({ ...at, radius, strength: strength * rt.groundLightStrength, colour });
    };
    const ring = (x: number, y: number, radius: number, strength: number): void => {
      if (strength <= .01) return;
      const at = near(x, y, radius);
      if (at) rings.push({ ...at, radius, strength });
    };
    if (rt.groundLights === 1) {
      for (const e of this.effects) {
        const k = Math.min(1, (now - e.at) / e.ms), fade = 1 - k;
        const f = e.followId ? this.shipAt.get(e.followId) : undefined, x = f?.x ?? e.x, y = f?.y ?? e.y;
        if (e.heavy) light(x, y, e.r * 3, 1.1 * fade ** 1.5, 0xff9a4a);
        else if (e.progression === 'warp') light(x, y, 260, .9 * fade * fade, 0x7fe9ff);
        else if (e.combat === 'missile') light(x, y, e.r * 4, .9 * fade * fade, 0xffad65);
        else if (e.combat === 'ram') light(x, y, 160, .6 * fade * fade, 0xffa04a);
        else if (e.chips === 16) light(x, y, e.r * 1.5, 1.2 * fade * fade, 0xffc27a); // ship's final explosion
        else if (e.heal) light(x, y, 70, .4 * fade, 0x7dff9a);
        else if (e.sparkAngle !== undefined) light(x, y, 55, .45 * fade, 0xffd49c);
      }
      this.muzzleFlashes = this.muzzleFlashes.filter((m) => now - m.at < 90);
      for (const m of this.muzzleFlashes) light(m.x, m.y, 70, .55 * (1 - (now - m.at) / 90), m.own ? 0xffb27a : 0xff8a6a);
      let bolts = 0;
      for (const b of this.net.bullets) {
        if (bolts >= 24) break;
        const colour = gunTint(b);
        const before = lights.length;
        light(b.x, b.y, 38 * rt.bulletScale * gunScale(b.tier) * (b.spread ? .38 : b.tower ? .6 : 1), b.spread ? .12 : .3, colour);
        if (lights.length > before) bolts++;
      }
      lights.sort((a, b) => b.strength * b.radius - a.strength * a.radius);
      lights.length = Math.min(lights.length, low ? Math.min(3, rt.groundLightsMax) : rt.groundLightsMax);
    }
    if (rt.groundRipples === 1 && !low) {
      for (const e of this.effects) {
        const k = Math.min(1, (now - e.at) / e.ms), fade = 1 - k;
        const f = e.followId ? this.shipAt.get(e.followId) : undefined, x = f?.x ?? e.x, y = f?.y ?? e.y;
        if (e.heavy) ring(x, y, e.r * (.3 + k * 3.2), .9 * fade ** 1.2);
        else if (e.chips === 16) ring(x, y, e.r * (.2 + k * 1.3), fade);
        else if (e.progression === 'warp') ring(x, y, 40 + k * 320, .6 * fade);
      }
      rings.sort((a, b) => b.strength - a.strength);
    }
    this.ground.setLights(lights);
    this.ground.setRings(rings, rt.groundRipples === 1 && !low ? rt.groundRippleAmp : 0);
  }

  private makeShip(id:number,mine:boolean,chassis:number,palette:number):DrawnShip {
    if(this.survival&&!mine) return new RigShip(this,false,chassis,palette,veyrProfile(this,this.net.roster.get(id)?.name??''));
    return shipArtStatus==='ready'?new RigShip(this,mine,chassis,palette):new PlaceholderShip(this,mine,chassis,palette);
  }

  private startShipDeath(f:Extract<NetFx,{kind:'explosion'}>):void {
    const now=this.time.now,last=this.deathSeen.get(f.id);
    if(last!==undefined&&now-last<3000)return;
    this.deathSeen.set(f.id,now);
    if(this.deathSeen.size>128)this.deathSeen.delete(this.deathSeen.keys().next().value!);
    const state=f.ship??(f.id===this.net.myId?this.lastOwn:null);
    if(!state){
      const at = this.toScreen(f.x, f.y), {w,h} = logicalSize();
      play('explosion', f.id === this.net.myId ? {} : spatial(at.x, at.y, w, h, at.visible));
      this.explosions.push(new Explosion(f.x,f.y));return;}
    const palette=unlockById(this.net.roster.get(f.id)?.look?.palette)?.index??0;
    const ship=this.ships.get(f.id)??this.makeShip(f.id,f.id===this.net.myId,state.chassis,palette);
    this.ships.delete(f.id);
    (ship as DrawnShip).setOutline?.(null); // a wreck is dark, with no side highlight
    this.tags.get(f.id)?.destroy();this.tags.delete(f.id);
    this.turretAim.delete(f.id);this.remoteArrivals.delete(f.id);
    this.dyingShips.get(f.id)?.ship.destroy();
    // The wreck slides on along its last velocity (travel plus knockback), slowing as it crashes.
    const v=shipVelocity(state);
    this.dyingShips.set(f.id,{ship,state:{...state,x:f.x,y:f.y,speed:0,kx:0,ky:0,dashTime:0,dashCharge:0,shield:0},at:now,blasts:0,killer:f.killer,x:f.x,y:f.y,vx:v.vx,vy:v.vy,crash:rollDeathCrash(clientTune.render,Math.random,state.heading)});
  }

  private drawShipDeaths():void {
    const rt=clientTune.render,now=this.time.now;
    for(const [id,d] of this.dyingShips){
      const c=d.crash,s=d.state,capital=isCapital(s.chassis),r=shipRadius(s.hullMax,TUNE,s.chassis);
      // After the final explosion the empty rig only carries its flying parts until they burn out.
      if(c.burstAt!==undefined){
        const at=this.toScreen(s.x,s.y);at.scale*=powerGrowth(s.hullMax,TUNE);
        d.ship.update({...at,brightness:this.objectLight(rt.nightShipDim)*rt.deathBrightness,shadowX:at.x,shadowY:at.y,shadowAlpha:0,landed:1,destroying:true,crash:{pitch:0,bank:0,blown:c.blown}},s,now,{thrust:0,turn:0,aim:s.heading});
        if(now-c.burstAt>rt.deathPartLifeMs){d.ship.destroy();this.dyingShips.delete(id);}
        continue;
      }
      const age=now-d.at,pose=shipDestructionPose(age,rt);
      s.x=wrap(d.x+d.vx*pose.drift,W);s.y=wrap(d.y+d.vy*pose.drift,H);
      // Random spin slows with the slide; the random roll/pitch comes in over the first 150ms.
      const lean=Math.min(1,age/150);
      s.heading=c.heading0+c.spin*pose.drift;
      const at=this.toScreen(s.x,s.y);
      at.scale*=powerGrowth(s.hullMax,TUNE);
      // Fling a part (and what is mounted on it) outward from where it sits, with sparks where it tore.
      const tear=(part:{id:string;x:number;y:number},speed:number,spin:number,angle:number)=>{
        const len=Math.hypot(part.x,part.y),out=len>1?{x:part.x/len,y:part.y/len}:{x:Math.cos(angle),y:Math.sin(angle)};
        c.blown.push({id:part.id,at:now,vx:out.x*speed,vy:out.y*speed,spin,lifeMs:rt.deathPartLifeMs});
        for(let i=0;i<2;i++)this.effects.push({x:s.x+(Math.random()-.5)*r*.6,y:s.y+(Math.random()-.5)*r*.6,at:now,r:24,ms:200,colour:0xffdfa3,sparkAngle:Math.atan2(out.y,out.x)+(Math.random()-.5)*1.2});
      };
      // The moment it dies, two or three parts are already coming off: death reads at once.
      const {w,h} = logicalSize();
      const sound = id === this.net.myId ? { volume: 1 } : spatial(at.x, at.y, w, h, at.visible);
      if(!c.opened){
        play('rock', sound);
        c.opened=true;
        const parts=d.ship.crashCandidates?.()??[];
        for(const pick of c.openPicks){if(!parts.length)break;
          const [part]=parts.splice(Math.floor(pick*parts.length),1);
          tear(part,rt.deathPartSpeed*(1+pick*.3),(pick<.5?-1:1)*rt.deathPartSpin,pick*6.283);}
        this.effects.push({x:s.x,y:s.y,at:now,r:Math.max(14,r*.5),ms:160,colour:0xffffff,combat:'shot'});
      }
      d.ship.update({...at,brightness:this.objectLight(rt.nightShipDim)*pose.brightness,shadowX:at.x,shadowY:at.y,shadowAlpha:this.frame.daylight,landed:pose.progress,destroying:true,crash:{pitch:c.pitch*lean,bank:c.bank*lean,blown:c.blown}},s,now,{thrust:0,turn:0,aim:s.heading});
      while(d.blasts<c.blastAt.length&&age>=c.blastAt[d.blasts]){
        const n=d.blasts++,b=c.blastSpots[n],angle=b.angle;
        const along=capital?r*b.along:0, sideways=capital?r*b.side:0;
        const spread=capital?0:r*.47*b.reach*(1-pose.progress*.4);
        const parts=b.blowOff?d.ship.crashCandidates?.()??[]:[];
        if(parts.length)tear(parts[Math.floor(b.pick*parts.length)],b.partSpeed,b.partSpin,angle);
        const x=s.x+Math.cos(s.heading)*along-Math.sin(s.heading)*sideways+Math.cos(angle)*spread;
        const y=s.y+Math.sin(s.heading)*along+Math.cos(s.heading)*sideways+Math.sin(angle)*spread;
        if(age-c.blastAt[n]<200){
          if (n < 3) play('blast', { ...sound, volume: (sound.volume ?? 1) * .28 });
          // Bigger blasts with a white-hot core, so they read on small fighters too.
          const br=Math.max(10,r*(capital?.38:.22))*rt.deathBlastScale;
          this.effects.push({x,y,at:now,r:br,ms:capital?380:300,colour:0xffad65,combat:'missile'});
          this.effects.push({x,y,at:now,r:br*.4,ms:140,colour:0xffffff,combat:'shot'});
        }
        this.shipDeathSmall++;
      }
      if(pose.finished){
        play('explosion', sound);
        this.explosions.push(new Explosion(s.x,s.y,Math.random,Math.min(3,Math.max(1,Math.sqrt(chassisStats(s.chassis,TUNE).radius/TUNE.ship.radius)*powerGrowth(s.hullMax,TUNE))),capital));
        if(this.net.roster.get(d.killer)?.look?.killfx==='nova')this.effects.push({x:s.x,y:s.y,at:now,r:180,ms:800,colour:0xc68aff});
        // White flash, a shockwave ring with metal shards, and the rest of the rig bursting apart.
        this.effects.push({x:s.x,y:s.y,at:now,r:r*1.6,ms:170,colour:0xffffff,combat:'missile'});
        this.effects.push({x:s.x,y:s.y,at:now,r:r*3.2,ms:460,colour:0xfff0c8,chips:16});
        for(const part of d.ship.remainingParts?.()??[]){const k=Math.random();tear(part,rt.deathPartSpeed*(1.1+k*.5),(k<.5?-1:1)*rt.deathPartSpin*(.6+k),k*6.283);}
        c.burstAt=now;this.shipDeathFinals++;
        // Satisfaction for the killer (or a wreck right beside you): a short screen shake and a heavier boom.
        const own=this.net.predicted,near=!!own&&Math.hypot(wrapDelta(s.x,own.x,W),wrapDelta(s.y,own.y,H))<rt.deathShakeRange;
        if(id!==this.net.myId&&(d.killer===this.net.myId||near)){
          for(const cam of this.cameras.cameras)cam.shake(rt.deathShakeMs,rt.deathShakeIntensity*(d.killer===this.net.myId?1:.5));
        }
      }
    }
  }

  private placeShip(id: number, s: ShipState, mine: boolean, control?: FFDControl): void {
    // Ship type from the server (it changes when a ship evolves) and palette from the roster look.
    const palette = unlockById(this.net.roster.get(id)?.look?.palette)?.index ?? 0;
    let ship = this.ships.get(id);
    if(ship && ship.chassis!==s.chassis && isCapital(s.chassis))this.effects.push({x:s.x,y:s.y,at:this.time.now,r:shipRadius(s.hullMax,TUNE,s.chassis),ms:EVOLVE_ART_MS,colour:0,progression:'evolve',palette,followId:id});
    if (ship && (ship.chassis !== s.chassis || ship.palette !== palette)) {
      ship.destroy();
      this.ships.delete(id); this.spentRams.delete(id);
      ship = undefined;
    }
    if (!ship) {
      ship = this.makeShip(id,mine,s.chassis,palette);
      this.ships.set(id, ship);
    }
    this.shipAt.set(id, { x: s.x, y: s.y, chassis: s.chassis });
    const at = this.toScreen(s.x, s.y);
    // Power makes ships bigger: drawn at the same growth as their hit radius.
    // (Each ship's art already has its own size; only power growth scales it here.)
    at.scale *= powerGrowth(s.hullMax, TUNE);
    const orbital=mine && (this.orbit.phase==='entry' || this.orbit.phase==='exit');
    // During a launch arrival the ship faces the way the view is moving (see launchHeading).
    if(orbital&&this.launchHeading!==null)s={...s,heading:this.displayBearing,travelHeading:this.displayBearing};
    // Hyperspace stays behind a level, full-speed pilot. The globe, not the ship, approaches.
    if(orbital){
      // Retain the look-ahead offset at lift-off and ease it away as the globe recedes.
      const k=this.view.k/this.orbit.zoom;
      at.x=this.view.w/2-this.look.x*k*this.orbit.groundAlpha;
      at.y=this.view.h/2-this.look.y*k*this.orbit.groundAlpha;
      at.visible=true;at.scale=k*powerGrowth(s.hullMax,TUNE);
    }
    let opacity=1,trail=0;
    if(orbital&&this.orbit.phase==='entry'){
      const t=Math.min(1,this.orbit.progress/.1);
      opacity=t*t*(3-2*t);
    }
    if(orbital&&this.orbit.phase==='exit'){
      const t=Math.min(1,(1-this.orbit.progress)/.22);
      opacity=t*t*(3-2*t);
      const release=this.orbit.progress/.23;
      if(release<1)drawWarpCharge(this.orbitGfx,at,50*at.scale*chassisStats(s.chassis,TUNE).radius/TUNE.ship.radius,1,this.time.now,release);
    }
    if(!mine){
      let entryAngle=s.heading;
      if((s.arrival??0)>0){
        if(!this.remoteArrivals.has(id))this.remoteArrivals.set(id,{settledAt:-1});
        const arrival=remoteArrivalPose(s.arrival??0);opacity=arrival.alpha;trail=arrival.alpha*arrival.trail;
        const ahead=this.toScreen(s.x+Math.cos(s.heading)*30,s.y+Math.sin(s.heading)*30);
        const angle=entryAngle=Math.atan2(ahead.y-at.y,ahead.x-at.x);
        at.x+=Math.cos(angle)*arrival.offset*at.scale;at.y+=Math.sin(angle)*arrival.offset*at.scale;
      }else{
        const arrival=this.remoteArrivals.get(id);
        if(arrival){if(arrival.settledAt<0){arrival.settledAt=this.time.now;this.landingSpark(s);}trail=Math.max(0,1-(this.time.now-arrival.settledAt)/650);if(!trail)this.remoteArrivals.delete(id);}
      }
      if(trail&&at.visible)drawArrivalTrail(this.turretGfx,at.x,at.y,entryAngle,at.scale,trail,this.time.now,id,(s.arrival??0)/TUNE.warp.remoteArrivalSeconds,!!this.survival);
    }
    if(mine){
      const size=chassisStats(s.chassis,TUNE).radius/TUNE.ship.radius;
      this.hudAnchor={x:at.x,y:at.y-4*at.scale,radius:Math.max(intents.touch?32:42,clientTune.render.shipRingRadius*clientTune.render.shipScale*size*at.scale+14*size),visible:at.visible&&!orbital};
    }
    // The hard shadow lies on the ground, away from the sun.
    const sh = shipShadow(this.frame.sun, clientTune.render.shadowReach);
    sh.x+=CALIBRATION.shadow.x-SHADOW_ANCHOR.x;sh.y+=CALIBRATION.shadow.y-SHADOW_ANCHOR.y;
    const shadow = this.toScreen(s.x + sh.x, s.y + sh.y);
    this.placeTag(id, at, mine, chassisStats(s.chassis, TUNE).radius / TUNE.ship.radius);
    // Pixel edge highlight by side (owner, 13 December 2026): you, allies and everyone else at a glance.
    const side = this.warSide(id), rt = clientTune.render;
    ship.setOutline?.(mine ? rt.outlineOwn : side === 'ally' ? rt.outlineAlly : rt.outlineEnemy);
    // Warzone allies wear a green outline ring, so friend and foe read at a glance.
    if (at.visible && this.warSide(id) === 'ally') {
      const ring = clientTune.render.shipRingRadius * clientTune.render.shipScale * (chassisStats(s.chassis, TUNE).radius / TUNE.ship.radius) * at.scale + 6;
      this.turretGfx.lineStyle(2.5, 0x6dff9e, 0.85).strokeCircle(at.x, at.y, ring);
    }
    this.tags.get(id)?.setAlpha(opacity);
    if(orbital)this.tags.get(id)?.setVisible(false);
    if (!mine && !(s.arrival??0)) this.drawTargetBar(id, s, at, chassisStats(s.chassis, TUNE).radius / TUNE.ship.radius);
    ship.setLook(this.net.roster.get(id)?.look ?? {});
    // Ships darken 30% on the night side (owner decision); asteroids and pickups only 10%.
    // Docked ships come down onto their pad (owner): eased so landing and take-off read smoothly.
    const docked = !orbital && isDocked(this.net.layout, mine ? this.net.clan : this.net.roster.get(id)?.clan ?? 0, s, TUNE);
    const was = this.landedLevel.get(id) ?? 0;
    const landed = was + ((docked ? 1 : 0) - was) * Math.min(1, this.game.loop.delta / 250);
    this.landedLevel.set(id, landed);
    ship.update({ ...at, brightness: orbital?1:this.objectLight(clientTune.render.nightShipDim), shadowX: shadow.x, shadowY: shadow.y, shadowAlpha: shadow.visible ? this.frame.daylight : 0, landed,opacity,warpForeground:orbital,
      warpDrive:orbital?(this.orbit.phase==='exit'?1:1-this.orbit.groundAlpha):s.warping?Math.min(1,s.warpDist/TUNE.warp.distance):0,flash:!mine&&this.shipFlash.has(id),
      orbitalLift:0,orbitalGroundAlpha:orbital?this.orbit.groundAlpha:opacity }, orbital?{...s,speed:topSpeed(s.hullMax,TUNE,s.chassis)}:s, this.time.now, orbital?{thrust:1,turn:0,aim:s.heading}:control);
    if(orbital || (s.arrival??0)>0)return;
    if(s.dashTime<=0)this.spentRams.delete(id);
    if(s.dashTime>0&&at.visible){
      const q=this.toScreen(s.x+Math.cos(s.heading)*30,s.y+Math.sin(s.heading)*30),angle=Math.atan2(q.y-at.y,q.x-at.x);
      const guns=GUNS[s.chassis],reach=s.chassis===CARRIER?78:guns?Math.max(...guns.map(g=>g.forward)):TUNE.weapon.muzzleForward;
      drawRamAttack(this.turretGfx,at,angle,reach+12,chassisStats(s.chassis,TUNE).radius*.95,this.time.now,
        Math.max(0,1-s.dashTime/TUNE.ship.dashDuration),!this.spentRams.has(id));this.ramAttackFrames++;
    }
    if(at.visible && this.survival && s.chassis===7){
      // Segmented amber wake distinguishes the Hive against either biome.
      const g=this.turretGfx,phase=this.time.now*.0012;
      for(let i=0;i<6;i++){
        const a=phase+i*Math.PI/3;
        g.lineStyle(2.2,0xff8850,.72).beginPath().arc(at.x,at.y,86*at.scale,a,a+.38).strokePath();
      }
    }
    this.drawTurrets(id, s, at);
    if (s.dashCharge > 0) this.drawDashCharge(s, at, mine);
    else if (mine && at.visible) this.drawNose(s, at);
  }

  /**
   * Nose marker (owner, 15 November 2026): a small chevron just past your own ship's ring, where the
   * guns point, for aiming and orientation. The direction is projected through the planet view.
   */
  private drawNose(s: ShipState, at: { x: number; y: number; scale: number; visible: boolean }): void {
    const ahead = this.toScreen(s.x + Math.cos(s.heading) * 40, s.y + Math.sin(s.heading) * 40);
    if (!ahead.visible) return;
    const dir = Math.atan2(ahead.y - at.y, ahead.x - at.x);
    const R = clientTune.render.shipRingRadius * clientTune.render.shipScale * at.scale * chassisStats(s.chassis, TUNE).radius / TUNE.ship.radius * 1.3 + 6;
    const k = Math.max(0.8, at.scale);
    const c = Math.cos(dir), n = Math.sin(dir);
    const x = at.x + c * R, y = at.y + n * R;
    drawNoseMarker(this.turretGfx,x,y,dir,k);
  }

  /**
   * Dash wind-up (placeholder effect): energy sparks converge on the ship and a ring tightens as the
   * charge fills. On your own ship an arrow shows where the boost will go (the direction held now).
   */
  private drawDashCharge(s:ShipState,at:{x:number;y:number;scale:number;visible:boolean},mine:boolean):void {
    if(!at.visible)return;this.dashChargeFrames++;
    const g=this.turretGfx,k=at.scale,f=1-s.dashCharge/TUNE.ship.dashChargeSeconds,r=(46-18*f)*k*chassisStats(s.chassis,TUNE).radius/TUNE.ship.radius,c=Math.cos(s.heading),sn=Math.sin(s.heading);
    g.lineStyle(Math.max(1,2*k),0x88e5ed,.4+.5*f);
    for(let i=0;i<4;i++){const a=s.heading+i*Math.PI/2;g.beginPath();g.arc(at.x,at.y,r,a+.15,a+.9);g.strokePath();}
    for(let i=0;i<8;i++){const a=i*Math.PI/4+this.time.now*.001,d=r+(1-f)*28*k;g.fillStyle(i%2?0xffc778:0xa5f1fa,.5+.5*f);g.fillRect(at.x+Math.cos(a)*d-1.5*k,at.y+Math.sin(a)*d-1.5*k,3*k,3*k);}
    if(mine){const x=at.x+c*(r+13*k),y=at.y+sn*(r+13*k);g.lineStyle(Math.max(1,3*k),0xe4faff,.9);g.lineBetween(x-c*7*k-sn*6*k,y-sn*7*k+c*6*k,x,y);g.lineBetween(x,y,x-c*7*k+sn*6*k,y-sn*7*k-c*6*k);}
  }

  private clearStrikeViews(){
    for(const entry of this.strikeViews.values())entry.view.destroy();
    this.strikeViews.clear();
  }

  // Survival can read its room directly. Online pilots use nearby wing frames.
  private drawStrikeWings(){
    const wings=this.survival?.room.sim.wings??this.net.wings;
    for(const [key,entry] of this.strikeViews){
      const fighter=wings.get(Math.floor(key/8))?.fighters[key%8];
      if(!fighter||fighter.phase==='deck'){
        entry.view.destroy();this.strikeViews.delete(key);
      }
    }
    for(const [owner,wing] of wings){
      const enemy=owner!==this.net.myId;
      if(wing.fighters.length===8&&shipArtStatus!=='ready')continue;
      const palette=this.ships.get(owner)?.palette??0;
      this.drawStrikeWing(owner,wing,enemy,palette);
    }
  }

  private drawStrikeWing(owner:number,wing:import('../../sim/strikeWing').StrikeWing,enemy:boolean,palette:number){
    const world=this.survival?.room.sim;
    const hive=wing.fighters.length===2;
    const now=this.time.now,g=this.turretGfx;
    for(const f of wing.fighters){
      if(f.phase==='deck')continue;
      const key=owner*8+f.index;
      let entry=this.strikeViews.get(key);
      if(!entry){
        const profile=hive?veyrProfile(this,'Veyr Sting'):f.support?escorts.medic:escorts.dartlet;
        entry={view:new ShipView(this,false,3,palette,profile),shots:0};
        this.strikeViews.set(key,entry);
      }
      const p=this.toScreen(f.x,f.y);
      const launch=f.phase==='launch'?Math.min(1,(.42-f.timer)*6):1;
      if(f.shots!==entry.shots){entry.view.fire(0);entry.shots=f.shots;}
      entry.view.update({...p,scale:p.scale*(intents.touch?.65:.55),brightness:this.objectLight(clientTune.render.nightShipDim),
        opacity:launch,wingman:true,shadowAlpha:0,shadowX:p.x,shadowY:p.y},f.heading,now,f.speed,f.phase==='launch','observed',530);
      if(p.visible){
        const c=Math.cos(f.heading),sn=Math.sin(f.heading),k=p.scale;
        const length=(f.phase==='launch'?68:f.phase==='break'?49:32)*k;
        const tail=hive?(intents.touch?20:17):13;
        const x=p.x-c*tail*k,y=p.y-sn*tail*k;
        const tint=enemy?0xff526f:f.support?0x40ffb2:wing.focus&&f.target===wing.focus?0xffc454:0x70eaff;
        g.lineStyle(Math.max(1.5,5*k),tint,.38*launch).lineBetween(x,y,x-c*length,y-sn*length);
        g.lineStyle(Math.max(1,2*k),0xf1ffff,.94*launch).lineBetween(x,y,x-c*length*.55,y-sn*length*.55);
      }
      if(p.visible&&!enemy){
        const w=Math.max(13,24*p.scale),x=p.x-w/2,y=p.y+w*.82;
        g.fillStyle(0x081328,.86).fillRoundedRect(x-1,y-1,w+2,4,2);
        g.fillStyle(f.fuel<.22?0xff9843:0xffdf76,.9).fillRect(x,y,w*f.fuel,2);
        if(f.shield<10||f.hp<18){
          g.fillStyle(0x10162c,.9).fillRect(x,y+3,w,4);
          g.fillStyle(0x60ddff).fillRect(x,y+3,w*f.shield/10,2);
          g.fillStyle(0x72ffc9).fillRect(x,y+5,w*f.hp/18,2);
        }
        if(f.repairing){
          const host=world?.ships.get(owner)??this.net.predicted;
          if(!host)continue;
          const centre=this.toScreen(host.x,host.y);
          const dx=centre.x-p.x,dy=centre.y-p.y;
          if(centre.visible){
            const pulse=(now/520+f.index*.23)%1;
            g.lineStyle(3,0x28efab,.22).lineBetween(p.x,p.y,centre.x,centre.y);
            g.fillStyle(0x95ffda,.93).fillCircle(p.x+dx*pulse,p.y+dy*pulse,2);
          }
        }
      }
      if(p.visible&&f.phase==='launch'){
        g.fillStyle(enemy?0xff5872:0x81efff,.35*f.timer/.42).fillCircle(p.x,p.y,18*p.scale);
      }
    }
    if(enemy)return;
    const target=wing.focus?(world?.ships.get(wing.focus)??this.net.remoteRender().find(r=>r.id===wing.focus)?.s):undefined;
    if(!target||target.hp<=0)return;
    const shown=this.shipAt.get(wing.focus)??target;
    const p=this.toScreen(shown.x,shown.y);
    if(!p.visible)return;
    const r=Math.max(16,(shipRadius(target.hullMax,TUNE,target.chassis)+14)*p.scale);
    for(let j=0;j<4;j++){
      const a=j*Math.PI/2+Math.PI/4;
      g.lineStyle(2.2,0xffcc61,1).beginPath().arc(p.x,p.y,r,a-.19,a+.19).strokePath();
    }
    g.lineStyle(2,0xffcc61,.9).lineBetween(p.x-15,p.y+r,p.x-15+10*wing.remaining,p.y+r);
  }

  private drawTurrets(id: number, s: ShipState, at: { x: number; y: number; scale: number; visible: boolean }): void {
    if(this.survival&&s.chassis===7)return;
    const n = turretCount(s, TUNE);
    if (!n || !at.visible) return;
    let aim = this.turretAim.get(id);
    if (!aim) this.turretAim.set(id, (aim = { angle: [], firedAt: [] }));
    const now = this.time.now;
    const mounted = s.chassis!==7&&isCapital(s.chassis) && !!this.ships.get(id)?.setTurrets?.(n, aim.angle, aim.firedAt);
    const g = this.turretGfx;
    const light = this.objectLight(clientTune.render.nightShipDim);
    const c = Math.cos(s.heading);
    const sn = Math.sin(s.heading);
    // at.scale already includes the ship's growth; mounts are in base-size ship units.
    const k = at.scale;
    for (let i = 0; i < n; i++) {
      const m = turretMount(s,i);
      const x = at.x + (c * m.forward - sn * m.right) * k;
      const y = at.y + (sn * m.forward + c * m.right) * k;
      const quiet = now - (aim.firedAt[i] ?? -1e9) > 1000;
      const prev = aim.angle[i] ?? s.heading;
      const want = quiet ? s.heading : prev;
      const d = ((want - prev + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      const a = prev + d * 0.15;
      aim.angle[i] = a;
      if (!mounted && weaponIn(s,2) && !isCapital(s.chassis)) {
        if(weaponIn(s,2)===2){
          g.lineStyle(2,0x68d9ff,.6+.22*Math.sin(now*.006+i)).strokeCircle(x,y,9*k);
          g.lineStyle(1,0x6ce7ff,.48).lineBetween(x,y,at.x,at.y);
          drawDrone(g,x,y,k,a,now,id+i,light,false,0);
        }else repair(g,x,y,at,k,now+173*i,!s.warping && !s.arrival && s.hp<hullCapacity(s,TUNE));
        continue;
      }
      const since=now-(aim.firedAt[i]??-1e9),palette=unlockById(this.net.roster.get(id)?.look?.palette)?.index??0;
      if (!mounted&&isCapital(s.chassis)) drawCapitalEscort(g,x,y,k,a,now,id+i,light,since<70,palette);
      else if (!mounted) drawDrone(g,x,y,k,a,now,id+i,light,since<70,palette,since);
    }
  }

  /**
   * Hot zone: a projected light curtain on the planet while in view, labelled with the
   * bonus and the time until it moves; otherwise a green arrow on the inner screen ellipse.
   */
  private drawHotZone(p: ShipState | null, w: number, h: number): void {
    const z = this.net.hotZone;
    this.hotZoneText.setVisible(false);
    this.zoneGround.clear();
    if (!p || !z || z.r <= 0 || this.net.status!=='open' || this.net.death || this.net.extracted || this.planet === TUTORIAL) return;
    const g = this.overlay;
    const now = performance.now();
    const left = Math.max(0, (z.movesAt - now) / 1000);
    // On one's own home planet minerals give fuel, not salvage; the zone doubles that instead.
    // Visitors mine nothing on someone else's home planet, so the zone is not shown to them.
    // Warzone: power only, so it is the mineral zone where rich rocks spawn, for both sides.
    const war = isWarPlanet(this.planet);
    if (!war && this.net.layout && this.net.clan !== this.net.layout.clan) return;
    const zoneOf = war ? 'MINERAL ZONE' : `MINERAL ZONE ×${TUNE.hotZone.mineralMultiplier}`;
    const label = `${zoneOf}  ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`;
    const centre = this.toScreen(z.x, z.y);
    const dx = wrapDelta(z.x, p.x, W);
    const dy = wrapDelta(z.y, p.y, H);
    const inside = Math.hypot(dx, dy) <= z.r;
    const badge=(x:number,y:number,s:string)=>{
      this.hotZoneText.setVisible(true).setText(s);
      const colour=inside?'#c9f4c9':'#a8dcca';
      if(this.hotZoneText.style.color!==colour)this.hotZoneText.setColor(colour);
      const bw=this.hotZoneText.width+20;
      const right=intents.touch&&y>h*.4?controlClearRight(w,h):w-10;
      x=Math.max(bw/2+10,Math.min(right-bw/2,x));
      const shopBottom=Math.max(0,...intents.shopZones.map(z=>z.zone.y+z.zone.hh));
      const top=intents.touch?Math.max(112,shopBottom+64):112;
      y=Math.max(top,Math.min(h-126,(this.cardRowTop??h)-20,y));
      panel(g,x-bw/2,y-11,bw,22,inside?0x9edbaa:0x567e78,inside);
      this.hotZoneText.setPosition(x,y);
    };
    // Ground emitter retains the exact server radius and projection.
    drawSalvageZoneRing(this.zoneGround,z,(x,y)=>this.toScreen(x,y),inside,now);
    if (intents.touch) {
      if(inside){this.hotZoneText.setVisible(true).setText(war?'MINERAL ZONE':'ZONE ×'+TUNE.hotZone.mineralMultiplier).setPosition(w<600?280:304,90);return;}
      if(centre.visible && centre.x>40 && centre.x<w-40 && centre.y>94 && centre.y<h-60)return;
      const a=Math.atan2(dy,dx),c=Math.cos(a),s=Math.sin(a);
      const x=w/2+c*w*.3,y=Math.max(100,Math.min(h-110,h/2+s*h*.25));
      g.fillStyle(0x9edbaa,.8);g.fillTriangle(x+c*7,y+s*7,x-c*4-s*5,y-s*4+c*5,x-c*4+s*5,y-s*4-c*5);return;
    }
    if (inside) {
      badge(w/2,Math.min(h-124,(this.cardRowTop??h)-20),label);
      return;
    }
    if (centre.visible && centre.x > 40 && centre.x < w - 40 && centre.y > 40 && centre.y < h - 40) {
      badge(centre.x,centre.y,label);
      return;
    }
    const a = Math.atan2(dy, dx);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const x = w / 2 + c * w * 0.36;
    const y = h / 2 + s * h * 0.33;
    g.fillStyle(0x7dffc4, 0.85);
    g.fillTriangle(x + c * 14, y + s * 14, x - c * 6 - s * 10, y - s * 6 + c * 10, x - c * 6 + s * 10, y - s * 6 - c * 10);
    badge(x-c*70,y-s*34,`${label}  ${Math.round(Math.max(0, Math.hypot(dx, dy) - z.r) / 100) * 100}m`);
  }

  /**
   * Objective tag (owner, 17 December 2026): one short line, centred at x with its top at y, saying
   * what to do on this planet or in this mode right now. Returns the height it took (0 when hidden).
   */
  private drawObjectiveTag(x:number,y:number,maxW:number):number{
    const p=this.net.predicted;
    if(!this.objectiveTagsOn||!p||this.net.status!=='open'||this.net.death||this.net.extracted||this.summary)return 0;
    const tag=objectiveTag({planet:this.planet,clan:this.net.clan,minerals:mineralBalance(p,TUNE),fuel:p.fuel,lockdown:p.lockdown,
      warping:p.warping,docked:!!this.net.docked,siege:this.net.siege,arena:this.net.arena});
    if(!tag)return 0;
    if(!this.objectiveTexts.length){
      this.objectiveTexts=[text(this,0,0,'',11,'#94e5ff').setOrigin(0,.5).setDepth(955).setFontStyle('bold'),text(this,0,0,'',11,'#dfe8ff').setOrigin(0,.5).setDepth(955)];
    }
    const [mode,goal]=this.objectiveTexts,size=(intents.touch||maxW<300?10:11)+'px',bh=intents.touch?20:22,pad=10,gap=8;
    for(const t of this.objectiveTexts)if(t.style.fontSize!==size)t.setFontSize(size);
    mode.setText(tag.mode);goal.setText(maxW<300?tag.short:tag.goal);
    if(mode.width+gap+goal.width+pad*2>maxW)goal.setText(tag.short);
    const bw=Math.min(maxW,mode.width+gap+goal.width+pad*2),left=x-bw/2,g=this.overlay;
    goal.setScale(Math.min(1,(bw-pad*2-gap-mode.width)/Math.max(1,goal.width)));
    g.fillStyle(0x0b1016,.84).fillRect(left,y,bw,bh);
    g.lineStyle(1,0x56616c,.75).strokeRect(left+.5,y+.5,bw-1,bh-1);
    g.fillStyle(0x68ecff,.95).fillRect(left,y,3,bh);
    mode.setVisible(true).setPosition(left+pad,y+bh/2);
    goal.setVisible(true).setPosition(left+pad+mode.width+gap,y+bh/2);
    return bh+6;
  }

  /** Key hints for the PC control scheme in use, bottom left; off in the menu (KEY HINTS). */
  private drawKeyHints(p:ShipState|null,_w:number,h:number):void{
    const full=intents.helpHeld,show=!intents.touch&&!!p&&!this.net.death&&!this.net.extracted&&(full||(this.keyHintsOn&&this.planet!==TUTORIAL));
    this.keyHints.setVisible(show);if(!show)return;
    const pn=intents.padNames,lines=intents.pad?[`${pn.name}: ${pn.steer} steer · ${pn.faster} faster · ${pn.brake} dock`,`${pn.fire} fire · ${pn.missile} alt · ${pn.dash} dash`,`${pn.mine} deploy · ${pn.warp} warp · MENU menu`,'D-PAD ◀ ▲ ▶ level cards · VIEW pilots']:intents.scheme==='marker'?['MOUSE steer · W boosters · S dock on a pad','LEFT CLICK fire · RIGHT CLICK / Q alt','SHIFT dash · E deploy · R warp','1–3 pick level card · TAB pilots']:['A/D steer · W boost · S dock on a pad','SPACE fire · SHIFT dash','Q alt · E deploy · R warp','1–3 pick level card · TAB pilots'];
    if(this.survival){this.keyHints.setText('AIM TO FIRE  ·  1–3 PICK UPGRADE').setPosition(12,h-12);return;}
    this.keyHints.setText(full?lines.join('\n'):intents.label('1–3 level cards · TAB pilots · H controls','D-PAD level cards · VIEW pilots · L-STICK CLICK controls')).setPosition(12,h-12);
  }

  /**
   * Clan base landmarks (owner, 15 November 2026): while off screen, an arrow on the screen edge with
   * a label and distance. Members always see their treasury; visitors see the gate and the treasury.
   */
  private drawBaseMarkers(p: ShipState | null, w: number, h: number): void {
    this.baseMarkerTexts.forEach((t) => t.setVisible(false));
    const L = this.net.layout;
    if (!p || !L || this.net.status !== 'open' || this.net.death || this.net.extracted) return;
    const member = this.net.clan === L.clan;
    const owner = clanName(L.clan).toUpperCase();
    const marks = member
      ? [{ at: L.treasury, label: 'NEXUS', colour: 0xffd27a }]
      : [{ at: L.gate, label: 'GATE', colour: 0x8fe3ff }, { at: L.treasury, label: `${owner} NEXUS`, colour: 0xff8f73 }];
    const g = this.overlay;
    const touch = intents.touch;
    marks.forEach((m, i) => {
      const dx = wrapDelta(m.at.x, p.x, W), dy = wrapDelta(m.at.y, p.y, H);
      const c0 = this.toScreen(m.at.x, m.at.y);
      if (c0.visible && c0.x > 30 && c0.x < w - 30 && c0.y > 30 && c0.y < h - 30) return;
      const a = Math.atan2(dy, dx), c = Math.cos(a), s = Math.sin(a);
      // An outer ring of its own (the hot-zone and bounty arrows sit further in), kept clear of the
      // touch buttons, the bottom HUD and the top bar.
      let x = w / 2 + c * w * 0.45, y = h / 2 + s * h * 0.42;
      if (touch && y > h * 0.4) x = Math.min(x, controlClearRight(w,h) - 30);
      const hudTop = Math.abs(x - w / 2) < (touch ? 0 : 220) ? h - 160 : h - 40;
      y = Math.max(touch ? 120 : 80, Math.min(hudTop, y));
      const k = touch ? 0.7 : 1;
      g.fillStyle(m.colour, 0.9);
      g.fillTriangle(x + c * 12 * k, y + s * 12 * k, x - c * 5 * k - s * 8 * k, y - s * 5 * k + c * 8 * k, x - c * 5 * k + s * 8 * k, y - s * 5 * k - c * 8 * k);
      const d = Math.hypot(dx, dy);
      const t = this.baseMarkerTexts[i];
      t.setVisible(true).setFontSize(touch ? 9 : 10).setText(`${m.label} ${d >= 1000 ? (d / 1000).toFixed(1) + 'k' : Math.round(d / 100) * 100}`);
      const css = '#' + m.colour.toString(16).padStart(6, '0');
      if (t.style.color !== css) t.setColor(css);
      const tx = Math.max(t.width / 2 + 6, Math.min(w - t.width / 2 - 6, x - c * 22 * k));
      const ty = Math.max(10, Math.min(h - 10, y - s * 22 * k + (Math.abs(s) < 0.5 ? 14 * k : 0)));
      t.setPosition(tx, ty);
    });
  }

  /**
   * Warp button, mobile header or desktop top centre (keyboard R). During lockdown it is offline with a
   * countdown; then WARP; while warping it fills with the distance covered and a tap cancels.
   */
  private drawWarp(p: ShipState | null, w: number, h: number): void {
    const g = this.overlay;
    intents.warpButton = null;
    // The Arena has no warp: the match ends on the timer and everyone returns to the lobby.
    const alive = !this.survival && !!p && !this.net.death && !this.net.extracted && this.net.status === 'open' && !isArenaPlanet(this.planet);
    this.warpText.setVisible(alive);
    if (!p || !alive) return;
    const header = flightHeader(w,intents.touch);
    const bw = header.warp.w;
    const bh = header.warp.h;
    const x = header.warp.x;
    const y = header.warp.y;
    if(this.planet===TUTORIAL&&!guide.policy.warp){this.warpText.setVisible(false);return;}
    const warLocked=this.net.siege?.phase==='war'||this.net.siege?.phase==='release';
    const locked = (p.arrival??0)>0||(!this.net.freeWarp&&p.lockdown>0)||warLocked;
    flightButton(g, x - bw / 2, y - bh / 2, bw, bh, !locked || p.warping, locked && !p.warping);
    if (p.warping) {
      const f = Math.min(1, p.warpDist / TUNE.warp.distance);
      g.fillStyle(0x7fe9ff, 0.35);
      const fill=(bw-6)*f,left=x-bw/2+3;
      if(fill>1)g.fillRoundedRect(left,y-bh/2+3,fill,bh-6,Math.min(4,fill/2));
      // Bright running edge stays below the cancel label.
      g.fillStyle(0x74edff,.9);g.fillRect(left,y+bh/2-6,fill,2);
      g.fillStyle(0xffffff,.86);g.fillRect(left+fill-2,y+bh/2-7,4,3);
    }
    const key = intents.label(' [R]', ' [Y]');
    const m = Math.floor(p.lockdown / 60);
    const sec = Math.ceil(p.lockdown % 60);
    const label = p.warping
      ? `${Math.floor((100 * p.warpDist) / TUNE.warp.distance)}% · CANCEL${key}`
      : warLocked?'WAR LOCK': locked
        ? `LOCKED ${sec === 60 ? m + 1 : m}:${String(sec === 60 ? 0 : sec).padStart(2, '0')}`
        : `WARP${this.warpBonusLabel()}${key}`;
    this.warpText.setFontStyle('bold').setFontSize(intents.touch ? (header.tight ? 9 : 11) : 12).setText(intents.touch ? label.replace('LOCKED','WARP').replace(' · CANCEL',' ×') : label).setPosition(x, y).setColor(locked && !p.warping ? '#8fa2c8' : '#ffffff');
    if (!locked || p.warping) intents.warpButton = { x, y, hw: bw / 2, hh: intents.touch ? 22 : bh / 2 };
  }

  /** Locked missile crosshair: a red ring with four inward ticks, slowly turning and pulsing. */
  private drawCrosshair(g:Phaser.GameObjects.Graphics,x:number,y:number,r:number,now:number):void {
    const pulse=.8+.2*Math.sin(now/130),len=Math.max(5,r*.28);
    for(const dx of [-1,1])for(const dy of [-1,1]){const px=x+dx*r,py=y+dy*r;g.lineStyle(5,0x112234,.9);g.lineBetween(px-dx*len,py,px,py);g.lineBetween(px,py,px,py-dy*len);g.lineStyle(2,0xff8c65,pulse);g.lineBetween(px-dx*len,py,px,py);g.lineBetween(px,py,px,py-dy*len);}
    g.lineStyle(1.5,0xffd9a0,.7);g.beginPath();g.arc(x,y,r*.83,now*.002,now*.002+.75);g.strokePath();
  }

  /**
   * Bounty (owner design): the strongest real player is marked with a gold ring and label; other
   * pilots get a gold arrow at the screen edge pointing to them while they are out of view. The
   * holder sees "BOUNTY ON YOU". Also the MISSILE LOCK warning for a pilot being chased.
   */
  private drawBounty(p: ShipState | null, w: number, h: number): void {
    const g = this.overlay;
    const now = this.time.now;
    const warning=!!p && !this.net.warDown && this.lockedOnMe && this.net.status==='open' && !this.net.death;
    this.lockText.setVisible(warning).setAlpha(.8+.2*Math.sin(now/120)).setPosition(combatNotice(w,h,intents.touch,this.hudAnchor,controlClearRight(w,h)).x,combatNotice(w,h,intents.touch,this.hudAnchor,controlClearRight(w,h)).y);
    if(warning){const pos=combatNotice(w,h,intents.touch,this.hudAnchor,controlClearRight(w,h));g.fillStyle(0x26151e,.92).fillRoundedRect(pos.x-76,pos.y-12,152,24,5);}
    const b = this.net.bounty;
    this.bountyText.setVisible(false);
    if (!p || !b || this.net.status!=='open' || this.net.death || this.net.extracted) return;
    const pulse = 0.7 + 0.3 * Math.sin(now / 200);
    if (b.id === this.net.myId) {
      const at = this.toScreen(p.x, p.y);
      const r=this.hudAnchor.visible?this.hudAnchor.radius+6:46 * at.scale * shipRadius(p.hullMax, TUNE, p.chassis) / TUNE.ship.radius;
      g.fillStyle(0xffd36d,1);this.drawStar(g,at.x,at.y-r-10,5);
      if(intents.touch)return;
      this.bountyText.setVisible(true).setText('BOUNTY ON YOU').setPosition(w / 2, h * 0.3 + 32);
      this.bountyPlate(w,h);
      return;
    }
    // Where the holder is: their drawn position when in view range, else the bounty frame's.
    const seen = this.net.remoteRender().find((r) => r.id === b.id)?.s;
    const bx = seen?.x ?? b.x;
    const by = seen?.y ?? b.y;
    const name = this.net.roster.get(b.id)?.name ?? '';
    const at = this.toScreen(bx, by);
    const margin = 28;
    if (at.visible && at.x > margin && at.x < w - margin && at.y > margin && at.y < h - margin) {
      const r = 46 * at.scale * (seen ? shipRadius(seen.hullMax, TUNE, seen.chassis) / TUNE.ship.radius : 1);
      this.bountyRing(g,at.x,at.y,r,pulse);
      g.fillStyle(0x32251f,.95);g.fillCircle(at.x,at.y-r-12,11);
      g.fillStyle(0xffd23a, 0.9);
      this.drawStar(g, at.x, at.y - r - 12, 7);
      this.bountyText.setVisible(true).setText('BOUNTY').setPosition(at.x, at.y - r - 26);
      this.bountyPlate(w,h);
      return;
    }
    // Off screen: an arrow toward the holder (the world wraps; take the short way), on an ellipse
    // just inside the screen edge so it stays clear of the corner HUD (shop, buttons).
    const dx = wrapDelta(bx, p.x, W);
    const dy = wrapDelta(by, p.y, H);
    const a = Math.atan2(dy, dx);
    const c = Math.cos(a);
    const s = Math.sin(a);
    let x = w / 2 + c * w * 0.4;
    const y = Math.max(76,Math.min((this.cardRowTop??h)-46,h / 2 + s * h * 0.38));
    if (intents.touch) x=Math.min(x, controlClearRight(w,h)-28);
    const boardBottom=Math.max(0,...[...this.board.values()].map(chip=>chip.y+BOARD_CHIP_H/2))+24;
    if(y<260 && x<190)x=190;
    if(y<boardBottom && x>w-Math.min(BOARD_CHIP_W,w*.34)-35)x=w-Math.min(BOARD_CHIP_W,w*.34)-35;
    g.fillStyle(0x211e2d,.95);g.fillCircle(x,y,18);
    g.lineStyle(1,0xffd36d,.7);g.strokeCircle(x,y,18);
    g.fillStyle(0xffd23a, 0.9 * pulse);
    g.fillTriangle(x + c * 16, y + s * 16, x - c * 6 - s * 11, y - s * 6 + c * 11, x - c * 6 + s * 11, y - s * 6 - c * 11);
    g.fillStyle(0x2a1d05, 0.9);
    this.drawStar(g, x, y, 4.5);
    const dist = Math.round(Math.hypot(dx, dy) / 100) * 100;
    this.bountyText
      .setVisible(true)
      .setText(`${name} ${dist}m`)
      .setPosition(x - c * 40, y - s * 24);
    this.bountyPlate(w,h);
  }

  private bountyPlate(w:number,h:number):void {
    const t=this.bountyText,pad=7,bw=t.width+pad*2,bh=t.height+8;
    let x=Math.max(bw/2+4,Math.min(w-bw/2-4,t.x));
    let y=Math.max(bh/2+4,Math.min(h-bh/2-4,t.y));
    const boardBottom=Math.max(0,...[...this.board.values()].map(chip=>chip.y+BOARD_CHIP_H/2))+20;
    if(y<260 && x-bw/2<170)x=170+bw/2+5;
    if(y<boardBottom && x+bw/2>w-Math.min(BOARD_CHIP_W,w*.34)-18)x=w-Math.min(BOARD_CHIP_W,w*.34)-23-bw/2;
    if(intents.touch&&y>h*.4)x=Math.max(bw/2+4,Math.min(controlClearRight(w,h)-bw/2,x));
    const a=this.hudAnchor;
    if(a.visible && Math.abs(x-a.x)<a.radius+bw/2+22 && Math.abs(y-a.y)<a.radius+bh/2+26){
      const left=a.x-a.radius-bw/2-24;
      if(left>bw/2+4)x=left;
      else y=Math.max(bh/2+4,a.y-a.radius-bh/2-26);
    }
    t.setPosition(x,y);
    this.overlay.fillStyle(0x221f2c,.9);this.overlay.fillRoundedRect(x-bw/2,y-bh/2,bw,bh,4);
    this.overlay.lineStyle(1,0xbf9550,.8);this.overlay.strokeRoundedRect(x-bw/2,y-bh/2,bw,bh,4);
  }

  private bountyRing(g:Phaser.GameObjects.Graphics,x:number,y:number,r:number,pulse:number):void {
    g.lineStyle(4,0x28212d,.8);g.strokeCircle(x,y,r);
    g.lineStyle(1,0xffefbd,.55);g.strokeCircle(x,y,r-3);
    g.lineStyle(2,0xffca55,.65+.25*pulse);
    for(let i=0;i<4;i++){g.beginPath();g.arc(x,y,r,i*Math.PI/2+.12,i*Math.PI/2+1.35);g.strokePath();}
  }

  private drawStar(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number): void {
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 === 0 ? r : r * 0.45;
      pts.push(new Phaser.Math.Vector2(x + Math.cos(a) * rr, y + Math.sin(a) * rr));
    }
    g.fillPoints(pts, true);
  }

  /**
   * Missile and mine buttons, shown once bought: a symbol, the charges held, and a ring refilling the
   * next charge. Touch: above fire/dash. PC: readable badges above the bottom-left key hints.
   */
  private drawWeapons(p: ShipState | null, w: number, h: number): void {
    const g = this.overlay;
    intents.missileButton = null;
    intents.mineButton = null;
    const show = !!p && !this.net.death && !this.net.extracted && !isTavern(this.planet);
    this.weaponKeys.forEach((t) => t.setVisible(false));
    if (!p || !show) return;
    const touch = intents.touch;
    const m = clientTune.touch.dashButtonMargin;
    const dr = clientTune.touch.dashButtonRadius;
    const fr = clientTune.touch.fireButtonRadius;
    const slots = [
      { kind: 'missile' as const, tier: p.chassis===MISSILE_CRUISER?TUNE.missileCruiser.capacity:p.missileTier, charges: p.missileCharges, cd: p.missileCd, refill: missileRefillSeconds(p, TUNE), key: intents.label('Q', intents.padNames.missile) },
      { kind: 'mine' as const, tier: p.mineTier, charges: p.mineCharges, cd: p.mineCd, refill: mineRefillSeconds(p,TUNE), key: intents.label('E', 'B') },
    ];
    slots.forEach((sl, i) => {
      if (sl.tier <= 0) return;
      const r = touch ? 30 : 24;
      const c=flightControls(w,h,m,dr,fr)[sl.kind];
      const x = touch ? c.x : 42+i*140;
      const y = touch ? c.y : h-(this.keyHints.visible?this.keyHints.displayHeight+52:46);
      const ready = sl.charges > 0 && (i !== 0 || p.missileFireCd <= 0);
      const slot = i === 0 ? 1 : 3, colour = slotColour(slot);
      const progress = i===0 && p.missileFireCd>0
        ? 1-p.missileFireCd/Math.max(1,Math.ceil(TUNE.missileCruiser.repeatSeconds*TUNE.net.tickHz))
        : sl.charges < sl.tier && sl.cd > 0 ? 1-sl.cd/sl.refill : 1;
      pad(g,mark(slot,weaponIn(p,slot)),x,y,r,colour,this.time.now-this.lastCast[i]<135,ready,progress);
      // Ammo as pips, the next one filling as it reloads (slotArt.ts ammoPips); the key that fires it
      // sits on a small cap above the slot (owner, 19 December 2026: "Q 3" read as a code, not a count).
      ammoPips(g,x,y,r,sl.tier,sl.charges,sl.charges<sl.tier&&sl.cd>0?1-sl.cd/sl.refill:0,colour,ready,touch);
      if (!touch && sl.key) {
        const cap = this.weaponKeys[i].setVisible(true).setText(sl.key).setPosition(x, y-r-12);
        const cw = Math.max(20, cap.width+10);
        g.fillStyle(0x0b141c,.92).fillRoundedRect(x-cw/2,y-r-21,cw,18,4);
        g.lineStyle(1,0x8fa2b4,.7).strokeRoundedRect(x-cw/2,y-r-21,cw,18,4);
      }
      const zone = { x:touch?x:x+28, y, hw:touch?r*1.25:56, hh:r*1.25 };
      if (sl.kind === 'missile') intents.missileButton = zone;
      else intents.mineButton = zone;
    });
  }

  /**
   * Level cards, top left (owner, 19 November 2026): when a level-up is waiting, three cards appear
   * and the pilot taps one (or presses 1/2/3). Play never pauses and the strip only takes taps on
   * itself; unpicked level-ups wait. An owned evolution shows as a gold card once it is ready.
   */
  private drawShop(p: ShipState | null): void {
    const g = this.levelCardGraphics.clear();
    const cards = this.net.shownCards;
    const show = !!p && p.hp > 0 && !this.net.death && !this.net.extracted && cards.length > 0 && (this.planet!==TUTORIAL||guide.policy.shop);
    this.shopHeader.setVisible(false);
    for (const t of this.shopTexts) {
      t.title.setVisible(false);
      t.sub.setVisible(false);
    }
    intents.shopZones = [];
    this.cardFaces = [];
    this.shopKeys.forEach(key => key.setVisible(false));
    const now = this.time.now;
    const picks = p?.picks ?? -1;
    if (this.pendingCardFace && picks > this.pendingCardFace.pick) {
      if (this.pendingCardFace.evolution) play('evolve');
      this.levelCardArt.confirm(this.pendingCardFace.face, now, this.pendingCardFace.evolution);
      this.pendingCardFace = null;
    }
    if (picks < this.lastCardPick) this.pendingCardFace = null;
    this.levelCardArt.begin(now, show, picks !== this.lastCardPick);
    this.lastCardPick = picks;
    this.cardRowTop = null;
    this.cardsShowing = show;
    if (show) this.leavingCards = cards.slice(0, 3);
    // After the last pick the row slides out (drawn only, no hit zones) with the cards it last showed.
    const away = this.levelCardArt.away(now);
    const drawn = show ? cards : p && p.hp > 0 && !this.net.death && !this.net.extracted && away !== null ? this.leavingCards : [];
    if (p && drawn.length > 0 && away !== null) {
      const { w, h } = logicalSize(), mobile = intents.touch, tt = clientTune.touch;
      const pads = flightControls(w, h, tt.dashButtonMargin, tt.dashButtonRadius, tt.fireButtonRadius);
      const controls = mobile ? [pads.fire, pads.dash, pads.boost, ...(p.chassis === MISSILE_CRUISER || p.missileTier > 0 ? [pads.missile] : []), ...(p.mineTier > 0 ? [pads.mine] : [])] : [];
      const strip = levelStrip(w, h, mobile, controls), { width, cardWidth, cardHeight, gap } = strip;
      // Hit zones stay put; only the drawing slides: up from below the screen on PC, in from the right
      // edge on phones (where the row sits over the right-hand controls).
      const zoneY = strip.y, x = strip.x + (mobile ? (w - strip.x + 16) * away : 0), y = strip.y + (mobile ? 0 : (h - strip.top + 16) * away);
      // Hints and indicators keep clear of the PC row; the phone row sits off to the right, above the pads.
      if (show && !mobile) this.cardRowTop = strip.top;
      const waiting = pendingPicks(p, TUNE);
      // Glance-first tray (owner, 19 December 2026): no header line, just the cards, breathing slowly.
      this.shopHeader.setVisible(false);
      this.levelCardArt.tray(g, x - 4, y - 11, width + 8, cardHeight + 16, show ? waiting : 0, now);
      if (show) intents.uiZones.push({ x: strip.x + width / 2, y: zoneY - 11 + (cardHeight + 16) / 2, hw: (width + 8) / 2, hh: (cardHeight + 16) / 2 });
      drawn.slice(0, 3).forEach((card, i) => {
        const face = { x: x + i * (cardWidth + gap), y: y + this.levelCardArt.wave(i, now), w: cardWidth, h: cardHeight };
        this.cardFaces.push(face);
        const c = cardText(card, p, TUNE), track = SHOP_ITEMS[c.weapon ? SLOTS[c.slot].track : card], narrow = cardWidth < 97;
        const tier = track ? shopTier(p, track) + 1 : 0;
        const variant=c.slot<0?0:c.weapon?offeredVariant(card,weaponIn(p,c.slot)):weaponIn(p,c.slot);
        this.levelCardArt.draw(g,i,card,face,tier,SHOP_TIERS,now,variant);
        const box=this.levelCardArt.iconBox(face),tx=face.x+box+(box?10:5),space=face.x+face.w-tx-5;
        const title=c.title.replace('TWIN GUNS','GUNS').replace(/ \d+\/\d+$/, '');
        const t=this.shopTexts[i];
        const fit=(label:Phaser.GameObjects.Text,value:string,size:number,cy:number,colour:string,room:number)=>{
          if (label.style.color!==colour) label.setColor(colour);
          if (label.style.fontSize!==size+'px') label.setFontSize(size);
          label.setVisible(true).setPosition(tx,cy).setText(value);
          label.setScale(Math.min(1,room/Math.max(1,label.width)),1);
        };
        const short:Record<string,string>={'CHAIN LIGHTNING':'LIGHTNING','REPAIR DRONES':'REPAIR','GRAVITY WELL':'GRAVITY','SPREAD SHOT':'SPREAD','MISSILE CRUISER':'MISSILE CR.','BATTLECRUISER':'BATTLE CR.'};
        // Title, then a short line saying what it does (owner, 19 December 2026: "basic descriptions,
        // 5 words max"); the tier bar shows how far along it is.
        fit(t.title,(space<93?short[title]:null)??title,narrow?12:mobile?13:15,face.y+cardHeight*.3,c.evolve?'#ffe2a1':c.weapon?css(SLOTS[c.slot].colour):'#ffffff',space-(mobile?0:22));
        if (c.sub) fit(t.sub,c.sub,mobile?9:11,face.y+cardHeight*.62,'#c9d6f2',space);
        if (!mobile) {
          // Large key badge: keyboard players learn they never need to click.
          const keyX = face.x + face.w - 14, keyY = face.y + 14;
          g.fillStyle(0x101927, 1).fillRoundedRect(keyX - 10, keyY - 10, 20, 20, 3);
          g.lineStyle(1.5, 0x8299ad, .95).strokeRoundedRect(keyX - 10, keyY - 10, 20, 20, 3);
          this.shopKeys[i].setColor('#f1f7ff').setVisible(true).setPosition(keyX, keyY).setText(intents.pad ? ['◀', '▲', '▶'][i] : String(i + 1));
        }
        if (show) intents.shopZones.push({ item: i, zone: { x: strip.x + i * (cardWidth + gap) + face.w / 2, y: zoneY + face.h / 2, hw: face.w / 2, hh: face.h / 2 } });
      });
    }
    this.levelCardArt.finish(g, now);
  }

  /**
   * Level-up nudge (owner, 19 December 2026: "just do a pulsing LEVEL UP text anchored to below the
   * ship"): while level cards wait, LEVEL UP pulses under your ship, where new pilots are looking.
   * It draws only and never takes input.
   */
  private drawLevelNudge(p: ShipState | null): void {
    const top = this.cardRowTop, now = this.time.now;
    const at = p && this.cardsShowing ? this.toScreen(p.x, p.y) : null;
    const show = !!at && at.visible && this.planet !== TUTORIAL && !this.chatOpen && !intents.helpHeld && !this.net.warDown;
    this.nudgeTitle.setVisible(show);
    if (!show || !at) return;
    const period = Math.max(.2, clientTune.levelNudge.textPulseSeconds) * 1000;
    const pulse = .5 - .5 * Math.cos(now * 2 * Math.PI / period);
    // Below the ship's shield ring, but never on the card tray (short phone screens).
    const y = top === null ? at.y + 52 : Math.min(at.y + 52, top - 24);
    this.nudgeTitle.setPosition(at.x, y).setScale(1 + .12 * pulse).setAlpha(.7 + .3 * pulse);
  }

  /** Both devices can open the compact upgrade and scoreboard drawers. */
  private drawMobileNav(p: ShipState | null,w:number,h:number):void {
    this.mobileButtons=[];this.mobileNavLabels.forEach(t=>t.setVisible(false));
    if(!p || this.net.death || this.net.extracted)return;
    const header=flightHeader(w,intents.touch);
    // Level cards replaced the upgrade drawer; only the scoreboard toggle remains.
    const rank=this.currentRank;
    const touchChat = intents.touch && this.quickChatAllowed();
    const entries = [
      {action:'board' as const,rect:header.board,label:intents.touch?'STATS':header.tight?intents.label('TAB','VIEW'):(rank?'#'+rank+'  ·  ':'')+'STATS ['+intents.label('TAB','VIEW')+']'},
      // In-flight menu (owner, 17 December 2026): settings during play.
      {action:'menu' as const,rect:header.menu,label:intents.touch||header.tight?'MENU':'MENU ['+intents.label('ESC','START')+']'},
      ...(!touchChat && this.quickChatAllowed()?[{action:'chat' as const,rect:header.chat,label:header.tight?'CHAT':'CHAT ['+intents.label('C','R3')+']'}]:[]),
    ];
    entries.filter(e=>!this.survival||e.action!=='board').forEach(({action,rect,label},i)=>{
      const open=action==='chat'?this.chatOpen:action!=='menu'&&this.mobilePanel===action;
      flightButton(this.overlay,rect.x-rect.w/2,rect.y-18,rect.w,36,open);
      this.mobileNavLabels[i].setFontStyle('bold').setVisible(true).setPosition(rect.x,rect.y).setFontSize(header.tight?10:11).setText(open?'CLOSE':label);
      this.mobileButtons.push({action,x:rect.x,y:rect.y,w:rect.w});
      intents.uiZones.push({x:rect.x,y:rect.y,hw:rect.w/2,hh:22});
    });
    if (touchChat) {
      const x = 12 + TOUCH_CHAT_RADIUS, y = touchChatY(h), w = TOUCH_CHAT_RADIUS * 2;
      drawChatPad(this.overlay, x, y, this.chatOpen, this.chatUnread);
      this.mobileButtons.push({ action: 'chat', x, y, w });
      intents.uiZones.push({ x, y, hw: w / 2, hh: 22 });
    }
  }

  /** Quick chat needs other pilots: not in lessons. */
  private quickChatAllowed(): boolean { return !this.survival && this.planet !== TUTORIAL; }

  /** Debug hook (main.ts): the chat panel's boxes for a Playwright check. */
  chatDebug(): { open: boolean; box: Rect | null; send: Rect | null; hits: FeedHit[]; popup: PopupButton[]; picks: QuickPick[] } {
    return { open: this.chatOpen, box: this.chatBox, send: this.chatSend, hits: this.chatHits, popup: this.popupButtons, picks: this.chatPicks };
  }
  /** Typed chat: in chat rooms (the Space Tavern, clan home planets) unless Settings > Chat turned it off. */
  private textChatOn(): boolean { return chatPlanet(this.planet) && this.chatSetting; }
  private readChatSettings(): void {
    const save = loadSave();
    this.chatSetting = save.chat !== false;
    this.mutedPilots = new Set(save.mutedPilots ?? []);
  }
  private openChat(focus: boolean): void {
    this.chatOpen = true;
    this.chatPopup = null;
    this.readChatSettings();
    // The box is placed by the next draw; focus after it shows. Phones focus on a tap (their keyboard).
    if (focus && this.textChatOn()) setTimeout(() => { if (this.chatOpen) chatField().focus(); }, 0);
  }
  private closeChat(): void {
    this.chatOpen = false;
    this.chatPopup = null;
    hideChatField();
  }
  private sendTyped(): void {
    const f = chatField();
    if (!f.value.trim()) { this.closeChat(); return; }
    if (this.net.sendChat(f.value)) { f.value = ''; play('tap'); this.closeChat(); }
  }
  /** A tap while the chat panel is open; true when the chat took it. */
  private chatTap(tap: { x: number; y: number }): boolean {
    const inside = (b: { x: number; y: number; w: number; h: number }, centred: boolean): boolean =>
      centred ? Math.abs(tap.x - b.x) <= b.w / 2 && Math.abs(tap.y - b.y) <= b.h / 2 : tap.x >= b.x && tap.x <= b.x + b.w && tap.y >= b.y && tap.y <= b.y + b.h;
    if (this.chatPopup) {
      const pop = this.chatPopup, b = this.popupButtons.find((x) => inside(x, true));
      this.chatPopup = null;
      if (b?.id === 'mute') { this.mutedPilots.add(pop.name); writeSave({ mutedPilots: [...this.mutedPilots].slice(-50) }); play('tap'); }
      else if (b?.id === 'report' && !this.net.reportedLines.has(pop.mid)) { this.net.reportChat(pop.mid); play('tap'); }
      return true;
    }
    if (this.chatSend && inside(this.chatSend, false)) { this.sendTyped(); return true; }
    if (this.chatBox && inside(this.chatBox, false)) return true;
    const pick = this.chatPicks.find((b) => inside(b, true));
    if (pick) { if (this.net.sendQuick(pick.entry)) { play('tap'); this.closeChat(); } return true; }
    const line = this.chatHits.find((b) => inside(b, true));
    if (line) { this.chatPopup = { mid: line.mid, id: line.id, name: line.name, x: tap.x, y: tap.y }; play('tap'); return true; }
    return false;
  }

  /** Chat panel, bubbles over ships and the feed (render/quickChat.ts). */
  private drawQuickChat(p: ShipState | null, w: number, h: number): void {
    const q = this.quickChat;
    if (!q) return;
    const now = performance.now(), t = TUNE.quickChat;
    const gone = !p || !!this.net.death || !!this.net.extracted;
    const typing = this.textChatOn(), field = chatField();
    const focus: { x: number; y: number; w: number; h: number }[] = [];
    if (this.chatOpen && !gone) {
      const cooling = now - this.net.quickSentAt < t.cooldownSeconds * 1000;
      const slow = now - this.net.chatSlowAt < 3000;
      const hint = slow ? 'Slow down a moment' : intents.touch ? 'Tap to type a message' : 'Type a message · Enter sends';
      const lay = q.drawPanel(this.overlay, w, h, intents.touch, flightHeader(w, intents.touch).chat, cooling, typing ? field.value : null, document.activeElement === field, hint);
      this.chatPicks = lay.picks;
      this.chatBox = lay.input;
      this.chatSend = lay.send;
      intents.uiZones.push({ x: lay.x + lay.w / 2, y: lay.y + lay.h / 2, hw: lay.w / 2, hh: lay.h / 2 });
      if (lay.input) {
        const b = lay.input;
        Object.assign(field.style, { display: 'block', left: `${toCss(b.x)}px`, top: `${toCss(b.y)}px`, width: `${toCss(b.w)}px`, height: `${toCss(b.h)}px` });
        intents.textBox = { zone: { x: b.x + b.w / 2, y: b.y + b.h / 2, hw: b.w / 2, hh: b.h / 2 }, field };
        focus.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, w: b.w, h: b.h });
        if (lay.send) focus.push({ x: lay.send.x + lay.send.w / 2, y: lay.send.y + lay.send.h / 2, w: lay.send.w, h: lay.send.h });
      } else hideChatField();
      focus.push(...lay.picks);
    } else {
      this.chatPicks = [];
      this.chatBox = this.chatSend = null;
      this.chatPopup = null;
      q.hidePanel();
      if (field.style.display !== 'none') hideChatField();
    }
    // One feed: quick lines and, where typed chat is on, typed lines; muted pilots left out.
    const lines: FeedLine[] = this.net.quickChats.map((c) => ({ key: `q${c.at}:${c.id}`, id: c.id, name: c.name, text: quickText(c.entry) ?? '', at: c.at }));
    if (typing) for (const l of this.net.chatLines) lines.push({ key: `m${l.mid}`, id: l.id, name: l.name, text: l.text, at: l.heard, mid: l.mid });
    const shown = lines.filter((l) => l.id === this.net.myId || !this.mutedPilots.has(l.name)).sort((a, b) => a.at - b.at);
    q.drawBubbles(shown, (id) => this.shipScreen.get(id) ?? null, now, t.bubbleSeconds * 1000);
    const open = this.chatOpen && !gone, short = h < 500;
    if (open) {
      this.chatReadAt = now;
      this.chatUnread = false;
    } else if (!gone && shown.some((l) => l.id !== this.net.myId && l.at > this.chatReadAt)) {
      this.chatUnread = true;
    }
    // On phones the wider closed feed sits below the centered objective.
    const feedTop = w < 520 ? 112 : !open && w < 900 ? 80 : 52;
    const feedW = Math.min(340, Math.round(w * 0.42));
    // The open log must stay clear of the panel on narrow screens.
    const panelLeft = open ? quickPanelLeft(this.chatPicks) : w;
    const width = Math.max(116, Math.min(feedW, panelLeft - 24));
    const feedBottom = intents.touch && this.quickChatAllowed()
      ? touchChatY(h) - TOUCH_CHAT_RADIUS - 6
      : h - (short ? 112 : 90);
    this.chatHits = q.drawFeed(gone ? [] : shown, this.net.myId, 12, feedTop, width, now, t.feedSeconds * 1000, open ? (short ? 4 : 8) : t.feedRows, open, feedBottom - feedTop);
    if (open) {
      for (const b of this.chatHits) intents.uiZones.push({ x: b.x, y: b.y, hw: b.w / 2, hh: b.h / 2 });
      focus.push(...this.chatHits);
    }
    if (open && this.chatPopup) {
      const pop = this.chatPopup;
      this.popupButtons = q.drawPopup(pop.name, this.net.reportedLines.has(pop.mid), pop.x, pop.y, w, h);
      for (const b of this.popupButtons) intents.uiZones.push({ x: b.x, y: b.y, hw: b.w / 2, hh: b.h / 2 });
      if (intents.pad) intents.setFocus(this.popupButtons);
    } else {
      this.popupButtons = [];
      q.hidePopup();
      if (open && intents.pad) intents.setFocus(focus);
    }
  }

  private shieldBlocksFire(p:ShipState|null):boolean{
    return !!p&&!!this.net.layout&&this.net.clan===this.net.layout.clan&&(this.net.siege?.phase==='war'||this.net.siege?.phase==='release')&&(this.net.siege?.shield??0)>0&&insideDome(this.net.layout,p.x,p.y,TUNE);
  }
  /** Warp progress last frame, to notice a hit resetting it (Codex playtest, 12 December 2026). */
  private lastWarpDist=0;private warpResetAt=-1e9;
  private drawCombatState(p:ShipState|null,w:number,h:number):void{
    this.combatState.setVisible(false);this.urgentMessage=this.lockText.visible;
    if(!p||p.hp<=0||this.net.death||this.net.extracted||this.net.warDown){this.lastWarpDist=0;return;}
    // Any hit while warping resets the warp (sim/world.ts); say so next to the ship, not only on the button.
    if(p.warping&&this.lastWarpDist-p.warpDist>TUNE.warp.distance*.05)this.warpResetAt=this.time.now;
    this.lastWarpDist=p.warping?p.warpDist:0;
    const shieldBlocked=this.shieldBlocksFire(p),warpReset=p.warping&&this.time.now-this.warpResetAt<1600;
    const message=this.urgentMessage?'':warpReset?'WARP RESET · HIT':p.hp<hullCapacity(p,TUNE)*.25?'HULL CRITICAL':p.overheated?'OVERHEATED':intents.fire&&shieldBlocked?'SHIELD BLOCKING FIRE':'';
    if(!message)return;this.urgentMessage=true;
    const pos=combatNotice(w,h,intents.touch,this.hudAnchor,controlClearRight(w,h));
    this.combatState.setVisible(true).setText(message).setPosition(pos.x,pos.y);
    this.overlay.fillStyle(0x26151e,.88).fillRoundedRect(pos.x-this.combatState.width/2-8,pos.y-11,this.combatState.width+16,22,4);
  }

  private drawTouch(w: number, h: number): void {
    const g = this.overlay;
    g.clear();
    intents.uiZones = [];
    // Anything pinned to our ship (LEVEL UP, bounty star, shield ring) follows the ship as drawn:
    // interpolated between server steps and with corrections eased out. net.predicted moves in 30 Hz
    // steps and snaps on a correction, which made the labels stutter against the ship.
    const p = this.net.ownRender() ?? this.net.predicted;
    this.combatHud.draw(g, this.net.death || this.net.extracted ? null : p, w, h, intents.touch, this.time.now,this.hudAnchor, this.survival || this.planet === TUTORIAL || isTeamPlanet(this.planet) ? 'none' : !this.net.layout ? 'salvage' : this.net.clan === this.net.layout.clan ? 'fuel' : 'none', this.runSeconds());
    this.drawQuickChat(p, w, h);
    this.drawMobileNav(p,w,h);
    this.drawShop(p);
    this.drawLevelNudge(p);
    this.drawKeyHints(p, w, h);
    this.drawWeapons(p, w, h);
    this.drawBounty(p, w, h);
    this.drawCombatState(p,w,h);
    this.drawWarp(p, w, h);
    this.drawHotZone(p, w, h);
    this.drawBaseMarkers(p, w, h);
    this.objectiveTexts.forEach((t) => t.setVisible(false));
    if (!this.survival && !isTeamPlanet(this.planet)) { const box = objectiveBox(w, intents.touch, this.mobilePanel); this.drawObjectiveTag(box.x, box.y, box.w); }
    this.drawSiege(w, h);
    this.drawArena(w, h);
    this.drawDogfightAids(w, h);
    const tip=!this.survival&&this.contextTips?.update(g,p,w,h,this.time.now,!!p&&!this.cardsShowing&&!intents.helpHeld&&!this.urgentMessage&&!p.warping&&!this.net.warDown&&!this.net.death&&!this.net.extracted&&this.net.status==='open'&&!(p.arrival??0)&&this.planet!==TUTORIAL,this.planet===TUTORIAL,this.net.equippedEvolution,this.cardRowTop);
    this.tipActive=!!tip;
    if (this.planet === TUTORIAL && guide.wantsExit) {
      guide.wantsExit = false;
      this.net.close();
      this.scene.start('lessons');
      return;
    }
    if (this.planet === TUTORIAL && (this.net.death || this.net.extracted)) guide.hide();
    else if(this.planet===TUTORIAL){
      const first=intents.shopZones[0];
      const header=flightHeader(w,intents.touch);
      guide.update({myId:this.net.myId,predicted:p,g:this.overlay,w,h,toScreen:(x,y)=>this.toScreen(x,y),targets:{shop:null,upgrade:first?{x:first.zone.x-first.zone.hw-8,y:first.zone.y,dir:'right'}:null,warp:intents.warpButton}});
    }
    this.buildingRigs.begin();
    this.drawBase(p, w, h);
    this.buildingRigs.end();
    this.drawStation(w, h);
    this.schemeLabel.setVisible(false);
    if (intents.device === 'kbm' && intents.scheme === 'marker' && intents.mouse && p && !this.net.death && !this.net.extracted) {
      // Mouse aim reticle (placeholder look): a ring at the cursor, a faint line from the ship while
      // it steers; dim when the cursor rests on the ship or a button (no steering then).
      const m = intents.mouse, o = intents.mouseOrigin, on = intents.mouseSteering;
      if (on && o) { g.lineStyle(1, 0xffffff, 0.12); g.lineBetween(o.x, o.y, m.x, m.y); }
      g.lineStyle(2, UI.uiAccent, on ? 0.8 : 0.3);
      g.strokeCircle(m.x, m.y, 10);
      if (intents.fire && !isTavern(this.planet)) { g.fillStyle(UI.uiDanger, 0.6); g.fillCircle(m.x, m.y, 4); }
    }
    // No flight controls without a keyboard, or once the run's results are up.
    if (!intents.touch || this.summary) {
      intents.clearThrottle();
      intents.dashButton = null;
      intents.schemeButton = null;
      intents.fireButton = null;
      return;
    }
    // Dash button in the bottom-right corner; the fire button, held to shoot, sits to its left.
    const t=clientTune.touch,controls=flightControls(w,h,t.dashButtonMargin,t.dashButtonRadius,t.fireButtonRadius);
    const b=controls.dash,fb=controls.fire,r=b.r,fr=fb.r;
    intents.dashButton={x:b.x,y:b.y,hw:b.hw,hh:b.hh};
    const pilot=this.net.predicted,fm=intents.fireMode;
    // No fire button in the Space Tavern: weapons are offline there (sim/world.ts peaceful).
    if(isTavern(this.planet))intents.fireButton=null;
    else{
      intents.fireButton={x:fb.x,y:fb.y,hw:fb.hw,hh:fb.hh};
      const firing=intents.fire||fm==='toggle'&&intents.fireLatched||fm==='auto'&&intents.autoFireReady;
      pad(g,pilot?mark(0,weaponIn(pilot,0)):'primary',fb.x,fb.y,fr,slotColour(0),firing,!pilot?.overheated);
      if(pilot?.overheated)g.lineStyle(3,0xff6545,.9).strokeCircle(fb.x,fb.y,fr-4);
    }
    // One dash meter (owner, 19 December 2026): a dash needs and takes ship.dashMeterCost of it (the
    // notch), and boost drains it, so an empty meter greys the boost button too.
    const meter=pilot?dashMeter(pilot,TUNE):1;
    pad(g,'dash',b.x,b.y,r,0xff983e,(pilot?.dashTime??0)>0,!pilot||canDash(pilot,TUNE),meter,false,TUNE.ship.dashMeterCost);
    const mx=controls.boost,held=intents.heldThrottle>0;
    intents.throttleButtons=[{thrust:1,x:mx.x,y:mx.y,hw:mx.hw,hh:mx.hh}];
    pad(g,'boost',mx.x,mx.y,mx.r,0x94baff,held&&meter>0,meter>0);
    const st = intents.stick;
    if (st) {
      g.lineStyle(2, 0xffffff, 0.35);
      g.strokeCircle(st.ox, st.oy, clientTune.touch.joystickRadius);
      // Inside this ring the stick brakes; outside it holds cruise speed.
      g.lineStyle(1, 0xffb394, 0.45);
      g.strokeCircle(st.ox, st.oy, clientTune.touch.joystickRadius * clientTune.touch.markerBrakeBelow);
      g.fillStyle(0xffffff, 0.45);
      g.fillCircle(st.ox + st.dx, st.oy + st.dy, 22);
    }
  }

  /** The pilot's name, just under the ship's ring. */
  /** In the Warzone: whether ship id is on our side or the other (null elsewhere, or for ourselves). */
  private warSide(id: number): 'ally' | 'enemy' | null {
    if (!isTeamPlanet(this.planet) || id === this.net.myId) return null;
    const theirs = this.net.roster.get(id)?.clan ?? 0;
    if (!theirs || !this.net.clan) return null;
    return theirs === this.net.clan ? 'ally' : 'enemy';
  }

  private placeTag(id: number, at: { x: number; y: number; scale: number; visible: boolean }, mine: boolean, size = 1): void {
    this.shipScreen.set(id, { x: at.x, y: at.y - (Math.max(clientTune.render.shipRingRadius * clientTune.render.shipScale * size, shipTagClearance(size)) + 4) * at.scale, visible: at.visible });
    const entry=this.net.roster.get(id);
    const name=entry?.name;
    const bot=entry?.bot===true;
    let tag = this.tags.get(id);
    if (!name) {
      tag?.setVisible(false);
      return;
    }
    if (!tag) {
      tag = text(this, 0, 0, '', 11, mine ? '#9fefff' : '#ffc9a8').setOrigin(0.5, 0).setDepth(30);
      this.tags.set(id, tag);
    }
    const look=entry?.look??{};
    const badge=unlockById(look.badge)?.glyph;
    const label=(this.net.arena?.mvp===id?'♛ ':'')+(this.warSide(id)==='ally'?'ALLY · ':'')+(bot?`◇ ${name}`:badge?`${badge} ${name}`:name);
    if (tag.text !== label) tag.setText(label);
    const tagColour=unlockById(look.tag)?.colour;
    // Warzone sides (owner, 21 November 2026): allies' names are green, enemies' red, over any colour.
    const side=this.warSide(id);
    const colour=side==='ally'?'#7dffb0':side==='enemy'?'#ff8a80':tagColour!==undefined?css(tagColour):mine?'#9fefff':bot?'#a9bdcf':'#ffc9a8';
    if(tag.style.color!==colour)tag.setColor(colour);
    const below = (Math.max(clientTune.render.shipRingRadius * clientTune.render.shipScale * size, shipTagClearance(size)) + 10) * at.scale;
    tag.setStroke('#081426', 3).setPosition(at.x, at.y + below).setVisible(at.visible && !mine);
  }

  /**
   * Target health (owner, 15 November 2026): a small bar under the name of a ship you have hit, for
   * a few seconds after your last hit. Shield and hull share it: blue while the shield holds, then
   * the hull once the shield is gone.
   */
  private drawTargetBar(id: number, s: ShipState, at: { x: number; y: number; scale: number; visible: boolean }, size: number): void {
    const hitAt = this.net.engaged.get(id);
    if (hitAt === undefined || !at.visible) return;
    const age = performance.now() - hitAt;
    if (age > TARGET_BAR_MS) {
      this.net.engaged.delete(id);
      return;
    }
    const fade = Math.min(1, (TARGET_BAR_MS - age) / 800);
    const below = (Math.max(clientTune.render.shipRingRadius * clientTune.render.shipScale * size, shipTagClearance(size)) + 10) * at.scale;
    const k = Math.max(0.8, at.scale);
    const w = 46 * k, h = 5 * k;
    const x = at.x - w / 2, y = at.y + below + 16 * k;
    const shieldMax = maxShield(s, TUNE);
    const onShield = s.shield > 0.5 && shieldMax > 0;
    const share = onShield ? s.shield / shieldMax : Math.max(0, s.hp) / Math.max(1, hullCapacity(s,TUNE));
    drawTargetMeter(this.turretGfx,x,y,w,h,share,onShield,fade);
  }

  /**
   * Level / kills / minerals leaderboard, top right: one chip per player. When the
   * order changes the chips slide to their new places; a chip pops orange when that player scores a
   * kill, and one that climbed gets a brief glow while it moves.
   */
  private drawBoard(w: number): void {
    const ranked = rankPilots(this.net.roster.values()), nowMs = performance.now();
    const meAt = ranked.findIndex(r=>r.id===this.net.myId), meRow = meAt >= 0 ? ranked[meAt] : undefined;
    // Board peek (owner, 17 December 2026): with the board closed, our kill opens it around our row for
    // a few seconds, shows the old order, slides our row up to its new place, then fades out.
    const oldRanks = this.lastRanks;
    this.lastRanks = new Map(ranked.map((r, i) => [r.id, i]));
    if (meRow) {
      if (this.peekKills >= 0 && meRow.kills > this.peekKills && this.mobilePanel !== 'board') {
        if (nowMs >= this.peekUntil) {
          this.peekStart = nowMs;
          this.peekFrom = oldRanks.get(meRow.id) ?? meAt;
          this.peekOld = oldRanks;
          for (const chip of this.board.values()) chip.box.destroy();
          this.board.clear();
        }
        this.peekUntil = nowMs + BOARD_PEEK_MS;
      }
      this.peekKills = meRow.kills;
    }
    const open = this.mobilePanel === 'board', peeking = !open && !!meRow && nowMs < this.peekUntil;
    const viewport=logicalSize(),ct=clientTune.touch,ctrl=flightControls(w,viewport.h,ct.dashButtonMargin,ct.dashButtonRadius,ct.fireButtonRadius),boardTop=flightHeader(w,intents.touch).drawer.y-22;
    const right = w - 10;
    const columnTop = !intents.touch&&this.net.siege&&w<1100?110:boardTop;
    const cw = Math.min(BOARD_CHIP_W, w * 0.34);
    const gone = !!this.net.death || !!this.net.extracted;
    // Kill feed and board share the top-right column (owner, 18 December 2026): the feed sits on top and
    // the board slides down under it while kills show, then back up, both easing to their places.
    const feedTop = w < 600 ? columnTop + 60 : columnTop + 2, feedRows = w < 600 ? 3 : 4;
    if (gone) this.killFeed?.clear();
    else this.killFeed?.draw(this.net.killFeed, this.net.myId, right, feedTop, nowMs, feedRows);
    const feedH = gone ? 0 : this.killFeed?.height(this.net.killFeed, nowMs, feedRows) ?? 0;
    const boardWant = feedH ? Math.max(columnTop, feedTop + feedH + 8) : columnTop;
    this.boardShift += (boardWant - columnTop - this.boardShift) * Math.min(1, this.game.loop.delta / 120);
    if (Math.abs(boardWant - columnTop - this.boardShift) < 0.3) this.boardShift = boardWant - columnTop;
    const top = columnTop + this.boardShift;
    if ((!open && !peeking) || gone) {
      this.boardTitle.setVisible(false);for(const chip of this.board.values())chip.box.setVisible(false);return;
    }
    const cap=intents.touch?Math.max(1,Math.min(4,Math.floor((Math.min(ctrl.mine.y-ctrl.mine.hh,ctrl.missile.y-ctrl.missile.hh)-8-top-15)/19))):9;
    let rows=ranked.slice(0,cap-1);
    const own = meRow;
    if(own&&!rows.includes(own))rows.push(own);
    // Peeking: a window of about four rows around our row, from one above where we ended up.
    let start = 0;
    if (peeking) {
      const size = Math.min(intents.touch ? cap : 5, ranked.length);
      start = Math.max(0, meAt - 1);
      start = Math.max(0, Math.min(start, ranked.length - size));
      rows = ranked.slice(start, start + size);
    }
    const ch=intents.touch?17:BOARD_CHIP_H;
    const now = this.time.now;
    const fade = peeking ? Math.max(0, Math.min(1, (nowMs - this.peekStart) / 200, (this.peekUntil - nowMs) / 600)) : 1;
    this.boardTitle.setPosition(right, top).setText('LEVEL · KO · MINERALS').setVisible(rows.length > 0).setAlpha(fade);
    const keep = new Set(rows.map((r) => r.id));
    for (const [id, chip] of this.board) {
      if (!keep.has(id)) {
        chip.box.destroy();
        this.board.delete(id);
      }
    }
    if(intents.touch && rows.length)intents.uiZones.push({x:right-cw/2,y:top+15+rows.length*19/2,hw:cw/2,hh:15+rows.length*19/2});
    rows.forEach((r, row) => {
      const rank=ranked.indexOf(r);
      const slot = (i: number): number => top + 15 + ch / 2 + i * (ch + (intents.touch?2:4));
      const target = slot(row);
      let chip = this.board.get(r.id);
      if (!chip) {
        const g = this.add.graphics();
        const rankT = text(this, 0, 0, '', 11, '#8fa2c8').setOrigin(0, 0.5);
        const nameT = text(this, 0, 0, '', 12).setOrigin(0, 0.5);
        const killsT = text(this, 0, 0, '', 12, '#ffffff').setOrigin(0.5);
        const fragsT = text(this, 0, 0, '', 11, '#ffb37a').setOrigin(1, 0.5);
        const levelT = text(this, 0, 0, '', 9, '#9faec1').setOrigin(1, .5);
        const box = this.add.container(right - cw / 2, target, [g, rankT, nameT, levelT, fragsT, killsT]).setDepth(950);
        chip = { box, g, rankT, nameT, killsT, fragsT, levelT, y: target, kills: r.kills, rank, poppedAt: -1e9, climbedAt: -1e9, width: 0 };
        // A peek starts each chip at its place before the kill (or just below the window), so the climb shows.
        const was = peeking && nowMs - this.peekStart < 100 ? (r.id === this.net.myId ? this.peekFrom : this.peekOld.get(r.id)) : undefined;
        if (was !== undefined && was !== rank) {
          chip.y = slot(Math.max(-1, Math.min(rows.length, was - start)));
          chip.holdUntil = now + BOARD_PEEK_HOLD_MS;
          chip.rank = was;
          if (r.id === this.net.myId) chip.kills = r.kills - 1;
        }
        this.board.set(r.id, chip);
      }
      if (r.kills > chip.kills) chip.poppedAt = now;
      if (rank < chip.rank) chip.climbedAt = now;
      chip.kills = r.kills;
      chip.rank = rank;
      chip.box.setVisible(true).setAlpha(fade);
      if (now >= (chip.holdUntil ?? 0)) chip.y += (target - chip.y) * (intents.touch && !peeking ? 1 : .18);
      if (Math.abs(target - chip.y) < 0.3) chip.y = target;

      const mine = r.id === this.net.myId;
      const pop = Math.max(0, 1 - (now - chip.poppedAt) / 600);
      const glow = Math.max(pop, Math.max(0, 1 - (now - chip.climbedAt) / 700) * 0.6);
      const bounty = this.net.bounty?.id === r.id;
      if (chip.width !== cw || pop > 0 || glow > 0 || chip.mine !== mine || chip.lastGlow !== 0 || chip.bounty !== bounty) {
        const g = chip.g;
        g.clear();
        panel(g,-cw/2,-ch/2,cw,ch,bounty?UI.uiGold:mine?UI.uiAccent:UI.uiBorder,mine);
        if (glow > 0) {
          g.fillStyle(0xffd27a, 0.35 * glow);
          g.fillRoundedRect(-cw / 2, -ch / 2, cw, ch, ch / 2);
        }
        g.lineStyle(1.5, bounty ? 0xffd36d : mine ? 0x5fe3ff : 0x3d4a66, bounty || mine ? 0.95 : 0.8);
        g.strokeRoundedRect(-cw / 2, -ch / 2, cw, ch, Math.min(UI.uiRadius,ch/3));
        // Mineral balance pill on the right.
        const pw = 34;
        g.fillStyle(pop > 0 ? 0xffb34a : mine ? 0x2a7f9c : 0x2a3550, 1);
        g.fillRoundedRect(cw / 2 - pw - 3, -ch / 2 + 3, pw, ch - 6, (ch - 6) / 2);
        chip.killsT.setPosition(cw / 2 - pw / 2 - 3, 0);
        chip.fragsT.setPosition(cw / 2 - pw - 8, 0);
        chip.levelT.setPosition(cw / 2 - pw - 48, 0);
        chip.rankT.setPosition(-cw / 2 + 9, 0);
        chip.nameT.setPosition(-cw / 2 + 26, 0);
        chip.width = cw;
        chip.mine = mine;
        chip.lastGlow = glow;
        chip.bounty = bounty;
      }
      // The bounty holder's rank shows a gold star.
      const rankLabel = bounty ? '★' : `${rank + 1}`;
      if (chip.rankT.text !== rankLabel) chip.rankT.setText(rankLabel).setColor(bounty ? '#ffd23a' : '#8fa2c8');
      const badge=unlockById(r.look?.badge)?.glyph;
      const displayName=r.bot===true?`◇ ${r.name}`:badge?`${badge} ${r.name}`:r.name;
      const nameKey=displayName+':'+cw;
      if (chip.nameKey !== nameKey) {
        chip.nameKey=nameKey;
        chip.nameT.setText(displayName);
        // Long names are cut to fit between the rank and the kills pill.
        const room = cw - 26 - 40 - 34 - 36;
        let n = displayName;
        while (chip.nameT.width > room && n.length > 1) chip.nameT.setText((n = n.slice(0, -1)) + '…');
      }
      const tagColour=unlockById(r.look?.tag)?.colour;
      const colour=tagColour!==undefined?css(tagColour):mine?'#9fefff':r.bot===true?'#a9bdcf':'#dfe8ff';
      if(chip.nameT.style.color!==colour)chip.nameT.setColor(colour);
      const minerals = `${mineralCount(r)}`;
      if (chip.killsT.text !== minerals) chip.killsT.setText(minerals);
      chip.levelT.setText(r.level === undefined ? 'Lv.–' : `Lv.${r.level}`);
      // Player kills only (asteroids never score), next to the minerals pill.
      const frags = `${r.kills} KO`;
      if (chip.fragsT.text !== frags) chip.fragsT.setText(frags);
      // A chip on the move draws over the one it is passing.
      chip.box.setPosition(right - cw / 2, chip.y).setScale(1 + 0.12 * Math.sin(pop * Math.PI)).setDepth(glow > 0 ? 951 : 950);
    });
  }

  /**
   * After our ship is destroyed: who did it, and Respawn (back onto this planet) or Menu.
   * Keyboard: R, Space or J respawns, Esc goes to the menu. Returns true if the scene was left.
   */
  private deathScreen(w: number, h: number, extracted = false): boolean {
    if(!extracted){const began=this.deathSeen.get(this.net.myId);if(began!==undefined&&this.time.now-began<SHIP_DESTRUCTION_MS+200)return false;}
    // Results screen for real runs; the tutorial and the Arena keep their own endings.
    if (!this.survival && this.planet !== TUTORIAL && !isArenaPlanet(this.planet)) return this.resultsScreen(w, h, extracted);
    if (!this.deathShownAt) {
      this.deathShownAt = this.time.now;
      // Run history (always recorded; shown in the hangar with the Run history unlock).
      if(!this.survival)recordRun({
        at: Date.now(),
        planet: this.planet,
        outcome: extracted ? 'extracted' : 'destroyed',
        salvage: extracted ? this.net.extracted?.salvage ?? 0 : 0,
        kills: extracted ? this.net.extracted?.kills ?? 0 : this.net.roster.get(this.net.myId)?.kills ?? 0,
        seconds: Math.round((Date.now() - this.runStartedAt) / 1000),
        level: this.peakLevel,
        rank: Number.isFinite(this.peakRank) ? this.peakRank : undefined,
      });
      const by = this.survival ? (this.survival.won?'SURVIVED 20:00':'DOWN · '+clockText(1200-this.survival.seconds))+'   ·   '+this.survival.score+' PTS\n'+this.survival.kills+' Veyr   ·   '+this.survival.rocks+ (this.survival.rocks===1?' rock':' rocks')+'   ·   '+(this.survival.saved?'Best '+this.survival.record:'Not saved') : this.net.death?.killer ? `Destroyed by ${this.net.death.killerName || 'another pilot'}` : 'Your ship was destroyed';
      const x = this.net.extracted;
      // Extracted: the run's result. Banking the haul as currency comes with the bank milestone.
      this.message.setAlign('center').setText(extracted && this.planet === TUTORIAL ? `✓ BANKING\n${guide.endLine}` : extracted ? `EXTRACTED\nMinerals ${x?.salvage ?? 0}  ·  ${x?.kills ?? 0} KO` : by);
      this.message.setFontSize(this.survival?15:18).setWordWrapWidth(0);
      const bw = 140;
      const bh = 44;
      // After warping out there is no drop-in again (owner, 16 November 2026): the menu only.
      const ids = extracted ? (['menu'] as const) : (['respawn', 'menu'] as const);
      this.deathButtons = ids.map((id, i) => {
        const x = ids.length === 1 ? w / 2 : w / 2 + (i === 0 ? -1 : 1) * (bw / 2 + 10);
        const y = h * 0.3 + 56;
        // Keyboard shortcuts shown on the buttons (owner): R respawns, Esc goes to the menu. Not on touch.
        const key = id === 'respawn' ? intents.label(' (R)', ' (Y)') : intents.label(' (Esc)', ' (B)');
        return { id, x, y, w: bw, h: bh, label: text(this, x, y, (id === 'respawn' ? (this.survival ? 'NEW RUN' : extracted ? 'DROP IN' : 'RESPAWN') : 'MENU') + key, 16).setOrigin(0.5).setDepth(961) };
      });
    }
    // Extracted: the bank's answer arrives a moment later (not in the tutorial, which banks nothing).
    if (extracted && this.planet !== TUTORIAL) {
      const x = this.net.extracted;
      const b = this.net.banked;
      const line = !b ? `Minerals ${x?.salvage ?? 0}  ·  saving…` : b.error ? `Minerals ${x?.salvage ?? 0} not saved (${b.error})` : `✓ Saved  ·  Banked +${b.amount}  ·  Credits ${b.balance}`;
      const want = `EXTRACTED\n${line}`;
      if (this.message.text !== want) this.message.setText(want);
    }
    // The buttons appear after the explosion has had a moment.
    const ready = this.time.now - this.deathShownAt > 700;
    const g = this.overlay;
    if(ready){g.fillStyle(0x050b15,.55);g.fillRect(0,0,w,h);panel(g,w/2-165,h*.3-28,330,116,extracted||this.survival?.won?UI.uiAccent:UI.uiDanger);}
    for (const b of this.deathButtons) {
      b.label.setVisible(ready);
      if (!ready) continue;
      panel(g,b.x-b.w/2,b.y-b.h/2,b.w,b.h,b.id==='respawn'?UI.uiAccent:UI.uiBorder,b.id==='respawn');
    }
    let choice: 'respawn' | 'menu' | null = null;
    if (ready) intents.setFocus(this.deathButtons);
    for (const t of intents.drainTaps()) {
      const b = ready && this.deathButtons.find((b) => Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.y - b.y) <= b.h / 2);
      if (b) choice = b.id;
    }
    // R (the warp key in flight) and Space respawn; Esc goes to the menu. Presses before the buttons
    // show are dropped, so a key hit in the fight that ended does not skip the screen.
    if (!ready) for (const p of ['primary', 'warp', 'pause'] as const) intents.consume(p);
    if (ready && (intents.consume('primary') || intents.consume('warp'))) choice = extracted ? 'menu' : 'respawn';
    if (ready && intents.consume('pause')) choice = 'menu';
    if (choice === 'respawn') {
      this.scene.restart({ planet: this.planet, survival:!!this.survival,owned:this.survival?.owned,trial:this.survival?.trial });
      return true;
    }
    if (choice === 'menu') {
      this.scene.start(this.planet === TUTORIAL ? 'lessons' : 'menu');
      return true;
    }
    return false;
  }

  /**
   * End-of-run results (owner, 13 December 2026; approved mockup): stat cards with records, the
   * credits rolling up and progress toward the next unlock, then go again (straight into hyperspace,
   * no hangar launch) or back to the hangar. Space or R goes again; Esc goes to the hangar.
   */
  private resultsScreen(w: number, h: number, extracted: boolean): boolean {
    const now = this.time.now;
    if (!this.summary) {
      this.deathShownAt = now;
      this.message.setText('');
      const seconds = Math.round((Date.now() - this.runStartedAt) / 1000), x = this.net.extracted;
      const kills = extracted ? x?.kills ?? 0 : this.net.roster.get(this.net.myId)?.kills ?? 0;
      const prev = runBests(loadSave().runs ?? []);
      const rank = Number.isFinite(this.peakRank) ? this.peakRank : 0;
      recordRun({ at: Date.now(), planet: this.planet, outcome: extracted ? 'extracted' : 'destroyed', salvage: extracted ? x?.salvage ?? 0 : 0, kills, seconds, level: this.peakLevel, rank: rank || undefined });
      const carried = this.lastOwn ? Math.floor(mineralBalance(this.lastOwn, TUNE)) : 0;
      const dropped = Math.floor(carried * TUNE.ship.deathSpillFraction), burned = carried - dropped;
      const clock = (n: number) => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`, round = (n: number) => String(Math.round(n));
      const record = (v: number, best: number) => prev.any && v > best;
      const planet = PLANETS.find((p) => p.id === this.planet)?.label ?? this.planet;
      const killer = !extracted && this.net.death?.killer ? this.net.death.killerName || 'another pilot' : '';
      this.summary = {
        extracted,
        kicker: `${extracted ? 'Run complete' : 'Run over'} · ${clock(seconds)}`,
        place: killer ? `${planet} · by ${killer}` : planet,
        stats: [
          extracted
            ? { label: 'Minerals banked', value: x?.salvage ?? 0, format: round, sub: 'Warped out', best: record(x?.salvage ?? 0, prev.minerals) }
            : { label: 'Minerals lost', value: carried, format: (n) => (carried ? '–' : '') + Math.round(n), sub: `${dropped} dropped · ${burned} burned`, lost: carried > 0 },
          { label: 'Pilots eliminated', value: kills, format: round, sub: 'Bots and pilots', best: record(kills, prev.kills) },
          { label: 'Level reached', value: this.peakLevel, format: round, sub: prev.any ? `Best: ${Math.max(prev.level, this.peakLevel)}` : 'First run', best: record(this.peakLevel, prev.level) },
          { label: 'Peak rank', value: rank, format: () => (rank ? `#${rank}` : '–'), sub: this.peakPilots ? `of ${this.peakPilots} pilots` : '', best: prev.any && rank > 0 && rank < prev.rank },
          { label: 'Time survived', value: seconds, format: clock, sub: prev.any ? `Best: ${clock(Math.max(prev.seconds, seconds))}` : '', best: record(seconds, prev.seconds) },
        ],
        credits: null,
        creditsNote: extracted ? 'Banking…' : 'Checking bank…',
        next: undefined,
        primary: extracted ? 'PLAY AGAIN' : 'DROP IN AGAIN',
        primaryKey: `${planet} · ${intents.label('Space', 'Y')}`, backKey: intents.label('Esc', 'B'),
        // Credits and progress are saved to the bank only when you warp out; a defeat saves nothing.
        saved: extracted ? { text: 'Saving…', ok: false } : { text: 'Saves on warp out', ok: false },
      };
      this.results = new RunResults(this);
      const summary = this.summary;
      void ensureAccount().then((a) => {
        if (this.summary !== summary) return;
        if (!a) { if (!summary.credits) summary.creditsNote = 'Bank unavailable'; return; }
        const n = nextUnlock(a.unlocks, TUNE);
        summary.next = n ? { name: n.u.name, price: n.price } : null;
        if (!extracted) summary.credits = { from: a.balance, to: a.balance };
      });
    }
    const s = this.summary!;
    if (extracted) {
      const b = this.net.banked;
      if (b) s.saved = b.error ? { text: 'Not saved', ok: false } : { text: '✓ Progress saved', ok: true };
    }
    if (extracted && !s.credits) {
      const b = this.net.banked;
      if (b && !b.error && b.balance !== null) s.credits = { from: b.balance - b.amount, to: b.balance };
      else if (b && !b.error) s.creditsNote = `+${b.amount} banked`;
      else if (b?.error) s.creditsNote = `Not banked (${b.error})`;
    }
    this.resultButtons = this.results!.draw(this.overlay, s, w, h, intents.touch, now);
    const ready = this.resultButtons.length > 0;
    let choice: 'respawn' | 'menu' | null = null;
    if (ready) intents.setFocus(this.resultButtons);
    for (const t of intents.drainTaps()) {
      const b = ready && this.resultButtons.find((b) => Math.abs(t.x - b.x) <= b.w / 2 && Math.abs(t.y - b.y) <= b.h / 2);
      if (b) choice = b.id;
    }
    // Presses before the buttons show are dropped, so a key hit in the fight that ended does not skip it.
    if (!ready) for (const p of ['primary', 'warp', 'pause'] as const) intents.consume(p);
    if (ready && (intents.consume('primary') || intents.consume('warp'))) choice = 'respawn';
    if (ready && intents.consume('pause')) choice = 'menu';
    if (choice === 'respawn') { this.scene.restart({ planet: this.planet, survival:!!this.survival,owned:this.survival?.owned,trial:this.survival?.trial }); return true; }
    if (choice === 'menu') { this.scene.start('menu'); return true; }
    return false;
  }

  /** Asteroids, bullets and short effects, drawn through the planet projection. Placeholder shapes until there is art. */
  private drawWorld(): void {
    const g = this.world;
    g.clear();
    this.zoneGround.clear();
    this.ordnanceCues.clear();
    const now = performance.now();
    const light = this.objectLight();
    this.rocks.begin();
    for (const { a, x, y } of this.net.asteroidRender({x:this.view.cx,y:this.view.cy,radius:horizonDistance(clientTune.render.planetRadius)})) {
      const r = asteroidRadius(a, TUNE);
      const projected = this.toScreen(x,y);
      const margin = 3*r*projected.scale+16;
      if (!projected.visible || projected.y < -margin || projected.y > this.view.h+margin ||
          projected.x < -margin || projected.x > this.view.w+margin) continue;
      const flash = now - (this.net.asteroidHitAt.get(a.id) ?? -1e9) < 90;
      const full = TUNE.asteroid.hp[a.size] * (a.rich ? TUNE.asteroid.richHpFactor : 1);
      if (a.rich&&this.rocks instanceof PixelRocks) {
        // Missing-art compatibility only; painted rich rocks carry the ore on their actual faces.
        const s = this.toScreen(x, y), rr = r * s.scale, pulse = 0.5 + 0.5 * Math.sin(now / 260 + a.id);
        g.fillStyle(0xffc94a, 0.12 + 0.1 * pulse); g.fillCircle(s.x, s.y, rr * 1.6);
        g.lineStyle(3, 0xffd76a, 0.45 + 0.35 * pulse); g.strokeCircle(s.x, s.y, rr * 1.25);
        for (let i = 0; i < 4; i++) {
          const ang = now / 900 + a.id + i * 1.57, gx = s.x + Math.cos(ang) * rr * 1.25, gy = s.y + Math.sin(ang) * rr * 1.25;
          g.fillStyle(0xfff3c2, 0.8); g.fillCircle(gx, gy, 2.5);
        }
      }
      this.rocks.draw(a.id,x,y,r,Math.min(1,a.hp/full),flash,light,this.frame.sun,(px,py)=>px===x&&py===y?projected:this.toScreen(px,py),a.size,a.family,a.rich);
    }
    this.rocks.end();
    this.crystalChips.draw(this.time.now,(x,y)=>this.toScreen(x,y),light);
    this.combatSprites.begin();
    // Each actual resource has a distinct painted silhouette; server movement is interpolated once.
    const pickupNow=performance.now(),pr=clientTune.render,seen=new Set<number>();
    // At full hull, repair pods look "not for you now" (dim, still) and the nearest one says why.
    const own=this.net.predicted,hullFull=!!own&&own.hp>0&&own.hp>=hullCapacity(own,TUNE);
    let tagPod:{x:number;y:number;d:number}|null=null;
    for(const item of this.net.pickups.values()){
      const pos=this.net.pickupPosition(item,pickupNow),at=this.toScreen(pos.x,pos.y);
      // Magnet pull made visible: a short streak behind a drop that is flying to a ship.
      const prev=this.pickupPrev.get(item.id);seen.add(item.id);this.pickupPrev.set(item.id,{x:pos.x,y:pos.y,at:pickupNow});
      if(!at.visible)continue;
      const height=item.kind==='heal'?Math.max(24,TUNE.asteroid.pickupRadius*clientTune.render.healDropScale*2*at.scale):Math.max(20,Math.min(40,24+Math.sqrt(item.value)*2)*at.scale);
      const collectible=item.kind==='heal'?!hullFull:item.kind!=='fuel'||this.net.clan===this.net.layout?.clan;
      if(item.kind==='heal'&&hullFull&&own){const d=Math.hypot(wrapDelta(pos.x,own.x,W),wrapDelta(pos.y,own.y,H));if(d<pr.hullFullTagRange&&(!tagPod||d<tagPod.d))tagPod={x:pos.x,y:pos.y,d};}
      const colour=RESOURCE_ART[item.kind].colour,r=height/2,pulse=.5+.5*Math.sin(now/380+item.id);
      if(collectible){
        // Soft halo in the drop's own colour: treasure, not rock debris.
        // Additive glow under the drop, so it shines on the night side too.
        for(const [k,a] of [[1.7,.35],[1.35,.6],[1,.9]] as const)this.pickupHalo.fillStyle(colour,pr.pickupHaloAlpha*a*(.75+.25*pulse)).fillCircle(at.x,at.y,r*k);
        this.pickupHalo.lineStyle(Math.max(1,1.2*at.scale),0xfff4d2,pr.pickupHaloAlpha*(.8+.6*pulse)).strokeCircle(at.x,at.y,r*1.45);
        if(prev&&pickupNow>prev.at){
          const dx=wrapDelta(pos.x,prev.x,W),dy=wrapDelta(pos.y,prev.y,H),speed=Math.hypot(dx,dy)/((pickupNow-prev.at)/1000);
          if(speed>pr.pickupTrailMinSpeed){
            const len=Math.min(36,speed*.1),ux=dx/Math.hypot(dx,dy),uy=dy/Math.hypot(dx,dy),tail=this.toScreen(pos.x-ux*len,pos.y-uy*len);
            this.pickupGlint.lineStyle(Math.max(2,r*.7),colour,.35).lineBetween(tail.x,tail.y,at.x,at.y);
            this.pickupGlint.lineStyle(Math.max(1,r*.25),0xfff4d2,.6).lineBetween(tail.x,tail.y,at.x,at.y);
          }
        }
        // A white star glint every so often, the classic "collectible" cue.
        const phase=((now/pr.pickupGlintPeriodMs+item.id*.37)%1+1)%1;
        if(phase<.2){const k=Math.sin(phase/.2*Math.PI),sx=at.x+r*.45,sy=at.y-r*.5,len=r*.9*k,thin=Math.max(1,r*.12*k);
          this.pickupGlint.fillStyle(0xffffff,.9*k).fillTriangle(sx-len,sy,sx,sy-thin,sx+len,sy).fillTriangle(sx-len,sy,sx,sy+thin,sx+len,sy)
            .fillTriangle(sx,sy-len,sx-thin,sy,sx,sy+len).fillTriangle(sx,sy-len,sx+thin,sy,sx,sy+len);}
      }
      if(this.combatSprites.pickup(at,r,item.kind,item.id,now,collectible,pr.pickupWobble,pr.pickupBob))continue;
      resourceGlyph(g,item.kind,at.x,at.y,height);
    }
    for(const id of this.pickupPrev.keys())if(!seen.has(id))this.pickupPrev.delete(id);
    this.drawSlotWeapons(now);
    this.hullFullAlpha=Math.max(0,Math.min(1,this.hullFullAlpha+(tagPod?1:-1)*Math.min(.05,this.game.loop.delta/1000)*6));
    if(tagPod&&own){
      // On the far side of the pod from the ship, so the ship and its rings never cover it.
      const at=this.toScreen(tagPod.x,tagPod.y),ship=this.toScreen(own.x,own.y),dx=at.x-ship.x,dy=at.y-ship.y,len=Math.hypot(dx,dy)||1,reach=Math.max(30,36*at.scale);
      this.hullFullTag.setPosition(at.x+dx/len*reach,at.y+dy/len*reach);
    }
    this.hullFullTag.setVisible(this.hullFullAlpha>.01).setAlpha(this.hullFullAlpha);
    this.drawGains(now);
    // Ship explosions.
    const dt = Math.min(0.05, this.game.loop.delta / 1000);
    this.explosions = this.explosions.filter((x) => !x.done);
    for (const x of this.explosions) {
      x.update(dt);
      const at = this.toScreen(x.x, x.y);
      if (!at.visible) continue;
      const t = x.age / x.life;
      if (!this.celFx.enabled || x.capital || quality.tier === 'high')
        this.energyFx.burst(at.x, at.y, (x.capital ? 178 : this.celFx.enabled ? 209 : 148) * at.scale * x.scale, t, 0xff733c);
      if (!this.celFx.enabled || x.capital) {
        g.lineStyle(Math.max(1,1.6*at.scale),0xffd18b,Math.max(0,.45-t));
        for(let i=0;i<6;i++){g.beginPath();g.arc(at.x,at.y,(20+220*t)*at.scale*x.scale,i*Math.PI/3,i*Math.PI/3+.5);g.strokePath();}
      }
      for (const s of x.sparks) {
        const a = 1 - x.age / s.life;
        if (a <= 0) continue;
        const p = this.toScreen(x.x + s.x, x.y + s.y);
        if (!p.visible) continue;
        if(s.hot){
          const behind=this.toScreen(x.x+s.x-s.vx*.066*a,x.y+s.y-s.vy*.066*a);
          if(behind.visible){
            // A swept ember narrows into the wake. Reuse the existing spark trajectory.
            const dx=p.x-behind.x,dy=p.y-behind.y;
            const width=Math.max(.65,s.w*p.scale*.38*a);
            const side=width/Math.max(.01,Math.hypot(dx,dy));
            g.fillStyle(s.colour,a*.94).fillTriangle(behind.x,behind.y,
              p.x-dy*side,p.y+dx*side,p.x+dy*side,p.y-dx*side);
            g.fillStyle(0xfff4d8,a*.94).fillCircle(p.x,p.y,Math.max(.8,s.w*p.scale*.22));
          }
          continue;
        }
        g.fillStyle(s.colour, a);
        const c = Math.cos(s.angle);
        const sn = Math.sin(s.angle);
        const hw = (s.w / 2) * p.scale;
        const hh = (s.h / 2) * p.scale;
        g.fillPoints(
          [
            new Phaser.Math.Vector2(p.x - c * hw + sn * hh, p.y - sn * hw - c * hh),
            new Phaser.Math.Vector2(p.x + c * hw + sn * hh, p.y + sn * hw - c * hh),
            new Phaser.Math.Vector2(p.x + c * hw - sn * hh, p.y + sn * hw + c * hh),
            new Phaser.Math.Vector2(p.x - c * hw - sn * hh, p.y - sn * hw + c * hh),
          ],
          true,
        );
      }
      if (this.celFx.enabled && !x.capital) {
        const extent=at.scale*x.scale, age=x.age;
        this.celFx.draw('smoke',at.x+10*extent,at.y+7*extent,145*extent,114*extent,.28,(age-.10)/.71);
        this.celFx.draw('blast',at.x,at.y,165*extent,137*extent,-.25,age/.36);
        if(age<.085){
          const flash=1-age/.085, ray=40*extent;
          g.lineStyle(Math.max(1,3*extent),0xfff4d5,flash)
            .lineBetween(at.x-ray,at.y+ray*.09,at.x+ray,at.y-ray*.09)
            .lineBetween(at.x-ray*.15,at.y-ray*.63,at.x+ray*.15,at.y+ray*.63);
        }
      } else drawExplosionCore(g,{...at,scale:at.scale*x.scale},t);
    }
    this.effects = this.effects.filter((e) => this.time.now - e.at < e.ms);
    for (const e of this.effects) {
      const follow=e.followId?this.shipAt.get(e.followId):undefined;
      const at = this.toScreen(follow?.x??e.x, follow?.y??e.y);
      if (!at.visible) continue;
      const k = (this.time.now - e.at) / e.ms;
      if(e.progression==='evolve'){drawEvolve(g,at,k,e.r,e.palette);continue;}
      if(e.progression==='warp'){drawWarpLaunch(g,at,k,e.r,e.palette);continue;}
      if(e.heavy&&(e.combat==='missile'||e.combat==='mine')){
        this.energyFx.burst(at.x,at.y,e.r*at.scale*1.15,k,e.colour);
        if(this.celFx.enabled){const ext=e.r*at.scale/60;
          this.celFx.draw('smoke',at.x+8*ext,at.y+6*ext,150*ext,118*ext,.28,(k-.12)/.8);
          this.celFx.draw('blast',at.x,at.y,170*ext,(e.combat==='mine'?120:140)*ext,-.25,k/.45);}
        drawOrdnanceBlast(g,at,k,e.combat==='mine',e.r,(e.x*.013+e.y*.007)%6.283);continue;
      }
      if(e.fizzle){drawShotFizzle(g,at,k,e.fizzle.angle,e.fizzle.colour,e.fizzle.small,e.x+e.y);continue;}
      if(e.combat){
        if((!this.celFx.enabled||e.combat==='nova')&&(e.combat==='missile'||e.combat==='mine'||e.combat==='nova'||e.combat==='ram'))
          this.energyFx.burst(at.x,at.y,e.r*at.scale*.94,k,e.colour);
        drawCombatImpact(g,at,k,e.combat,e.r,e.colour);continue;
      }
      if(e.shatter){drawShieldShatter(g,at,k,e.r);continue;}
      if(e.sparkAngle!==undefined){
        const hero=this.celFx.enabled && e.ownHullHit;
        if(hero)this.celFx.draw('hull',at.x,at.y,66*at.scale,47*at.scale,e.sparkAngle,k);
        const size=this.celFx.enabled&&!hero?.73:1;
        drawHitSpark(g,{...at,scale:at.scale*clientTune.render.hitSparkScale*size},k,e.sparkAngle,e.x+e.y);
        if(!classicLaser)drawPulseContact(g,at.x,at.y,at.scale,e.sparkAngle,k);
        continue;
      }
      g.lineStyle(3, e.colour, (1 - k) * (e.chips ? .4 : 1));
      g.strokeCircle(at.x, at.y, e.r * (0.4 + k) * at.scale);
      if (e.heal) {
        g.fillStyle(e.colour, 1-k);
        for(let i=0;i<3;i++) {const x=at.x+(i-1)*12*at.scale,y=at.y-(10+k*35+i*5)*at.scale,r=3*at.scale;
          g.fillRect(x-r*.35,y-r,r*.7,r*2);g.fillRect(x-r,y-r*.35,r*2,r*.7);}
      }
      for (let i = 0; i < (e.chips ?? 0); i++) {
        const a = i * 2.399 + e.x + e.y;
        const d = e.r * (0.2 + k * 1.5) * at.scale;
        const size = Math.max(1, (3 + i % 3) * at.scale * (1 - k * .4));
        g.fillStyle(i % 3 ? 0xa88b76 : e.colour, 1 - k);
        g.fillRect(at.x + Math.cos(a) * d, at.y + Math.sin(a) * d, size, size * .7);
      }
    }
    // Threat silhouettes and lock cues always draw after translucent explosion/collection effects.
    // Drawn bulletScale times bigger (owner); the hit radius is the server's and does not change.
    const bulletScale = clientTune.render.bulletScale;
    for (const b of this.net.bullets) {
      const size=bulletScale*(b.tower?.45:gunScale(b.tier));
      const len = (b.tower?.006:b.small ? 0.02 : 0.018) * size;
      const head = this.toScreen(b.x, b.y);
      const tail = this.toScreen(b.x - b.vx * len, b.y - b.vy * len);
      if (!head.visible || !tail.visible) continue;
      if(b.tower){
        const speed=Math.max(1,Math.hypot(b.vx,b.vy));
        const root=this.toScreen(b.tower.x,b.tower.y),ahead=this.toScreen(b.tower.x+b.vx/speed*30,b.tower.y+b.vy/speed*30);
        if(root.visible&&ahead.visible){
          const angle=Math.atan2(ahead.y-root.y,ahead.x-root.x),age=b.tower.duration-b.life;
          const qx=this.toScreen(b.tower.x+24,b.tower.y),qy=this.toScreen(b.tower.x,b.tower.y+24);
          const foreshorten=qx.visible&&qy.visible?Math.max(.55,Math.min(1.15,Math.hypot(qy.x-root.x,qy.y-root.y)/Math.max(.001,Math.hypot(qx.x-root.x,qx.y-root.y)))):1;
          const p={id:'shot',at:root,clan:0,now,foreshorten,stackLean:buildingStackLean(root,this.view)};
          const muzzle=towerMuzzle(p,angle,b.tower.lateral,6),weight=towerLaunchWeight(age);
          const dx=(muzzle.x-root.x)*weight,dy=(muzzle.y-root.y)*weight;
          head.x+=dx;head.y+=dy;tail.x+=dx;tail.y+=dy;
        }
      }
      const bolt={...head,scale:head.scale*size};
      const light=gunTint(b);
      if(b.rail){
        const tint=light;
        this.energyFx.bolt(bolt,tail,tint,false,false,.55);
        g.lineStyle(6*bolt.scale,tint,.38).lineBetween(tail.x,tail.y,bolt.x,bolt.y);
        g.lineStyle(2*bolt.scale,0xffffff,.98).lineBetween(tail.x,tail.y,bolt.x,bolt.y);
        g.fillStyle(0xffffff,.95).fillCircle(bolt.x,bolt.y,3*bolt.scale);
      }else if(b.spread){
        spreadBolt(g,bolt,tail,b.mine,bolt.scale,light);
      }else if(!classicLaser && !b.small && !b.tower){
        this.energyFx.bolt(bolt,tail,light,false,false,.24);
        drawLaserPulse(g,bolt,tail,b.mine,b.look??0,light);
      }else{
        this.energyFx.bolt(bolt,tail,light,!!b.small,!!b.tower,this.celFx.enabled?.42:1);
        drawBullet(g,bolt,tail,b.mine,!!b.small,b.look??0,!!b.tower,light);
      }
    }
    // Missiles and mines. Missiles are carried forward from the last snapshot so they fly smoothly.
    const tNow = performance.now();
    for (const o of this.net.ordnance.values()) {
      const ahead = o.kind !== 1 ? Math.min(0.12, (tNow - o.at) / 1000) * TUNE.missile.maxSpeed * 0.85 : 0;
      const at = this.toScreen(o.x + Math.cos(o.heading) * ahead, o.y + Math.sin(o.heading) * ahead);
      if (!at.visible) continue;
      if(o.kind!==1){
        let trail=this.missileTrails.get(o.id);
        if(!trail)this.missileTrails.set(o.id,trail=new MissileWake(o.owner===this.net.myId,o.kind===2));
        trail.sample(o,ahead,now);
      }
      const painted=this.combatSprites.ordnance(o,at);
      let seeking=false;
      if(o.kind===1){
        const prev=this.mineMotion.get(o.id),moved=prev&&Math.hypot(wrapDelta(o.x,prev.x,W),wrapDelta(o.y,prev.y,H))>.1;
        const movedAt=moved?now:prev?.movedAt??-1e9;
        this.mineMotion.set(o.id,{x:o.x,y:o.y,movedAt});seeking=o.armed&&now-movedAt<160;
      }
      drawOrdnance(this.ordnanceCues,o,at,o.owner===this.net.myId,now,TUNE.mine.triggerRadius,painted,seeking);
    }
    this.combatSprites.end();
    if(this.missileTrails.size){
      const project=(x:number,y:number)=>this.toScreen(x,y);
      for(const [id,wake] of this.missileTrails)if(!wake.draw(g,now,project))this.missileTrails.delete(id);
    }
    for(const id of this.mineMotion.keys())if(!this.net.ordnance.has(id))this.mineMotion.delete(id);

    // Follow the same smoothed position as the ship, including network corrections.
    {
      const warping: ShipState[] = this.net.remoteRender().map((r) => r.s);
      const own = this.net.ownRender();
      if (own && this.orbit.phase==='flight' && !this.net.death && !this.net.extracted) warping.push(own);
      for (const s of warping) {
        if (!s.warping) continue;
        const at = this.toScreen(s.x, s.y);
        if (!at.visible) continue;
        const r = 50 * at.scale * shipRadius(s.hullMax, TUNE, s.chassis) / TUNE.ship.radius;
        const f = Math.min(1, s.warpDist / TUNE.warp.distance);
        drawWarpCharge(g,at,r,f,now);
      }
    }
    // Missile lock: brackets on the ship a missile would lock onto now.
    const me = this.net.predicted;
    if (me && me.missileCharges > 0 && !this.net.death && weaponIn(me, 1)!==1) {
      const ships = this.net.remoteRender().map((r) => [r.id, r.s] as [number, ShipState]);
      const lock = missileLock(this.net.myId, me, ships, TUNE);
      const structure=this.net.layout&&this.net.clan!==this.net.layout.clan?missileStructureLock(me,this.net.layout,this.net.siege?{...this.net.siege,turretHp:this.net.siege.turrets}:null,TUNE):undefined;
      const tgt = ships.find(([id]) => id === lock)?.[1]??structure;
      if (tgt && this.toScreen(tgt.x,tgt.y).visible) {
        const at = this.toScreen(tgt.x, tgt.y);
        const R = 34 * at.scale;
        const L = 10 * at.scale;
        g.lineStyle(2, 0xff5a3a, 0.9);
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          g.lineBetween(at.x + sx * R, at.y + sy * R, at.x + sx * (R - L), at.y + sy * R);
          g.lineBetween(at.x + sx * R, at.y + sy * R, at.x + sx * R, at.y + sy * (R - L));
        }
      }
    }
    // Missiles in flight: a lock crosshair on the target, seen by the pilot who fired and by the
    // pilot it is locked on (owner design); the target also gets a MISSILE LOCK warning.
    let lockedOnMe = false;
    for (const o of this.net.ordnance.values()) {
      if (o.kind === 1 || !o.target) continue;
      if (o.target === this.net.myId && me && !this.net.death) {
        lockedOnMe = true;
        const drawn = this.net.ownRender() ?? me, at = this.toScreen(drawn.x, drawn.y);
        this.drawCrosshair(g, at.x, at.y, 40 * at.scale * shipRadius(me.hullMax, TUNE, me.chassis) / TUNE.ship.radius, now);
      } else if (o.owner === this.net.myId) {
        const tgt = this.net.remoteRender().find((r) => r.id === o.target)?.s;
        if (!tgt) continue;
        const at = this.toScreen(tgt.x, tgt.y);
        if (at.visible) this.drawCrosshair(g, at.x, at.y, 40 * at.scale * shipRadius(tgt.hullMax, TUNE, tgt.chassis) / TUNE.ship.radius, now);
      }
    }
    this.lockedOnMe = lockedOnMe;

  }

  /** Local hull damage only (owner, 16 November 2026: a subtle red flash): fading red border bands,
   *  never a centre-screen overlay and never blocking input. */
  private drawHullBorder(w:number,h:number):void {
    const g=this.hullBorder;g.clear();
    const age=this.time.now-this.hullHitAt,ms=280;
    if(age<0 || age>=ms)return;
    const fade=(1-age/ms)**2;
    g.lineStyle(3,0xff6a5c,.22*fade);for(const x of [8,w-8])for(const y of [8,h-8]){const dx=x<w/2?1:-1,dy=y<h/2?1:-1;g.lineBetween(x,y,x+dx*28,y);g.lineBetween(x,y,x,y+dy*28);}
    for(let i=0;i<9;i++){const inset=i*5+2;
      g.lineStyle(5,0xff4a3d,.11*fade*(1-i/9)**2);g.strokeRect(inset,inset,w-inset*2,h-inset*2);}
  }

  private drawStatus(own: ShipState | null): void {
    const n = this.net;
    this.status.setVisible(false);
    this.coords.setVisible(false);
    const msg: Record<string, string> = {
      connecting: 'Connecting…',
      open: '',
      reconnecting: `Connection lost. Reconnecting… ${n.resumeSecondsLeft}s`,
      lost: `Your ship was lost while disconnected\n(${n.closeInfo ? closeReason(n.closeInfo.code, n.closeInfo.reason) : ''})\nTap or press R to drop in again`,
      full: 'Planet is full. Tap to go back',
      closed: n.closeInfo?.code === CLOSE.SUPERSEDED ? 'Your run continued in another tab.\nTap to go back' : n.closeInfo?.code === CLOSE.ARENA_OVER ? `MATCH OVER\n${n.arenaResult ?? ''}\nBack to the Arena lobby…` : n.closeInfo?.code === CLOSE.ARENA_TICKET ? 'No seat in this Arena match.\nTap to go back to the lobby' : n.closeInfo?.code === CLOSE.ROUND_OVER ? `ROUND OVER\n${n.closeInfo.reason}\nThe Warzone resets for ${TUNE.siege.cooldownSeconds} s. Tap to go back` : n.closeInfo?.code === CLOSE.WAR_RESETTING ? `The Warzone is resetting: it opens in ${n.closeInfo.reason} s.\nTap to go back` : n.closeInfo?.code === CLOSE.WAR_LOCKED ? 'A war is on in the Warzone.\nTry again when it ends. Tap to go back' : n.closeInfo?.code === CLOSE.NEED_CLAN ? 'Pick Crimson or Azure in the menu to fight here.\nTap to go back' : `Disconnected${n.closeInfo ? ` (${closeReason(n.closeInfo.code, n.closeInfo.reason)})` : ''}\nTap to go back`,
      destroyed: '',
      extracted: '',
    };
    if (!n.death && n.status !== 'destroyed' && !n.extracted && n.status !== 'extracted') {
      this.message.setAlign('center').setText(this.stuck ? this.stuckText() : n.status === 'open' && !own ? 'Dropping in…' : msg[n.status]);
      const {w,h}=logicalSize();
      drawConnectionBanner(this.overlay,this.message,w,h,n.status,intents.touch);
    }
    // Stalled link with the socket still open: say so, without stopping play (net/client.ts watch()).
    const weak = !!own && n.weakLink;
    this.linkText.setVisible(weak);
    if (weak) drawWeakLink(this.overlay, this.linkText, logicalSize().w, this.time.now);
    if (DEBUG && own) {
      this.coords.setText(`x ${own.x.toFixed(0)}  y ${own.y.toFixed(0)}  pending ${n.pendingCount}  corr ${n.lastCorrection.toFixed(1)}`);
    }
  }
}

const BOARD_CHIP_W = 224;
/** Board peek on our kill: how long it shows, and how long the old order holds before our row climbs. */
const BOARD_PEEK_MS = 4200;
const BOARD_PEEK_HOLD_MS = 450;
const BOARD_CHIP_H = 22;

interface BoardChip {
  /** Scene time until which the chip stays at its first place (the board peek shows the old order first). */
  holdUntil?: number;
  box: Phaser.GameObjects.Container;
  g: Phaser.GameObjects.Graphics;
  rankT: Phaser.GameObjects.Text;
  nameT: Phaser.GameObjects.Text;
  killsT: Phaser.GameObjects.Text;
  /** Player kills this life. */
  fragsT: Phaser.GameObjects.Text;
  levelT: Phaser.GameObjects.Text;
  /** Current (gliding) y; the chip eases toward its rank's slot. */
  y: number;
  kills: number;
  rank: number;
  poppedAt: number;
  climbedAt: number;
  width: number;
  mine?: boolean;
  lastGlow?: number;
  bounty?: boolean;
  nameKey?: string;
}

interface DrawnShip {
  /** Ship type and palette it was built for: a change (evolving, a new palette) rebuilds it. */
  readonly chassis: number;
  readonly palette: number;
  /** Wear bought cosmetics (sim/unlocks.ts). */
  setLook(look: Look): void;
  fire(side: number): void;
  shieldHit(angle: number): void;
  setTurrets?(count: number, angles: readonly number[], firedAt: readonly number[]): boolean;
  /** Side-coloured edge highlight (absent on the placeholder triangle). */
  setOutline?(colour: number | null): void;
  /** Rig parts a crash can still blow off; absent on the placeholder triangle. */
  crashCandidates?(): { id: string; x: number; y: number }[];
  /** Every part still on the rig, for the final burst. */
  remainingParts?(): { id: string; x: number; y: number }[];
  update(at: ShipPlacement, s: ShipState, timeMs: number, control?: FFDControl): void;
  destroy(): void;
}

/** The approved Human Nomad rig with its thruster exhaust. */
class RigShip implements DrawnShip {
  private view: ShipView;
  setTurrets(count: number, angles: readonly number[], firedAt: readonly number[]): boolean {
    return this.view.setTurrets(count, angles, firedAt);
  }

  constructor(scene: Phaser.Scene, mine: boolean, readonly chassis = 0, readonly palette = 0, profile?: ReturnType<typeof veyrProfile>) {
    this.view = new ShipView(scene, mine, chassis, palette, profile);
  }

  setLook(look: Look): void {
    const u = (id?: string) => (id ? unlockById(id) : undefined);
    this.view.setLook(u(look.tint)?.colour ?? null, u(look.flame)?.palette ?? null, u(look.shield)?.colour ?? null);
  }

  update(at: ShipPlacement, s: ShipState, timeMs: number, control?: FFDControl): void {
    // A dash counts as full throttle for the exhaust.
    this.view.update(at, s.heading, timeMs, s.speed, s.dashTime > 0, control ?? 'observed', topSpeed(s.hullMax, TUNE, s.chassis));
  }

  fire(side: number): void {
    this.view.fire(side);
  }

  shieldHit(angle: number): void {
    this.view.shieldHit(angle);
  }

  crashCandidates(): { id: string; x: number; y: number }[] {
    return this.view.crashCandidates();
  }

  setOutline(colour: number | null): void {
    this.view.setOutline(colour);
  }

  remainingParts(): { id: string; x: number; y: number }[] {
    return this.view.remainingParts();
  }

  destroy(): void {
    this.view.destroy();
  }
}

/** Coloured triangle used when the ship art is not available (placeholder-first). */
class PlaceholderShip implements DrawnShip {
  private g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, private mine: boolean, readonly chassis = 0, readonly palette = 0) {
    this.g = scene.add.graphics().setDepth(mine ? 20 : 10);
  }

  update(at: ShipPlacement, s: ShipState): void {
    const g = this.g;
    const size = clientTune.render.shipSize;
    g.clear();
    g.setVisible(at.visible).setAlpha(at.opacity??1).setDepth(at.warpForeground?899.2:this.mine?20:10);
    if (s.dashTime > 0) {
      g.fillStyle(0xffd27a, 0.85);
      g.fillTriangle(-size * 0.5, -size * 0.3, -size * 0.5, size * 0.3, -size * 1.4, 0);
    }
    const colour=this.mine?0x5fe3ff:0xff8a4a,b=at.brightness;
    g.fillStyle((Math.round((colour>>16)*b)<<16)|(Math.round(((colour>>8)&255)*b)<<8)|Math.round((colour&255)*b), 1);
    g.fillPoints(
      [
        new Phaser.Math.Vector2(size, 0),
        new Phaser.Math.Vector2(-size * 0.7, size * 0.65),
        new Phaser.Math.Vector2(-size * 0.4, 0),
        new Phaser.Math.Vector2(-size * 0.7, -size * 0.65),
      ],
      true,
    );
    g.setPosition(at.x, at.y).setRotation(s.heading).setScale(at.scale);
  }

  fire(): void {
    // The placeholder triangle has no guns to animate.
  }

  setLook(): void {
    // The placeholder triangle has no art to recolour.
  }

  shieldHit(): void {
    // No shield effect on the placeholder.
  }

  destroy(): void {
    this.g.destroy();
  }
}
