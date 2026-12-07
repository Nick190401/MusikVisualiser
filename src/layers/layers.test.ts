import { describe, expect, test } from 'vitest';
import { colorSchema, commonSchema } from './common';
import { LAYER_TYPES } from './registry';


describe('layer schemas', () => {
  test('no layer defines a key that the shared schemas would silently replace', () => {
    // Layer schemas spread colorSchema/commonSchema last, so a same-named own key loses.
    // Only the schemas a file actually spreads count; deliberate default overrides
    // ("y: { ...commonSchema.y, ... }") are allowed.
    const sources = import.meta.glob<string>(['./*.ts', '!./*.test.ts', '!./common.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    });
    expect(Object.keys(sources).length).toBeGreaterThan(5);
    for (const [file, source] of Object.entries(sources)) {
      const sharedKeys = [
        ...(source.includes('...colorSchema,') ? Object.keys(colorSchema) : []),
        ...(source.includes('...commonSchema,') ? Object.keys(commonSchema) : []),
      ];
      for (const key of sharedKeys) {
        const ownDefinition = new RegExp(`^\\s+${key}: \\{(?!\\s*\\.\\.\\.(common|color)Schema\\.)`, 'm');
        expect(ownDefinition.test(source), `${file} defines its own "${key}"`).toBe(false);
      }
    }
  });

  test.each(LAYER_TYPES.map((t) => [t.type, t] as const))('%s carries every common parameter', (_, type) => {
    for (const [key, def] of Object.entries(commonSchema)) {
      expect(type.schema[key]?.kind, `${type.type}.${key}`).toBe(def.kind);
    }
  });

  test('layer type ids are unique', () => {
    const ids = LAYER_TYPES.map((t) => t.type);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
