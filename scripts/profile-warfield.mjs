// CPU profile of the Warfield client in a real browser: where frame time goes. Usage:
//   node scripts/profile-warfield.mjs <baseUrl> [seconds] [phone|desk] [extra query]
//   e.g. http://localhost:5299/game-prototypes/prototypes/warfield/ (the dev server: readable names)
// Plays the offline war (?offline=1) with the player's tank driving in circles, waits for the
// battle to fill, then records a CDP CPU profile and prints the top functions by self time,
// the page's own perf readout (fps, frame ms, draw calls) and JS heap.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.argv[2], secs = Number(process.argv[3] ?? 10), dev = process.argv[4] ?? 'phone', extra = process.argv[5] ?? '';
const vp = dev === 'phone' ? { width: 390, height: 844 } : { width: 1280, height: 720 };
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: vp, isMobile: dev === 'phone', hasTouch: dev === 'phone', deviceScaleFactor: 1 });
const p = await ctx.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
await p.goto(`${base}?offline=1&intro=0${extra ? `&${extra}` : ''}`);
await p.waitForFunction(() => window.__warfield?.()?.me?.vehicle, null, { timeout: 60000 }).catch(() => {});
await p.keyboard.down('KeyW'); await p.keyboard.down('KeyD');
await p.waitForTimeout(8000);
const cdp = await ctx.newCDPSession(p);
await cdp.send('Profiler.enable');
await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
await cdp.send('Profiler.start');
await p.waitForTimeout(secs * 1000);
const { profile } = await cdp.send('Profiler.stop');
const st = await p.evaluate(() => window.__warfield());
const heap = await p.evaluate(() => performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : -1);
const self = new Map(), dt = profile.timeDeltas;
const byId = new Map(profile.nodes.map((n) => [n.id, n]));
const total = dt.reduce((a, b) => a + b, 0);
for (let i = 0; i < profile.samples.length; i++) {
  const n = byId.get(profile.samples[i]);
  const f = n.callFrame, url = f.url.split('/').slice(-2).join('/').replace(/\?.*$/, '');
  const key = `${f.functionName || '(anon)'} ${url}:${f.lineNumber + 1}`;
  self.set(key, (self.get(key) ?? 0) + (dt[i] ?? 0));
}
const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30);
console.log(`profile ${(total / 1e6).toFixed(1)} s, ${dev}${extra ? ` ${extra}` : ''}`);
for (const [k, v] of top) console.log(`${(v / total * 100).toFixed(1).padStart(5)}%  ${k}`);
console.log(JSON.stringify({ perf: st.perf, drawCalls: st.drawCalls, triangles: st.triangles, heapMB: heap, errs }));
await b.close();
