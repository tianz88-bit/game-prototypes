// Private room lobby for Warfield, in a real browser (owner, 10 Dec 2026). Usage:
//   node scripts/test-warfield-lobby.mjs <outDir> <wsServer> [baseUrl]
//   (needs `npx vite preview --port 4179` and the Worker on `wrangler dev`, e.g. ws://127.0.0.1:8787)
// A phone creates a room and lands in its lobby as host; a desktop joins by link, switches team;
// a landscape phone joins as a third;
// the host picks Team Deathmatch and starts; both lobbies close into a TDM war (clock, no points).
// Screenshots the lobby on both and the TDM HUD. Fails on console errors.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const [out, server] = [process.argv[2], process.argv[3] ?? 'ws://127.0.0.1:8787'];
const base = process.argv[4] ?? 'http://localhost:4179/game-prototypes/prototypes/warfield/';
const fail = (m) => { console.log(`FAIL ${m}`); process.exitCode = 1; };
(async () => {
  const b = await chromium.launch();
  const open = async (vp, mobile, query) => {
    const ctx = await b.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    await p.goto(`${base}?intro=0&server=${encodeURIComponent(server)}${query}`);
    const st = () => p.evaluate(() => window.__warfield?.());
    const press = async (a) => {
      await p.waitForFunction((a) => window.__warfield?.()?.buttons.some((x) => x.a === a), a, { timeout: 15000 }).catch(() => {});
      const s = await st(); const btn = s.buttons.find((x) => x.a === a);
      if (!btn) throw new Error(`no button ${a} on ${s.startPage}: ${s.buttons.map((x) => x.a).join(',')}`);
      if (mobile) await p.touchscreen.tap(btn.x, btn.y); else await p.mouse.click(btn.x, btn.y);
      await p.waitForTimeout(500);
    };
    return { p, st, press, errs };
  };
  const host = await open({ width: 390, height: 844 }, true, '');
  await host.p.waitForFunction(() => window.__warfield?.()?.buttons.some((x) => x.a === 'start:multi'), null, { timeout: 60000 });
  await host.press('start:multi');
  await host.press('room:create');
  await host.p.waitForFunction(() => window.__warfield?.()?.lobby?.players?.length === 1, null, { timeout: 15000 });
  const room = (await host.st()).room;
  const guest = await open({ width: 1280, height: 720 }, false, `&room=${room}`);
  await host.p.waitForFunction(() => window.__warfield?.()?.lobby?.players?.length === 2, null, { timeout: 30000 });
  let hs = await host.st(), gs = await guest.st();
  if (hs.startPage !== 'lobby' || gs.startPage !== 'lobby') fail(`both in the lobby page: ${hs.startPage} ${gs.startPage}`);
  if (hs.lobby.you !== hs.lobby.host) fail('creator is host');
  if (gs.buttons.some((x) => x.a === 'lobby:start')) fail('guest has no Start button');
  const hostSide = hs.lobby.players.find((q) => q.id === hs.lobby.you).side;
  await guest.press(`lobby:team:${hostSide}`);
  await host.p.waitForFunction((s) => window.__warfield().lobby.players.every((q) => q.side === s), hostSide, { timeout: 8000 }).catch(() => fail('guest switched to the host\'s team'));
  await host.press('lobby:mode:tdm');
  await guest.p.waitForFunction(() => window.__warfield().lobby?.mode === 'tdm', null, { timeout: 8000 }).catch(() => fail('guest sees TDM'));
  // The host steps the arena on (owner, 10 Dec 2026: TDM maps are one campaign district).
  if (guest.st && (await guest.st()).buttons.some((x) => x.a.startsWith('lobby:map:'))) fail('guest has no map arrows');
  const a0 = (await host.st()).lobby.arena;
  await host.press('lobby:map:next');
  await guest.p.waitForFunction((a0) => window.__warfield().lobby?.arena !== a0, a0, { timeout: 8000 }).catch(() => fail('guest sees the new arena'));
  const arena = (await guest.st()).lobby.arena;
  // A landscape phone joins too (three in the lobby), for the short-screen layout.
  const land = await open({ width: 844, height: 390 }, true, `&room=${room}`);
  await host.p.waitForFunction(() => window.__warfield?.()?.lobby?.players?.length === 3, null, { timeout: 30000 }).catch(() => fail('third player listed'));
  await land.p.waitForTimeout(800);
  await land.p.screenshot({ path: `${out}/lobby-land.png` });
  await host.p.screenshot({ path: `${out}/lobby-phone.png` });
  await guest.p.screenshot({ path: `${out}/lobby-desk.png` });
  await host.press('lobby:start');
  for (const [tag, c] of [['host', host], ['guest', guest]]) {
    await c.p.waitForFunction(() => { const s = window.__warfield(); return !s.startOpen && s.mode === 'tdm' && s.timeLeft > 0; }, null, { timeout: 15000 }).catch(() => fail(`${tag} in a TDM war`));
  }
  await host.p.waitForTimeout(4000);
  hs = await host.st(); gs = await guest.st();
  if (hs.map !== gs.map) fail(`both built the same map: ${hs.map} ${gs.map}`);
  if (!String(hs.map).includes(String(arena))) console.log(`note: map key ${hs.map} for arena ${arena}`);
  await host.p.screenshot({ path: `${out}/tdm-phone.png` });
  await guest.p.screenshot({ path: `${out}/tdm-desk.png` });
  // TDM loadout (owner, 10 Dec 2026): tank only, three free alternates, four combat commanders.
  if (gs.mine && gs.mine.type !== 'tank') fail(`TDM vehicle is a tank: ${gs.mine.type}`);
  if (gs.buttons.some((x) => /^choose:[123]$/.test(x.a))) fail('no other vehicle chips in TDM');
  await guest.press('loadout');
  let ls = await guest.st();
  const alts = ls.buttons.filter((x) => x.a.startsWith('lo:alt:')).map((x) => x.a).sort();
  if (alts.join() !== 'lo:alt:1,lo:alt:2,lo:alt:3') fail(`TDM alternates: ${alts}`);
  if (ls.buttons.some((x) => x.a.startsWith('lo:tab:'))) fail('no vehicle tabs in TDM');
  await guest.press('lo:alt:3');
  await guest.p.waitForTimeout(600);
  ls = await guest.st();
  if (ls.loadout.alt !== 3 || ls.loadout.type !== 'tank') fail(`picked mines: ${JSON.stringify(ls.loadout)}`);
  await guest.p.screenshot({ path: `${out}/tdm-loadout-desk.png` });
  await guest.press('loadout');
  await guest.press('commander');
  ls = await guest.st();
  const cmds = ls.buttons.filter((x) => x.a.startsWith('cmd:')).map((x) => x.a);
  if (cmds.length !== 4) fail(`four TDM commanders: ${cmds}`);
  await guest.p.screenshot({ path: `${out}/tdm-commanders-desk.png` });
  await guest.press('commander');
  await host.press('loadout');
  await host.p.screenshot({ path: `${out}/tdm-loadout-phone.png` });
  await host.press('loadout');
  console.log(JSON.stringify({ room, host: { mode: hs.mode, timeLeft: hs.timeLeft, open: hs.startOpen }, guest: { mode: gs.mode, timeLeft: gs.timeLeft, open: gs.startOpen }, errs: [...host.errs, ...guest.errs, ...land.errs] }));
  if (host.errs.length || guest.errs.length || land.errs.length) fail('console errors');
  await b.close();
  if (!process.exitCode) console.log('Warfield lobby: passed');
})();
