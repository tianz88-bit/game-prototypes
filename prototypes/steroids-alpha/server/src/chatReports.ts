// Chat reports (owner, 18 December 2026): stored by the planet room when a pilot reports a line
// (room.ts report), listed for the owner at /manage/chat (admin.ts, behind Cloudflare Access).
import type { D1Like } from './bank';
import type { ChatLine } from '../../sim/chat';

export interface ChatReportRow { id: number; at: number; planet: string; said_at: number; pilot: string; message: string; reporter: string; reason: string }

export async function storeChatReport(db: D1Like, r: { planet: string; line: ChatLine; reporter: string; reason: string }): Promise<void> {
  await db.prepare('INSERT INTO chat_reports (at, planet, said_at, pilot, message, reporter, reason) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(Date.now(), r.planet.slice(0, 16), r.line.at, r.line.name.slice(0, 24), r.line.text.slice(0, 300), r.reporter.slice(0, 24), r.reason.slice(0, 60)).run();
}

/** The newest reports first, for the owner page. */
export async function listChatReports(db: D1Like, days: number): Promise<ChatReportRow[]> {
  const since = Date.now() - Math.max(1, Math.min(365, days)) * 86400_000;
  const rows = await db.prepare('SELECT id, at, planet, said_at, pilot, message, reporter, reason FROM chat_reports WHERE at > ? ORDER BY at DESC LIMIT 500').bind(since).all();
  return ((rows as { results?: unknown[] }).results ?? []) as ChatReportRow[];
}
