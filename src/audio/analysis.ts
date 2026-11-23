import { defineSchema, type ParamValues } from '../params/schema';
import { BeatDetector } from './beat';
import { SpectrumFFT } from './fft';

export const analysisSchema = defineSchema({
  gain: {
    essential: true,
    kind: 'number',
    label: 'Verstärkung',
    group: 'Pegel',
    min: -24,
    max: 24,
    step: 0.5,
    default: 0,
    unit: 'dB',
    hint: 'Hebt oder senkt alle Ausschläge.',
  },
  minDb: {
    kind: 'number',
    label: 'Untergrenze',
    group: 'Pegel',
    min: -130,
    max: -50,
    step: 1,
    default: -90,
    unit: 'dB',
    hint: 'Was leiser ist, bleibt unsichtbar.',
  },
  maxDb: {
    kind: 'number',
    label: 'Obergrenze',
    group: 'Pegel',
    min: -60,
    max: 0,
    step: 1,
    default: -22,
    unit: 'dB',
    hint: 'Ab diesem Pegel ist ein Ausschlag voll.',
  },
  tilt: {
    kind: 'number',
    label: 'Höhenanhebung',
    group: 'Pegel',
    min: 0,
    max: 9,
    step: 0.5,
    default: 3,
    unit: 'dB/Okt.',
    hint: 'Gleicht aus, dass Höhen von Natur aus leiser sind.',
  },
  fftSize: {
    kind: 'select',
    label: 'Frequenzauflösung',
    group: 'Analyse',
    options: [
      { value: '1024', label: 'Grob (1024)' },
      { value: '2048', label: 'Mittel (2048)' },
      { value: '4096', label: 'Standard (4096)' },
      { value: '8192', label: 'Fein (8192)' },
      { value: '16384', label: 'Sehr fein (16384)' },
    ],
    default: '4096',
    hint: 'Feiner trennt tiefe Töne besser, reagiert aber träger.',
  },
  smoothing: {
    kind: 'number',
    label: 'Glättung',
    group: 'Analyse',
    min: 0,
    max: 0.95,
    step: 0.01,
    default: 0.5,
  },
  attack: {
    kind: 'number',
    label: 'Anstieg',
    group: 'Reaktion',
    min: 0,
    max: 300,
    step: 5,
    default: 15,
    unit: 'ms',
  },
  release: {
    kind: 'number',
    label: 'Abfall',
    group: 'Reaktion',
    min: 0,
    max: 1500,
    step: 10,
    default: 200,
    unit: 'ms',
  },
  beatThreshold: {
    essential: true,
    kind: 'number',
    label: 'Beat-Schwelle',
    group: 'Beat',
    min: 0.5,
    max: 3,
    step: 0.05,
    default: 1.4,
    hint: 'Höher: nur kräftige Schläge zählen als Beat.',
  },
});

export type AnalysisSettings = ParamValues<typeof analysisSchema>;

/** Read-only view of one analysed audio frame, shared by all layers. */
export interface AudioFrame {
  /** Smoothed level per FFT bin, 0..1. */
  readonly spectrum: Float32Array;
  readonly binHz: number;
  /** Raw time-domain samples, -1..1. */
  readonly waveform: Float32Array;
  readonly sampleRate: number;
  readonly bass: number;
  readonly mid: number;
  readonly treble: number;
  readonly level: number;
  readonly beat: boolean;
  /** 1 on a beat, decaying towards 0. */
  readonly beatPulse: number;
  readonly beatCount: number;
  /** Log-spaced bands; the returned array is reused and only valid during this frame. */
  bands(count: number, fMin: number, fMax: number): Float32Array;
}

export interface BandPlan {
  readonly lo: Int32Array;
  readonly hi: Int32Array;
  /** Fractional bin used when a band is narrower than one bin. */
  readonly center: Float32Array;
}

export function planBands(
  count: number,
  fMin: number,
  fMax: number,
  binHz: number,
  binCount: number,
): BandPlan {
  const lo = new Int32Array(count);
  const hi = new Int32Array(count);
  const center = new Float32Array(count);
  const ratio = fMax / fMin;
  const lastBin = Math.max(1, binCount - 1);
  for (let i = 0; i < count; i++) {
    const f0 = fMin * ratio ** (i / count);
    const f1 = fMin * ratio ** ((i + 1) / count);
    lo[i] = Math.min(lastBin, Math.max(1, Math.ceil(f0 / binHz)));
    hi[i] = Math.min(lastBin, Math.ceil(f1 / binHz) - 1);
    center[i] = Math.min(lastBin, Math.max(1, Math.sqrt(f0 * f1) / binHz));
  }
  return { lo, hi, center };
}

export function applyBands(plan: BandPlan, spectrum: Float32Array, out: Float32Array): void {
  const last = spectrum.length - 1;
  for (let i = 0; i < out.length; i++) {
    const lo = plan.lo[i];
    const hi = plan.hi[i];
    if (hi >= lo) {
      let peak = 0;
      for (let k = lo; k <= hi; k++) if (spectrum[k] > peak) peak = spectrum[k];
      out[i] = peak;
    } else {
      const c = plan.center[i];
      const k0 = Math.min(last, Math.floor(c));
      const k1 = Math.min(last, k0 + 1);
      const f = c - k0;
      out[i] = spectrum[k0] * (1 - f) + spectrum[k1] * f;
    }
  }
}

/** Maps decibels to a 0..1 display level. Silence (-Infinity) and NaN map to 0. */
export function dbToLevel(db: number, offsetDb: number, minDb: number, rangeDb: number): number {
  if (!Number.isFinite(db)) return 0;
  const v = (db + offsetDb - minDb) / rangeDb;
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

export function smoothingCoefficient(dt: number, ms: number): number {
  return ms <= 0 ? 1 : 1 - Math.exp(-(dt * 1000) / ms);
}

function meanInRange(spectrum: Float32Array, binHz: number, f0: number, f1: number): number {
  const k0 = Math.max(1, Math.round(f0 / binHz));
  const k1 = Math.min(spectrum.length - 1, Math.round(f1 / binHz));
  if (k1 < k0) return 0;
  let sum = 0;
  for (let k = k0; k <= k1; k++) sum += spectrum[k];
  return sum / (k1 - k0 + 1);
}

const TILT_REFERENCE_HZ = 1000;
const BAND_CACHE_LIMIT = 32;
const BEAT_FFT_SIZE = 2048;
const BEAT_RANGE_HZ: readonly [number, number] = [40, 150];
export const MAX_FFT_SIZE = 16384;

/** Supplies the most recent mono samples (-1..1) that end at the analysis time. */
export interface SampleSource {
  readonly sampleRate: number;
  /** Fills `out` with the latest `out.length` samples; zero before the signal starts. */
  read(out: Float32Array): void;
}

/** Live input: an AnalyserNode used only as a buffer of the most recent samples. */
export class NodeSampleSource implements SampleSource {
  readonly sampleRate: number;
  private readonly buffer: Float32Array<ArrayBuffer>;

  constructor(private readonly node: AnalyserNode) {
    node.fftSize = MAX_FFT_SIZE;
    this.sampleRate = node.context.sampleRate;
    this.buffer = new Float32Array(node.fftSize);
  }

  read(out: Float32Array): void {
    this.node.getFloatTimeDomainData(this.buffer);
    const n = Math.min(out.length, this.buffer.length);
    out.fill(0, 0, out.length - n);
    out.set(this.buffer.subarray(this.buffer.length - n), out.length - n);
  }
}

/** Offline input: a decoded mono signal read at an explicit position. */
export class BufferSampleSource implements SampleSource {
  private end = 0;

  constructor(
    private readonly samples: Float32Array,
    readonly sampleRate: number,
  ) {}

  /** Moves the analysis window so that it ends at `seconds`. */
  seek(seconds: number): void {
    this.end = Math.round(seconds * this.sampleRate);
  }

  read(out: Float32Array): void {
    const start = this.end - out.length;
    const from = Math.max(0, start);
    const to = Math.min(this.samples.length, this.end);
    out.fill(0);
    if (to > from) out.set(this.samples.subarray(from, to), from - start);
  }
}

interface CachedBands {
  readonly plan: BandPlan;
  readonly out: Float32Array;
  frame: number;
}

/**
 * Turns recent samples into the per-frame features layers draw from. The same code runs
 * for the live preview and the offline video export, so both look identical, and all
 * smoothing is time-based, so a 30 fps export matches a 144 Hz preview.
 */
export class Analyzer implements AudioFrame {
  spectrum = new Float32Array(0);
  waveform = new Float32Array(0);
  binHz = 1;
  readonly sampleRate: number;
  bass = 0;
  mid = 0;
  treble = 0;
  level = 0;
  beat = false;

  private readonly detector = new BeatDetector();
  private readonly beatFft = new SpectrumFFT(BEAT_FFT_SIZE);
  private readonly beatMagnitudes = new Float32Array(BEAT_FFT_SIZE / 2);
  private fft: SpectrumFFT | null = null;
  private samples = new Float32Array(0);
  private fftInput = new Float32Array(0);
  private beatInput = new Float32Array(0);
  private magnitudes = new Float32Array(0);
  private smoothed = new Float32Array(0);
  private tiltDb = new Float32Array(0);
  private tiltFor = Number.NaN;
  private readonly bandCache = new Map<string, CachedBands>();
  private frame = 0;

  constructor(private readonly source: SampleSource) {
    this.sampleRate = source.sampleRate;
  }

  get beatPulse(): number {
    return this.detector.pulse;
  }

  get beatCount(): number {
    return this.detector.count;
  }

  update(dt: number, settings: AnalysisSettings): void {
    // A NaN here would poison the smoothed state forever, so clamp defensively.
    const step = Number.isFinite(dt) ? Math.min(Math.max(dt, 0), 0.1) : 0;
    this.frame++;

    const size = Number(settings.fftSize);
    if (this.fft?.size !== size) this.resize(size);
    const fft = this.fft as SpectrumFFT;
    const bins = size / 2;
    if (this.tiltFor !== settings.tilt) {
      for (let k = 1; k < bins; k++) {
        this.tiltDb[k] = settings.tilt * Math.log2((k * this.binHz) / TILT_REFERENCE_HZ);
      }
      this.tiltFor = settings.tilt;
    }

    this.source.read(this.samples);
    fft.magnitudes(this.fftInput, this.magnitudes);

    // Like AnalyserNode.smoothingTimeConstant, but the setting is the per-frame factor at
    // 60 fps and scales with the real frame time.
    const keep = step > 0 ? settings.smoothing ** (step * 60) : 1;
    const minDb = Math.min(settings.minDb, settings.maxDb - 10);
    const range = settings.maxDb - minDb;
    const rise = smoothingCoefficient(step, settings.attack);
    const fall = smoothingCoefficient(step, settings.release);
    const { spectrum, smoothed, magnitudes, tiltDb } = this;
    for (let k = 0; k < bins; k++) {
      const m = (smoothed[k] = keep * smoothed[k] + (1 - keep) * magnitudes[k]);
      const target = m > 0 ? dbToLevel(20 * Math.log10(m), settings.gain + tiltDb[k], minDb, range) : 0;
      const current = spectrum[k];
      spectrum[k] = current + (target - current) * (target > current ? rise : fall);
    }

    this.bass = meanInRange(spectrum, this.binHz, 20, 250);
    this.mid = meanInRange(spectrum, this.binHz, 250, 4000);
    this.treble = meanInRange(spectrum, this.binHz, 4000, 16000);
    this.level = meanInRange(spectrum, this.binHz, 20, 16000);

    // Beats use a short, unsmoothed window so onsets stay sharp whatever the visual
    // smoothing settings are.
    this.beatFft.magnitudes(this.beatInput, this.beatMagnitudes);
    const beatHz = this.sampleRate / BEAT_FFT_SIZE;
    const k0 = Math.max(1, Math.round(BEAT_RANGE_HZ[0] / beatHz));
    const k1 = Math.max(k0, Math.round(BEAT_RANGE_HZ[1] / beatHz));
    let sum = 0;
    for (let k = k0; k <= k1; k++) {
      const m = this.beatMagnitudes[k];
      if (m > 0) sum += dbToLevel(20 * Math.log10(m), settings.gain, minDb, range);
    }
    this.beat = this.detector.update(sum / (k1 - k0 + 1), step, settings.beatThreshold);
  }

  bands(count: number, fMin: number, fMax: number): Float32Array {
    const n = Math.max(1, Math.floor(count));
    const key = `${n}|${fMin}|${fMax}`;
    let entry = this.bandCache.get(key);
    if (!entry) {
      if (this.bandCache.size >= BAND_CACHE_LIMIT) this.bandCache.clear();
      entry = {
        plan: planBands(n, fMin, fMax, this.binHz, this.spectrum.length),
        out: new Float32Array(n),
        frame: -1,
      };
      this.bandCache.set(key, entry);
    }
    if (entry.frame !== this.frame) {
      applyBands(entry.plan, this.spectrum, entry.out);
      entry.frame = this.frame;
    }
    return entry.out;
  }

  private resize(size: number): void {
    const total = Math.max(size, BEAT_FFT_SIZE);
    this.fft = new SpectrumFFT(size);
    this.samples = new Float32Array(total);
    this.fftInput = this.samples.subarray(total - size);
    this.beatInput = this.samples.subarray(total - BEAT_FFT_SIZE);
    this.waveform = this.fftInput;
    this.magnitudes = new Float32Array(size / 2);
    this.smoothed = new Float32Array(size / 2);
    this.spectrum = new Float32Array(size / 2);
    this.tiltDb = new Float32Array(size / 2);
    this.tiltFor = Number.NaN;
    this.binHz = this.sampleRate / size;
    this.bandCache.clear();
  }
}

/** Frame used before any audio source exists (the AudioContext needs a user gesture). */
export function createSilentFrame(): AudioFrame {
  const zeros = new Map<number, Float32Array>();
  return {
    spectrum: new Float32Array(2048),
    binHz: 48000 / 4096,
    waveform: new Float32Array(4096),
    sampleRate: 48000,
    bass: 0,
    mid: 0,
    treble: 0,
    level: 0,
    beat: false,
    beatPulse: 0,
    beatCount: 0,
    bands(count: number): Float32Array {
      const n = Math.max(1, Math.floor(count));
      let z = zeros.get(n);
      if (!z) {
        z = new Float32Array(n);
        zeros.set(n, z);
      }
      return z;
    },
  };
}
