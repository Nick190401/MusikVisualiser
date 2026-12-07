import { defineSchema } from '../params/schema';
import { Palette } from '../render/palette';
import { colorSchema, commonSchema } from './common';
import { defineLayer } from './types';

// Installed system fonts only: the page loads no web fonts.
export const FONTS = {
  sans: 'system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, "Cascadia Mono", Consolas, "Courier New", monospace',
  condensed: 'Impact, "Arial Narrow", "Roboto Condensed", sans-serif',
  rounded: 'ui-rounded, "Arial Rounded MT Bold", "Segoe UI", sans-serif',
} as const;

export const FONT_OPTIONS = [
  { value: 'sans', label: 'Ohne Serifen' },
  { value: 'serif', label: 'Mit Serifen' },
  { value: 'mono', label: 'Monospace' },
  { value: 'condensed', label: 'Schmal und kräftig' },
  { value: 'rounded', label: 'Abgerundet' },
] as const satisfies readonly { value: keyof typeof FONTS; label: string }[];

const schema = defineSchema({
  text: {
    essential: true,
    kind: 'text',
    label: 'Text',
    group: 'Text',
    default: '{titel}',
    maxLength: 120,
    fixed: true,
    hint: '{titel} wird durch den Namen der Audiodatei ersetzt.',
  },
  font: { essential: true, kind: 'select', label: 'Schrift', group: 'Text', options: FONT_OPTIONS, default: 'sans' },
  weight: {
    kind: 'select',
    label: 'Stärke',
    group: 'Text',
    options: [
      { value: '400', label: 'Normal' },
      { value: '600', label: 'Halbfett' },
      { value: '800', label: 'Fett' },
    ],
    default: '600',
  },
  size: {
    essential: true,
    kind: 'number',
    label: 'Schriftgröße',
    group: 'Text',
    min: 1,
    max: 30,
    step: 0.1,
    default: 5.5,
    unit: '%',
    fixed: true,
  },
  letterSpacing: {
    kind: 'number',
    label: 'Laufweite',
    group: 'Text',
    min: -0.1,
    max: 0.5,
    step: 0.01,
    default: 0.02,
    unit: 'em',
  },
  align: {
    kind: 'select',
    label: 'Ausrichtung',
    group: 'Text',
    options: [
      { value: 'left', label: 'Links' },
      { value: 'center', label: 'Mitte' },
      { value: 'right', label: 'Rechts' },
    ],
    default: 'center',
    fixed: true,
  },
  uppercase: { kind: 'boolean', label: 'Großbuchstaben', group: 'Text', default: false },
  outline: { kind: 'number', label: 'Kontur', group: 'Effekte', min: 0, max: 20, step: 0.5, default: 0 },
  outlineColor: { kind: 'color', label: 'Konturfarbe', group: 'Effekte', default: '#000000' },
  glow: { kind: 'number', label: 'Leuchten', group: 'Effekte', min: 0, max: 80, step: 1, default: 10 },
  bassReact: {
    kind: 'number',
    label: 'Bass-Reaktion',
    group: 'Effekte',
    min: 0,
    max: 1,
    step: 0.05,
    default: 0,
    hint: 'Lässt den Text mit dem Bass pulsieren.',
  },
  ...colorSchema,
  colorMode: { ...colorSchema.colorMode, default: 'solid' },
  color1: { ...colorSchema.color1, default: '#f4f4f5' },
  ...commonSchema,
  y: { ...commonSchema.y, default: -36 },
});

export const textLayer = defineLayer({
  type: 'text',
  label: 'Text',
  schema,
  create() {
    const palette = new Palette();
    return {
      draw({ ctx, frame, view, time, title }, p) {
        let text = p.text.replaceAll('{titel}', title || 'Songtitel');
        if (p.uppercase) text = text.toLocaleUpperCase('de-DE');
        if (text.trim() === '') return;
        palette.update(p, time);

        const { cx, cy, unit } = view;
        const min = Math.min(view.width, view.height);
        let px = (p.size / 100) * min * (1 + p.bassReact * frame.bass * 0.3);
        const setFont = () => {
          ctx.font = `${p.weight} ${px.toFixed(1)}px ${FONTS[p.font]}`;
          if ('letterSpacing' in ctx) ctx.letterSpacing = `${(p.letterSpacing * px).toFixed(1)}px`;
        };
        setFont();
        // Long titles shrink to fit instead of running off the frame.
        const maxWidth = view.width * 0.92;
        let width = ctx.measureText(text).width;
        if (width > maxWidth) {
          px *= maxWidth / width;
          setFont();
          width = ctx.measureText(text).width;
        }
        const margin = view.width * 0.04;
        const x = p.align === 'left' ? margin : p.align === 'right' ? view.width - margin : cx;
        const left = p.align === 'left' ? x : p.align === 'right' ? x - width : x - width / 2;
        ctx.textAlign = p.align;
        ctx.textBaseline = 'middle';

        if (p.outline > 0) {
          ctx.lineJoin = 'round';
          ctx.lineWidth = p.outline * unit;
          ctx.strokeStyle = p.outlineColor;
          ctx.strokeText(text, x, cy);
        }
        if (p.glow > 0) {
          ctx.shadowBlur = p.glow * unit;
          ctx.shadowColor = palette.at(0.5);
        }
        ctx.fillStyle = palette.linear(ctx, left, 0, left + width, 0);
        ctx.fillText(text, x, cy);
        ctx.shadowBlur = 0;
        if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
      },
    };
  },
});
