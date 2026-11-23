import { describe, expect, test } from 'vitest';
import { defaultParams } from '../params/schema';
import {
  Analyzer,
  BufferSampleSource,
  analysisSchema,
  applyBands,
  dbToLevel,
  planBands,
  smoothingCoefficient,
} from './analysis';

describe('Analyzer with an offline source', () => {
  const rate = 48000;
  const signal = new Float32Array(rate * 2);
  for (let i = rate; i < signal.length; i++) signal[i] = 0.5 * Math.sin((2 * Math.PI * 1000 * i) / rate);
  const settings = { ...defaultParams(analysisSchema), smoothing: 0, attack: 0, release: 0 };

  test('is silent before the signal starts', () => {
    const source = new BufferSampleSource(signal, rate);
    const analyzer = new Analyzer(source);
    source.seek(0.5);
    analyzer.update(1 / 60, settings);
    expect(Math.max(...analyzer.spectrum)).toBe(0);
    expect(analyzer.level).toBe(0);
  });

  test('shows a 1 kHz tone in the matching bin and band', () => {
    const source = new BufferSampleSource(signal, rate);
    const analyzer = new Analyzer(source);
    source.seek(1.5);
    analyzer.update(1 / 60, settings);
    const peakBin = analyzer.spectrum.indexOf(Math.max(...analyzer.spectrum));
    expect(Math.abs(peakBin * analyzer.binHz - 1000)).toBeLessThan(analyzer.binHz * 1.5);
    expect(analyzer.mid).toBeGreaterThan(analyzer.bass);

    const bands = analyzer.bands(32, 20, 20000);
    const loudest = bands.indexOf(Math.max(...bands));
    const expected = Math.floor((32 * Math.log(1000 / 20)) / Math.log(1000));
    expect(Math.abs(loudest - expected)).toBeLessThanOrEqual(1);
  });

  test('the waveform window ends at the seek position', () => {
    const source = new BufferSampleSource(signal, rate);
    const analyzer = new Analyzer(source);
    source.seek(1 + 512 / rate);
    analyzer.update(1 / 60, settings);
    const w = analyzer.waveform;
    // The last 512 samples are the start of the tone, everything before is silence.
    expect(w[w.length - 513]).toBe(0);
    expect(Math.max(...w.subarray(w.length - 512))).toBeGreaterThan(0.4);
  });
});

describe('dbToLevel', () => {
  test('maps the dB range to 0..1 and clamps', () => {
    expect(dbToLevel(-90, 0, -90, 60)).toBe(0);
    expect(dbToLevel(-30, 0, -90, 60)).toBe(1);
    expect(dbToLevel(-60, 0, -90, 60)).toBeCloseTo(0.5);
    expect(dbToLevel(10, 0, -90, 60)).toBe(1);
    expect(dbToLevel(-60, 6, -90, 60)).toBeCloseTo(0.6);
  });

  test('treats silence and NaN as zero', () => {
    expect(dbToLevel(Number.NEGATIVE_INFINITY, 0, -90, 60)).toBe(0);
    expect(dbToLevel(Number.NaN, 0, -90, 60)).toBe(0);
  });
});

describe('smoothingCoefficient', () => {
  test('is instant for zero time constants and bounded otherwise', () => {
    expect(smoothingCoefficient(1 / 60, 0)).toBe(1);
    const c = smoothingCoefficient(1 / 60, 200);
    expect(c).toBeGreaterThan(0);
    expect(c).toBeLessThan(1);
    expect(smoothingCoefficient(0, 200)).toBe(0);
  });
});

describe('planBands / applyBands', () => {
  const binHz = 48000 / 4096;
  const bins = 2048;

  test('covers the range with ordered, in-bounds bins', () => {
    const plan = planBands(64, 30, 16000, binHz, bins);
    for (let i = 0; i < 64; i++) {
      expect(plan.lo[i]).toBeGreaterThanOrEqual(1);
      expect(plan.hi[i]).toBeLessThan(bins);
      expect(plan.center[i]).toBeGreaterThanOrEqual(1);
      expect(plan.center[i]).toBeLessThan(bins);
      if (i > 0) expect(plan.center[i]).toBeGreaterThan(plan.center[i - 1]);
    }
  });

  test('puts a pure tone into the matching band', () => {
    const spectrum = new Float32Array(bins);
    const toneBin = Math.round(1000 / binHz);
    spectrum[toneBin] = 1;
    const plan = planBands(32, 20, 20000, binHz, bins);
    const out = new Float32Array(32);
    applyBands(plan, spectrum, out);
    const loudest = out.indexOf(Math.max(...out));
    // 1 kHz sits halfway through 20 Hz..20 kHz on a log axis.
    const expected = Math.floor((32 * Math.log(1000 / 20)) / Math.log(1000));
    expect(Math.abs(loudest - expected)).toBeLessThanOrEqual(1);
    expect(out[loudest]).toBe(1);
  });

  test('interpolates bands narrower than one bin', () => {
    const spectrum = new Float32Array(bins).fill(0.5);
    const plan = planBands(128, 20, 200, binHz, bins);
    const out = new Float32Array(128);
    applyBands(plan, spectrum, out);
    for (const v of out) expect(v).toBeCloseTo(0.5);
  });

  test('stays in bounds for ranges beyond Nyquist', () => {
    const spectrum = new Float32Array(bins).fill(0.25);
    const plan = planBands(16, 1000, 40000, binHz, bins);
    const out = new Float32Array(16);
    applyBands(plan, spectrum, out);
    for (const v of out) expect(Number.isFinite(v)).toBe(true);
  });
});
