// Player save (BRIEF 2, 3): new-player setup, the login tick (token grant, guard upkeep, idle
// earnings, save-schema migration), the full state view, and client-writable settings.
import { tileView, newTileStmts, unlockCost, upgradeCost } from './base';
import { runAction, auditStmt, eventStmts, isConstraintError } from './context';
import type { Ctx } from './context';
import type { Config } from './config';
import { BOARD_STATE_VERSION, boardView, grantTokens, newBoardStmt } from './dig';
import type { BoardRow, BoardState, TokenCfg, TokenRow } from './dig';
import type { WorldDef } from './defaults';
import { applyGrants, capsFor, currencyStmts, loadBalances, loadTiles, relicMultiplier, tendency } from './economy';
import type { TileRow } from './economy';
import { upkeepStmts } from './timers';
import type { TimerRow } from './timers';
import { ApiError, bad, isObject, parseJson, uuid } from './util';
import type { D1Like, D1Stmt } from './util';

/** Save schema. v1: before tools and board-state versioning. v2: current. */
export const CURRENT_SAVE_SCHEMA = 2;

export function welcomeMailStmt(db: D1Like, accountId: string, now: number, expiryDays: number): D1Stmt {
  return db
    .prepare('INSERT INTO mail (mail_id, recipient_id, sender_id, kind, payload, created_at, expires_at) VALUES (?, ?, NULL, ?, ?, ?, ?)')
    .bind(uuid(), accountId, 'system', JSON.stringify({ template: 'welcome' }), now, now + expiryDays * 86_400_000);
}

/** Everything a brand-new player starts with. */
export function newPlayerStmts(db: D1Like, cfg: Config, accountId: string, handle: string, now: number): D1Stmt[] {
  const s: D1Stmt[] = [
    db.prepare('INSERT INTO players (account_id, handle, state_version, schema_version, idle_accrued_at, created_at) VALUES (?, ?, 0, ?, ?, ?)').bind(accountId, handle, CURRENT_SAVE_SCHEMA, now, now),
    db.prepare('INSERT INTO tokens (account_id, refresh_tokens, last_grant_at, pity_score) VALUES (?, ?, ?, 0)').bind(accountId, cfg.get<TokenCfg>('dig_tokens').starting, now),
  ];
  s.push(...currencyStmts(db, accountId, cfg.get<Record<string, number>>('starting_currencies')));
  for (const tool of cfg.get<string[]>('starting_tools')) s.push(db.prepare('INSERT OR IGNORE INTO player_tools (account_id, tool_id, level) VALUES (?, ?, 1)').bind(accountId, tool));
  for (const t of cfg.get<{ x: number; y: number; type: string }[]>('starting_tiles')) s.push(...newTileStmts(db, cfg, accountId, t.x, t.y, t.type, now).statements);
  const first = cfg.get<WorldDef[]>('worlds')[0];
  if (first) s.push(newBoardStmt(db, accountId, first, 0, now).stmt);
  s.push(welcomeMailStmt(db, accountId, now, cfg.get<{ expiry_days: number }>('mail').expiry_days));
  return s;
}

/**
 * Save migrations, one step per schema version (BRIEF 3: never break an old save, migrate it).
 * v1 -> v2: v1 saves had no tool ownership and unversioned board state.
 */
async function migrationStmts(db: D1Like, cfg: Config, accountId: string, from: number): Promise<D1Stmt[]> {
  const s: D1Stmt[] = [];
  if (from < 2) {
    for (const tool of cfg.get<string[]>('starting_tools')) s.push(db.prepare('INSERT OR IGNORE INTO player_tools (account_id, tool_id, level) VALUES (?, ?, 1)').bind(accountId, tool));
    s.push(db.prepare('INSERT OR IGNORE INTO tokens (account_id, refresh_tokens, last_grant_at, pity_score) VALUES (?, ?, ?, 0)').bind(accountId, cfg.get<TokenCfg>('dig_tokens').starting, 0));
    const boards = (await db.prepare('SELECT board_id, state FROM boards WHERE account_id = ?').bind(accountId).all<{ board_id: string; state: string }>()).results;
    for (const b of boards) {
      const st = parseJson<Partial<BoardState> & { hp?: number[] }>(b.state, {});
      // v1 stored a flat `hp` array; v2 stores cells with max hp and hardness.
      const cells = st.cells ?? (st.hp ?? []).map((hp) => ({ hp, max: Math.max(1, hp), hard: 1 }));
      const next: BoardState = { v: BOARD_STATE_VERSION, width: st.width ?? 0, height: st.height ?? 0, cells, treasures: st.treasures ?? [], flood: st.flood ?? null };
      s.push(db.prepare('UPDATE boards SET state = ? WHERE board_id = ?').bind(JSON.stringify(next), b.board_id));
    }
  }
  s.push(db.prepare('UPDATE players SET schema_version = ? WHERE account_id = ?').bind(CURRENT_SAVE_SCHEMA, accountId));
  return s;
}

export interface IdleSummary {
  resources: Record<string, number>;
  capped_amounts: Record<string, number>;
  converted_scraps: number;
  offline_seconds: number;
  elapsed_seconds: number;
}

/** Offline earnings: computed only here, on the server, capped by the offline window and the Vault. */
export function idleEarnings(cfg: Config, tiles: TileRow[], penalised: Set<string>, balances: Record<string, number>, accruedAt: number, now: number): IdleSummary | null {
  const idle = cfg.get<{ max_offline_seconds: number; min_seconds: number; rates: Record<string, Record<string, number>> }>('idle');
  const from = Math.min(accruedAt, now); // clock-skew guard: a future timestamp clamps to now
  const elapsed = Math.floor((now - from) / 1000);
  if (elapsed < idle.min_seconds) return null;
  const offline = Math.min(elapsed, idle.max_offline_seconds);
  const raw: Record<string, number> = {};
  for (const t of tiles) {
    if (penalised.has(t.tile_id)) continue;
    if (t.type === 'market' && !cfg.feature('markets').enabled) continue;
    for (const [cur, perHour] of Object.entries(idle.rates[t.type] ?? {})) {
      raw[cur] = (raw[cur] ?? 0) + (perHour * t.level * tendency(cfg, t.hidden_seed) * relicMultiplier(cfg, tiles, cur) * offline) / 3600;
    }
  }
  const out = applyGrants(cfg, balances, raw, capsFor(cfg, tiles));
  return { resources: out.granted, capped_amounts: out.capped, converted_scraps: out.converted_scraps, offline_seconds: offline, elapsed_seconds: elapsed };
}

/**
 * The login tick. Runs on GET /player/state: migrates an old save, lazily grants dig tokens, settles
 * guard upkeep, expires this player's stale raids, and pays idle earnings. Optimistic: retried once
 * if another write lands in between.
 */
export async function loginTick(ctx: Ctx): Promise<{ idle_summary: IdleSummary | null; tokens_granted: number; upkeep: { paid: number; stood_down: string[] } | null; migrated_from: number | null }> {
  for (let attempt = 0; ; attempt++) {
    const p = await ctx.db.prepare('SELECT state_version, schema_version, idle_accrued_at FROM players WHERE account_id = ?').bind(ctx.accountId).first<{ state_version: number; schema_version: number; idle_accrued_at: number }>();
    if (!p) throw new ApiError(404, 'no_player');
    const s: D1Stmt[] = [];
    let migrated: number | null = null;
    if (p.schema_version < CURRENT_SAVE_SCHEMA) {
      s.push(...(await migrationStmts(ctx.db, ctx.cfg, ctx.accountId, p.schema_version)));
      migrated = p.schema_version;
    }
    let tokensGranted = 0;
    const tok = await ctx.db.prepare('SELECT * FROM tokens WHERE account_id = ?').bind(ctx.accountId).first<TokenRow>();
    if (tok) {
      const g = grantTokens(ctx.cfg, tok, ctx.now);
      if (g.last_grant_at !== tok.last_grant_at || g.granted > 0) {
        s.push(ctx.db.prepare('UPDATE tokens SET refresh_tokens = ?, last_grant_at = ? WHERE account_id = ?').bind(g.refresh_tokens, g.last_grant_at, ctx.accountId));
        tokensGranted = g.granted;
      }
    }
    const up = await upkeepStmts(ctx.db, ctx.cfg, ctx.accountId, ctx.now);
    s.push(...up.statements);
    // Idle earnings use balances after upkeep is paid, so caps see the true room.
    const balances = await loadBalances(ctx.db, ctx.accountId);
    if (up.paid > 0) balances.gold = (balances.gold ?? 0) - up.paid;
    const tiles = await loadTiles(ctx.db, ctx.accountId);
    const penalties = (await ctx.db.prepare("SELECT payload FROM timers WHERE account_id = ? AND kind = 'raid_penalty' AND claimed_at IS NULL AND ends_at > ?").bind(ctx.accountId, ctx.now).all<{ payload: string }>()).results;
    const penalised = new Set(penalties.map((r) => String(parseJson<{ tile_id?: string }>(r.payload, {}).tile_id)));
    const idle = idleEarnings(ctx.cfg, tiles, penalised, balances, p.idle_accrued_at, ctx.now);
    if (idle) {
      s.push(...currencyStmts(ctx.db, ctx.accountId, idle.resources));
      s.push(ctx.db.prepare('UPDATE players SET idle_accrued_at = ? WHERE account_id = ?').bind(ctx.now, ctx.accountId));
    }
    s.push(ctx.db.prepare("UPDATE raids SET status = 'expired' WHERE attacker_id = ? AND status = 'pending' AND expires_at <= ?").bind(ctx.accountId, ctx.now));
    const changed = migrated !== null || tokensGranted > 0 || up.statements.length > 0 || idle !== null;
    const result = { idle_summary: idle, tokens_granted: tokensGranted, upkeep: up.statements.length ? { paid: up.paid, stood_down: up.stood_down } : null, migrated_from: migrated };
    if (!changed) return result;
    const bump = ctx.db.prepare('UPDATE players SET state_version = CASE WHEN state_version = ? THEN state_version + 1 ELSE -1 END WHERE account_id = ?').bind(p.state_version, ctx.accountId);
    try {
      await ctx.db.batch([bump, ...s, auditStmt(ctx.db, ctx.accountId, 'login_tick', null, result, ctx.now), ...eventStmts(ctx, ctx.accountId, [{ type: 'session', payload: { idle: idle?.offline_seconds ?? 0, migrated } }])]);
      return result;
    } catch (e) {
      if (attempt >= 1 || !isConstraintError(e)) throw e;
    }
  }
}

/** Cost of the tile's next level, or null at max level. A preview only: the server charges on upgrade. */
function upgradePreview(cfg: Config, t: TileRow): { currency: string; amount: number } | null {
  try {
    const c = upgradeCost(cfg, t);
    return t.level >= c.max_level ? null : { currency: c.currency, amount: c.amount };
  } catch {
    return null;
  }
}

/**
 * The tile's idle output per hour at its level, before its hidden per-tile tendency (which stays
 * secret, so the real figure can be a little higher or lower). Display only.
 */
function nominalRates(cfg: Config, t: TileRow): Record<string, number> {
  if (t.type === 'market' && !cfg.feature('markets').enabled) return {};
  const rates = cfg.get<{ rates: Record<string, Record<string, number>> }>('idle').rates[t.type] ?? {};
  return Object.fromEntries(Object.entries(rates).map(([c, r]) => [c, r * t.level]));
}

/** The full save as the client sees it (BRIEF 8 GET /player/state). */
export async function fullState(db: D1Like, cfg: Config, accountId: string, now: number): Promise<Record<string, unknown>> {
  const account = await db.prepare('SELECT account_id, handle, auth_provider, status, created_at FROM accounts WHERE account_id = ?').bind(accountId).first<Record<string, unknown>>();
  const player = await db.prepare('SELECT * FROM players WHERE account_id = ?').bind(accountId).first<Record<string, number | string | null>>();
  if (!account || !player) throw new ApiError(404, 'no_player');
  const tiles = await loadTiles(db, accountId);
  const balances = await loadBalances(db, accountId);
  const tok = await db.prepare('SELECT * FROM tokens WHERE account_id = ?').bind(accountId).first<TokenRow>();
  const tcfg = cfg.get<TokenCfg>('dig_tokens');
  const pity = cfg.get<{ threshold: number }>('pity');
  const inventory = (await db.prepare('SELECT item_type, item_id, qty, rarity FROM inventory WHERE account_id = ? AND qty > 0').bind(accountId).all()).results;
  const tools = (await db.prepare('SELECT t.tool_id, t.name, t.tier, t.dice_min, t.dice_max, t.hardness, p.level FROM player_tools p JOIN tools t ON t.tool_id = p.tool_id WHERE p.account_id = ? ORDER BY t.tier').bind(accountId).all()).results;
  const boards = (await db.prepare("SELECT * FROM boards WHERE account_id = ? AND status = 'active' ORDER BY world_id, board_index").bind(accountId).all<BoardRow>()).results;
  const timers = (await db.prepare('SELECT * FROM timers WHERE account_id = ? AND claimed_at IS NULL ORDER BY ends_at').bind(accountId).all<TimerRow>()).results;
  const guards = (await db.prepare('SELECT guard_id, tile_id, strength, upkeep_cost, active FROM guards WHERE account_id = ?').bind(accountId).all()).results;
  return {
    account: { ...account, registered: account.auth_provider !== 'guest' },
    player: { level: player.level, xp: player.xp, brand_level: player.brand_level, schema_version: player.schema_version, settings: parseJson(String(player.settings), {}) },
    meta_form: cfg.get<string>('meta_form'),
    currencies: balances,
    caps: capsFor(cfg, tiles),
    tiles: tiles.map((t) => ({ ...tileView(t), upgrade_cost: upgradePreview(cfg, t), base_rate_per_hour: nominalRates(cfg, t) })),
    next_unlock_cost: unlockCost(cfg, tiles.length),
    idle: { max_offline_seconds: cfg.get<{ max_offline_seconds: number }>('idle').max_offline_seconds, accrued_at: player.idle_accrued_at },
    inventory,
    tools,
    boards: boards.map(boardView),
    timers: timers.map((t) => ({ timer_id: t.timer_id, kind: t.kind, payload: parseJson(t.payload, {}), started_at: t.started_at, ends_at: t.ends_at })),
    guards,
    tokens: tok
      ? { refresh_tokens: tok.refresh_tokens, max: tcfg.max, next_grant_at: tok.last_grant_at + tcfg.grant_interval_ms, pity: tok.pity_score, pity_threshold: pity.threshold }
      : null,
    raid: { cooldown_ends_at: player.raid_cooldown_ends_at, shield_ends_at: player.raid_shield_ends_at },
    state_version: player.state_version,
    server_time: now,
  };
}

export async function getState(ctx: Ctx): Promise<Record<string, unknown>> {
  const tick = await loginTick(ctx);
  return { ...(await fullState(ctx.db, ctx.cfg, ctx.accountId, ctx.now)), ...tick };
}

/** POST /player/state: the only client-writable save fields are display settings. Never amounts. */
export async function writeState(ctx: Ctx): Promise<Record<string, unknown>> {
  const settings = ctx.body.settings;
  if (!isObject(settings)) throw bad('invalid_settings', 'settings must be an object');
  const text = JSON.stringify(settings);
  if (text.length > 4096) throw bad('settings_too_large');
  return runAction(ctx, 'player/state', async () => ({
    statements: [ctx.db.prepare('UPDATE players SET settings = ? WHERE account_id = ?').bind(text, ctx.accountId)],
    result: { settings },
  }));
}

