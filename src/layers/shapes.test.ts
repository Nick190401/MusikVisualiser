import { describe, expect, test } from 'vitest';
import { addShape, shapeOutline, type ShapeSpec } from './shapes';

const radii = (outline: Float32Array) => {
  const out: number[] = [];
  for (let i = 0; i < outline.length; i += 2) out.push(Math.hypot(outline[i], outline[i + 1]));
  return out;
};

const spec = (overrides: Partial<ShapeSpec>): ShapeSpec => ({
  kind: 'polygon',
  sides: 6,
  inner: 0.5,
  n1: 1,
  n2: 1,
  ...overrides,
});

describe('shapeOutline', () => {
  test('a circle has no outline', () => {
    expect(shapeOutline(spec({ kind: 'circle' }))).toBeNull();
  });

  test('polygons have one point per corner on the unit circle and point up', () => {
    const outline = shapeOutline(spec({ sides: 5 })) as Float32Array;
    expect(outline.length).toBe(10);
    for (const r of radii(outline)) expect(r).toBeCloseTo(1, 5);
    expect(outline[0]).toBeCloseTo(0, 5);
    expect(outline[1]).toBeCloseTo(-1, 5);
    expect((shapeOutline(spec({ sides: 1 })) as Float32Array).length).toBe(6); // at least a triangle
  });

  test('stars alternate between the outer and inner radius', () => {
    const r = radii(shapeOutline(spec({ kind: 'star', sides: 5, inner: 0.4 })) as Float32Array);
    expect(r).toHaveLength(10);
    r.forEach((value, i) => expect(value).toBeCloseTo(i % 2 === 0 ? 1 : 0.4, 5));
  });

  test('flowers reach the outer radius and dip to the inner one', () => {
    const r = radii(shapeOutline(spec({ kind: 'flower', sides: 6, inner: 0.3 })) as Float32Array);
    expect(Math.max(...r)).toBeCloseTo(1, 3);
    expect(Math.min(...r)).toBeGreaterThanOrEqual(0.3 - 1e-6);
    expect(Math.min(...r)).toBeLessThan(0.35);
  });

  test('superformula outlines stay finite and normalised across the whole parameter range', () => {
    for (const sides of [1, 2, 5, 16]) {
      for (const n1 of [0.2, 1, 20]) {
        for (const n2 of [0.2, 1, 20]) {
          const outline = shapeOutline(spec({ kind: 'superformula', sides, n1, n2 }));
          if (outline === null) continue; // falls back to a circle
          for (const v of outline) expect(Number.isFinite(v)).toBe(true);
          expect(Math.max(...radii(outline))).toBeCloseTo(1, 5);
        }
      }
    }
  });

  test('out-of-range and non-finite parameters are clamped, not propagated', () => {
    for (const kind of ['polygon', 'star', 'flower', 'superformula'] as const) {
      for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, -50, 1e9]) {
        const outline = shapeOutline(spec({ kind, sides: bad, inner: bad, n1: bad, n2: bad }));
        if (outline) for (const v of outline) expect(Number.isFinite(v)).toBe(true);
      }
    }
  });
});

describe('addShape', () => {
  test('draws a closed path through every outline point', () => {
    const calls: string[] = [];
    const path = {
      moveTo: () => calls.push('move'),
      lineTo: () => calls.push('line'),
      closePath: () => calls.push('close'),
      arc: () => calls.push('arc'),
    } as unknown as Path2D;
    addShape(path, shapeOutline(spec({ sides: 4 })), 10, 10, 5, 0.3);
    expect(calls).toEqual(['move', 'line', 'line', 'line', 'close']);
    calls.length = 0;
    addShape(path, null, 10, 10, 5, 0);
    expect(calls).toEqual(['move', 'arc']);
  });
});
