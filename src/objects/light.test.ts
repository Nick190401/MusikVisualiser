import { describe, expect, test } from 'vitest';
import { objectLights } from './light';

const frame = (beatCount: number, beatPulse: number, bass = 0, mid = 0, treble = 0) => ({ beatCount, beatPulse, bass, mid, treble });
const small = [0.05, 0.04, 0.03, 0.02];

describe('object lights', () => {
  test('"cycle" lights the next object on every beat, as bright as the beat', () => {
    expect([...objectLights('cycle', frame(0, 1), small, 0.5)]).toEqual([1, 0, 0, 0]);
    expect([...objectLights('cycle', frame(5, 1), small, 0.5)]).toEqual([0, 1, 0, 0]);
    const fading = objectLights('cycle', frame(2, 0.5), small, 0.5);
    expect(fading[2]).toBeGreaterThan(0);
    expect(fading[2]).toBeLessThan(1);
  });

  test('"random" is the same for the same beat, never repeats an object and reaches all', () => {
    const lit = (beat: number) => objectLights('random', frame(beat, 1), small, 0.5).findIndex((value) => value > 0);
    expect(lit(7)).toBe(lit(7));
    const seen = new Set<number>();
    for (let beat = 1; beat < 200; beat++) {
      expect(lit(beat)).not.toBe(lit(beat - 1));
      seen.add(lit(beat));
    }
    expect(seen.size).toBe(4);
  });

  test('"all" lights every object; large areas are softened, small ones stay bright', () => {
    expect([...objectLights('all', frame(3, 1), small, 0.5)]).toEqual([1, 1, 1, 1]);
    const [sky, car] = objectLights('all', frame(3, 1), [0.6, 0.1], 0.5);
    expect(sky).toBeCloseTo(0.2, 5);
    expect(car).toBe(1);
    // Together never more than a quarter of the picture at full light.
    const many = objectLights('all', frame(3, 1), [0.3, 0.2, 0.1, 0.1, 0.1], 0.5);
    expect([0.3, 0.2, 0.1, 0.1, 0.1].reduce((sum, area, i) => sum + area * many[i], 0)).toBeCloseTo(0.25, 5);
  });

  test('"sound" lets big objects follow the bass and small ones the highs', () => {
    const lights = objectLights('sound', frame(0, 0, 1, 0, 0), [0.08, 0.06, 0.04], 0.5);
    expect(lights[0]).toBe(1);
    expect(lights[1]).toBe(0);
    expect(lights[2]).toBe(0);
    expect(objectLights('sound', frame(0, 0, 0, 0, 1), [0.08, 0.06, 0.04], 0.5)[2]).toBe(1);
  });

  test('a longer afterglow keeps a fading beat brighter', () => {
    const short = objectLights('all', frame(1, 0.4), small, 0);
    const long = objectLights('all', frame(1, 0.4), small, 1);
    expect(long[0]).toBeGreaterThan(short[0]);
  });

  test('nothing lights when switched off or without objects', () => {
    expect([...objectLights('off', frame(1, 1), small, 0.5)]).toEqual([0, 0, 0, 0]);
    expect(objectLights('all', frame(1, 1), [], 0.5)).toHaveLength(0);
  });
});
