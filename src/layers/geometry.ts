import { defineSchema } from '../params/schema';
import { Palette } from '../render/palette';
import { colorSchema, commonSchema, frequencyRange, frequencySchema } from './common';
import { SHAPE_OPTIONS, addShape, shapeOutline } from './shapes';
import { defineLayer } from './types';

const CORNERED = ['polygon', 'star', 'flower', 'superformula'];
const MORPHABLE = ['star', 'flower', 'superformula'];

const schema = defineSchema({
  shape: { kind: 'select', label: 'Form', group: 'Form', options: SHAPE_OPTIONS, default: 'polygon', essential: true },
  sides: {
    essential: true,
    kind: 'number',
    label: 'Ecken / Zacken',
    group: 'Form',
    min: 1,
    max: 16,
    step: 1,
    default: 6,
    showIf: { key: 'shape', values: CORNERED },
  },
  inner: {
    kind: 'number',
    label: 'Innenradius',
    group: 'Form',
    min: 0.1,
    max: 0.95,
    step: 0.01,
    default: 0.5,
    showIf: { key: 'shape', values: ['star', 'flower'] },
  },
  n1: {
    kind: 'number',
    label: 'Wölbung',
    group: 'Form',
    min: 0.2,
    max: 20,
    step: 0.1,
    default: 1,
    hint: 'Klein: spitz und sternförmig. Groß: rund und weich.',
    showIf: { key: 'shape', values: ['superformula'] },
  },
  n2: {
    kind: 'number',
    label: 'Kantenform',
    group: 'Form',
    min: 0.2,
    max: 20,
    step: 0.1,
    default: 1,
    showIf: { key: 'shape', values: ['superformula'] },
  },
  style: {
    kind: 'select',
    label: 'Stil',
    group: 'Form',
    options: [
      { value: 'outline', label: 'Kontur' },
      { value: 'fill', label: 'Fläche' },
      { value: 'both', label: 'Beides' },
    ],
    default: 'outline',
  },
  lineWidth: {
    kind: 'number',
    label: 'Linienstärke',
    group: 'Form',
    min: 0.5,
    max: 20,
    step: 0.5,
    default: 3,
    showIf: { key: 'style', values: ['outline', 'both'] },
  },
  arrangement: {
    essential: true,
    kind: 'select',
    label: 'Anordnung',
    group: 'Anordnung',
    options: [
      { value: 'single', label: 'Einzeln' },
      { value: 'ring', label: 'Kreis' },
      { value: 'spiral', label: 'Spirale' },
      { value: 'grid', label: 'Raster' },
      { value: 'nested', label: 'Ineinander (Tunnel)' },
    ],
    default: 'ring',
    fixed: true,
  },
  count: {
    essential: true,
    kind: 'number',
    label: 'Anzahl',
    group: 'Anordnung',
    min: 2,
    max: 200,
    step: 1,
    default: 12,
    showIf: { key: 'arrangement', values: ['ring', 'spiral', 'grid', 'nested'] },
  },
  size: {
    essential: true,
    kind: 'number',
    label: 'Größe',
    group: 'Anordnung',
    min: 0.5,
    max: 60,
    step: 0.5,
    default: 6,
    unit: '%',
    fixed: true,
    hint: 'Bei „Ineinander“ die Größe der äußersten Figur.',
  },
  spread: {
    kind: 'number',
    label: 'Ausdehnung',
    group: 'Anordnung',
    min: 2,
    max: 60,
    step: 0.5,
    default: 30,
    unit: '%',
    fixed: true,
    showIf: { key: 'arrangement', values: ['ring', 'spiral', 'grid'] },
  },
  turns: {
    kind: 'number',
    label: 'Windungen',
    group: 'Anordnung',
    min: 0.25,
    max: 8,
    step: 0.25,
    default: 2,
    showIf: { key: 'arrangement', values: ['spiral'] },
  },
  sizeRamp: {
    kind: 'number',
    label: 'Größenverlauf',
    group: 'Anordnung',
    min: -1,
    max: 1,
    step: 0.05,
    default: 0,
    hint: 'Figuren werden entlang der Anordnung kleiner oder größer.',
  },
  spin: {
    essential: true,
    kind: 'number',
    label: 'Drehung der Figuren',
    group: 'Bewegung',
    min: -360,
    max: 360,
    step: 1,
    default: 20,
    unit: '°/s',
  },
  orbit: {
    kind: 'number',
    label: 'Drehung der Anordnung',
    group: 'Bewegung',
    min: -180,
    max: 180,
    step: 1,
    default: 8,
    unit: '°/s',
  },
  twist: {
    kind: 'number',
    label: 'Versatz je Figur',
    group: 'Bewegung',
    min: -45,
    max: 45,
    step: 0.5,
    default: 0,
    unit: '°',
    hint: 'Dreht jede Figur ein Stück weiter als die vorige – ergibt Wirbel.',
  },
  wave: {
    kind: 'number',
    label: 'Welle',
    group: 'Bewegung',
    min: 0,
    max: 1,
    step: 0.05,
    default: 0,
    hint: 'Eine Welle läuft durch die Anordnung.',
  },
  waveSpeed: { kind: 'number', label: 'Wellen-Tempo', group: 'Bewegung', min: 0.1, max: 5, step: 0.1, default: 1 },
  morph: {
    kind: 'number',
    label: 'Morphen',
    group: 'Bewegung',
    min: 0,
    max: 1,
    step: 0.05,
    default: 0,
    hint: 'Die Form atmet: Innenradius bzw. Wölbung schwingen.',
    showIf: { key: 'shape', values: MORPHABLE },
  },
  morphSpeed: {
    kind: 'number',
    label: 'Morph-Tempo',
    group: 'Bewegung',
    min: 0.1,
    max: 4,
    step: 0.1,
    default: 0.5,
    showIf: { key: 'shape', values: MORPHABLE },
  },
  react: {
    kind: 'select',
    label: 'Reagiert auf',
    group: 'Audio',
    options: [
      { value: 'spectrum', label: 'Spektrum (jede Figur ein Band)' },
      { value: 'bass', label: 'Bass' },
      { value: 'mid', label: 'Mitten' },
      { value: 'treble', label: 'Höhen' },
      { value: 'level', label: 'Gesamtpegel' },
      { value: 'beat', label: 'Beat' },
    ],
    default: 'spectrum',
  },
  target: {
    kind: 'select',
    label: 'Wirkt auf',
    group: 'Audio',
    options: [
      { value: 'size', label: 'Größe' },
      { value: 'distance', label: 'Abstand zur Mitte' },
      { value: 'rotation', label: 'Drehung' },
      { value: 'brightness', label: 'Helligkeit' },
    ],
    default: 'size',
  },
  amount: { kind: 'number', label: 'Stärke', group: 'Audio', min: 0, max: 3, step: 0.05, default: 1 },
  ...frequencySchema(40, 12000),
  ...colorSchema,
  ...commonSchema,
});

const TAU = 2 * Math.PI;
const RAD = Math.PI / 180;

export const geometryLayer = defineLayer({
  type: 'geometry',
  label: 'Geometrie',
  schema,
  create() {
    const palette = new Palette();
    let orbit = 0;
    let spin = 0;
    let wavePhase = 0;
    let morphPhase = 0;

    return {
      draw({ ctx, frame, view, time, dt, alpha }, p) {
        orbit = (orbit + p.orbit * RAD * dt) % TAU;
        spin = (spin + p.spin * RAD * dt) % TAU;
        wavePhase = (wavePhase + p.waveSpeed * TAU * dt) % TAU;
        morphPhase = (morphPhase + p.morphSpeed * TAU * dt) % TAU;
        palette.update(p, time);

        const count = p.arrangement === 'single' ? 1 : p.count;
        const [lo, hi] = frequencyRange(p.fMin, p.fMax);
        const bands = p.react === 'spectrum' ? frame.bands(count, lo, hi) : null;
        const shared =
          p.react === 'bass'
            ? frame.bass
            : p.react === 'mid'
              ? frame.mid
              : p.react === 'treble'
                ? frame.treble
                : p.react === 'beat'
                  ? frame.beatPulse
                  : frame.level;

        const breathe = p.morph * Math.sin(morphPhase);
        const outline = shapeOutline({
          kind: p.shape,
          sides: p.sides,
          inner: Math.min(0.98, Math.max(0.05, p.inner * (1 + 0.6 * breathe))),
          n1: Math.max(0.2, p.n1 * (1 + 0.8 * breathe)),
          n2: p.n2,
        });

        const { cx, cy, unit } = view;
        const min = Math.min(view.width, view.height);
        const size = (p.size / 100) * min;
        const spread = (p.spread / 100) * min;
        const cols = p.arrangement === 'grid' ? Math.ceil(Math.sqrt((count * view.width) / view.height)) : 1;
        const rows = Math.ceil(count / cols);
        const cell = (2 * spread) / Math.max(cols, rows);
        const lineWidth = Math.max(1, p.lineWidth * unit);
        const stroke = p.style !== 'fill';
        const fill = p.style !== 'outline';
        ctx.lineJoin = 'round';

        for (let i = 0; i < count; i++) {
          const t = count > 1 ? i / (count - 1) : 0;
          const level = (bands ? bands[i] : shared) * p.amount;
          const wave = p.wave * Math.sin(wavePhase - t * TAU);
          let radius = size * Math.max(0, 1 + p.sizeRamp * (2 * t - 1));
          let distance = 0;
          let angle = 0;
          let x = cx;
          let y = cy;

          switch (p.arrangement) {
            case 'ring':
              angle = orbit + (i / count) * TAU;
              distance = spread * (1 + 0.3 * wave);
              break;
            case 'spiral':
              angle = orbit + t * p.turns * TAU;
              distance = spread * (0.05 + 0.95 * t) * (1 + 0.3 * wave);
              break;
            case 'grid': {
              const gx = ((i % cols) - (cols - 1) / 2) * cell;
              const gy = (Math.floor(i / cols) - (rows - 1) / 2) * cell + wave * cell * 0.5;
              x = cx + gx * Math.cos(orbit) - gy * Math.sin(orbit);
              y = cy + gx * Math.sin(orbit) + gy * Math.cos(orbit);
              break;
            }
            case 'nested':
              radius = size * ((i + 1) / count) * Math.max(0, 1 + p.sizeRamp * (2 * t - 1)) * (1 + 0.15 * wave);
              angle = orbit;
              break;
            default:
              radius *= 1 + 0.3 * wave;
              angle = orbit;
          }

          let rotation = spin + p.twist * RAD * i;
          let brightness = 1;
          if (p.target === 'size') radius *= 1 + level;
          else if (p.target === 'rotation') rotation += level * Math.PI;
          else if (p.target === 'brightness') brightness = Math.min(1, 0.15 + level);
          else if (distance > 0) distance *= 1 + level;
          else radius *= 1 + level;

          if (p.arrangement === 'ring' || p.arrangement === 'spiral') {
            x = cx + Math.cos(angle) * distance;
            y = cy + Math.sin(angle) * distance;
            rotation += angle + Math.PI / 2; // figures face outwards
          } else if (p.arrangement !== 'grid') {
            rotation += angle;
          }
          if (radius < 0.5) continue;

          const path = new Path2D();
          addShape(path, outline, x, y, radius, rotation);
          const color = palette.at(t);
          if (fill) {
            ctx.globalAlpha = alpha * brightness * (stroke ? 0.35 : 1);
            ctx.fillStyle = color;
            ctx.fill(path);
          }
          if (stroke) {
            ctx.globalAlpha = alpha * brightness;
            ctx.strokeStyle = color;
            ctx.lineWidth = lineWidth;
            ctx.stroke(path);
          }
        }
        ctx.globalAlpha = alpha;
      },
    };
  },
});
