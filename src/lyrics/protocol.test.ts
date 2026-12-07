import { describe, expect, test } from 'vitest';
import { recognitionWindows, voiceTime } from './protocol';

describe('recognition windows', () => {
  test('cover the whole track and hand every moment to exactly one window', () => {
    for (const duration of [5, 28, 29, 72, 180.5, 900]) {
      const windows = recognitionWindows(duration);
      expect(windows[0].start).toBe(0);
      expect(windows[0].keepFrom).toBe(0);
      expect(windows.at(-1)?.end).toBe(duration);
      expect(windows.at(-1)?.keepUntil).toBe(Number.POSITIVE_INFINITY);
      windows.forEach((window, i) => {
        expect(window.end - window.start).toBeLessThanOrEqual(28);
        if (i === 0) return;
        const before = windows[i - 1];
        expect(window.keepFrom).toBe(before.keepUntil);
        // A kept word is at least 3 s away from both edges of the window it is taken from.
        expect(window.keepFrom - window.start).toBeGreaterThanOrEqual(3);
        expect(before.end - before.keepUntil).toBeGreaterThanOrEqual(3);
      });
    }
  });

  test('model times move onto the voice, never before the track starts', () => {
    expect(voiceTime(5)).toBeCloseTo(4.8, 10);
    expect(voiceTime(0.1)).toBe(0);
  });
});
