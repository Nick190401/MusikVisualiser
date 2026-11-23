import { describe, expect, test } from 'vitest';
import { createRandom } from './random';

describe('seeded randomness', () => {
  test('the same seed repeats the same sequence', () => {
    const a = createRandom(42);
    const b = createRandom(42);
    const c = createRandom(43);
    const first = Array.from({ length: 50 }, () => a());
    expect(Array.from({ length: 50 }, () => b())).toEqual(first);
    expect(Array.from({ length: 50 }, () => c())).not.toEqual(first);
    expect(first.every((value) => value >= 0 && value < 1)).toBe(true);
  });

  test('nothing that draws frames uses unseeded randomness', () => {
    // Two renderers with the same seed must draw identical frames, or loop seams show.
    const sources = import.meta.glob<string>(['../layers/*.ts', './*.ts', '!../layers/*.test.ts', '!./*.test.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    expect(Object.keys(sources).length).toBeGreaterThan(10);
    for (const [file, source] of Object.entries(sources)) {
      expect(/Math\.random|Date\.now|performance\.now/.test(source), file).toBe(false);
    }
  });
});
