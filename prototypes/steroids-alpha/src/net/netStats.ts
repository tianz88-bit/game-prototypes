// Anonymous network health per run (owner, 28 November 2026): ping, jitter, gaps between snapshots,
// prediction corrections and drops, sent to the server's /netstats so connection quality can be
// measured before tuning. No name, account or other identifying data is sent; the run key is random.
import { serverOrigin } from '../base';

const httpOrigin = (): string => serverOrigin().replace(/^ws/, 'http');
const MAX_SAMPLES = 2000;

function quantile(xs: number[], q: number): number {
  if (!xs.length) return 0;
  const v = [...xs].sort((a, b) => a - b);
  return v[Math.min(v.length - 1, Math.floor(q * (v.length - 1)))];
}

export class NetStats {
  private readonly run = crypto.randomUUID();
  private readonly startedAt = performance.now();
  private rtt: number[] = [];
  private gaps: number[] = [];
  private lastSnapshotAt = 0;
  drops = 0;

  addRtt(ms: number): void {
    if (this.rtt.length < MAX_SAMPLES) this.rtt.push(ms);
  }

  addSnapshot(now: number): void {
    if (this.lastSnapshotAt && this.gaps.length < MAX_SAMPLES) this.gaps.push(now - this.lastSnapshotAt);
    this.lastSnapshotAt = now;
  }

  /** Forget the gap across a reconnect, so a drop is counted once (as a drop), not as a huge gap. */
  resetGap(): void {
    this.lastSnapshotAt = 0;
  }

  summary(extra: { planet: string; corrections: number; maxCorrection: number; resumes: number; kBytes: number; close: number; touch: boolean }) {
    const seconds = Math.round((performance.now() - this.startedAt) / 1000);
    const mean = this.rtt.reduce((a, b) => a + b, 0) / Math.max(1, this.rtt.length);
    const jitter = Math.sqrt(this.rtt.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, this.rtt.length));
    return {
      run: this.run,
      planet: extra.planet,
      seconds,
      rttP50: Math.round(quantile(this.rtt, 0.5)),
      rttP95: Math.round(quantile(this.rtt, 0.95)),
      jitter: Math.round(jitter),
      gapP95: Math.round(quantile(this.gaps, 0.95)),
      gapMax: Math.round(Math.max(0, ...this.gaps)),
      corrections: extra.corrections,
      maxCorrection: Math.round(extra.maxCorrection),
      drops: this.drops,
      resumes: extra.resumes,
      kbps: seconds ? Math.round((extra.kBytes * 8) / seconds) : 0,
      close: extra.close,
      touch: extra.touch,
    };
  }

  /** Fire and forget; the same run key overwrites its earlier partial report. */
  send(body: ReturnType<NetStats['summary']>): void {
    if (body.seconds < 10 || !this.rtt.length) return;
    try {
      void fetch(`${httpOrigin()}/netstats`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
    } catch {
      // Telemetry never gets in the way of play.
    }
  }
}
