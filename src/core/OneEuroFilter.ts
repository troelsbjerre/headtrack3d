/**
 * 1€ (One Euro) Velocity-Adaptive Low-Pass Filter
 * Casiez, Roussel, and Vogel (CHI 2012)
 *
 * Minimizes micro-jitter when the viewer holds their head still while
 * preserving crisp, near-zero-latency responsiveness during rapid movement.
 */
class LowPassFilter {
  private y: number | null = null;
  private s: number | null = null;

  filter(value: number, alpha: number): number {
    if (this.y === null || this.s === null) {
      this.y = value;
      this.s = value;
      return value;
    }
    const filtered = alpha * value + (1 - alpha) * this.s;
    this.y = value;
    this.s = filtered;
    return filtered;
  }

  lastRaw(): number | null {
    return this.y;
  }

  reset(): void {
    this.y = null;
    this.s = null;
  }
}

export class OneEuroFilter1D {
  private minCutoff: number;
  private beta: number;
  private dCutoff: number;
  private xFilter = new LowPassFilter();
  private dxFilter = new LowPassFilter();
  private lastTimestamp: number | null = null;

  constructor(minCutoff = 1.4, beta = 0.04, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  setParams(minCutoff: number, beta: number, dCutoff = 1.0): void {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  private alpha(cutoff: number, dt: number): number {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / dt);
  }

  filter(value: number, timestampSec: number): number {
    if (this.lastTimestamp === null) {
      this.lastTimestamp = timestampSec;
      this.dxFilter.filter(0, 1.0);
      return this.xFilter.filter(value, 1.0);
    }

    const dt = Math.max(1 / 240, Math.min(0.25, timestampSec - this.lastTimestamp));
    this.lastTimestamp = timestampSec;

    const prevRaw = this.xFilter.lastRaw();
    const dValue = prevRaw === null ? 0 : (value - prevRaw) / dt;
    const edValue = this.dxFilter.filter(dValue, this.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edValue);

    return this.xFilter.filter(value, this.alpha(cutoff, dt));
  }

  reset(): void {
    this.xFilter.reset();
    this.dxFilter.reset();
    this.lastTimestamp = null;
  }
}

export class OneEuroFilter3D {
  private fx: OneEuroFilter1D;
  private fy: OneEuroFilter1D;
  private fz: OneEuroFilter1D;

  constructor(minCutoff = 1.4, beta = 0.04, dCutoff = 1.0) {
    this.fx = new OneEuroFilter1D(minCutoff, beta, dCutoff);
    this.fy = new OneEuroFilter1D(minCutoff, beta, dCutoff);
    this.fz = new OneEuroFilter1D(minCutoff * 0.75, beta * 0.65, dCutoff);
  }

  /**
   * Maps a user-friendly smoothing value [0 = ultra crisp, 1 = silky steady]
   * to tuned 1€ cutoff and velocity slope parameters.
   */
  setSmoothing(smoothing: number): void {
    const t = Math.max(0, Math.min(1, smoothing));
    // Lower minCutoff = calmer when stationary; higher beta = faster catch-up on motion
    const minCutoff = 3.2 - t * 2.55; // 3.2 Hz -> 0.65 Hz
    const beta = 0.11 - t * 0.082; // 0.11 -> 0.028
    this.fx.setParams(minCutoff, beta, 1.0);
    this.fy.setParams(minCutoff, beta, 1.0);
    this.fz.setParams(minCutoff * 0.72, beta * 0.55, 1.0);
  }

  filter(x: number, y: number, z: number, timestampSec: number): { x: number; y: number; z: number } {
    return {
      x: this.fx.filter(x, timestampSec),
      y: this.fy.filter(y, timestampSec),
      z: this.fz.filter(z, timestampSec),
    };
  }

  reset(): void {
    this.fx.reset();
    this.fy.reset();
    this.fz.reset();
  }
}
