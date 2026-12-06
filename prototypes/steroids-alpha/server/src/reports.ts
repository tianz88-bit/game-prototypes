// Error reports and Arena results (owner, 6 December 2026).
//   POST /errors          one bounded client error report (no name, account or address)
//   GET  /errors?hours=N  the most frequent errors in the last N hours, with a sample stack
//   GET  /arena/results   the latest finished Arena matches and the last 24 hours' pilot leaderboard
import type { D1Like } from './bank';

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' };
const clip = (v: unknown, n: number): string => String(v ?? '').replace(/[\u0000-\u001f]+/g, ' ').slice(0, n);

export async function errorsRoute(request: Request, db: D1Like | undefined): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Allow-Methods': 'GET, POST' } });
  if (!db) return Response.json({ error: 'no database' }, { status: 503, headers: CORS });
  if (request.method === 'POST') {
    const text = await request.text();
    if (text.length > 4000) return new Response('too large', { status: 413, headers: CORS });
    let b: Record<string, unknown>;
    try { b = JSON.parse(text); } catch { return new Response('bad json', { status: 400, headers: CORS }); }
    const message = clip(b.message, 300);
    if (!message) return new Response('bad report', { status: 400, headers: CORS });
    await db.prepare('INSERT INTO client_errors (at, version, scene, platform, message, stack) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(Date.now(), clip(b.version, 24), clip(b.scene, 24), clip(b.platform, 40), message, String(b.stack ?? '').slice(0, 1500)).run();
    return new Response(null, { status: 204, headers: CORS });
  }
  const hours = Math.max(1, Math.min(24 * 14, Number(new URL(request.url).searchParams.get('hours')) || 24));
  const rows = await db.prepare('SELECT message, COUNT(*) AS count, MAX(at) AS last_at, MAX(version) AS version, MAX(scene) AS scene, MAX(platform) AS platform, MAX(stack) AS stack FROM client_errors WHERE at > ? GROUP BY message ORDER BY count DESC LIMIT 30')
    .bind(Date.now() - hours * 3600_000).all();
  return Response.json({ hours, errors: (rows as { results?: unknown[] }).results ?? [] }, { headers: CORS });
}

export interface ArenaResult { match: string; seconds: number; winner: number; kills: number[]; mvp: string; pilots: { name: string; side: number; kills: number; deaths: number; damage: number; bot: boolean }[] }

export async function saveArenaResult(db: D1Like, r: ArenaResult): Promise<void> {
  await db.prepare('INSERT OR REPLACE INTO arena_matches (match, at, seconds, winner, kills_crimson, kills_azure, mvp, pilots) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(clip(r.match, 24), Date.now(), Math.round(r.seconds), r.winner, r.kills[0] ?? 0, r.kills[1] ?? 0, clip(r.mvp, 24), JSON.stringify(r.pilots.slice(0, 12))).run();
}

export async function arenaResultsRoute(request: Request, db: D1Like | undefined): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Allow-Methods': 'GET' } });
  if (!db) return Response.json({ error: 'no database' }, { status: 503, headers: CORS });
  const rows = (((await db.prepare('SELECT match, at, seconds, winner, kills_crimson, kills_azure, mvp, pilots FROM arena_matches WHERE at > ? ORDER BY at DESC LIMIT 200').bind(Date.now() - 24 * 3600_000).all()) as { results?: unknown[] }).results ?? []) as { match: string; at: number; seconds: number; winner: number; kills_crimson: number; kills_azure: number; mvp: string; pilots: string }[];
  // Tonight's leaderboard: human pilots only, by wins, then kills.
  const board = new Map<string, { name: string; matches: number; wins: number; kills: number; deaths: number; mvps: number }>();
  for (const m of rows) {
    let pilots: ArenaResult['pilots'] = [];
    try { pilots = JSON.parse(m.pilots); } catch { /* skip a bad row */ }
    for (const p of pilots) {
      if (p.bot) continue;
      const e = board.get(p.name) ?? { name: p.name, matches: 0, wins: 0, kills: 0, deaths: 0, mvps: 0 };
      e.matches++; e.kills += p.kills; e.deaths += p.deaths;
      if (m.winner && m.winner === p.side) e.wins++;
      if (m.mvp === p.name) e.mvps++;
      board.set(p.name, e);
    }
  }
  const leaders = [...board.values()].sort((a, b) => b.wins - a.wins || b.kills - a.kills || a.deaths - b.deaths).slice(0, 10);
  const latest = rows.slice(0, 10).map(({ pilots: _p, ...m }) => m);
  return Response.json({ matches: rows.length, latest, leaders }, { headers: CORS });
}
