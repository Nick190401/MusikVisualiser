import { defineSchema } from '../params/schema';
import { Palette } from '../render/palette';
import { colorSchema, commonSchema, frequencyRange, frequencySchema, smoothClosedPath } from './common';
import { defineLayer } from './types';

const schema = defineSchema({
  bands: { kind: 'number', label: 'Anzahl', group: 'Kreis', min: 16, max: 360, step: 1, default: 120, essential: true },
  radius: {
    essential: true,
    kind: 'number',
    label: 'Innenradius',
    group: 'Kreis',
    min: 2,
    max: 45,
    step: 0.5,
    default: 18,
    unit: '%',
    fixed: true,
  },
  length: {
    essential: true,
    kind: 'number',
    label: 'Max. Länge',
    group: 'Kreis',
    min: 1,
    max: 50,
    step: 0.5,
    default: 16,
    unit: '%',
  },
  style: {
    essential: true,
    kind: 'select',
    label: 'Stil',
    group: 'Kreis',
    options: [
      { value: 'bars', label: 'Balken' },
      { value: 'line', label: 'Linie' },
      { value: 'filled', label: 'Fläche' },
      { value: 'dots', label: 'Punkte' },
    ],
    default: 'bars',
  },
  direction: {
    kind: 'select',
    label: 'Richtung',
    group: 'Kreis',
    options: [
      { value: 'out', label: 'Nach außen' },
      { value: 'in', label: 'Nach innen' },
      { value: 'both', label: 'Beidseitig' },
    ],
    default: 'out',
  },
  mirror: {
    kind: 'boolean',
    label: 'Gespiegelt',
    group: 'Kreis',
    default: true,
    hint: 'Bässe oben, beide Hälften symmetrisch.',
  },
  barWidth: {
    kind: 'number',
    label: 'Balkenbreite',
    group: 'Kreis',
    min: 0.05,
    max: 1,
    step: 0.05,
    default: 0.6,
    showIf: { key: 'style', values: ['bars'] },
  },
  lineWidth: {
    kind: 'number',
    label: 'Linienstärke',
    group: 'Kreis',
    min: 0.5,
    max: 16,
    step: 0.5,
    default: 3,
    showIf: { key: 'style', values: ['line', 'dots'] },
  },
  innerCircle: { kind: 'boolean', label: 'Innenkreis zeichnen', group: 'Kreis', default: false },
  spin: {
    essential: true,
    kind: 'number',
    label: 'Rotation',
    group: 'Bewegung',
    min: -180,
    max: 180,
    step: 1,
    default: 6,
    unit: '°/s',
  },
  bassPulse: {
    kind: 'number',
    label: 'Bass-Puls',
    group: 'Bewegung',
    min: 0,
    max: 1,
    step: 0.05,
    default: 0.15,
    hint: 'Vergrößert den Radius mit dem Bass.',
  },
  ...frequencySchema(30, 12000),
  ...colorSchema,
  ...commonSchema,
});

export const radialLayer = defineLayer({
  type: 'radial',
  label: 'Kreis-Spektrum',
  schema,
  create() {
    const palette = new Palette();
    let angle = 0;
    let outerX = new Float32Array(0);
    let outerY = new Float32Array(0);
    let innerX = new Float32Array(0);
    let innerY = new Float32Array(0);

    return {
      draw({ ctx, frame, view, time, dt }, p) {
        const n = p.bands;
        const half = Math.ceil(n / 2);
        const [lo, hi] = frequencyRange(p.fMin, p.fMax);
        const values = frame.bands(p.mirror ? half : n, lo, hi);
        const valueAt = (i: number) => (p.mirror ? values[Math.min(half - 1, i < n / 2 ? i : n - 1 - i)] : values[i]);
        palette.update(p, time);
        angle = (angle + ((p.spin * Math.PI) / 180) * dt) % (2 * Math.PI);

        const { cx, cy, unit } = view;
        const min = Math.min(view.width, view.height);
        const r0 = (p.radius / 100) * min * (1 + p.bassPulse * frame.bass);
        const maxLength = (p.length / 100) * min;
        const minLength = Math.max(1, 1.5 * unit);
        const start = -Math.PI / 2 + angle;
        const step = (2 * Math.PI) / n;
        const paint = palette.conic(ctx, start, cx, cy, p.mirror);
        ctx.fillStyle = paint;
        ctx.strokeStyle = paint;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        const span = (i: number): [number, number] => {
          const length = Math.max(minLength, valueAt(i) * maxLength);
          if (p.direction === 'out') return [r0, r0 + length];
          if (p.direction === 'in') return [Math.max(0, r0 - length), r0];
          return [Math.max(0, r0 - length / 2), r0 + length / 2];
        };

        if (p.style === 'bars') {
          const path = new Path2D();
          const halfWidth = Math.max(0.5, (Math.PI * r0 * p.barWidth) / n);
          for (let i = 0; i < n; i++) {
            const [ra, rb] = span(i);
            const a = start + (i + 0.5) * step;
            const ux = Math.cos(a);
            const uy = Math.sin(a);
            const px = -uy * halfWidth;
            const py = ux * halfWidth;
            path.moveTo(cx + ux * ra - px, cy + uy * ra - py);
            path.lineTo(cx + ux * rb - px, cy + uy * rb - py);
            path.lineTo(cx + ux * rb + px, cy + uy * rb + py);
            path.lineTo(cx + ux * ra + px, cy + uy * ra + py);
            path.closePath();
          }
          ctx.fill(path);
        } else {
          if (outerX.length !== n) {
            outerX = new Float32Array(n);
            outerY = new Float32Array(n);
            innerX = new Float32Array(n);
            innerY = new Float32Array(n);
          }
          for (let i = 0; i < n; i++) {
            const [ra, rb] = span(i);
            const a = start + (i + 0.5) * step;
            const ux = Math.cos(a);
            const uy = Math.sin(a);
            const tip = p.direction === 'in' ? ra : rb;
            outerX[i] = cx + ux * tip;
            outerY[i] = cy + uy * tip;
            const base = p.direction === 'both' ? ra : r0;
            innerX[i] = cx + ux * base;
            innerY[i] = cy + uy * base;
          }
          const lineWidth = Math.max(1, p.lineWidth * unit);
          if (p.style === 'dots') {
            const path = new Path2D();
            for (let i = 0; i < n; i++) {
              path.moveTo(outerX[i] + lineWidth, outerY[i]);
              path.arc(outerX[i], outerY[i], lineWidth, 0, 2 * Math.PI);
            }
            ctx.fill(path);
          } else if (p.style === 'filled') {
            const path = smoothClosedPath(outerX, outerY, n);
            smoothClosedPath(innerX, innerY, n, path);
            ctx.fill(path, 'evenodd');
          } else {
            ctx.lineWidth = lineWidth;
            ctx.stroke(smoothClosedPath(outerX, outerY, n));
            if (p.direction === 'both') ctx.stroke(smoothClosedPath(innerX, innerY, n));
          }
        }

        if (p.innerCircle) {
          ctx.beginPath();
          ctx.arc(cx, cy, r0, 0, 2 * Math.PI);
          ctx.lineWidth = Math.max(1, p.lineWidth * unit);
          ctx.stroke();
        }
      },
    };
  },
});
