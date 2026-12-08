// Prospectors backend: one Cloudflare Worker + D1 (BRIEF.md). REST + JSON, Bearer JWT.
// Every response: { ok, data | error, meta: { server_time, config_version, has_unread, client } }.
import { admin, requireAdmin, requireNonProd, seed, staging, stagingLogin, status } from './admin';
import { authenticate, changeHandle, confirmEmail, deleteAccount, exportSave, guest, login, logout, refresh, report, sessionIdOf, upgrade } from './auth';
import { guardTile, unlockTile, upgradeTile } from './base';
import { loadConfig } from './config';
import type { Config } from './config';
import { CONSOLE_HTML } from './console';
import { VersionConflict, bodyObject } from './context';
import type { Ctx } from './context';
import { runCron } from './cron';
import { collect, listBoards, roll } from './dig';
import { hasUnread, listMail, readMail, unreadCount } from './mail';
import { history, resolveRaid, startRaid, targets } from './raids';
import { buy, getShop } from './shop';
import { fullState, getState, writeState } from './state';
import { claim, usePotion } from './timers';
import { ApiError, compareVersions, environmentOf } from './util';
import type { Env } from './util';

type Handler = (ctx: Ctx) => Promise<Record<string, unknown>>;

/** Routes needing a player session. */
const PLAYER: Record<string, Handler> = {
  'GET /player/state': getState,
  'POST /player/state': writeState,
  'POST /player/handle': changeHandle,
  'POST /player/report': report,
  'POST /dig/roll': roll,
  'POST /dig/collect': collect,
  'GET /dig/boards': listBoards,
  'POST /base/tile/unlock': unlockTile,
  'POST /base/tile/upgrade': upgradeTile,
  'POST /base/tile/guard': guardTile,
  'POST /timers/claim': claim,
  'POST /potions/use': usePotion,
  'GET /mail': listMail,
  'POST /mail/read': readMail,
  'GET /mail/unread_count': unreadCount,
  'POST /raids/start': startRaid,
  'POST /raids/resolve': resolveRaid,
  'GET /raids/history': history,
  'GET /raids/targets': targets,
  'GET /shop': getShop,
  'POST /shop/buy': buy,
  'GET /auth/export': exportSave,
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Client-Version, X-Platform, X-Admin-Key',
  'Access-Control-Max-Age': '86400',
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } });
}

/** Client version gate (BRIEF 12): force below min, soft when behind current. Per platform. */
function clientMeta(cfg: Config, request: Request): Record<string, unknown> {
  const platform = request.headers.get('X-Platform') ?? 'web';
  const version = request.headers.get('X-Client-Version');
  const v = cfg.get<Record<string, { min: string; current: string }>>('client_versions')?.[platform];
  if (!v) return { platform, update: null };
  let update: 'force' | 'soft' | null = null;
  if (version) {
    if (compareVersions(version, v.min) < 0) update = 'force';
    else if (compareVersions(version, v.current) < 0) update = 'soft';
  }
  return { platform, min_supported_version: v.min, current_version: v.current, update };
}

/** Token bucket in D1: per_minute refill, burst capacity. One upsert per request. */
async function rateLimit(env: Env, cfg: Config, bucket: string, now: number): Promise<void> {
  const r = cfg.get<{ per_minute: number; burst: number }>('rate_limit');
  const row = await env.DB.prepare(
    `INSERT INTO rate_limits (bucket, tokens, updated_at) VALUES (?1, ?2 - 1, ?3)
     ON CONFLICT (bucket) DO UPDATE SET tokens = MAX(-1, MIN(?2, tokens + (?3 - updated_at) * ?4) - 1), updated_at = ?3
     RETURNING tokens`,
  )
    .bind(bucket, r.burst, now, r.per_minute / 60_000)
    .first<{ tokens: number }>();
  if (row && row.tokens < 0) throw new ApiError(429, 'rate_limited', 'Too many requests');
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  if (request.method !== 'POST') return {};
  const text = await request.text();
  if (text.length > 65_536) throw new ApiError(413, 'body_too_large');
  if (text.trim() === '') return {};
  try {
    return bodyObject(JSON.parse(text));
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(400, 'invalid_json');
  }
}

export async function handle(request: Request, env: Env, now = Date.now()): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const route = `${request.method} ${path}`;
  let cfg = await loadConfig(env.DB, now, null);
  let accountId: string | null = null;
  const meta = (): Record<string, unknown> => ({ server_time: now, config_version: cfg.version, client: clientMeta(cfg, request) });
  try {
    if (route === 'GET /' ) {
      if (environmentOf(env) === 'prod') return json(200, { ok: true, data: { service: 'prospectors' }, meta: meta() });
      return new Response(CONSOLE_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
    }
    if (route === 'GET /health') return json(200, { ok: true, data: { environment: environmentOf(env), deploy_version: env.DEPLOY_VERSION ?? 'local' }, meta: meta() });
    if (route === 'GET /status') {
      if (environmentOf(env) === 'prod') await requireAdmin(env, request, cfg, now);
      return json(200, { ok: true, data: await status(env, now, cfg), meta: meta() });
    }
    if (route === 'GET /config/public') {
      // With a session, rollout buckets resolve for that account; without one, the baseline.
      if (request.headers.get('Authorization')) {
        accountId = await authenticate(env, request, now).catch(() => null);
        if (accountId) cfg = cfg.withOverrides({}, accountId);
      }
      return json(200, { ok: true, data: { config: cfg.publicValues(), config_version: cfg.version }, meta: meta() });
    }

    const body = await readBody(request);

    // Unauthenticated: rate-limited per IP.
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local';
    const open: Record<string, () => Promise<Record<string, unknown>>> = {
      'POST /auth/guest': () => guest(env, cfg, body, now),
      'POST /auth/refresh': () => refresh(env, cfg, body, now),
      'POST /auth/login': () => login(env, cfg, body, now),
      'POST /auth/email/confirm': () => confirmEmail(env, cfg, body, now),
      'POST /staging/seed': () => seed(env, now),
      'POST /staging/login': () => stagingLogin(env, cfg, body, now),
    };
    if (open[route]) {
      if (path.startsWith('/staging')) requireNonProd(env);
      await rateLimit(env, cfg, `ip:${ip}`, now);
      const data = await open[route]();
      return json(200, { ok: true, data, meta: meta() });
    }

    if (path.startsWith('/admin/')) {
      const adminId = await requireAdmin(env, request, cfg, now);
      const ctx: Ctx = { env, db: env.DB, now, cfg, accountId: adminId ?? 'admin-key', body, url };
      return json(200, { ok: true, data: await admin(ctx, path.slice('/admin/'.length), request.method), meta: meta() });
    }

    accountId = await authenticate(env, request, now);
    cfg = cfg.withOverrides({}, accountId);
    await rateLimit(env, cfg, `acct:${accountId}`, now);
    await env.DB.prepare('UPDATE accounts SET last_seen_at = ? WHERE account_id = ? AND last_seen_at < ?').bind(now, accountId, now - 30_000).run();
    const ctx: Ctx = { env, db: env.DB, now, cfg, accountId, body, url };

    let data: Record<string, unknown>;
    if (route === 'POST /auth/logout') data = await logout(env, accountId, await sessionIdOf(env, request, now), body);
    else if (route === 'POST /auth/upgrade') data = await upgrade(env, accountId, body, now);
    else if (route === 'POST /auth/delete') data = await deleteAccount(env, accountId, now);
    else if (path.startsWith('/staging/') && request.method === 'POST') data = await staging(ctx, path.slice('/staging/'.length));
    else if (PLAYER[route]) data = await PLAYER[route](ctx);
    else throw new ApiError(404, 'not_found');
    return json(200, { ok: true, data, meta: { ...meta(), has_unread: await hasUnread(env.DB, accountId, now) } });
  } catch (e) {
    if (e instanceof ApiError) {
      const error: Record<string, unknown> = { code: e.code, message: e.message, ...e.extra };
      if (e instanceof VersionConflict && accountId) error.state = await fullState(env.DB, cfg, accountId, now);
      return json(e.status, { ok: false, error, meta: meta() });
    }
    const message = e instanceof Error ? `${e.message}` : String(e);
    try {
      await env.DB.prepare('INSERT INTO errors (route, message, created_at) VALUES (?, ?, ?)').bind(route, message.slice(0, 500), now).run();
    } catch {
      // Logging must never mask the original failure.
    }
    return json(500, { ok: false, error: { code: 'internal', message: 'Internal error' }, meta: meta() });
  }
}

export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handle(request, env);
  },
  async scheduled(_event: unknown, env: Env): Promise<void> {
    await runCron(env, Date.now());
  },
};
