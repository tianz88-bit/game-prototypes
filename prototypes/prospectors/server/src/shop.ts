// Shop (BRIEF 6): a daily rotation from config. Purchases are a stub: items paid in game currency
// are deducted normally; items priced in `cash` are granted and recorded with provider "stub"
// (no payment provider in this build) and only when feature.monetisation is on.
import { runAction } from './context';
import type { Ctx } from './context';
import type { Config } from './config';
import type { ShopItem } from './defaults';
import { applyGrants, capsFor, currencyStmts, itemStmt, loadBalances, loadTiles, requireFunds } from './economy';
import { newGuardStmts } from './timers';
import { ApiError, Rng, str, uuid } from './util';
import type { D1Stmt } from './util';

export function todaysOffers(cfg: Config, now: number): ShopItem[] {
  const shop = cfg.get<{ rotation_size: number; items: ShopItem[] }>('shop');
  const monetised = cfg.feature('monetisation').enabled;
  const items = shop.items.filter((i) => monetised || i.price.currency !== 'cash');
  if (shop.rotation_size >= items.length) return items;
  const rng = new Rng(Math.floor(now / 86_400_000));
  const pool = [...items];
  const out: ShopItem[] = [];
  while (out.length < shop.rotation_size) out.push(pool.splice(Math.floor(rng.next() * pool.length), 1)[0]);
  return out;
}

export async function getShop(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('shop');
  const day = Math.floor(ctx.now / 86_400_000);
  return { offers: todaysOffers(ctx.cfg, ctx.now), refreshes_at: (day + 1) * 86_400_000 };
}

export async function buy(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('shop');
  const itemId = str(ctx.body, 'item_id', 60);
  return runAction(ctx, 'shop/buy', async () => {
    const item = todaysOffers(ctx.cfg, ctx.now).find((i) => i.item_id === itemId);
    if (!item) throw new ApiError(404, 'not_on_offer');
    const statements: D1Stmt[] = [];
    const cash = item.price.currency === 'cash';
    if (cash) ctx.cfg.require('monetisation');
    else {
      requireFunds(await loadBalances(ctx.db, ctx.accountId), item.price.currency, item.price.amount);
      statements.push(...currencyStmts(ctx.db, ctx.accountId, { [item.price.currency]: -item.price.amount }));
    }
    const granted: Record<string, unknown> = {};
    if (item.grant.kind === 'item') {
      statements.push(itemStmt(ctx.db, ctx.accountId, item.grant.item_type, item.grant.item_id, item.grant.qty));
      Object.assign(granted, item.grant);
    } else if (item.grant.kind === 'currency') {
      const balances = await loadBalances(ctx.db, ctx.accountId);
      if (!cash) balances[item.price.currency] -= item.price.amount;
      const out = applyGrants(ctx.cfg, balances, { [item.grant.currency]: item.grant.amount }, capsFor(ctx.cfg, await loadTiles(ctx.db, ctx.accountId)));
      statements.push(...currencyStmts(ctx.db, ctx.accountId, out.granted));
      Object.assign(granted, out);
    } else {
      const g = newGuardStmts(ctx.db, ctx.cfg, ctx.accountId, item.grant.strength, item.grant.upkeep_cost, ctx.now);
      statements.push(...g.statements);
      Object.assign(granted, { guard_id: g.guard_id });
    }
    const purchaseId = uuid();
    statements.push(
      ctx.db.prepare('INSERT INTO purchases (purchase_id, account_id, item_id, price, provider, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(purchaseId, ctx.accountId, item.item_id, JSON.stringify(item.price), cash ? 'stub' : 'in_game', ctx.now),
    );
    return { statements, result: { purchase_id: purchaseId, item_id: item.item_id, price: item.price, granted }, audit: 'purchase', events: [{ type: 'purchase', payload: { item_id: item.item_id, price: item.price } }] };
  });
}
