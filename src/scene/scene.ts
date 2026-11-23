import { analysisSchema, type AnalysisSettings } from '../audio/analysis';
import { layerTypes } from '../layers/registry';
import type { LayerParams } from '../layers/types';
import { isPlainObject, sanitizeParams } from '../params/schema';
import {
  backgroundSchema,
  effectsSchema,
  type BackgroundSettings,
  type EffectsSettings,
} from '../render/schemas';

export const SCENE_VERSION = 1;
export const MAX_LAYERS = 12;

export interface LayerConfig {
  readonly id: string;
  readonly type: string;
  enabled: boolean;
  params: LayerParams;
}

export interface Scene {
  background: BackgroundSettings;
  effects: EffectsSettings;
  audio: AnalysisSettings;
  layers: LayerConfig[];
}

let layerCounter = 0;

/** Runtime-only identity for UI selection and per-layer render state; never imported. */
export function newLayerId(): string {
  layerCounter += 1;
  return `layer-${layerCounter}`;
}

export function own(source: Record<string, unknown>, key: string): unknown {
  return Object.hasOwn(source, key) ? source[key] : undefined;
}

export function createLayer(type: string, params?: unknown): LayerConfig | null {
  const definition = layerTypes.get(type);
  if (!definition) return null;
  return { id: newLayerId(), type, enabled: true, params: sanitizeParams(definition.schema, params) };
}

/** Validates untrusted scene data (imports, localStorage). Unknown layer types are dropped. */
export function sanitizeScene(raw: unknown): Scene {
  const source = isPlainObject(raw) ? raw : {};
  const rawLayers = own(source, 'layers');
  const layers: LayerConfig[] = [];
  if (Array.isArray(rawLayers)) {
    for (const item of rawLayers) {
      if (layers.length >= MAX_LAYERS) break;
      if (!isPlainObject(item)) continue;
      const type = own(item, 'type');
      if (typeof type !== 'string') continue;
      const layer = createLayer(type, own(item, 'params'));
      if (!layer) continue;
      const enabled = own(item, 'enabled');
      layer.enabled = typeof enabled === 'boolean' ? enabled : true;
      layers.push(layer);
    }
  }
  return {
    background: sanitizeParams(backgroundSchema, own(source, 'background')),
    effects: sanitizeParams(effectsSchema, own(source, 'effects')),
    audio: sanitizeParams(analysisSchema, own(source, 'audio')),
    layers,
  };
}

/** Plain JSON form for storage and export, without runtime ids. */
export function serializeScene(scene: Scene) {
  return {
    version: SCENE_VERSION,
    background: { ...scene.background },
    effects: { ...scene.effects },
    audio: { ...scene.audio },
    layers: scene.layers.map((layer) => ({
      type: layer.type,
      enabled: layer.enabled,
      params: { ...layer.params },
    })),
  };
}

/** Independent copy with fresh layer ids (for presets and undo). */
export function cloneScene(scene: Scene): Scene {
  return sanitizeScene(serializeScene(scene));
}

/** Independent copy that keeps layer ids, so per-layer assets still match (for export). */
export function snapshotScene(scene: Scene): Scene {
  return {
    background: { ...scene.background },
    effects: { ...scene.effects },
    audio: { ...scene.audio },
    layers: scene.layers.map((layer) => ({ ...layer, params: { ...layer.params } })),
  };
}
