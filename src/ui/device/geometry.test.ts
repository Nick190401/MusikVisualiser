import { describe, expect, test } from 'vitest';
import { contain, cover, deviceGeometry, PHONE_SCREEN, resolveDevice, type DeviceContext, type Rect } from './geometry';

const context = (overrides: Partial<DeviceContext> = {}): DeviceContext => ({
  goal: null,
  aspect: '16:9',
  stageWidth: 1072,
  fullscreen: false,
  uiHidden: false,
  ...overrides,
});
const inside = (inner: Rect, outer: Rect) =>
  inner.x >= outer.x - 1e-6 && inner.y >= outer.y - 1e-6 && inner.x + inner.w <= outer.x + outer.w + 1e-6 && inner.y + inner.h <= outer.y + outer.h + 1e-6;
const expectRect = (actual: Rect, expected: Rect) => {
  for (const key of ['x', 'y', 'w', 'h'] as const) expect(actual[key], key).toBeCloseTo(expected[key], 6);
};
const stages: [number, number][] = [
  [1072, 800],
  [600, 900],
  [2000, 700],
  [1400, 1400],
];

describe('device preview', () => {
  test('"auto" picks the device that fits the goal and the format', () => {
    expect(resolveDevice('auto', context({ goal: 'canvas', aspect: '9:16' }))).toBe('phone-music');
    expect(resolveDevice('auto', context({ goal: 'clip', aspect: '9:16' }))).toBe('phone-clip');
    expect(resolveDevice('auto', context({ aspect: '9:16' }))).toBe('phone-clip');
    expect(resolveDevice('auto', context({ goal: 'video', aspect: '16:9' }))).toBe('desktop');
    expect(resolveDevice('auto', context({ aspect: '21:9' }))).toBe('desktop');
    expect(resolveDevice('auto', context({ aspect: '1:1' }))).toBe('off');
    expect(resolveDevice('auto', context({ goal: 'live', aspect: '16:9' }))).toBe('off');
    expect(resolveDevice('auto', context({ aspect: 'fill' }))).toBe('off');
  });

  test('a device is never shown in fullscreen, with the interface hidden or on a narrow stage', () => {
    expect(resolveDevice('desktop', context({ fullscreen: true }))).toBe('off');
    expect(resolveDevice('phone-music', context({ uiHidden: true }))).toBe('off');
    expect(resolveDevice('phone-clip', context({ stageWidth: 390 }))).toBe('off');
    expect(resolveDevice('phone-clip', context({ aspect: '16:9' }))).toBe('phone-clip');
  });

  test('contain and cover keep the ratio and centre it', () => {
    const area = { x: 10, y: 20, w: 400, h: 300 };
    expectRect(contain(area, 16 / 9), { x: 10, y: 20 + (300 - 225) / 2, w: 400, h: 225 });
    expectRect(cover(area, 1), { x: 10, y: 20 - 50, w: 400, h: 400 });
  });

  test('without a device the visual is letterboxed into the stage as before', () => {
    const geometry = deviceGeometry('off', 1000, 800, 16 / 9);
    expect(geometry.frame).toBeNull();
    expectRect(geometry.canvas, { x: 0, y: (800 - 562.5) / 2, w: 1000, h: 562.5 });
  });

  test('the Spotify phone crops a 9:16 Canvas at the sides like a 19.5:9 phone', () => {
    const { frame, screen, view, canvas } = deviceGeometry('phone-music', 1072, 800, 9 / 16);
    expect(screen.w / screen.h).toBeCloseTo(PHONE_SCREEN, 6);
    expect(view).toEqual(screen);
    expect(canvas.h).toBeCloseTo(screen.h, 6);
    const cropped = (canvas.w - screen.w) / 2 / canvas.w;
    expect(cropped).toBeCloseTo((1 - 16 / 19.5) / 2, 6);
    expect(inside(screen, frame as Rect)).toBe(true);
  });

  test('a device keeps the reserved top of the stage free; the plain picture does not need to', () => {
    for (const device of ['desktop', 'phone-music', 'phone-clip'] as const) {
      expect((deviceGeometry(device, 1072, 788, 16 / 9, 60).frame as Rect).y).toBeGreaterThanOrEqual(60);
    }
    expect(deviceGeometry('off', 1072, 788, 16 / 9, 60)).toEqual(deviceGeometry('off', 1072, 788, 16 / 9));
  });

  test('the short-video phone keeps its tab bar below the video', () => {
    const { screen, view, canvas } = deviceGeometry('phone-clip', 1072, 800, 9 / 16);
    expect(view.h).toBeLessThan(screen.h);
    expect(view.y).toBe(screen.y);
    expect(canvas.h).toBeGreaterThanOrEqual(view.h - 1e-6);
    expect(canvas.w).toBeGreaterThanOrEqual(view.w - 1e-6);
  });

  test('the desktop player shows every format whole, with bars where it does not fit', () => {
    const wide = deviceGeometry('desktop', 1072, 800, 16 / 9);
    expect(wide.canvas.w).toBeCloseTo(wide.view.w, 6);
    expect(wide.canvas.h).toBeCloseTo(wide.view.h, 6);
    const cinema = deviceGeometry('desktop', 1072, 800, 21 / 9);
    expect(cinema.canvas.w).toBeCloseTo(cinema.view.w, 6);
    expect(cinema.canvas.h).toBeLessThan(cinema.view.h);
    const square = deviceGeometry('desktop', 1072, 800, 1);
    expect(square.canvas.h).toBeCloseTo(square.view.h, 6);
    expect(square.canvas.w).toBeLessThan(square.view.w);
    expect(inside(wide.view, wide.screen)).toBe(true);
  });

  test('every device fits its stage, with its screen inside its body', () => {
    for (const [width, height] of stages) {
      for (const device of ['desktop', 'phone-music', 'phone-clip'] as const) {
        const { frame, screen, view } = deviceGeometry(device, width, height, 9 / 16);
        const stage = { x: 0, y: 0, w: width, h: height };
        expect(inside(frame as Rect, stage), `${device} at ${width}×${height}`).toBe(true);
        expect(inside(screen, frame as Rect)).toBe(true);
        expect(inside(view, screen)).toBe(true);
      }
    }
  });
});
