import { defineSchema } from '../params/schema';
import { Palette } from '../render/palette';
import { colorSchema, commonSchema } from './common';
import { defineLayer } from './types';

const schema = defineSchema({
  shape: {
    essential: true,
    kind: 'select',
    label: 'Form',
    group: 'Ringe',
    options: [
      { value: 'circle', label: 'Kreis' },
      { value: '3', label: 'Dreieck' },
      { value: '4', label: 'Quadrat' },
      { value: '6', label: 'Sechseck' },
      { value: '8', label: 'Achteck' },
    ],
    default: 'circle',
  },
  trigger: {
    kind: 'select',
    label: 'Auslöser',
    group: 'Ringe',
    options: [
      { value: 'beat', label: 'Beat' },
      { value: 'interval', label: 'Fester Takt' },
    ],
    default: 'beat',
  },
  interval: {
    kind: 'number',
    label: 'Abstand',
    group: 'Ringe',
    min: 0.1,
    max: 4,
    step: 0.05,
    default: 0.5,
    unit: 's',
    showIf: { key: 'trigger', values: ['interval'] },
  },
  maxRings: { kind: 'number', label: 'Max. Anzahl', group: 'Ringe', min: 1, max: 40, step: 1, default: 12 },
  startRadius: {
    kind: 'number',
    label: 'Startradius',
    group: 'Ringe',
    min: 0,
    max: 40,
    step: 0.5,
    default: 8,
    unit: '%',
  },
  growth: {
    essential: true,
    kind: 'number',
    label: 'Ausbreitung',
    group: 'Ringe',
    min: 5,
    max: 150,
    step: 1,
    default: 40,
    unit: '%/s',
  },
  lifetime: {
    essential: true,
    kind: 'number',
    label: 'Lebensdauer',
    group: 'Ringe',
    min: 0.2,
    max: 6,
    step: 0.1,
    default: 1.8,
    unit: 's',
  },
  lineWidth: {
    essential: true,
    kind: 'number',
    label: 'Linienstärke',
    group: 'Ringe',
    min: 0.5,
    max: 30,
    step: 0.5,
    default: 3,
  },
  spin: {
    kind: 'number',
    label: 'Drehung',
    group: 'Ringe',
    min: -360,
    max: 360,
    step: 1,
    default: 0,
    unit: '°/s',
  },
  fill: { kind: 'boolean', label: 'Gefüllt', group: 'Ringe', default: false },
  ...colorSchema,
  ...commonSchema,
});

interface Ring {
  age: number;
  angle: number;
}

export const ringsLayer = defineLayer({
  type: 'rings',
  label: 'Beat-Ringe',
  schema,
  create() {
    const palette = new Palette();
    const rings: Ring[] = [];
    let sinceSpawn = 0;

    return {
      draw({ ctx, frame, view, time, dt, alpha, random }, p) {
        for (const ring of rings) ring.age += dt;
        while (rings.length > 0 && rings[0].age > p.lifetime) rings.shift();

        sinceSpawn += dt;
        const spawn =
          p.trigger === 'beat' ? frame.beat : sinceSpawn >= p.interval;
        if (spawn) {
          sinceSpawn = p.trigger === 'interval' ? Math.min(sinceSpawn - p.interval, p.interval) : 0;
          rings.push({ age: 0, angle: random() * 2 * Math.PI });
        }
        while (rings.length > p.maxRings) rings.shift();
        if (rings.length === 0) return;

        palette.update(p, time);
        const { cx, cy, unit } = view;
        const min = Math.min(view.width, view.height);
        const sides = p.shape === 'circle' ? 0 : Number(p.shape);
        ctx.lineJoin = 'round';
        for (const ring of rings) {
          const t = Math.min(1, ring.age / p.lifetime);
          const radius = ((p.startRadius + p.growth * ring.age) / 100) * min;
          const path = new Path2D();
          if (sides === 0) path.arc(cx, cy, radius, 0, 2 * Math.PI);
          else {
            const rotation = ring.angle + ((p.spin * Math.PI) / 180) * ring.age;
            for (let k = 0; k <= sides; k++) {
              const a = rotation + (k / sides) * 2 * Math.PI;
              if (k === 0) path.moveTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
              else path.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
            }
            path.closePath();
          }
          ctx.globalAlpha = alpha * (1 - t) ** 1.5;
          const color = palette.at(t);
          if (p.fill) {
            ctx.fillStyle = color;
            ctx.fill(path);
          } else {
            ctx.strokeStyle = color;
            ctx.lineWidth = Math.max(1, p.lineWidth * unit * (1 - t * 0.5));
            ctx.stroke(path);
          }
        }
        ctx.globalAlpha = alpha;
      },
    };
  },
});
