// Accounts and sessions (BRIEF 1): guest-first, upgrade keeps the same account, rotating refresh
// tokens stored hashed, one session per device, at most N per account, soft delete, export.
import { runAction } from './context';
import type { Ctx } from './context';
import type { Config } from './config';
import { currencyStmts, loadBalances, requireFunds } from './economy';
import { jwtSecret, signAccess, verifyAccess, verifyIdToken } from './jwt';
import { fullState, newPlayerStmts } from './state';
import { ApiError, bad, environmentOf, randomToken, sha256, str, uuid } from './util';
import type { D1Like, D1Stmt, Env } from './util';

interface SessionCfg {
  access_ttl_ms: number;
  refresh_ttl_ms: number;
  max_per_account: number;
}

export interface Tokens {
  account_id: string;
  access_token: string;
  access_expires_at: number;
  refresh_token: string;
  refresh_expires_at: number;
}

function deviceOf(body: Record<string, unknown>): string {
  const d = body.device_id;
  return typeof d === 'string' && d.length > 0 && d.length <= 100 ? d : 'default';
}

/** Creates a session; the same device's older session and any beyond the per-account cap are revoked. */
export async function sessionStmts(env: Env, cfg: Config, accountId: string, device: string, now: number): Promise<{ statements: D1Stmt[]; tokens: Tokens }> {
  const s = cfg.get<SessionCfg>('sessions');
  const db = env.DB;
  const sessionId = uuid();
  const refresh = randomToken(32);
  const statements: D1Stmt[] = [
    db.prepare('UPDATE sessions SET revoked = 1 WHERE account_id = ? AND device_label = ? AND revoked = 0').bind(accountId, device),
    db.prepare('INSERT INTO sessions (session_id, token_hash, account_id, device_label, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)').bind(sessionId, await sha256(refresh), accountId, device, now, now + s.refresh_ttl_ms),
    // Keep only the newest max_per_account live sessions.
    db
      .prepare('UPDATE sessions SET revoked = 1 WHERE account_id = ? AND revoked = 0 AND session_id NOT IN (SELECT session_id FROM sessions WHERE account_id = ? AND revoked = 0 ORDER BY created_at DESC, rowid DESC LIMIT ?)')
      .bind(accountId, accountId, s.max_per_account),
  ];
  const access = await signAccess(await jwtSecret(env), { sub: accountId, sid: sessionId, iat: Math.floor(now / 1000), exp: Math.floor((now + s.access_ttl_ms) / 1000) });
  return { statements, tokens: { account_id: accountId, access_token: access, access_expires_at: now + s.access_ttl_ms, refresh_token: refresh, refresh_expires_at: now + s.refresh_ttl_ms } };
}

/** Resolves a Bearer access token to an active account with a live session. */
export async function authenticate(env: Env, request: Request, now: number): Promise<string> {
  const h = request.headers.get('Authorization') ?? '';
  const m = /^Bearer (.+)$/.exec(h);
  if (!m) throw new ApiError(401, 'unauthenticated');
  const claims = await verifyAccess(await jwtSecret(env), m[1], now);
  if (!claims) throw new ApiError(401, 'invalid_token');
  const row = await env.DB.prepare('SELECT a.status, s.revoked FROM accounts a JOIN sessions s ON s.account_id = a.account_id WHERE a.account_id = ? AND s.session_id = ?').bind(claims.sub, claims.sid).first<{ status: string; revoked: number }>();
  if (!row || row.revoked) throw new ApiError(401, 'session_revoked');
  if (row.status === 'banned') throw new ApiError(403, 'banned');
  if (row.status !== 'active') throw new ApiError(401, 'account_inactive');
  return claims.sub;
}

export async function sessionIdOf(env: Env, request: Request, now: number): Promise<string | null> {
  const m = /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '');
  if (!m) return null;
  return (await verifyAccess(await jwtSecret(env), m[1], now))?.sid ?? null;
}

const guestHandle = (): string => `p_${randomToken(6).replace(/[-_]/g, 'x').slice(0, 8).toLowerCase()}`;

/** Creates an account with a new player save. Optional handle (seeded test accounts). */
export async function createAccount(env: Env, cfg: Config, now: number, opts: { handle?: string; provider?: string; subjectHash?: string | null; createdAt?: number } = {}): Promise<{ account_id: string; statements: D1Stmt[] }> {
  const id = uuid();
  const handle = opts.handle ?? guestHandle();
  const created = opts.createdAt ?? now;
  return {
    account_id: id,
    statements: [
      env.DB.prepare('INSERT INTO accounts (account_id, handle, auth_provider, auth_subject, created_at, last_seen_at, status) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, handle, opts.provider ?? 'guest', opts.subjectHash ?? null, created, now, 'active'),
      ...newPlayerStmts(env.DB, cfg, id, handle, created),
    ],
  };
}

export async function guest(env: Env, cfg: Config, body: Record<string, unknown>, now: number): Promise<Record<string, unknown>> {
  const acc = await createAccount(env, cfg, now);
  const sess = await sessionStmts(env, cfg, acc.account_id, deviceOf(body), now);
  await env.DB.batch([...acc.statements, ...sess.statements]);
  return { ...sess.tokens, guest: true };
}

export async function refresh(env: Env, cfg: Config, body: Record<string, unknown>, now: number): Promise<Record<string, unknown>> {
  const token = str(body, 'refresh_token', 200);
  const hash = await sha256(token);
  const row = await env.DB.prepare('SELECT s.session_id, s.account_id, s.device_label, s.expires_at, s.revoked, a.status FROM sessions s JOIN accounts a ON a.account_id = s.account_id WHERE s.token_hash = ?').bind(hash).first<{ session_id: string; account_id: string; device_label: string; expires_at: number; revoked: number; status: string }>();
  if (!row || row.revoked || row.expires_at <= now) throw new ApiError(401, 'invalid_refresh_token');
  if (row.status !== 'active') throw new ApiError(403, row.status === 'banned' ? 'banned' : 'account_inactive');
  const s = cfg.get<SessionCfg>('sessions');
  const next = randomToken(32);
  // Rotation: the old token stops working the moment the new one is issued.
  const res = await env.DB.prepare('UPDATE sessions SET token_hash = ?, expires_at = ? WHERE session_id = ? AND token_hash = ? AND revoked = 0').bind(await sha256(next), now + s.refresh_ttl_ms, row.session_id, hash).run();
  if (!res.meta?.changes) throw new ApiError(401, 'invalid_refresh_token');
  const access = await signAccess(await jwtSecret(env), { sub: row.account_id, sid: row.session_id, iat: Math.floor(now / 1000), exp: Math.floor((now + s.access_ttl_ms) / 1000) });
  return { account_id: row.account_id, access_token: access, access_expires_at: now + s.access_ttl_ms, refresh_token: next, refresh_expires_at: now + s.refresh_ttl_ms };
}

export async function logout(env: Env, accountId: string, sessionId: string | null, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  if (body.all === true) await env.DB.prepare('UPDATE sessions SET revoked = 1 WHERE account_id = ?').bind(accountId).run();
  else await env.DB.prepare('UPDATE sessions SET revoked = 1 WHERE session_id = ? AND account_id = ?').bind(sessionId ?? '', accountId).run();
  return { logged_out: true, all: body.all === true };
}

type Identity = { kind: 'subject'; provider: string; subjectHash: string; emailHash: string | null } | { kind: 'email'; emailHash: string };

async function identityFrom(env: Env, body: Record<string, unknown>, now: number): Promise<Identity> {
  const provider = str(body, 'provider', 20);
  if (provider === 'dev') {
    if (environmentOf(env) === 'prod') throw new ApiError(404, 'unknown_provider');
    return { kind: 'subject', provider: 'dev', subjectHash: await sha256(`dev:${str(body, 'subject', 100)}`), emailHash: null };
  }
  if (provider === 'google' || provider === 'apple') {
    const aud = provider === 'google' ? env.GOOGLE_CLIENT_ID : env.APPLE_CLIENT_ID;
    if (!aud) throw new ApiError(501, 'provider_not_configured', `${provider} sign-in needs ${provider.toUpperCase()}_CLIENT_ID on the Worker`);
    const v = await verifyIdToken(provider, str(body, 'id_token', 4096), aud, now);
    if (!v) throw new ApiError(401, 'invalid_id_token');
    return { kind: 'subject', provider, subjectHash: await sha256(`${provider}:${v.sub}`), emailHash: v.email ? await sha256(v.email.toLowerCase()) : null };
  }
  if (provider === 'email') {
    const email = str(body, 'email', 254).trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw bad('invalid_email');
    return { kind: 'email', emailHash: await sha256(email) };
  }
  throw bad('unknown_provider');
}

/**
 * An email link. There is no email sender in this build: outside prod the link token comes back in
 * the response (dev_link_token) so the flow is testable; on prod it answers 501 until one exists.
 */
async function emailLink(env: Env, emailHash: string, purpose: 'upgrade' | 'login', accountId: string | null, now: number): Promise<Record<string, unknown>> {
  if (environmentOf(env) === 'prod') throw new ApiError(501, 'email_not_configured', 'Email sign-in needs an email sender, not in this build');
  const token = randomToken(24);
  await env.DB.prepare('INSERT INTO auth_links (token_hash, account_id, email_hash, purpose, expires_at) VALUES (?, ?, ?, ?, ?)').bind(await sha256(token), accountId, emailHash, purpose, now + 30 * 60_000).run();
  return { link_sent: true, dev_link_token: token };
}

async function linkStmts(db: D1Like, accountId: string, provider: string, subjectHash: string | null, emailHash: string | null): Promise<D1Stmt> {
  return db.prepare('UPDATE accounts SET auth_provider = ?, auth_subject = COALESCE(?, auth_subject), email_hash = COALESCE(?, email_hash) WHERE account_id = ?').bind(provider, subjectHash, emailHash, accountId);
}

/** Guest -> registered. Same account_id, inventory and base: only the identity columns change. */
export async function upgrade(env: Env, accountId: string, body: Record<string, unknown>, now: number): Promise<Record<string, unknown>> {
  const id = await identityFrom(env, body, now);
  if (id.kind === 'email') {
    const taken = await env.DB.prepare('SELECT account_id FROM accounts WHERE email_hash = ? AND account_id != ?').bind(id.emailHash, accountId).first();
    if (taken) throw new ApiError(409, 'identity_in_use');
    return emailLink(env, id.emailHash, 'upgrade', accountId, now);
  }
  const taken = await env.DB.prepare('SELECT account_id FROM accounts WHERE auth_subject = ?').bind(id.subjectHash).first<{ account_id: string }>();
  if (taken && taken.account_id !== accountId) throw new ApiError(409, 'identity_in_use');
  await (await linkStmts(env.DB, accountId, id.provider, id.subjectHash, id.emailHash)).run();
  return { account_id: accountId, registered: true, auth_provider: id.provider };
}

/** Sign in on a new device with a registered identity. */
export async function login(env: Env, cfg: Config, body: Record<string, unknown>, now: number): Promise<Record<string, unknown>> {
  const id = await identityFrom(env, body, now);
  if (id.kind === 'email') {
    const acc = await env.DB.prepare("SELECT account_id FROM accounts WHERE email_hash = ? AND status = 'active'").bind(id.emailHash).first();
    // Same answer whether or not the address is known, so this cannot probe for accounts.
    if (!acc) return { link_sent: true };
    return emailLink(env, id.emailHash, 'login', null, now);
  }
  const acc = await env.DB.prepare('SELECT account_id, status FROM accounts WHERE auth_subject = ?').bind(id.subjectHash).first<{ account_id: string; status: string }>();
  if (!acc || acc.status === 'deleted') throw new ApiError(404, 'no_account_for_identity');
  if (acc.status === 'banned') throw new ApiError(403, 'banned');
  const sess = await sessionStmts(env, cfg, acc.account_id, deviceOf(body), now);
  await env.DB.batch(sess.statements);
  return { ...sess.tokens };
}

export async function confirmEmail(env: Env, cfg: Config, body: Record<string, unknown>, now: number): Promise<Record<string, unknown>> {
  const hash = await sha256(str(body, 'token', 200));
  const link = await env.DB.prepare('SELECT * FROM auth_links WHERE token_hash = ?').bind(hash).first<{ account_id: string | null; email_hash: string; purpose: string; expires_at: number; used_at: number | null }>();
  if (!link || link.used_at !== null || link.expires_at <= now) throw new ApiError(401, 'invalid_link');
  await env.DB.prepare('UPDATE auth_links SET used_at = ? WHERE token_hash = ?').bind(now, hash).run();
  let accountId = link.account_id;
  if (link.purpose === 'upgrade' && accountId) {
    await (await linkStmts(env.DB, accountId, 'email', null, link.email_hash)).run();
  } else {
    const acc = await env.DB.prepare("SELECT account_id FROM accounts WHERE email_hash = ? AND status = 'active'").bind(link.email_hash).first<{ account_id: string }>();
    if (!acc) throw new ApiError(404, 'no_account_for_identity');
    accountId = acc.account_id;
  }
  const sess = await sessionStmts(env, cfg, accountId!, deviceOf(body), now);
  await env.DB.batch(sess.statements);
  return { ...sess.tokens, registered: true };
}

/** Soft delete: personal fields nulled, sessions revoked; game data purged by cron after 30 days. */
export async function deleteAccount(env: Env, accountId: string, now: number): Promise<Record<string, unknown>> {
  await env.DB.batch([
    env.DB.prepare("UPDATE accounts SET status = 'deleted', handle = NULL, auth_subject = NULL, email_hash = NULL, deleted_at = ? WHERE account_id = ?").bind(now, accountId),
    env.DB.prepare('UPDATE players SET handle = NULL WHERE account_id = ?').bind(accountId),
    env.DB.prepare('UPDATE sessions SET revoked = 1 WHERE account_id = ?').bind(accountId),
  ]);
  return { deleted: true, purge_after_days: 30 };
}

export async function exportSave(ctx: Ctx): Promise<Record<string, unknown>> {
  const db = ctx.db;
  const all = async (sql: string): Promise<unknown[]> => (await db.prepare(sql).bind(ctx.accountId).all()).results;
  return {
    exported_at: ctx.now,
    state: await fullState(db, ctx.cfg, ctx.accountId, ctx.now),
    boards: await all('SELECT board_id, world_id, board_index, status, hp_remaining, created_at, cleared_at FROM boards WHERE account_id = ?'),
    mail: await all('SELECT mail_id, kind, payload, created_at, read_at FROM mail WHERE recipient_id = ?'),
    raids: await all('SELECT raid_id, attacker_id, defender_id, outcome, status, created_at FROM raids WHERE attacker_id = ?1 OR defender_id = ?1'),
    purchases: await all('SELECT purchase_id, item_id, price, provider, created_at FROM purchases WHERE account_id = ?'),
    sessions: await all('SELECT session_id, device_label, created_at, expires_at, revoked FROM sessions WHERE account_id = ?'),
  };
}

interface HandleRules {
  min: number;
  max: number;
  change_cost_gems: number;
  reserved: string[];
  profanity: string[];
}

export function validateHandle(cfg: Config, handle: string, allowTest = false): void {
  const r = cfg.get<HandleRules>('handle_rules');
  if (handle.length < r.min || handle.length > r.max) throw bad('handle_length', `Handles are ${r.min}-${r.max} characters`);
  if (!/^[A-Za-z0-9_]+$/.test(handle)) throw bad('handle_characters', 'Letters, digits and _ only');
  const lower = handle.toLowerCase();
  if (r.reserved.some((w) => lower.includes(w))) throw bad('handle_reserved');
  if (!allowTest && lower.startsWith('test_')) throw bad('handle_reserved');
  if (r.profanity.some((w) => lower.includes(w))) throw bad('handle_not_allowed');
}

/** First change is free, later ones cost gems (BRIEF 1). */
export async function changeHandle(ctx: Ctx): Promise<Record<string, unknown>> {
  const handle = str(ctx.body, 'handle', 40);
  validateHandle(ctx.cfg, handle);
  return runAction(ctx, 'player/handle', async () => {
    const acc = await ctx.db.prepare('SELECT handle_changes FROM accounts WHERE account_id = ?').bind(ctx.accountId).first<{ handle_changes: number }>();
    const taken = await ctx.db.prepare('SELECT account_id FROM accounts WHERE handle = ? COLLATE NOCASE AND account_id != ?').bind(handle, ctx.accountId).first();
    if (taken) throw new ApiError(409, 'handle_taken');
    const cost = (acc?.handle_changes ?? 0) === 0 ? 0 : ctx.cfg.get<HandleRules>('handle_rules').change_cost_gems;
    const statements: D1Stmt[] = [];
    if (cost > 0) {
      requireFunds(await loadBalances(ctx.db, ctx.accountId), 'gems', cost);
      statements.push(...currencyStmts(ctx.db, ctx.accountId, { gems: -cost }));
    }
    statements.push(
      ctx.db.prepare('UPDATE accounts SET handle = ?, handle_changes = handle_changes + 1 WHERE account_id = ?').bind(handle, ctx.accountId),
      ctx.db.prepare('UPDATE players SET handle = ? WHERE account_id = ?').bind(handle, ctx.accountId),
    );
    return { statements, result: { handle, cost_gems: cost }, audit: 'handle_change' };
  });
}

/** Moderation hook: a report flags the account into the admin queue. */
export async function report(ctx: Ctx): Promise<Record<string, unknown>> {
  const target = str(ctx.body, 'account_id');
  if (target === ctx.accountId) throw bad('cannot_report_self');
  const res = await ctx.db.prepare('UPDATE accounts SET flagged = flagged + 1 WHERE account_id = ?').bind(target).run();
  if (!res.meta?.changes) throw new ApiError(404, 'account_not_found');
  return { reported: true };
}

