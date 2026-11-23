import { defineSchema } from '../params/schema';
import { Palette } from '../render/palette';
import { colorSchema, commonSchema, frequencyRange, frequencySchema } from './common';
import { defineLayer } from './types';

const schema = defineSchema({
  bands: { kind: 'number', label: 'Anzahl', group: 'Balken', min: 4, max: 256, step: 1, default: 64, essential: true },
  width: {
    kind: 'number',
    label: 'Breite',
    group: 'Balken',
    min: 10,
    max: 100,
    step: 1,
    default: 90,
    unit: '%',
    fixed: true,
  },
  height: {
    essential: true,
    kind: 'number',
    label: 'Max. Höhe',
    group: 'Balken',
    min: 5,
    max: 100,
    step: 1,
    default: 40,
    unit: '%',
  },
  gap: { kind: 'number', label: 'Abstand', group: 'Balken', min: 0, max: 0.9, step: 0.01, default: 0.3, essential: true },
  roundness: {
    kind: 'number',
    label: 'Rundung',
    group: 'Balken',
    min: 0,
    max: 1,
    step: 0.05,
    default: 0.5,
  },
  anchor: {
    essential: true,
    kind: 'select',
    label: 'Ausrichtung',
    group: 'Balken',
    options: [
      { value: 'bottom', label: 'Unten' },
      { value: 'center', label: 'Mitte' },
      { value: 'top', label: 'Oben' },
    ],
    default: 'bottom',
    fixed: true,
  },
  symmetric: {
    essential: true,
    kind: 'boolean',
    label: 'Bass in der Mitte',
    group: 'Balken',
    default: false,
  },
  reflection: {
    kind: 'number',
    label: 'Spiegelung',
    group: 'Balken',
    min: 0,
    max: 1,
    step: 0.05,
    default: 0,
    hint: 'Sichtbar, wenn die Ebene nicht am Rand sitzt (Position Y).',
    showIf: { key: 'anchor', values: ['bottom', 'top'] },
  },
  peaks: { kind: 'boolean', label: 'Spitzen halten', group: 'Spitzen', default: true },
  peakFall: {
    kind: 'number',
    label: 'Fallgeschwindigkeit',
    group: 'Spitzen',
    min: 0.05,
    max: 3,
    step: 0.05,
    default: 0.6,
    showIf: { key: 'peaks', values: [true] },
  },
  ...frequencySchema(30, 16000),
  colorAxis: {
    kind: 'select',
    label: 'Verlauf über',
    group: 'Farbe',
    options: [
      { value: 'horizontal', label: 'Frequenzen' },
      { value: 'vertical', label: 'Höhe' },
    ],
    default: 'horizontal',
  },
  ...colorSchema,
  ...commonSchema,
});

export const barsLayer = defineLayer({
  type: 'bars',
  label: 'Spektrum-Balken',
  schema,
  create() {
    const palette = new Palette();
    let peaks = new Float32Array(0);

    return {
      draw({ ctx, frame, view, time, dt, alpha }, p) {
        const count = p.bands;
        const bandCount = p.symmetric ? Math.ceil(count / 2) : count;
        const [lo, hi] = frequencyRange(p.fMin, p.fMax);
        const values = frame.bands(bandCount, lo, hi);
        if (peaks.length !== count) peaks = new Float32Array(count);
        palette.update(p, time);

        const totalWidth = (view.width * p.width) / 100;
        const maxHeight = (view.height * p.height) / 100;
        const slot = totalWidth / count;
        const barWidth = Math.max(1, slot * (1 - p.gap));
        const left = view.cx - totalWidth / 2;
        const minHeight = Math.max(1, 2 * view.unit);
        const radius = (barWidth / 2) * p.roundness;
        const base = p.anchor === 'bottom' ? view.height : p.anchor === 'top' ? 0 : view.cy;
        const fall = p.peakFall * dt;
        const capHeight = Math.max(2, Math.min(barWidth * 0.35, 5 * view.unit));
        const capGap = 2 * view.unit;

        const bars = new Path2D();
        const caps = new Path2D();
        for (let i = 0; i < count; i++) {
          const band = p.symmetric ? Math.min(bandCount - 1, Math.floor(Math.abs(i - (count - 1) / 2))) : i;
          const v = values[band];
          const peak = (peaks[i] = Math.max(v, peaks[i] - fall));
          const h = Math.max(minHeight, v * maxHeight);
          const x = left + i * slot + (slot - barWidth) / 2;
          const y = p.anchor === 'bottom' ? base - h : p.anchor === 'top' ? base : base - h / 2;
          bars.roundRect(x, y, barWidth, h, Math.min(radius, h / 2));

          if (p.peaks && peak > 0.02) {
            const ph = peak * maxHeight;
            if (p.anchor === 'bottom') caps.rect(x, base - ph - capGap - capHeight, barWidth, capHeight);
            else if (p.anchor === 'top') caps.rect(x, base + ph + capGap, barWidth, capHeight);
            else {
              caps.rect(x, base - ph / 2 - capGap - capHeight, barWidth, capHeight);
              caps.rect(x, base + ph / 2 + capGap, barWidth, capHeight);
            }
          }
        }

        if (p.colorAxis === 'vertical') {
          const reach = maxHeight + capGap + capHeight;
          ctx.fillStyle =
            p.anchor === 'bottom'
              ? palette.linear(ctx, 0, base, 0, base - reach)
              : p.anchor === 'top'
                ? palette.linear(ctx, 0, base, 0, base + reach)
                : palette.linear(ctx, 0, base - reach / 2, 0, base + reach / 2, true);
        } else {
          ctx.fillStyle = palette.linear(ctx, left, 0, left + totalWidth, 0, p.symmetric);
        }
        ctx.fill(bars);
        if (p.peaks) {
          ctx.globalAlpha = alpha * 0.9;
          ctx.fill(caps);
          ctx.globalAlpha = alpha;
        }
        if (p.reflection > 0 && p.anchor !== 'center') {
          ctx.save();
          ctx.globalAlpha = alpha * p.reflection * 0.45;
          ctx.translate(0, 2 * base);
          ctx.scale(1, -1);
          ctx.fill(bars);
          ctx.restore();
        }
      },
    };
  },
});
