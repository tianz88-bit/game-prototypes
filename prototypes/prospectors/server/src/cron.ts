// Scheduled Worker (every 15 minutes, BRIEF 7): guard upkeep ticks, raid expiry, mail expiry,
// retention purges and the 30-day purge of deleted accounts.
import { purgeAccountStmts } from './admin';
import { loadConfig } from './config';
import { touchVersion } from './context';
import { upkeepStmts } from './timers';
import type { Env } from './util';

export async function runCron(env: Env, now: number): Promise<Record<string, number>> {
  const db = env.DB;
  const cfg = await loadConfig(db, now, null);
  const ret = cfg.get<{ audit_days: number; events_days: number; deleted_account_days: number; requests_days: number }>('retention');
  const day = 86_400_000;
  const stats: Record<string, number> = { upkeep_accounts: 0, purged_accounts: 0 };

  const due = (await db.prepare("SELECT DISTINCT account_id FROM timers WHERE kind = 'upkeep' AND claimed_at IS NULL AND ends_at <= ? LIMIT 200").bind(now).all<{ account_id: string }>()).results;
  for (const { account_id } of due) {
    const up = await upkeepStmts(db, cfg.withOverrides({}, account_id), account_id, now);
    if (up.statements.length === 0) continue;
    try {
      await db.batch([...up.statements, touchVersion(db, account_id)]);
      stats.upkeep_accounts++;
    } catch {
      // A concurrent write (e.g. the player paying upkeep on login) wins; the next tick retries.
    }
  }

  await db.batch([
    db.prepare("UPDATE raids SET status = 'expired' WHERE status = 'pending' AND expires_at <= ?").bind(now),
    db.prepare('DELETE FROM mail WHERE expires_at <= ?').bind(now),
    db.prepare('DELETE FROM audit_log WHERE created_at < ?').bind(now - ret.audit_days * day),
    db.prepare('DELETE FROM events WHERE created_at < ?').bind(now - ret.events_days * day),
    db.prepare('DELETE FROM requests WHERE created_at < ?').bind(now - ret.requests_days * day),
    db.prepare('DELETE FROM sessions WHERE expires_at < ? OR (revoked = 1 AND created_at < ?)').bind(now, now - 30 * day),
    db.prepare('DELETE FROM auth_links WHERE expires_at < ?').bind(now - day),
    db.prepare('DELETE FROM rate_limits WHERE updated_at < ?').bind(now - 3_600_000),
    db.prepare('DELETE FROM errors WHERE id NOT IN (SELECT id FROM errors ORDER BY id DESC LIMIT 500)'),
  ]);

  const gone = (await db.prepare("SELECT account_id FROM accounts WHERE status = 'deleted' AND deleted_at < ? LIMIT 50").bind(now - ret.deleted_account_days * day).all<{ account_id: string }>()).results;
  for (const { account_id } of gone) {
    await db.batch(purgeAccountStmts(db, account_id));
    stats.purged_accounts++;
  }
  return stats;
}
