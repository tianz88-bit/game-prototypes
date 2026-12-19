// node plan.mjs <level>  (dev server running)
// Bad-player plan for a level: a No gap swipe, then greedy one-at-a-time exits until out of moves.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const L = +process.argv[2];
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.goto((process.env.KAITEN_HOST || 'http://localhost:5199') + '/game-prototypes/');
const plan = await page.evaluate(async (L) => {
  const B = '/game-prototypes/prototypes/densha-domino/src/game/';
  const { LEVELS } = await import(B + 'levels.ts');
  const R = await import(B + 'rules.ts');
  const lv = LEVELS[L - 1];
  let s = R.initialState(lv);
  const out = { nogap: [], greedy: [] };
  lv.trains.forEach((t, i) => { for (const d of [-1, 1]) if (R.look(lv, s, i, d).kind === 'train') out.nogap.push({ train: t.id, axis: t.axis, dir: d }); });
  for (let k = 0; k < 6; k++) {
    const ms = R.legalMoves(lv, s).map((m) => ({ m, r: R.applyTap(lv, s, m, R.DEFAULT_RULES) }));
    if (!ms.length) break;
    ms.sort((a, b) => (b.r.exited === 1 && b.r.links === 1) - (a.r.exited === 1 && a.r.links === 1) || a.r.links - b.r.links);
    const { m, r } = ms[0];
    out.greedy.push({ train: lv.trains[m.train].id, axis: lv.trains[m.train].axis, dir: m.dir, exited: r.exited, links: r.links });
    s = r.state;
  }
  return out;
}, L);
console.log(JSON.stringify(plan));
await browser.close();
