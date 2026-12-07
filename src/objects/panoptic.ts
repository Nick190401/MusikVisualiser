/**
 * Panoptic segments from the raw outputs of a DETR-style model, following the Python
 * reference (transformers' post_process_panoptic_segmentation): queries whose best class is
 * "no object" or unsure are dropped, every pixel goes to the query whose score-weighted mask is
 * strongest, and a segment keeps only the pixels its own mask is confident about. (The
 * JavaScript port of that function forgets the last step, so its masks also swallow the
 * background around an object.) Masks come back soft at the edges, as alpha 0..255.
 */

export interface PanopticOutput {
  /** Class logits, queries × (classes + 1); the last class means "no object". */
  readonly logits: Float32Array;
  /** Mask logits, queries × maskHeight × maskWidth. */
  readonly masks: Float32Array;
  readonly queries: number;
  readonly maskWidth: number;
  readonly maskHeight: number;
}

export interface Segment {
  readonly labelId: number;
  readonly score: number;
  /** Alpha per pixel of the target size. */
  readonly mask: Uint8Array;
}

const SCORE_THRESHOLD = 0.5;
const MASK_THRESHOLD = 0.5;
// Width of the soft edge around MASK_THRESHOLD, in score-weighted mask probability.
const EDGE = 0.15;
// A segment whose pixels are mostly taken by stronger ones is a fragment and dropped.
const OVERLAP_THRESHOLD = 0.8;

/** Bilinear resize of one mask (align_corners = false), sigmoid applied afterwards. */
function upsample(source: Float32Array, offset: number, sw: number, sh: number, tw: number, th: number, out: Float32Array): void {
  const sx = sw / tw;
  const sy = sh / th;
  for (let y = 0; y < th; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(sh - 1, y0 + 1);
    const wy = fy - y0;
    for (let x = 0; x < tw; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(sw - 1, x0 + 1);
      const wx = fx - x0;
      const top = source[offset + y0 * sw + x0] * (1 - wx) + source[offset + y0 * sw + x1] * wx;
      const bottom = source[offset + y1 * sw + x0] * (1 - wx) + source[offset + y1 * sw + x1] * wx;
      out[y * tw + x] = 1 / (1 + Math.exp(-(top * (1 - wy) + bottom * wy)));
    }
  }
}

export function panopticSegments(output: PanopticOutput, width: number, height: number): Segment[] {
  const { logits, masks, queries, maskWidth, maskHeight } = output;
  const classes = logits.length / queries;
  const kept: { query: number; labelId: number; score: number }[] = [];
  for (let q = 0; q < queries; q++) {
    let best = 0;
    let max = Number.NEGATIVE_INFINITY;
    for (let c = 0; c < classes; c++) {
      const value = logits[q * classes + c];
      if (value > max) {
        max = value;
        best = c;
      }
    }
    if (best === classes - 1) continue;
    let sum = 0;
    for (let c = 0; c < classes; c++) sum += Math.exp(logits[q * classes + c] - max);
    const score = 1 / sum;
    if (score > SCORE_THRESHOLD) kept.push({ query: q, labelId: best, score });
  }
  if (kept.length === 0) return [];

  const pixels = width * height;
  const probs = kept.map(({ query, score }) => {
    const prob = new Float32Array(pixels);
    upsample(masks, query * maskWidth * maskHeight, maskWidth, maskHeight, width, height, prob);
    for (let i = 0; i < pixels; i++) prob[i] *= score;
    return prob;
  });
  const owner = new Int16Array(pixels);
  for (let i = 0; i < pixels; i++) {
    let best = 0;
    for (let k = 1; k < probs.length; k++) if (probs[k][i] > probs[best][i]) best = k;
    owner[i] = best;
  }

  const segments: Segment[] = [];
  kept.forEach(({ labelId, score }, k) => {
    const prob = probs[k];
    let owned = 0;
    let confident = 0;
    let both = 0;
    for (let i = 0; i < pixels; i++) {
      const sure = prob[i] >= MASK_THRESHOLD;
      if (owner[i] === k) owned++;
      if (sure) confident++;
      if (sure && owner[i] === k) both++;
    }
    if (both === 0 || confident === 0 || owned / confident <= OVERLAP_THRESHOLD) return;
    const mask = new Uint8Array(pixels);
    for (let i = 0; i < pixels; i++) {
      if (owner[i] !== k) continue;
      const t = (prob[i] - (MASK_THRESHOLD - EDGE / 2)) / EDGE;
      mask[i] = Math.round(255 * Math.min(1, Math.max(0, t)));
    }
    segments.push({ labelId, score, mask });
  });
  return segments;
}
