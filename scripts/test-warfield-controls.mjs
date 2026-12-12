// Controls and UI-flow test for Warfield, in a real browser (offline war, so no server needed).
// Usage: node scripts/test-warfield-controls.mjs <baseUrl> <outDir>
//   e.g. http://localhost:5299/game-prototypes/prototypes/warfield/
// Desktop: WASD drives, mouse aims and fires, right click fires the alternate weapon, 1-4 and the HUD row pick the vehicle, Esc / the menu
// button open the menu, its rows toggle sound / graphics / help and persist, clicks on an open menu
// never fire, the debug self-destruct shows the death screen and a redeploy in the chosen vehicle.
// Phone (touch): the drive stick and fire button work at once, a tap on the fire button shoots the
// auto target, empty ground on the right and a drag out and back do not fire, the alternate weapon
// button aims and fires, taps on the menu and ability buttons work.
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
/** The page the checks are running on (for failure screenshots). */
let current = null;
async function check(name, fn) {
  // Each result prints as soon as it is known, so a run that dies later still names what failed;
  // a failure also saves a screenshot and the game state next to the other shots.
  try { const note = await fn(); const line = `ok  ${name}${note ? ` (${note})` : ''}`; results.push(line); console.log(line); }
  catch (e) {
    failures++;
    const line = `FAIL ${name}: ${e.message}`; results.push(line); console.log(line);
    if (current) {
      const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 60);
      try {
        await current.screenshot({ path: path.join(outDir, `fail-${slug}.png`) });
        const s = await current.evaluate(() => { const w = window.__warfield?.(); return w && { startOpen: w.startOpen, startPage: w.startPage, menuOpen: w.menuOpen, vehicle: w.state?.me.vehicle, phase: w.state?.phase, ammo: w.state?.me.ammo, own: w.own, pads: w.pads }; });
        console.log(`     state: ${JSON.stringify(s)}`);
      } catch { /* the page itself may be gone */ }
    }
  }
}
const shot = (page, name) => page.screenshot({ path: path.join(outDir, name) });

// ------------------------------------------------------------------ desktop
{
  const W = 1280, H = 720;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  current = page;
  watch(page, 'desktop');
  await page.goto(`${base}?offline=1&debug=1&intro=0`);
  await waitFor(page, (s) => s.state?.me.vehicle > 0, 'desktop spawn');
  await page.waitForTimeout(400);
  await page.mouse.move(W / 2, H / 2 - 100);

  await check('W drives up the screen, D drives right', async () => {
    const a = await state(page);
    await shot(page, 'warfield-drive-start.png');
    await page.keyboard.down('KeyW'); await page.waitForTimeout(2500); await page.keyboard.up('KeyW');
    const b = await state(page);
    await shot(page, 'warfield-drive-w.png');
    await page.keyboard.down('KeyD'); await page.waitForTimeout(2500); await page.keyboard.up('KeyD');
    const c = await state(page);
    // Moved that way, or (if a wall or point cover stopped it) at least turned to face that way.
    const facing = (s, want) => s.mine && Math.abs(Math.atan2(Math.sin(s.mine.heading - want), Math.cos(s.mine.heading - want))) < 0.35;
    assert.ok(b.focus.y < a.focus.y - 2 || facing(b, -Math.PI / 2), `W: y ${a.focus.y.toFixed(1)} -> ${b.focus.y.toFixed(1)}`);
    assert.ok(c.focus.x > b.focus.x + 2 || facing(c, 0), `D: x ${b.focus.x.toFixed(1)} -> ${c.focus.x.toFixed(1)}`);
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

  await check('right click fires the alternate weapon (one pip, a burst)', async () => {
    const a = await waitFor(page, (x) => x.state.me.vehicle > 0 && x.state.me.ammo[1] >= 1, 'alternate ammo');
    await page.mouse.down({ button: 'right' }); await page.waitForTimeout(250); await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(400);
    const b = await state(page);
    assert.ok(b.state.me.ammo[1] < a.state.me.ammo[1] - 0.5, `alt ammo ${a.state.me.ammo[1].toFixed(2)} -> ${b.state.me.ammo[1].toFixed(2)}`);
    return `${b.mine.type}: alt ammo ${a.state.me.ammo[1].toFixed(1)} -> ${b.state.me.ammo[1].toFixed(1)}`;
  });

  await check('number keys pick the next vehicle (the picker row shows on the respawn screen only)', async () => {
    await page.keyboard.press('Digit2');
    await page.waitForTimeout(150);
    assert.equal((await state(page)).choice, 'apc');
    await page.keyboard.press('Digit3');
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
    await page.mouse.click(W / 2, (H - 384) / 2 + 30); // on the panel title, above the rows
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

  await check('menu rows toggle sound and graphics, open help, and persist', async () => {
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    // Rows by name (hud buttons), not by position: the menu gains rows over time.
    const at = async (a) => { const b = (await state(page)).buttons.find((x) => x.a === a); assert.ok(b, `menu row ${a}`); return [b.x, b.y]; };
    await page.mouse.click(...(await at('sound')));
    await page.waitForTimeout(150);
    let s = await state(page);
    assert.equal(s.settings.sound, false, 'sound off');
    await page.mouse.click(...(await at('quality')));
    await page.waitForTimeout(250);
    s = await state(page);
    assert.equal(s.settings.quality, 'low');
    assert.equal(s.shadows, false, 'shadows off on low');
    await page.mouse.click(...(await at('help')));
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
    { const b = (await state(page)).buttons.find((x) => x.a === 'quality'); await page.mouse.click(b.x, b.y); } await page.waitForTimeout(250);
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

  // Loadout screen (L, or the menu's Loadout row): panel 420 x 464, centred. Perk rows start at
  // panel y + 110, 38 apart, 34 tall; the two alternate weapon cards sit at panel y + 286, 42 tall;
  // the three shape buttons at panel y + 356, 38 tall.
  const lp = { x: (W - 420) / 2, y: (H - 464) / 2 };
  const perkRow = (i) => [W / 2, lp.y + 110 + i * 38 + 17];
  const sw = (420 - 32 - 12) / 3, aw = (420 - 32 - 6) / 2;
  const skinBtn = (i) => [lp.x + 16 + i * (sw + 6) + sw / 2, lp.y + 356 + 19];
  const altBtn = (i) => [lp.x + 16 + i * (aw + 6) + aw / 2, lp.y + 286 + 21];
  await check('loadout: locked picks stay locked; unlocked perk and shape are used and kept', async () => {
    await page.keyboard.press('KeyL');
    await page.waitForTimeout(150);
    let s = await state(page);
    assert.ok(s.loadoutOpen, 'L opens the loadout screen');
    assert.equal(s.level, 1);
    await page.mouse.click(...perkRow(1));
    await page.mouse.click(...altBtn(1));
    await page.waitForTimeout(120);
    assert.equal((await state(page)).loadout.perk, 0, 'a locked perk is not picked at level 1');
    assert.equal((await state(page)).loadout.alt, 0, 'nor the locked sidegrade weapon');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(120);
    assert.ok(!(await state(page)).loadoutOpen, 'Esc closes it');
    // Earn enough XP for everything (stored per browser), then pick perk 2 and shape 2.
    await page.evaluate(() => {
      const k = 'warfield:save:v1';
      const o = JSON.parse(localStorage.getItem(k) ?? '{}');
      o.progress = { xp: 1e6, loadouts: {} };
      localStorage.setItem(k, JSON.stringify(o));
    });
    await page.reload();
    await waitFor(page, (x) => x.state?.me.vehicle > 0, 'reload spawn');
    await page.keyboard.press('KeyL');
    await page.waitForTimeout(150);
    await page.mouse.click(...perkRow(2));
    await page.mouse.click(...skinBtn(2));
    await page.mouse.click(...altBtn(1));
    await page.waitForTimeout(150);
    await shot(page, 'warfield-loadout.png');
    s = await state(page);
    assert.equal(s.loadout.perk, 2);
    assert.equal(s.loadout.skin, 2);
    assert.equal(s.loadout.alt, 1, 'sidegrade weapon picked');
    await page.reload();
    await waitFor(page, (x) => x.state?.me.vehicle > 0, 'reload spawn 2');
    s = await state(page);
    assert.equal(s.loadout.perk, 2, 'loadout kept after reload');
    assert.equal(s.loadout.skin, 2);
    s = await waitFor(page, (x) => x.mine, 'my vehicle in the snapshot');
    assert.equal(s.mine.perk, 2, 'the deployed vehicle carries the perk');
    assert.equal(s.mine.skin, 2, 'and the shape');
    assert.equal(s.state.me.alt, 1, 'and the sidegrade weapon');
    return `level ${s.level}, ${s.loadout.type} perk ${s.loadout.perk} shape ${s.loadout.skin} alt ${s.state.me.alt}`;
  });

  // Commander screen (C, or the menu's Commander row): panel min(480, W-16) wide, h = 64 + 4 * 66 + 80,
  // centred; two columns of cards from panel y + 56, 66 apart, 60 tall.
  const cpw = Math.min(480, W - 16), cph = 64 + 4 * 66 + 80;
  const cp = { x: (W - cpw) / 2, y: (H - cph) / 2 };
  const ccw = (cpw - 40) / 2;
  const cmdCard = (i) => [cp.x + 16 + (i % 2) * (ccw + 8) + ccw / 2, cp.y + 56 + Math.floor(i / 2) * 66 + 30];
  await check('commander: pick from the screen, kept, carried by the vehicle; E fires the ability', async () => {
    await page.keyboard.press('KeyC');
    await page.waitForTimeout(150);
    let s = await state(page);
    assert.ok(s.commanderOpen, 'C opens the commander screen');
    const shots = s.myShots;
    await page.mouse.click(...cmdCard(3)); // Ghost
    await page.waitForTimeout(150);
    s = await state(page);
    assert.equal(s.commander, 3, 'Ghost picked');
    assert.equal(s.myShots, shots, 'picking never fires');
    await shot(page, 'warfield-commander.png');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(120);
    assert.ok(!(await state(page)).commanderOpen, 'Esc closes it');
    await page.reload();
    await waitFor(page, (x) => x.state?.me.vehicle > 0, 'reload spawn 3');
    s = await waitFor(page, (x) => x.mine && x.state.me.commander === 3, 'commander on the deployed vehicle');
    assert.equal(s.commander, 3, 'commander kept after reload');
    assert.equal(s.mine.cmd, 3, 'the deployed vehicle carries the commander');
    await page.keyboard.press('KeyE');
    s = await waitFor(page, (x) => x.state.me.abilityCd > 0, 'ability cooldown');
    assert.ok(s.state.me.abilityLeft > 0, 'the pulse is active');
    return `Ghost pulse: ${s.state.me.abilityLeft.toFixed(1)} s active, ${s.state.me.abilityCd.toFixed(1)} s cooldown`;
  });
  await check('the marks over your vehicle move with it while driving (owner, 12 Dec 2026)', async () => {
    await waitFor(page, (x) => x.state?.me.vehicle > 0 && x.follow, 'own vehicle');
    await page.keyboard.down('KeyW'); await page.keyboard.down('KeyD');
    await page.waitForTimeout(800);
    const rows = await page.evaluate(() => new Promise((res) => {
      const out = [], t0 = performance.now();
      const tick = () => { const f = window.__warfield().follow; if (f) out.push(f); if (performance.now() - t0 < 2500) requestAnimationFrame(tick); else res(out); };
      requestAnimationFrame(tick);
    }));
    await page.keyboard.up('KeyW'); await page.keyboard.up('KeyD');
    const px = (a, b, k) => (b[k] - a[k]) * (k === 0 ? W : H) / 2;
    // Perspective lets a mark above the vehicle drift slowly as it crosses the screen; what must not
    // happen is a jump from one frame to the next, or the pips parting from the bar.
    const jumps = (j) => Math.max(0, ...rows.slice(1).map((r, i) => Math.hypot(px(r.veh, r[j], 0) - px(rows[i].veh, rows[i][j], 0), px(r.veh, r[j], 1) - px(rows[i].veh, rows[i][j], 1))));
    const apart = Math.max(...rows.map((r) => Math.abs(px(r.bar, r.pips, 0)))) - Math.min(...rows.map((r) => Math.abs(px(r.bar, r.pips, 0))));
    assert.ok(rows.length >= 5, `frames ${rows.length}`);
    const bar = jumps('bar'), pips = jumps('pips');
    assert.ok(bar < 0.5 && pips < 0.5 && apart < 0.5, `frame-to-frame jumps: bar ${bar.toFixed(2)} px, pips ${pips.toFixed(2)} px; pips vs bar ${apart.toFixed(2)} px`);
    return `${rows.length} frames: largest jump bar ${bar.toFixed(2)} px, pips ${pips.toFixed(2)} px`;
  });
  await ctx.close();
}

// ------------------------------------------------------------------ phone
{
  const W = 390, H = 844;
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  current = page;
  watch(page, 'phone');
  await page.goto(`${base}?offline=1&intro=0`);
  await waitFor(page, (s) => s.state?.me.vehicle > 0, 'phone spawn');
  await page.waitForTimeout(400);
  const cdp = await ctx.newCDPSession(page);
  // `timestamp` (s) sets the event time: this headless browser can take a second between two
  // events, so a quick tap gives its own times rather than reading as a long hold.
  // Touch pads as the game lays them out now (hud.ts touchPads via the test hook), so moving the
  // buttons never breaks the test (owner, 12 Dec 2026).
  const L = (await state(page)).pads;
  const fireX = L.fireX, fireY = L.fireY, altX = L.altX, altY = L.altY, abX = L.abX, abY = L.abY;
  const touch = (type, pts, timestamp) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })), ...(timestamp ? { timestamp } : {}) });

  await check('phone defaults to low graphics', async () => {
    assert.equal((await state(page)).settings.quality, 'low');
  });

  await check('both thumbs at once: left stick drives, right stick aims and fires on release', async () => {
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

  await check('a tap on the fire button fires at the auto target', async () => {
    const a = await waitFor(page, (x) => x.state.me.vehicle > 0 && x.state.me.ammo[0] >= 1, 'main ammo');
    const ts = Date.now() / 1000;
    await touch('touchStart', [[fireX, fireY, 30]], ts); await touch('touchEnd', [], ts + 0.08);
    const b = await waitFor(page, (x) => x.myShots > a.myShots, 'a shot from the tap');
    return `${b.myShots - a.myShots} shots`;
  });

  await check('empty ground on the right does not fire, nor a drag out and back into the fire button', async () => {
    await waitFor(page, (x) => x.state.me.vehicle > 0 && x.state.me.ammo[0] >= 1, 'main ammo');
    await page.waitForTimeout(2500); // let any earlier burst finish
    const a = await state(page);
    const ts = Date.now() / 1000;
    await touch('touchStart', [[300, 500, 31]], ts); await touch('touchEnd', [], ts + 0.08);
    await touch('touchStart', [[fireX, fireY, 32]]);
    for (let i = 1; i <= 6; i++) { await touch('touchMove', [[fireX, fireY - i * 8, 32]]); await page.waitForTimeout(25); }
    await touch('touchMove', [[fireX + 2, fireY - 2, 32]]);
    await touch('touchEnd', []);
    await page.waitForTimeout(2500);
    const b = await state(page);
    if (b.state.me.vehicle !== a.state.me.vehicle) return 'skipped: vehicle changed';
    assert.equal(b.myShots, a.myShots, `shots ${a.myShots} -> ${b.myShots}`);
    return 'no shot';
  });

  await check('drag from the alternate weapon button, release to fire it', async () => {
    const cx = altX, cy = altY;
    for (let k = 0; k < 3; k++) {
      const a = await waitFor(page, (x) => x.state.me.vehicle > 0 && x.state.me.ammo[1] >= 1, 'alternate ammo');
      await touch('touchStart', [[cx, cy, 40 + k]]);
      for (let i = 1; i <= 8; i++) { await touch('touchMove', [[cx - i * 7, cy - i * 5, 40 + k]]); await page.waitForTimeout(25); }
      await shot(page, 'warfield-phone-alt-aim.png');
      await touch('touchEnd', []);
      await page.waitForTimeout(1200);
      const b = await state(page);
      if (b.state.me.vehicle === a.state.me.vehicle && b.state.me.ammo[1] < a.state.me.ammo[1] - 0.5) return `${b.mine.type}: alt ammo ${a.state.me.ammo[1].toFixed(1)} -> ${b.state.me.ammo[1].toFixed(1)}`;
    }
    assert.fail('the alternate weapon did not fire');
  });

  await check('tap the menu button (top-right corner)', async () => {
    // Small screens: the menu button is 36x28 at (W - 44, 16).
    await touch('touchStart', [[W - 26, 16 + 14, 5]]); await touch('touchEnd', []);
    await page.waitForTimeout(200);
    assert.ok((await state(page)).menuOpen, 'menu open');
    await shot(page, 'warfield-phone-menu.png');
    await touch('touchStart', [[60, 780, 6]]); await touch('touchEnd', []);
    await page.waitForTimeout(150);
    assert.ok(!(await state(page)).menuOpen, 'tap outside closes');
  });

  await check('tap the ability button', async () => {
    // Small screens: radius 26, above the fire button.
    for (let k = 0; k < 3; k++) {
      await waitFor(page, (x) => x.state.me.vehicle > 0, 'a vehicle for the ability tap');
      await touch('touchStart', [[abX, abY, 20 + k]]); await touch('touchEnd', []);
      await page.waitForTimeout(250);
      if ((await state(page)).state.me.abilityCd > 0) break;
    }
    const s = await state(page);
    assert.ok(s.state.me.abilityCd > 0, 'ability on cooldown after the tap');
    await shot(page, 'warfield-phone-ability.png');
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

// ------------------------------------------------------------------ title intro
// The other checks load with ?intro=0; these load as a player does: the intro plays, and any tap
// or key skips it without firing, opening the menu or doing anything else.
for (const kind of ['phone', 'desktop']) {
  const phone = kind === 'phone';
  const ctx = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  current = page;
  watch(page, `${kind} intro`);
  await page.goto(`${base}?offline=1`);
  await check(`${kind}: the title intro plays on load and ${phone ? 'a tap' : 'any key'} skips it, doing nothing else`, async () => {
    await waitFor(page, (s) => s.intro && s.state && s.state.me.vehicle > 0, 'the intro over a running war');
    if (phone) await page.touchscreen.tap(300, 500); else await page.keyboard.press('Enter');
    const s = await waitFor(page, (q) => !q.intro, 'the intro to end', 80);
    assert.equal(s.myShots, 0);
    assert.ok(!s.menuOpen && !s.loadoutOpen && !s.commanderOpen);
  });
  await ctx.close();
}

await browser.close();
console.log(`\n${results.length - failures} passed, ${failures} failed`);
if (errors.length) { console.error('Console errors:\n' + errors.join('\n')); failures++; }
if (failures) { console.error(`${failures} check(s) failed`); process.exit(1); }
console.log('Warfield controls: all checks passed');
