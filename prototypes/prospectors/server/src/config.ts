// Remote config (BRIEF 3, 7, 12): read per request through a 60 s per-isolate cache, with a stable
// per-account rollout bucket per key and feature flags / kill switches.
import { DEFAULT_CONFIG, PRIVATE_KEYS } from './defaults';
import type { Feature, FeatureFlag } from './defaults';
import { ApiError, fnv1a, parseJson } from './util';
import type { D1Like } from './util';

export const CONFIG_CACHE_MS = 60_000;

interface Row {
  key: string;
  value: string;
  rollout_value: string | null;
  rollout_pct: number;
  public: number;
  updated_at: number;
}

interface Loaded {
  rows: Map<string, { value: unknown; rollout: unknown; pct: number; public: boolean }>;
  version: number;
}

let cache: { at: number; data: Loaded; db: D1Like } | null = null;

export function invalidateConfig(): void {
  cache = null;
}

async function load(db: D1Like, now: number): Promise<Loaded> {
  if (cache && cache.db === db && now - cache.at < CONFIG_CACHE_MS) return cache.data;
  let rows = (await db.prepare('SELECT key, value, rollout_value, rollout_pct, public, updated_at FROM config').all<Row>()).results;
  const missing = Object.keys(DEFAULT_CONFIG).filter((k) => !rows.some((r) => r.key === k));
  if (missing.length > 0) {
    // First run (or a new key added in code): seed the table, never overwrite a tuned value.
    await db.batch(
      missing.map((k) =>
        db
          .prepare('INSERT OR IGNORE INTO config (key, value, public, updated_at) VALUES (?, ?, ?, ?)')
          .bind(k, JSON.stringify(DEFAULT_CONFIG[k]), PRIVATE_KEYS.has(k) ? 0 : 1, now),
      ),
    );
    rows = (await db.prepare('SELECT key, value, rollout_value, rollout_pct, public, updated_at FROM config').all<Row>()).results;
  }
  const map: Loaded['rows'] = new Map();
  let version = 0;
  for (const r of rows) {
    map.set(r.key, {
      value: parseJson(r.value, null),
      rollout: r.rollout_value == null ? undefined : parseJson(r.rollout_value, null),
      pct: r.rollout_pct,
      public: r.public === 1,
    });
    version = Math.max(version, r.updated_at);
  }
  const data = { rows: map, version };
  cache = { at: now, data, db };
  return data;
}

/** Stable bucket 0..99 for (account, key). */
export function rolloutBucket(accountId: string, key: string): number {
  return fnv1a(accountId + key) % 100;
}

export class Config {
  constructor(
    private readonly data: Loaded,
    readonly accountId: string | null,
    private readonly overrides: Record<string, unknown> = {},
  ) {}

  /** A copy with some keys replaced (staging tools only, e.g. a forced raid that skips protection). */
  withOverrides(overrides: Record<string, unknown>, accountId = this.accountId): Config {
    return new Config(this.data, accountId, { ...this.overrides, ...overrides });
  }

  get version(): number {
    return this.data.version;
  }

  get<T>(key: string): T {
    if (key in this.overrides) return this.overrides[key] as T;
    const row = this.data.rows.get(key);
    if (!row) return DEFAULT_CONFIG[key] as T;
    if (row.rollout !== undefined && row.pct > 0 && this.accountId && rolloutBucket(this.accountId, key) < row.pct) {
      return row.rollout as T;
    }
    return row.value as T;
  }

  feature(name: Feature): FeatureFlag {
    return this.get<FeatureFlag>(`feature.${name}`) ?? { enabled: false, disabled_message: 'Unavailable.' };
  }

  /** Throws 503 with the flag's disabled_message when a system is switched off. */
  require(name: Feature): void {
    const f = this.feature(name);
    if (!f.enabled) throw new ApiError(503, 'feature_disabled', f.disabled_message, { feature: name });
  }

  /** Every public key, resolved for this account. */
  publicValues(): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, row] of this.data.rows) if (row.public) out[k] = this.get(k);
    return out;
  }
}

export async function loadConfig(db: D1Like, now: number, accountId: string | null): Promise<Config> {
  return new Config(await load(db, now), accountId);
}
