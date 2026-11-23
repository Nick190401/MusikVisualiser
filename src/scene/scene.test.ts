import { describe, expect, test } from 'vitest';
import { analysisSchema } from '../audio/analysis';
import { layerTypes } from '../layers/registry';
import { sanitizeValue, type ParamSchema } from '../params/schema';
import { backgroundSchema, effectsSchema } from '../render/schemas';
import { BUILT_IN_PRESETS } from './presets';
import { MAX_LAYERS, cloneScene, sanitizeScene, serializeScene, snapshotScene } from './scene';

describe('sanitizeScene', () => {
  test('turns garbage into a valid empty scene', () => {
    for (const raw of [null, 3, 'x', [], { layers: 'nope' }, { layers: [null, 5, 'bars'] }]) {
      const scene = sanitizeScene(raw);
      expect(scene.layers).toEqual([]);
      expect(Object.keys(scene.background).sort()).toEqual(Object.keys(backgroundSchema).sort());
    }
  });

  test('drops unknown layer types, including prototype names', () => {
    const scene = sanitizeScene({
      layers: [{ type: 'bars' }, { type: 'nope' }, { type: '__proto__' }, { type: 'constructor' }, { type: 'toString' }],
    });
    expect(scene.layers.map((l) => l.type)).toEqual(['bars']);
  });

  test('caps the number of layers', () => {
    const scene = sanitizeScene({ layers: Array.from({ length: 50 }, () => ({ type: 'particles' })) });
    expect(scene.layers).toHaveLength(MAX_LAYERS);
  });

  test('keeps the enabled flag only when it is a boolean', () => {
    const scene = sanitizeScene({ layers: [{ type: 'bars', enabled: false }, { type: 'bars', enabled: 'no' }] });
    expect(scene.layers.map((l) => l.enabled)).toEqual([false, true]);
  });

  test('ignores injected ids and gives every layer a fresh one', () => {
    const scene = sanitizeScene({ layers: [{ type: 'bars', id: 'evil' }, { type: 'bars', id: 'evil' }] });
    expect(scene.layers[0].id).not.toBe('evil');
    expect(scene.layers[0].id).not.toBe(scene.layers[1].id);
  });

  test('clamps imported shader and filter values', () => {
    const scene = sanitizeScene({
      background: { mode: 'nebula;', shaderGlow: 1e9, shaderColor1: 'url(x)', shaderSpeed: Number.NaN, shaderDetail: -3 },
      effects: { pixelate: -5, posterize: 99.7, glitch: '1', hueShift: 720, beatZoom: Number.POSITIVE_INFINITY },
    });
    expect(scene.background.mode).toBe('radial');
    expect(scene.background.shaderGlow).toBe(1.5);
    expect(scene.background.shaderColor1).toBe('#7c3aed');
    expect(scene.background.shaderSpeed).toBe(1);
    expect(scene.background.shaderDetail).toBe(0.5);
    expect(scene.effects.pixelate).toBe(1);
    expect(scene.effects.posterize).toBe(16);
    expect(scene.effects.glitch).toBe(0);
    expect(scene.effects.hueShift).toBe(360);
    expect(scene.effects.beatZoom).toBe(0);
  });

  test('round-trips through serialisation', () => {
    const scene = sanitizeScene({
      effects: { trails: 0.5 },
      layers: [{ type: 'radial', params: { bands: 99, style: 'line' } }, { type: 'text', params: { text: 'Hallo' } }],
    });
    const copy = cloneScene(scene);
    expect(serializeScene(copy)).toEqual(serializeScene(scene));
    expect(copy.layers[0].id).not.toBe(scene.layers[0].id);
  });

  test('snapshots keep ids but share no state', () => {
    const scene = sanitizeScene({ layers: [{ type: 'bars' }] });
    const snap = snapshotScene(scene);
    expect(snap.layers[0].id).toBe(scene.layers[0].id);
    snap.layers[0].params.bands = 8;
    snap.effects.trails = 0.5;
    expect(scene.layers[0].params.bands).toBe(64);
    expect(scene.effects.trails).toBe(0);
  });
});

describe('built-in presets', () => {
  const sections: Record<string, ParamSchema> = {
    background: backgroundSchema,
    effects: effectsSchema,
    audio: analysisSchema,
  };

  function expectValid(schema: ParamSchema, values: Readonly<Record<string, unknown>>, where: string) {
    for (const [key, value] of Object.entries(values)) {
      const def = schema[key];
      expect(def, `${where}: unknown key "${key}"`).toBeDefined();
      expect(sanitizeValue(def, value), `${where}.${key}`).toBe(value);
    }
  }

  test.each(BUILT_IN_PRESETS.map((p) => [p.name, p] as const))('%s uses only valid values', (_, preset) => {
    for (const [section, schema] of Object.entries(sections)) {
      const values = preset.scene[section as 'background' | 'effects' | 'audio'];
      if (values) expectValid(schema, values, `${preset.name}.${section}`);
    }
    expect(preset.scene.layers.length).toBeGreaterThan(0);
    for (const layer of preset.scene.layers) {
      const type = layerTypes.get(layer.type);
      expect(type, `${preset.name}: unknown layer type ${layer.type}`).toBeDefined();
      if (type && layer.params) expectValid(type.schema, layer.params, `${preset.name}.${layer.type}`);
    }
    expect(sanitizeScene(preset.scene).layers).toHaveLength(preset.scene.layers.length);
  });

  test('names are unique', () => {
    const names = BUILT_IN_PRESETS.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
