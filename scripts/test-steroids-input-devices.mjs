// Steroids-Alpha input devices: gamepad support and "last input wins" switching (owner, 17 December
// 2026). Runs the real intent layer (src/input/intents.ts) in Node with a fake window, fake pointer
// and key events and a scripted gamepad, so it needs no browser or controller.
//   node scripts/test-steroids-input-devices.mjs
import assert from 'node:assert/strict';
import { build } from 'esbuild';

// Browser stand-ins, set before the module loads (it reads matchMedia and the save at import).
const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
store.set('steroids-alpha:save:v1', JSON.stringify({ steer: 'craft' }));
const win = new EventTarget();
Object.assign(win, { innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1 });
globalThis.window = win;
globalThis.location = { search: '', hostname: 'localhost', href: 'http://localhost/' };
globalThis.HTMLInputElement = class HTMLInputElement {};
let copiedText = null;
const area = () => ({ style: {}, select() {}, setSelectionRange() {}, remove() {}, set value(v) { copiedText = v; } });
globalThis.document = { activeElement: null, createElement: area, body: { appendChild() {} }, execCommand: () => true };
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
let pads = [];
// A clock the test moves: each poll advances it by its dt.
let clock = 1e6;
performance.now = () => clock;
const later = (ms) => { clock += ms; };
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => pads }, configurable: true });

const r = await build({ stdin: { contents: "export { intents } from './prototypes/steroids-alpha/src/input/intents';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false });
const { intents } = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));

const canvas = new EventTarget();
intents.attach(canvas);
const fire = (target, type, props) => target.dispatchEvent(Object.assign(new Event(type), props));
const pointer = (type, props) => fire(type === 'pointerdown' ? canvas : win, type, { pointerId: 1, clientX: 900, clientY: 300, button: 0, buttons: 0, movementX: 0, movementY: 0, ...props });
const key = (k, down = true) => fire(win, down ? 'keydown' : 'keyup', { key: k, preventDefault() {} });

/** A standard-mapping pad: pressed button indices, analog values by index, and axes. */
const pad = (pressed = [], axes = [0, 0, 0, 0], values = {}) => ({
  index: 0, connected: true, mapping: 'standard', axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: values[i] ?? (pressed.includes(i) ? 1 : 0) })),
});
const poll = (state, dt = 16) => { clock += dt; pads = state ? [state] : []; intents.pollPads(dt); };
let changes = 0;
intents.onDeviceChange(() => changes++);

// Desktop start: keyboard and mouse, the player's saved steering scheme.
assert.equal(intents.device, 'kbm');
assert.equal(intents.scheme, 'craft');
assert.equal(intents.label('Q', 'LT'), 'Q');
store.set('steroids-alpha:save:v1', JSON.stringify({ steer: 'marker' }));
intents.scheme = 'marker';

// Nothing plugged in, or a pad that has not been touched, changes nothing.
poll(null);
poll(pad());
assert.equal(intents.device, 'kbm', 'an idle pad does not take over');
assert.equal(changes, 0);

// Menu: the first press picks up the gamepad, the cursor moves with the stick and A clicks under it.
intents.padMenu = true;
poll(pad([0]));
assert.equal(intents.device, 'pad');
assert.equal(changes, 1, 'listeners hear the switch');
assert.equal(intents.label('Q', 'LT'), 'LT');
assert.equal(intents.touch, false, 'a gamepad uses the non-touch layout');
assert.equal(intents.drainTaps().length, 0, 'the press that picks up the pad does not click');
poll(pad());
poll(pad([0]));
assert.equal(intents.drainTaps().length, 1, 'A clicks at the cursor');
poll(pad([0]));
assert.equal(intents.drainTaps().length, 0, 'holding A clicks once');
// A on the name field focuses it, A elsewhere closes it, and A on the copy box copies the link.
let focused = 0, blurred = 0;
const cx = intents.cursor.x, cy = intents.cursor.y;
intents.textBox = { zone: { x: cx, y: cy, hw: 40, hh: 20 }, field: { focus: () => focused++, blur: () => blurred++ } };
poll(pad()); poll(pad([0]));
assert.equal(focused, 1, 'A on the name box opens it');
intents.textBox.zone.x += 500;
poll(pad()); poll(pad([0]));
assert.equal(blurred, 1, 'A elsewhere closes the name box');
intents.textBox = null;
intents.copyZone = { zone: { x: cx, y: cy, hw: 40, hh: 20 }, text: 'https://example.test/link' };
poll(pad()); poll(pad([0]));
await Promise.resolve();
assert.equal(copiedText, 'https://example.test/link', 'A on the copy box copies');
assert.equal(intents.consume('copied'), true, 'the menu hears the copy');
intents.copyZone = null;
intents.drainTaps();
poll(pad());
const before = { ...intents.cursor };
for (let i = 0; i < 30; i++) poll(pad([], [1, 0, 0, 0]));
assert(intents.cursor.x > before.x + 100 && Math.abs(intents.cursor.y - before.y) < 1, 'full stick moves the cursor right');
for (let i = 0; i < 200; i++) poll(pad([], [1, 0, 0, 0]));
assert.equal(intents.cursor.x, 1280, 'the cursor stays on screen');
poll(pad([], [0.15, 0.1, 0, 0]));
const rest = { ...intents.cursor };
for (let i = 0; i < 10; i++) poll(pad([], [0.15, 0.1, 0, 0]));
assert.deepEqual(intents.cursor, rest, 'stick drift inside the dead zone does not move the cursor');
for (let i = 0; i < 10; i++) poll(pad([12]));
assert(intents.cursor.y < rest.y, 'the D-pad moves the cursor too');
assert.deepEqual(intents.mouse, intents.cursor, 'hover effects follow the cursor');
poll(pad([1])); assert(intents.consume('pause'), 'B is back');
poll(pad([9])); assert(intents.consume('primary'), 'MENU confirms');
poll(pad([3])); assert(intents.consume('warp'), 'Y warps');
poll(pad());
assert.equal(intents.fire, false, 'nothing fires in a menu');

// Snap (owner, 17 December 2026): with buttons listed, the cursor sits on one and steps between them.
const boxes = [{ x: 200, y: 200, w: 120, h: 44 }, { x: 400, y: 200, w: 120, h: 44 }, { x: 200, y: 300, w: 120, h: 44 }];
intents.setFocus(boxes); poll(pad());
assert.deepEqual([intents.cursor.x, intents.cursor.y], [400, 200], 'listed buttons: the cursor snaps to the nearest');
intents.setFocus(boxes); poll(pad([14]));
assert.deepEqual([intents.cursor.x, intents.cursor.y], [200, 200], 'D-pad left steps to the button beside it');
intents.setFocus(boxes); poll(pad([14]));
assert.deepEqual([intents.cursor.x, intents.cursor.y], [200, 200], 'held, it waits before repeating');
intents.setFocus(boxes); poll(pad());
intents.setFocus(boxes); poll(pad([], [0, 1, 0, 0]));
assert.deepEqual([intents.cursor.x, intents.cursor.y], [200, 300], 'the stick steps down');
assert.deepEqual(intents.focused, boxes[2], 'the cursor scene outlines the button');
intents.setFocus(boxes); poll(pad([], [1, 0, 0, 0]));
intents.setFocus(boxes); poll(pad([0]));
assert.equal(intents.drainTaps().length, 1, 'A presses the snapped button');
intents.setFocus([]); poll(pad());

// Flight, Tank layout by default (owner, 17 December 2026): left stick steers and sets the speed,
// RT fires, RB fires missiles, so the right hand only shoots.
intents.padMenu = false;
assert.equal(intents.padLayout, 'tank');
poll(pad([], [0, -1, 0, 0]));
let move = intents.flight(300);
assert.equal(move.turn, 0);
assert(Number.isNaN(move.aim), 'tank never aims');
assert.equal(move.thrust, 1, 'stick up speeds up');
poll(pad([], [0, 1, 0, 0])); assert.equal(intents.flight(300).thrust, -1, 'stick down brakes');
poll(pad([], [-1, 0, 0, 0])); assert.equal(intents.flight(300).turn, -1, 'stick left turns left');
poll(pad([], [0, 0, 0, 0])); move = intents.flight(300);
assert.equal(move.turn, 0); assert.equal(move.thrust, 0, 'released: cruise straight on');
poll(pad([5])); assert(intents.consume('missile'), 'RB missile');
poll(pad());
// Racing: LT speeds up (analog), LB brakes.
intents.setPadLayout('racing');
poll(pad([], [0, 0, 0, 0], { 6: 1 })); assert.equal(intents.flight(300).thrust, 1, 'racing: LT speeds up');
poll(pad([4])); assert.equal(intents.flight(300).thrust, -1, 'racing: LB brakes');
poll(pad([], [1, 0, 0, 0])); assert.equal(intents.flight(300).turn, 1, 'racing: left stick steers');
// Twin-stick: the ship points where the stick points; the right stick aims; LT boosts.
intents.setPadLayout('twin');
poll(pad([], [0, -1, 0, 0]));
move = intents.flight(300);
assert(Math.abs(move.aim - -Math.PI / 2) < 1e-6, 'twin: stick up aims up the screen');
assert.equal(move.thrust, 0, 'twin: no trigger, cruise');
poll(pad([], [0, 0, 0, 0]));
assert(Number.isNaN(intents.flight(300).aim), 'a released stick holds the heading');
poll(pad([], [0.3, 0, 0, 1]));
assert(Math.abs(intents.flight(300).aim - Math.PI / 2) < 1e-6, 'twin: the right stick aims');
poll(pad([], [0, 0, 0, 0], { 6: 1 })); assert.equal(intents.flight(300).thrust, 1, 'twin: LT boosts');
poll(pad([4])); assert.equal(intents.flight(300).thrust, -1, 'twin: LB brakes');
assert.equal(JSON.parse(store.get('steroids-alpha:save:v1')).padLayout, 'twin', 'the layout is saved');
intents.setPadLayout('tank');
poll(pad([], [0, 0, 0, 0], { 7: 0.2 })); assert.equal(intents.fire, false, 'a light trigger touch does not fire');
poll(pad([7])); assert.equal(intents.fire, true, 'RT fires');
poll(pad([0])); assert(intents.consume('secondary'), 'A dashes');
poll(pad([0])); assert(!intents.consume('secondary'), 'a held button presses once');
poll(pad([1])); assert(intents.consume('mine'), 'B mines');
poll(pad([6])); assert(intents.consume('missile') && intents.missileHeld, 'tank: LT missile too'); poll(pad());
poll(pad([2])); assert(intents.consume('missile'), 'X missile');
poll(pad([3])); assert(intents.consume('warp'), 'Y warps');
poll(pad([9])); assert(intents.consume('pause'), 'MENU is back');
poll(pad([8])); assert(intents.consume('board'), 'VIEW shows pilots');
poll(pad([10])); assert(intents.helpHeld, 'left stick click shows the controls');
poll(pad()); poll(pad([14])); poll(pad()); poll(pad([12])); poll(pad()); poll(pad([15])); poll(pad());
assert.deepEqual(intents.consumeBuys(), [0, 1, 2], 'D-pad left, up, right pick level cards 1-3');
poll(pad([7], [0, -1, 0, 0]));
assert.equal(intents.fire, true);

// Mouse: a nudge does not take over, and nothing does while the pad is held (owner, 19 December 2026:
// the controls fought each other and a held stick went dead).
pointer('pointermove', { pointerType: 'mouse', movementX: 3, movementY: 2 });
assert.equal(intents.device, 'pad', 'a nudged mouse does not take over');
pointer('pointermove', { pointerType: 'mouse', movementX: 15, movementY: 0 });
assert.equal(intents.device, 'pad', 'a moved mouse does not take over while the pad is held');
poll(pad([7], [0, -1, 0, 0]));
assert.equal(intents.fire, true, 'the held trigger still fires');
// Let go, then a slow drift of a pixel at a time over minutes does not add up to a switch.
poll(pad());
later(2000);
for (let i = 0; i < 40; i++) { later(1000); pointer('pointermove', { pointerType: 'mouse', movementX: 1, movementY: 0 }); }
assert.equal(intents.device, 'pad', 'a slow mouse drift does not take over');
// Real movement in one go, with the pad at rest, does, and the pad lets go of everything.
pointer('pointermove', { pointerType: 'mouse', movementX: 15, movementY: 0 });
assert.equal(intents.device, 'kbm', 'a moved mouse takes over from a resting pad');
assert.equal(intents.fire, false);
// A pad at rest does not pull back; a fresh push does.
for (let i = 0; i < 5; i++) poll(pad());
assert.equal(intents.device, 'kbm', 'a pad at rest does not take back over');
poll(pad([7], [0, -1, 0, 0]));
assert.equal(intents.device, 'pad', 'a fresh push takes over again');
poll(pad());

// A key switches back too; typing into the name field does not.
key('w');
assert.equal(intents.device, 'kbm');
poll(pad([0]));
assert.equal(intents.device, 'pad');
// The event is dispatched on the window, so make the window read as the name field for this one key.
Object.defineProperty(globalThis.HTMLInputElement, Symbol.hasInstance, { value: (o) => o === win, configurable: true });
key('a');
Object.defineProperty(globalThis.HTMLInputElement, Symbol.hasInstance, { value: () => false, configurable: true });
assert.equal(intents.device, 'pad', 'typing a name is not picking up the keyboard');
key('Unidentified');
assert.equal(intents.device, 'pad', 'stray gamepad key events do not switch');
key('w', false);

// Touch: a finger takes over, the touch layout and marker steering come back; a mouse click leaves it.
pointer('pointerdown', { pointerType: 'touch', clientX: 200, clientY: 400 });
assert.equal(intents.device, 'touch');
assert.equal(intents.touch, true);
assert.equal(intents.scheme, 'marker');
assert.equal(intents.label('Q', 'LT'), '', 'touch shows buttons, not keys');
pointer('pointerup', { pointerType: 'touch' });
store.set('steroids-alpha:save:v1', JSON.stringify({ steer: 'craft' }));
pointer('pointerdown', { pointerType: 'mouse', pointerId: 2 });
assert.equal(intents.device, 'kbm');
assert.equal(intents.scheme, 'craft', 'the saved PC scheme comes back with the mouse');
pointer('pointerup', { pointerType: 'mouse', pointerId: 2 });

// A pad held on a phone: tapping the screen (a level card) while the stick and trigger stay held must
// not leave the ship unable to turn or shoot until they are let go (owner, 18 December 2026).
intents.padMenu = false;
poll(pad([], [-1, 0, 0, 0], { 7: 1 }));
assert.equal(intents.device, 'pad');
pointer('pointerdown', { pointerType: 'touch', pointerId: 3, clientX: 640, clientY: 650 });
pointer('pointerup', { pointerType: 'touch', pointerId: 3 });
poll(pad([], [-1, 0, 0, 0], { 7: 1 }));
assert.equal(intents.device, 'pad', 'a held stick takes the ship back after a screen tap');
assert.equal(intents.flight(187, 140).turn, -1, 'the held stick still turns');
assert.equal(intents.fire, true, 'the held trigger still fires');
poll(pad());
pointer('pointerdown', { pointerType: 'touch', pointerId: 3, clientX: 640, clientY: 650 });
pointer('pointerup', { pointerType: 'touch', pointerId: 3 });
poll(pad());
assert.equal(intents.device, 'touch', 'an idle pad leaves the phone to touch');
pointer('pointerdown', { pointerType: 'mouse', pointerId: 2 });
pointer('pointerup', { pointerType: 'mouse', pointerId: 2 });
intents.padMenu = true;

// Unplugging the gamepad while it is in use drops back to this device's own input.
poll(pad());
assert.equal(intents.device, 'kbm', 'letting go of a button is not picking up the pad');
poll(pad([0]));
assert.equal(intents.device, 'pad');
// A short drop (a wireless pad losing the browser for a moment) lets go of what it held but keeps the
// pad; when it comes back still held, it carries on.
intents.padMenu = false;
poll(pad([], [-1, 0, 0, 0], { 7: 1 }));
poll(null);
assert.equal(intents.device, 'pad', 'a short drop keeps the pad');
assert.equal(intents.fire, false, 'a dropped pad does not keep firing');
assert.equal(intents.flight(187, 140).turn, 0, 'a dropped pad does not keep turning');
poll(null, 500);
poll(pad([], [-1, 0, 0, 0], { 7: 1 }));
assert.equal(intents.device, 'pad');
assert.equal(intents.flight(187, 140).turn, -1, 'the stick steers again after the drop');
assert.equal(intents.fire, true, 'the trigger fires again after the drop');
poll(pad());
intents.padMenu = true;
// Gone for good: back to this device's own input.
poll(null);
poll(null, 100);
poll(null, 100);
poll(null, 1500);
assert.equal(intents.device, 'kbm', 'unplugged: keyboard and mouse again');
assert.equal(intents.fire, false);

console.log('PASS input devices: gamepad menu cursor, button snap, Tank, Racing and Twin-stick layouts, dead zones, edge presses, last-input switching between keyboard/mouse, touch and gamepad, held pad after a screen tap and a stray mouse, slow mouse drift, short pad drops, unplug fallback');
