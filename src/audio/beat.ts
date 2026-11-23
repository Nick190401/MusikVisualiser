const STATS_WINDOW = 1.2; // seconds of history the adaptive threshold follows
const MIN_INTERVAL = 0.25; // refractory period, caps detection at 240 BPM
const MIN_LEVEL = 0.12; // ignore "beats" in near-silence
const MIN_DEVIATION = 0.02;
const PULSE_DECAY = 0.14;
const WARMUP = 0.4;

/**
 * Energy-based onset detector: a beat is a rising value that exceeds the running mean by
 * `threshold` standard deviations. Mean and variance are exponentially weighted, so the
 * detector adapts to loudness changes within about a second.
 */
export class BeatDetector {
  pulse = 0;
  count = 0;
  private mean = 0;
  private variance = 0;
  private previous = 0;
  private sinceBeat = Number.POSITIVE_INFINITY;
  private elapsed = 0;

  update(value: number, dt: number, threshold: number): boolean {
    const v = Number.isFinite(value) ? value : 0;
    const step = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.25) : 0;
    this.elapsed += step;
    this.sinceBeat += step;

    const deviation = Math.max(Math.sqrt(this.variance), MIN_DEVIATION);
    const isBeat =
      this.elapsed > WARMUP &&
      v > MIN_LEVEL &&
      v >= this.previous &&
      v > this.mean + threshold * deviation &&
      this.sinceBeat >= MIN_INTERVAL;

    const a = 1 - Math.exp(-step / STATS_WINDOW);
    const d = v - this.mean;
    this.mean += a * d;
    this.variance = (1 - a) * (this.variance + a * d * d);
    this.previous = v;

    this.pulse *= Math.exp(-step / PULSE_DECAY);
    if (isBeat) {
      this.pulse = 1;
      this.sinceBeat = 0;
      this.count++;
    }
    return isBeat;
  }

  reset(): void {
    this.pulse = 0;
    this.mean = 0;
    this.variance = 0;
    this.previous = 0;
    this.sinceBeat = Number.POSITIVE_INFINITY;
    this.elapsed = 0;
  }
}
