// Async raids (BRIEF 5, phase 2, behind feature.raiding). The attacker acts against a frozen
// snapshot; the defender's live base is only touched when the server resolves the raid.
import { runAction, touchVersion } from './context';
import type { Ctx } from './context';
import type { Config } from './config';
import { applyGrants, capsFor, currencyStmts, loadBalances, loadTiles } from './economy';
import { mailStmt } from './mail';
import type { RaidReport } from './mail';
import { timerStmt } from './timers';
import { ApiError, Rng, bad, isObject, parseJson, randomU32, str, uuid } from './util';
import type { D1Like, D1Stmt } from './util';

export interface RaidCfg {
  band_base: number;
  exposure_per_level: number;
  protection_hours: number;
  same_defender_hours: number;
  attacker_cooldown_minutes: number;
  defender_shield_minutes: number;
  expire_minutes: number;
  max_actions: number;
  attack_base: number;
  attack_per_level: number;
  defence_per_tile_level: number;
  loot_pct_base: number;
  loot_pct_per_defender_level: number;
  loot_pct_max: number;
  lootable: string[];
  penalty_seconds: number;
  targets_limit: number;
}

interface Snapshot {
  defender_id: string;
  handle: string;
  level: number;
  tiles: { tile_id: string; x: number; y: number; type: string; level: number }[];
  guards: { guard_id: string; tile_id: string; strength: number }[];
  lootable: Record<string, number>;
  taken_at: number;
}

interface RaidRow {
  raid_id: string;
  attacker_id: string;
  defender_id: string;
  defender_snapshot: string;
  outcome: string | null;
  status: string;
  cooldown_ends_at: number | null;
  expires_at: number;
  created_at: number;
}

const rcfg = (cfg: Config): RaidCfg => cfg.get<RaidCfg>('raids');

/** SQL fragment + binds for "defender may be raided by attacker now", shared by targets and start. */
function eligibility(cfg: Config, attackerId: string, now: number): { sql: string; binds: unknown[] } {
  const r = rcfg(cfg);
  return {
    sql: `a.status = 'active' AND p.account_id != ? AND p.created_at <= ? AND p.raid_shield_ends_at <= ?
      AND NOT EXISTS (SELECT 1 FROM raids x WHERE x.attacker_id = ? AND x.defender_id = p.account_id AND x.status != 'expired' AND x.created_at > ?)`,
    binds: [attackerId, now - r.protection_hours * 3_600_000, now, attackerId, now - r.same_defender_hours * 3_600_000],
  };
}

/** Higher-level defenders appear in wider bands (exposure scales with level, BRIEF 5). */
function bandSql(cfg: Config): string {
  const r = rcfg(cfg);
  return `ABS(p.level - ?) <= ${Number(r.band_base)} + p.level * ${Number(r.exposure_per_level)}`;
}

async function attackerLevel(db: D1Like, id: string): Promise<{ level: number; handle: string; raid_cooldown_ends_at: number }> {
  const row = await db.prepare('SELECT p.level, a.handle, p.raid_cooldown_ends_at FROM players p JOIN accounts a ON a.account_id = p.account_id WHERE p.account_id = ?').bind(id).first<{ level: number; handle: string; raid_cooldown_ends_at: number }>();
  if (!row) throw new ApiError(404, 'no_player');
  return row;
}

export async function targets(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('raiding');
  const me = await attackerLevel(ctx.db, ctx.accountId);
  const e = eligibility(ctx.cfg, ctx.accountId, ctx.now);
  const rows = (
    await ctx.db
      .prepare(`SELECT p.account_id AS defender_id, a.handle, p.level FROM players p JOIN accounts a ON a.account_id = p.account_id WHERE ${e.sql} AND ${bandSql(ctx.cfg)} ORDER BY RANDOM() LIMIT ?`)
      .bind(...e.binds, me.level, rcfg(ctx.cfg).targets_limit)
      .all()
  ).results;
  return { targets: rows, cooldown_ends_at: me.raid_cooldown_ends_at };
}

async function canRevenge(db: D1Like, attackerId: string, defenderId: string, now: number): Promise<boolean> {
  const row = await db
    .prepare("SELECT 1 AS x FROM mail WHERE recipient_id = ? AND kind = 'raid_report' AND expires_at > ? AND json_extract(payload, '$.revenge_target_id') = ? LIMIT 1")
    .bind(attackerId, now, defenderId)
    .first();
  return row !== null;
}

export async function startRaid(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('raiding');
  const defenderId = str(ctx.body, 'defender_id');
  return runAction(ctx, 'raids/start', async () => {
    const r = rcfg(ctx.cfg);
    const me = await attackerLevel(ctx.db, ctx.accountId);
    if (me.raid_cooldown_ends_at > ctx.now) throw new ApiError(409, 'raid_cooldown', 'Raid cooldown running', { ends_at: me.raid_cooldown_ends_at });
    const pending = await ctx.db.prepare("SELECT raid_id FROM raids WHERE attacker_id = ? AND status = 'pending' AND expires_at > ?").bind(ctx.accountId, ctx.now).first();
    if (pending) throw new ApiError(409, 'raid_in_progress');
    const e = eligibility(ctx.cfg, ctx.accountId, ctx.now);
    const def = await ctx.db
      .prepare(`SELECT p.account_id, a.handle, p.level, (${bandSql(ctx.cfg)}) AS in_band FROM players p JOIN accounts a ON a.account_id = p.account_id WHERE p.account_id = ? AND ${e.sql}`)
      .bind(me.level, defenderId, ...e.binds)
      .first<{ account_id: string; handle: string; level: number; in_band: number }>();
    if (!def) throw new ApiError(409, 'target_not_eligible');
    if (!def.in_band && !(await canRevenge(ctx.db, ctx.accountId, defenderId, ctx.now))) throw new ApiError(409, 'target_out_of_band');

    const tiles = await loadTiles(ctx.db, defenderId);
    const guards = (await ctx.db.prepare('SELECT guard_id, tile_id, strength FROM guards WHERE account_id = ? AND active = 1 AND tile_id IS NOT NULL').bind(defenderId).all<{ guard_id: string; tile_id: string; strength: number }>()).results;
    const balances = await loadBalances(ctx.db, defenderId);
    const snapshot: Snapshot = {
      defender_id: defenderId,
      handle: def.handle,
      level: def.level,
      tiles: tiles.map((t) => ({ tile_id: t.tile_id, x: t.x, y: t.y, type: t.type, level: t.level })),
      guards,
      lootable: Object.fromEntries(r.lootable.map((c) => [c, balances[c] ?? 0])),
      taken_at: ctx.now,
    };
    const raidId = uuid();
    const expires = ctx.now + r.expire_minutes * 60_000;
    return {
      statements: [
        ctx.db.prepare('INSERT INTO raids (raid_id, attacker_id, defender_id, defender_snapshot, status, expires_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(raidId, ctx.accountId, defenderId, JSON.stringify(snapshot), 'pending', expires, ctx.now),
      ],
      result: { raid_id: raidId, snapshot, expires_at: expires, max_actions: r.max_actions },
      audit: 'raid_start',
    };
  });
}

export interface RaidSim {
  attack: number;
  hits: { tile_id: string; defence: number; chance: number; success: boolean }[];
  loot_pct: number;
}

/** Pure raid simulation against the snapshot. Deterministic from the seed. */
export function simulateRaid(r: RaidCfg, attackerLevel: number, snap: Snapshot, targetTiles: string[], guardRadius: number, rng: Rng): RaidSim {
  const attack = r.attack_base + r.attack_per_level * attackerLevel;
  const hits: RaidSim['hits'] = [];
  for (const id of targetTiles) {
    const tile = snap.tiles.find((t) => t.tile_id === id);
    if (!tile) continue;
    let defence = tile.level * r.defence_per_tile_level;
    for (const g of snap.guards) {
      const house = snap.tiles.find((t) => t.tile_id === g.tile_id);
      if (house && Math.max(Math.abs(house.x - tile.x), Math.abs(house.y - tile.y)) <= guardRadius) defence += g.strength;
    }
    const chance = attack / (attack + defence);
    hits.push({ tile_id: id, defence, chance, success: rng.next() < chance });
  }
  const wins = hits.filter((h) => h.success).length;
  const perHit = r.loot_pct_base + r.loot_pct_per_defender_level * snap.level;
  return { attack, hits, loot_pct: Math.min(r.loot_pct_max, perHit * wins) };
}

export async function resolveRaid(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('raiding');
  const raidId = str(ctx.body, 'raid_id');
  const actions = ctx.body.actions;
  if (!Array.isArray(actions)) throw bad('invalid_actions', 'actions must be an array of {tile_id}');
  const tileIds = actions.map((a) => (isObject(a) && typeof a.tile_id === 'string' ? a.tile_id : null));
  if (tileIds.some((t) => t === null)) throw bad('invalid_actions');
  return runAction(ctx, 'raids/resolve', async () => {
    const r = rcfg(ctx.cfg);
    if (tileIds.length > r.max_actions) throw bad('too_many_actions');
    const raid = await ctx.db.prepare('SELECT * FROM raids WHERE raid_id = ? AND attacker_id = ?').bind(raidId, ctx.accountId).first<RaidRow>();
    if (!raid) throw new ApiError(404, 'raid_not_found');
    if (raid.status === 'expired') throw new ApiError(409, 'raid_expired', 'The raid expired with no loot and no penalty');
    if (raid.status !== 'pending') throw new ApiError(409, 'raid_not_pending', undefined, { status: raid.status });
    if (raid.expires_at <= ctx.now) {
      await ctx.db.prepare("UPDATE raids SET status = 'expired' WHERE raid_id = ?").bind(raid.raid_id).run();
      throw new ApiError(409, 'raid_expired', 'The raid expired with no loot and no penalty');
    }
    const snap = parseJson<Snapshot>(raid.defender_snapshot, null as unknown as Snapshot);
    const me = await attackerLevel(ctx.db, ctx.accountId);
    const seed = randomU32();
    const sim = simulateRaid(r, me.level, snap, [...new Set(tileIds as string[])], ctx.cfg.get<{ radius: number }>('guards').radius, new Rng(seed));

    // Loot: a share of what the snapshot showed, never more than the defender holds now.
    const live = await loadBalances(ctx.db, raid.defender_id);
    const loot: Record<string, number> = {};
    for (const cur of r.lootable) {
      const take = Math.min(live[cur] ?? 0, Math.floor((snap.lootable[cur] ?? 0) * sim.loot_pct));
      if (take > 0) loot[cur] = take;
    }
    const attackerOut = applyGrants(ctx.cfg, await loadBalances(ctx.db, ctx.accountId), loot, capsFor(ctx.cfg, await loadTiles(ctx.db, ctx.accountId)));
    const statements: D1Stmt[] = [...currencyStmts(ctx.db, ctx.accountId, attackerOut.granted)];
    statements.push(...currencyStmts(ctx.db, raid.defender_id, Object.fromEntries(Object.entries(loot).map(([c, v]) => [c, -v]))));

    // Timer penalty on every tile hit successfully.
    const penalised = sim.hits.filter((h) => h.success).map((h) => h.tile_id);
    const penaltyMs = r.penalty_seconds * 1000;
    const penaltyEnds = penalised.length ? ctx.now + penaltyMs : null;
    for (const tileId of penalised) {
      statements.push(timerStmt(ctx.db, raid.defender_id, 'raid_penalty', { tile_id: tileId, raid_id: raid.raid_id }, ctx.now, ctx.now + penaltyMs).stmt);
      statements.push(ctx.db.prepare("UPDATE timers SET ends_at = ends_at + ? WHERE account_id = ? AND kind = 'excavate' AND claimed_at IS NULL AND json_extract(payload, '$.tile_id') = ?").bind(penaltyMs, raid.defender_id, tileId));
      statements.push(ctx.db.prepare('UPDATE base_tiles SET timer_ends_at = timer_ends_at + ? WHERE tile_id = ? AND timer_ends_at IS NOT NULL').bind(penaltyMs, tileId));
    }
    const report: RaidReport = { attacker_handle: me.handle, loot_lost: loot, penalty: { tile_ids: penalised, ends_at: penaltyEnds }, revenge_target_id: ctx.accountId, raid_id: raid.raid_id };
    const cooldown = ctx.now + r.attacker_cooldown_minutes * 60_000;
    const outcome = { seed, sim, loot_taken: loot, attacker_received: attackerOut.granted, attacker_capped: attackerOut.capped, tiles_penalised: penalised, penalty_ends_at: penaltyEnds };
    statements.push(
      mailStmt(ctx.db, raid.defender_id, 'raid_report', report, ctx.now, ctx.cfg.get<{ expiry_days: number }>('mail').expiry_days),
      ctx.db.prepare("UPDATE raids SET status = 'resolved', outcome = ?, cooldown_ends_at = ? WHERE raid_id = ? AND status = 'pending'").bind(JSON.stringify(outcome), cooldown, raid.raid_id),
      ctx.db.prepare('UPDATE players SET raid_cooldown_ends_at = ? WHERE account_id = ?').bind(cooldown, ctx.accountId),
      ctx.db.prepare('UPDATE players SET raid_shield_ends_at = ? WHERE account_id = ?').bind(ctx.now + r.defender_shield_minutes * 60_000, raid.defender_id),
      touchVersion(ctx.db, raid.defender_id),
    );
    return {
      statements,
      result: { raid_id: raid.raid_id, outcome, cooldown_ends_at: cooldown },
      audit: 'raid_resolve',
      events: [{ type: 'raid', payload: { raid_id: raid.raid_id, defender_id: raid.defender_id, wins: penalised.length, loot } }],
    };
  });
}

export async function history(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('raiding');
  const rows = (await ctx.db.prepare('SELECT raid_id, attacker_id, defender_id, outcome, status, cooldown_ends_at, created_at FROM raids WHERE attacker_id = ? OR defender_id = ? ORDER BY created_at DESC LIMIT 50').bind(ctx.accountId, ctx.accountId).all<RaidRow>()).results;
  return { raids: rows.map((x) => ({ ...x, role: x.attacker_id === ctx.accountId ? 'attacker' : 'defender', outcome: parseJson(x.outcome, null) })) };
}
