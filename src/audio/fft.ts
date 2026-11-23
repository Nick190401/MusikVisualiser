/**
 * Windowed magnitude spectrum, computed like the Web Audio AnalyserNode (Blackman window,
 * magnitudes scaled by 1/N), so live preview and offline export share one analysis path.
 */
export class SpectrumFFT {
  readonly size: number;
  private readonly window: Float64Array;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly reverse: Uint32Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;

  constructor(size: number) {
    if (!Number.isInteger(Math.log2(size)) || size < 2) throw new RangeError(`FFT size must be a power of two: ${size}`);
    this.size = size;
    this.window = new Float64Array(size);
    for (let n = 0; n < size; n++) {
      const x = (2 * Math.PI * n) / size;
      this.window[n] = 0.42 - 0.5 * Math.cos(x) + 0.08 * Math.cos(2 * x);
    }
    const half = size / 2;
    this.cos = new Float64Array(half);
    this.sin = new Float64Array(half);
    for (let i = 0; i < half; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / size);
      this.sin[i] = Math.sin((2 * Math.PI * i) / size);
    }
    const bits = Math.log2(size);
    this.reverse = new Uint32Array(size);
    for (let i = 0; i < size; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.reverse[i] = r;
    }
    this.re = new Float64Array(size);
    this.im = new Float64Array(size);
  }

  /** Writes |X[k]| / N for k < N/2. `input` must hold exactly `size` samples. */
  magnitudes(input: Float32Array, out: Float32Array): void {
    const { size, re, im, window, reverse, cos, sin } = this;
    for (let i = 0; i < size; i++) {
      const j = reverse[i];
      re[j] = input[i] * window[i];
      im[j] = 0;
    }
    for (let span = 2; span <= size; span <<= 1) {
      const half = span >> 1;
      const stride = size / span;
      for (let start = 0; start < size; start += span) {
        for (let k = 0; k < half; k++) {
          const wr = cos[k * stride];
          const wi = -sin[k * stride];
          const a = start + k;
          const b = a + half;
          const xr = re[b] * wr - im[b] * wi;
          const xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr;
          im[b] = im[a] - xi;
          re[a] += xr;
          im[a] += xi;
        }
      }
    }
    const bins = Math.min(out.length, size / 2);
    for (let k = 0; k < bins; k++) out[k] = Math.hypot(re[k], im[k]) / size;
  }
}
