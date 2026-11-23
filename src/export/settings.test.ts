import { describe, expect, test } from 'vitest';
import { defaultParams } from '../params/schema';
import { fadeGain } from './media';
import { canvasBitrate, canvasSize, outputSize, settingsSchema, videoBitrate } from './settings';

describe('Spotify Canvas', () => {
  test.each(settingsSchema.canvasSize.options.map((o) => o.value))('%s is exactly 9:16 with even sides', (value) => {
    const { width, height } = canvasSize({ ...defaultParams(settingsSchema), canvasSize: value });
    expect(width * 16).toBe(height * 9);
    expect(width % 2 + (height % 2)).toBe(0);
    expect(`${width}x${height}`).toBe(value);
  });

  test('the default meets the height Spotify names (720–1080 px)', () => {
    const { height } = canvasSize(defaultParams(settingsSchema));
    expect(height).toBeGreaterThanOrEqual(720);
    expect(height).toBeLessThanOrEqual(1080);
  });

  test('length stays within 3–8 s and 8 s stay below about 8 MB', () => {
    expect(settingsSchema.canvasLength.min).toBe(3);
    expect(settingsSchema.canvasLength.max).toBe(8);
    expect((canvasBitrate(1080, 1920) * 8) / 8 / 1e6).toBeLessThanOrEqual(8);
  });
});

describe('outputSize', () => {
  const aspects = settingsSchema.aspect.options.map((o) => o.value);
  const resolutions = settingsSchema.resolution.options.map((o) => o.value);

  test.each(aspects)('%s gives even dimensions with the chosen shorter side', (aspect) => {
    for (const resolution of resolutions) {
      const { width, height } = outputSize({ ...defaultParams(settingsSchema), aspect, resolution }, 2.4);
      expect(width % 2).toBe(0);
      expect(height % 2).toBe(0);
      expect(Math.min(width, height)).toBe(Number(resolution));
    }
  });

  test('uses the expected sizes for common formats', () => {
    const base = defaultParams(settingsSchema);
    expect(outputSize({ ...base, aspect: '16:9', resolution: '1080' }, 1)).toEqual({ width: 1920, height: 1080 });
    expect(outputSize({ ...base, aspect: '9:16', resolution: '1080' }, 1)).toEqual({ width: 1080, height: 1920 });
    expect(outputSize({ ...base, aspect: '4:5', resolution: '1080' }, 1)).toEqual({ width: 1080, height: 1350 });
    expect(outputSize({ ...base, aspect: '16:9', resolution: '2160' }, 1)).toEqual({ width: 3840, height: 2160 });
  });
});

describe('videoBitrate', () => {
  test('grows with quality and stays within bounds', () => {
    const base = defaultParams(settingsSchema);
    const low = videoBitrate({ ...base, quality: 'low' }, 1920, 1080);
    const high = videoBitrate({ ...base, quality: 'high' }, 1920, 1080);
    expect(high).toBeGreaterThan(low);
    expect(videoBitrate({ ...base, quality: 'max' }, 3840, 2160)).toBeLessThanOrEqual(100_000_000);
    expect(videoBitrate({ ...base, quality: 'low', fps: '24' }, 2, 2)).toBe(1_000_000);
  });
});

describe('fadeGain', () => {
  test('fades in and out linearly and is 1 in between', () => {
    expect(fadeGain(0, 10, 2, 2)).toBe(0);
    expect(fadeGain(1, 10, 2, 2)).toBeCloseTo(0.5);
    expect(fadeGain(5, 10, 2, 2)).toBe(1);
    expect(fadeGain(9, 10, 2, 2)).toBeCloseTo(0.5);
    expect(fadeGain(10, 10, 2, 2)).toBe(0);
  });

  test('without fades the clip is fully visible', () => {
    expect(fadeGain(0, 10, 0, 0)).toBe(1);
    expect(fadeGain(10, 10, 0, 0)).toBe(1);
  });
});
