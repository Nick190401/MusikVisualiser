import { describe, expect, test } from 'vitest';
import { defaultParams, sanitizeParams } from '../../params/schema';
import { migrateSettings, settingsSchema } from '../../export/settings';
import { activeQuality, GOALS, goalInfo, nextLabel, nextStep, QUALITY_PRESETS, STEPS, stepLabel } from './goals';

describe('goals and steps', () => {
  test('every goal the settings allow is described, with a valid format', () => {
    expect(GOALS.map((goal) => goal.id)).toEqual(settingsSchema.goal.options.map((option) => option.value));
    const formats = settingsSchema.aspect.options.map((option) => option.value);
    for (const goal of GOALS) expect(formats).toContain(goal.aspect);
    expect(goalInfo('canvas').aspect).toBe('9:16');
  });

  test('steps lead on to the last one', () => {
    expect(STEPS).toEqual(['start', 'look', 'adjust', 'finish']);
    expect(nextStep('start')).toBe('look');
    expect(nextStep('finish')).toBeNull();
    expect(nextLabel('adjust', 'live')).toBe('Weiter: Live starten');
    expect(nextLabel('adjust', 'video')).toBe('Weiter: Export');
    expect(nextLabel('finish', 'video')).toBeNull();
    expect(stepLabel('finish', 'live')).toBe('Live');
  });

  test('stored settings from before the steps keep what the user was making', () => {
    const load = (old: Record<string, unknown>) => sanitizeParams(settingsSchema, migrateSettings(old));
    expect(load({ aspect: '16:9', tab: 'canvas', detail: 'all' })).toMatchObject({ goal: 'canvas', tab: defaultParams(settingsSchema).tab, detail: 'all', advanced: false });
    expect(load({ aspect: 'fill' }).goal).toBe('live');
    expect(load({ aspect: '16:9', panel: false }).panel).toBe(true);
    expect(load({ goal: 'video', panel: false }).panel).toBe(false);
    expect(load({ aspect: '4:5' }).goal).toBe('clip');
    expect(load({ aspect: '21:9' }).goal).toBe('video');
    expect(load({ goal: 'live', aspect: '16:9' }).goal).toBe('live');
    expect(migrateSettings(null)).toBeNull();
  });
});

describe('export choices', () => {
  test('quality choices are valid settings, the defaults are the recommended one', () => {
    const defaults = defaultParams(settingsSchema);
    expect(activeQuality(defaults)?.id).toBe('standard');
    for (const preset of QUALITY_PRESETS) {
      const settings = sanitizeParams(settingsSchema, { ...defaults, resolution: preset.resolution, quality: preset.quality, fps: preset.fps });
      expect(activeQuality(settings)?.id).toBe(preset.id);
    }
    expect(activeQuality({ ...defaults, fps: '25' })).toBeNull();
  });
});
