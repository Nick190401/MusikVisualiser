import { describe, expect, test } from 'vitest';
import { analysisSchema } from '../audio/analysis';
import { colorSchema, commonSchema } from '../layers/common';
import { LAYER_TYPES } from '../layers/registry';
import { isHexColor, sanitizeValue, type ParamDef, type ParamSchema } from '../params/schema';
import { backgroundSchema, effectsSchema, POST_EFFECT_KEYS, SHADER_BACKGROUNDS } from '../render/schemas';
import { BACKGROUND_PALETTES, FILTER_LOOKS, LAYER_CATALOG, LAYER_CATEGORIES, PALETTES, lookValues } from './catalog';

const shared = new Set([...Object.keys(colorSchema), ...Object.keys(commonSchema)]);

describe('essentials view', () => {
  test.each(LAYER_TYPES.map((t) => [t.type, t] as const))('%s offers its own essential controls', (_, type) => {
    const own = Object.entries(type.schema).filter(([key, def]) => !shared.has(key) && def.essential);
    expect(own.length).toBeGreaterThanOrEqual(3);
  });

  const schemas: [string, ParamSchema][] = [
    ...LAYER_TYPES.map((t) => [t.type, t.schema] as [string, ParamSchema]),
    ['background', backgroundSchema],
    ['effects', effectsSchema],
    ['audio', analysisSchema],
  ];

  test.each(schemas)('%s never hides the control an essential one depends on', (_, schema) => {
    for (const [key, def] of Object.entries(schema) as [string, ParamDef][]) {
      if (!def.essential) continue;
      for (let condition = def.showIf; condition; condition = condition.and) {
        expect(schema[condition.key]?.essential, `${key} depends on ${condition.key}`).toBe(true);
      }
    }
  });
});

describe('layer catalog', () => {
  test('every layer type has an icon, a category and a description', () => {
    for (const type of LAYER_TYPES) {
      const entry = LAYER_CATALOG[type.type];
      expect(entry, type.type).toBeDefined();
      expect(LAYER_CATEGORIES).toContain(entry.category);
      expect(entry.description.length).toBeGreaterThan(10);
    }
  });

  test('palettes use valid colours', () => {
    for (const palette of [...PALETTES, ...BACKGROUND_PALETTES]) {
      for (const color of palette.colors) expect(isHexColor(color), palette.name).toBe(true);
    }
  });
});

describe('filters', () => {
  test('every filter control is covered by the skip check of the filter pass', () => {
    const filterGroups = new Set(['Farbe', 'Retro', 'Verzerrung']);
    const expected = Object.entries(effectsSchema)
      .filter(([key, def]) => filterGroups.has(def.group) || ['beatZoom', 'beatSplit', 'glitch'].includes(key))
      .map(([key]) => key);
    expect([...POST_EFFECT_KEYS].sort()).toEqual(expected.sort());
    for (const key of POST_EFFECT_KEYS) expect(effectsSchema[key].kind).toBe('number');
  });

  test.each(FILTER_LOOKS.map((look) => [look.name, look] as const))('look %s uses valid filter values', (_, look) => {
    for (const [key, value] of Object.entries(look.values)) {
      expect(POST_EFFECT_KEYS as readonly string[], key).toContain(key);
      expect(sanitizeValue(effectsSchema[key as keyof typeof effectsSchema], value), key).toBe(value);
    }
  });

  test('looks reset every filter they do not set', () => {
    const neutral = lookValues({ name: 'Neutral', values: {} });
    for (const key of POST_EFFECT_KEYS) expect(neutral[key]).toBe(effectsSchema[key].default);
    expect(lookValues({ name: 'x', values: { grain: 0.5 } }).grain).toBe(0.5);
  });

  test('look names are unique', () => {
    expect(new Set(FILTER_LOOKS.map((look) => look.name)).size).toBe(FILTER_LOOKS.length);
  });

  test('every shader background is a selectable mode', () => {
    const modes = backgroundSchema.mode.options.map((option) => option.value as string);
    for (const mode of SHADER_BACKGROUNDS.keys()) expect(modes).toContain(mode);
  });
});
