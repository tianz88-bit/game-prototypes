// Tutorial flow for Warfield on a phone viewport (owner, 10 Dec 2026). Usage:
//   node scripts/test-warfield-tutorial.mjs <outDir>   (needs the DEV server: `npx vite --port 5299`;
//   the capture step parks the tank on the point through the dev-only world hook)
// Starts the tutorial from the landing and completes every step with touch input: drive out of the
// yard, tap-fire, drag-aim, alternate weapon, ability, capture; then Play Conquest. Fails on errors.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2];
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  const p = await ctx.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('http://localhost:5299/game-prototypes/prototypes/warfield/?intro=0');
  const st = () => p.evaluate(() => window.__warfield());
  await p.waitForFunction(() => window.__warfield?.()?.buttons?.some((x) => x.a === 'start:tutorial'), null, { timeout: 90000 });
  const cdp = await ctx.newCDPSession(p);
  const T = (type, pts, ts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y]) => ({ x, y, id: 1 })), ...(ts ? { timestamp: ts } : {}) });
  const btn = async (a) => (await st()).buttons.find((x) => x.a === a);
  const tap = async (a) => { const q = await btn(a); if (!q) throw new Error('no button ' + a); const ts = Date.now() / 1000; await T('touchStart', [[q.x, q.y]], ts); await T('touchEnd', [], ts + 0.08); await p.waitForTimeout(300); };
  const drag = async (x, y, dx, dy, ms = 600) => { await T('touchStart', [[x, y]]); for (let i = 1; i <= 8; i++) { await T('touchMove', [[x + dx * i / 8, y + dy * i / 8]]); await p.waitForTimeout(25); } await p.waitForTimeout(ms); await T('touchEnd', []); };
  const step = async () => (await st()).tutorial;
  const log = [];
  const waitStep = async (n, what, act, tries = 12) => {
    for (let i = 0; i < tries; i++) { const t = await step(); if (t && (t.step > n || t.done)) { log.push(`${what}: ok after ${i} tries`); return; } await act(i); }
    throw new Error(`stuck on ${what}: ${JSON.stringify(await step())}`);
  };
  await tap('start:tutorial');
  await p.waitForTimeout(1500);
  await p.screenshot({ path: `${out}/t1-drive.png` });
  // 1. Drive out of the yard (east).
  await waitStep(1, 'drive', () => drag(90, 700, 70, 0, 2500));
  await p.waitForTimeout(800);
  await p.screenshot({ path: `${out}/t2-tap.png` });
  // 2. Tap fire at the outlined tank.
  await waitStep(2, 'tap', async () => { await tap('firestick'); await p.waitForTimeout(1800); });
  await p.waitForTimeout(600);
  await p.screenshot({ path: `${out}/t3-aim.png` });
  // 3. Drag-aim at the APC.
  await waitStep(3, 'aim', async () => {
    const s = await st(); const f = await btn('firestick');
    const t = s.target, o = s.own; if (!t || !o) { await p.waitForTimeout(500); return; }
    const d = Math.hypot(t.x - o.x, t.y - o.y) || 1;
    await drag(f.x, f.y, (t.x - o.x) / d * 70, (t.y - o.y) / d * 70, 900); await p.waitForTimeout(1800);
  }, 16);
  await p.screenshot({ path: `${out}/t4-alt.png` });
  // 4. Alternate weapon.
  await waitStep(4, 'alt', async () => { await tap('altstick'); await p.waitForTimeout(1500); });
  // 5. Ability.
  await waitStep(5, 'ability', async () => { await tap('ability'); await p.waitForTimeout(800); });
  await p.screenshot({ path: `${out}/t5-capture.png` });
  // 6. Capture: park the tank on the named point (dev hook), then wait.
  await waitStep(6, 'capture', async () => {
    await p.evaluate(() => {
      const w = window.__warfieldWorld, me = window.__warfield().state.me, v = w.vehicles.get(me.vehicle);
      const t = window.__warfield().tutorial.text.match(/point (\w)/)?.[1];
      const pt = w.map.points.find((q) => q.name === t);
      if (v && pt) { v.x = pt.x; v.y = pt.y; v.speed = 0; }
    });
    await p.waitForTimeout(3000);
  }, 20);
  await p.waitForTimeout(500);
  const end = await step();
  await p.screenshot({ path: `${out}/t6-done.png` });
  await tap('start:solo');
  await p.waitForTimeout(1500);
  const after = await st();
  const conquest = !after.tutorial && !after.startOpen;
  console.log(log.join('\n'));
  await b.close();
  if (!end?.done || !conquest || errs.length) { console.log('FAIL', JSON.stringify({ end, conquest, errs })); process.exit(1); }
  console.log('Warfield tutorial: all steps passed');
})();
