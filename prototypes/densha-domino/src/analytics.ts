/**
 * Play tracking hook (owner, 2 December 2026). The game only reports what happened; it never sends anything itself.
 * A platform bridge (Playgama, added by Codex) listens for the 'kaiten:analytics' window event, or reads the
 * buffered events from window.__kaitenAnalytics for anything fired before it attached, and forwards them.
 * On the Pages build nothing listens, so nothing leaves the browser.
 */
export type AnalyticsName = 'level_start' | 'level_win' | 'level_fail' | 'level_quit' | 'hint' | 'undo';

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
  /** For level_quit: 'restart', 'leave' (another level, the menu or the daily) or 'close' (page hidden or closed). */
  reason?: 'restart' | 'leave' | 'close';
  /** Epoch milliseconds. */
  at: number;
}

const BUFFER = 200;

export function track(event: Omit<AnalyticsEvent, 'at'>): void {
  const e: AnalyticsEvent = { ...event, at: Date.now() };
  try {
    const w = window as unknown as { __kaitenAnalytics?: AnalyticsEvent[] };
    const buffer = (w.__kaitenAnalytics ??= []);
    buffer.push(e);
    if (buffer.length > BUFFER) buffer.splice(0, buffer.length - BUFFER);
    window.dispatchEvent(new CustomEvent<AnalyticsEvent>('kaiten:analytics', { detail: e }));
  } catch {
    /* tracking must never break play */
  }
}
