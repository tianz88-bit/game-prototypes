// Controls and UI-flow test for Warfield, in a real browser (offline war, so no server needed).
// Usage: node scripts/test-warfield-controls.mjs <baseUrl> <outDir>
//   e.g. http://localhost:5299/game-prototypes/prototypes/warfield/
// Desktop: WASD drives, mouse aims and fires, 1-4 and the HUD row pick the vehicle, Esc / the menu
// button open the menu, its rows toggle sound / graphics / help and persist, clicks on an open menu
// never fire, the debug self-destruct shows the death screen and a redeploy in the chosen vehicle.
// Phone (touch): both sticks at once drive and fire, taps on the vehicle row and the menu work.
// Fails on any console error. Saves screenshots of the menu, help, death and phone views.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const base = process.argv[2];
const outDir = process.argv[3];
if (!base || !outDir) { console.error('usage: node scripts/test-warfield-controls.mjs <baseUrl> <outDir>'); process.exit(1); }
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
let failures = 0;
const results = [];
const watch = (page, tag) => {
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${tag}] ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`[${tag}] ${e.message}`));
};
const state = (page) => page.evaluate(() => window.__warfield?.() ?? null);
async function waitFor(page, pred, what, tries = 150) {
  for (let i = 0; i < tries; i++) {
    const s = await state(page);
    if (s && pred(s)) return s;
    await page.waitForTimeout(100);
  }
  throw new Error(`timed out waiting for ${what}`);
}
async function check(name, fn) {
  try { const note = await fn(); results.push(`ok  ${name}${note ? ` (${note})` : ''}`); } catch (e) { failures++; results.push(`FAIL ${name}: ${e.message}`); }
}
const shot = (page, name) => page.screenshot({ path: path.join(outDir, name) });

// ------------------------------------------------------------------ desktop
{
  const W = 1280, H = 720;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  watch(page, 'desktop');
  await page.goto(`${base}?offline=1&debug=1`);
  await waitFor(page, (s) => s.state?.me.vehicle > 0, 'desktop spawn');
  await page.waitForTimeout(400);
  await page.mouse.move(W / 2, H / 2 - 100);

  await check('W drives up the screen, D drives right', async () => {
    const a = await state(page);
    await page.keyboard.down('KeyW'); await page.waitForTimeout(1500); await page.keyboard.up('KeyW');
    const b = await state(page);
    await page.keyboard.down('KeyD'); await page.waitForTimeout(1500); await page.keyboard.up('KeyD');
    const c = await state(page);
    assert.ok(b.focus.y < a.focus.y - 2, `W: y ${a.focus.y.toFixed(1)} -> ${b.focus.y.toFixed(1)}`);
    assert.ok(c.focus.x > b.focus.x + 2, `D: x ${b.focus.x.toFixed(1)} -> ${c.focus.x.toFixed(1)}`);
    return `dy ${(b.focus.y - a.focus.y).toFixed(1)} m, dx ${(c.focus.x - b.focus.x).toFixed(1)} m`;
  });

  await check('holding the mouse fires; audio starts after the first gesture', async () => {
    const a = await state(page);
    await page.mouse.down(); await page.waitForTimeout(2600); await page.mouse.up();
    const b = await state(page);
    assert.ok(b.myShots > a.myShots, `shots ${a.myShots} -> ${b.myShots}`);
    assert.ok(b.audio, 'audio context running');
    return `${b.myShots - a.myShots} shots`;
  });

  await check('number keys and the HUD vehicle row pick the next vehicle', async () => {
    await page.keyboard.press('Digit2');
    await page.waitForTimeout(150);
    assert.equal((await state(page)).choice, 'apc');
    // HUD row: four 58x24 buttons right-aligned at y = top + 46 (top 8).
    await page.mouse.click(W - 8 - 2 * 62 + 29, 8 + 46 + 12);
    await page.waitForTimeout(150);
    assert.equal((await state(page)).choice, 'heli');
    await page.keyboard.press('Digit1');
    await page.waitForTimeout(150);
    assert.equal((await state(page)).choice, 'tank');
  });

  await check('Esc opens the menu; clicks on it never fire; Resume closes it', async () => {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    assert.ok((await state(page)).menuOpen, 'menu open');
    await shot(page, 'warfield-menu.png');
    const a = await state(page);
    await page.mouse.click(W / 2, H / 2 - 100); // on the panel body
    assert.ok((await state(page)).menuOpen, 'a click on the panel keeps it open');
    await page.mouse.move(W / 2, H - 60);
    await page.mouse.down(); await page.waitForTimeout(700); await page.mouse.up(); // off-panel press closes, no fire
    const b = await state(page);
    assert.equal(b.myShots, a.myShots, 'no shots while clicking the menu');
    assert.ok(!b.menuOpen, 'clicking outside closed the menu');
    // Menu button (top-right).
    await page.mouse.click(W - 26, 8 + 15);
    await page.waitForTimeout(150);
    assert.ok((await state(page)).menuOpen, 'menu button opens it');
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(150);
    assert.ok(!(await state(page)).menuOpen, 'P closes it');
  });

  // Menu rows: panel h = 84 + 4 * 50 = 284, centred; rows start at y + 72, 50 apart, 40 tall.
  const py = (H - 284) / 2;
  const row = (i) => [W / 2, py + 72 + i * 50 + 20];
  await check('menu rows toggle sound and graphics, open help, and persist', async () => {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    await page.mouse.click(...row(1));
    await page.waitForTimeout(150);
    let s = await state(page);
    assert.equal(s.settings.sound, false, 'sound off');
    await page.mouse.click(...row(2));
    await page.waitForTimeout(250);
    s = await state(page);
    assert.equal(s.settings.quality, 'low');
    assert.equal(s.shadows, false, 'shadows off on low');
    await page.mouse.click(...row(3));
    await page.waitForTimeout(150);
    assert.ok((await state(page)).helpOpen, 'help open');
    await shot(page, 'warfield-help.png');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    s = await state(page);
    assert.ok(!s.menuOpen && !s.helpOpen, 'Esc closes help and menu');
    await page.keyboard.press('KeyM');
    await page.waitForTimeout(100);
    assert.equal((await state(page)).settings.sound, true, 'M toggles sound back on');
    await page.reload();
    await waitFor(page, (x) => x.state?.me.vehicle > 0, 'reload spawn');
    s = await state(page);
    assert.equal(s.settings.quality, 'low', 'graphics setting kept after reload');
    assert.equal(s.settings.sound, true);
    return `draw calls on low ${s.drawCalls}`;
  });

  await check('death screen names the killer flow, picks a vehicle, redeploys in it', async () => {
    // Back to high graphics for the death screenshot and a draw-call reading.
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    await page.mouse.click(...row(2)); await page.waitForTimeout(250);
    await page.keyboard.press('Escape'); await page.waitForTimeout(100);
    const hi = await state(page);
    await page.getByText('Warfield tune').click(); // the debug pane starts collapsed
    await page.getByText('Destroy my vehicle (offline)').click();
    await waitFor(page, (s) => s.state.me.vehicle === 0, 'death');
    await page.waitForTimeout(400);
    await shot(page, 'warfield-death.png');
    // Death cards: 4 x 110 wide, 8 apart, centred, at y = 0.62 H, 64 tall. Pick the AA (index 3).
    const total = 110 * 4 + 24;
    await page.mouse.click(W / 2 - total / 2 + 3 * 118 + 55, H * 0.62 + 32);
    const s = await waitFor(page, (x) => x.state.me.vehicle > 0, 'redeploy', 80);
    await page.waitForTimeout(300);
    const v = await page.evaluate(() => { const w = window.__warfield(); return w.state.me.choice; });
    assert.equal(v, 'aa');
    return `redeployed; draw calls on high ${hi.drawCalls}, ${hi.triangles} tris, ${hi.puffs} puffs`;
  });
  await ctx.close();
}

// ------------------------------------------------------------------ phone
{
  const W = 390, H = 844;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  watch(page, 'phone');
  await page.goto(`${base}?offline=1`);
  await waitFor(page, (s) => s.state?.me.vehicle > 0, 'phone spawn');
  await page.waitForTimeout(400);
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });

  await check('phone defaults to low graphics', async () => {
    assert.equal((await state(page)).settings.quality, 'low');
  });

  await check('both thumbs at once: left stick drives, right stick aims and fires', async () => {
    const a = await state(page);
    await touch('touchStart', [[90, 700, 1], [300, 700, 2]]);
    for (let i = 1; i <= 10; i++) { await touch('touchMove', [[90 + i * 6, 700, 1], [300, 700 - i * 6, 2]]); await page.waitForTimeout(30); }
    await page.waitForTimeout(2200);
    await shot(page, 'warfield-phone-fight.png');
    await touch('touchEnd', []);
    const b = await state(page);
    const moved = Math.hypot(b.focus.x - a.focus.x, b.focus.y - a.focus.y);
    assert.ok(moved > 4, `moved ${moved.toFixed(1)} m`);
    assert.ok(b.myShots > a.myShots, `shots ${a.myShots} -> ${b.myShots}`);
    assert.ok(b.audio, 'audio running after touch');
    return `moved ${moved.toFixed(0)} m, ${b.myShots - a.myShots} shots`;
  });

  await check('tap the vehicle row and the menu button', async () => {
    // Small screens: buttons 46 wide at y = 16 + 46, right-aligned; menu at (W-44, 16+86).
    await touch('touchStart', [[W - 8 - 4 * 50 + 23, 16 + 46 + 12, 3]]); await touch('touchEnd', []);
    await page.waitForTimeout(150);
    assert.equal((await state(page)).choice, 'tank');
    await touch('touchStart', [[W - 8 - 1 * 50 + 23, 16 + 46 + 12, 4]]); await touch('touchEnd', []);
    await page.waitForTimeout(150);
    assert.equal((await state(page)).choice, 'aa');
    await touch('touchStart', [[W - 26, 16 + 86 + 14, 5]]); await touch('touchEnd', []);
    await page.waitForTimeout(200);
    assert.ok((await state(page)).menuOpen, 'menu open');
    await shot(page, 'warfield-phone-menu.png');
    await touch('touchStart', [[60, 780, 6]]); await touch('touchEnd', []);
    await page.waitForTimeout(150);
    assert.ok(!(await state(page)).menuOpen, 'tap outside closes');
  });

  await check('landscape phone keeps playing (no rotate wall)', async () => {
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForTimeout(500);
    const s = await state(page);
    assert.ok(s.state.phase && !s.menuOpen);
    await shot(page, 'warfield-phone-landscape.png');
  });
  await ctx.close();
}

await browser.close();
console.log(results.join('\n'));
if (errors.length) { console.error('Console errors:\n' + errors.join('\n')); failures++; }
if (failures) { console.error(`${failures} check(s) failed`); process.exit(1); }
console.log('Warfield controls: all checks passed');
