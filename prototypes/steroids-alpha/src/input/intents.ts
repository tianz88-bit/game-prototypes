// The only place that reads keys, the pointer or touches. Scenes read intents.
//   move       steer and throttle, in one of two schemes (both always available):
//                craft-relative   left/right rotates, up/down accelerates/brakes
//                direction marker the ship steers toward a direction; pushing further
//                                 accelerates harder; letting go eases back to cruising speed
//   primary    fire (held), also taps on menu buttons
//   secondary  dash (charges, then boosts straight ahead)
//   buy        shop purchases (one-tap buttons top left, or number keys)
//   pause      back
// PC (owner, 16 November 2026): the default scheme is mouse aim: the ship always steers toward the
// cursor (not while the cursor is over the ship or an on-screen button), the left button fires, the
// right button launches a missile, W accelerates, S brakes, and with neither held the ship eases back
// to cruise speed. A/D still turn while pressed. The keyboard-only scheme ('craft') is the
// alternative, chosen in the menu.
// Devices: keyboard is craft-relative (A/D or left/right rotate, W/S or up/down throttle,
// Shift or K dash (with S for a 180, A or D for 90 degrees), Space or J fire, Q missile, E mine, C quick chat, 1-5 buy turret/shield/guns/missile/mine). Touch: floating stick on the left half, in the scheme
// chosen with the on-screen STEER button (remembered per browser), plus fire and dash buttons.
// Gamepad (owner, 17 December 2026): standard mapping. In flight the layout picked in Settings >
// Controls (padLayouts.ts): Directional by default (the left stick points the ship), or Tank. RT
// fires, RB (or X) missile, A dash, B mine, Y warp, D-pad left/up/right pick level cards 1-3, VIEW
// pilots, MENU opens the in-flight menu, left stick click shows controls, right stick click quick chat.
// In menus and on the end-of-run screens a cursor snaps between the buttons with either stick or the
// D-pad (scenes list them with setFocus) and A clicks under it; B is back, MENU confirms, Y warps.
// Last input wins (owner, 17 December 2026): the device used last (keyboard and mouse, touch, or a
// gamepad) decides which controls work and which buttons and prompts the UI shows. Scenes that lay
// out once listen for onDeviceChange. Except a controller (owner, 19 December 2026): once it is used
// it keeps the controls until it is unplugged or Settings > Controls hands them back (useDeviceInput).
import { clientTune } from '../clientTune';
import { TUNE } from '../../sim/tune';
import { loadSave, writeSave } from '../save';
import { logicalSize, toLogical } from '../base';
import { PAD_NAMES, padFlight, padLayoutOf } from './padLayouts';
import { FocusRepeat, nearestFocus, stepFocus } from './padFocus';
import type { FocusBox } from './padFocus';
import type { PadLayout, PadNames } from './padLayouts';

export type SteerScheme = 'marker' | 'craft';
export type InputDevice = 'kbm' | 'touch' | 'pad';

function loadScheme(): SteerScheme {
  const saved = loadSave();
  const mobile = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  // Phones always steer with the direction marker (owner, 14 November 2026: the toggle is gone).
  if (mobile) return 'marker';
  return saved.steer === 'craft' ? 'craft' : 'marker';
}

export interface Zone {
  x: number;
  y: number;
  /** Half extents for a box, or equal for a circle-ish hit area. */
  hw: number;
  hh: number;
}

export interface Stick {
  /** When the finger went down (performance.now), so a fresh touch does not brake while it moves out. */
  at?: number;
  /** Where the finger went down, logical pixels. */
  ox: number;
  oy: number;
  /** Knob offset from the origin, clamped to the joystick radius. */
  dx: number;
  dy: number;
}

/** Standard-mapping gamepad button indices. */
const PAD = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, view: 8, menu: 9, l3: 10, r3: 11, up: 12, down: 13, left: 14, right: 15 } as const;
/** Keys that mean a person is at the keyboard (a gamepad on some browsers also sends odd key events). */
const isTypingKey = (k: string): boolean => k.length === 1 || ['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'shift', 'tab', 'escape', 'enter', 'backspace', 'control', 'alt'].includes(k);

type Press = 'primary' | 'secondary' | 'pause' | 'scheme' | 'copied' | 'copyFailed' | 'missile' | 'mine' | 'warp' | 'shop' | 'board' | 'mute' | 'chat' | 'say';

export class Intents {
  get helpHeld():boolean{return this.held.has('h')||(this.pad&&this.padHelp);}
  /** The device used last: it decides the controls and the prompts. */
  device: InputDevice = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'touch' : 'kbm';
  /** Touch controls and touch layout (a touch device until a mouse, keyboard or gamepad is used). */
  get touch(): boolean { return this.device === 'touch'; }
  /** A gamepad was used last. */
  get pad(): boolean { return this.device === 'pad'; }
  /**
   * A label for the device in use: the keyboard text, the gamepad text, or the touch text (blank by
   * default, since touch shows on-screen buttons instead of keys).
   */
  label(kbm: string, pad: string, touch = ''): string { return this.device === 'pad' ? pad : this.device === 'touch' ? touch : kbm; }
  private deviceListeners = new Set<() => void>();
  /** Called after the device changes; returns the unsubscribe. */
  onDeviceChange(fn: () => void): () => void { this.deviceListeners.add(fn); return () => this.deviceListeners.delete(fn); }
  private setDevice(d: InputDevice): void {
    const was = this.device;
    if (d === was) return;
    this.device = d;
    // Phones steer with the marker only; a keyboard brings back the player's saved scheme.
    if (d === 'touch') this.scheme = 'marker';
    else if (was === 'touch') this.scheme = loadSave().steer === 'craft' ? 'craft' : 'marker';
    // Nothing the old device was holding stays held.
    if (was === 'pad') this.releasePad();
    if (was === 'touch') { this.endStick(); this.firePointer = this.missilePointer = null; this.fireLatched = false; this.throttlePointers.clear(); }
    if (was === 'kbm') { this.mouseFire = null; this.mouseButtons = 0; }
    if (d === 'pad') this.cursor ??= this.mouse ? { ...this.mouse } : { x: logicalSize().w / 2, y: logicalSize().h / 2 };
    for (const fn of this.deviceListeners) fn();
  }
  /** Keyboard steering, -1 .. 1. */
  turn = 0;
  /** Keyboard throttle, -1 .. 1. */
  thrust = 0;
  /** Touch stick scheme. */
  scheme: SteerScheme = loadScheme();
  /** Active joystick, for drawing. */
  stick: Stick | null = null;
  /** Last tap or click, logical pixels (menu buttons read this). */
  taps: { x: number; y: number }[] = [];
  /** Hit areas for on-screen buttons, set by the flight scene. */
  /**
   * A canvas-drawn text box and the hidden input that takes its typing. Focus must happen inside the
   * tap event itself, or phones do not open their keyboard.
   */
  textBox: { zone: Zone; field: HTMLInputElement | HTMLTextAreaElement } | null = null;
  /**
   * A tap here copies text to the clipboard. Phones only allow the clipboard during a finger lift,
   * so the copy happens on pointerup (pressed and released inside the zone); the scene reads the
   * outcome as the 'copied' or 'copyFailed' press.
   */
  copyZone: { zone: Zone; text: string } | null = null;
  private copyPointer: number | null = null;
  throttleButtons:(Zone&{thrust:number})[]=[];
  private throttlePointers=new Map<number,number>();
  get heldThrottle():number{return Math.max(-1,Math.min(1,this.thrust+[...this.throttlePointers.values()].reduce((a,b)=>a+b,0)));}
  clearThrottle():void{this.throttleButtons=[];this.throttlePointers.clear();}
  dashButton: Zone | null = null;
  /** Missile and mine buttons (touch), shown once owned. */
  missileButton: Zone | null = null;
  /** Warp button (touch and mouse): starts warp mode after lockdown, or cancels it. */
  warpButton: Zone | null = null;
  mineButton: Zone | null = null;
  /** One-tap shop buttons (top left in flight); a tap queues that item. */
  shopZones: { item: number; zone: Zone }[] = [];
  /** Non-combat canvas controls/panels consume touches before the floating stick. */
  uiZones: Zone[] = [];
  private buys: number[] = [];

  /** Shop items asked for since the last call (item numbers, see SHOP_ITEMS). */
  consumeBuys(): number[] {
    return this.buys.splice(0);
  }

  fireButton: Zone | null = null;
  schemeButton: Zone | null = null;
  /** Mouse cursor, logical pixels (PC). */
  mouse: { x: number; y: number } | null = null;
  /** The left button is held to fire (mouse aim scheme). */
  private mouseFire: number | null = null;
  /** Mouse buttons held at the last event (to catch a right press while the left is held). */
  private mouseButtons = 0;
  /** Our ship's screen position, set by the flight scene each frame (mouse aim steers from it). */
  mouseOrigin: { x: number; y: number } | null = null;

  /** Mouse aim is steering right now: cursor known, away from the ship and off the buttons. */
  get mouseSteering(): boolean {
    if (this.device !== 'kbm' || this.scheme !== 'marker' || !this.mouse || !this.mouseOrigin) return false;
    const m = this.mouse, o = this.mouseOrigin;
    if (Math.hypot(m.x - o.x, m.y - o.y) < clientTune.mouse.deadZone) return false;
    return !this.overButton(m.x, m.y);
  }

  /** Over an on-screen button or panel (hovering to click one must not turn the ship). */
  private overButton(x: number, y: number): boolean {
    const hit = (z: Zone | null): boolean => !!z && Math.abs(x - z.x) <= z.hw && Math.abs(y - z.y) <= z.hh;
    return this.shopZones.some((z) => hit(z.zone)) || this.uiZones.some(hit) || hit(this.warpButton) || hit(this.missileButton) || hit(this.mineButton);
  }

  setScheme(s: SteerScheme): void {
    if (this.touch) return;
    this.scheme = s;
    writeSave({ steer: s });
  }

  private presses = new Set<Press>();
  private held = new Set<string>();
  private stickPointer: number | null = null;
  private firePointer: number | null = null;
  private missilePointer: number | null = null;

  get missileHeld(): boolean {
    return this.missilePointer !== null || this.held.has('q') || (this.pad && this.padMissile) || (this.device === 'kbm' && this.scheme === 'marker' && !!(this.mouseButtons & 2));
  }

  /** Fire is held (keyboard Space or J, or a finger on the fire button). */
  /** Phone FIRE button mode (owner, 6 December 2026): hold, toggle on/off, or auto-fire on a target. */
  fireMode: 'hold' | 'toggle' | 'auto' = loadSave().fireMode ?? 'hold';
  /** Toggle mode: firing until FIRE is tapped again. */
  fireLatched = false;
  /** Auto mode: the flight scene says whether aim help has something to shoot. */
  autoFireReady = false;
  setFireMode(mode: 'hold' | 'toggle' | 'auto'): void {
    this.fireMode = mode;
    this.fireLatched = false;
    writeSave({ fireMode: mode });
  }
  get fire(): boolean {
    const phone = this.touch && ((this.fireMode === 'toggle' && this.fireLatched) || (this.fireMode === 'auto' && this.autoFireReady));
    return phone || this.firePointer !== null || this.mouseFire !== null || this.held.has(' ') || this.held.has('j') || (this.pad && this.padFire);
  }

  attach(canvas: HTMLElement): void {
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => this.onDown(e));
    window.addEventListener('pointermove', (e) => this.onMove(e));
    window.addEventListener('pointerup', (e) => this.onUp(e));
    window.addEventListener('pointercancel', (e) => this.onUp(e));
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => {
      this.held.clear();this.throttlePointers.clear();
      this.refreshTurn();
      this.endStick();
      this.firePointer = null;
      this.mouseFire = null;
      this.missilePointer = null;
      this.mouseButtons = 0;
      this.releasePad();
    });
  }

  /** Let go of every held key (a text field took the keyboard, so its key-ups never reach onKey). */
  releaseKeys(): void {
    this.held.clear();
    this.refreshTurn();
  }

  // ---- Gamepad ----------------------------------------------------------------------------------
  /** Menus and end-of-run screens: the gamepad drives a cursor (set each frame by main/flight). */
  padMenu = true;
  /** The gamepad cursor, logical pixels (shown while padMenu). */
  cursor: { x: number; y: number } | null = null;
  /** Buttons the cursor snaps to on this screen, listed each frame by the scene (setFocus). */
  private focusBoxes: FocusBox[] = [];
  private focusAt = -Infinity;
  private focusRepeat = new FocusRepeat();
  /** The button the snapped cursor is on, for the cursor scene to outline. */
  focused: FocusBox | null = null;
  /**
   * The buttons on screen now, for the gamepad cursor to snap between. Call every frame while they
   * show (a list older than a few frames is dropped, so a scene that stops listing gets the free cursor).
   */
  setFocus(boxes: readonly (FocusBox | null | undefined | false)[]): void {
    const { w, h } = logicalSize();
    this.focusBoxes = boxes.filter((b): b is FocusBox => !!b && b.w > 0 && b.h > 0 && b.x >= 0 && b.y >= 0 && b.x <= w && b.y <= h);
    this.focusAt = performance.now();
  }
  /** performance.now() of the last A click, for the cursor's press flash. */
  cursorClickAt = -Infinity;
  private padFire = false;
  private padMissile = false;
  private padHelp = false;
  private padThrust = 0;
  private padTurn = 0;
  private padAim = NaN;
  /** Gamepad layout in flight (Settings > Controls), saved per browser. */
  padLayout: PadLayout = padLayoutOf(loadSave().padLayout);
  setPadLayout(layout: PadLayout): void {
    this.padLayout = layout;
    writeSave({ padLayout: layout });
  }
  /** Button names for the gamepad layout in use. */
  get padNames(): PadNames { return PAD_NAMES[this.padLayout]; }
  private padWas: boolean[] = [];
  private padAxisWas: boolean[] = [];
  private padIndex: number | null = null;
  private mouseTravel = 0;
  /** When the pad last had a fresh press or push (performance.now); main.ts tries to start sound then. */
  padPressAt = -Infinity;
  private mouseMovedAt = -Infinity;
  /** When the gamepad list first came back empty while the pad was in use (a Bluetooth drop). */
  private padLostAt: number | null = null;

  /**
   * Settings > Controls: hand the controls back from the controller to this device's own input (touch
   * on a phone, else keyboard and mouse). Pressing the controller again takes them back.
   */
  useDeviceInput(): void {
    if (!this.pad) return;
    this.setDevice(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'touch' : 'kbm');
  }

  private releasePad(): void {
    this.padFire = this.padMissile = this.padHelp = false;
    this.padThrust = this.padTurn = 0;
    this.padAim = NaN;
  }

  /** Read the gamepads once per frame (main.ts, before the scenes update). dt in ms. */
  pollPads(dt: number): void {
    const list = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    const pads = [...list].filter((p): p is Gamepad => !!p && p.connected);
    if (!pads.length) {
      this.padIndex = null;
      this.padWas = [];
      this.padAxisWas = [];
      if (!this.pad) return;
      // The browser can lose a wireless pad for a moment. Let go of what it held, so the ship does not
      // run away, but stay in pad mode a little while it reconnects (owner, 19 December 2026).
      this.releasePad();
      const now = performance.now();
      this.padLostAt ??= now;
      // Unplugged for good: fall back to what this device has, so no gamepad prompts stay on screen.
      if (now - this.padLostAt >= clientTune.pad.padLostMs) { this.padLostAt = null; this.setDevice(typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'touch' : 'kbm'); }
      return;
    }
    this.padLostAt = null;
    const t = clientTune.pad;
    const on = (p: Gamepad, i: number): boolean => { const b = p.buttons[i]; return !!b && (b.pressed || b.value > t.triggerThreshold); };
    const awake = (p: Gamepad): boolean => p.buttons.some((_, i) => on(p, i)) || p.axes.some((a) => Math.abs(a) > t.switchAxis);
    // The pad in use: the last one touched; another pad takes over when it is the only one awake.
    let pad = pads.find((p) => p.index === this.padIndex) ?? null;
    if (!pad || !awake(pad)) {
      const other = pads.find((p) => p !== pad && awake(p));
      if (other) { pad = other; this.padIndex = other.index; this.padWas = []; this.padAxisWas = []; }
    }
    pad ??= pads[0];
    this.padIndex = pad.index;
    const now = pad.buttons.map((_, i) => on(pad!, i));
    const was = this.padWas;
    const edge = (i: number): boolean => !!now[i] && !was[i];
    const axisNow = pad.axes.map((a) => Math.abs(a) > t.switchAxis);
    // Only a fresh press or a fresh push counts as picking up the gamepad (a resting stick that drifts,
    // or a trigger left half down, does not keep pulling the game away from the mouse).
    const fresh = now.some((b, i) => b && !this.padWas[i]) || axisNow.some((a, i) => a && !this.padAxisWas[i]);
    this.padWas = now;
    this.padAxisWas = axisNow;
    if (fresh) this.padPressAt = performance.now();
    const picked = fresh && !this.pad;
    if (fresh) this.setDevice('pad');
    if (!this.pad) return;

    const stick = (ix: number, iy: number): { x: number; y: number; m: number } => {
      const x = pad!.axes[ix] ?? 0, y = pad!.axes[iy] ?? 0, m = Math.min(1, Math.hypot(x, y));
      if (m < t.deadZone) return { x: 0, y: 0, m: 0 };
      const k = (m - t.deadZone) / (1 - t.deadZone) / m;
      return { x: x * k, y: y * k, m: m * k };
    };
    const left = stick(0, 1), right = stick(2, 3);
    const help = !!now[PAD.l3];

    if (this.padMenu) {
      this.releasePad();
      this.padHelp = help;
      const { w, h } = logicalSize();
      const c = (this.cursor ??= { x: w / 2, y: h / 2 });
      const s = left.m >= right.m ? left : right;
      let dx = (now[PAD.right] ? 1 : 0) - (now[PAD.left] ? 1 : 0), dy = (now[PAD.down] ? 1 : 0) - (now[PAD.up] ? 1 : 0);
      const boxes = performance.now() - this.focusAt < 250 ? this.focusBoxes : [];
      if (boxes.length) {
        // Snap (owner, 17 December 2026): the cursor sits on a button and steps to the next one.
        if (dx && dy) dy = 0;
        if (!dx && !dy && s.m > 0.5) { if (Math.abs(s.x) > Math.abs(s.y)) dx = Math.sign(s.x); else dy = Math.sign(s.y); }
        let i = nearestFocus(boxes, c.x, c.y);
        if (this.focusRepeat.tick(dx, dy, performance.now())) { const j = stepFocus(boxes, i, dx, dy); if (j >= 0) i = j; }
        c.x = boxes[i].x;
        c.y = boxes[i].y;
        this.focused = boxes[i];
      } else {
        // A screen that lists no buttons keeps the free cursor.
        this.focusRepeat.reset();
        this.focused = null;
        const speed = t.cursorSpeed * Math.pow(s.m, t.cursorCurve) * dt / 1000;
        if (s.m > 0) { c.x += (s.x / s.m) * speed; c.y += (s.y / s.m) * speed; }
        c.x += dx * t.dpadCursorSpeed * dt / 1000;
        c.y += dy * t.dpadCursorSpeed * dt / 1000;
      }
      c.x = Math.max(0, Math.min(w, c.x));
      c.y = Math.max(0, Math.min(h, c.y));
      // Hover effects read the mouse position.
      this.mouse = { ...c };
      // The press that picks up the gamepad only shows the cursor: it must not click whatever the mouse
      // was last left over.
      if (picked) return;
      if (edge(PAD.a)) this.click(c.x, c.y);
      if (edge(PAD.b)) this.presses.add('pause');
      if (edge(PAD.menu)) this.presses.add('primary');
      if (edge(PAD.y)) this.presses.add('warp');
      if (edge(PAD.view)) this.presses.add('board');
      return;
    }

    // Flight: the chosen layout (padLayouts.ts; owner, 19 December 2026: Directional by default, or Tank).
    const val = (i: number): number => pad!.buttons[i]?.value ?? 0;
    const fly = padFlight(this.padLayout, { lx: pad.axes[0] ?? 0, ly: pad.axes[1] ?? 0, rx: pad.axes[2] ?? 0, ry: pad.axes[3] ?? 0, lt: Math.max(val(PAD.lt), now[PAD.lt] ? 1 : 0), rt: Math.max(val(PAD.rt), now[PAD.rt] ? 1 : 0), lb: !!now[PAD.lb], rb: !!now[PAD.rb], x: !!now[PAD.x] }, t.deadZone, t.triggerThreshold);
    this.padTurn = fly.turn;
    this.padAim = fly.aim;
    this.padThrust = fly.thrust;
    this.padFire = fly.fire;
    const missileWas = this.padMissile;
    this.padMissile = fly.missile;
    this.padHelp = help;
    if (fly.missile && !missileWas) this.presses.add('missile');
    if (edge(PAD.a)) this.presses.add('secondary');
    if (edge(PAD.b)) this.presses.add('mine');
    if (edge(PAD.y)) this.presses.add('warp');
    if (edge(PAD.menu)) this.presses.add('pause');
    if (edge(PAD.view)) this.presses.add('board');
    if (edge(PAD.r3)) this.presses.add('chat');
    if (edge(PAD.left)) this.buys.push(0);
    if (edge(PAD.up)) this.buys.push(1);
    if (edge(PAD.right)) this.buys.push(2);
  }

  /** A gamepad A press in a menu: a tap where the cursor is. */
  private click(x: number, y: number): void {
    this.cursorClickAt = performance.now();
    const hit = (z: Zone | null): boolean => !!z && Math.abs(x - z.x) <= z.hw && Math.abs(y - z.y) <= z.hh;
    // The name field and the copy-link box answer the pointer themselves, so A does their part here.
    if (this.textBox) {
      if (hit(this.textBox.zone)) this.textBox.field.focus();
      else this.textBox.field.blur();
    }
    const c = this.copyZone;
    if (c && hit(c.zone)) copyText(c.text).then((ok) => this.presses.add(ok ? 'copied' : 'copyFailed'));
    this.taps.push({ x, y });
  }

  /** True once per press since the last call. */
  consume(p: Press): boolean {
    const had = this.presses.has(p);
    this.presses.delete(p);
    return had;
  }

  drainTaps(): { x: number; y: number }[] {
    const out = this.taps;
    this.taps = [];
    return out;
  }

  private onKey(e: KeyboardEvent, down: boolean): void {
    // Typing into the pilot-name field or the feedback box is text, not flying.
    if (e.target instanceof HTMLInputElement || (typeof HTMLTextAreaElement !== 'undefined' && e.target instanceof HTMLTextAreaElement)) return;
    const k = e.key.toLowerCase();
    // A controller in use keeps the controls (owner, 19 December 2026): stray keys do nothing, and only
    // unplugging it or Settings > Controls hands them back.
    if (this.pad) {
      if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', ' ', 'tab'].includes(k)) e.preventDefault();
      // A key let go still counts, so one held before the pad took over is not stuck down afterwards.
      if (!down) { this.held.delete(k); this.refreshTurn(); }
      return;
    }
    if (down && isTypingKey(k)) this.setDevice('kbm');
    if (down && !this.held.has(k)) {
      if (k === ' ' || k === 'j') this.presses.add('primary');
      if (k === 'escape') this.presses.add('pause');
      if (k === 'shift' || k === 'k') this.presses.add('secondary');
      if (k >= '1' && k <= '3' && k.length === 1) this.buys.push(Number(k) - 1); // level card 1-3
      if (k === 'q') this.presses.add('missile');
      if (k === 'e') this.presses.add('mine');
      if (k === 'r') this.presses.add('warp');
      if (k === 'b') this.presses.add('shop');
      if (k === 'tab') this.presses.add('board');
      if (k === 'm') this.presses.add('mute');
      if (k === 'c') this.presses.add('chat'); // quick chat panel
      if (k === 'enter') this.presses.add('say'); // chat panel with the typing box focused
    }
    if (down) this.held.add(k);
    else this.held.delete(k);
    if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's', ' ', 'tab'].includes(k)) e.preventDefault();
    this.refreshTurn();
  }

  private refreshTurn(): void {
    const left = this.held.has('arrowleft') || this.held.has('a');
    const right = this.held.has('arrowright') || this.held.has('d');
    this.turn = (right ? 1 : 0) - (left ? 1 : 0);
    const up = this.held.has('arrowup') || this.held.has('w');
    const down = this.held.has('arrowdown') || this.held.has('s');
    this.thrust = (up ? 1 : 0) - (down ? 1 : 0);
  }

  toggleScheme(): void {
    if (this.touch) return; // phones are marker only
    this.scheme = this.scheme === 'marker' ? 'craft' : 'marker';
    writeSave(this.touch ? { mobileSteer: this.scheme } : { steer: this.scheme });
  }

  /** The move intent for one step, from whichever device is active. speed is the ship's current speed. */
  /** floor: the lowest speed allowed here (0 over one's own landing pad: hold Slower to land). */
  flight(_speed: number, _floor = TUNE.ship.minSpeed): { turn: number; aim: number; thrust: number } {
    // Gamepad: the stick points the ship (as the mouse does), RB/LB faster/brake, else cruise.
    if (this.pad) return { turn: this.padTurn, aim: this.padAim, thrust: this.padThrust };
    const st = this.stick;
    // Mouse aim (PC): steer toward the cursor; W/S throttle; neither eases back to cruise speed.
    if (!st && this.device === 'kbm' && this.scheme === 'marker') {
      const rest = this.heldThrottle;
      if (this.turn === 0 && this.mouseSteering) {
        const m = this.mouse!, o = this.mouseOrigin!;
        return { turn: 0, aim: Math.atan2(m.y - o.y, m.x - o.x), thrust: rest };
      }
      return { turn: this.turn, aim: NaN, thrust: rest };
    }
    if (!st) {
      // No finger on the stick counts as the stick at rest: in marker mode the ship eases back to
      // cruise speed. Keyboard throttle, when pressed, still wins.
      const rest = this.heldThrottle;
      return { turn: this.turn, aim: NaN, thrust: rest };
    }
    const r = clientTune.touch.joystickRadius;
    const dead = clientTune.touch.deadZone;
    const nx = st.dx / r;
    const ny = st.dy / r;
    if (this.scheme === 'craft') {
      const axis = (v: number): number => (Math.abs(v) < dead ? 0 : (Math.sign(v) * (Math.abs(v) - dead)) / (1 - dead));
      return { turn: axis(nx), aim: NaN, thrust: this.heldThrottle||axis(-ny) };
    }
    // Direction marker (owner, 21 November 2026): the stick aims. A half push brakes to minimum speed
    // (down to the pad to dock), a fuller push holds cruise speed, and no finger is cruise too. Max
    // speed is the held button beside Dash (heldThrottle). A fresh touch gets touchStartGraceMs to
    // move out before the brake zone counts.
    const mag = Math.min(1, Math.hypot(nx, ny));
    const t = clientTune.touch, aim = mag < dead ? NaN : Math.atan2(ny, nx);
    const settling = performance.now() - (st.at ?? -Infinity) < t.touchStartGraceMs;
    const thrust = mag < t.markerBrakeBelow && !settling ? -1 : 0;
    return { turn: 0, aim, thrust: this.heldThrottle || thrust };
  }

  private onDown(e: PointerEvent): void {
    // With a controller in use, a click or tap still presses menu buttons (so Settings can hand the
    // controls back), but it does not take over or fly the ship.
    if (!this.pad) {
      if (e.pointerType === 'touch') this.setDevice('touch');
      else if (e.pointerType === 'mouse') this.setDevice('kbm');
    }
    const { x, y } = toLogical(e.clientX, e.clientY);
    this.taps.push({ x, y });
    const hit = (z: Zone | null): boolean => !!z && Math.abs(x - z.x) <= z.hw && Math.abs(y - z.y) <= z.hh;
    if (hit(this.copyZone?.zone ?? null)) this.copyPointer = e.pointerId;
    // The text field sits over its box and takes its own taps; a tap anywhere else closes the keyboard.
    if (this.textBox && !hit(this.textBox.zone)) this.textBox.field.blur();
    if (this.pad) return;
    for (const s of this.shopZones) {
      if (hit(s.zone)) {
        this.buys.push(s.item);
        return;
      }
    }
    const throttle=this.throttleButtons.find(hit);if(throttle){this.throttlePointers.set(e.pointerId,throttle.thrust);return;}
    if (this.uiZones.some(hit)) return;
    if (hit(this.warpButton)) {
      this.presses.add('warp');
      return;
    }
    if (hit(this.missileButton)) {
      this.missilePointer = e.pointerId;
      this.presses.add('missile');
      return;
    }
    if (hit(this.mineButton)) {
      this.presses.add('mine');
      return;
    }
    if (hit(this.dashButton)) {
      this.presses.add('secondary');
      return;
    }
    if (hit(this.fireButton)) {
      if (this.fireMode === 'toggle') this.fireLatched = !this.fireLatched;
      else this.firePointer = e.pointerId;
      return;
    }
    if (hit(this.schemeButton)) {
      this.presses.add('scheme');
      return;
    }
    if (this.device === 'kbm' && e.pointerType === 'mouse' && this.scheme === 'marker') {
      this.mouse = { x, y };
      if (e.button === 0) this.mouseFire = e.pointerId;
      if (e.button === 2) this.presses.add('missile');
      this.mouseButtons = e.buttons;
      return;
    }
    if (this.touch && x < logicalSize().w / 2 && this.stickPointer === null) {
      this.stickPointer = e.pointerId;
      this.stick = { ox: x, oy: y, dx: 0, dy: 0, at: performance.now() };
    }
  }

  private onMove(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && this.device !== 'kbm') {
      // A nudged desk or a resting hand is not picking up the mouse: it must travel a little in one go,
      // not a pixel at a time over minutes, and never while the pad is being held (owner, 19 December
      // 2026: the controls fought each other and a held stick went dead).
      const t = clientTune.pad, at = performance.now();
      // A controller in use keeps the controls: the mouse neither takes over nor moves the cursor.
      if (this.pad) { this.mouseTravel = 0; return; }
      if (at - this.mouseMovedAt > t.mouseSwitchWindowMs) this.mouseTravel = 0;
      this.mouseMovedAt = at;
      this.mouseTravel += Math.hypot(e.movementX || 0, e.movementY || 0);
      if (this.mouseTravel < t.mouseSwitchPx) return;
      this.setDevice('kbm');
    }
    if (e.pointerType === 'mouse') this.mouseTravel = 0;
    if (e.pointerType === 'mouse') {
      this.mouse = toLogical(e.clientX, e.clientY);
      // Chorded presses arrive as moves: a right press while firing, or the left let go first.
      if (this.device === 'kbm' && this.scheme === 'marker') {
        if (e.buttons & 2 && !(this.mouseButtons & 2) && !this.overButton(this.mouse.x, this.mouse.y)) this.presses.add('missile');
        if (!(e.buttons & 1)) this.mouseFire = null;
      }
      this.mouseButtons = e.buttons;
    }
    if (e.pointerId !== this.stickPointer || !this.stick) return;
    const r = clientTune.touch.joystickRadius;
    const p = toLogical(e.clientX, e.clientY);
    let dx = p.x - this.stick.ox;
    let dy = p.y - this.stick.oy;
    const len = Math.hypot(dx, dy);
    if (len > r) {
      dx = (dx / len) * r;
      dy = (dy / len) * r;
    }
    this.stick.dx = dx;
    this.stick.dy = dy;
  }

  private onUp(e: PointerEvent): void {
    if (e.pointerId === this.missilePointer) this.missilePointer = null;
    this.throttlePointers.delete(e.pointerId);
    if (e.pointerId === this.copyPointer) {
      this.copyPointer = null;
      const c = this.copyZone;
      const p = toLogical(e.clientX, e.clientY);
      if (c && Math.abs(p.x - c.zone.x) <= c.zone.hw && Math.abs(p.y - c.zone.y) <= c.zone.hh) {
        copyText(c.text).then((ok) => this.presses.add(ok ? 'copied' : 'copyFailed'));
      }
    }
    if (e.pointerId === this.stickPointer) this.endStick();
    if (e.pointerId === this.firePointer) this.firePointer = null;
    if (e.pointerType === 'mouse') {
      this.mouseButtons = e.buttons;
      if (!(e.buttons & 1)) this.mouseFire = null;
    }
  }

  /** A fold or resize invalidates touch origins and hit zones from the previous viewport. */
  resetViewport(): void {
    this.endStick();
    this.firePointer = this.missilePointer = this.copyPointer = this.mouseFire = null;
    this.mouseButtons = 0;
    this.presses.clear();
    this.mouse = null;
    if (this.cursor) { const { w, h } = logicalSize(); this.cursor = { x: Math.min(this.cursor.x, w), y: Math.min(this.cursor.y, h) }; }
    this.taps = [];
    this.buys = [];
    this.uiZones = [];
    this.shopZones = [];
    this.warpButton = this.fireButton = this.missileButton = this.mineButton = this.dashButton = this.schemeButton = null;
    this.clearThrottle();
  }

  private endStick(): void {
    this.stickPointer = null;
    this.stick = null;
  }
}

/**
 * Copy text: the async clipboard API where allowed, else the older copy command (which still works in
 * embedded frames such as itch's that do not grant clipboard permission). Must run inside a user gesture.
 */
function copyText(text: string): Promise<boolean> {
  const legacy = (): boolean => {
    const area = document.createElement('textarea');
    area.value = text;
    area.readOnly = true; // no on-screen keyboard
    area.style.cssText = 'position:fixed;left:-1000px;top:0;opacity:0;font-size:16px;';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    area.remove();
    return ok;
  };
  // Try the old way first while the gesture is certainly still active, then the async API.
  if (legacy()) return Promise.resolve(true);
  if (!navigator.clipboard?.writeText) return Promise.resolve(false);
  return navigator.clipboard.writeText(text).then(
    () => true,
    () => false,
  );
}

export const intents = new Intents();
