import { describe, expect, test } from 'vitest';
import { outranking, placeWithin, ringOffsets } from './edge';

describe('object outline geometry', () => {
  test('ring offsets reach the radius and leave no gap wider than a pixel', () => {
    for (const radius of [0.5, 1, 3, 7.5]) {
      const offsets = ringOffsets(radius);
      const lengths = offsets.map(([x, y]) => Math.hypot(x, y));
      expect(Math.max(...lengths)).toBeCloseTo(radius, 6);
      expect(Math.min(...lengths)).toBeGreaterThanOrEqual(0.5 - 1e-9);
      // Neighbours on the outer ring are at most a pixel apart.
      const outer = offsets.filter((_, i) => Math.abs(lengths[i] - radius) < 1e-9);
      for (let i = 0; i < outer.length; i++) {
        const [ax, ay] = outer[i];
        const [bx, by] = outer[(i + 1) % outer.length];
        expect(Math.hypot(ax - bx, ay - by)).toBeLessThanOrEqual(1 + 1e-9);
      }
    }
  });

  test('a box is placed inside a larger box in pixels of a canvas over the larger one', () => {
    const outer = { x: 0.1, y: 0.2, w: 0.5, h: 0.4 };
    const inner = { x: 0.2, y: 0.3, w: 0.25, h: 0.2 };
    const placed = placeWithin(inner, outer, 200, 100);
    expect(placed.x).toBeCloseTo(40, 6);
    expect(placed.y).toBeCloseTo(25, 6);
    expect(placed.w).toBeCloseTo(100, 6);
    expect(placed.h).toBeCloseTo(50, 6);
    // The picture itself, seen from a box at its corner, starts left of and above the canvas.
    const picture = placeWithin({ x: 0, y: 0, w: 1, h: 1 }, outer, 200, 100);
    expect(picture.x).toBeLessThan(0);
    expect(picture.y).toBeLessThan(0);
  });

  test('where two objects meet, the line belongs to the thing, or else to the smaller one', () => {
    // Largest first: sky, a person, the sea, a dog.
    const objects = [
      { name: 'sky', thing: false },
      { name: 'person', thing: true },
      { name: 'sea', thing: false },
      { name: 'dog', thing: true },
    ];
    const names = (index: number) => outranking(objects, index).map((object) => object.name);
    expect(names(0)).toEqual(['person', 'sea', 'dog']);
    expect(names(1)).toEqual(['dog']);
    expect(names(2)).toEqual(['person', 'dog']);
    expect(names(3)).toEqual([]);
  });
});
