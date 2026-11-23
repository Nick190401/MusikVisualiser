import { describe, expect, test } from 'vitest';
import { BeatDetector } from './beat';

const DT = 1 / 60;

/** Feeds `seconds` of a signal sampled at 60 fps and returns the beat timestamps. */
function run(detector: BeatDetector, seconds: number, signal: (t: number) => number, threshold = 1.4) {
  const beats: number[] = [];
  for (let i = 0; i < seconds * 60; i++) {
    const t = i * DT;
    if (detector.update(signal(t), DT, threshold)) beats.push(t);
  }
  return beats;
}

let seed = 3;
const noise = () => (((seed = (seed * 16807) % 2147483647) - 1) / 2147483646) * 0.02;

describe('BeatDetector', () => {
  test('finds kicks at 120 BPM over a steady bass line', () => {
    const kick = (t: number) => (t % 0.5 < 0.05 ? 0.85 : 0.45) + noise();
    const beats = run(new BeatDetector(), 10, kick);
    // ~20 kicks in 10 s; allow for the warm-up period.
    expect(beats.length).toBeGreaterThanOrEqual(17);
    expect(beats.length).toBeLessThanOrEqual(20);
    for (let i = 1; i < beats.length; i++) expect(beats[i] - beats[i - 1]).toBeGreaterThan(0.4);
  });

  test('ignores silence and a steady signal', () => {
    expect(run(new BeatDetector(), 5, () => 0)).toEqual([]);
    expect(run(new BeatDetector(), 5, () => 0.6 + noise()).length).toBeLessThanOrEqual(1);
  });

  test('enforces the refractory period', () => {
    const fast = (t: number) => (t % 0.1 < 0.03 ? 0.9 : 0.3);
    const beats = run(new BeatDetector(), 4, fast);
    for (let i = 1; i < beats.length; i++) expect(beats[i] - beats[i - 1]).toBeGreaterThanOrEqual(0.25);
  });

  test('a higher threshold detects fewer beats', () => {
    const mixed = (t: number) => {
      const strong = t % 1 < 0.05;
      const weak = (t + 0.5) % 1 < 0.05;
      return (strong ? 0.9 : weak ? 0.58 : 0.45) + noise();
    };
    const loose = run(new BeatDetector(), 10, mixed, 0.8).length;
    const strict = run(new BeatDetector(), 10, mixed, 2.8).length;
    expect(strict).toBeLessThan(loose);
  });

  test('survives NaN input and dt without corrupting state', () => {
    const detector = new BeatDetector();
    detector.update(Number.NaN, Number.NaN, 1.4);
    detector.update(0.5, Number.POSITIVE_INFINITY, 1.4);
    const beats = run(detector, 6, (t) => (t % 0.5 < 0.05 ? 0.85 : 0.45));
    expect(beats.length).toBeGreaterThan(8);
    expect(Number.isFinite(detector.pulse)).toBe(true);
  });
});
