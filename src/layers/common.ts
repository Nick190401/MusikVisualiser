import { defineSchema, type ParamValues } from '../params/schema';

const BLEND_OPTIONS = [
  { value: 'source-over', label: 'Normal' },
  { value: 'lighter', label: 'Leuchtend (addieren)' },
  { value: 'screen', label: 'Aufhellen (Screen)' },
  { value: 'overlay', label: 'Überlagern' },
  { value: 'multiply', label: 'Multiplizieren' },
  { value: 'difference', label: 'Differenz' },
] as const satisfies readonly { value: GlobalCompositeOperation; label: string }[];

export const colorSchema = defineSchema({
  colorMode: {
    essential: true,
    kind: 'select',
    label: 'Farbmodus',
    group: 'Farbe',
    options: [
      { value: 'solid', label: 'Einfarbig' },
      { value: 'gradient', label: 'Verlauf' },
      { value: 'rainbow', label: 'Regenbogen' },
    ],
    default: 'gradient',
  },
  color1: { kind: 'color', label: 'Farbe 1', group: 'Farbe', default: '#38bdf8', essential: true },
  color2: {
    essential: true,
    kind: 'color',
    label: 'Farbe 2',
    group: 'Farbe',
    default: '#f472b6',
    showIf: { key: 'colorMode', values: ['gradient'] },
  },
  hueSpeed: {
    kind: 'number',
    label: 'Farbrotation',
    group: 'Farbe',
    min: -180,
    max: 180,
    step: 1,
    default: 0,
    unit: '°/s',
  },
});

export const commonSchema = defineSchema({
  opacity: {
    essential: true,
    kind: 'number',
    label: 'Deckkraft',
    group: 'Darstellung',
    min: 0,
    max: 1,
    step: 0.01,
    default: 1,
    fixed: true,
  },
  blend: {
    kind: 'select',
    label: 'Mischmodus',
    group: 'Darstellung',
    options: BLEND_OPTIONS,
    default: 'source-over',
    fixed: true,
  },
  beatScale: {
    kind: 'number',
    label: 'Beat-Puls',
    group: 'Darstellung',
    min: 0,
    max: 0.5,
    step: 0.01,
    default: 0,
    hint: 'Vergrößert die Ebene kurz bei jedem Beat.',
  },
  bassScale: {
    kind: 'number',
    label: 'Bass-Größe',
    group: 'Darstellung',
    min: 0,
    max: 1,
    step: 0.01,
    default: 0,
    hint: 'Vergrößert die Ebene fließend mit dem Bass.',
  },
  overlay: {
    kind: 'boolean',
    label: 'Über allen Effekten',
    group: 'Darstellung',
    default: false,
    fixed: true,
    hint: 'Nicht gespiegelt, ohne Spuren, Glühen und Filter – gut für Titel und Logos.',
  },
  x: {
    essential: true,
    kind: 'number',
    label: 'Position X',
    group: 'Position',
    min: -50,
    max: 50,
    step: 0.5,
    default: 0,
    unit: '%',
    fixed: true,
  },
  y: {
    essential: true,
    kind: 'number',
    label: 'Position Y',
    group: 'Position',
    min: -50,
    max: 50,
    step: 0.5,
    default: 0,
    unit: '%',
    fixed: true,
  },
  scale: {
    essential: true,
    kind: 'number',
    label: 'Größe',
    group: 'Position',
    min: 0.1,
    max: 3,
    step: 0.01,
    default: 1,
    fixed: true,
  },
  rotation: {
    kind: 'number',
    label: 'Drehung',
    group: 'Position',
    min: -180,
    max: 180,
    step: 1,
    default: 0,
    unit: '°',
    fixed: true,
  },
  // Motion keys are prefixed: layer schemas spread commonSchema last, so a shared key with
  // the same name as a layer's own (e.g. "spin") would silently replace it.
  motionSpin: {
    kind: 'number',
    label: 'Eigendrehung',
    group: 'Animation',
    min: -360,
    max: 360,
    step: 1,
    default: 0,
    unit: '°/s',
    fixed: true,
  },
  motionOrbit: {
    kind: 'number',
    label: 'Kreisbahn',
    group: 'Animation',
    min: 0,
    max: 50,
    step: 0.5,
    default: 0,
    unit: '%',
    fixed: true,
    hint: 'Lässt die Ebene um die Bildmitte kreisen.',
  },
  motionOrbitSpeed: {
    kind: 'number',
    label: 'Bahn-Tempo',
    group: 'Animation',
    min: -360,
    max: 360,
    step: 1,
    default: 45,
    unit: '°/s',
    fixed: true,
  },
  motionSway: {
    kind: 'number',
    label: 'Schweben',
    group: 'Animation',
    min: 0,
    max: 25,
    step: 0.5,
    default: 0,
    unit: '%',
    fixed: true,
    hint: 'Sanftes, unregelmäßiges Treiben.',
  },
  motionSwaySpeed: {
    kind: 'number',
    label: 'Schwebe-Tempo',
    group: 'Animation',
    min: 0.05,
    max: 4,
    step: 0.05,
    default: 0.5,
    fixed: true,
  },
});

export type ColorValues = ParamValues<typeof colorSchema>;
export type CommonValues = ParamValues<typeof commonSchema>;

/** Orders a user-chosen frequency range and keeps it at least a third of an octave wide. */
export function frequencyRange(a: number, b: number): [number, number] {
  const lo = Math.min(a, b);
  return [lo, Math.max(a, b, lo * 1.25)];
}

export function frequencySchema(fMin: number, fMax: number) {
  return defineSchema({
    fMin: {
      kind: 'number',
      label: 'Von',
      group: 'Frequenzbereich',
      min: 20,
      max: 2000,
      step: 1,
      default: fMin,
      unit: 'Hz',
      scale: 'log',
      fixed: true,
    },
    fMax: {
      kind: 'number',
      label: 'Bis',
      group: 'Frequenzbereich',
      min: 200,
      max: 20000,
      step: 10,
      default: fMax,
      unit: 'Hz',
      scale: 'log',
      fixed: true,
    },
  });
}

/** Closed curve through the points, smoothed with quadratic segments between midpoints. */
export function smoothClosedPath(xs: Float32Array, ys: Float32Array, n: number, path = new Path2D()): Path2D {
  const mx = (i: number) => (xs[i] + xs[(i + 1) % n]) / 2;
  const my = (i: number) => (ys[i] + ys[(i + 1) % n]) / 2;
  path.moveTo(mx(n - 1), my(n - 1));
  for (let i = 0; i < n; i++) path.quadraticCurveTo(xs[i], ys[i], mx(i), my(i));
  path.closePath();
  return path;
}
