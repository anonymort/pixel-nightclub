/** Rendering budgets are in CSS-pixel ratios, not native device pixels. */
export function renderRatioLimit(mobile: boolean, high: boolean, dpr: number): number {
  const native = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  return Math.min(native, mobile ? (high ? 1.15 : 0.95) : (high ? 1.75 : 1));
}

/** Frame-time feedback, with hysteresis to avoid repeated GPU target reallocations. */
export class AdaptiveResolution {
  private seconds = 0;
  private frames = 0;
  private slow = 0;
  private fast = 0;
  private ceiling: number;
  ratio: number;

  constructor(ceiling: number) {
    this.ceiling = ceiling;
    this.ratio = ceiling;
  }

  reset(ceiling = this.ceiling): void {
    this.ceiling = ceiling;
    this.ratio = ceiling;
    this.clearSamples();
  }

  clearSamples(): void {
    this.seconds = this.frames = this.slow = this.fast = 0;
  }

  /** Returns a new ratio only when it actually changes. */
  sample(dt: number): number | undefined {
    if (!Number.isFinite(dt) || dt <= 0 || dt > 0.25) {
      this.clearSamples();
      return;
    }
    this.seconds += dt;
    this.frames++;
    if (this.seconds < 1) return;
    const mean = this.seconds / this.frames;
    this.seconds = this.frames = 0;
    if (mean > 0.022) {
      this.slow++;
      this.fast = 0;
    } else if (mean < 0.0185) {
      this.fast++;
      this.slow = 0;
    } else {
      this.slow = this.fast = 0;
    }
    let next = this.ratio;
    if (this.slow >= 2) {
      next = Math.max(Math.min(0.6, this.ceiling), Math.round((this.ratio - 0.1) * 100) / 100);
      this.slow = 0;
    } else if (this.fast >= 6) {
      next = Math.min(this.ceiling, Math.round((this.ratio + 0.05) * 100) / 100);
      this.fast = 0;
    }
    if (next === this.ratio) return;
    this.ratio = next;
    return next;
  }
}

/** Aim for 60 updates/s on high-refresh phones; no catch-up burst after a stall. */
export class MobileFramePacer {
  private next = -Infinity;
  shouldRun(now: number): boolean {
    const interval = 1000 / 60;
    if (now + 1 < this.next) return false;
    this.next = this.next === -Infinity || now - this.next >= interval
      ? now + interval
      : this.next + interval;
    return true;
  }
  reset(): void {
    this.next = -Infinity;
  }
}
