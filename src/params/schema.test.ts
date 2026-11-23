import { describe, expect, test } from 'vitest';
import {
  defineSchema,
  defaultParams,
  randomizeParams,
  sanitizeParams,
  sanitizeValue,
  snapNumber,
  type NumberParam,
} from './schema';

const schema = defineSchema({
  count: { kind: 'number', label: 'n', group: 'g', min: 4, max: 256, step: 1, default: 64 },
  amount: { kind: 'number', label: 'a', group: 'g', min: 0, max: 0.95, step: 0.05, default: 0.5 },
  color: { kind: 'color', label: 'c', group: 'g', default: '#112233' },
  on: { kind: 'boolean', label: 'b', group: 'g', default: true },
  mode: {
    kind: 'select',
    label: 's',
    group: 'g',
    options: [
      { value: 'a', label: 'A' },
      { value: 'b', label: 'B' },
    ],
    default: 'a',
  },
  pos: { kind: 'number', label: 'p', group: 'g', min: -50, max: 50, step: 0.5, default: 0, fixed: true },
});

describe('sanitizeParams', () => {
  test('returns defaults for non-objects', () => {
    for (const raw of [undefined, null, 42, 'x', [1, 2], true]) {
      expect(sanitizeParams(schema, raw)).toEqual(defaultParams(schema));
    }
  });

  test('keeps valid values', () => {
    const raw = { count: 12, amount: 0.25, color: '#AABBCC', on: false, mode: 'b', pos: -10.5 };
    expect(sanitizeParams(schema, raw)).toEqual({ ...raw, color: '#aabbcc' });
  });

  test('clamps and snaps numbers, rejects non-finite ones', () => {
    expect(sanitizeParams(schema, { count: 10_000 }).count).toBe(256);
    expect(sanitizeParams(schema, { count: -3 }).count).toBe(4);
    expect(sanitizeParams(schema, { count: 31.6 }).count).toBe(32);
    expect(sanitizeParams(schema, { amount: 0.333 }).amount).toBe(0.35);
    expect(sanitizeParams(schema, { count: Number.NaN }).count).toBe(64);
    expect(sanitizeParams(schema, { count: Number.POSITIVE_INFINITY }).count).toBe(64);
    expect(sanitizeParams(schema, { count: '12' }).count).toBe(64);
  });

  test('rejects malformed colors, unknown options and wrong types', () => {
    const out = sanitizeParams(schema, {
      color: 'red',
      mode: 'c',
      on: 'yes',
    });
    expect(out.color).toBe('#112233');
    expect(out.mode).toBe('a');
    expect(out.on).toBe(true);
    for (const bad of ['#12345', '#1234567', 'javascript:alert(1)', '#ggg000', ' #112233']) {
      expect(sanitizeValue(schema.color, bad)).toBe('#112233');
    }
  });

  test('drops unknown keys and ignores prototype tricks', () => {
    const raw = JSON.parse(
      '{"__proto__": {"polluted": true}, "constructor": {"x": 1}, "extra": 1, "count": 8}',
    );
    const out = sanitizeParams(schema, raw) as Record<string, unknown>;
    expect(Object.keys(out).sort()).toEqual(Object.keys(schema).sort());
    expect(out.count).toBe(8);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(Object.getPrototypeOf(out)).toBe(Object.prototype);
  });

  test('does not read inherited properties', () => {
    const raw = Object.create({ count: 12 }) as object;
    expect(sanitizeParams(schema, raw).count).toBe(64);
  });
});

describe('snapNumber', () => {
  test('stays on the step grid without float noise', () => {
    const def = schema.amount as NumberParam;
    expect(snapNumber(def, 0.1 + 0.2)).toBe(0.3);
    expect(snapNumber(def, 0.97)).toBe(0.95);
  });
});

describe('randomizeParams', () => {
  test('keeps fixed values and stays within the schema', () => {
    const current = { ...defaultParams(schema), pos: 12 };
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    for (let i = 0; i < 50; i++) {
      const out = randomizeParams(schema, current, random);
      expect(out.pos).toBe(12);
      expect(sanitizeParams(schema, out)).toEqual(out);
    }
  });
});
