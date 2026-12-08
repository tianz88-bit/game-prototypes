// Guild base / ship (BRIEF 3, 6, 10): a tile map. `meta_form` in config only changes the label.
import { runAction } from './context';
import type { Ctx } from './context';
import type { Config } from './config';
import type { CostCurve, Feature } from './defaults';
import { costAt, currencyStmts, loadBalances, loadTiles, requireFunds } from './economy';
import type { TileRow } from './economy';
import { excavateStmts, timerStmt } from './timers';
import { ApiError, bad, int, randomU32, str, uuid } from './util';
import type { D1Like, D1Stmt } from './util';

export const TILE_TYPES = ['excavate', 'workshop', 'market', 'pedestal', 'vault', 'guardhouse'] as const;

/** Tile as the client sees it: no hidden_seed. */
export function tileView(t: TileRow): Record<string, unknown> {
  return { tile_id: t.tile_id, x: t.x, y: t.y, type: t.type, level: t.level, timer_ends_at: t.timer_ends_at };
}

export function newTileStmts(db: D1Like, cfg: Config, accountId: string, x: number, y: number, type: string, now: number, level = 1): { statements: D1Stmt[]; tile_id: string } {
  const tile_id = uuid();
  const seed = randomU32();
  const statements = [
    db.prepare('INSERT INTO base_tiles (tile_id, account_id, x, y, type, level, hidden_seed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(tile_id, accountId, x, y, type, level, seed, now),
  ];
  if (type === 'excavate') statements.push(...excavateStmts(db, cfg, accountId, { tile_id, level, hidden_seed: seed }, now));
  return { statements, tile_id };
}

function startingCount(cfg: Config): number {
  return cfg.get<unknown[]>('starting_tiles').length;
}

export function unlockCost(cfg: Config, ownedTiles: number): { currency: string; amount: number } {
  const curve = cfg.get<CostCurve>('tile_unlock_cost');
  return { currency: curve.currency, amount: costAt(curve, ownedTiles - startingCount(cfg)) };
}

export function upgradeCost(cfg: Config, tile: Pick<TileRow, 'type' | 'level'>): { currency: string; amount: number; max_level: number } {
  const curve = cfg.get<Record<string, CostCurve>>('tile_upgrade_cost')[tile.type];
  if (!curve) throw new ApiError(500, 'no_upgrade_curve', tile.type);
  return { currency: curve.currency, amount: costAt(curve, tile.level - 1), max_level: curve.max_level ?? 99 };
}

function requireTileFeature(cfg: Config, type: string): void {
  const needs = cfg.get<Record<string, Feature>>('tile_features')[type];
  if (needs) cfg.require(needs);
}

export async function unlockTile(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('base');
  const x = int(ctx.body, 'x');
  const y = int(ctx.body, 'y');
  const type = str(ctx.body, 'type', 20);
  if (!(TILE_TYPES as readonly string[]).includes(type)) throw bad('unknown_tile_type');
  requireTileFeature(ctx.cfg, type);
  return runAction(ctx, 'base/tile/unlock', async () => {
    const grid = ctx.cfg.get<{ width: number; height: number }>('base_grid');
    if (x < 0 || y < 0 || x >= grid.width || y >= grid.height) throw bad('out_of_bounds');
    const tiles = await loadTiles(ctx.db, ctx.accountId);
    if (tiles.some((t) => t.x === x && t.y === y)) throw new ApiError(409, 'tile_occupied');
    const cost = unlockCost(ctx.cfg, tiles.length);
    requireFunds(await loadBalances(ctx.db, ctx.accountId), cost.currency, cost.amount);
    const t = newTileStmts(ctx.db, ctx.cfg, ctx.accountId, x, y, type, ctx.now);
    return {
      statements: [...currencyStmts(ctx.db, ctx.accountId, { [cost.currency]: -cost.amount }), ...t.statements],
      result: { tile_id: t.tile_id, x, y, type, level: 1, cost },
      audit: 'tile_unlock',
    };
  });
}

export async function upgradeTile(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('base');
  const tileId = str(ctx.body, 'tile_id');
  return runAction(ctx, 'base/tile/upgrade', async () => {
    const tile = (await loadTiles(ctx.db, ctx.accountId)).find((t) => t.tile_id === tileId);
    if (!tile) throw new ApiError(404, 'tile_not_found');
    requireTileFeature(ctx.cfg, tile.type);
    const cost = upgradeCost(ctx.cfg, tile);
    if (tile.level >= cost.max_level) throw new ApiError(409, 'max_level');
    requireFunds(await loadBalances(ctx.db, ctx.accountId), cost.currency, cost.amount);
    return {
      statements: [
        ...currencyStmts(ctx.db, ctx.accountId, { [cost.currency]: -cost.amount }),
        ctx.db.prepare('UPDATE base_tiles SET level = level + 1 WHERE tile_id = ?').bind(tile.tile_id),
      ],
      result: { tile_id: tile.tile_id, type: tile.type, level: tile.level + 1, cost: { currency: cost.currency, amount: cost.amount } },
      audit: 'tile_upgrade',
    };
  });
}

/** Deploys a guard to a guardhouse. Re-deploying a stood-down guard pays one upkeep and restarts it. */
export async function guardTile(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('raiding');
  const tileId = str(ctx.body, 'tile_id');
  const guardId = str(ctx.body, 'guard_id');
  return runAction(ctx, 'base/tile/guard', async () => {
    const tile = (await loadTiles(ctx.db, ctx.accountId)).find((t) => t.tile_id === tileId);
    if (!tile) throw new ApiError(404, 'tile_not_found');
    if (tile.type !== 'guardhouse') throw new ApiError(409, 'not_a_guardhouse');
    const guard = await ctx.db.prepare('SELECT * FROM guards WHERE guard_id = ? AND account_id = ?').bind(guardId, ctx.accountId).first<{ guard_id: string; tile_id: string | null; active: number; upkeep_cost: number }>();
    if (!guard) throw new ApiError(404, 'guard_not_found');
    const g = ctx.cfg.get<{ capacity_per_level: number; upkeep_interval_ms: number }>('guards');
    const here = await ctx.db.prepare('SELECT COUNT(*) AS n FROM guards WHERE tile_id = ? AND guard_id != ?').bind(tile.tile_id, guard.guard_id).first<{ n: number }>();
    if ((here?.n ?? 0) >= tile.level * g.capacity_per_level) throw new ApiError(409, 'guardhouse_full');
    const statements: D1Stmt[] = [ctx.db.prepare('UPDATE guards SET tile_id = ?, active = 1 WHERE guard_id = ?').bind(tile.tile_id, guard.guard_id)];
    if (!guard.active) {
      requireFunds(await loadBalances(ctx.db, ctx.accountId), 'gold', guard.upkeep_cost);
      statements.push(...currencyStmts(ctx.db, ctx.accountId, { gold: -guard.upkeep_cost }), timerStmt(ctx.db, ctx.accountId, 'upkeep', { guard_id: guard.guard_id }, ctx.now, ctx.now + g.upkeep_interval_ms).stmt);
    }
    return { statements, result: { guard_id: guard.guard_id, tile_id: tile.tile_id, active: true }, audit: 'guard_deploy' };
  });
}
