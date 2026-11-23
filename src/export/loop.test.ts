import { describe, expect, test } from 'vitest';
import { sanitizeScene } from '../scene/scene';
import { crossfadeWeight, snapToLoop, wholeTurns } from './loop';

describe('seamless loop', () => {
  test('rotations become whole turns per loop', () => {
    expect(wholeTurns(20, 8, -180, 180)).toBe(45);
    expect(wholeTurns(100, 8, -180, 180)).toBe(90);
    expect(wholeTurns(-30, 8, -180, 180)).toBe(-45);
    expect(wholeTurns(0, 8, -180, 180)).toBe(0);
  });

  test('very slow rotations stop instead of speeding up a lot', () => {
    expect(wholeTurns(6, 8, -180, 180)).toBe(0);
    expect(wholeTurns(-10, 8, -180, 180)).toBe(0);
    expect(wholeTurns(12, 8, -180, 180)).toBe(45);
  });

  test('keeps a speed when no whole turn fits the allowed range', () => {
    expect(wholeTurns(60, 3, -90, 90)).toBe(60);
    expect(wholeTurns(170, 3, -180, 180)).toBe(120);
  });

  test('snaps rigid motion but leaves colour cycles and the trail swirl alone', () => {
    const scene = sanitizeScene({
      effects: { symmetrySpin: 30, spin: 10, hueDrift: 10 },
      layers: [
        { type: 'image', params: { spin: 20, motionSpin: -30 } },
        { type: 'solid', params: { rotX: 50, rotY: 0, hueSpeed: 10 } },
      ],
    });
    snapToLoop(scene, 8);
    expect(scene.effects.symmetrySpin).toBe(45);
    expect(scene.effects.spin).toBe(10);
    expect(scene.effects.hueDrift).toBe(10);
    expect(scene.layers[0].params.spin).toBe(45);
    expect(scene.layers[0].params.motionSpin).toBe(-45);
    expect(scene.layers[1].params.rotX).toBe(45);
    expect(scene.layers[1].params.rotY).toBe(0);
    expect(scene.layers[1].params.hueSpeed).toBe(10);
  });

  test('an orbit speed only changes while the layer actually orbits', () => {
    const scene = sanitizeScene({
      layers: [
        { type: 'image', params: { motionOrbit: 0, motionOrbitSpeed: 30 } },
        { type: 'image', params: { motionOrbit: 10, motionOrbitSpeed: 30 } },
      ],
    });
    snapToLoop(scene, 8);
    expect(scene.layers[0].params.motionOrbitSpeed).toBe(30);
    expect(scene.layers[1].params.motionOrbitSpeed).toBe(45);
  });

  test('the crossfade starts on the clip and ends on the replayed loop start', () => {
    expect(crossfadeWeight(0, 30)).toBe(0);
    expect(crossfadeWeight(29, 30)).toBe(1);
    expect(crossfadeWeight(15, 31)).toBeCloseTo(0.5);
    expect(crossfadeWeight(0, 1)).toBe(1);
  });
});
