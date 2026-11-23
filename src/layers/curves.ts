import { defineSchema } from '../params/schema';
import { Palette } from '../render/palette';
import { colorSchema, commonSchema } from './common';
import { defineLayer } from './types';

export interface CurveSpec {
  readonly curve: 'lissajous' | 'spirograph' | 'rose' | 'harmonograph';
  readonly freqA: number;
  readonly freqB: number;
  readonly ringTeeth: number;
  readonly wheelTeeth: number;
  readonly pen: number;
  readonly roseN: number;
  readonly roseD: number;
  readonly detune: number;
  readonly decay: number;
}

const TAU = 2 * Math.PI;
const int = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : lo);
const num = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/**
 * Writes `count` points of the curve as x, y pairs scaled to a radius of about 1.
 * `phase` (radians) animates the shape. Pure, so every parameter extreme can be tested.
 */
export function curvePoints(spec: CurveSpec, phase: number, count: number, out: Float32Array): void {
  const n = Math.max(2, Math.min(count, out.length >> 1));
  const ph = Number.isFinite(phase) ? phase : 0;
  switch (spec.curve) {
    case 'lissajous': {
      const a = int(spec.freqA, 1, 12);
      const b = int(spec.freqB, 1, 12);
      for (let i = 0; i < n; i++) {
        const t = (i / (n - 1)) * TAU;
        out[i * 2] = Math.sin(a * t + ph);
        out[i * 2 + 1] = Math.sin(b * t);
      }
      return;
    }
    case 'spirograph': {
      // Hypotrochoid: a pen inside a wheel rolling inside a ring; closes after `loops` turns.
      const ring = int(spec.ringTeeth, 2, 150);
      const wheel = int(spec.wheelTeeth, 1, ring - 1);
      const r = wheel / ring;
      const d = num(spec.pen, 0, 1.5) * r;
      const loops = wheel / gcd(ring, wheel);
      const k = (1 - r) / r;
      const norm = 1 - r + d || 1;
      for (let i = 0; i < n; i++) {
        const t = (i / (n - 1)) * TAU * loops;
        out[i * 2] = ((1 - r) * Math.cos(t) + d * Math.cos(k * t + ph)) / norm;
        out[i * 2 + 1] = ((1 - r) * Math.sin(t) - d * Math.sin(k * t + ph)) / norm;
      }
      return;
    }
    case 'rose': {
      // r = cos(kθ) with k = n/d; closes after π·d (n·d odd) or 2π·d.
      const p = int(spec.roseN, 1, 12);
      const q = int(spec.roseD, 1, 12);
      const g = gcd(p, q);
      const kn = p / g;
      const kd = q / g;
      const span = ((kn * kd) % 2 === 1 ? Math.PI : TAU) * kd;
      for (let i = 0; i < n; i++) {
        const t = (i / (n - 1)) * span;
        const radius = Math.cos((kn / kd) * t) * (0.85 + 0.15 * Math.cos(ph));
        out[i * 2] = radius * Math.cos(t);
        out[i * 2 + 1] = radius * Math.sin(t);
      }
      return;
    }
    case 'harmonograph': {
      // Two damped pendulums per axis with slightly detuned frequencies.
      const a = int(spec.freqA, 1, 12);
      const b = int(spec.freqB, 1, 12);
      const detune = num(spec.detune, 0, 0.05);
      const decay = num(spec.decay, 0, 0.05);
      const length = 60 * Math.PI;
      for (let i = 0; i < n; i++) {
        const t = (i / (n - 1)) * length;
        const damp = Math.exp(-decay * t);
        out[i * 2] = ((Math.sin(a * t + ph) + Math.sin((b + detune) * t)) * damp) / 2;
        out[i * 2 + 1] = ((Math.sin(b * t) + Math.sin((a - detune) * t + ph / 2)) * damp) / 2;
      }
      return;
    }
  }
}

const schema = defineSchema({
  curve: {
    essential: true,
    kind: 'select',
    label: 'Kurve',
    group: 'Kurve',
    options: [
      { value: 'lissajous', label: 'Lissajous-Figur' },
      { value: 'spirograph', label: 'Spirograph' },
      { value: 'rose', label: 'Rosenkurve' },
      { value: 'harmonograph', label: 'Harmonograph' },
    ],
    default: 'lissajous',
  },
  freqA: {
    essential: true,
    kind: 'number',
    label: 'Frequenz A',
    group: 'Kurve',
    min: 1,
    max: 12,
    step: 1,
    default: 3,
    showIf: { key: 'curve', values: ['lissajous', 'harmonograph'] },
  },
  freqB: {
    essential: true,
    kind: 'number',
    label: 'Frequenz B',
    group: 'Kurve',
    min: 1,
    max: 12,
    step: 1,
    default: 2,
    showIf: { key: 'curve', values: ['lissajous', 'harmonograph'] },
  },
  ringTeeth: {
    kind: 'number',
    label: 'Zähne Ring',
    group: 'Kurve',
    min: 10,
    max: 150,
    step: 1,
    default: 96,
    showIf: { key: 'curve', values: ['spirograph'] },
  },
  wheelTeeth: {
    essential: true,
    kind: 'number',
    label: 'Zähne Rad',
    group: 'Kurve',
    min: 3,
    max: 100,
    step: 1,
    default: 36,
    hint: 'Ein kleineres Rad ergibt mehr Schleifen.',
    showIf: { key: 'curve', values: ['spirograph'] },
  },
  pen: {
    essential: true,
    kind: 'number',
    label: 'Stiftposition',
    group: 'Kurve',
    min: 0,
    max: 1.5,
    step: 0.01,
    default: 0.8,
    showIf: { key: 'curve', values: ['spirograph'] },
  },
  roseN: {
    essential: true,
    kind: 'number',
    label: 'Blätter (Zähler)',
    group: 'Kurve',
    min: 1,
    max: 12,
    step: 1,
    default: 5,
    showIf: { key: 'curve', values: ['rose'] },
  },
  roseD: {
    essential: true,
    kind: 'number',
    label: 'Blätter (Nenner)',
    group: 'Kurve',
    min: 1,
    max: 12,
    step: 1,
    default: 3,
    showIf: { key: 'curve', values: ['rose'] },
  },
  detune: {
    kind: 'number',
    label: 'Verstimmung',
    group: 'Kurve',
    min: 0,
    max: 0.05,
    step: 0.001,
    default: 0.01,
    showIf: { key: 'curve', values: ['harmonograph'] },
  },
  decay: {
    kind: 'number',
    label: 'Dämpfung',
    group: 'Kurve',
    min: 0,
    max: 0.05,
    step: 0.001,
    default: 0.012,
    showIf: { key: 'curve', values: ['harmonograph'] },
  },
  size: { kind: 'number', label: 'Größe', group: 'Kurve', min: 5, max: 50, step: 0.5, default: 30, unit: '%', fixed: true, essential: true },
  points: { kind: 'number', label: 'Punkte', group: 'Kurve', min: 100, max: 6000, step: 50, default: 1500 },
  lineWidth: { kind: 'number', label: 'Linienstärke', group: 'Kurve', min: 0.5, max: 10, step: 0.5, default: 2 },
  phaseSpeed: {
    essential: true,
    kind: 'number',
    label: 'Formwandel',
    group: 'Bewegung',
    min: -180,
    max: 180,
    step: 1,
    default: 20,
    unit: '°/s',
    hint: 'Verschiebt die Phase – die Figur verwandelt sich fließend.',
  },
  pulse: {
    kind: 'number',
    label: 'Pegel-Puls',
    group: 'Audio',
    min: 0,
    max: 2,
    step: 0.05,
    default: 0.3,
    hint: 'Die Figur wächst mit der Lautstärke.',
  },
  wiggle: {
    kind: 'number',
    label: 'Vibrieren',
    group: 'Audio',
    min: 0,
    max: 1,
    step: 0.05,
    default: 0.3,
    hint: 'Die Linie zittert mit der Wellenform des Tons.',
  },
  ...colorSchema,
  ...commonSchema,
});

const SEGMENTS = 24;

export const curvesLayer = defineLayer({
  type: 'curves',
  label: 'Kurven',
  schema,
  create() {
    const palette = new Palette();
    let phase = 0;
    let points = new Float32Array(0);

    return {
      draw({ ctx, frame, view, time, dt }, p) {
        phase = (phase + ((p.phaseSpeed * Math.PI) / 180) * dt) % TAU;
        if (points.length !== p.points * 2) points = new Float32Array(p.points * 2);
        curvePoints(p, phase, p.points, points);
        palette.update(p, time);

        const n = p.points;
        const scale = (p.size / 100) * Math.min(view.width, view.height) * (1 + p.pulse * frame.level);
        const wave = frame.waveform;
        const wiggle = p.wiggle * 0.12;
        const { cx, cy } = view;
        const px = (i: number) => cx + points[i * 2] * scale;
        const py = (i: number) => cy + points[i * 2 + 1] * scale;
        ctx.lineWidth = Math.max(1, p.lineWidth * view.unit);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        const per = Math.ceil(n / SEGMENTS);
        for (let s = 0; s < SEGMENTS; s++) {
          const from = s * per;
          const to = Math.min(n - 1, from + per);
          if (from >= to) break;
          const path = new Path2D();
          for (let i = from; i <= to; i++) {
            let x = px(i);
            let y = py(i);
            if (wiggle > 0 && wave.length > 0) {
              // Push the point along the curve's normal by the current audio sample.
              const prev = Math.max(0, i - 1);
              const next = Math.min(n - 1, i + 1);
              const tx = px(next) - px(prev);
              const ty = py(next) - py(prev);
              const length = Math.hypot(tx, ty) || 1;
              const sample = wave[Math.floor((i / n) * (wave.length - 1))] * wiggle * scale;
              x += (-ty / length) * sample;
              y += (tx / length) * sample;
            }
            if (i === from) path.moveTo(x, y);
            else path.lineTo(x, y);
          }
          ctx.strokeStyle = palette.at(s / (SEGMENTS - 1));
          ctx.stroke(path);
        }
      },
    };
  },
});
