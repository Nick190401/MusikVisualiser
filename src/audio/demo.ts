import { applyBands, planBands, type AudioFrame, type BandPlan } from './analysis';

const RATE = 48_000;
const FFT = 4096;
const BINS = FFT / 2;
const BIN_HZ = RATE / FFT;
const TAU = 2 * Math.PI;

function mean(values: Float32Array, from: number, to: number): number {
  let sum = 0;
  for (let i = from; i < to; i++) sum += values[i];
  return sum / Math.max(1, to - from);
}

/**
 * A deterministic stand-in for music (120 BPM kick, moving mids, hi-hats), so preset
 * thumbnails look alive and identical on every render, and a Canvas can be made without
 * a track. Negative times (export warm-up) are allowed.
 */
export class DemoFrame implements AudioFrame {
  readonly spectrum = new Float32Array(BINS);
  readonly waveform = new Float32Array(FFT);
  readonly binHz = BIN_HZ;
  readonly sampleRate = RATE;
  bass = 0;
  mid = 0;
  treble = 0;
  level = 0;
  beat = false;
  beatPulse = 0;
  beatCount = 0;
  private readonly plans = new Map<string, { plan: BandPlan; out: Float32Array }>();

  update(time: number, dt: number): void {
    const phase = ((time % 0.5) + 0.5) % 0.5;
    this.beat = phase < dt;
    if (this.beat) this.beatCount++;
    this.beatPulse = Math.exp(-phase / 0.14);
    const hat = Math.exp(-((((time + 0.25) % 0.5) + 0.5) % 0.5) / 0.05);
    for (let k = 1; k < BINS; k++) {
      const f = k * BIN_HZ;
      const octave = Math.log2(f / 40);
      let v = 0.7 - octave * 0.05;
      v += 0.09 * Math.sin(octave * 2.3 + time * 1.7) + 0.05 * Math.sin(octave * 5.1 - time * 2.9);
      if (f < 150) v += 0.25 * this.beatPulse;
      if (f > 6000) v += 0.12 * hat;
      this.spectrum[k] = Math.min(1, Math.max(0, v));
    }
    for (let i = 0; i < FFT; i++) {
      const t = time - (FFT - i) / RATE;
      this.waveform[i] =
        0.45 * this.beatPulse * Math.sin(TAU * 55 * t) + 0.22 * Math.sin(TAU * 220 * t) + 0.1 * Math.sin(TAU * 660 * t + 1);
    }
    const bin = (hz: number) => Math.round(hz / BIN_HZ);
    this.bass = mean(this.spectrum, bin(20), bin(250));
    this.mid = mean(this.spectrum, bin(250), bin(4000));
    this.treble = mean(this.spectrum, bin(4000), bin(16000));
    this.level = mean(this.spectrum, bin(20), bin(16000));
  }

  bands(count: number, fMin: number, fMax: number): Float32Array {
    const n = Math.max(1, Math.floor(count));
    const key = `${n}|${fMin}|${fMax}`;
    let entry = this.plans.get(key);
    if (!entry) {
      if (this.plans.size > 32) this.plans.clear();
      entry = { plan: planBands(n, fMin, fMax, BIN_HZ, BINS), out: new Float32Array(n) };
      this.plans.set(key, entry);
    }
    applyBands(entry.plan, this.spectrum, entry.out);
    return entry.out;
  }
}
