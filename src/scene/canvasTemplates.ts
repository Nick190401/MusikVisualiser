import type { CoverColors } from '../render/coverColors';
import type { PresetDefinition } from './presets';

type TemplateScene = PresetDefinition['scene'];

export interface CanvasTemplate {
  readonly name: string;
  readonly description: string;
  /** The look in the cover's colours; every image slot shows the cover. */
  scene(colors: CoverColors): TemplateScene;
}

/**
 * Vertical looks built around the cover. Spotify loops a Canvas beside the song without
 * following it, so nothing here reacts to music (the defaults of several reactions are not 0,
 * hence the explicit zeros): all motion comes from time alone. The sharp-edged cover only
 * moves by whole turns in 8 s, so the loop point shows no double image; soft motion
 * (particles, shaders, grain) is blended there. Main content sits in the middle, away from
 * edges that long phones crop.
 */
export const CANVAS_TEMPLATES: readonly CanvasTemplate[] = [
  {
    name: 'Cover im Licht',
    description: 'Das Cover schwebt vor seiner weichgezeichneten Fassung, umgeben von Staub und weichen Lichtpunkten.',
    scene: (c): TemplateScene => ({
      background: { mode: 'image', imageBlur: 32, imageDim: 0.5, imageZoom: 0, color1: c.dark },
      effects: { bloom: 0.45, bloomRadius: 24, vignette: 0.5, grain: 0.1 },
      layers: [
        {
          type: 'particles',
          params: { count: 20, size: 20, sizeVariance: 0.5, speed: 0.15, bassReact: 0, beatBoost: 0, color1: c.light, color2: c.primary, opacity: 0.12, blend: 'screen' },
        },
        {
          type: 'particles',
          params: { count: 140, size: 1.5, sizeVariance: 0.7, speed: 0.5, bassReact: 0, beatBoost: 0, color1: c.light, color2: c.primary, opacity: 0.55, blend: 'lighter' },
        },
        { type: 'image', params: { shape: 'rounded', corner: 3, size: 68, shadow: 0.75, bassPulse: 0, y: 4, motionOrbit: 1.5, motionOrbitSpeed: 45 } },
      ],
    }),
  },
  {
    name: 'Schallplatte',
    description: 'Das Cover als Etikett einer langsam drehenden Platte, von der ruhige Ringe nach außen laufen.',
    scene: (c): TemplateScene => ({
      background: { mode: 'image', imageBlur: 40, imageDim: 0.6, imageZoom: 0, color1: c.dark },
      effects: { bloom: 0.35, vignette: 0.55, grain: 0.1 },
      layers: [
        {
          type: 'rings',
          params: { trigger: 'interval', interval: 2, maxRings: 3, startRadius: 40, growth: 6, lifetime: 4, lineWidth: 2.5, color1: c.light, color2: c.primary, opacity: 0.5 },
        },
        { type: 'image', params: { shape: 'vinyl', size: 84, spin: 45, shadow: 0.8, bassPulse: 0 } },
        { type: 'particles', params: { count: 60, size: 1.5, speed: 0.4, bassReact: 0, beatBoost: 0, colorMode: 'solid', color1: c.light, opacity: 0.35 } },
      ],
    }),
  },
  {
    name: 'Polarlicht',
    description: 'Leuchtende Bänder in den Farben des Covers, das Cover rund und strahlend davor.',
    scene: (c): TemplateScene => ({
      background: { mode: 'aurora', shaderColor1: c.primary, shaderColor2: c.dark, shaderGlow: 0.95, shaderSpeed: 0.7, shaderReact: 0 },
      effects: { bloom: 0.5, vignette: 0.45 },
      layers: [
        { type: 'particles', params: { mode: 'rise', count: 160, size: 1.5, speed: 0.6, bassReact: 0, beatBoost: 0, colorMode: 'solid', color1: c.light, opacity: 0.5 } },
        { type: 'image', params: { shape: 'circle', size: 58, glow: 40, borderColor: c.secondary, shadow: 0.5, bassPulse: 0, y: 4 } },
      ],
    }),
  },
  {
    name: 'Kaleidoskop',
    description: 'Das Cover sechsfach gespiegelt und kreisend, in der Mitte das Original.',
    scene: (c): TemplateScene => ({
      background: { mode: 'nebula', shaderColor1: c.primary, shaderColor2: c.dark, shaderGlow: 0.6, shaderSpeed: 0.5, shaderDetail: 2, shaderReact: 0 },
      effects: { segments: 6, symmetryMirror: true, trails: 0.2, bloom: 0.45, vignette: 0.5 },
      layers: [
        // The kaleidoscope repeats the wedge right of and below the centre, so the copy sits there.
        { type: 'image', params: { shape: 'circle', size: 30, x: 16, y: -9, motionSpin: 45, opacity: 0.9, bassPulse: 0 } },
        { type: 'image', params: { shape: 'circle', size: 40, border: 2, borderColor: c.light, shadow: 0.6, bassPulse: 0, overlay: true } },
      ],
    }),
  },
  {
    name: 'Röhrenfernseher',
    description: 'Das Cover auf einem alten Bildschirm, darunter eine Oszilloskop-Figur, mit Zeilen, Wölbung und Farbsaum.',
    scene: (c): TemplateScene => ({
      background: { mode: 'solid', color1: c.dark },
      effects: { bloom: 0.6, vignette: 0.55, scanlines: 0.5, curvature: 0.35, chroma: 0.3, grain: 0.2 },
      layers: [
        {
          type: 'image',
          params: { shape: 'rounded', corner: 4, size: 64, glow: 30, border: 1.5, borderColor: c.primary, bassPulse: 0, y: 8, motionOrbit: 1, motionOrbitSpeed: 45 },
        },
        {
          type: 'curves',
          params: { curve: 'lissajous', freqA: 3, freqB: 2, size: 14, points: 900, lineWidth: 3, phaseSpeed: 45, pulse: 0, wiggle: 0, color1: c.primary, color2: c.secondary, y: -28 },
        },
      ],
    }),
  },
];
