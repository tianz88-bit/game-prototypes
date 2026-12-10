// Landing menu flow for Warfield, in a real browser (owner, 10 Dec 2026). Usage:
//   node scripts/test-warfield-landing.mjs <outDir>   (needs `npx vite preview --port 4179` running)
// Phone portrait, phone landscape and desktop: opens every landing page and screenshots it, checks
// no sim time passes on the landing, that Conquest starts the war, and that the pause menu's Main
// menu returns to the landing. Fails on console errors.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2], base = `${process.argv[3] ?? 'http://localhost:4179/game-prototypes/prototypes/warfield/'}?intro=0`;
let failed = 0;
(async () => {
  const b = await chromium.launch();
  for (const [tag, vp, mobile] of [['phone', { width: 390, height: 844 }, true], ['land', { width: 844, height: 390 }, true], ['desk', { width: 1280, height: 720 }, false]]) {
    const ctx = await b.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    await p.goto(base);
    const st = () => p.evaluate(() => window.__warfield?.());
    await p.waitForFunction(() => window.__warfield?.()?.startOpen && window.__warfield().buttons.some((x) => x.a === 'start:solo'), null, { timeout: 60000 });
    await p.waitForTimeout(600);
    const press = async (a) => {
      const s = await st(); const btn = s.buttons.find((x) => x.a === a);
      if (!btn) throw new Error(`${tag}: no button ${a} on ${s.startPage}: ${s.buttons.map((x) => x.a).join(',')}`);
      if (mobile) await p.touchscreen.tap(btn.x, btn.y); else await p.mouse.click(btn.x, btn.y);
      await p.waitForTimeout(450);
    };
    const t0 = (await st()).simT;
    await p.screenshot({ path: `${out}/${tag}-landing.png` });
    for (const pg of ['campaign', 'career', 'howto']) {
      await press(`page:${pg}`); await p.screenshot({ path: `${out}/${tag}-${pg}.png` });
      if ((await st()).buttons.some((x) => x.a === 'page:next')) { await press('page:next'); await p.screenshot({ path: `${out}/${tag}-${pg}-2.png` }); }
      await press('start:back');
    }
    await press('start:war');
    const t1 = (await st()).simT;
    await press('start:solo');
    await p.waitForTimeout(1500);
    const s = await st();
    await p.screenshot({ path: `${out}/${tag}-game.png` });
    // Pause menu -> Main menu returns to the landing.
    if (mobile) { const m = s.buttons.find((x) => x.a === 'menu'); await p.touchscreen.tap(m.x, m.y); } else await p.keyboard.press('Escape');
    await p.waitForTimeout(500);
    await press('home');
    const s2 = await st();
    const r = { tag, pausedMs: t1 - t0, inGame: !s.startOpen, ticking: s.simT > t1, backToLanding: s2.startOpen && s2.startPage === 'start', errs };
    const ok = r.pausedMs === 0 && r.inGame && r.ticking && r.backToLanding && !errs.length;
    if (!ok) failed++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${JSON.stringify(r)}`);
    await ctx.close();
  }
  await b.close();
  console.log(failed ? `${failed} viewport(s) failed` : 'Warfield landing: all viewports passed');
  process.exit(failed ? 1 : 0);
})();
