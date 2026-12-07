import { describe, expect, test } from 'vitest';
import { panopticSegments } from './panoptic';

// Two classes plus "no object"; masks 2×2 logits, upsampled to 4×4.
function output(queries: { logits: [number, number, number]; mask: [number, number, number, number] }[]) {
  return {
    logits: Float32Array.from(queries.flatMap((query) => query.logits)),
    masks: Float32Array.from(queries.flatMap((query) => query.mask)),
    queries: queries.length,
    maskWidth: 2,
    maskHeight: 2,
  };
}
const columns = (mask: Uint8Array) => [0, 1, 2, 3].map((x) => [0, 1, 2, 3].map((y) => mask[y * 4 + x]));

describe('panoptic segments', () => {
  test('a segment keeps only the pixels its own mask is sure about', () => {
    // Query 0 (class 0) covers the left column of the mask, nothing claims the right one.
    const segments = panopticSegments(output([{ logits: [8, 0, 0], mask: [8, -8, 8, -8] }]), 4, 4);
    expect(segments).toHaveLength(1);
    expect(segments[0].labelId).toBe(0);
    expect(segments[0].score).toBeGreaterThan(0.99);
    const [left, , , right] = columns(segments[0].mask);
    expect(left.every((alpha) => alpha === 255)).toBe(true);
    // The JavaScript port would hand these background pixels to the only segment as well.
    expect(right.every((alpha) => alpha === 0)).toBe(true);
  });

  test('every pixel belongs to the strongest segment, with a soft edge in between', () => {
    const segments = panopticSegments(
      output([
        { logits: [8, 0, 0], mask: [8, -8, 8, -8] },
        { logits: [0, 8, 0], mask: [-8, 8, -8, 8] },
      ]),
      4,
      4,
    );
    expect(segments.map((segment) => segment.labelId)).toEqual([0, 1]);
    const [a, b] = segments.map((segment) => segment.mask);
    for (let i = 0; i < 16; i++) expect(Math.min(a[i], b[i])).toBe(0);
    expect(columns(a)[0]).toEqual([255, 255, 255, 255]);
    expect(columns(b)[3]).toEqual([255, 255, 255, 255]);
  });

  test('"no object" and unsure queries are dropped', () => {
    const segments = panopticSegments(
      output([
        { logits: [0, 0, 8], mask: [8, 8, 8, 8] },
        { logits: [0.2, 0, 0], mask: [8, 8, 8, 8] },
      ]),
      4,
      4,
    );
    expect(segments).toEqual([]);
  });

  test('a segment mostly covered by a stronger one is dropped as a fragment', () => {
    const segments = panopticSegments(
      output([
        { logits: [9, 0, 0], mask: [9, 9, 9, 9] },
        { logits: [0, 6, 0], mask: [6, 6, 6, 6] },
      ]),
      4,
      4,
    );
    expect(segments.map((segment) => segment.labelId)).toEqual([0]);
  });
});
