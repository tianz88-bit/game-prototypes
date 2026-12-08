// Shared helpers: D1 shape, errors, ids, hashing, seeded RNG.

/** The parts of Cloudflare D1 the server uses, declared locally (the repo carries no workers-types). */
export interface D1Stmt {
  bind(...values: unknown[]): D1Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ meta?: { changes?: number } }>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
}
export interface D1Like {
  prepare(sql: string): D1Stmt;
  /** Runs the statements as one transaction: any failure rolls all of them back. */
  batch(statements: D1Stmt[]): Promise<unknown[]>;
}

export type Environment = 'dev' | 'staging' | 'prod';

export interface Env {
  DB: D1Like;
  /** dev (wrangler dev), staging or prod. Anything unknown is treated as prod (fail closed). */
  ENVIRONMENT?: string;
  /** Version stamp of this deploy (DDMMYYrXXXX), set by the deploy workflow. */
  DEPLOY_VERSION?: string;
  /** Optional Worker secret for signing access tokens; otherwise one is generated and kept in D1. */
  JWT_SECRET?: string;
  /** Optional Worker secret: bearer key for /admin/* in addition to allow-listed accounts. */
  ADMIN_KEY?: string;
  /** OAuth client ids (public). Unset = that provider answers 501 not_configured. */
  GOOGLE_CLIENT_ID?: string;
  APPLE_CLIENT_ID?: string;
}

export function environmentOf(env: Env): Environment {
  return env.ENVIRONMENT === 'dev' || env.ENVIRONMENT === 'staging' ? env.ENVIRONMENT : 'prod';
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message?: string,
    readonly extra?: Record<string, unknown>,
  ) {
    super(message ?? code);
  }
}

export const bad = (code: string, message?: string): ApiError => new ApiError(400, code, message);

export function uuid(): string {
  return crypto.randomUUID();
}

export function randomToken(bytes = 32): string {
  const b = new Uint8Array(bytes);
  crypto.getRandomValues(b);
  return base64url(b);
}

export function randomU32(): number {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return b[0];
}

export function base64url(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64url(s: string): Uint8Array<ArrayBuffer> {
  const pad = s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4);
  const bin = atob(pad);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function sha256(text: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** FNV-1a 32-bit. Used for the stable rollout bucket: hash(account_id + key) % 100. */
export function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Seeded PRNG (mulberry32). Every server roll stores its seed, so any outcome can be replayed for audit. */
export class Rng {
  private s: number;
  constructor(readonly seed: number) {
    this.s = seed >>> 0;
  }
  next(): number {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  /** Integer in [min, max] inclusive. */
  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }
  pick<T>(list: T[]): T {
    return list[Math.floor(this.next() * list.length)];
  }
  weighted<T extends { weight: number }>(list: T[]): T {
    const total = list.reduce((s, e) => s + Math.max(0, e.weight), 0);
    let r = this.next() * total;
    for (const e of list) {
      r -= Math.max(0, e.weight);
      if (r < 0) return e;
    }
    return list[list.length - 1];
  }
}

export function parseJson<T>(text: string | null | undefined, fallback: T): T {
  if (text == null) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

export function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function str(body: Record<string, unknown>, key: string, max = 200): string {
  const v = body[key];
  if (typeof v !== 'string' || v.length === 0 || v.length > max) throw bad('invalid_field', `${key} must be a non-empty string`);
  return v;
}

export function int(body: Record<string, unknown>, key: string): number {
  const v = body[key];
  if (typeof v !== 'number' || !Number.isInteger(v)) throw bad('invalid_field', `${key} must be an integer`);
  return v;
}

/** Compares dotted versions numerically: -1, 0 or 1. Missing parts count as 0. */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d < 0 ? -1 : 1;
  }
  return 0;
}
