// Frame-exact gameplay recorder for Kaiten Express.
// node record.mjs <shots/name.json> <work>/clips/<name>   (dev server of the pinned source running)
// Runs the game under Playwright's fake clock, steps 1/FPS s per frame and screenshots each frame,
// so headless slowness never shows. Every sound sample the game plays is logged with its game time
// (sounds.json) so the edit can rebuild the audio in sync.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');

const shot = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const outDir = process.argv[3];
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const FPS = shot.fps ?? 30;
const DT = 1000 / FPS;
const BASE = (process.env.KAITEN_HOST || 'http://localhost:5199') + '/game-prototypes/prototypes/densha-domino/';

const browser = await chromium.launch({ args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: shot.viewport ?? { width: 432, height: 768 }, deviceScaleFactor: shot.scale ?? 2.5, hasTouch: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
await page.clock.install({ time: new Date('2026-12-19T10:00:00') });
await page.clock.pauseAt(new Date('2026-12-19T10:00:01'));
await page.addInitScript((save) => {
  if (save) localStorage.setItem(save.key, JSON.stringify(save.value));
  window.__sounds = [];
}, shot.save ?? null);
await page.goto(BASE + (shot.title ? '' : '?test=1'));
for (let i = 0; i < 90; i++) await page.clock.runFor(DT);
await page.waitForFunction(() => document.querySelector('canvas'), null, { timeout: 60000 });
// Patch the sample player (same module instance the game imported) to log calls with game time.
await page.evaluate(async () => {
  const m = await import('/game-prototypes/prototypes/densha-domino/src/sfxSamples.ts');
  const orig = m.GameSfx.prototype.sample;
  m.GameSfx.prototype.sample = function (name, rate = 1, volume = 1, delay = 0) {
    window.__sounds.push({ t: performance.now() + delay * 1000, name, rate, volume });
    return orig.call(this, name, rate, volume, delay);
  };
});

let frame = 0;
let t0 = null;
const marks = [];
const now = () => page.evaluate(() => performance.now());
const step = async (n = 1, capture = true) => {
  for (let i = 0; i < n; i++) {
    await page.clock.runFor(DT);
    if (!capture) continue;
    if (t0 === null) t0 = await now();
    await page.screenshot({ path: path.join(outDir, `f${String(++frame).padStart(5, '0')}.png`) });
  }
};
const D = () => page.evaluate(() => window.__densha);
const phase = () => page.evaluate(() => window.__densha?.phase());
const mark = async (label) => marks.push({ label, frame, t: t0 === null ? 0 : (await now()) - t0 });

// A finger drag drawn over several frames, so the drag preview shows.
let K = null;
const drag = async (lx, ly, ldx, ldy, holdFrames = 6) => {
  if (!K) K = await page.evaluate(() => { const r = document.querySelector('canvas').getBoundingClientRect(); const l = window.__densha.layout(); return { s: r.width / l.w, ox: r.left, oy: r.top }; });
  const x = K.ox + lx * K.s, y = K.oy + ly * K.s, dx = ldx * K.s, dy = ldy * K.s;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await step(2);
  const n = 5;
  for (let i = 1; i <= n; i++) { await page.mouse.move(x + (dx * i) / n, y + (dy * i) / n); await step(1); }
  await step(holdFrames);
  await page.mouse.up();
};
const moveDrag = async (m, holdFrames, len = 46) => drag(m.x, m.y, m.axis === 'h' ? m.dir * len : 0, m.axis === 'v' ? m.dir * len : 0, holdFrames);
const settle = async (extra) => {
  for (let i = 0; i < 400 && (await phase()) === 'animating'; i++) await step(1);
  await step(Math.round(extra / DT));
};

for (const a of shot.actions) {
  if (a.type === 'goto') { await page.evaluate((n) => window.__densha.goto(n - 1), a.level); await step(Math.round((a.lead ?? 0) / DT), false); }
  else if (a.type === 'wait') await step(Math.round(a.ms / DT), a.capture !== false);
  else if (a.type === 'best') {
    for (let k = 0; k < (a.count ?? 1); k++) {
      const m = await page.evaluate(() => window.__densha.nextMove());
      if (!m) break;
      await mark(a.label ?? 'move');
      await moveDrag(m, a.hold ?? 6);
      await settle(a.after ?? 500);
    }
  } else if (a.type === 'train') {
    // A chosen (often wrong) move: drag train index `train` in direction `dir`.
    const info = await page.evaluate((id) => { const v = window.__densha.viewInfo().find((o) => o.id === id); return v; }, a.train);
    await mark(a.label ?? 'train');
    await drag(info.x, info.y, a.axis === 'h' ? a.dir * 46 : 0, a.axis === 'v' ? a.dir * 46 : 0, a.hold ?? 6);
    await settle(a.after ?? 500);
  } else if (a.type === 'tap') { await mark(a.label ?? 'tap'); await page.mouse.click(a.x, a.y); await step(Math.round((a.after ?? 300) / DT)); }
  else if (a.type === 'mark') await mark(a.label);
}
const sounds = (await page.evaluate(() => window.__sounds)).filter((s) => s.t >= t0).map((s) => ({ ...s, t: s.t - t0 }));
fs.writeFileSync(path.join(outDir, 'sounds.json'), JSON.stringify(sounds, null, 1));
fs.writeFileSync(path.join(outDir, 'marks.json'), JSON.stringify({ fps: FPS, frames: frame, marks }, null, 1));
console.log('frames', frame, 'sounds', sounds.length, 'errors', errors);
await browser.close();
