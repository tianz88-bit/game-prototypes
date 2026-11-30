// Run the packaged game in an isolated Brave profile. The QA build exposes
// canvas coordinates and board state for assertions without changing input.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const dist = path.resolve(__dirname, '../dist');
const formats = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css',
  '.ttf': 'font/ttf', '.webp': 'image/webp', '.png': 'image/png', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg' };
const server = http.createServer((req, res) => {
  const requestPath = new URL(req.url, 'http://localhost').pathname;
  const file = path.resolve(dist, '.' + (requestPath.endsWith('/') ? requestPath + 'index.html' : requestPath));
  if (!file.startsWith(dist + path.sep) || !fs.existsSync(file)) return res.writeHead(404).end();
  res.setHeader('Content-Type', formats[path.extname(file)] || 'application/octet-stream');
  fs.createReadStream(file).pipe(res);
});

const mockBridge = `(() => {
  const makeEmitter = () => {
    const events = new Map();
    return {
      on(name, fn) { if (!events.has(name)) events.set(name, new Set()); events.get(name).add(fn); },
      off(name, fn) { events.get(name)?.delete(fn); },
      emit(name, value) { for (const fn of [...events.get(name) || []]) fn(value); },
    };
  };
  const session = window.mock = { log: [], release: null, ads: true, skip: false, audio: null };
  const saved = JSON.parse(sessionStorage.getItem('test-bridge') || '{}');
  const platform = Object.assign(makeEmitter(), {
    language: 'fr', isAudioEnabled: false, isPaused: false,
    sendMessage: async (name, details) => session.log.push([name, details]),
  });
  const ad = Object.assign(makeEmitter(), {
    get isRewardedSupported() { return session.ads; },
    isInterstitialSupported: true,
    showRewarded(place) { session.log.push(['rewarded', place]); ad.emit('reward', 'loading'); ad.emit('reward', 'opened'); },
    showInterstitial(place) {
      session.log.push(['interstitial', place]); ad.emit('interstitial', 'loading');
      ad.emit('interstitial', session.skip ? 'failed' : 'opened');
    },
  });
  // Track the real HTML media player without replacing its play/pause methods.
  const OriginalAudio = window.Audio;
  window.Audio = new Proxy(OriginalAudio, { construct(Target, args) {
    const audio = new Target(...args);
    session.audio = audio;
    return audio;
  } });
  window.bridge = {
    initialize: () => new Promise(resolve => { session.release = resolve; session.log.push(['initialize']); }),
    platform, advertisement: ad, device: { type: new URLSearchParams(location.search).has('mobile') ? 'mobile' : 'desktop' },
    EVENT_NAME: { PAUSE_STATE_CHANGED: 'pause', AUDIO_STATE_CHANGED: 'audio',
      REWARDED_STATE_CHANGED: 'reward', INTERSTITIAL_STATE_CHANGED: 'interstitial' },
    storage: {
      async get(keys) { session.log.push(['get', keys]); return keys.map(key => saved[key] ?? null); },
      async set(keys, values) {
        session.log.push(['set', keys]);
        keys.forEach((key, i) => { saved[key] = values[i]; });
        sessionStorage.setItem('test-bridge', JSON.stringify(saved));
      },
    },
  };
  session.levelSave = () => JSON.parse(saved['kaiten-express:progress:v3'] || 'null');
  session.settings = () => JSON.parse(saved['kaiten-express:sound:v1'] || 'null');
})();`;

function watchErrors(page, base) {
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('response', response => { if (response.status() >= 400) errors.push(response.status() + ' ' + response.url()); });
  page.on('request', request => {
    if (!request.url().startsWith(base) && !request.url().startsWith('blob:' + base) && !request.url().startsWith('data:')) {
      errors.push('External request: ' + request.url());
    }
  });
  return errors;
}

async function canvasPoint(page, x, y) {
  return page.evaluate(({ x, y }) => {
    const box = document.querySelector('canvas').getBoundingClientRect();
    const layout = window.__densha?.layout() ?? { w: 390, h: 844 };
    return { x: box.left + x * box.width / layout.w, y: box.top + y * box.height / layout.h, scale: box.width / layout.w };
  }, { x, y });
}

async function click(page, x, y, touch = false) {
  const p = await canvasPoint(page, x, y);
  if (touch) await page.touchscreen.tap(p.x, p.y);
  else await page.mouse.click(p.x, p.y);
}

async function nextMove(page, cdp) {
  await page.waitForTimeout(850);
  const move = await page.evaluate(() => window.__densha.nextMove());
  assert(move);
  const { x, y, scale } = await canvasPoint(page, move.x, move.y);
  const dx = move.axis === 'h' ? move.dir * 48 * scale : 0;
  const dy = move.axis === 'v' ? move.dir * 48 * scale : 0;
  const taps = await page.evaluate(() => window.__densha.taps());
  if (cdp) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await page.waitForTimeout(60);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx, y: y + dy }] });
    await page.waitForTimeout(60);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.mouse.up();
  }
  try {
    await page.waitForFunction(n => window.__densha.taps() === n && window.__densha.phase() !== 'animating', taps + 1, { timeout: 10000 });
  } catch (error) {
    const board = await page.evaluate(() => ({ level: window.__densha.level(), coach: window.__densha.coach(), taps: window.__densha.taps(), phase: window.__densha.phase() }));
    throw new Error(`Swipe from ${x},${y} by ${dx},${dy} did not complete: ${JSON.stringify(board)}`, { cause: error });
  }
}

async function solveLevel(page, cdp) {
  while (await page.evaluate(() => window.__densha.phase()) !== 'won') await nextMove(page, cdp);
}

async function ready(page) {
  await page.waitForFunction(() => typeof window.mock?.release === 'function');
  assert.equal(await page.locator('canvas').count(), 0, 'engine must wait for Bridge');
  await page.evaluate(() => window.mock.release());
  await page.waitForFunction(() => window.mock.log.some(row => row[0] === 'game_ready'));
  assert.equal(await page.locator('#startup').count(), 0);
}

async function offer(page, name) {
  await page.waitForFunction(name => window.__densha.platform()[name], name, { timeout: 5000 });
  const p = await page.evaluate(name => window.__densha.platform()[name], name);
  assert(p, 'reward control visible');
  const layout = await page.evaluate(() => window.__densha.layout());
  const previous = await page.evaluate(() => window.mock.log.length);
  await click(page, p.x, p.y);
  await page.waitForTimeout(150);
  await click(page, layout.w / 2, 413 + (layout.h - 844) / 2);
  await page.waitForFunction(({ name, previous }) => window.mock.log.slice(previous).some(([kind, placement]) => kind === 'rewarded' && placement === name), { name, previous });
  assert(await page.evaluate(() => window.__densha.platform().paused));
}

async function main() {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch({ executablePath: process.env.BRAVE_EXE || 'C:/Program Files/BraveSoftware/Brave-Browser/Application/brave.exe' });
  try {
    const prod = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const prodErrors = watchErrors(prod, base);
    const release = process.env.KAITEN_RELEASE_FOLDER || 'kaiten-playgama';
    await prod.goto(base + release + '/?test=1&debug=1');
    await prod.waitForFunction(() => window.bridge?.isInitialized && !document.getElementById('startup') && document.querySelector('canvas'));
    assert.equal(await prod.evaluate(() => window.bridge.version), '2.4.1');
    assert.equal(await prod.evaluate(() => typeof window.__densha), 'undefined');
    if (process.env.KAITEN_MEDIA) {
      await prod.waitForTimeout(700);
      await prod.screenshot({ path: path.join(process.env.KAITEN_MEDIA, 'title-portrait.png') });
    }
    await click(prod, 56, 30);
    await prod.waitForTimeout(300);
    await click(prod, 195, 408);
    await prod.waitForFunction(async () => {
      const sound = await window.bridge.storage.get('kaiten-express:sound:v1');
      return sound?.effects === false && sound?.music === false;
    });
    await prod.reload();
    await prod.waitForFunction(() => window.bridge?.isInitialized && !document.getElementById('startup'));
    assert.deepEqual(await prod.evaluate(() => window.bridge.storage.get('kaiten-express:sound:v1')), { effects: false, music: false });
    assert.deepEqual(prodErrors, []);
    await prod.close();
    console.log('Exact release build boots with Bridge 2.4.1 offline and omits QA controls');

    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    const page = await context.newPage();
    await page.route('**/playgama-bridge.js', route => route.fulfill({ contentType: 'text/javascript', body: mockBridge }));
    const errors = watchErrors(page, base);
    const url = base + 'kaiten-playgama-qa/?test=1&mobile';
    await page.goto(url);
    await ready(page);
    const cdp = await context.newCDPSession(page);
    assert.deepEqual(await page.evaluate(() => window.mock.log.slice(0, 3).map(row => row[0])), ['initialize', 'get', 'game_ready']);
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'en');
    assert.deepEqual(await page.evaluate(() => window.__densha.platform()), { paused: false, muted: true, keyboard: false, samples: 9, undo: null, hint: null });
    await page.evaluate(() => window.bridge.platform.emit('audio', true));
    await solveLevel(page, cdp);
    await page.waitForFunction(() => window.mock.levelSave()?.stars[0] === 3);
    await page.waitForFunction(() => window.mock.audio && !window.mock.audio.paused);
    await page.waitForTimeout(500);
    await click(page, 261, 490, true);
    await page.waitForFunction(() => window.__densha.level() === 1);
    assert(!await page.evaluate(() => window.mock.log.some(row => row[0] === 'interstitial')));
    await page.reload();
    await ready(page);
    assert.equal(await page.evaluate(() => window.__densha.level()), 1);
    assert(await page.evaluate(() => window.__densha.platform().muted && window.mock.audio.paused));
    await page.evaluate(() => window.__densha.goto(4));
    await page.waitForTimeout(650);
    if (process.env.KAITEN_MEDIA) await page.screenshot({ path: path.join(process.env.KAITEN_MEDIA, 'reversing-tutorial.png') });
    await solveLevel(page, cdp);
    assert.equal(await page.evaluate(() => window.__densha.phase()), 'won');
    assert.deepEqual(errors, []);
    await context.close();
    console.log('Mobile touch clears tutorials 1 and 5; save/reload, English fallback and initial mute pass');

    const desktop = await browser.newPage({ viewport: { width: 844, height: 844 } });
    await desktop.route('**/playgama-bridge.js', route => route.fulfill({ contentType: 'text/javascript', body: mockBridge }));
    await desktop.addInitScript(() => {
      if (!sessionStorage.getItem('test-bridge')) sessionStorage.setItem('test-bridge', JSON.stringify({
        'densha-domino:save:v2': { v: 2, level: 6, stars: [3, 3, 3, 3, 2, 1, 3, 3], tutorialEdition: 2 },
        'kaiten-express:effects': 'off',
      }));
    });
    const desktopErrors = watchErrors(desktop, base);
    await desktop.goto(base + 'kaiten-playgama-qa/?test=1');
    await ready(desktop);
    await desktop.waitForFunction(() => window.mock.levelSave()?.tutorialEdition === 3);
    assert.deepEqual(await desktop.evaluate(() => window.mock.levelSave().stars), [3, 3, 3, 3, 0, 2, 1, 3, 3]);
    assert.equal(await desktop.evaluate(() => window.__densha.level()), 7);
    assert(await desktop.evaluate(() => window.__densha.platform().keyboard && window.mock.settings().effects === false));
    await desktop.evaluate(() => {
      window.bridge.platform.emit('audio', true);
      window.__densha.goto(11);
    });
    await desktop.waitForTimeout(850);
    assert(await desktop.evaluate(() => {
      const board = window.__densha.board();
      const hint = window.__densha.platform().hint;
      return hint && (hint.y - 21 >= board.y + board.rows * board.cs + 75 || hint.x + 60 < board.x);
    }), 'square layout reserves space for the reward controls');
    if (process.env.KAITEN_MEDIA) await desktop.screenshot({ path: path.join(process.env.KAITEN_MEDIA, 'gameplay-square.png') });
    await nextMove(desktop);
    await desktop.waitForFunction(() => !window.mock.audio.paused);
    await desktop.keyboard.press('ArrowUp');
    await offer(desktop, 'hint');
    assert(await desktop.evaluate(() => window.__densha.platform().muted && window.mock.audio.paused));
    await desktop.evaluate(() => window.bridge.advertisement.emit('reward', 'closed'));
    assert(!await desktop.evaluate(() => window.__densha.hintShown()));
    await offer(desktop, 'hint');
    await desktop.evaluate(() => {
      window.bridge.advertisement.emit('reward', 'rewarded');
      window.bridge.advertisement.emit('reward', 'failed');
    });
    assert(!await desktop.evaluate(() => window.__densha.hintShown()));
    await offer(desktop, 'hint');
    await desktop.evaluate(() => window.bridge.advertisement.emit('reward', 'rewarded'));
    assert(await desktop.evaluate(() => window.__densha.platform().paused));
    await desktop.evaluate(() => window.bridge.advertisement.emit('reward', 'closed'));
    await desktop.waitForFunction(() => window.__densha.hintShown() && !window.mock.audio.paused);
    await offer(desktop, 'undo');
    await desktop.evaluate(() => {
      window.bridge.advertisement.emit('reward', 'rewarded');
      window.bridge.advertisement.emit('reward', 'rewarded');
      window.bridge.advertisement.emit('reward', 'closed');
    });
    await desktop.waitForFunction(() => window.__densha.taps() === 0);
    await desktop.evaluate(() => window.mock.ads = false);
    await desktop.waitForFunction(() => window.__densha.platform().hint === null);
    await nextMove(desktop);
    const state = await desktop.evaluate(() => window.__densha.state());
    const oldBoard = await desktop.evaluate(() => window.__densha.board());
    await desktop.evaluate(() => window.bridge.platform.emit('pause', true));
    await desktop.setViewportSize({ width: 1200, height: 700 });
    await desktop.waitForTimeout(300);
    assert(await desktop.evaluate(() => window.__densha.platform().paused && window.mock.audio.paused));
    await desktop.evaluate(() => window.bridge.platform.emit('pause', false));
    await desktop.waitForFunction(oldX => {
      return !!document.querySelector('canvas') && window.__densha.layout().w > 1100 && window.__densha.board().x !== oldX;
    }, oldBoard.x);
    assert.deepEqual(await desktop.evaluate(() => window.__densha.state()), state);
    assert.equal(await desktop.evaluate(() => window.mock.log.filter(row => row[0] === 'game_ready').length), 1);
    if (process.env.KAITEN_MEDIA) {
      await desktop.waitForTimeout(500);
      await desktop.screenshot({ path: path.join(process.env.KAITEN_MEDIA, 'gameplay-landscape.png') });
    }
    await solveLevel(desktop);
    const layout = await desktop.evaluate(() => window.__densha.layout());
    await desktop.waitForTimeout(500);
    await click(desktop, 261 + (layout.w - 390) / 2, 490);
    await desktop.waitForFunction(() => window.mock.log.some(row => row[0] === 'interstitial'));
    assert(await desktop.evaluate(() => window.__densha.platform().paused && window.mock.audio.paused));
    await desktop.evaluate(() => window.bridge.advertisement.emit('interstitial', 'closed'));
    await desktop.waitForFunction(() => window.__densha.level() === 12);
    await desktop.evaluate(() => window.mock.skip = true);
    await solveLevel(desktop);
    await desktop.waitForTimeout(500);
    await click(desktop, 261 + (layout.w - 390) / 2, 490);
    await desktop.waitForFunction(() => window.__densha.level() === 13);
    assert.equal(await desktop.evaluate(() => window.mock.log.filter(row => row[0] === 'interstitial').length), 2);
    assert.deepEqual(desktopErrors, []);
    console.log('Desktop migration, reward cancellation/failure/success, Undo, mute/pause and interstitial pass');

    const broken = await browser.newPage();
    await broken.route('**/playgama-bridge.js', route => route.abort());
    await broken.goto(base + 'kaiten-playgama/');
    await broken.getByRole('button', { name: 'Retry' }).waitFor();
    assert.equal(await broken.locator('canvas').count(), 0);
    await broken.unroute('**/playgama-bridge.js');
    await broken.getByRole('button', { name: 'Retry' }).click();
    await broken.waitForFunction(() => window.bridge?.isInitialized && !document.getElementById('startup'));
    const missingArt = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await missingArt.route('**/assets/loose/train-family-long-deck.webp*', route => route.abort());
    await missingArt.goto(base + 'kaiten-playgama-qa/?test=1');
    await missingArt.waitForFunction(() => window.__densha?.phase() === 'play');
    assert.equal(await missingArt.evaluate(() => window.__densha.art()), false);
    await solveLevel(missingArt);
    console.log('Startup retries after a missing SDK and a puzzle stays completable after an art request fails');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
