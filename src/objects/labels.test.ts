import { describe, expect, test } from 'vitest';
import { describeCategory, NAMED_CATEGORIES, objectNames } from './labels';

// The 133 COCO panoptic category ids (cocodataset/panopticapi, panoptic_coco_categories.json).
const THINGS = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 27, 28, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42,
  43, 44, 46, 47, 48, 49, 50, 51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 64, 65, 67, 70, 72, 73, 74, 75, 76, 77, 78, 79, 80, 81, 82, 84,
  85, 86, 87, 88, 89, 90,
];
const AREAS = [
  92, 93, 95, 100, 107, 109, 112, 118, 119, 122, 125, 128, 130, 133, 138, 141, 144, 145, 147, 148, 149, 151, 154, 155, 156, 159, 161, 166, 168,
  171, 175, 176, 177, 178, 180, 181, 184, 185, 186, 187, 188, 189, 190, 191, 192, 193, 194, 195, 196, 197, 198, 199, 200,
];

describe('category names', () => {
  test('every category the model can find has a German name', () => {
    expect(THINGS).toHaveLength(80);
    expect(AREAS).toHaveLength(53);
    expect([...NAMED_CATEGORIES].sort((a, b) => a - b)).toEqual([...THINGS, ...AREAS]);
  });

  test('things and areas are told apart', () => {
    expect(describeCategory(1)).toEqual({ name: 'Person', thing: true });
    expect(describeCategory(187)).toEqual({ name: 'Himmel', thing: false });
    expect(THINGS.every((id) => describeCategory(id).thing)).toBe(true);
    expect(AREAS.every((id) => !describeCategory(id).thing)).toBe(true);
  });

  test('anything else gets a plain name instead of a model placeholder', () => {
    expect(describeCategory(12)).toEqual({ name: 'Objekt', thing: true });
    expect(describeCategory(230)).toEqual({ name: 'Fläche', thing: false });
  });

  test('repeated names in a list are numbered in order, single ones stay as they are', () => {
    const names = objectNames([{ name: 'Himmel' }, { name: 'Person' }, { name: 'Boot' }, { name: 'Person' }]);
    expect(names).toEqual(['Himmel', 'Person 1', 'Boot', 'Person 2']);
    expect(objectNames([])).toEqual([]);
  });
});
