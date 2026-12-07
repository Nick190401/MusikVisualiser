import { effectsSchema, POST_EFFECT_KEYS, type PostEffectKey } from '../render/schemas';
import type { IconName } from './dom';

export const LAYER_CATEGORIES = ['Spektrum', 'Formen & 3D', 'Atmosphäre', 'Inhalte'] as const;

export interface LayerEntry {
  readonly icon: IconName;
  readonly category: (typeof LAYER_CATEGORIES)[number];
  readonly description: string;
}

/** Presentation data for the "add layer" picker and the layer list. */
export const LAYER_CATALOG: Readonly<Record<string, LayerEntry>> = {
  bars: { icon: 'bars', category: 'Spektrum', description: 'Klassische Frequenzbalken – unten, oben oder mittig.' },
  radial: { icon: 'radial', category: 'Spektrum', description: 'Das Spektrum im Kreis, als Balken, Linie oder Fläche.' },
  waveform: { icon: 'waveform', category: 'Spektrum', description: 'Die Schwingung selbst, wie auf einem Oszilloskop.' },
  landscape: { icon: 'landscape', category: 'Spektrum', description: 'Der Verlauf als Kammlinien oder 3D-Gitterlandschaft.' },
  geometry: { icon: 'geometry', category: 'Formen & 3D', description: 'Vielecke, Sterne und Blüten in Kreisen, Spiralen und Tunneln.' },
  solid: { icon: 'solid', category: 'Formen & 3D', description: 'Drehende Drahtgitter-Körper bis zum 4D-Hyperwürfel.' },
  curves: { icon: 'curves', category: 'Formen & 3D', description: 'Lissajous, Spirograph und weitere mathematische Kurven.' },
  rings: { icon: 'rings', category: 'Formen & 3D', description: 'Ringe, die bei jedem Beat nach außen laufen.' },
  particles: { icon: 'particles', category: 'Atmosphäre', description: 'Schwebende, aufsteigende oder fliegende Teilchen.' },
  text: { icon: 'text', category: 'Inhalte', description: 'Songtitel oder eigener Text.' },
  lyrics: { icon: 'lyrics', category: 'Inhalte', description: 'Songtext, der an der richtigen Stelle mitläuft – automatisch erkannt.' },
  image: { icon: 'image', category: 'Inhalte', description: 'Cover oder Logo, rund ausgeschnitten und pulsierend.' },
};

export interface Palette {
  readonly name: string;
  readonly colors: readonly [string, string];
}

/** Two-colour combinations offered as one-click starting points. */
export const PALETTES: readonly Palette[] = [
  { name: 'Neon', colors: ['#22d3ee', '#f472b6'] },
  { name: 'Sonnenuntergang', colors: ['#fbbf24', '#e11d48'] },
  { name: 'Ozean', colors: ['#38bdf8', '#2dd4bf'] },
  { name: 'Glut', colors: ['#fde047', '#ef4444'] },
  { name: 'Wald', colors: ['#a3e635', '#15803d'] },
  { name: 'Lavendel', colors: ['#c4b5fd', '#f9a8d4'] },
  { name: 'Eis', colors: ['#f0f9ff', '#7dd3fc'] },
  { name: 'Gold', colors: ['#fef3c7', '#d97706'] },
  { name: 'Mono', colors: ['#fafafa', '#737373'] },
];

/** Pairs for the animated backgrounds: a glowing colour over a dark base. */
export const BACKGROUND_PALETTES: readonly Palette[] = [
  { name: 'Violett', colors: ['#7c3aed', '#04020a'] },
  { name: 'Nordlicht', colors: ['#34d399', '#020617'] },
  { name: 'Ozean', colors: ['#0ea5e9', '#020b14'] },
  { name: 'Magenta', colors: ['#db2777', '#0a0310'] },
  { name: 'Glut', colors: ['#f97316', '#0c0402'] },
  { name: 'Gold', colors: ['#eab308', '#0a0702'] },
  { name: 'Eis', colors: ['#bae6fd', '#050a12'] },
  { name: 'Graphit', colors: ['#64748b', '#030405'] },
];

export interface FilterLook {
  readonly name: string;
  /** Filter values that differ from the defaults; every other filter is reset. */
  readonly values: Readonly<Partial<Record<PostEffectKey, number>>>;
}

/** One-click combinations of the filter pass. */
export const FILTER_LOOKS: readonly FilterLook[] = [
  { name: 'Neutral', values: {} },
  { name: 'Film', values: { grain: 0.35, contrast: 1.1, saturation: 0.85, chroma: 0.15 } },
  { name: 'Retro-TV', values: { scanlines: 0.6, curvature: 0.5, chroma: 0.35, grain: 0.2, saturation: 1.15 } },
  { name: 'Schwarzweiß', values: { saturation: 0, contrast: 1.25, grain: 0.25 } },
  { name: 'Traum', values: { hueDrift: 20, saturation: 1.3, brightness: 0.04, ripple: 0.25 } },
  { name: 'Poster', values: { posterize: 4, saturation: 1.4, contrast: 1.15 } },
  { name: '8-Bit', values: { pixelate: 6, posterize: 5, saturation: 1.2 } },
  { name: 'Glitch', values: { beatSplit: 0.6, glitch: 0.6, chroma: 0.2, scanlines: 0.25 } },
];

/** Every filter value for `look`: its own values, defaults for the rest. */
export function lookValues(look: FilterLook): Record<PostEffectKey, number> {
  const values = {} as Record<PostEffectKey, number>;
  for (const key of POST_EFFECT_KEYS) values[key] = look.values[key] ?? effectsSchema[key].default;
  return values;
}
