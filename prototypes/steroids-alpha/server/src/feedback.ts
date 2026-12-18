// In-game feedback (owner, 18 December 2026). Players write a note from the in-flight menu or
// Settings; it lands in D1 (table feedback, migration 0005) and the owner reads it at /manage/feedback.
//   POST /feedback   one note: { kind: bug|idea|other, message, pilot, version, scene, planet, device, platform, screen, fps }
// Reading is owner-only (admin.ts, behind Cloudflare Access): the public route only accepts notes.
import type { D1Like } from './bank';
import { sha256 } from './bank';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' };
const clip = (v: unknown, n: number): string => String(v ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, n);
export const FEEDBACK_MAX = 1000;
/** Notes one connection may send per hour. */
export const FEEDBACK_PER_HOUR = 6;
const KINDS = ['bug', 'idea', 'other'] as const;
type Kind = (typeof KINDS)[number];

export interface FeedbackRow { id: number; at: number; kind: Kind; message: string; pilot: string; version: string; scene: string; planet: string; device: string; platform: string; screen: string; fps: number }

export async function feedbackRoute(request: Request, db: D1Like | undefined): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Allow-Methods': 'POST' } });
  if (request.method !== 'POST') return new Response('POST only', { status: 405, headers: CORS });
  if (!db) return Response.json({ error: 'no database' }, { status: 503, headers: CORS });
  const text = await request.text();
  if (text.length > 6000) return Response.json({ error: 'too large' }, { status: 413, headers: CORS });
  let b: Record<string, unknown>;
  try { b = JSON.parse(text); } catch { return Response.json({ error: 'bad json' }, { status: 400, headers: CORS }); }
  const kind = KINDS.includes(b.kind as Kind) ? (b.kind as Kind) : null;
  const message = String(b.message ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ').trim().slice(0, FEEDBACK_MAX);
  if (!kind || message.length < 3) return Response.json({ error: 'write a few words first' }, { status: 400, headers: CORS });
  const now = Date.now(), day = new Date(now).toISOString().slice(0, 10);
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
  const ipDay = (await sha256(`feedback:${day}:${ip}`)).slice(0, 24);
  const recent = await db.prepare('SELECT COUNT(*) AS n FROM feedback WHERE ip_day = ? AND at > ?').bind(ipDay, now - 3600_000).first<{ n: number }>();
  if ((recent?.n ?? 0) >= FEEDBACK_PER_HOUR) return Response.json({ error: 'thanks, that is plenty for now; try again in an hour' }, { status: 429, headers: CORS });
  const fps = Math.max(0, Math.min(999, Math.round(Number(b.fps) || 0)));
  await db.prepare('INSERT INTO feedback (at, kind, message, pilot, version, scene, planet, device, platform, screen, fps, ip_day) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(now, kind, message, clip(b.pilot, 24), clip(b.version, 24), clip(b.scene, 24), clip(b.planet, 16), clip(b.device, 8), clip(b.platform, 40), clip(b.screen, 24), fps, ipDay).run();
  return new Response(null, { status: 204, headers: CORS });
}

/** The newest notes first, for the owner page. */
export async function listFeedback(db: D1Like, days: number, kind?: string): Promise<FeedbackRow[]> {
  const since = Date.now() - Math.max(1, Math.min(365, days)) * 86400_000;
  const filter = KINDS.includes(kind as Kind) ? kind : null;
  const rows = filter
    ? await db.prepare('SELECT id, at, kind, message, pilot, version, scene, planet, device, platform, screen, fps FROM feedback WHERE at > ? AND kind = ? ORDER BY at DESC LIMIT 500').bind(since, filter).all()
    : await db.prepare('SELECT id, at, kind, message, pilot, version, scene, planet, device, platform, screen, fps FROM feedback WHERE at > ? ORDER BY at DESC LIMIT 500').bind(since).all();
  return ((rows as { results?: unknown[] }).results ?? []) as FeedbackRow[];
}
