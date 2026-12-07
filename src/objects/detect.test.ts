import { describe, expect, test } from 'vitest';
import { maskBounds } from './detect';

describe('mask bounds', () => {
  test('finds the box around a mask and the share it covers, soft edges counting partly', () => {
    // 4×2 picture: a solid pixel and a half-transparent one in the right half.
    const mask = new Uint8Array([0, 0, 255, 0, 0, 0, 0, 255]);
    const bounds = maskBounds(mask, 4, 2);
    expect(bounds?.box).toEqual({ x: 0.5, y: 0, w: 0.5, h: 1 });
    expect(bounds?.area).toBeCloseTo(2 / 8, 5);
    expect(maskBounds(new Uint8Array([0, 0, 128, 0]), 2, 2)?.area).toBeCloseTo(0.5 / 4, 2);
  });

  test('an empty mask has no bounds', () => {
    expect(maskBounds(new Uint8Array(16), 4, 4)).toBeNull();
  });
});
