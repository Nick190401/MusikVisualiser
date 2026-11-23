import { UserFacingError } from '../errors';
import { isPlainObject } from '../params/schema';
import { SCENE_VERSION, own, sanitizeScene, serializeScene, type Scene } from './scene';

// Everything read back from localStorage or files is untrusted and re-sanitized.
const KEY_SCENE = 'musik-visualiser.scene';
const KEY_PRESETS = 'musik-visualiser.presets';
const KEY_SETTINGS = 'musik-visualiser.settings';
export const PRESET_FORMAT = 'musik-visualiser-preset';
export const MAX_PRESETS = 100;
export const MAX_PRESET_NAME = 60;
export const MAX_PRESET_FILE_BYTES = 256 * 1024;

export interface UserPreset {
  readonly name: string;
  readonly scene: Scene;
}

export interface ImportedPreset {
  readonly preset: UserPreset;
  /** Layers dropped because their type is unknown or the layer limit was reached. */
  readonly droppedLayers: number;
}

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? undefined : JSON.parse(raw);
  } catch {
    return undefined;
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/g;

export function sanitizePresetName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const name = raw.replace(CONTROL_CHARS, '').trim().slice(0, MAX_PRESET_NAME).trim();
  return name === '' ? null : name;
}

export function loadStoredScene(): Scene | null {
  const raw = read(KEY_SCENE);
  return raw === undefined ? null : sanitizeScene(raw);
}

export function storeScene(scene: Scene): boolean {
  return write(KEY_SCENE, serializeScene(scene));
}

export function loadUserPresets(): UserPreset[] {
  const raw = read(KEY_PRESETS);
  if (!Array.isArray(raw)) return [];
  const presets: UserPreset[] = [];
  for (const item of raw.slice(0, MAX_PRESETS)) {
    if (!isPlainObject(item)) continue;
    const name = sanitizePresetName(own(item, 'name'));
    if (name) presets.push({ name, scene: sanitizeScene(own(item, 'scene')) });
  }
  return presets;
}

export function storeUserPresets(presets: readonly UserPreset[]): boolean {
  return write(
    KEY_PRESETS,
    presets.slice(0, MAX_PRESETS).map((p) => ({ name: p.name, scene: serializeScene(p.scene) })),
  );
}

export function loadSettings(): unknown {
  return read(KEY_SETTINGS);
}

export function storeSettings(values: object): boolean {
  return write(KEY_SETTINGS, values);
}

export function presetFileContent(name: string, scene: Scene): string {
  return JSON.stringify({ format: PRESET_FORMAT, version: SCENE_VERSION, name, scene: serializeScene(scene) }, null, 2);
}

export function parsePresetText(text: string): ImportedPreset {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new UserFacingError('Die Datei enthält kein gültiges JSON.');
  }
  if (!isPlainObject(data) || own(data, 'format') !== PRESET_FORMAT) {
    throw new UserFacingError('Die Datei ist kein Preset dieses Visualizers.');
  }
  const version = own(data, 'version');
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new UserFacingError('Die Preset-Datei hat keine gültige Versionsangabe.');
  }
  if (version > SCENE_VERSION) {
    throw new UserFacingError('Das Preset stammt aus einer neueren Version des Visualizers.');
  }
  const rawScene = own(data, 'scene');
  const scene = sanitizeScene(rawScene);
  const rawLayers = isPlainObject(rawScene) ? own(rawScene, 'layers') : undefined;
  const droppedLayers = Array.isArray(rawLayers) ? Math.max(0, rawLayers.length - scene.layers.length) : 0;
  const name = sanitizePresetName(own(data, 'name')) ?? 'Importiertes Preset';
  return { preset: { name, scene }, droppedLayers };
}

export async function readPresetFile(file: File): Promise<ImportedPreset> {
  if (file.size > MAX_PRESET_FILE_BYTES) {
    throw new UserFacingError('Die Datei ist zu groß für ein Preset (höchstens 256 KB).');
  }
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new UserFacingError('Die Datei konnte nicht gelesen werden.');
  }
  return parsePresetText(text);
}
