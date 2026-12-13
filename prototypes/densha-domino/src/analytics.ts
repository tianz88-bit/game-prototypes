/**
 * Play tracking hook (owner, 2 December 2026). The game only reports what happened; it never sends anything itself.
 * A platform bridge (Playgama, added by Codex) listens for the 'kaiten:analytics' window event, or reads the
 * buffered events from window.__kaitenAnalytics for anything fired before it attached, and forwards them.
 * On the Pages build nothing listens, so nothing leaves the browser.
 */
export type AnalyticsName = 'level_start' | 'level_win' | 'level_fail' | 'level_quit' | 'hint' | 'undo' | 'recovery_offer' | 'hint_nudge';

export interface AnalyticsEvent {
  name: AnalyticsName;
  /** 1-based level number, or 'daily'. */
  level: number | 'daily';
  levelName: string;
  par: number;
  /** Moves used so far. */
  taps: number;
  /** Milliseconds since the level started. */
  ms: number;
  stars?: number;
  longestChain?: number;
  /** For level_quit: 'restart', 'leave' (another level, the menu or the daily) or 'close' (page hidden or closed).
   * For hint_nudge: 'idle' (no move for a while) or 'blocked' (several refused swipes). */
  reason?: 'restart' | 'leave' | 'close' | 'idle' | 'blocked';
  /** For hint: true when it was the free recovery hint (no ad). */
  free?: boolean;
  /** For recovery_offer: restarts of this level in a row so far. */
  restarts?: number;
  /** Epoch milliseconds. */
  at: number;
}

/**
 * Boot milestones (owner, 6 December 2026), each sent at most once per page load, so a host's own loading
 * screens and ads can be told apart from the game's boot. name is always 'boot'; stage says which milestone.
 */
export type BootStage = 'boot_start' | 'art_ready' | 'title_shown' | 'first_input' | 'first_move' | 'first_win';

export interface BootEvent {
  name: 'boot';
  stage: BootStage;
  /** performance.now(): milliseconds since this frame's navigation started (includes any host time before our script). */
  sinceNav: number;
  /** Milliseconds since boot_start (our script began running). */
  sinceBoot: number;
  /** For first_move and first_win: the level, 1-based or 'daily'. */
  level?: number | 'daily';
  /** Epoch milliseconds. */
  at: number;
}

const BUFFER = 200;

function emit(e: AnalyticsEvent | BootEvent): void {
  try {
    const w = window as unknown as { __kaitenAnalytics?: (AnalyticsEvent | BootEvent)[] };
    const buffer = (w.__kaitenAnalytics ??= []);
    buffer.push(e);
    if (buffer.length > BUFFER) buffer.splice(0, buffer.length - BUFFER);
    window.dispatchEvent(new CustomEvent<AnalyticsEvent | BootEvent>('kaiten:analytics', { detail: e }));
  } catch {
    /* tracking must never break play */
  }
}

export function track(event: Omit<AnalyticsEvent, 'at'>): void {
  emit({ ...event, at: Date.now() });
}

const now = (): number => (typeof performance !== 'undefined' ? Math.round(performance.now()) : 0);
const bootAt = now();
const bootSeen = new Set<BootStage>();

/** Records a boot milestone the first time it happens on this page load; later calls do nothing. */
export function trackBoot(stage: BootStage, level?: number | 'daily'): void {
  if (bootSeen.has(stage)) return;
  bootSeen.add(stage);
  const t = now();
  emit({ name: 'boot', stage, sinceNav: t, sinceBoot: t - bootAt, ...(level === undefined ? {} : { level }), at: Date.now() });
}
