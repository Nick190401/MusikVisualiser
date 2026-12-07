import { describe, expect, test } from 'vitest';
import { MAX_LIT, selectObjects, setChoice, type ObjectChoice } from './choices';

// Largest first: a person, the sky, a car, a road.
const objects = [{ thing: true }, { thing: false }, { thing: true }, { thing: false }];
const auto = { objectKinds: 'all', objectCount: 8 } as const;
const choose = (entries: [number, Partial<ObjectChoice>][]) =>
  new Map(entries.map(([index, choice]) => [index, { lit: null, reaction: 'inherit', color: null, ...choice } as ObjectChoice]));
const indices = (lit: ReturnType<typeof selectObjects>) => lit.map((entry) => entry.index);

describe('object choices', () => {
  test('without choices the automatic choice picks by kind, the largest first, up to the count', () => {
    expect(indices(selectObjects(objects, auto, new Map()))).toEqual([0, 1, 2, 3]);
    expect(indices(selectObjects(objects, { objectKinds: 'things', objectCount: 8 }, new Map()))).toEqual([0, 2]);
    expect(indices(selectObjects(objects, { objectKinds: 'areas', objectCount: 8 }, new Map()))).toEqual([1, 3]);
    expect(indices(selectObjects(objects, { objectKinds: 'all', objectCount: 2 }, new Map()))).toEqual([0, 1]);
  });

  test('an object switched on or off keeps that choice and leaves the automatic slots to others', () => {
    const choices = choose([
      [1, { lit: false }],
      [3, { lit: true }],
    ]);
    expect(indices(selectObjects(objects, { objectKinds: 'things', objectCount: 1 }, choices))).toEqual([0, 3]);
    expect(indices(selectObjects(objects, { objectKinds: 'all', objectCount: 2 }, choices))).toEqual([0, 2, 3]);
  });

  test('own reaction and colour come along; a colour that is not a hex colour is ignored', () => {
    const choices = choose([
      [0, { reaction: 'bass', color: '#ff00aa' }],
      [2, { color: 'red; background: url(x)' }],
    ]);
    const lit = selectObjects(objects, auto, choices);
    expect(lit[0]).toEqual({ index: 0, reaction: 'bass', color: '#ff00aa' });
    expect(lit.find((entry) => entry.index === 2)?.color).toBeNull();
  });

  test('never more than the limit light up, even when all are switched on', () => {
    const many = Array.from({ length: 20 }, () => ({ thing: true }));
    const all = choose(many.map((_, index) => [index, { lit: true }] as [number, Partial<ObjectChoice>]));
    expect(selectObjects(many, auto, all)).toHaveLength(MAX_LIT);
  });

  test('changing a choice keeps its other parts; back to all automatic, it is dropped', () => {
    const choices = new Map<number, ObjectChoice>();
    setChoice(choices, 2, { lit: false });
    setChoice(choices, 2, { reaction: 'treble' });
    expect(choices.get(2)).toEqual({ lit: false, reaction: 'treble', color: null });
    setChoice(choices, 2, { lit: null, reaction: 'inherit' });
    expect(choices.has(2)).toBe(false);
  });
});
