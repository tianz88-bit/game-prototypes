// Balances, caps and overflow (BRIEF 6). All arithmetic is server-side; clients never send amounts.
import type { Config } from './config';
import type { CostCurve } from './defaults';
import { ApiError, Rng } from './util';
import type { D1Like, D1Stmt } from './util';

export type Balances = Record<string, number>;

export interface TileRow {
  tile_id: string;
  account_id: string;
  x: number;
  y: number;
  type: string;
  level: number;
  hidden_seed: number;
  timer_ends_at: number | null;
  created_at: number;
}

export async function loadBalances(db: D1Like, accountId: string): Promise<Balances> {
  const rows = (await db.prepare('SELECT currency, amount FROM currencies WHERE account_id = ?').bind(accountId).all<{ currency: string; amount: number }>()).results;
  const out: Balances = {};
  for (const r of rows) out[r.currency] = r.amount;
  return out;
}

export async function loadTiles(db: D1Like, accountId: string): Promise<TileRow[]> {
  return (await db.prepare('SELECT * FROM base_tiles WHERE account_id = ? ORDER BY created_at, tile_id').bind(accountId).all<TileRow>()).results;
}

/** Cap per capped currency. Vault caps the valuables; gold only when the gold-cap flag is on (BRIEF 10). */
export function capsFor(cfg: Config, tiles: TileRow[]): Record<string, number> {
  const vaultLevels = tiles.filter((t) => t.type === 'vault').reduce((s, t) => s + t.level, 0);
  const caps: Record<string, number> = {};
  for (const [cur, c] of Object.entries(cfg.get<Record<string, { base: number; per_level: number }>>('vault_caps') ?? {})) {
    caps[cur] = Math.floor(c.base + c.per_level * vaultLevels);
  }
  const gold = cfg.get<{ enabled: boolean; value: number }>('gold_cap');
  if (gold?.enabled) caps.gold = gold.value;
  return caps;
}

export interface GrantOutcome {
  /** What actually lands, per currency. */
  granted: Balances;
  /** What was cut by a cap, per currency (before any conversion). */
  capped: Balances;
  /** Scraps produced from overflow when overflow mode is convert_to_scraps. */
  converted_scraps: number;
}

/** Applies caps and the overflow rule to a set of positive grants. Pure. */
export function applyGrants(cfg: Config, balances: Balances, grants: Balances, caps: Record<string, number>): GrantOutcome {
  const granted: Balances = {};
  const capped: Balances = {};
  const overflow = cfg.get<{ mode: string; scraps_per_unit: Record<string, number> }>('overflow') ?? { mode: 'discard', scraps_per_unit: {} };
  let scrapsFromOverflow = 0;
  const room = (cur: string, already: number): number => (caps[cur] === undefined ? Infinity : Math.max(0, caps[cur] - (balances[cur] ?? 0) - already));
  for (const [cur, raw] of Object.entries(grants)) {
    const amount = Math.max(0, Math.floor(raw));
    if (amount === 0) continue;
    const fits = Math.min(amount, room(cur, granted[cur] ?? 0));
    if (fits > 0) granted[cur] = (granted[cur] ?? 0) + fits;
    if (amount > fits) {
      capped[cur] = (capped[cur] ?? 0) + amount - fits;
      if (overflow.mode === 'convert_to_scraps' && cur !== 'scraps') scrapsFromOverflow += (amount - fits) * (overflow.scraps_per_unit[cur] ?? 0);
    }
  }
  let converted = 0;
  if (scrapsFromOverflow >= 1) {
    converted = Math.min(Math.floor(scrapsFromOverflow), room('scraps', granted.scraps ?? 0));
    if (converted > 0) granted.scraps = (granted.scraps ?? 0) + converted;
  }
  return { granted, capped, converted_scraps: converted };
}

/**
 * Statements adding (or, for negative values, removing) currency. Removals are plain UPDATEs (SQLite
 * checks CHECK constraints on an upsert's insert row before the conflict clause), and the
 * CHECK (amount >= 0) makes any overdraft abort the whole batch.
 */
export function currencyStmts(db: D1Like, accountId: string, deltas: Balances): D1Stmt[] {
  return Object.entries(deltas)
    .filter(([, d]) => d !== 0)
    .map(([cur, d]) =>
      d > 0
        ? db
            .prepare('INSERT INTO currencies (account_id, currency, amount) VALUES (?, ?, ?) ON CONFLICT (account_id, currency) DO UPDATE SET amount = amount + excluded.amount')
            .bind(accountId, cur, d)
        : db.prepare('UPDATE currencies SET amount = amount + ? WHERE account_id = ? AND currency = ?').bind(d, accountId, cur),
    );
}

export function itemStmt(db: D1Like, accountId: string, itemType: string, itemId: string, qty: number, rarity: string | null = null): D1Stmt {
  return db
    .prepare('INSERT INTO inventory (account_id, item_type, item_id, qty, rarity) VALUES (?, ?, ?, ?, ?) ON CONFLICT (account_id, item_type, item_id) DO UPDATE SET qty = qty + excluded.qty')
    .bind(accountId, itemType, itemId, qty, rarity);
}

export function costAt(curve: CostCurve, step: number): number {
  return Math.round(curve.base * Math.pow(curve.growth, Math.max(0, step)));
}

/** Throws 409 insufficient_funds unless the balance covers the cost. */
export function requireFunds(balances: Balances, currency: string, amount: number): void {
  if ((balances[currency] ?? 0) < amount) throw new ApiError(409, 'insufficient_funds', `Needs ${amount} ${currency}`, { currency, needed: amount, have: balances[currency] ?? 0 });
}

/** Per-tile hidden tendency multiplier from its secret seed (never sent to clients). */
export function tendency(cfg: Config, seed: number): number {
  const variance = cfg.get<{ variance: number }>('hidden_seed')?.variance ?? 0;
  return 1 + variance * (new Rng(seed).next() * 2 - 1);
}

/** Pedestal relic multiplier hook (phase 2). Always 1 until relics are switched on and defined. */
export function relicMultiplier(cfg: Config, _tiles: TileRow[], _currency: string): number {
  if (!cfg.feature('relics').enabled) return 1;
  return 1;
}

/**
 * Market price hook (phase 2, BRIEF 10): proximity is undefined in the notes, so the bonus is a
 * parameter and the distance metric is a config string. Not wired to any endpoint until decided.
 */
export function marketPrice(basePrice: number, proximityBonus: number): number {
  return Math.round(basePrice * (1 + proximityBonus));
}

export function levelForXp(cfg: Config, xp: number): number {
  const per = cfg.get<{ xp_per_level: number }>('levels')?.xp_per_level ?? 100;
  return 1 + Math.floor(xp / per);
}
