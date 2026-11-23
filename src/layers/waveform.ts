import { defineSchema } from '../params/schema';
import { Palette } from '../render/palette';
import { colorSchema, commonSchema, smoothClosedPath } from './common';
import { defineLayer } from './types';

const schema = defineSchema({
  style: {
    essential: true,
    kind: 'select',
    label: 'Stil',
    group: 'Welle',
    options: [
      { value: 'line', label: 'Linie' },
      { value: 'mirror', label: 'Spiegel' },
      { value: 'circle', label: 'Kreis' },
    ],
    default: 'line',
  },
  window: {
    kind: 'number',
    label: 'Zeitfenster',
    group: 'Welle',
    min: 5,
    max: 100,
    step: 1,
    default: 25,
    unit: 'ms',
    hint: 'Wie viel Zeit die Welle zeigt.',
  },
  amplitude: {
    essential: true,
    kind: 'number',
    label: 'Ausschlag',
    group: 'Welle',
    min: 0.1,
    max: 5,
    step: 0.05,
    default: 1.2,
  },
  width: {
    kind: 'number',
    label: 'Breite',
    group: 'Welle',
    min: 10,
    max: 100,
    step: 1,
    default: 90,
    unit: '%',
    fixed: true,
    showIf: { key: 'style', values: ['line', 'mirror'] },
  },
  height: {
    kind: 'number',
    label: 'Höhe',
    group: 'Welle',
    min: 5,
    max: 100,
    step: 1,
    default: 30,
    unit: '%',
    showIf: { key: 'style', values: ['line', 'mirror'] },
  },
  radius: {
    kind: 'number',
    label: 'Radius',
    group: 'Welle',
    min: 5,
    max: 45,
    step: 0.5,
    default: 22,
    unit: '%',
    fixed: true,
    showIf: { key: 'style', values: ['circle'] },
  },
  lineWidth: {
    essential: true,
    kind: 'number',
    label: 'Linienstärke',
    group: 'Welle',
    min: 0.5,
    max: 16,
    step: 0.5,
    default: 2.5,
    showIf: { key: 'style', values: ['line', 'circle'] },
  },
  points: {
    kind: 'number',
    label: 'Punkte',
    group: 'Welle',
    min: 32,
    max: 2048,
    step: 1,
    default: 512,
    hint: 'Weniger Punkte wirken glatter und eckiger zugleich.',
  },
  trigger: {
    kind: 'boolean',
    label: 'Stabilisieren',
    group: 'Welle',
    default: true,
    hint: 'Hält gleichmäßige Töne ruhig, wie bei einem Oszilloskop.',
  },
  ...colorSchema,
  ...commonSchema,
});

export const waveformLayer = defineLayer({
  type: 'waveform',
  label: 'Wellenform',
  schema,
  create() {
    const palette = new Palette();
    let xs = new Float32Array(0);
    let ys = new Float32Array(0);

    return {
      draw({ ctx, frame, view, time }, p) {
        const wave = frame.waveform;
        const total = wave.length;
        if (total < 32) return;
        const samples = Math.max(16, Math.min(total - 1, Math.round((p.window / 1000) * frame.sampleRate)));
        let start = total - samples;
        if (p.trigger) {
          // Latest rising zero crossing that still leaves a full window behind it.
          const limit = Math.max(1, start - samples);
          for (let i = start; i > limit; i--) {
            if (wave[i - 1] < 0 && wave[i] >= 0) {
              start = i;
              break;
            }
          }
        }
        const count = Math.max(2, Math.min(p.points, samples));
        if (xs.length !== count) {
          xs = new Float32Array(count);
          ys = new Float32Array(count);
        }
        const sample = (j: number) => {
          const v = wave[start + Math.floor((j * (samples - 1)) / (count - 1))] * p.amplitude;
          return v > 1.5 ? 1.5 : v < -1.5 ? -1.5 : v;
        };
        palette.update(p, time);
        const { cx, cy, unit } = view;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        if (p.style === 'circle') {
          const r = (p.radius / 100) * Math.min(view.width, view.height);
          for (let j = 0; j < count; j++) {
            const a = -Math.PI / 2 + (j / count) * 2 * Math.PI;
            const radius = r * (1 + sample(j) * 0.5);
            xs[j] = cx + Math.cos(a) * radius;
            ys[j] = cy + Math.sin(a) * radius;
          }
          ctx.strokeStyle = palette.conic(ctx, -Math.PI / 2, cx, cy);
          ctx.lineWidth = Math.max(1, p.lineWidth * unit);
          ctx.stroke(smoothClosedPath(xs, ys, count));
          return;
        }

        const width = (view.width * p.width) / 100;
        const halfHeight = (view.height * p.height) / 200;
        const left = cx - width / 2;
        const paint = palette.linear(ctx, left, 0, left + width, 0);
        const path = new Path2D();
        if (p.style === 'mirror') {
          for (let j = 0; j < count; j++) {
            const x = left + (j / (count - 1)) * width;
            const y = cy - Math.abs(sample(j)) * halfHeight - 0.5 * unit;
            if (j === 0) path.moveTo(x, y);
            else path.lineTo(x, y);
          }
          for (let j = count - 1; j >= 0; j--) {
            path.lineTo(left + (j / (count - 1)) * width, cy + Math.abs(sample(j)) * halfHeight + 0.5 * unit);
          }
          path.closePath();
          ctx.fillStyle = paint;
          ctx.fill(path);
        } else {
          for (let j = 0; j < count; j++) {
            const x = left + (j / (count - 1)) * width;
            const y = cy - sample(j) * halfHeight;
            if (j === 0) path.moveTo(x, y);
            else path.lineTo(x, y);
          }
          ctx.strokeStyle = paint;
          ctx.lineWidth = Math.max(1, p.lineWidth * unit);
          ctx.stroke(path);
        }
      },
    };
  },
});
