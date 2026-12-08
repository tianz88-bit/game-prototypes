// Per-request context and the write path every state-changing action goes through:
// request-ID dedupe (BRIEF 2 idempotency), expected_version check (409 + fresh state),
// one D1 batch (atomic), audit log, sampled analytics events.
import type { Config } from './config';
import { ApiError, bad, isObject, uuid } from './util';
import type { D1Like, D1Stmt, Env } from './util';

export interface Ctx {
  env: Env;
  db: D1Like;
  now: number;
  cfg: Config;
  accountId: string;
  body: Record<string, unknown>;
  url: URL;
}

export interface Plan {
  statements: D1Stmt[];
  result: Record<string, unknown>;
  /** Audit action name; the full result is logged with it. */
  audit?: string;
  events?: { type: string; payload: unknown }[];
}

/** Thrown by fullState-aware handlers; the router turns it into a 409 carrying fresh state. */
export class VersionConflict extends ApiError {
  constructor() {
    super(409, 'version_conflict', 'State changed on the server; discard the prediction and re-render from state.');
  }
}

export function requestId(body: Record<string, unknown>): string {
  const v = body.request_id;
  if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{8,80}$/.test(v)) throw bad('invalid_request_id', 'request_id: 8-80 chars of [A-Za-z0-9_-]');
  return v;
}

export function expectedVersion(body: Record<string, unknown>): number {
  const v = body.expected_version;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) throw bad('invalid_expected_version', 'expected_version must be the state_version you last saw');
  return v;
}

export async function storedResponse(db: D1Like, accountId: string, rid: string): Promise<Record<string, unknown> | null> {
  const row = await db.prepare('SELECT response FROM requests WHERE account_id = ? AND request_id = ?').bind(accountId, rid).first<{ response: string }>();
  return row ? { ...(JSON.parse(row.response) as Record<string, unknown>), replayed: true } : null;
}

export async function currentVersion(db: D1Like, accountId: string): Promise<number> {
  const row = await db.prepare('SELECT state_version FROM players WHERE account_id = ?').bind(accountId).first<{ state_version: number }>();
  if (!row) throw new ApiError(404, 'no_player');
  return row.state_version;
}

/** Bumps state_version only if it still equals `expected`; otherwise the CHECK (>= 0) aborts the whole batch. */
export function bumpVersion(db: D1Like, accountId: string, expected: number): D1Stmt {
  return db
    .prepare('UPDATE players SET state_version = CASE WHEN state_version = ? THEN state_version + 1 ELSE -1 END WHERE account_id = ?')
    .bind(expected, accountId);
}

/** Unconditional bump, for writes made to another player's state (raid defender, admin grant, cron upkeep). */
export function touchVersion(db: D1Like, accountId: string): D1Stmt {
  return db.prepare('UPDATE players SET state_version = state_version + 1 WHERE account_id = ?').bind(accountId);
}

export function auditStmt(db: D1Like, accountId: string | null, action: string, rid: string | null, result: unknown, now: number): D1Stmt {
  return db.prepare('INSERT INTO audit_log (account_id, action, request_id, result, created_at) VALUES (?, ?, ?, ?, ?)').bind(accountId, action, rid, JSON.stringify(result), now);
}

export function eventStmts(ctx: Pick<Ctx, 'db' | 'cfg' | 'now'>, accountId: string | null, events: { type: string; payload: unknown }[]): D1Stmt[] {
  const rates = ctx.cfg.get<{ sample_rate: Record<string, number> }>('events')?.sample_rate ?? {};
  return events
    .filter((e) => Math.random() < (rates[e.type] ?? 1))
    .map((e) => ctx.db.prepare('INSERT INTO events (event_id, account_id, type, payload, created_at) VALUES (?, ?, ?, ?, ?)').bind(uuid(), accountId, e.type, JSON.stringify(e.payload), ctx.now));
}

export function isConstraintError(e: unknown): boolean {
  return e instanceof Error && /constraint/i.test(e.message);
}

/**
 * Runs one idempotent, version-checked action. A replayed request_id returns the stored original
 * result without re-applying anything (and without a version check, so a retry after a dropped
 * response still gets its answer).
 */
export async function runAction(ctx: Ctx, endpoint: string, compute: () => Promise<Plan>): Promise<Record<string, unknown>> {
  const rid = requestId(ctx.body);
  const replay = await storedResponse(ctx.db, ctx.accountId, rid);
  if (replay) return replay;
  const expected = expectedVersion(ctx.body);
  if ((await currentVersion(ctx.db, ctx.accountId)) !== expected) throw new VersionConflict();
  const plan = await compute();
  const response = { ...plan.result, state_version: expected + 1 };
  const statements = [
    bumpVersion(ctx.db, ctx.accountId, expected),
    ...plan.statements,
    ctx.db.prepare('INSERT INTO requests (account_id, request_id, endpoint, response, created_at) VALUES (?, ?, ?, ?, ?)').bind(ctx.accountId, rid, endpoint, JSON.stringify(response), ctx.now),
    auditStmt(ctx.db, ctx.accountId, plan.audit ?? endpoint, rid, response, ctx.now),
    ...eventStmts(ctx, ctx.accountId, plan.events ?? []),
  ];
  try {
    await ctx.db.batch(statements);
  } catch (e) {
    // Same request_id raced in on another connection: answer with its stored result.
    const raced = await storedResponse(ctx.db, ctx.accountId, rid);
    if (raced) return raced;
    if (isConstraintError(e)) throw new VersionConflict();
    throw e;
  }
  return response;
}

export function bodyObject(v: unknown): Record<string, unknown> {
  if (!isObject(v)) throw bad('invalid_body', 'Body must be a JSON object');
  return v;
}
