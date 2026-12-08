// Inbox (BRIEF 4): structured mail, a has_unread flag on every response, announcements from config.
import type { Ctx } from './context';
import { ApiError, parseJson, str, uuid } from './util';
import type { D1Like, D1Stmt } from './util';

export interface RaidReport {
  attacker_handle: string;
  loot_lost: Record<string, number>;
  penalty: { tile_ids: string[]; ends_at: number | null };
  revenge_target_id: string;
  raid_id: string;
}

export function mailStmt(db: D1Like, recipient: string, kind: 'raid_report' | 'system' | 'reward', payload: unknown, now: number, expiryDays: number): D1Stmt {
  return db
    .prepare('INSERT INTO mail (mail_id, recipient_id, sender_id, kind, payload, created_at, expires_at) VALUES (?, ?, NULL, ?, ?, ?, ?)')
    .bind(uuid(), recipient, kind, JSON.stringify(payload), now, now + expiryDays * 86_400_000);
}

export async function hasUnread(db: D1Like, accountId: string, now: number): Promise<boolean> {
  const row = await db.prepare('SELECT 1 AS x FROM mail WHERE recipient_id = ? AND read_at IS NULL AND expires_at > ? LIMIT 1').bind(accountId, now).first();
  return row !== null;
}

interface Announcement {
  id: string;
  title: string;
  body: string;
  starts_at?: number;
  ends_at?: number;
}

export async function listMail(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('mail');
  const rows = (await ctx.db.prepare('SELECT mail_id, kind, payload, created_at, read_at, expires_at FROM mail WHERE recipient_id = ? AND expires_at > ? ORDER BY created_at DESC LIMIT 100').bind(ctx.accountId, ctx.now).all<{ mail_id: string; kind: string; payload: string; created_at: number; read_at: number | null; expires_at: number }>()).results;
  const announcements = (ctx.cfg.get<Announcement[]>('announcements') ?? []).filter((a) => (a.starts_at ?? 0) <= ctx.now && (a.ends_at ?? Infinity) > ctx.now);
  return {
    mail: rows.map((r) => ({ ...r, payload: parseJson(r.payload, {}) })),
    announcements,
    poll_seconds: ctx.cfg.get<{ poll_seconds: number }>('mail').poll_seconds,
  };
}

export async function readMail(ctx: Ctx): Promise<Record<string, unknown>> {
  ctx.cfg.require('mail');
  const id = str(ctx.body, 'mail_id');
  const res = await ctx.db.prepare('UPDATE mail SET read_at = COALESCE(read_at, ?) WHERE mail_id = ? AND recipient_id = ?').bind(ctx.now, id, ctx.accountId).run();
  if (!res.meta?.changes) throw new ApiError(404, 'mail_not_found');
  return { mail_id: id, read: true };
}

export async function unreadCount(ctx: Ctx): Promise<Record<string, unknown>> {
  const row = await ctx.db.prepare('SELECT COUNT(*) AS n FROM mail WHERE recipient_id = ? AND read_at IS NULL AND expires_at > ?').bind(ctx.accountId, ctx.now).first<{ n: number }>();
  return { unread: row?.n ?? 0 };
}
