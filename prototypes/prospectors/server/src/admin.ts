// Admin endpoints (BRIEF 8), staging-only test tools and seed data (BRIEF 13), status page.
import { authenticate, createAccount, sessionStmts } from './auth';
import { newTileStmts } from './base';
import { invalidateConfig, loadConfig } from './config';
import type { Config } from './config';
import { auditStmt, touchVersion } from './context';
import type { Ctx } from './context';
import { PRIVATE_KEYS } from './defaults';
import { currencyStmts, itemStmt } from './economy';
import { resolveRaid, startRaid } from './raids';
import type { RaidCfg } from './raids';
import { newPlayerStmts } from './state';
import { newGuardStmts } from './timers';
import { ApiError, bad, environmentOf, int, isObject, parseJson, str, uuid } from './util';
import type { D1Like, D1Stmt, Env } from './util';

const TABLES = ['accounts', 'sessions', 'players', 'currencies', 'base_tiles', 'inventory', 'tools', 'player_tools', 'boards', 'timers', 'tokens', 'guards', 'raids', 'mail', 'config', 'events', 'audit_log', 'requests', 'purchases', 'errors'];

/** Admin = an allow-listed account (config admin_accounts) or the ADMIN_KEY Worker secret. */
export async function requireAdmin(env: Env, request: Request, cfg: Config, now: number): Promise<string | null> {
  const key = request.headers.get('X-Admin-Key') ?? /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '')?.[1];
  if (env.ADMIN_KEY && key === env.ADMIN_KEY) return null;
  const accountId = await authenticate(env, request, now);
  if (!(cfg.get<string[]>('admin_accounts') ?? []).includes(accountId)) throw new ApiError(403, 'not_admin');
  return accountId;
}

export function requireNonProd(env: Env): void {
  if (environmentOf(env) === 'prod') throw new ApiError(404, 'not_found');
}

/** Every row of an account's game data (reset and the 30-day purge of deleted accounts). */
export function purgeGameStmts(db: D1Like, id: string): D1Stmt[] {
  return [
    ...['currencies', 'base_tiles', 'inventory', 'player_tools', 'boards', 'timers', 'tokens', 'guards', 'requests', 'purchases'].map((t) => db.prepare(`DELETE FROM ${t} WHERE account_id = ?`).bind(id)),
    db.prepare('DELETE FROM mail WHERE recipient_id = ?').bind(id),
    db.prepare('DELETE FROM players WHERE account_id = ?').bind(id),
  ];
}

export function purgeAccountStmts(db: D1Like, id: string): D1Stmt[] {
  return [
    ...purgeGameStmts(db, id),
    db.prepare('DELETE FROM raids WHERE attacker_id = ?1 OR defender_id = ?1').bind(id),
    db.prepare('DELETE FROM sessions WHERE account_id = ?').bind(id),
    db.prepare('DELETE FROM events WHERE account_id = ?').bind(id),
    db.prepare('UPDATE audit_log SET account_id = NULL WHERE account_id = ?').bind(id),
    db.prepare('DELETE FROM accounts WHERE account_id = ?').bind(id),
  ];
}

/** Grants without caps (admin / staging). item: a currency name, tool:<id>, guard, or <item_type>:<item_id>. */
export function grantStmts(db: D1Like, cfg: Config, accountId: string, item: string, qty: number, now: number): D1Stmt[] {
  if (!Number.isInteger(qty) || qty <= 0 || qty > 1_000_000) throw bad('invalid_qty');
  if (item.startsWith('tool:')) return [db.prepare('INSERT OR IGNORE INTO player_tools (account_id, tool_id, level) VALUES (?, ?, 1)').bind(accountId, item.slice(5))];
  if (item === 'guard') return Array.from({ length: Math.min(qty, 20) }, () => newGuardStmts(db, cfg, accountId, 5, 20, now).statements).flat();
  if (item.includes(':')) {
    const [type, id] = item.split(':');
    return [itemStmt(db, accountId, type, id, qty)];
  }
  if (!/^[a-z_]{2,30}$/.test(item)) throw bad('invalid_item');
  return currencyStmts(db, accountId, { [item]: qty });
}

// ---------- seed (BRIEF 13) ----------

interface Profile {
  handle: string;
  level: number;
  tools: string[];
  extraTiles: { x: number; y: number; type: string; level: number }[];
  currencies: Record<string, number>;
  items: [string, string, number][];
  guards: number;
}

const PROFILES: Profile[] = [1, 5, 10].flatMap((level) => {
  const tools = level >= 10 ? ['pickaxe', 'hammer', 'c4'] : level >= 5 ? ['pickaxe', 'hammer'] : ['pickaxe'];
  const lv = (n: number): number => Math.max(1, Math.min(n, level));
  const tiles = [
    { x: 5, y: 3, type: 'market', level: lv(2) },
    { x: 5, y: 4, type: 'pedestal', level: 1 },
    { x: 4, y: 4, type: 'guardhouse', level: lv(2) },
    { x: 2, y: 3, type: 'excavate', level: lv(3) },
  ];
  const items: [string, string, number][] = [['potion_haste', 'haste', 3], ['potion_instant', 'instant', 2], ['potion_dispel', 'dispel', 2], ['relic_piece', 'shard', level], ['scrap', 'bolt', 10 * level]];
  const currencies = { gold: 1000 * level, gems: 50 * level, scraps: 100 * level };
  return [
    { handle: `test_l${level}`, level, tools, extraTiles: tiles, currencies, items, guards: 0 },
    { handle: `test_def_l${level}`, level, tools, extraTiles: tiles, currencies, items, guards: 2 },
  ];
});
const ADMIN_PROFILE: Profile = { handle: 'test_admin', level: 1, tools: ['pickaxe'], extraTiles: [], currencies: {}, items: [], guards: 0 };

/** Seeded account: created a week ago (outside new-player protection), with a built base. */
async function seedAccountStmts(env: Env, cfg: Config, p: Profile, now: number, accountId?: string): Promise<{ account_id: string; statements: D1Stmt[] }> {
  const db = env.DB;
  const created = now - 7 * 86_400_000;
  let id: string;
  let statements: D1Stmt[];
  if (accountId) {
    id = accountId;
    statements = [...purgeGameStmts(db, id), ...newPlayerStmts(db, cfg, id, p.handle, created)];
  } else {
    const acc = await createAccount(env, cfg, now, { handle: p.handle, createdAt: created });
    id = acc.account_id;
    statements = acc.statements;
  }
  const xpPer = cfg.get<{ xp_per_level: number }>('levels').xp_per_level;
  statements.push(db.prepare('UPDATE players SET level = ?, xp = ?, idle_accrued_at = ? WHERE account_id = ?').bind(p.level, (p.level - 1) * xpPer, now, id));
  for (const t of p.extraTiles) statements.push(...newTileStmts(db, cfg, id, t.x, t.y, t.type, created, t.level).statements);
  statements.push(db.prepare("UPDATE base_tiles SET level = ? WHERE account_id = ? AND type IN ('vault', 'workshop')").bind(Math.max(1, Math.floor(p.level / 2)), id));
  for (const tool of p.tools) statements.push(db.prepare('INSERT OR IGNORE INTO player_tools (account_id, tool_id, level) VALUES (?, ?, 1)').bind(id, tool));
  statements.push(...currencyStmts(db, id, p.currencies));
  for (const [type, item, qty] of p.items) statements.push(itemStmt(db, id, type, item, qty));
  if (p.guards > 0) {
    for (let i = 0; i < p.guards; i++) {
      const g = newGuardStmts(db, cfg, id, 4 + p.level, 10 * p.level, now);
      statements.push(...g.statements, db.prepare("UPDATE guards SET tile_id = (SELECT tile_id FROM base_tiles WHERE account_id = ? AND type = 'guardhouse' LIMIT 1) WHERE guard_id = ?").bind(id, g.guard_id));
    }
  }
  return { account_id: id, statements };
}

/** Creates or resets every test_ account. Refuses on prod. Also switches staging's raiding flag on. */
export async function seed(env: Env, now: number): Promise<Record<string, unknown>> {
  requireNonProd(env);
  const db = env.DB;
  const cfg = await loadConfig(db, now, null);
  const out: Record<string, string> = {};
  for (const p of [...PROFILES, ADMIN_PROFILE]) {
    const existing = await db.prepare('SELECT account_id FROM accounts WHERE handle = ?').bind(p.handle).first<{ account_id: string }>();
    if (existing) {
      // Fresh account rows (sessions, raids, mail) so every test path starts clean.
      await db.batch(purgeAccountStmts(db, existing.account_id));
    }
    const s = await seedAccountStmts(env, cfg, p, now);
    await db.batch(s.statements);
    out[p.handle] = s.account_id;
  }
  await db.batch([
    db.prepare('UPDATE config SET value = ?, updated_at = ? WHERE key = ?').bind(JSON.stringify([out.test_admin]), now, 'admin_accounts'),
    db.prepare('UPDATE config SET value = ?, updated_at = ? WHERE key = ?').bind(JSON.stringify({ enabled: true, disabled_message: 'Raiding is not open yet.' }), now, 'feature.raiding'),
  ]);
  invalidateConfig();
  return { seeded: out };
}

// ---------- staging-only tools ----------

export async function stagingLogin(env: Env, cfg: Config, body: Record<string, unknown>, now: number): Promise<Record<string, unknown>> {
  requireNonProd(env);
  const handle = str(body, 'handle', 40);
  if (!handle.startsWith('test_')) throw bad('test_accounts_only');
  const acc = await env.DB.prepare("SELECT account_id FROM accounts WHERE handle = ? AND status = 'active'").bind(handle).first<{ account_id: string }>();
  if (!acc) throw new ApiError(404, 'no_such_test_account', 'Run the seed first');
  const s = await sessionStmts(env, cfg, acc.account_id, `staging:${typeof body.device_id === 'string' ? body.device_id : 'console'}`, now);
  await env.DB.batch(s.statements);
  return { ...s.tokens, handle };
}

export async function staging(ctx: Ctx, action: string): Promise<Record<string, unknown>> {
  requireNonProd(ctx.env);
  const db = ctx.db;
  const me = ctx.accountId;
  const write = async (statements: D1Stmt[], result: Record<string, unknown>): Promise<Record<string, unknown>> => {
    await db.batch([...statements, touchVersion(db, me), auditStmt(db, me, `staging_${action}`, null, result, ctx.now)]);
    return result;
  };
  switch (action) {
    case 'fast-forward': {
      const id = str(ctx.body, 'timer_id');
      const t = await db.prepare('SELECT kind, payload FROM timers WHERE timer_id = ? AND account_id = ? AND claimed_at IS NULL').bind(id, me).first<{ kind: string; payload: string }>();
      if (!t) throw new ApiError(404, 'timer_not_found');
      const s = [db.prepare('UPDATE timers SET ends_at = ? WHERE timer_id = ?').bind(ctx.now, id)];
      const tileId = parseJson<{ tile_id?: string }>(t.payload, {}).tile_id;
      if (t.kind === 'excavate' && tileId) s.push(db.prepare('UPDATE base_tiles SET timer_ends_at = ? WHERE tile_id = ?').bind(ctx.now, tileId));
      return write(s, { timer_id: id, ends_at: ctx.now });
    }
    case 'grant':
      return write(grantStmts(db, ctx.cfg, me, str(ctx.body, 'item', 60), int(ctx.body, 'qty'), ctx.now), { granted: ctx.body.item, qty: ctx.body.qty });
    case 'tokens': {
      const s: D1Stmt[] = [];
      if (typeof ctx.body.refresh_tokens === 'number') s.push(db.prepare('UPDATE tokens SET refresh_tokens = ?, last_grant_at = ? WHERE account_id = ?').bind(Math.max(0, Math.floor(ctx.body.refresh_tokens)), ctx.now, me));
      if (typeof ctx.body.pity_score === 'number') s.push(db.prepare('UPDATE tokens SET pity_score = ? WHERE account_id = ?').bind(Math.max(0, Math.floor(ctx.body.pity_score)), me));
      return write(s, { refresh_tokens: ctx.body.refresh_tokens ?? null, pity_score: ctx.body.pity_score ?? null });
    }
    case 'offline': {
      // Pretend the player has been away for `hours` (idle + token grant paths).
      const hours = int(ctx.body, 'hours');
      const ms = hours * 3_600_000;
      return write([db.prepare('UPDATE players SET idle_accrued_at = ? WHERE account_id = ?').bind(ctx.now - ms, me)], { away_hours: hours });
    }
    case 'clear-cooldowns':
      return write([db.prepare('UPDATE players SET raid_cooldown_ends_at = 0, raid_shield_ends_at = 0 WHERE account_id = ?').bind(me)], { cleared: true });
    case 'reset': {
      const acc = await db.prepare('SELECT handle FROM accounts WHERE account_id = ?').bind(me).first<{ handle: string }>();
      const profile = [...PROFILES, ADMIN_PROFILE].find((p) => p.handle === acc?.handle);
      const statements = profile
        ? (await seedAccountStmts(ctx.env, ctx.cfg, profile, ctx.now, me)).statements
        : [...purgeGameStmts(db, me), ...newPlayerStmts(db, ctx.cfg, me, acc?.handle ?? 'player', ctx.now)];
      await db.batch(statements);
      return { reset: true, profile: profile?.handle ?? 'new_player' };
    }
    case 'set-save-schema': {
      // Turns this save back into a schema v1 save (for the migration test path).
      const s = [
        db.prepare('UPDATE players SET schema_version = 1 WHERE account_id = ?').bind(me),
        db.prepare('DELETE FROM player_tools WHERE account_id = ?').bind(me),
        db.prepare("UPDATE boards SET state = json_object('hp', json((SELECT json_group_array(json_extract(c.value, '$.hp')) FROM json_each(json_extract(boards.state, '$.cells')) c)), 'width', json_extract(state, '$.width'), 'height', json_extract(state, '$.height'), 'treasures', json(json_extract(state, '$.treasures'))) WHERE account_id = ?").bind(me),
      ];
      return write(s, { schema_version: 1 });
    }
    case 'spawn-target': {
      const p = await db.prepare('SELECT level FROM players WHERE account_id = ?').bind(me).first<{ level: number }>();
      const level = p?.level ?? 1;
      const handle = `test_tgt_${uuid().slice(0, 6)}`;
      const acc = await seedAccountStmts(ctx.env, ctx.cfg, { ...PROFILES.find((x) => x.handle === 'test_def_l1')!, handle, level, guards: 1 }, ctx.now);
      await db.batch(acc.statements);
      return { defender_id: acc.account_id, handle, level };
    }
    case 'raid-me': {
      // A seeded attacker raids the caller right now (protection and shields skipped) so the
      // defender side (raid_report mail, penalty, loot lost) is testable solo.
      const handle = `test_atk_${uuid().slice(0, 6)}`;
      const acc = await seedAccountStmts(ctx.env, ctx.cfg, { ...PROFILES.find((x) => x.handle === 'test_l5')!, handle }, ctx.now);
      await db.batch(acc.statements);
      await db.prepare('UPDATE players SET raid_shield_ends_at = 0 WHERE account_id = ?').bind(me).run();
      const r = ctx.cfg.get<RaidCfg>('raids');
      const cfg = ctx.cfg.withOverrides({ raids: { ...r, protection_hours: 0, band_base: 1000 }, 'feature.raiding': { enabled: true, disabled_message: '' } }, acc.account_id);
      const actx: Ctx = { ...ctx, cfg, accountId: acc.account_id, body: { defender_id: me, request_id: `stg_${uuid()}`, expected_version: 0 } };
      const started = await startRaid(actx);
      const tiles = (await db.prepare('SELECT tile_id FROM base_tiles WHERE account_id = ? ORDER BY level LIMIT ?').bind(me, r.max_actions).all<{ tile_id: string }>()).results;
      const resolved = await resolveRaid({ ...actx, body: { raid_id: started.raid_id, actions: tiles.map((t) => ({ tile_id: t.tile_id })), request_id: `stg_${uuid()}`, expected_version: started.state_version } });
      return { attacker: handle, raid: resolved };
    }
    default:
      throw new ApiError(404, 'unknown_staging_tool');
  }
}

// ---------- admin ----------

export async function admin(ctx: Ctx, action: string, method: string): Promise<Record<string, unknown>> {
  const db = ctx.db;
  if (action === 'players' && method === 'GET') {
    const q = ctx.url.searchParams.get('q') ?? '';
    const rows = (await db.prepare("SELECT a.account_id, a.handle, a.status, a.auth_provider, a.flagged, a.created_at, a.last_seen_at, p.level, p.state_version FROM accounts a LEFT JOIN players p ON p.account_id = a.account_id WHERE a.handle LIKE ? OR a.account_id = ? ORDER BY a.last_seen_at DESC LIMIT 100").bind(`%${q}%`, q).all()).results;
    return { players: rows };
  }
  if (action === 'flagged' && method === 'GET') {
    return { players: (await db.prepare('SELECT account_id, handle, status, flagged FROM accounts WHERE flagged > 0 ORDER BY flagged DESC LIMIT 100').all()).results };
  }
  if (action === 'grant' && method === 'POST') {
    const target = str(ctx.body, 'account_id');
    const item = str(ctx.body, 'item', 60);
    const qty = int(ctx.body, 'qty');
    const exists = await db.prepare('SELECT 1 AS x FROM players WHERE account_id = ?').bind(target).first();
    if (!exists) throw new ApiError(404, 'account_not_found');
    await db.batch([...grantStmts(db, ctx.cfg, target, item, qty, ctx.now), touchVersion(db, target), auditStmt(db, target, 'admin_grant', null, { by: ctx.accountId, item, qty }, ctx.now)]);
    return { granted: { account_id: target, item, qty } };
  }
  if (action === 'ban' && method === 'POST') {
    const target = str(ctx.body, 'account_id');
    const unban = ctx.body.unban === true;
    await db.batch([
      db.prepare("UPDATE accounts SET status = ? WHERE account_id = ? AND status != 'deleted'").bind(unban ? 'active' : 'banned', target),
      ...(unban ? [] : [db.prepare('UPDATE sessions SET revoked = 1 WHERE account_id = ?').bind(target)]),
      auditStmt(db, target, unban ? 'admin_unban' : 'admin_ban', null, { by: ctx.accountId }, ctx.now),
    ]);
    return { account_id: target, status: unban ? 'active' : 'banned' };
  }
  if (action === 'events' && method === 'GET') {
    const type = ctx.url.searchParams.get('type');
    const limit = Math.min(500, Number(ctx.url.searchParams.get('limit') ?? 100) || 100);
    const rows = type
      ? (await db.prepare('SELECT * FROM events WHERE type = ? ORDER BY created_at DESC LIMIT ?').bind(type, limit).all()).results
      : (await db.prepare('SELECT * FROM events ORDER BY created_at DESC LIMIT ?').bind(limit).all()).results;
    return { events: rows };
  }
  if (action === 'config' && method === 'GET') {
    return { config: (await db.prepare('SELECT * FROM config ORDER BY key').all()).results };
  }
  if (action === 'config' && method === 'POST') {
    const key = str(ctx.body, 'key', 80);
    if (!('value' in ctx.body)) throw bad('missing_value');
    const pct = ctx.body.rollout_pct === undefined ? 0 : int(ctx.body, 'rollout_pct');
    if (pct < 0 || pct > 100) throw bad('invalid_rollout_pct');
    const rollout = 'rollout_value' in ctx.body && pct > 0 ? JSON.stringify(ctx.body.rollout_value) : null;
    const pub = typeof ctx.body.public === 'boolean' ? (ctx.body.public ? 1 : 0) : PRIVATE_KEYS.has(key) ? 0 : 1;
    await db.batch([
      db.prepare('INSERT INTO config (key, value, rollout_value, rollout_pct, public, updated_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, rollout_value = excluded.rollout_value, rollout_pct = excluded.rollout_pct, public = excluded.public, updated_at = excluded.updated_at')
        .bind(key, JSON.stringify(ctx.body.value), rollout, pct, pub, ctx.now),
      auditStmt(db, ctx.accountId, 'admin_config', null, { key, value: ctx.body.value, rollout_pct: pct }, ctx.now),
    ]);
    invalidateConfig();
    return { key, updated_at: ctx.now, config_version: ctx.now };
  }
  if (action === 'tools' && method === 'POST') {
    const t = ctx.body;
    if (!isObject(t)) throw bad('invalid_body');
    await db
      .prepare('INSERT INTO tools (tool_id, name, tier, dice_min, dice_max, hardness) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (tool_id) DO UPDATE SET name = excluded.name, tier = excluded.tier, dice_min = excluded.dice_min, dice_max = excluded.dice_max, hardness = excluded.hardness')
      .bind(str(t, 'tool_id', 40), str(t, 'name', 40), int(t, 'tier'), int(t, 'dice_min'), int(t, 'dice_max'), int(t, 'hardness'))
      .run();
    return { tool_id: t.tool_id };
  }
  throw new ApiError(404, 'not_found');
}

export async function status(env: Env, now: number, cfg: Config): Promise<Record<string, unknown>> {
  const counts: Record<string, number> = {};
  for (const t of TABLES) counts[t] = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())?.n ?? 0;
  const errors = (await env.DB.prepare('SELECT route, message, created_at FROM errors ORDER BY id DESC LIMIT 50').all()).results;
  return { ok: true, environment: environmentOf(env), deploy_version: env.DEPLOY_VERSION ?? 'local', config_version: cfg.version, server_time: now, row_counts: counts, recent_errors: errors };
}

