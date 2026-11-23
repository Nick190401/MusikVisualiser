import { describe, expect, test } from 'vitest';
import { curvePoints, type CurveSpec } from './curves';

const base: CurveSpec = {
  curve: 'lissajous',
  freqA: 3,
  freqB: 2,
  ringTeeth: 96,
  wheelTeeth: 36,
  pen: 0.8,
  roseN: 5,
  roseD: 3,
  detune: 0.01,
  decay: 0.012,
};

const run = (spec: Partial<CurveSpec>, phase = 0.4, count = 800) => {
  const out = new Float32Array(count * 2);
  curvePoints({ ...base, ...spec }, phase, count, out);
  return out;
};

const finiteAndBounded = (out: Float32Array) => {
  for (const v of out) {
    expect(Number.isFinite(v)).toBe(true);
    expect(Math.abs(v)).toBeLessThanOrEqual(1.0001);
  }
};

describe('curvePoints', () => {
  test('stays finite and within the unit square at every parameter extreme', () => {
    const extremes = [Number.NaN, -10, 0, 1, 12, 150, 1e9];
    for (const curve of ['lissajous', 'spirograph', 'rose', 'harmonograph'] as const) {
      for (const v of extremes) {
        finiteAndBounded(run({ curve, freqA: v, freqB: v, ringTeeth: v, wheelTeeth: v, pen: v, roseN: v, roseD: v, detune: v, decay: v }));
        finiteAndBounded(run({ curve }, v));
      }
    }
  });

  test('closed curves end where they start', () => {
    for (const spec of [
      { curve: 'lissajous', freqA: 3, freqB: 2 },
      { curve: 'spirograph', ringTeeth: 96, wheelTeeth: 36, pen: 0.8 },
      { curve: 'rose', roseN: 5, roseD: 3 },
      { curve: 'rose', roseN: 4, roseD: 1 },
    ] as const) {
      const out = run(spec, 0, 4000);
      expect(Math.hypot(out[0] - out[out.length - 2], out[1] - out[out.length - 1])).toBeLessThan(1e-3);
    }
  });

  test('a spirograph reaches its outer radius', () => {
    const out = run({ curve: 'spirograph' }, 0, 4000);
    let max = 0;
    for (let i = 0; i < out.length; i += 2) max = Math.max(max, Math.hypot(out[i], out[i + 1]));
    expect(max).toBeGreaterThan(0.95);
  });

  test('writes no further than the output buffer', () => {
    const out = new Float32Array(20);
    curvePoints(base, 0, 5000, out);
    for (const v of out) expect(Number.isFinite(v)).toBe(true);
  });
});
