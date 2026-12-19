// Visual check for Warfield's battlefield effects (Defilade study, 19 Dec 2026): plays blasts,
// vehicle kills and soldier kills into the scene next to your vehicle through the dev-only
// __warfieldScene hook, and screenshots the blast, its aftermath and the lasting marks. Usage:
//   node scripts/fx-warfield.mjs <devServerUrl> <outDir> [phone|desk]
// e.g. http://localhost:5299/game-prototypes/prototypes/warfield/ (needs the dev server: the hook
// is left out of production builds). Fails on console errors.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [base, outDir, dev = 'desk'] = process.argv.slice(2);
if (!base || !outDir) { console.error('usage: node scripts/fx-warfield.mjs <devServerUrl> <outDir> [phone|desk]'); process.exit(1); }
fs.mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const vp = dev === 'phone' ? { width: 390, height: 844 } : { width: 1280, height: 720 };
const ctx = await browser.newContext({ viewport: vp, isMobile: dev === 'phone', hasTouch: dev === 'phone', deviceScaleFactor: 1 });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(`${base}?offline=1&intro=0`);
await page.waitForFunction(() => window.__warfield?.()?.state?.me?.vehicle > 0 && window.__warfieldScene, null, { timeout: 90000 });
// Drive a little so the tank leaves tracks, then stop.
await page.keyboard.down('KeyW'); await page.waitForTimeout(2500); await page.keyboard.down('KeyD'); await page.waitForTimeout(1500);
await page.keyboard.up('KeyW'); await page.keyboard.up('KeyD');
const at = await page.evaluate(() => window.__warfield().focus);
if (!at) throw new Error('no position for the player');
const play = (events) => page.evaluate(({ events, at }) => {
  const sc = window.__warfieldScene;
  for (const e of events) sc.applyEvent({ ...e, x: at.x + e.x, y: at.y + e.y }, at.x, at.y);
}, { events, at });
const shot = (name) => page.screenshot({ path: path.join(outDir, `fx-${dev}-${name}.png`) });
// A spread of blasts east of the player, then kills: two wrecks, a heli falling, soldiers thrown.
await play([
  { k: 'boom', x: 12, y: -6, size: 4.5, air: false },
  { k: 'boom', x: 16, y: 6, size: 3, air: false },
  { k: 'boom', x: -14, y: 8, size: 5, air: false },
  { k: 'kill', x: 12.5, y: -5, side: 2, type: 'creep', victim: 0, killer: 0 },
  { k: 'kill', x: 11, y: -7.5, side: 2, type: 'creep', victim: 0, killer: 0 },
  { k: 'kill', x: 13.5, y: -6.5, side: 2, type: 'creep', victim: 0, killer: 0 },
]);
await page.waitForTimeout(120); await shot('1-blast');
await play([
  { k: 'kill', x: 16, y: 6, side: 2, type: 'tank', victim: 0, killer: 0 },
  { k: 'kill', x: -14, y: 8, side: 2, type: 'apc', victim: 0, killer: 0 },
  { k: 'kill', x: 4, y: 14, side: 1, type: 'heli', victim: 0, killer: 0 },
]);
await page.waitForTimeout(500); await shot('2-kills');
await page.waitForTimeout(3000); await shot('3-burning');
// After the wreck's burn time (fx.wreckSec, 7 s) the wrecks stay; craters and tracks stay.
await page.waitForTimeout(6000); await shot('4-aftermath');
const info = await page.evaluate(() => {
  const sc = window.__warfieldScene;
  return { wrecks: sc.wrecks.length, pendingMarks: sc.marks.pending, bodies: sc.bodies.length };
});
console.log(JSON.stringify({ at, info, errors }, null, 1));
await browser.close();
if (errors.length) process.exit(1);
