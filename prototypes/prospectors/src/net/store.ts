// The client's only path to the server (CLIENT_BRIEF "Principles" and "API client").
//
// - Every state-changing write carries a client-generated request_id and the current
//   expected_version. A write that gets no answer stays queued (persisted) and is retried with the
//   SAME request_id, so the server returns its stored original result instead of applying twice.
// - A 409 drops the prediction and every queued write, and re-renders from the fresh server state.
// - Access tokens refresh silently before expiry; a 401 refreshes once and replays the same request.
// - Public config is fetched on launch, on resume, and whenever a response carries a newer
//   config_version. Tuning never lives in the client.
// - The client never computes an outcome, cost or earning: it only stores what the server sent.
import { API_BASE, CLIENT_VERSION, PLATFORM } from '../env';
import { tune } from '../tune';
import type { Feature, PlayerState } from './types';

export type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly data: Json = {},
  ) {
    super(message);
  }
}

export class OfflineError extends Error {
  constructor() {
    super('offline');
  }
}

interface Auth {
  account_id: string;
  access_token: string;
  access_expires_at: number;
  refresh_token: string;
}

interface Pending {
  path: string;
  body: Json;
}

/** One versioned localStorage key for the whole client (CLAUDE.md "Persistence"). */
const SAVE_KEY = 'prospectors:save:v1';

interface Saved {
  device_id: string;
  auth: Auth | null;
  pending: Pending[];
  /** Last server state, shown while offline. Display only: never used to compute anything. */
  lastState: PlayerState | null;
}

type Listener = (...args: any[]) => void; // eslint-disable-line @typescript-eslint/no-explicit-any

function randomId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
}

function loadSaved(): Saved {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? 'null') as Saved | null;
    if (raw && typeof raw.device_id === 'string') return { ...raw, pending: raw.pending ?? [], lastState: raw.lastState ?? null };
  } catch {
    // A broken save starts fresh; the account is recovered by signing in again.
  }
  return { device_id: randomId('dev'), auth: null, pending: [], lastState: null };
}

export class Store {
  state: PlayerState | null = null;
  config: Json = {};
  configVersion = 0;
  hasUnread = false;
  offline = false;
  /** server_time - Date.now(), from every response: countdowns tick on the device clock, corrected by this. */
  skew = 0;
  update: { kind: 'force' | 'soft'; min?: string; current?: string } | null = null;
  /** True while a write is in flight, so scenes do not stack predictions. */
  busy = false;

  private saved: Saved = loadSaved();
  private listeners = new Map<string, Listener[]>();
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private refreshing: Promise<void> | null = null;

  constructor() {
    this.state = this.saved.lastState;
    window.addEventListener('online', () => void this.flush());
    setInterval(() => {
      if (this.offline || this.saved.pending.length) void this.flush();
    }, tune.net.offlineRetryMs);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.resume();
    });
  }

  // ---------- events ----------
  on(event: string, fn: Listener): () => void {
    const list = this.listeners.get(event) ?? [];
    list.push(fn);
    this.listeners.set(event, list);
    return () => this.listeners.set(event, (this.listeners.get(event) ?? []).filter((f) => f !== fn));
  }
  private emit(event: string, ...args: unknown[]): void {
    for (const fn of this.listeners.get(event) ?? []) fn(...args);
  }
  toast(message: string, tone: 'info' | 'error' | 'good' = 'info'): void {
    this.emit('toast', message, tone);
  }

  // ---------- helpers ----------
  /** Server clock estimate, for countdown display only. */
  now(): number {
    return Date.now() + this.skew;
  }
  get accountId(): string | null {
    return this.saved.auth?.account_id ?? null;
  }
  get deviceId(): string {
    return this.saved.device_id;
  }
  get pendingCount(): number {
    return this.saved.pending.length;
  }
  feature(name: string): Feature {
    const f = this.config[`feature.${name}`] as Feature | undefined;
    return f ?? { enabled: false, disabled_message: 'Loading…' };
  }
  private persist(): void {
    this.saved.lastState = this.state;
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.saved));
    } catch {
      // Storage full or blocked: keep playing from memory.
    }
  }
  private setOffline(v: boolean): void {
    if (this.offline === v) return;
    this.offline = v;
    this.emit('offline', v);
  }

  // ---------- transport ----------
  private async raw(method: string, path: string, body: Json | undefined, auth: boolean): Promise<Json> {
    let res: Response;
    try {
      res = await fetch(API_BASE + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'X-Client-Version': CLIENT_VERSION,
          'X-Platform': PLATFORM,
          ...(auth && this.saved.auth ? { Authorization: `Bearer ${this.saved.auth.access_token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      this.setOffline(true);
      throw new OfflineError();
    }
    let json: Json;
    try {
      json = (await res.json()) as Json;
    } catch {
      this.setOffline(true);
      throw new OfflineError();
    }
    this.setOffline(false);
    this.readMeta(json.meta);
    if (!json.ok) throw new ApiError(res.status, json.error?.code ?? 'error', json.error?.message ?? 'Something went wrong', json.error ?? {});
    return json.data as Json;
  }

  private readMeta(meta: Json | undefined): void {
    if (!meta) return;
    if (typeof meta.server_time === 'number') this.skew = meta.server_time - Date.now();
    if (typeof meta.has_unread === 'boolean' && meta.has_unread !== this.hasUnread) {
      this.hasUnread = meta.has_unread;
      this.emit('unread', this.hasUnread);
    }
    if (typeof meta.config_version === 'number' && meta.config_version > this.configVersion && this.configVersion > 0) void this.fetchConfig();
    const c = meta.client;
    if (c?.update === 'force' || c?.update === 'soft') {
      const next = { kind: c.update as 'force' | 'soft', min: c.min_supported_version, current: c.current_version };
      if (this.update?.kind !== next.kind) {
        this.update = next;
        this.emit('update', next);
      }
    }
  }

  private async ensureFreshAccess(): Promise<void> {
    const a = this.saved.auth;
    if (a && a.access_expires_at - Date.now() < tune.net.refreshAccessBeforeMs) await this.refreshAccess();
  }

  private async refreshAccess(): Promise<boolean> {
    const a = this.saved.auth;
    if (!a) return false;
    try {
      const d = await this.raw('POST', '/auth/refresh', { refresh_token: a.refresh_token }, false);
      this.saved.auth = { account_id: d.account_id, access_token: d.access_token, access_expires_at: d.access_expires_at, refresh_token: d.refresh_token };
      this.persist();
      return true;
    } catch (e) {
      if (e instanceof ApiError) {
        // The refresh token is dead (logout elsewhere, ban, expiry): start over as a guest.
        this.saved.auth = null;
        this.persist();
      }
      return false;
    }
  }

  /** Authenticated request: refreshes before expiry, and once on a 401 then replays the same request. */
  async req(method: string, path: string, body?: Json): Promise<Json> {
    await this.ensureFreshAccess();
    try {
      return await this.raw(method, path, body, true);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401 && (await this.refreshAccess())) return this.raw(method, path, body, true);
      throw e;
    }
  }

  // ---------- session ----------
  /** Launch: guest account on first run (no signup wall), public config, then the login tick. */
  async boot(): Promise<PlayerState> {
    if (!this.saved.auth) await this.createGuest();
    await this.fetchConfig();
    await this.flush();
    try {
      return await this.loadState();
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        await this.createGuest();
        return this.loadState();
      }
      throw e;
    }
  }

  async createGuest(): Promise<void> {
    const d = await this.raw('POST', '/auth/guest', { device_id: this.saved.device_id }, false);
    this.saved.auth = { account_id: d.account_id, access_token: d.access_token, access_expires_at: d.access_expires_at, refresh_token: d.refresh_token };
    this.saved.pending = [];
    this.state = null;
    this.persist();
  }

  /** Adopts a session the server handed out (email confirm, login, staging login). */
  adoptSession(d: Json): void {
    this.saved.auth = { account_id: d.account_id, access_token: d.access_token, access_expires_at: d.access_expires_at, refresh_token: d.refresh_token };
    this.saved.pending = [];
    this.state = null;
    this.persist();
  }

  async signOutLocal(): Promise<void> {
    this.saved.auth = null;
    this.saved.pending = [];
    this.state = null;
    this.persist();
  }

  async resume(): Promise<void> {
    try {
      await this.fetchConfig();
      await this.flush();
      await this.loadState();
    } catch {
      // Offline or failing: the offline banner already says so; the last state stays on screen.
    }
  }

  async fetchConfig(): Promise<void> {
    const d = await this.req('GET', '/config/public');
    this.config = d.config as Json;
    this.configVersion = d.config_version as number;
    this.emit('config', this.config);
  }

  /** GET /player/state: the server's login tick, then the full save. */
  async loadState(): Promise<PlayerState> {
    const s = (await this.req('GET', '/player/state')) as PlayerState;
    this.setState(s);
    if (s.idle_summary) this.emit('idle', s.idle_summary);
    return s;
  }

  setState(s: PlayerState): void {
    this.state = s;
    this.persist();
    this.emit('state', s);
  }

  /** Re-reads state shortly after writes, coalescing bursts (e.g. several rolls). */
  scheduleRefresh(): void {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      if (this.saved.pending.length || this.busy) return this.scheduleRefresh();
      this.refreshing = this.loadState()
        .then(() => undefined)
        .catch(() => undefined)
        .finally(() => (this.refreshing = null));
    }, tune.net.stateRefreshDebounceMs);
  }

  // ---------- writes ----------
  /**
   * Sends one intent. Returns the server's result, or null when it could not be applied (the reason
   * is toasted, and on a 409 the fresh server state is already on screen).
   */
  async write<T = Json>(path: string, intent: Json = {}): Promise<T | null> {
    if (this.offline) {
      this.toast('Offline: actions wait until the connection is back', 'error');
      return null;
    }
    if (this.saved.pending.length) await this.flush();
    if (this.saved.pending.length) return null;
    if (this.refreshing) await this.refreshing;
    if (!this.state) return null;
    const item: Pending = { path, body: { ...intent, request_id: randomId('r'), expected_version: this.state.state_version } };
    this.saved.pending.push(item);
    this.persist();
    return this.send<T>(item);
  }

  private async send<T>(item: Pending): Promise<T | null> {
    this.busy = true;
    try {
      const result = await this.req('POST', item.path, item.body);
      this.saved.pending = this.saved.pending.filter((p) => p !== item);
      if (this.state && typeof result.state_version === 'number') this.state.state_version = Math.max(this.state.state_version, result.state_version);
      this.persist();
      this.scheduleRefresh();
      return result as T;
    } catch (e) {
      if (e instanceof OfflineError) {
        this.toast('Connection lost: will retry with the same request', 'error');
        return null;
      }
      this.saved.pending = [];
      this.persist();
      if (e instanceof ApiError) {
        if (e.status === 409 && e.code === 'version_conflict' && e.data.state) {
          this.setState(e.data.state as PlayerState);
          this.emit('conflict');
          this.toast('Updated from the server', 'info');
        } else {
          this.toast(e.message, 'error');
          this.emit('rejected', e);
        }
      }
      return null;
    } finally {
      this.busy = false;
    }
  }

  /** Retries queued writes in order, each with its original request_id. */
  async flush(): Promise<void> {
    while (this.saved.pending.length) {
      const item = this.saved.pending[0];
      try {
        await this.req('POST', item.path, item.body);
        this.saved.pending.shift();
        this.persist();
      } catch (e) {
        if (e instanceof OfflineError) return;
        this.saved.pending = [];
        this.persist();
        if (e instanceof ApiError && e.status === 409 && e.data.state) this.setState(e.data.state as PlayerState);
        return;
      }
    }
    this.scheduleRefresh();
  }

  /** Writes that are not part of the save's version chain (mail read, auth, staging tools). */
  async call(method: string, path: string, body?: Json): Promise<Json | null> {
    try {
      return await this.req(method, path, body);
    } catch (e) {
      if (e instanceof ApiError) this.toast(e.message, 'error');
      else this.toast('Offline', 'error');
      return null;
    }
  }

  /** Public, unauthenticated calls (staging login). */
  async open(method: string, path: string, body?: Json): Promise<Json | null> {
    try {
      return await this.raw(method, path, body, false);
    } catch (e) {
      if (e instanceof ApiError) this.toast(e.message, 'error');
      return null;
    }
  }
}

export const store = new Store();
