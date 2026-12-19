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

const r = await build({ stdin: { contents: "export { intents } from './prototypes/steroids-alpha/src/input/intents'; export { padLayoutOf } from './prototypes/steroids-alpha/src/input/padLayouts';", resolveDir: process.cwd(), loader: 'ts' }, bundle: true, platform: 'node', format: 'esm', write: false });
const { intents, padLayoutOf } = await import('data:text/javascript;base64,' + Buffer.from(r.outputFiles[0].text).toString('base64'));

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

// Flight, Directional by default (owner, 19 December 2026): the ship flies the way the left stick
// points, like the phone stick. LT boosts, LB docks, RT fires, RB fires missiles.
intents.padMenu = false;
assert.equal(intents.padLayout, 'direct');
poll(pad([], [0, -1, 0, 0]));
let move = intents.flight(300);
assert(Math.abs(move.aim - -Math.PI / 2) < 1e-6, 'directional: stick up flies up the screen');
assert.equal(move.turn, 0);
assert.equal(move.thrust, 0, 'directional: no trigger, cruise');
poll(pad([], [1, 0, 0, 0]));
assert(Math.abs(intents.flight(300).aim) < 1e-6, 'directional: stick right flies right');
poll(pad([], [0, 0, 0, 0]));
assert(Number.isNaN(intents.flight(300).aim), 'a released stick holds the heading');
poll(pad([], [0.1, 0.1, 0, 0]));
assert(Number.isNaN(intents.flight(300).aim), 'stick drift inside the dead zone does not steer');
poll(pad([], [0, 0, 0, 0], { 6: 1 })); assert.equal(intents.flight(300).thrust, 1, 'directional: LT boosts');
poll(pad([4])); assert.equal(intents.flight(300).thrust, -1, 'directional: LB docks');
poll(pad([5])); assert(intents.consume('missile'), 'RB missile');
poll(pad());
// Old saves with the retired Racing or Twin layouts fly Directional.
assert.equal(padLayoutOf('twin'), 'direct'); assert.equal(padLayoutOf('racing'), 'direct'); assert.equal(padLayoutOf(undefined), 'direct');
// Tank: left stick turns and sets the speed.
intents.setPadLayout('tank');
assert.equal(JSON.parse(store.get('steroids-alpha:save:v1')).padLayout, 'tank', 'the layout is saved');
poll(pad([], [0, -1, 0, 0]));
move = intents.flight(300);
assert.equal(move.turn, 0);
assert(Number.isNaN(move.aim), 'tank never aims');
assert.equal(move.thrust, 1, 'tank: stick up speeds up');
poll(pad([], [0, 1, 0, 0])); assert.equal(intents.flight(300).thrust, -1, 'tank: stick down docks');
poll(pad([], [-1, 0, 0, 0])); assert.equal(intents.flight(300).turn, -1, 'tank: stick left turns left');
poll(pad([], [0, 0, 0, 0])); move = intents.flight(300);
assert.equal(move.turn, 0); assert.equal(move.thrust, 0, 'released: cruise straight on');
poll(pad([6])); assert(intents.consume('missile') && intents.missileHeld, 'tank: LT missile too'); poll(pad());
intents.setPadLayout('direct');
poll(pad([], [0, 0, 0, 0], { 7: 0.2 })); assert.equal(intents.fire, false, 'a light trigger touch does not fire');
poll(pad([7])); assert.equal(intents.fire, true, 'RT fires');
poll(pad([0])); assert(intents.consume('secondary'), 'A dashes');
poll(pad([0])); assert(!intents.consume('secondary'), 'a held button presses once');
poll(pad([1])); assert(intents.consume('mine'), 'B mines');
poll(pad([2])); assert(intents.consume('missile'), 'X missile');
poll(pad([3])); assert(intents.consume('warp'), 'Y warps');
poll(pad([9])); assert(intents.consume('pause'), 'MENU is back');
poll(pad([8])); assert(intents.consume('board'), 'VIEW shows pilots');
poll(pad([10])); assert(intents.helpHeld, 'left stick click shows the controls');
poll(pad()); poll(pad([14])); poll(pad()); poll(pad([12])); poll(pad()); poll(pad([15])); poll(pad());
assert.deepEqual(intents.consumeBuys(), [0, 1, 2], 'D-pad left, up, right pick level cards 1-3');

// The controller lock (owner, 19 December 2026): once the pad is in use, stray keys, mouse moves,
// clicks and screen taps never take the controls away, whether the pad is held or at rest.
poll(pad([7], [0, -1, 0, 0]));
assert.equal(intents.fire, true);
pointer('pointermove', { pointerType: 'mouse', movementX: 40, movementY: 0 });
assert.equal(intents.device, 'pad', 'a moved mouse does not take over while the pad is held');
key('a'); key('w');
assert.equal(intents.device, 'pad', 'keys do not take over');
poll(pad([7], [0, -1, 0, 0]));
assert.equal(intents.fire, true, 'the held trigger still fires');
assert(Math.abs(intents.flight(300).aim - -Math.PI / 2) < 1e-6, 'the held stick still steers');
assert.equal(intents.consume('primary'), false, 'keys pressed under the pad do nothing');
key('a', false); key('w', false);
poll(pad());
for (let i = 0; i < 20; i++) { later(5000); poll(pad()); }
pointer('pointermove', { pointerType: 'mouse', movementX: 40, movementY: 0 });
key(' '); key(' ', false);
pointer('pointerdown', { pointerType: 'mouse', pointerId: 2 });
pointer('pointerup', { pointerType: 'mouse', pointerId: 2 });
pointer('pointerdown', { pointerType: 'touch', pointerId: 3, clientX: 640, clientY: 650 });
pointer('pointerup', { pointerType: 'touch', pointerId: 3 });
poll(pad());
assert.equal(intents.device, 'pad', 'a resting pad keeps the controls through keys, mouse and taps');
assert.equal(intents.drainTaps().length, 2, 'clicks and taps still press menu buttons');
// Typing into the name field is still text.
Object.defineProperty(globalThis.HTMLInputElement, Symbol.hasInstance, { value: (o) => o === win, configurable: true });
key('a'); key('a', false);
Object.defineProperty(globalThis.HTMLInputElement, Symbol.hasInstance, { value: () => false, configurable: true });
assert.equal(intents.device, 'pad');

// Settings > Controls hands the controls back; a fresh pad press takes them again.
poll(pad([], [-1, 0, 0, 0], { 7: 1 }));
intents.useDeviceInput();
assert.equal(intents.device, 'kbm', 'Settings hands the controls to keyboard and mouse');
assert.equal(intents.fire, false, 'nothing the pad held stays held');
poll(pad([], [-1, 0, 0, 0], { 7: 1 }));
assert.equal(intents.device, 'kbm', 'a pad still held from before does not take straight back');
key('d');
assert.equal(intents.turn, 1, 'the keyboard flies the ship');
key('d', false);
assert.equal(intents.turn, 0);
poll(pad());
poll(pad([0]));
assert.equal(intents.device, 'pad', 'a fresh pad press takes the controls again');
// A key held before the pad took over and let go under it is not stuck down afterwards.
intents.useDeviceInput(); key('a'); poll(pad()); poll(pad([0]));
assert.equal(intents.device, 'pad');
key('a', false); intents.useDeviceInput();
assert.equal(intents.turn, 0, 'a key let go under the pad is not stuck');
poll(pad()); poll(pad([0]));
// On a phone the hand-back goes to touch.
globalThis.matchMedia = () => ({ matches: true, addEventListener() {} });
intents.useDeviceInput();
assert.equal(intents.device, 'touch', 'on a phone Settings hands the controls to touch');
globalThis.matchMedia = () => ({ matches: false, addEventListener() {} });
pointer('pointerdown', { pointerType: 'mouse', pointerId: 2 });
pointer('pointerup', { pointerType: 'mouse', pointerId: 2 });
assert.equal(intents.device, 'kbm');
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
assert(Number.isNaN(intents.flight(187, 140).aim), 'a dropped pad does not keep steering');
poll(null, 500);
poll(pad([], [-1, 0, 0, 0], { 7: 1 }));
assert.equal(intents.device, 'pad');
assert(Math.abs(Math.abs(intents.flight(187, 140).aim) - Math.PI) < 1e-6, 'the stick steers again after the drop');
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

console.log('PASS input devices: gamepad menu cursor, button snap, Directional (default) and Tank layouts, dead zones, edge presses, the controller lock against keys, mouse and taps, Settings hand-back to keyboard or touch, short pad drops, unplug fallback');
