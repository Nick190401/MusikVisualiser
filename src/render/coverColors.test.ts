import { describe, expect, test } from 'vitest';
import { isHexColor } from '../params/schema';
import { parseHex, rgbToHsl } from '../params/color';
import { NEUTRAL_COLORS, paletteFromPixels } from './coverColors';

/** RGBA pixels: `count` copies of each colour in `parts`. */
function pixels(parts: [number, number, number, number][]): Uint8ClampedArray {
  const out: number[] = [];
  for (const [r, g, b, count] of parts) for (let i = 0; i < count; i++) out.push(r, g, b, 255);
  return new Uint8ClampedArray(out);
}

const hue = (hex: string) => rgbToHsl(parseHex(hex))[0];
const light = (hex: string) => rgbToHsl(parseHex(hex))[2];
const near = (a: number, b: number, tolerance: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b)) <= tolerance;

describe('cover colours', () => {
  test('a red cover gives a red main colour and a deep background tone', () => {
    const colors = paletteFromPixels(pixels([[200, 30, 40, 300], [20, 5, 8, 200]]));
    expect(near(hue(colors.primary), 356, 12)).toBe(true);
    expect(light(colors.dark)).toBeLessThan(0.1);
    expect(light(colors.light)).toBeGreaterThan(0.85);
  });

  test('a two-colour cover gives both colours', () => {
    const colors = paletteFromPixels(pixels([[30, 90, 220, 400], [240, 140, 20, 250]]));
    const hues = [hue(colors.primary), hue(colors.secondary)];
    expect(hues.some((h) => near(h, 222, 15))).toBe(true);
    expect(hues.some((h) => near(h, 33, 15))).toBe(true);
  });

  test('a small vivid detail beats a large dull area', () => {
    const colors = paletteFromPixels(pixels([[120, 110, 100, 900], [40, 220, 90, 120]]));
    expect(near(hue(colors.primary), 137, 15)).toBe(true);
  });

  test('a grey cover stays neutral', () => {
    const colors = paletteFromPixels(pixels([[128, 128, 128, 300], [20, 20, 20, 300], [230, 230, 230, 100]]));
    expect(colors.primary).toBe(NEUTRAL_COLORS.primary);
    expect(colors.secondary).toBe(NEUTRAL_COLORS.secondary);
  });

  test('transparent or empty input falls back to neutral colours', () => {
    expect(paletteFromPixels(new Uint8ClampedArray([255, 0, 0, 0]))).toEqual(NEUTRAL_COLORS);
    expect(paletteFromPixels(new Uint8ClampedArray())).toEqual(NEUTRAL_COLORS);
  });

  test('always returns valid colours', () => {
    for (const parts of [[[255, 255, 0, 10]], [[0, 0, 0, 50]], [[10, 200, 250, 5], [250, 0, 120, 5]]] as [number, number, number, number][][]) {
      for (const color of Object.values(paletteFromPixels(pixels(parts)))) expect(isHexColor(color)).toBe(true);
    }
  });
});
