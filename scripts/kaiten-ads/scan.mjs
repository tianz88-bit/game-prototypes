// node scan.mjs  (dev server running)
// Scan every level: optimal solution, exits per move, trains, size. Uses Vite dev to load TS modules.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.goto((process.env.KAITEN_HOST || 'http://localhost:5199') + '/game-prototypes/');
const out = await page.evaluate(async () => {
  const B = '/game-prototypes/prototypes/densha-domino/src/game/';
  const { LEVELS } = await import(B + 'levels.ts');
  const R = await import(B + 'rules.ts');
  const { solve } = await import(B + 'solver.ts');
  const rows = [];
  LEVELS.forEach((lv, i) => {
    const sol = solve(lv, R.initialState(lv), 400000, R.DEFAULT_RULES);
    let s = R.initialState(lv);
    const per = [];
    for (const m of sol.moves) { const r = R.applyTap(lv, s, m, R.DEFAULT_RULES); per.push(`${r.exited}/${r.links}`); s = r.state; }
    rows.push({ n: i + 1, name: lv.name, size: `${lv.cols}x${lv.rows}`, trains: lv.trains.length, par: sol.par, per: per.join(' '), best: Math.max(...per.map((p) => +p.split('/')[0])) });
  });
  return rows;
});
out.sort((a, b) => b.best - a.best || b.trains - a.trains);
for (const r of out.slice(0, 30)) console.log(r.n, r.name, r.size, 'trains', r.trains, 'par', r.par, '| exits/links per move:', r.per);
await browser.close();
