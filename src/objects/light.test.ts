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
    expect([...objectLights('off', frame(1, 1), small, 0.5, { reactions: ['beat', 'bass', 'mid', 'treble'] })]).toEqual([0, 0, 0, 0]);
  });

  test('the band modes let every object follow one band', () => {
    expect([...objectLights('bass', frame(0, 0, 1, 0, 0), small, 0.5)]).toEqual([1, 1, 1, 1]);
    expect([...objectLights('mid', frame(0, 0, 1, 0, 0), small, 0.5)]).toEqual([0, 0, 0, 0]);
    expect([...objectLights('treble', frame(0, 0, 0, 0, 1), small, 0.5)]).toEqual([1, 1, 1, 1]);
  });

  test('objects with their own reaction follow it; the others take turns among themselves', () => {
    const reactions = ['bass', 'inherit', 'inherit', 'beat'] as const;
    const first = objectLights('cycle', frame(0, 1, 1, 0, 0), small, 0.5, { reactions });
    expect([...first]).toEqual([1, 1, 0, 1]);
    const second = objectLights('cycle', frame(1, 1, 0, 0, 0), small, 0.5, { reactions });
    expect([...second]).toEqual([0, 0, 1, 1]);
    // The next beat comes back to the first object of the group, never to the ones with an own band.
    expect(objectLights('cycle', frame(2, 1), small, 0.5, { reactions })[1]).toBe(1);
  });

  test('the size caps hold for objects with their own reaction too', () => {
    const [sky, car] = objectLights('cycle', frame(0, 1), [0.6, 0.1], 0.5, { reactions: ['beat', 'beat'] });
    expect(sky).toBeCloseTo(0.2, 5);
    expect(car).toBe(1);
  });

  test('"drift" hands the light on smoothly without music and repeats exactly', () => {
    const at = (time: number, reactions?: readonly ('inherit' | 'bass')[]) =>
      [...objectLights('drift', frame(0, 0), small, 0.5, { time, tempo: 1, reactions })];
    expect(at(0)).toEqual([1, 0, 0, 0]);
    const between = at(0.5);
    expect(between[0]).toBeCloseTo(0.5, 5);
    expect(between[1]).toBeCloseTo(0.5, 5);
    expect(at(2)).toEqual([0, 0, 1, 0]);
    // After one round (4 objects × 1 s) it is exactly where it began.
    at(4).forEach((value, i) => expect(value).toBeCloseTo(at(0)[i], 6));
    // A wave, not a flicker: at 60 fps no object changes by more than a few percent per frame.
    for (let t = 0; t < 4; t += 1 / 60) {
      const now = at(t);
      at(t + 1 / 60).forEach((value, i) => expect(Math.abs(value - now[i])).toBeLessThan(0.06));
    }
    // Objects with an own band stay out of the wave.
    expect(at(0, ['bass', 'inherit', 'inherit', 'inherit'])).toEqual([0, 1, 0, 0]);
  });

  test('"drift" lets a single object breathe and never hands on faster than twice a second', () => {
    const one = (time: number) => objectLights('drift', frame(0, 0), [0.05], 0.5, { time, tempo: 2 })[0];
    expect(one(0)).toBe(1);
    expect(one(1)).toBeCloseTo(0.5, 5);
    const fast = (time: number) => [...objectLights('drift', frame(0, 0), small, 0.5, { time, tempo: 0.01 })];
    expect(fast(0.5)).toEqual([0, 1, 0, 0]);
  });
});
