// Automatic quality tier (owner, 18 December 2026: mobile fidelity pass). Watches frame times in
// flight and drops optional effects (ground lights, ground ripples) when a device stays slow, then
// brings them back after a calm spell. Each drop doubles the wait before trying again, so a phone
// on the edge settles instead of flickering between tiers. Looks only: no game rule reads this.
// ?quality=low or ?quality=high pins the tier for checks and comparisons.
import { clientTune } from '../clientTune';

export type QualityTier = 'high' | 'low';

const SAMPLES = 120;

class FrameQuality {
  private tierNow: QualityTier = 'high';
  private slowMs = 0;
  private healthyMs = 0;
  private drops = 0;
  private readonly times = new Float32Array(SAMPLES);
  private count = 0;
  private next = 0;
  private readonly pinned: QualityTier | null;

  constructor() {
    const q = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('quality');
    this.pinned = q === 'low' || q === 'high' ? q : null;
  }

  get tier(): QualityTier {
    return this.pinned ?? this.tierNow;
  }

  /** One rendered frame of `dtMs`. Long gaps (hidden tab, breakpoint) are not frames and are skipped. */
  sample(dtMs: number): void {
    if (!(dtMs > 0) || dtMs > 500) return;
    this.times[this.next] = dtMs;
    this.next = (this.next + 1) % SAMPLES;
    this.count = Math.min(this.count + 1, SAMPLES);
    const t = clientTune.render;
    if (t.autoQuality !== 1) { this.tierNow = 'high'; this.slowMs = this.healthyMs = 0; return; }
    if (dtMs > t.qualitySlowFrameMs) { this.slowMs += dtMs; this.healthyMs = 0; }
    else { this.healthyMs += dtMs; this.slowMs = Math.max(0, this.slowMs - dtMs * 0.5); }
    if (this.tierNow === 'high' && this.slowMs >= t.qualitySlowSeconds * 1000) {
      this.tierNow = 'low';
      this.drops++;
      this.slowMs = this.healthyMs = 0;
    } else if (this.tierNow === 'low' && this.healthyMs >= t.qualityRecoverySeconds * 1000 * 2 ** Math.min(4, this.drops - 1)) {
      this.tierNow = 'high';
      this.slowMs = this.healthyMs = 0;
    }
  }

  /** Average frames per second and 95th-percentile frame time over the last SAMPLES frames. */
  stats(): { fps: number; p95Ms: number; tier: QualityTier; drops: number } {
    if (!this.count) return { fps: 0, p95Ms: 0, tier: this.tier, drops: this.drops };
    const list = Array.from(this.times.subarray(0, this.count)).sort((a, b) => a - b);
    const mean = list.reduce((a, b) => a + b, 0) / list.length;
    return {
      fps: Math.round(1000 / mean),
      p95Ms: Math.round(list[Math.min(list.length - 1, Math.floor(list.length * 0.95))] * 10) / 10,
      tier: this.tier,
      drops: this.drops,
    };
  }
}

export const quality = new FrameQuality();
