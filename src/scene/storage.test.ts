import { describe, expect, test } from 'vitest';
import { UserFacingError } from '../errors';
import { MAX_LAYERS, sanitizeScene, serializeScene } from './scene';
import { MAX_PRESET_NAME, PRESET_FORMAT, parsePresetText, presetFileContent, sanitizePresetName } from './storage';

const valid = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({ format: PRESET_FORMAT, version: 1, name: 'Mein Look', scene: { layers: [{ type: 'bars' }] }, ...extra });

describe('parsePresetText', () => {
  test('round-trips an exported preset', () => {
    const scene = sanitizeScene({ effects: { bloom: 1.5 }, layers: [{ type: 'waveform', params: { style: 'circle' } }] });
    const { preset, droppedLayers } = parsePresetText(presetFileContent('Test', scene));
    expect(preset.name).toBe('Test');
    expect(droppedLayers).toBe(0);
    expect(serializeScene(preset.scene)).toEqual(serializeScene(scene));
  });

  test.each([
    ['not JSON', '{nope'],
    ['an array', '[]'],
    ['the wrong format', valid({ format: 'something-else' })],
    ['no version', valid({ version: undefined })],
    ['a fractional version', valid({ version: 1.5 })],
    ['a newer version', valid({ version: 99 })],
  ])('rejects %s with a readable error', (_, text) => {
    expect(() => parsePresetText(text)).toThrow(UserFacingError);
  });

  test('reports dropped layers and caps their number', () => {
    const layers = [{ type: 'bars' }, { type: 'unknown' }, ...Array.from({ length: 20 }, () => ({ type: 'rings' }))];
    const { preset, droppedLayers } = parsePresetText(valid({ scene: { layers } }));
    expect(preset.scene.layers).toHaveLength(MAX_LAYERS);
    expect(droppedLayers).toBe(layers.length - MAX_LAYERS);
  });

  test('falls back to a default name', () => {
    expect(parsePresetText(valid({ name: 42 })).preset.name).toBe('Importiertes Preset');
    expect(parsePresetText(valid({ name: '   ' })).preset.name).toBe('Importiertes Preset');
  });
});

describe('sanitizePresetName', () => {
  test('strips control characters, trims and limits the length', () => {
    expect(sanitizePresetName('  A\u0000B\nC  ')).toBe('ABC');
    expect(sanitizePresetName('x'.repeat(500))).toHaveLength(MAX_PRESET_NAME);
    expect(sanitizePresetName('<img src=x onerror=alert(1)>')).toBe('<img src=x onerror=alert(1)>');
    expect(sanitizePresetName(null)).toBeNull();
  });
});
