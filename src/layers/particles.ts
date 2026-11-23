import { defineSchema } from '../params/schema';
import { Palette } from '../render/palette';
import { colorSchema, commonSchema } from './common';
import { addShape, shapeOutline, type ShapeSpec } from './shapes';
import { defineLayer } from './types';

const schema = defineSchema({
  mode: {
    essential: true,
    kind: 'select',
    label: 'Bewegung',
    group: 'Partikel',
    options: [
      { value: 'drift', label: 'Schweben' },
      { value: 'rise', label: 'Aufsteigen' },
      { value: 'burst', label: 'Explosion' },
      { value: 'warp', label: 'Sternenflug' },
    ],
    default: 'drift',
  },
  count: { kind: 'number', label: 'Anzahl', group: 'Partikel', min: 10, max: 3000, step: 10, default: 400, essential: true },
  size: { kind: 'number', label: 'Größe', group: 'Partikel', min: 0.5, max: 20, step: 0.5, default: 2.5, essential: true },
  sizeVariance: {
    kind: 'number',
    label: 'Größenstreuung',
    group: 'Partikel',
    min: 0,
    max: 1,
    step: 0.05,
    default: 0.6,
  },
  shape: {
    essential: true,
    kind: 'select',
    label: 'Form',
    group: 'Partikel',
    options: [
      { value: 'circle', label: 'Kreis' },
      { value: 'square', label: 'Quadrat' },
      { value: 'triangle', label: 'Dreieck' },
      { value: 'hexagon', label: 'Sechseck' },
      { value: 'star', label: 'Stern' },
    ],
    default: 'circle',
  },
  spin: {
    kind: 'number',
    label: 'Drehung',
    group: 'Partikel',
    min: -360,
    max: 360,
    step: 1,
    default: 0,
    unit: '°/s',
    hint: 'Jedes Teilchen dreht sich, mit eigener Startlage.',
    showIf: { key: 'shape', values: ['square', 'triangle', 'hexagon', 'star'] },
  },
  speed: { kind: 'number', label: 'Tempo', group: 'Reaktion', min: 0, max: 4, step: 0.05, default: 1, essential: true },
  bassReact: {
    kind: 'number',
    label: 'Bass-Reaktion',
    group: 'Reaktion',
    min: 0,
    max: 4,
    step: 0.05,
    default: 1.2,
    hint: 'Beschleunigt die Partikel mit dem Bass.',
  },
  beatBoost: {
    kind: 'number',
    label: 'Beat-Schub',
    group: 'Reaktion',
    min: 0,
    max: 4,
    step: 0.05,
    default: 1,
  },
  ...colorSchema,
  ...commonSchema,
});

const BUCKETS = 12;

const SHAPES: Record<string, ShapeSpec> = {
  square: { kind: 'polygon', sides: 4, inner: 1, n1: 1, n2: 1 },
  triangle: { kind: 'polygon', sides: 3, inner: 1, n1: 1, n2: 1 },
  hexagon: { kind: 'polygon', sides: 6, inner: 1, n1: 1, n2: 1 },
  star: { kind: 'star', sides: 5, inner: 0.45, n1: 1, n2: 1 },
};

export const particlesLayer = defineLayer({
  type: 'particles',
  label: 'Partikel',
  schema,
  create() {
    const palette = new Palette();
    let mode = '';
    let count = 0;
    // Normalised state: x/y are fractions of the view (warp: -1..1 plus depth z),
    // so particles survive resizes and look the same at every export resolution.
    let x = new Float32Array(0);
    let y = new Float32Array(0);
    let z = new Float32Array(0);
    let vx = new Float32Array(0);
    let vy = new Float32Array(0);
    let size = new Float32Array(0);
    let hue = new Uint8Array(0);
    let turn = new Float32Array(0);
    let spin = 0;

    const spawn = (i: number, initial: boolean, r: () => number) => {
      if (mode === 'warp') {
        x[i] = r() * 2 - 1;
        y[i] = r() * 2 - 1;
        z[i] = initial ? 0.05 + r() * 0.95 : 1;
      } else if (mode === 'rise') {
        x[i] = r();
        y[i] = initial ? r() * 1.1 : 1.05;
        vx[i] = r() * 2 * Math.PI;
        vy[i] = -(0.04 + r() * 0.1);
      } else if (mode === 'burst') {
        const a = r() * 2 * Math.PI;
        const v = 0.05 + r() * 0.25;
        vx[i] = Math.cos(a) * v;
        vy[i] = Math.sin(a) * v;
        const d = initial ? r() * 4 : 0;
        x[i] = 0.5 + vx[i] * d;
        y[i] = 0.5 + vy[i] * d;
      } else {
        const a = r() * 2 * Math.PI;
        const v = 0.01 + r() * 0.04;
        x[i] = r();
        y[i] = r();
        vx[i] = Math.cos(a) * v;
        vy[i] = Math.sin(a) * v;
      }
    };

    const reset = (nextMode: string, nextCount: number, variance: number, r: () => number) => {
      mode = nextMode;
      count = nextCount;
      x = new Float32Array(count);
      y = new Float32Array(count);
      z = new Float32Array(count);
      vx = new Float32Array(count);
      vy = new Float32Array(count);
      size = new Float32Array(count);
      hue = new Uint8Array(count);
      turn = new Float32Array(count);
      for (let i = 0; i < count; i++) {
        size[i] = 1 - variance + r() * 2 * variance;
        turn[i] = r() * 2 * Math.PI;
        hue[i] = Math.floor(r() * BUCKETS);
        spawn(i, true, r);
      }
    };

    let variance = -1;
    const paths: Path2D[] = [];

    return {
      draw({ ctx, frame, view, time, dt, random }, p) {
        if (p.mode !== mode || p.count !== count || p.sizeVariance !== variance) {
          variance = p.sizeVariance;
          reset(p.mode, p.count, variance, random);
        }
        palette.update(p, time);
        const { width, height, cx, cy, unit } = view;
        const min = Math.min(width, height);
        const step = dt * (p.speed * (1 + p.bassReact * frame.bass) + p.beatBoost * frame.beatPulse * 2);
        // Velocities are in fractions of the shorter side per second.
        const sx = min / width;
        const sy = min / height;
        for (let b = 0; b < BUCKETS; b++) paths[b] = new Path2D();
        const spec = SHAPES[p.shape];
        const outline = spec ? shapeOutline(spec) : null;
        // Without spin, squares stay axis-aligned and other shapes upright, as before.
        spin = (spin + ((p.spin * Math.PI) / 180) * dt) % (2 * Math.PI);
        const spinning = p.spin !== 0;
        const upright = p.shape === 'square' ? Math.PI / 4 : 0;
        const base = p.size * unit;

        for (let i = 0; i < count; i++) {
          let px: number;
          let py: number;
          let r = base * size[i];
          if (mode === 'warp') {
            z[i] -= step * 0.25;
            if (z[i] <= 0.02) spawn(i, false, random);
            px = cx + (x[i] / z[i]) * min * 0.25;
            py = cy + (y[i] / z[i]) * min * 0.25;
            if (px < -50 || px > width + 50 || py < -50 || py > height + 50) {
              spawn(i, false, random);
              continue;
            }
            r *= 0.3 + 1.4 * (1 - z[i]);
          } else if (mode === 'rise') {
            y[i] += vy[i] * step * sy;
            x[i] += Math.sin(time * 1.3 + vx[i]) * 0.01 * step * sx;
            if (y[i] < -0.05) spawn(i, false, random);
            px = x[i] * width;
            py = y[i] * height;
          } else if (mode === 'burst') {
            x[i] += vx[i] * step * sx;
            y[i] += vy[i] * step * sy;
            if (x[i] < -0.05 || x[i] > 1.05 || y[i] < -0.05 || y[i] > 1.05) spawn(i, false, random);
            px = x[i] * width;
            py = y[i] * height;
          } else {
            x[i] += vx[i] * step * sx;
            y[i] += vy[i] * step * sy;
            x[i] -= Math.floor(x[i]);
            y[i] -= Math.floor(y[i]);
            px = x[i] * width;
            py = y[i] * height;
          }
          addShape(paths[hue[i]], outline, px, py, r, upright + (spinning ? turn[i] + spin : 0));
        }
        for (let b = 0; b < BUCKETS; b++) {
          ctx.fillStyle = palette.at((b + 0.5) / BUCKETS);
          ctx.fill(paths[b]);
        }
      },
    };
  },
});
