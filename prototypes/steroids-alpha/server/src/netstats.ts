// Anonymous network health (owner, 28 November 2026). POST /netstats stores one bounded row per run;
// GET /netstats returns aggregates only (no per-run rows), so connection quality can be read from
// outside without exposing anything about a player.
import type { D1Like } from './bank';

const FIELDS = ['seconds', 'rttP50', 'rttP95', 'jitter', 'gapP95', 'gapMax', 'corrections', 'maxCorrection', 'drops', 'resumes', 'kbps', 'close'] as const;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Cache-Control': 'no-store' };

export async function netstatsRoute(request: Request, db: D1Like | undefined, planets: readonly string[]): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Allow-Methods': 'GET, POST' } });
  if (!db) return Response.json({ error: 'no database' }, { status: 503, headers: CORS });
  if (request.method === 'POST') {
    const text = await request.text();
    if (text.length > 2000) return new Response('too large', { status: 413, headers: CORS });
    let b: Record<string, unknown>;
    try { b = JSON.parse(text); } catch { return new Response('bad json', { status: 400, headers: CORS }); }
    const run = typeof b.run === 'string' && /^[0-9a-f-]{36}$/.test(b.run) ? b.run : null;
    const planet = typeof b.planet === 'string' && planets.includes(b.planet) ? b.planet : null;
    if (!run || !planet) return new Response('bad report', { status: 400, headers: CORS });
    const n = FIELDS.map((k) => Math.max(0, Math.min(1e6, Math.round(Number(b[k]) || 0))));
    const cf = (request as Request & { cf?: { country?: string; colo?: string } }).cf ?? {};
    await db.prepare(`INSERT OR REPLACE INTO netstats (run, at, planet, country, colo, touch, seconds, rtt_p50, rtt_p95, jitter, gap_p95, gap_max, corrections, max_correction, drops, resumes, kbps, close) VALUES (?, ?, ?, ?, ?, ?, ${FIELDS.map(() => '?').join(', ')})`)
      .bind(run, Date.now(), planet, String(cf.country ?? '').slice(0, 2), String(cf.colo ?? '').slice(0, 4), b.touch ? 1 : 0, ...n).run();
    return new Response(null, { status: 204, headers: CORS });
  }
  const hours = Math.max(1, Math.min(24 * 14, Number(new URL(request.url).searchParams.get('hours')) || 24));
  const since = Date.now() - hours * 3600_000;
  const rows = (await db.prepare(`SELECT country, colo, planet, touch, COUNT(*) AS runs, ROUND(AVG(rtt_p50)) AS rtt_p50, ROUND(AVG(rtt_p95)) AS rtt_p95, ROUND(AVG(jitter)) AS jitter, ROUND(AVG(gap_p95)) AS gap_p95, MAX(gap_max) AS gap_max, ROUND(AVG(corrections * 60.0 / MAX(seconds, 1)), 1) AS corrections_per_min, SUM(drops) AS drops, SUM(resumes) AS resumes, ROUND(AVG(kbps)) AS kbps FROM netstats WHERE at >= ? GROUP BY country, colo, planet, touch ORDER BY runs DESC LIMIT 100`).bind(since).all()) as { results?: unknown[] };
  return Response.json({ hours, groups: rows.results ?? [] }, { headers: CORS });
}
