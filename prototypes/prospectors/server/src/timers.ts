// Timers (BRIEF 2, 6): the server stores ends_at; claims check the server clock only.
// Excavate tiles find chests, the Workshop opens them, potions shorten / finish / dispel.
import { runAction } from './context';
import type { Ctx } from './context';
import type { Config } from './config';
import type { ChestType } from './defaults';
import { applyGrants, capsFor, currencyStmts, loadBalances, loadTiles, tendency } from './economy';
import type { TileRow } from './economy';
import { ApiError, Rng, bad, parseJson, randomU32, str, uuid } from './util';
import type { D1Like, D1Stmt } from './util';

export interface TimerRow {
  timer_id: string;
  account_id: string;
  kind: 'excavate' | 'open' | 'raid_penalty' | 'upkeep';
  payload: string;
  started_at: number;
  ends_at: number;
  claimed_at: number | null;
}

export function timerStmt(db: D1Like, accountId: string, kind: TimerRow['kind'], payload: unknown, now: number, endsAt: number): { stmt: D1Stmt; timer_id: string } {
  const timer_id = uuid();
  return {
    timer_id,
    stmt: db.prepare('INSERT INTO timers (timer_id, account_id, kind, payload, started_at, ends_at) VALUES (?, ?, ?, ?, ?, ?)').bind(timer_id, accountId, kind, JSON.stringify(payload), now, endsAt),
  };
}

export function excavateSeconds(cfg: Config, tile: Pick<TileRow, 'level' | 'hidden_seed'>): number {
  const e = cfg.get<{ base_seconds: number; level_factor: number }>('excavate');
  return Math.max(10, Math.round((e.base_seconds * Math.pow(e.level_factor, tile.level - 1)) / tendency(cfg, tile.hidden_seed)));
}

/** Starts (or restarts) an excavate tile's timer, mirrored on base_tiles.timer_ends_at for display. */
export function excavateStmts(db: D1Like, cfg: Config, accountId: string, tile: Pick<TileRow, 'tile_id' | 'level' | 'hidden_seed'>, now: number): D1Stmt[] {
  const ends = now + excavateSeconds(cfg, tile) * 1000;
  return [timerStmt(db, accountId, 'excavate', { tile_id: tile.tile_id }, now, ends).stmt, db.prepare('UPDATE base_tiles SET timer_ends_at = ? WHERE tile_id = ?').bind(ends, tile.tile_id)];
}

function openSeconds(cfg: Config, chest: ChestType, tiles: TileRow[]): number {
  const speed = cfg.get<{ speed_per_level: number }>('workshop').speed_per_level;
  const levels = tiles.filter((t) => t.type === 'workshop').reduce((s, t) => s + t.level, 0);
  return Math.max(1, Math.round(chest.open_seconds / (1 + speed * levels)));
}

/** A found chest starts an `open` timer; its contents are rolled when it is claimed. */
export async function chestStmts(ctx: Ctx, chest: string, accountId = ctx.accountId): Promise<{ statements: D1Stmt[]; timer: { timer_id: string; ends_at: number } }> {
  const def = ctx.cfg.get<Record<string, ChestType>>('chest_types')[chest];
  if (!def) throw new ApiError(500, 'unknown_chest', chest);
  const tiles = await loadTiles(ctx.db, accountId);
  const ends = ctx.now + openSeconds(ctx.cfg, def, tiles) * 1000;
  const t = timerStmt(ctx.db, accountId, 'open', { chest }, ctx.now, ends);
  return { statements: [t.stmt], timer: { timer_id: t.timer_id, ends_at: ends } };
}

function pickChest(cfg: Config, rng: Rng, tile: TileRow): string {
  const types = cfg.get<Record<string, ChestType>>('chest_types');
  const tend = tendency(cfg, tile.hidden_seed);
  // A lucky tile (tendency > 1) leans towards the rarer chests.
  const list = Object.entries(types).map(([name, c], i) => ({ name, weight: i === 0 ? c.weight : c.weight * tend }));
  return rng.weighted(list).name;
}

async function loadTimer(ctx: Ctx, id: string): Promise<TimerRow> {
  const row = await ctx.db.prepare('SELECT * FROM timers WHERE timer_id = ? AND account_id = ?').bind(id, ctx.accountId).first<TimerRow>();
  if (!row) throw new ApiError(404, 'timer_not_found');
  if (row.claimed_at !== null) throw new ApiError(409, 'timer_already_claimed');
  return row;
}

export async function claim(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('timers');
  const timerId = str(ctx.body, 'timer_id');
  return runAction(ctx, 'timers/claim', async () => {
    const timer = await loadTimer(ctx, timerId);
    if (ctx.now < timer.ends_at) throw new ApiError(409, 'timer_not_ready', 'Timer has not finished', { ends_at: timer.ends_at });
    const payload = parseJson<Record<string, unknown>>(timer.payload, {});
    const statements: D1Stmt[] = [ctx.db.prepare('UPDATE timers SET claimed_at = ? WHERE timer_id = ? AND claimed_at IS NULL').bind(ctx.now, timer.timer_id)];
    const seed = randomU32();
    const rng = new Rng(seed);
    const result: Record<string, unknown> = { timer_id: timer.timer_id, kind: timer.kind, seed };
    if (timer.kind === 'excavate') {
      const tile = await ctx.db.prepare('SELECT * FROM base_tiles WHERE tile_id = ? AND account_id = ?').bind(payload.tile_id, ctx.accountId).first<TileRow>();
      if (!tile) throw new ApiError(409, 'tile_gone');
      const chest = pickChest(ctx.cfg, rng, tile);
      const c = await chestStmts(ctx, chest);
      statements.push(...c.statements, ...excavateStmts(ctx.db, ctx.cfg, ctx.accountId, tile, ctx.now));
      Object.assign(result, { found_chest: chest, open_timer: c.timer });
    } else if (timer.kind === 'open') {
      const def = ctx.cfg.get<Record<string, ChestType>>('chest_types')[String(payload.chest)];
      const grants: Record<string, number> = {};
      for (const [cur, [lo, hi]] of Object.entries(def?.contents ?? {})) grants[cur] = rng.int(lo, hi);
      const tiles = await loadTiles(ctx.db, ctx.accountId);
      const out = applyGrants(ctx.cfg, await loadBalances(ctx.db, ctx.accountId), grants, capsFor(ctx.cfg, tiles));
      statements.push(...currencyStmts(ctx.db, ctx.accountId, out.granted));
      Object.assign(result, { chest: payload.chest, ...out });
    } else if (timer.kind === 'raid_penalty') {
      Object.assign(result, { penalty_over: payload.tile_id });
    } else {
      throw new ApiError(409, 'not_claimable', 'Upkeep is settled automatically');
    }
    return { statements, result, audit: 'claim', events: [{ type: 'claim', payload: { kind: timer.kind } }] };
  });
}

const POTIONS = { haste: 'potion_haste', instant: 'potion_instant', dispel: 'potion_dispel' } as const;

export async function usePotion(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('potions');
  const potion = str(ctx.body, 'potion', 20) as keyof typeof POTIONS;
  if (!(potion in POTIONS)) throw bad('unknown_potion');
  const timerId = str(ctx.body, 'timer_id');
  return runAction(ctx, 'potions/use', async () => {
    const timer = await loadTimer(ctx, timerId);
    const inv = await ctx.db.prepare('SELECT qty FROM inventory WHERE account_id = ? AND item_type = ? AND item_id = ?').bind(ctx.accountId, POTIONS[potion], potion).first<{ qty: number }>();
    if (!inv || inv.qty <= 0) throw new ApiError(409, 'no_potion');
    const statements: D1Stmt[] = [ctx.db.prepare('UPDATE inventory SET qty = qty - 1 WHERE account_id = ? AND item_type = ? AND item_id = ?').bind(ctx.accountId, POTIONS[potion], potion)];
    let endsAt = timer.ends_at;
    if (potion === 'dispel') {
      if (timer.kind !== 'raid_penalty') throw new ApiError(409, 'not_a_penalty');
      statements.push(...(await dispelStmts(ctx.db, ctx.accountId, timer, ctx.now)));
      endsAt = ctx.now;
    } else {
      if (timer.kind !== 'excavate' && timer.kind !== 'open') throw new ApiError(409, 'potion_not_applicable');
      endsAt = potion === 'instant' ? ctx.now : Math.max(ctx.now, timer.ends_at - ctx.cfg.get<{ haste_seconds: number }>('potions').haste_seconds * 1000);
      statements.push(ctx.db.prepare('UPDATE timers SET ends_at = ? WHERE timer_id = ?').bind(endsAt, timer.timer_id));
      if (timer.kind === 'excavate') {
        const tileId = parseJson<{ tile_id?: string }>(timer.payload, {}).tile_id;
        statements.push(ctx.db.prepare('UPDATE base_tiles SET timer_ends_at = ? WHERE tile_id = ?').bind(endsAt, tileId ?? ''));
      }
    }
    return { statements, result: { potion, timer_id: timer.timer_id, ends_at: endsAt }, audit: 'potion' };
  });
}

/** Removes a raid penalty: the penalty timer ends now and the tile's excavate timer gets the remaining time back. */
export async function dispelStmts(db: D1Like, accountId: string, timer: TimerRow, now: number): Promise<D1Stmt[]> {
  const tileId = parseJson<{ tile_id?: string }>(timer.payload, {}).tile_id ?? '';
  const remaining = Math.max(0, timer.ends_at - now);
  return [
    db.prepare('UPDATE timers SET ends_at = ?, claimed_at = ? WHERE timer_id = ?').bind(now, now, timer.timer_id),
    db.prepare("UPDATE timers SET ends_at = MAX(?, ends_at - ?) WHERE account_id = ? AND kind = 'excavate' AND claimed_at IS NULL AND json_extract(payload, '$.tile_id') = ?").bind(now, remaining, accountId, tileId),
    db.prepare('UPDATE base_tiles SET timer_ends_at = MAX(?, timer_ends_at - ?) WHERE tile_id = ?').bind(now, remaining, tileId),
  ];
}

interface GuardRow {
  guard_id: string;
  account_id: string;
  tile_id: string | null;
  strength: number;
  upkeep_cost: number;
  active: number;
}

/**
 * Guard upkeep (BRIEF 5): each due upkeep timer pays its guard's cost in gold for every interval
 * missed, or stands the guard down when gold runs out. Runs on login and from the 15-minute cron.
 * Returns statements only; the caller adds the version bump.
 */
export async function upkeepStmts(db: D1Like, cfg: Config, accountId: string, now: number): Promise<{ statements: D1Stmt[]; paid: number; stood_down: string[] }> {
  const due = (await db.prepare("SELECT * FROM timers WHERE account_id = ? AND kind = 'upkeep' AND claimed_at IS NULL AND ends_at <= ?").bind(accountId, now).all<TimerRow>()).results;
  if (due.length === 0) return { statements: [], paid: 0, stood_down: [] };
  const interval = cfg.get<{ upkeep_interval_ms: number }>('guards').upkeep_interval_ms;
  let gold = (await loadBalances(db, accountId)).gold ?? 0;
  const statements: D1Stmt[] = [];
  let paid = 0;
  const stood: string[] = [];
  for (const t of due) {
    const guardId = parseJson<{ guard_id?: string }>(t.payload, {}).guard_id ?? '';
    const guard = await db.prepare('SELECT * FROM guards WHERE guard_id = ?').bind(guardId).first<GuardRow>();
    statements.push(db.prepare('UPDATE timers SET claimed_at = ? WHERE timer_id = ?').bind(now, t.timer_id));
    if (!guard) continue;
    let ends = t.ends_at;
    let ok = true;
    while (ends <= now) {
      if (gold < guard.upkeep_cost) {
        ok = false;
        break;
      }
      gold -= guard.upkeep_cost;
      paid += guard.upkeep_cost;
      ends += interval;
    }
    if (ok) statements.push(timerStmt(db, accountId, 'upkeep', { guard_id: guard.guard_id }, now, ends).stmt);
    else {
      statements.push(db.prepare('UPDATE guards SET active = 0 WHERE guard_id = ?').bind(guard.guard_id));
      stood.push(guard.guard_id);
    }
  }
  if (paid > 0) statements.push(...currencyStmts(db, accountId, { gold: -paid }));
  return { statements, paid, stood_down: stood };
}

export function newGuardStmts(db: D1Like, cfg: Config, accountId: string, strength: number, upkeepCost: number, now: number): { statements: D1Stmt[]; guard_id: string } {
  const guard_id = uuid();
  const interval = cfg.get<{ upkeep_interval_ms: number }>('guards').upkeep_interval_ms;
  return {
    guard_id,
    statements: [
      db.prepare('INSERT INTO guards (guard_id, account_id, tile_id, strength, upkeep_cost, active, created_at) VALUES (?, ?, NULL, ?, ?, 1, ?)').bind(guard_id, accountId, strength, upkeepCost, now),
      timerStmt(db, accountId, 'upkeep', { guard_id }, now, now + interval).stmt,
    ],
  };
}
