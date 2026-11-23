import { describe, expect, test } from 'vitest';
import { analysisSchema } from '../audio/analysis';
import { layerTypes } from '../layers/registry';
import { sanitizeValue, type ParamSchema } from '../params/schema';
import { NEUTRAL_COLORS, type CoverColors } from '../render/coverColors';
import { backgroundSchema, effectsSchema } from '../render/schemas';
import { snapToLoop } from '../export/loop';
import { CANVAS_TEMPLATES } from './canvasTemplates';
import { sanitizeScene, snapshotScene } from './scene';

const SAMPLE: CoverColors = { primary: '#e0475b', secondary: '#4f8ae0', dark: '#140a0c', light: '#f5e6e8' };
const sections: Record<string, ParamSchema> = { background: backgroundSchema, effects: effectsSchema, audio: analysisSchema };

function expectValid(schema: ParamSchema, values: Readonly<Record<string, unknown>>, where: string) {
  for (const [key, value] of Object.entries(values)) {
    const def = schema[key];
    expect(def, `${where}: unknown key "${key}"`).toBeDefined();
    expect(sanitizeValue(def, value), `${where}.${key}`).toBe(value);
  }
}

describe('Canvas templates', () => {
  test.each(CANVAS_TEMPLATES.map((t) => [t.name, t] as const))('%s uses only valid values', (_, template) => {
    for (const colors of [SAMPLE, NEUTRAL_COLORS]) {
      const scene = template.scene(colors);
      for (const [section, schema] of Object.entries(sections)) {
        const values = scene[section as 'background' | 'effects' | 'audio'];
        if (values) expectValid(schema, values, `${template.name}.${section}`);
      }
      for (const layer of scene.layers) {
        const type = layerTypes.get(layer.type);
        expect(type, `${template.name}: unknown layer type ${layer.type}`).toBeDefined();
        if (type && layer.params) expectValid(type.schema, layer.params, `${template.name}.${layer.type}`);
      }
      expect(sanitizeScene(scene).layers).toHaveLength(scene.layers.length);
    }
  });

  test.each(CANVAS_TEMPLATES.map((t) => [t.name, t] as const))('%s shows the cover', (_, template) => {
    const scene = sanitizeScene(template.scene(SAMPLE));
    const usesCover = scene.layers.some((layer) => layer.type === 'image') || scene.background.mode === 'image';
    expect(usesCover).toBe(true);
  });

  test.each(CANVAS_TEMPLATES.map((t) => [t.name, t] as const))('%s stays calm: no hard beat effects', (_, template) => {
    // A Canvas loops beside the song without staying in sync, so hard beat hits look wrong.
    const { effects } = sanitizeScene(template.scene(SAMPLE));
    for (const key of ['flash', 'shake', 'glitch', 'beatZoom', 'beatSplit'] as const) expect(effects[key], key).toBe(0);
  });

  test.each(CANVAS_TEMPLATES.map((t) => [t.name, t] as const))('%s already loops in 8 s without changed rotations', (_, template) => {
    const scene = sanitizeScene(template.scene(SAMPLE));
    const snapped = snapshotScene(scene);
    snapToLoop(snapped, 8);
    expect(snapped.effects).toEqual(scene.effects);
    scene.layers.forEach((layer, i) => expect(snapped.layers[i].params, layer.type).toEqual(layer.params));
  });

  test('names are unique', () => {
    expect(new Set(CANVAS_TEMPLATES.map((t) => t.name)).size).toBe(CANVAS_TEMPLATES.length);
  });
});
