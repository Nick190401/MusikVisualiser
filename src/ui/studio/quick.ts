// The simple controls of step ③, each written onto the existing scene values, so the full
// editors under "Erweitert" keep showing (and changing) exactly the same scene.
import { layerTypes } from '../../layers/registry';
import { mix, parseHex, rgbToHsl, toHex } from '../../params/color';
import type { CoverColors } from '../../render/coverColors';
import { POST_EFFECT_KEYS, type BackgroundSettings } from '../../render/schemas';
import { MAX_LAYERS, createLayer, type LayerConfig, type Scene } from '../../scene/scene';
import { FILTER_LOOKS, lookValues, type FilterLook } from '../catalog';

export interface ColorSet {
  readonly name: string;
  /** Same shape as the colours read from a cover, so a picture can be one of the choices. */
  readonly colors: CoverColors;
}

export const COLOR_SETS: readonly ColorSet[] = [
  { name: 'Neon', colors: { primary: '#22d3ee', secondary: '#f472b6', dark: '#070b14', light: '#e6f9ff' } },
  { name: 'Sonnenuntergang', colors: { primary: '#fbbf24', secondary: '#e11d48', dark: '#14070b', light: '#fff1d6' } },
  { name: 'Ozean', colors: { primary: '#38bdf8', secondary: '#2dd4bf', dark: '#03111a', light: '#e0f6ff' } },
  { name: 'Glut', colors: { primary: '#fde047', secondary: '#ef4444', dark: '#140604', light: '#fff6d0' } },
  { name: 'Wald', colors: { primary: '#a3e635', secondary: '#15803d', dark: '#050e07', light: '#f0fbd9' } },
  { name: 'Lavendel', colors: { primary: '#c4b5fd', secondary: '#f9a8d4', dark: '#0d0916', light: '#f6f0ff' } },
  { name: 'Eis', colors: { primary: '#7dd3fc', secondary: '#e0f2fe', dark: '#050b13', light: '#f8fcff' } },
  { name: 'Gold', colors: { primary: '#f59e0b', secondary: '#fef3c7', dark: '#0e0903', light: '#fff8e6' } },
  { name: 'Mono', colors: { primary: '#fafafa', secondary: '#737373', dark: '#060606', light: '#ffffff' } },
];

const mixHex = (a: string, b: string, t: number) => toHex(mix(parseHex(a), parseHex(b), t));
const isPale = (hex: string) => rgbToHsl(parseHex(hex))[2] >= 0.8;

/** Whether the layer type has a colour value under this name (some use `fill` for a switch). */
function hasColor(type: string, key: string): boolean {
  const schema = layerTypes.get(type)?.schema;
  return schema !== undefined && Object.hasOwn(schema, key) && schema[key].kind === 'color';
}

/** Layers that carry words or a picture; colours must keep them readable. */
const WORD_LAYERS = new Set(['text', 'lyrics']);

/** The colour a graphic layer gets: pale single-colour layers (dust, sparks) stay pale. */
function graphicColor1(layer: LayerConfig, colors: CoverColors): string {
  return layer.params.colorMode === 'solid' && typeof layer.params.color1 === 'string' && isPale(layer.params.color1) ? colors.light : colors.primary;
}

/** Colours the whole scene: graphics, background, animated background and text. */
export function applyColors(scene: Scene, colors: CoverColors): void {
  const bg = scene.background;
  bg.color1 = colors.dark;
  bg.color2 = mixHex(colors.dark, '#000000', 0.6);
  bg.shaderColor1 = colors.primary;
  bg.shaderColor2 = colors.dark;
  bg.pulseColor = mixHex(colors.primary, colors.dark, 0.7);
  for (const layer of scene.layers) {
    const { params, type } = layer;
    if (type === 'text') {
      params.color1 = colors.light;
      if (hasColor(type, 'color2')) params.color2 = colors.primary;
    } else if (type === 'lyrics') {
      params.color1 = colors.light;
      params.color2 = mixHex(colors.light, colors.dark, 0.5);
    } else if (type === 'image') {
      if (hasColor(type, 'borderColor')) params.borderColor = colors.light;
    } else {
      // A rainbow would hide the chosen colours.
      if (params.colorMode === 'rainbow') {
        params.colorMode = 'gradient';
        params.hueSpeed = 0;
      }
      if (hasColor(type, 'color1')) params.color1 = graphicColor1(layer, colors);
      if (hasColor(type, 'color2')) params.color2 = colors.secondary;
      if (hasColor(type, 'fill')) params.fill = colors.dark;
    }
  }
}

/** Whether the scene shows these colours (as applyColors leaves them). */
export function showsColors(scene: Scene, colors: CoverColors): boolean {
  const bg = scene.background;
  if (bg.shaderColor1 !== colors.primary || bg.shaderColor2 !== colors.dark || bg.color1 !== colors.dark) return false;
  return scene.layers.every(
    (layer) =>
      WORD_LAYERS.has(layer.type) ||
      layer.type === 'image' ||
      !hasColor(layer.type, 'color1') ||
      layer.params.color1 === colors.primary ||
      layer.params.color1 === colors.light,
  );
}

export interface BackgroundStyle {
  readonly id: string;
  readonly name: string;
  readonly mode: BackgroundSettings['mode'];
  /** Further modes that count as this style. */
  readonly alike?: readonly BackgroundSettings['mode'][];
}

export const BACKGROUND_STYLES: readonly BackgroundStyle[] = [
  { id: 'dark', name: 'Dunkel', mode: 'solid' },
  { id: 'gradient', name: 'Verlauf', mode: 'radial', alike: ['linear'] },
  { id: 'nebula', name: 'Nebel', mode: 'nebula' },
  { id: 'aurora', name: 'Polarlicht', mode: 'aurora' },
  { id: 'plasma', name: 'Plasma', mode: 'plasma' },
  { id: 'waves', name: 'Wellen', mode: 'waves' },
  { id: 'image', name: 'Eigenes Bild', mode: 'image' },
];

export function backgroundStyle(scene: Scene): BackgroundStyle {
  const mode = scene.background.mode;
  return BACKGROUND_STYLES.find((style) => style.mode === mode || style.alike?.includes(mode)) ?? BACKGROUND_STYLES[0];
}

export function applyStyle(scene: Scene, look: FilterLook): void {
  Object.assign(scene.effects, lookValues(look));
}

/** The filter look the scene shows, if it shows one exactly. */
export function activeStyle(scene: Scene): FilterLook | null {
  return (
    FILTER_LOOKS.find((look) => {
      const values = lookValues(look);
      return POST_EFFECT_KEYS.every((key) => scene.effects[key] === values[key]);
    }) ?? null
  );
}

/** How strongly the picture reacts: louder analysis and an easier beat as it gets wilder. */
export const REACTIONS = [
  { name: 'Ruhig', gain: -6, beatThreshold: 2 },
  { name: 'Sanft', gain: -3, beatThreshold: 1.7 },
  { name: 'Normal', gain: 0, beatThreshold: 1.4 },
  { name: 'Stark', gain: 3, beatThreshold: 1.15 },
  { name: 'Wild', gain: 6, beatThreshold: 0.9 },
] as const;

export function setReaction(scene: Scene, level: number): void {
  const reaction = REACTIONS[Math.max(0, Math.min(REACTIONS.length - 1, Math.round(level)))];
  scene.audio.gain = reaction.gain;
  scene.audio.beatThreshold = reaction.beatThreshold;
}

/** The level the scene's analysis is at, or the nearest one after changes under "Erweitert". */
export function reactionLevel(scene: Scene): number {
  const { gain, beatThreshold } = scene.audio;
  let best = 0;
  let distance = Number.POSITIVE_INFINITY;
  REACTIONS.forEach((reaction, index) => {
    const d = Math.abs(reaction.gain - gain) / 3 + Math.abs(reaction.beatThreshold - beatThreshold) / 0.3;
    if (d < distance) {
      distance = d;
      best = index;
    }
  });
  return best;
}

/** Layers the simple view switches on and off. */
export type ExtraLayer = 'text' | 'lyrics' | 'image';
export const EXTRA_LAYERS: readonly ExtraLayer[] = ['text', 'lyrics', 'image'];

const EXTRA_DEFAULTS: Readonly<Record<ExtraLayer, Record<string, string | number | boolean>>> = {
  // A title stays clear of trails, mirroring and glow.
  text: { overlay: true },
  lyrics: {},
  image: {},
};
// Title and lyrics both sit low by default; with lyrics shown, the title moves up.
const TITLE_TOP = 38;

export function hasLayer(scene: Scene, type: ExtraLayer): boolean {
  return scene.layers.some((layer) => layer.type === type && layer.enabled);
}

function keepTitleClear(scene: Scene): void {
  if (!hasLayer(scene, 'lyrics')) return;
  for (const layer of scene.layers) {
    if (layer.type === 'text' && layer.enabled && typeof layer.params.y === 'number' && layer.params.y < 0) layer.params.y = TITLE_TOP;
  }
}

/**
 * Shows the layer (an existing hidden one, else a new one in front) or hides every layer of
 * that type, keeping its settings; false if a new layer would exceed the limit.
 */
export function setLayer(scene: Scene, type: ExtraLayer, on: boolean): boolean {
  const existing = scene.layers.filter((layer) => layer.type === type);
  if (!on) {
    for (const layer of existing) layer.enabled = false;
    return true;
  }
  if (existing.length > 0) {
    existing[0].enabled = true;
  } else {
    if (scene.layers.length >= MAX_LAYERS) return false;
    const layer = createLayer(type, EXTRA_DEFAULTS[type]);
    if (!layer) return false;
    scene.layers.push(layer);
  }
  keepTitleClear(scene);
  return true;
}

/**
 * A new look keeps the title, lyrics and picture that were switched on: they are about the
 * song, not about the look. Returns the layers carried over (to put their pictures back).
 */
export function carryContent(previous: Scene, next: Scene): { from: LayerConfig; to: LayerConfig }[] {
  const carried: { from: LayerConfig; to: LayerConfig }[] = [];
  for (const type of EXTRA_LAYERS) {
    const from = previous.layers.find((layer) => layer.type === type && layer.enabled);
    if (!from || hasLayer(next, type) || next.layers.length >= MAX_LAYERS) continue;
    const to = createLayer(type, from.params);
    if (!to) continue;
    next.layers.push(to);
    carried.push({ from, to });
  }
  keepTitleClear(next);
  return carried;
}
