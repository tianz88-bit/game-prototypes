// Server test for Prospectors (prototypes/prospectors/server): the whole Worker, run against the
// real migration SQL on an in-memory SQLite database shaped like Cloudflare D1, through its HTTP
// surface. Covers the BRIEF.md section 11 acceptance criteria plus auth, limits, cron and staging.
// Run: node --no-warnings scripts/test-prospectors-server.mjs
import assert from 'node:assert/strict';
import { d1, loadServer } from './prospectors-local.mjs';

const S = await loadServer();

let clock = Date.UTC(2026, 11, 8, 12, 0, 0);
const HOUR = 3_600_000;

function world(environment = 'staging') {
  S.invalidateConfig();
  const env = { DB: d1(), ENVIRONMENT: environment, DEPLOY_VERSION: 'test' };
  let ip = 0;
  async function call(method, p, body, token, headers = {}) {
    const res = await S.handle(
      new Request(`https://w.test${p}`, {
        method,
        headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': `10.0.0.${ip++ % 250}`, ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
        body: body === undefined ? undefined : JSON.stringify(body),
      }),
      env,
      clock,
    );
    const json = res.headers.get('Content-Type')?.includes('json') ? await res.json() : await res.text();
    return { status: res.status, ...(typeof json === 'string' ? { html: json } : json) };
  }
  let n = 0;
  const rid = () => `req_${Date.now()}_${n++}_abcdef`;
  return {
    env,
    call,
    rid,
    async guest(device = 'dev1') {
      const r = await call('POST', '/auth/guest', { device_id: device });
      assert.equal(r.status, 200, JSON.stringify(r));
      return r.data;
    },
    async state(t) {
      const r = await call('GET', '/player/state', undefined, t);
      assert.equal(r.status, 200, JSON.stringify(r));
      return r.data;
    },
    async act(t, p, body, v) {
      const version = v ?? (await call('GET', '/player/state', undefined, t)).data.state_version;
      return call('POST', p, { ...body, request_id: rid(), expected_version: version }, t);
    },
  };
}

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`ok   ${name}`);
  } catch (e) {
    console.error(`FAIL ${name}`);
    throw e;
  }
}

// ---------- pure dice ----------
await test('dice resolution is deterministic from its seed and never overkills', () => {
  const w = { world_id: 1, name: 'x', boards: 1, width: 4, height: 4, cell_hp: [1, 3], hardness: 1, treasures: [2, 2], xp_per_clear: 0, loot: [{ weight: 1, kind: 'currency', currency: 'gems', min: 1, max: 1 }] };
  const faces = [{ face: 'strike', weight: 1, damage: 1, target: 'front' }, { face: 'lucky', weight: 1, damage: 5, target: 'treasure' }];
  const tool = { tool_id: 'x', name: 'x', tier: 1, dice_min: 5, dice_max: 5, hardness: 1 };
  const a = S.generateBoard(w, 42);
  const b = S.generateBoard(w, 42);
  assert.deepEqual(a, b);
  assert.equal(a.treasures.length, 2);
  assert(a.treasures.every((t) => t.cell >= w.width), 'no treasure in the top layer');
  const ra = S.resolveRoll(a, tool, faces, new S.Rng(7), false);
  const rb = S.resolveRoll(b, tool, faces, new S.Rng(7), false);
  assert.deepEqual(ra, rb);
  for (const d of ra.tile_deltas) assert(d.hp_after >= 0 && d.hp_after < d.hp_before);
  const hard = S.generateBoard({ ...w, hardness: 3 }, 1);
  const blocked = S.resolveRoll(hard, tool, faces, new S.Rng(1), false);
  assert(blocked.faces.every((f) => f.damage === 0), 'a tool softer than the rock does no damage');
});

// ---------- accounts ----------
await test('guest plays with no signup, then upgrades without losing anything', async () => {
  const W = world();
  const g = await W.guest();
  const s0 = await W.state(g.access_token);
  assert.equal(s0.account.registered, false);
  const roll = await W.act(g.access_token, '/dig/roll', { board_id: s0.boards[0].board_id, tool: 'pickaxe' });
  assert.equal(roll.status, 200, JSON.stringify(roll));
  const before = await W.state(g.access_token);
  const up = await W.call('POST', '/auth/upgrade', { provider: 'dev', subject: 'alice' }, g.access_token);
  assert.equal(up.status, 200, JSON.stringify(up));
  assert.equal(up.data.account_id, g.account_id);
  // Sign in on a second device with the same identity: same account, same save.
  const l = await W.call('POST', '/auth/login', { provider: 'dev', subject: 'alice', device_id: 'phone' });
  assert.equal(l.data.account_id, g.account_id);
  const after = await W.state(l.data.access_token);
  assert.equal(after.account.registered, true);
  assert.deepEqual(after.currencies, before.currencies);
  assert.deepEqual(after.tiles, before.tiles);
  assert.equal(after.tokens.refresh_tokens, before.tokens.refresh_tokens);
  // Email upgrade path (dev link) on another guest.
  const g2 = await W.guest('d2');
  const e = await W.call('POST', '/auth/upgrade', { provider: 'email', email: 'Bob@Example.com' }, g2.access_token);
  assert.ok(e.data.dev_link_token);
  const c = await W.call('POST', '/auth/email/confirm', { token: e.data.dev_link_token });
  assert.equal(c.data.account_id, g2.account_id);
  const reuse = await W.call('POST', '/auth/email/confirm', { token: e.data.dev_link_token });
  assert.equal(reuse.status, 401, 'links are single-use');
  const taken = await W.call('POST', '/auth/upgrade', { provider: 'dev', subject: 'alice' }, g2.access_token);
  assert.equal(taken.status, 409, 'an identity links to one account');
  const google = await W.call('POST', '/auth/upgrade', { provider: 'google', id_token: 'x.y.z' }, g2.access_token);
  assert.equal(google.status, 501, 'Google answers not_configured without a client id');
});

await test('sessions: rotation, one per device, cap of 5, logout-all, ban', async () => {
  const W = world();
  const g = await W.guest('a');
  const r1 = await W.call('POST', '/auth/refresh', { refresh_token: g.refresh_token });
  assert.equal(r1.status, 200);
  const old = await W.call('POST', '/auth/refresh', { refresh_token: g.refresh_token });
  assert.equal(old.status, 401, 'old refresh token is dead after rotation');
  await W.call('POST', '/auth/upgrade', { provider: 'dev', subject: 'sess' }, r1.data.access_token);
  const toks = [];
  for (const d of ['b', 'c', 'd', 'e', 'f', 'g']) toks.push((await W.call('POST', '/auth/login', { provider: 'dev', subject: 'sess', device_id: d })).data);
  const live = W.env.DB.raw.prepare('SELECT COUNT(*) AS n FROM sessions WHERE account_id = ? AND revoked = 0').get(g.account_id).n;
  assert.equal(live, 5, 'at most 5 live sessions');
  const again = (await W.call('POST', '/auth/login', { provider: 'dev', subject: 'sess', device_id: 'g' })).data;
  assert.equal((await W.call('GET', '/player/state', undefined, toks[5].access_token)).status, 401, 'same device: older session revoked');
  await W.call('POST', '/auth/logout', { all: true }, again.access_token);
  assert.equal((await W.call('GET', '/player/state', undefined, again.access_token)).status, 401);
  assert.equal((await W.call('POST', '/auth/refresh', { refresh_token: again.refresh_token })).status, 401, 'logout-all revokes refresh tokens');
});

// ---------- dig ----------
await test('a roll with 0 refresh tokens is rejected; a replayed request id returns the original result', async () => {
  const W = world();
  const g = await W.guest();
  const t = g.access_token;
  const s = await W.state(t);
  const body = { board_id: s.boards[0].board_id, tool: 'pickaxe', request_id: W.rid(), expected_version: s.state_version };
  const first = await W.call('POST', '/dig/roll', body, t);
  assert.equal(first.status, 200, JSON.stringify(first));
  const second = await W.call('POST', '/dig/roll', body, t);
  assert.equal(second.data.replayed, true);
  assert.equal(second.data.seed, first.data.seed);
  assert.deepEqual(second.data.faces, first.data.faces);
  const after = await W.state(t);
  assert.equal(after.tokens.refresh_tokens, s.tokens.refresh_tokens - 1, 'charged once');
  assert.equal(W.env.DB.raw.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'roll'").get().n, 1, 'one audited roll');

  await W.call('POST', '/staging/tokens', { refresh_tokens: 0 }, t);
  const s2 = await W.state(t);
  const none = await W.act(t, '/dig/roll', { board_id: s2.boards[0].board_id, tool: 'pickaxe' });
  assert.equal(none.status, 409);
  assert.equal(none.error.code, 'no_refresh_tokens');
  const notOwned = await W.act(t, '/dig/roll', { board_id: s2.boards[0].board_id, tool: 'c4' });
  assert.equal(notOwned.status, 403);
  // Daily lazy grant.
  clock += 25 * HOUR;
  assert.equal((await W.call('GET', '/player/state', undefined, t)).status, 401, 'access token expires after 24h');
  const s3 = await W.state((await W.call('POST', '/auth/refresh', { refresh_token: g.refresh_token })).data.access_token);
  assert.equal(s3.tokens.refresh_tokens, 10);
  assert.equal(s3.tokens_granted, 10);
  clock -= 25 * HOUR;
});

await test('collect: only revealed treasure, once; pity pays out; boards advance on clear', async () => {
  const W = world();
  const g = await W.guest();
  const t = g.access_token;
  let s = await W.state(t);
  const board = s.boards[0];
  assert.equal(board.treasures.length, 0, 'unrevealed treasure is not sent');
  assert.ok(board.hidden_treasures > 0);
  assert.equal(JSON.stringify(s).includes('hidden_seed'), false, 'tile seeds never leave the server');
  const bogus = await W.act(t, '/dig/collect', { board_id: board.board_id, treasure_id: 't0' });
  assert.equal(bogus.status, 409);
  await W.call('POST', '/staging/tokens', { refresh_tokens: 500 }, t);
  await W.call('POST', '/staging/grant', { item: 'tool:c4', qty: 1 }, t);
  let collected = 0;
  let cleared = false;
  for (let i = 0; i < 60 && !cleared; i++) {
    s = await W.state(t);
    const b = s.boards.find((x) => x.world_id === 1);
    if (!b) break;
    const r = await W.act(t, '/dig/roll', { board_id: b.board_id, tool: 'c4' }, s.state_version);
    assert.equal(r.status, 200, JSON.stringify(r));
    for (const tr of r.data.treasures_revealed) {
      const c = await W.act(t, '/dig/collect', { board_id: b.board_id, treasure_id: tr.id });
      assert.equal(c.status, 200, JSON.stringify(c));
      collected++;
      const twice = await W.act(t, '/dig/collect', { board_id: b.board_id, treasure_id: tr.id });
      assert.equal(twice.error.code, 'treasure_already_collected');
    }
    cleared = r.data.board_cleared;
  }
  assert(cleared, 'board cleared');
  assert(collected > 0);
  s = await W.state(t);
  assert.equal(s.boards.find((x) => x.world_id === 1).board_index, 1, 'next board');
  assert(s.player.xp > 0);
  // Pity: at the threshold the next roll's first die is forced Lucky.
  await W.call('POST', '/staging/tokens', { pity_score: 99 }, t);
  s = await W.state(t);
  const r = await W.act(t, '/dig/roll', { board_id: s.boards[0].board_id, tool: 'pickaxe' }, s.state_version);
  assert.equal(r.data.faces[0].face, 'lucky');
  assert.equal(r.data.pity.forced_lucky, true);
  assert.equal(r.data.pity.score, 0);
});

await test('changing a dice face weight in config changes the next roll with no redeploy', async () => {
  const W = world();
  await W.call('POST', '/staging/seed');
  const admin = (await W.call('POST', '/staging/login', { handle: 'test_admin' })).data.access_token;
  const g = await W.guest();
  const faces = (await W.call('GET', '/admin/config', undefined, admin)).data.config.find((r) => r.key === 'dice_faces');
  const onlyMiss = JSON.parse(faces.value).map((f) => ({ ...f, weight: f.face === 'miss' ? 1 : 0 }));
  const set = await W.call('POST', '/admin/config', { key: 'dice_faces', value: onlyMiss }, admin);
  assert.equal(set.status, 200, JSON.stringify(set));
  const s = await W.state(g.access_token);
  for (let i = 0; i < 3; i++) {
    const r = await W.act(g.access_token, '/dig/roll', { board_id: s.boards[0].board_id, tool: 'pickaxe' });
    assert(r.data.faces.every((f) => f.face === 'miss'), JSON.stringify(r.data.faces));
  }
  // Non-admins cannot write config.
  assert.equal((await W.call('POST', '/admin/config', { key: 'dice_faces', value: [] }, g.access_token)).status, 403);
});

await test('a config change reaches a running client: config_version moves, public config re-fetch shows it; private keys hidden', async () => {
  const W = world();
  await W.call('POST', '/staging/seed');
  const admin = (await W.call('POST', '/staging/login', { handle: 'test_admin' })).data.access_token;
  const g = await W.guest();
  const before = await W.call('GET', '/config/public');
  assert.equal(before.data.config.admin_accounts, undefined);
  assert.equal(before.data.config.worlds, undefined);
  clock += 1000;
  await W.call('POST', '/admin/config', { key: 'announcements', value: [{ id: 'a1', title: 'Hi', body: 'Event live' }] }, admin);
  const any = await W.call('GET', '/mail', undefined, g.access_token);
  assert(any.meta.config_version > before.meta.config_version, 'every response carries the newer config_version');
  assert.equal(any.data.announcements[0].id, 'a1', 'announcements arrive without a deploy');
  const after = await W.call('GET', '/config/public');
  assert.equal(after.data.config.announcements[0].title, 'Hi');
  // Kill switch: a system off server-side answers 503 with its message.
  await W.call('POST', '/admin/config', { key: 'feature.dig', value: { enabled: false, disabled_message: 'Back soon' } }, admin);
  const s = await W.state(g.access_token);
  const off = await W.act(g.access_token, '/dig/roll', { board_id: s.boards[0].board_id, tool: 'pickaxe' });
  assert.equal(off.status, 503);
  assert.equal(off.error.message, 'Back soon');
  // Rollout: a value for some accounts only, stable per account.
  await W.call('POST', '/admin/config', { key: 'meta_form', value: 'guild_base', rollout_value: 'ship', rollout_pct: 50 }, admin);
  let ship = 0;
  for (let i = 0; i < 16; i++) {
    const p = await W.guest(`r${i}`);
    const st = await W.state(p.access_token);
    assert.equal(st.meta_form, S.rolloutBucket(p.account_id, 'meta_form') < 50 ? 'ship' : 'guild_base');
    if (st.meta_form === 'ship') ship++;
  }
  assert(ship > 0 && ship < 16, `rollout split (${ship}/16)`);
  clock += 1000;
});

await test('client version gate: force below min, soft when behind current, per platform', async () => {
  const W = world();
  await W.call('POST', '/staging/seed');
  const admin = (await W.call('POST', '/staging/login', { handle: 'test_admin' })).data.access_token;
  await W.call('POST', '/admin/config', { key: 'client_versions', value: { web: { min: '1.0.0', current: '1.2.0' }, ios: { min: '0.5.0', current: '0.5.0' } } }, admin);
  const h = (v, p) => W.call('GET', '/health', undefined, undefined, { 'X-Client-Version': v, 'X-Platform': p });
  assert.equal((await h('0.9.9', 'web')).meta.client.update, 'force');
  assert.equal((await h('1.1.0', 'web')).meta.client.update, 'soft');
  assert.equal((await h('1.2.0', 'web')).meta.client.update, null);
  assert.equal((await h('0.9.9', 'ios')).meta.client.update, null);
});

// ---------- saves ----------
await test('two clients racing a save: one succeeds, one gets 409 with fresh state', async () => {
  const W = world();
  const g = await W.guest();
  const s = await W.state(g.access_token);
  const body = (k) => ({ settings: { k }, request_id: W.rid(), expected_version: s.state_version });
  const [a, b] = await Promise.all([W.call('POST', '/player/state', body('A'), g.access_token), W.call('POST', '/player/state', body('B'), g.access_token)]);
  const ok = [a, b].filter((r) => r.status === 200);
  const conflict = [a, b].filter((r) => r.status === 409);
  assert.equal(ok.length, 1);
  assert.equal(conflict.length, 1);
  assert.equal(conflict[0].error.state.state_version, s.state_version + 1, 'fresh state attached');
  // Client-supplied amounts are ignored: only settings are writable.
  const cheat = await W.call('POST', '/player/state', { settings: {}, currencies: { gems: 999999 }, request_id: W.rid(), expected_version: s.state_version + 1 }, g.access_token);
  assert.equal(cheat.status, 200);
  assert.equal((await W.state(g.access_token)).currencies.gems, s.currencies.gems);
});

await test('offline earnings after 12h equal the 8h cap, never more; Vault cap respected; future clock clamps', async () => {
  const W = world();
  const g = await W.guest();
  const t = g.access_token;
  const s0 = await W.state(t);
  // Same tiles, 8h vs 12h away: identical summaries.
  const db = W.env.DB.raw;
  db.prepare('UPDATE players SET idle_accrued_at = ? WHERE account_id = ?').run(clock - 8 * HOUR, g.account_id);
  const eight = (await W.state(t)).idle_summary;
  db.prepare('UPDATE players SET idle_accrued_at = ? WHERE account_id = ?').run(clock - 12 * HOUR, g.account_id);
  const twelve = (await W.state(t)).idle_summary;
  assert.equal(eight.offline_seconds, 28_800);
  assert.equal(twelve.offline_seconds, 28_800);
  assert.equal(twelve.elapsed_seconds, 43_200);
  assert.deepEqual(twelve.resources, eight.resources);
  assert(Object.values(twelve.resources).some((v) => v > 0), 'tiles produced something');
  // Vault cap: scraps capped at the vault cap.
  const cap = s0.caps.scraps;
  db.prepare("UPDATE currencies SET amount = ? WHERE account_id = ? AND currency = 'scraps'").run(cap - 1, g.account_id);
  db.prepare("INSERT OR IGNORE INTO currencies (account_id, currency, amount) VALUES (?, 'scraps', ?)").run(g.account_id, cap - 1);
  db.prepare('UPDATE players SET idle_accrued_at = ? WHERE account_id = ?').run(clock - 12 * HOUR, g.account_id);
  const capped = await W.state(t);
  assert.equal(capped.currencies.scraps, cap);
  assert(capped.idle_summary.capped_amounts.scraps > 0);
  // Clock skew: last seen in the future pays nothing.
  db.prepare('UPDATE players SET idle_accrued_at = ? WHERE account_id = ?').run(clock + 5 * HOUR, g.account_id);
  assert.equal((await W.state(t)).idle_summary, null);
});

await test('overflow and gold cap follow config (discard / convert_to_scraps)', async () => {
  const W = world();
  await W.call('POST', '/staging/seed');
  const admin = (await W.call('POST', '/staging/login', { handle: 'test_admin' })).data.access_token;
  const g = await W.guest();
  await W.call('POST', '/admin/config', { key: 'gold_cap', value: { enabled: true, value: 310 } }, admin);
  await W.call('POST', '/admin/config', { key: 'overflow', value: { mode: 'convert_to_scraps', scraps_per_unit: { gold: 0.1 } } }, admin);
  W.env.DB.raw.prepare('UPDATE players SET idle_accrued_at = ? WHERE account_id = ?').run(clock - 8 * HOUR, g.account_id);
  const s = await W.state(g.access_token);
  assert.equal(s.currencies.gold, 310);
  assert.equal(s.caps.gold, 310);
  assert(s.idle_summary.capped_amounts.gold > 0);
  assert(s.idle_summary.converted_scraps > 0);
});

await test('old save (schema v1) loads and migrates to current on login', async () => {
  const W = world();
  const g = await W.guest();
  const t = g.access_token;
  const s = await W.state(t);
  const r = await W.call('POST', '/staging/set-save-schema', {}, t);
  assert.equal(r.status, 200, JSON.stringify(r));
  const db = W.env.DB.raw;
  db.prepare('DELETE FROM tokens WHERE account_id = ?').run(g.account_id);
  const v1 = JSON.parse(db.prepare('SELECT state FROM boards WHERE account_id = ?').get(g.account_id).state);
  assert(Array.isArray(v1.hp) && v1.cells === undefined, 'board is in the v1 shape');
  const m = await W.state(t);
  assert.equal(m.migrated_from, 1);
  assert.equal(m.player.schema_version, 2);
  assert.deepEqual(m.tools.map((x) => x.tool_id), ['pickaxe']);
  assert.ok(m.tokens);
  assert.deepEqual(m.boards[0].cells.map((c) => c.hp), s.boards[0].cells.map((c) => c.hp));
  const roll = await W.act(t, '/dig/roll', { board_id: m.boards[0].board_id, tool: 'pickaxe' });
  assert.equal(roll.status, 200, 'migrated save plays');
});

// ---------- base, timers, potions ----------
await test('base: unlock with rising cost, upgrade, excavate -> chest -> open, potions, server clock only', async () => {
  const W = world();
  const g = await W.guest();
  const t = g.access_token;
  let s = await W.state(t);
  const gold0 = s.currencies.gold;
  const preview = s.next_unlock_cost;
  const u1 = await W.act(t, '/base/tile/unlock', { x: 0, y: 0, type: 'excavate' });
  assert.equal(u1.status, 200, JSON.stringify(u1));
  assert.deepEqual(u1.data.cost, preview, 'the previewed unlock cost is what was charged');
  const sPrev = await W.state(t);
  assert.ok(sPrev.tiles.every((x) => x.upgrade_cost && x.base_rate_per_hour), 'each tile carries its upgrade cost and nominal rate');
  const u2 = await W.act(t, '/base/tile/unlock', { x: 1, y: 0, type: 'vault' });
  assert(u2.data.cost.amount > u1.data.cost.amount, 'cost rises');
  assert.equal((await W.act(t, '/base/tile/unlock', { x: 1, y: 0, type: 'vault' })).error.code, 'tile_occupied');
  assert.equal((await W.act(t, '/base/tile/unlock', { x: 2, y: 0, type: 'guardhouse' })).status, 503, 'phase-2 tile behind its flag');
  s = await W.state(t);
  assert.equal(s.currencies.gold, gold0 - u1.data.cost.amount - u2.data.cost.amount);
  await W.call('POST', '/staging/grant', { item: 'gold', qty: 200 }, t);
  const upPreview = (await W.state(t)).tiles.find((x) => x.tile_id === u1.data.tile_id).upgrade_cost;
  const up = await W.act(t, '/base/tile/upgrade', { tile_id: u1.data.tile_id });
  assert.deepEqual(up.data.cost, upPreview, 'the previewed upgrade cost is what was charged');
  assert.equal(up.data.level, 2);
  assert.equal((await W.act(t, '/base/tile/upgrade', { tile_id: u1.data.tile_id })).error.code, 'insufficient_funds');

  s = await W.state(t);
  const ex = s.timers.find((x) => x.kind === 'excavate');
  const early = await W.act(t, '/timers/claim', { timer_id: ex.timer_id });
  assert.equal(early.error.code, 'timer_not_ready', 'client clock is never trusted');
  clock += 2 * HOUR;
  const found = await W.act(t, '/timers/claim', { timer_id: ex.timer_id });
  assert.equal(found.status, 200, JSON.stringify(found));
  assert.ok(found.data.found_chest);
  await W.call('POST', '/staging/grant', { item: 'potion_instant:instant', qty: 1 }, t);
  const inst = await W.act(t, '/potions/use', { potion: 'instant', timer_id: found.data.open_timer.timer_id });
  assert.equal(inst.data.ends_at, clock);
  const opened = await W.act(t, '/timers/claim', { timer_id: found.data.open_timer.timer_id });
  assert.equal(opened.status, 200, JSON.stringify(opened));
  assert.equal((await W.act(t, '/potions/use', { potion: 'instant', timer_id: found.data.open_timer.timer_id })).status, 409);
  clock -= 2 * HOUR;
});

// ---------- raids, staging path ----------
await test('staging path: roll -> collect -> upgrade -> raid -> raid-report mail; snapshot isolates the live base', async () => {
  const W = world();
  const seeded = await W.call('POST', '/staging/seed');
  assert.equal(seeded.status, 200, JSON.stringify(seeded));
  const atk = (await W.call('POST', '/staging/login', { handle: 'test_l5' })).data.access_token;
  const def = (await W.call('POST', '/staging/login', { handle: 'test_def_l5' })).data.access_token;
  let s = await W.state(atk);
  assert.equal(s.player.level, 5);
  assert(s.tools.some((x) => x.tool_id === 'hammer'));
  assert(s.inventory.some((i) => i.item_type === 'potion_haste'));
  // roll until a treasure shows, then collect it
  let got = false;
  for (let i = 0; i < 40 && !got; i++) {
    s = await W.state(atk);
    const r = await W.act(atk, '/dig/roll', { board_id: s.boards[0].board_id, tool: 'hammer' }, s.state_version);
    assert.equal(r.status, 200, JSON.stringify(r));
    if (r.data.treasures_revealed.length) {
      const c = await W.act(atk, '/dig/collect', { board_id: s.boards[0].board_id, treasure_id: r.data.treasures_revealed[0].id });
      assert.equal(c.status, 200);
      got = true;
    }
  }
  assert(got, 'collected a treasure');
  s = await W.state(atk);
  assert.equal((await W.act(atk, '/base/tile/upgrade', { tile_id: s.tiles.find((x) => x.type === 'excavate').tile_id })).status, 200);

  const targets = await W.call('GET', '/raids/targets', undefined, atk);
  const target = targets.data.targets.find((x) => x.handle === 'test_def_l5');
  assert(target, 'seeded defender is matchable');
  const defBefore = await W.state(def);
  const start = await W.act(atk, '/raids/start', { defender_id: target.defender_id });
  assert.equal(start.status, 200, JSON.stringify(start));
  assert.equal(JSON.stringify(start.data.snapshot).includes('hidden_seed'), false);
  const defMid = await W.call('GET', '/player/state', undefined, def);
  assert.deepEqual(defMid.data.tiles, defBefore.tiles, 'live base untouched during the raid');
  assert.deepEqual(defMid.data.currencies, defBefore.currencies);
  // The defender keeps playing mid-raid; the raid still resolves against the snapshot.
  assert.equal((await W.act(def, '/base/tile/upgrade', { tile_id: defBefore.tiles.find((x) => x.type === 'excavate').tile_id })).status, 200);
  const defPre = await W.state(def);
  const tiles = start.data.snapshot.tiles.slice(0, start.data.max_actions).map((x) => ({ tile_id: x.tile_id }));
  const res = await W.act(atk, '/raids/resolve', { raid_id: start.data.raid_id, actions: tiles });
  assert.equal(res.status, 200, JSON.stringify(res));
  assert.equal(res.data.outcome.sim.hits.length, tiles.length);
  const mail = await W.call('GET', '/mail', undefined, def);
  assert.equal(mail.meta.has_unread, true);
  const report = mail.data.mail.find((m) => m.kind === 'raid_report');
  assert(report, 'defender got a raid report');
  assert.deepEqual(Object.keys(report.payload).sort(), ['attacker_handle', 'loot_lost', 'penalty', 'raid_id', 'revenge_target_id']);
  assert.equal(report.payload.attacker_handle, 'test_l5');
  assert.deepEqual(report.payload.loot_lost, res.data.outcome.loot_taken);
  const defAfter = await W.state(def);
  for (const [c, v] of Object.entries(res.data.outcome.loot_taken)) assert.equal(defAfter.currencies[c], defPre.currencies[c] - v, `defender lost ${c}`);
  // Cooldowns, no repeat target, revenge allowed.
  assert.equal((await W.act(atk, '/raids/start', { defender_id: target.defender_id })).status, 409);
  const read = await W.call('POST', '/mail/read', { mail_id: report.mail_id }, def);
  assert.equal(read.status, 200);
  // Defender dispels a penalty if any tile was hit.
  if (report.payload.penalty.tile_ids.length) {
    const st = await W.state(def);
    const pen = st.timers.find((x) => x.kind === 'raid_penalty');
    const d = await W.act(def, '/potions/use', { potion: 'dispel', timer_id: pen.timer_id });
    assert.equal(d.status, 200, JSON.stringify(d));
  }
});

await test('raids: protection window, expiry, raid-me staging tool, flag off by default', async () => {
  const W = world();
  const fresh = await W.guest();
  const t = fresh.access_token;
  assert.equal((await W.call('GET', '/raids/targets', undefined, t)).status, 503, 'raiding ships off');
  await W.call('POST', '/staging/seed');
  const atk = (await W.call('POST', '/staging/login', { handle: 'test_l1' })).data.access_token;
  const list = (await W.call('GET', '/raids/targets', undefined, atk)).data.targets;
  assert(!list.some((x) => x.defender_id === fresh.account_id), 'new players are protected');
  assert.equal((await W.act(atk, '/raids/start', { defender_id: fresh.account_id })).error.code, 'target_not_eligible');
  const target = list.find((x) => x.handle === 'test_def_l1');
  const start = await W.act(atk, '/raids/start', { defender_id: target.defender_id });
  clock += 31 * 60_000;
  const late = await W.act(atk, '/raids/resolve', { raid_id: start.data.raid_id, actions: [] });
  assert.equal(late.error.code, 'raid_expired');
  clock -= 31 * 60_000;
  const me = await W.call('POST', '/staging/raid-me', {}, t);
  assert.equal(me.status, 200, JSON.stringify(me));
  const mail = await W.call('GET', '/mail', undefined, t);
  assert(mail.data.mail.some((m) => m.kind === 'raid_report'));
});

await test('guard upkeep: paid on schedule, unpaid stands the guard down (login and cron)', async () => {
  const W = world();
  await W.call('POST', '/staging/seed');
  const login = (await W.call('POST', '/staging/login', { handle: 'test_def_l1' })).data;
  let def = login.access_token;
  let rt = login.refresh_token;
  const renew = async () => {
    const r = (await W.call('POST', '/auth/refresh', { refresh_token: rt })).data;
    rt = r.refresh_token;
    def = r.access_token;
  };
  let s = await W.state(def);
  assert.equal(s.guards.length, 2);
  const gold = s.currencies.gold;
  clock += 25 * HOUR;
  await renew();
  s = await W.state(def);
  assert.equal(s.upkeep.paid, 20);
  assert.equal(s.currencies.gold >= gold - 20, true);
  W.env.DB.raw.prepare("UPDATE currencies SET amount = 0 WHERE currency = 'gold'").run();
  clock += 25 * HOUR;
  const stats = await S.runCron(W.env, clock);
  assert(stats.upkeep_accounts >= 1);
  await renew();
  s = await W.state(def);
  assert(s.guards.every((g) => g.active === 0), 'stood down');
  clock -= 50 * HOUR;
});

// ---------- limits, admin, lifecycle ----------
await test('rate limit: burst then 429', async () => {
  const W = world();
  const g = await W.guest();
  let limited = 0;
  for (let i = 0; i < 125; i++) if ((await W.call('GET', '/mail/unread_count', undefined, g.access_token)).status === 429) limited++;
  assert(limited >= 4, `limited ${limited}`);
  clock += 120_000;
  assert.equal((await W.call('GET', '/mail/unread_count', undefined, g.access_token)).status, 200, 'refills');
});

await test('admin: grant, ban revokes sessions, events, flagged queue, status page', async () => {
  const W = world();
  await W.call('POST', '/staging/seed');
  const admin = (await W.call('POST', '/staging/login', { handle: 'test_admin' })).data.access_token;
  const g = await W.guest();
  const other = await W.guest('x');
  assert.equal((await W.call('POST', '/admin/grant', { account_id: g.account_id, item: 'gems', qty: 7 }, g.access_token)).status, 403);
  const before = (await W.state(g.access_token)).currencies.gems;
  await W.call('POST', '/admin/grant', { account_id: g.account_id, item: 'gems', qty: 7 }, admin);
  assert.equal((await W.state(g.access_token)).currencies.gems, before + 7);
  await W.call('POST', '/player/report', { account_id: other.account_id }, g.access_token);
  assert.equal((await W.call('GET', '/admin/flagged', undefined, admin)).data.players[0].account_id, other.account_id);
  await W.call('POST', '/admin/ban', { account_id: other.account_id }, admin);
  assert.equal((await W.call('GET', '/player/state', undefined, other.access_token)).status, 401);
  assert.equal((await W.call('POST', '/auth/refresh', { refresh_token: other.refresh_token })).status, 401);
  const gs = await W.state(g.access_token);
  await W.act(g.access_token, '/dig/roll', { board_id: gs.boards[0].board_id, tool: 'pickaxe' });
  assert.equal((await W.call('GET', '/admin/events?type=roll', undefined, admin)).data.events.length, 1);
  const st = await W.call('GET', '/status');
  assert.equal(st.data.environment, 'staging');
  assert(st.data.row_counts.accounts > 0);
  assert.equal(typeof st.data.config_version, 'number');
});

await test('delete: soft delete, export first; purged after 30 days by cron', async () => {
  const W = world();
  const g = await W.guest();
  const ex = await W.call('GET', '/auth/export', undefined, g.access_token);
  assert.equal(ex.data.state.account.account_id, g.account_id);
  assert(Array.isArray(ex.data.boards));
  await W.call('POST', '/auth/delete', {}, g.access_token);
  assert.equal((await W.call('GET', '/player/state', undefined, g.access_token)).status, 401);
  const row = W.env.DB.raw.prepare('SELECT status, handle FROM accounts WHERE account_id = ?').get(g.account_id);
  assert.equal(row.status, 'deleted');
  assert.equal(row.handle, null);
  await S.runCron(W.env, clock + 29 * 24 * HOUR);
  assert.ok(W.env.DB.raw.prepare('SELECT 1 FROM players WHERE account_id = ?').get(g.account_id), 'kept 30 days');
  await S.runCron(W.env, clock + 31 * 24 * HOUR);
  assert.equal(W.env.DB.raw.prepare('SELECT 1 FROM accounts WHERE account_id = ?').get(g.account_id), undefined);
  assert.equal(W.env.DB.raw.prepare('SELECT 1 FROM players WHERE account_id = ?').get(g.account_id), undefined);
});

await test('handles: rules, first change free then gems, reserved and test_ prefix refused', async () => {
  const W = world();
  const g = await W.guest();
  const t = g.access_token;
  assert.equal((await W.act(t, '/player/handle', { handle: 'ab' })).error.code, 'handle_length');
  assert.equal((await W.act(t, '/player/handle', { handle: 'TheAdmin' })).error.code, 'handle_reserved');
  assert.equal((await W.act(t, '/player/handle', { handle: 'test_me' })).error.code, 'handle_reserved');
  const gems = (await W.state(t)).currencies.gems;
  assert.equal((await W.act(t, '/player/handle', { handle: 'Digger1' })).data.cost_gems, 0);
  assert.equal((await W.act(t, '/player/handle', { handle: 'Digger2' })).error.code, 'insufficient_funds');
  await W.call('POST', '/staging/grant', { item: 'gems', qty: 100 }, t);
  assert.equal((await W.act(t, '/player/handle', { handle: 'Digger2' })).data.cost_gems, 50);
  assert.equal((await W.state(t)).currencies.gems, gems + 100 - 50);
});

await test('shop stub: in-game prices deduct, cash items only with monetisation on (provider stub)', async () => {
  const W = world();
  await W.call('POST', '/staging/seed');
  const admin = (await W.call('POST', '/staging/login', { handle: 'test_admin' })).data.access_token;
  const g = await W.guest();
  const shop = await W.call('GET', '/shop', undefined, g.access_token);
  assert(shop.data.offers.every((o) => o.price.currency !== 'cash'));
  const offer = shop.data.offers.find((o) => o.price.currency === 'gems');
  const before = (await W.state(g.access_token)).currencies.gems;
  const b = await W.act(g.access_token, '/shop/buy', { item_id: offer.item_id });
  assert.equal(b.status, 200, JSON.stringify(b));
  assert.equal((await W.state(g.access_token)).currencies.gems, before - offer.price.amount);
  await W.call('POST', '/admin/config', { key: 'feature.monetisation', value: { enabled: true, disabled_message: '' } }, admin);
  await W.call('POST', '/admin/config', { key: 'shop', value: { rotation_size: 10, items: [{ item_id: 'gems_100', grant: { kind: 'currency', currency: 'gems', amount: 100 }, price: { currency: 'cash', amount: 199 } }] } }, admin);
  const cash = await W.act(g.access_token, '/shop/buy', { item_id: 'gems_100' });
  assert.equal(cash.status, 200, JSON.stringify(cash));
  assert.equal(W.env.DB.raw.prepare("SELECT provider FROM purchases WHERE item_id = 'gems_100'").get().provider, 'stub');
});

await test('prod: staging tools, seed and console refuse; status needs admin; dev provider unknown', async () => {
  const W = world('prod');
  assert.equal((await W.call('POST', '/staging/seed')).status, 404, 'seed refuses the prod binding');
  assert.equal((await W.call('POST', '/staging/login', { handle: 'test_l1' })).status, 404);
  const g = await W.guest();
  assert.equal((await W.call('POST', '/staging/tokens', { refresh_tokens: 5 }, g.access_token)).status, 404);
  assert.equal((await W.call('GET', '/status')).status, 401);
  assert.equal((await W.call('GET', '/status', undefined, g.access_token)).status, 403);
  assert.equal((await W.call('GET', '/')).html, undefined);
  assert.equal((await W.call('POST', '/auth/upgrade', { provider: 'dev', subject: 'x' }, g.access_token)).status, 404);
  assert.equal((await W.call('POST', '/auth/upgrade', { provider: 'email', email: 'a@b.co' }, g.access_token)).status, 501);
  const keyed = world('prod');
  keyed.env.ADMIN_KEY = 'k_secret';
  assert.equal((await keyed.call('GET', '/status', undefined, undefined, { 'X-Admin-Key': 'k_secret' })).status, 200);
});

await test('staging console page is served on staging', async () => {
  const W = world();
  const r = await W.call('GET', '/');
  assert.match(r.html, /Prospectors staging/);
});

console.log(`\n${passed} tests passed`);
