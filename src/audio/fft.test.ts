import { describe, expect, test } from 'vitest';
import { SpectrumFFT } from './fft';

describe('SpectrumFFT', () => {
  test('rejects sizes that are not powers of two', () => {
    expect(() => new SpectrumFFT(1000)).toThrow(RangeError);
  });

  test('puts a bin-centred full-scale sine into its bin at the AnalyserNode level', () => {
    const n = 4096;
    const bin = 64;
    const input = new Float32Array(n);
    for (let i = 0; i < n; i++) input[i] = Math.sin((2 * Math.PI * bin * i) / n);
    const out = new Float32Array(n / 2);
    new SpectrumFFT(n).magnitudes(input, out);

    const peak = out.indexOf(Math.max(...out));
    expect(peak).toBe(bin);
    // Blackman a0 = 0.42; a sine of amplitude 1 yields a0 / 2 after the 1/N scaling,
    // i.e. -13.56 dB, which is what AnalyserNode reports for the same signal.
    expect(out[bin]).toBeCloseTo(0.21, 3);
    expect(20 * Math.log10(out[bin])).toBeCloseTo(-13.56, 1);
    // Blackman side lobes sit about 58 dB down.
    for (let k = 0; k < n / 2; k++) {
      if (Math.abs(k - bin) > 3) expect(out[k]).toBeLessThan(0.21 * 10 ** (-50 / 20));
    }
  });

  test('reports a constant signal at DC', () => {
    const n = 1024;
    const out = new Float32Array(n / 2);
    new SpectrumFFT(n).magnitudes(new Float32Array(n).fill(1), out);
    expect(out[0]).toBeCloseTo(0.42, 3);
    expect(out[10]).toBeLessThan(1e-6);
  });
});
