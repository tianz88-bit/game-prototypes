// Visual check for Warfield. Usage:
//   node scripts/screenshot-warfield.mjs <baseUrl> <outDir> [extra query, e.g. server=ws://localhost:8787]
// baseUrl is a running dev/preview server, e.g.
//   http://localhost:5299/game-prototypes/prototypes/warfield/
// Without a server query it plays the offline war (?offline=1). Desktop: drives with WASD, aims and
// fires with the mouse. Phone (portrait, touch): drags both virtual sticks. Measures time from load
// to being in a vehicle, and fails on console errors.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const base = process.argv[2];
const outDir = process.argv[3];
const extra = process.argv[4] ?? 'offline=1';
if (!base || !outDir) {
  console.error('usage: node scripts/screenshot-warfield.mjs <baseUrl> <outDir> [query]');
  process.exit(1);
}
fs.mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const errors = [];
const watch = (page, tag) => {
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${tag}] ${m.text()}`));
  page.on('pageerror', (e) => errors.push(`[${tag}] ${e.message}`));
};
const state = (page) => page.evaluate(() => window.__warfield?.() ?? null);
async function waitFor(page, pred, what, tries = 200) {
  for (let i = 0; i < tries; i++) {
    const s = await state(page);
    if (s && pred(s)) return s;
    await page.waitForTimeout(100);
  }
  throw new Error(`timed out waiting for ${what}`);
}
const report = {};

{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  watch(page, 'desktop');
  const t0 = Date.now();
  await page.goto(`${base}?${extra}&intro=0`);
  const s0 = await waitFor(page, (s) => s.state && s.state.me.vehicle > 0, 'desktop spawn');
  report.desktopSecondsToVehicle = (Date.now() - t0) / 1000;
  report.online = s0.online;
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(outDir, 'warfield-desktop-spawn.png') });
  await page.mouse.move(900, 300);
  await page.keyboard.down('KeyD');
  await page.mouse.down();
  await page.waitForTimeout(2500);
  await page.keyboard.up('KeyD');
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  await page.screenshot({ path: path.join(outDir, 'warfield-desktop-fight.png') });
  await page.keyboard.up('KeyW');
  await page.mouse.up();
  await page.keyboard.press('Digit3');
  await page.waitForTimeout(300);
  const s1 = await state(page);
  report.desktopChoiceAfterKey3 = s1.state.me.choice;
  report.desktopFocusMoved = Math.round(Math.hypot(s1.focus.x - s0.focus.x, s1.focus.y - s0.focus.y));
  report.tickets = s1.state.tickets;
  report.points = s1.state.points.map((p) => p.owner).join('');
  await ctx.close();
}

{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  watch(page, 'phone');
  const t0 = Date.now();
  await page.goto(`${base}?${extra}&intro=0`);
  const s0 = await waitFor(page, (s) => s.state && s.state.me.vehicle > 0, 'phone spawn');
  report.phoneSecondsToVehicle = (Date.now() - t0) / 1000;
  await page.waitForTimeout(500);
  // Two-thumb drag through CDP touch events: left stick drives right, right stick aims up and fires.
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) });
  await touch('touchStart', [[90, 700], [300, 700]]);
  for (let i = 1; i <= 10; i++) {
    await touch('touchMove', [[90 + i * 5, 700], [300, 700 - i * 5]]);
    await page.waitForTimeout(40);
  }
  await page.waitForTimeout(2200);
  await page.screenshot({ path: path.join(outDir, 'warfield-phone-sticks.png') });
  await touch('touchEnd', []);
  const s1 = await state(page);
  report.phoneFocusMoved = Math.round(Math.hypot(s1.focus.x - s0.focus.x, s1.focus.y - s0.focus.y));
  await ctx.close();
}

// The title intro (on every load): the four vehicles' charge, then the logo once it has landed.
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  watch(page, 'title');
  await page.goto(`${base}?${extra}`);
  await waitFor(page, (s) => s.intro && s.state, 'the title intro');
  await page.waitForTimeout(1200);
  await page.screenshot({ path: path.join(outDir, 'warfield-phone-title-charge.png') });
  await waitFor(page, (s) => !s.intro || s.introLogo >= 1, 'the logo to land');
  await page.screenshot({ path: path.join(outDir, 'warfield-phone-title-logo.png') });
  await ctx.close();
}

await browser.close();
console.log(JSON.stringify(report, null, 2));
if (errors.length) {
  console.error('Console errors:\n' + errors.join('\n'));
  process.exit(1);
}
