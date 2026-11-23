import { defineSchema } from '../params/schema';
import { Palette } from '../render/palette';
import { colorSchema, commonSchema, frequencyRange, frequencySchema } from './common';
import { SOLID_OPTIONS, buildMesh, projectMesh, type Mesh, type SolidKind } from './solids';
import { defineLayer } from './types';

const schema = defineSchema({
  solid: { kind: 'select', label: 'Körper', group: 'Körper', options: SOLID_OPTIONS, default: 'icosahedron', essential: true },
  size: { kind: 'number', label: 'Größe', group: 'Körper', min: 5, max: 60, step: 0.5, default: 28, unit: '%', fixed: true, essential: true },
  copies: {
    essential: true,
    kind: 'number',
    label: 'Ineinander',
    group: 'Körper',
    min: 1,
    max: 5,
    step: 1,
    default: 1,
    hint: 'Weitere, kleinere Kopien, die sich anders drehen.',
  },
  perspective: {
    kind: 'number',
    label: 'Perspektive',
    group: 'Körper',
    min: 0,
    max: 1,
    step: 0.05,
    default: 0.5,
    hint: '0 = flach, 1 = starke Tiefe.',
  },
  // Fixed: randomizing both off would leave nothing to see.
  edges: { kind: 'boolean', label: 'Kanten', group: 'Linien und Punkte', default: true, fixed: true },
  lineWidth: {
    kind: 'number',
    label: 'Linienstärke',
    group: 'Linien und Punkte',
    min: 0.5,
    max: 12,
    step: 0.5,
    default: 2,
    showIf: { key: 'edges', values: [true] },
  },
  dots: { kind: 'boolean', label: 'Ecken als Punkte', group: 'Linien und Punkte', default: false, fixed: true },
  dotSize: {
    kind: 'number',
    label: 'Punktgröße',
    group: 'Linien und Punkte',
    min: 0.5,
    max: 20,
    step: 0.5,
    default: 3,
    showIf: { key: 'dots', values: [true] },
  },
  depthFade: {
    kind: 'number',
    label: 'Tiefenabblendung',
    group: 'Linien und Punkte',
    min: 0,
    max: 1,
    step: 0.05,
    default: 0.6,
    hint: 'Hintere Kanten werden dunkler.',
  },
  rotX: { kind: 'number', label: 'Drehung X', group: 'Bewegung', min: -180, max: 180, step: 1, default: 12, unit: '°/s' },
  rotY: { kind: 'number', label: 'Drehung Y', group: 'Bewegung', min: -180, max: 180, step: 1, default: 20, unit: '°/s' },
  rotZ: { kind: 'number', label: 'Drehung Z', group: 'Bewegung', min: -180, max: 180, step: 1, default: 0, unit: '°/s' },
  rot4d: {
    kind: 'number',
    label: '4D-Drehung',
    group: 'Bewegung',
    min: -180,
    max: 180,
    step: 1,
    default: 30,
    unit: '°/s',
    hint: 'Dreht den Hyperwürfel durch die vierte Dimension – er stülpt sich scheinbar um.',
    showIf: { key: 'solid', values: ['tesseract'] },
  },
  spinReact: {
    kind: 'number',
    label: 'Tempo durch Musik',
    group: 'Audio',
    min: 0,
    max: 3,
    step: 0.05,
    default: 0.5,
    hint: 'Lauter = schnellere Drehung.',
  },
  deform: {
    essential: true,
    kind: 'number',
    label: 'Verformung',
    group: 'Audio',
    min: 0,
    max: 1.5,
    step: 0.05,
    default: 0.3,
    hint: 'Jede Ecke folgt einem Frequenzband.',
  },
  explode: { kind: 'number', label: 'Beat-Explosion', group: 'Audio', min: 0, max: 1, step: 0.05, default: 0.3 },
  ...frequencySchema(40, 12000),
  ...colorSchema,
  ...commonSchema,
});

const TAU = 2 * Math.PI;
const RAD = Math.PI / 180;
const DEPTH_BUCKETS = 6;
const MAX_BANDS = 64;

export const solidLayer = defineLayer({
  type: 'solid',
  label: '3D-Körper',
  schema,
  create() {
    const palette = new Palette();
    let mesh: Mesh = buildMesh('icosahedron');
    let kind: SolidKind = 'icosahedron';
    const angles = [0, 0, 0, 0];
    let radial = new Float32Array(0);
    let projected = new Float32Array(0);
    const edgePaths: Path2D[] = [];
    const dotPaths: Path2D[] = [];

    return {
      draw({ ctx, frame, view, time, dt, alpha }, p) {
        if (p.solid !== kind) {
          kind = p.solid;
          mesh = buildMesh(kind);
        }
        const count = mesh.vertices.length / mesh.dimensions;
        if (radial.length !== count) {
          radial = new Float32Array(count);
          projected = new Float32Array(count * 3);
        }
        const tempo = dt * (1 + p.spinReact * frame.level);
        angles[0] = (angles[0] + p.rotX * RAD * tempo) % TAU;
        angles[1] = (angles[1] + p.rotY * RAD * tempo) % TAU;
        angles[2] = (angles[2] + p.rotZ * RAD * tempo) % TAU;
        angles[3] = (angles[3] + p.rot4d * RAD * tempo) % TAU;
        palette.update(p, time);

        const [lo, hi] = frequencyRange(p.fMin, p.fMax);
        const bandCount = Math.min(count, MAX_BANDS);
        const bands = frame.bands(bandCount, lo, hi);
        const burst = p.explode * frame.beatPulse;
        for (let i = 0; i < count; i++) radial[i] = 1 + p.deform * bands[i % bandCount] + burst;

        const min = Math.min(view.width, view.height);
        const lineWidth = Math.max(1, p.lineWidth * view.unit);
        const dotSize = Math.max(1, p.dotSize * view.unit);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';

        for (let copy = 0; copy < p.copies; copy++) {
          // Nested copies shrink and turn at their own pace, which reads as depth.
          const shrink = 1 - copy / (p.copies + 0.5);
          projectMesh(
            mesh,
            radial,
            {
              angles: [angles[0] * (1 + copy * 0.35), angles[1] * (1 - copy * 0.3), angles[2] + copy * 0.6, angles[3] * (1 + copy * 0.2)],
              scale: (p.size / 100) * min * shrink,
              perspective: p.perspective,
            },
            projected,
          );
          for (let b = 0; b < DEPTH_BUCKETS; b++) {
            edgePaths[b] = new Path2D();
            dotPaths[b] = new Path2D();
          }
          const bucket = (depth: number) => Math.min(DEPTH_BUCKETS - 1, Math.floor(depth * DEPTH_BUCKETS));
          if (p.edges) {
            for (let e = 0; e < mesh.edges.length; e += 2) {
              const a = mesh.edges[e] * 3;
              const c = mesh.edges[e + 1] * 3;
              const path = edgePaths[bucket((projected[a + 2] + projected[c + 2]) / 2)];
              path.moveTo(view.cx + projected[a], view.cy + projected[a + 1]);
              path.lineTo(view.cx + projected[c], view.cy + projected[c + 1]);
            }
          }
          if (p.dots) {
            for (let i = 0; i < count; i++) {
              const x = view.cx + projected[i * 3];
              const y = view.cy + projected[i * 3 + 1];
              const path = dotPaths[bucket(projected[i * 3 + 2])];
              path.moveTo(x + dotSize, y);
              path.arc(x, y, dotSize, 0, TAU);
            }
          }
          // Far buckets first, so nearer edges are drawn on top.
          for (let b = DEPTH_BUCKETS - 1; b >= 0; b--) {
            const t = (b + 0.5) / DEPTH_BUCKETS;
            const color = palette.at(t);
            ctx.globalAlpha = alpha * (1 - p.depthFade * t) * (1 - copy * 0.15);
            if (p.edges) {
              ctx.strokeStyle = color;
              ctx.lineWidth = lineWidth;
              ctx.stroke(edgePaths[b]);
            }
            if (p.dots) {
              ctx.fillStyle = color;
              ctx.fill(dotPaths[b]);
            }
          }
        }
        ctx.globalAlpha = alpha;
      },
    };
  },
});
