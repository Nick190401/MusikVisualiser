import { defineSchema } from '../params/schema';
import { Palette } from '../render/palette';
import { colorSchema, commonSchema, frequencyRange, frequencySchema } from './common';
import { defineLayer } from './types';

const schema = defineSchema({
  mode: {
    essential: true,
    kind: 'select',
    label: 'Art',
    group: 'Landschaft',
    options: [
      { value: 'ridges', label: 'Kammlinien' },
      { value: 'terrain', label: '3D-Gitter' },
    ],
    default: 'ridges',
    fixed: true,
  },
  rows: { kind: 'number', label: 'Linien', group: 'Landschaft', min: 6, max: 80, step: 1, default: 36, essential: true },
  points: { kind: 'number', label: 'Auflösung', group: 'Landschaft', min: 16, max: 256, step: 1, default: 96 },
  speed: {
    essential: true,
    kind: 'number',
    label: 'Tempo',
    group: 'Landschaft',
    min: 1,
    max: 60,
    step: 1,
    default: 14,
    unit: 'Linien/s',
    hint: 'Wie schnell der Verlauf nach hinten wandert.',
  },
  height: { kind: 'number', label: 'Höhe', group: 'Landschaft', min: 2, max: 60, step: 0.5, default: 16, unit: '%', essential: true },
  mirror: { kind: 'boolean', label: 'Bass in der Mitte', group: 'Landschaft', default: true },
  width: {
    kind: 'number',
    label: 'Breite',
    group: 'Landschaft',
    min: 20,
    max: 100,
    step: 1,
    default: 70,
    unit: '%',
    fixed: true,
    showIf: { key: 'mode', values: ['ridges'] },
  },
  depth: {
    kind: 'number',
    label: 'Stapelhöhe',
    group: 'Landschaft',
    min: 10,
    max: 100,
    step: 1,
    default: 60,
    unit: '%',
    fixed: true,
    showIf: { key: 'mode', values: ['ridges'] },
  },
  horizon: {
    kind: 'number',
    label: 'Horizont',
    group: 'Landschaft',
    min: 5,
    max: 80,
    step: 1,
    default: 45,
    unit: '%',
    fixed: true,
    hint: 'Höhe des Horizonts, von oben gemessen.',
    showIf: { key: 'mode', values: ['terrain'] },
  },
  columns: {
    kind: 'boolean',
    label: 'Längslinien',
    group: 'Landschaft',
    default: true,
    showIf: { key: 'mode', values: ['terrain'] },
  },
  lineWidth: { kind: 'number', label: 'Linienstärke', group: 'Landschaft', min: 0.5, max: 8, step: 0.5, default: 1.5 },
  fill: {
    kind: 'color',
    label: 'Füllfarbe',
    group: 'Verdeckung',
    default: '#05060a',
    fixed: true,
    hint: 'Vordere Linien verdecken hintere. Am besten die Hintergrundfarbe wählen.',
  },
  fillOpacity: {
    kind: 'number',
    label: 'Deckkraft der Füllung',
    group: 'Verdeckung',
    min: 0,
    max: 1,
    step: 0.05,
    default: 1,
    fixed: true,
  },
  ...frequencySchema(40, 12000),
  ...colorSchema,
  ...commonSchema,
});

export const landscapeLayer = defineLayer({
  type: 'landscape',
  label: 'Landschaft',
  schema,
  create() {
    const palette = new Palette();
    // Ring buffer of past spectra, one row per line; the newest row follows the audio live.
    let history = new Float32Array(0);
    let rows = 0;
    let points = 0;
    let head = 0;
    let scroll = 0;
    let xs = new Float32Array(0);
    let ys = new Float32Array(0);
    let previous = new Float32Array(0);

    return {
      draw({ ctx, frame, view, time, dt, alpha }, p) {
        if (p.rows !== rows || p.points !== points) {
          rows = p.rows;
          points = p.points;
          history = new Float32Array(rows * points);
          xs = new Float32Array(points);
          ys = new Float32Array(points);
          previous = new Float32Array(points * 2);
          head = 0;
          scroll = 0;
        }
        const [lo, hi] = frequencyRange(p.fMin, p.fMax);
        const half = Math.ceil(points / 2);
        const bands = frame.bands(p.mirror ? half : points, lo, hi);

        scroll += dt * p.speed;
        let pushes = 0;
        while (scroll >= 1 && pushes < rows) {
          scroll -= 1;
          pushes++;
          head = (head + 1) % rows;
        }
        if (pushes >= rows) scroll = 0;
        const live = history.subarray(head * points, (head + 1) * points);
        for (let j = 0; j < points; j++) {
          live[j] = p.mirror ? bands[Math.min(half - 1, Math.floor(Math.abs(j - (points - 1) / 2)))] : bands[j];
        }

        palette.update(p, time);
        const min = Math.min(view.width, view.height);
        const amp = (p.height / 100) * min;
        ctx.lineWidth = Math.max(1, p.lineWidth * view.unit);
        ctx.lineJoin = 'round';
        const rowAt = (k: number) => history.subarray(((head - k + rows) % rows) * points, ((head - k + rows) % rows + 1) * points);

        if (p.mode === 'ridges') {
          const width = (p.width / 100) * view.width;
          const stack = (p.depth / 100) * view.height;
          const left = view.cx - width / 2;
          const bottom = view.cy + stack / 2;
          const spacing = stack / Math.max(1, rows - 1);
          for (let j = 0; j < points; j++) xs[j] = left + (j / (points - 1)) * width;
          // Oldest (top) first, so every nearer line hides what is behind it.
          for (let k = rows - 1; k >= 0; k--) {
            const values = rowAt(k);
            const base = bottom - (k + scroll) * spacing;
            const t = k / Math.max(1, rows - 1);
            const path = new Path2D();
            for (let j = 0; j < points; j++) {
              const y = base - values[j] * amp;
              if (j === 0) path.moveTo(xs[j], y);
              else path.lineTo(xs[j], y);
            }
            if (p.fillOpacity > 0) {
              const area = new Path2D(path);
              area.lineTo(xs[points - 1], base + 1);
              area.lineTo(xs[0], base + 1);
              area.closePath();
              ctx.globalAlpha = alpha * p.fillOpacity;
              ctx.fillStyle = p.fill;
              ctx.fill(area);
            }
            ctx.globalAlpha = alpha * (1 - 0.55 * t);
            ctx.strokeStyle = palette.at(t);
            ctx.stroke(path);
          }
        } else {
          // Perspective ground plane: rows recede from the bottom edge to the horizon.
          const horizon = (p.horizon / 100) * view.height;
          const focal = view.width * 0.6;
          const cameraHeight = (view.height - horizon) / focal;
          const near = 1;
          const step = 0.3;
          const project = (k: number, j: number, values: Float32Array) => {
            const z = near + (k + scroll) * step;
            const scale = focal / z;
            xs[j] = view.cx + (2 * (j / (points - 1)) - 1) * scale;
            ys[j] = horizon + (cameraHeight - (values[j] * amp) / focal) * scale;
          };
          const columnEvery = Math.max(1, Math.round(points / 24));
          for (let k = rows - 1; k >= 0; k--) {
            const values = rowAt(k);
            for (let j = 0; j < points; j++) project(k, j, values);
            const t = k / Math.max(1, rows - 1);
            const line = new Path2D();
            for (let j = 0; j < points; j++) {
              if (j === 0) line.moveTo(xs[j], ys[j]);
              else line.lineTo(xs[j], ys[j]);
            }
            if (p.fillOpacity > 0) {
              const area = new Path2D(line);
              area.lineTo(xs[points - 1], view.height + 2);
              area.lineTo(xs[0], view.height + 2);
              area.closePath();
              ctx.globalAlpha = alpha * p.fillOpacity;
              ctx.fillStyle = p.fill;
              ctx.fill(area);
            }
            ctx.globalAlpha = alpha * (1 - 0.7 * t);
            ctx.strokeStyle = palette.at(t);
            ctx.stroke(line);
            // Lines towards the row behind this one, so the grid reads as one surface.
            if (p.columns && k < rows - 1) {
              const columns = new Path2D();
              for (let j = 0; j < points; j += columnEvery) {
                columns.moveTo(xs[j], ys[j]);
                columns.lineTo(previous[j * 2], previous[j * 2 + 1]);
              }
              ctx.stroke(columns);
            }
            for (let j = 0; j < points; j++) {
              previous[j * 2] = xs[j];
              previous[j * 2 + 1] = ys[j];
            }
          }
        }
        ctx.globalAlpha = alpha;
      },
    };
  },
});
