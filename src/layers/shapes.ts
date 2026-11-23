// Shared outlines for geometric figures. Outlines are pure functions of their parameters
// (unit outer radius, pointing up) so they can be tested and cached.

export const SHAPE_OPTIONS = [
  { value: 'circle', label: 'Kreis' },
  { value: 'polygon', label: 'Vieleck' },
  { value: 'star', label: 'Stern' },
  { value: 'flower', label: 'Blüte' },
  { value: 'superformula', label: 'Superformel' },
] as const;

export type ShapeKind = (typeof SHAPE_OPTIONS)[number]['value'];

export interface ShapeSpec {
  readonly kind: ShapeKind;
  /** Corners, star points, petals, or the superformula's rotational symmetry. */
  readonly sides: number;
  /** Star inner radius or flower petal depth, 0..1. */
  readonly inner: number;
  /** Superformula exponents (n1, and n2 = n3). */
  readonly n1: number;
  readonly n2: number;
}

const CURVE_SAMPLES = 120;
const CACHE_LIMIT = 128;
const cache = new Map<string, Float32Array | null>();

const clampInt = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : lo);
const clamp = (v: number, lo: number, hi: number) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : lo);

function polar(radii: Float64Array, offset = -Math.PI / 2): Float32Array {
  const n = radii.length;
  const out = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const a = offset + (i / n) * 2 * Math.PI;
    out[i * 2] = Math.cos(a) * radii[i];
    out[i * 2 + 1] = Math.sin(a) * radii[i];
  }
  return out;
}

function build(spec: ShapeSpec): Float32Array | null {
  switch (spec.kind) {
    case 'circle':
      return null;
    case 'polygon':
      return polar(new Float64Array(clampInt(spec.sides, 3, 32)).fill(1));
    case 'star': {
      const points = clampInt(spec.sides, 2, 32);
      const inner = clamp(spec.inner, 0.05, 1);
      const radii = new Float64Array(points * 2);
      for (let i = 0; i < radii.length; i++) radii[i] = i % 2 === 0 ? 1 : inner;
      return polar(radii);
    }
    case 'flower': {
      const petals = clampInt(spec.sides, 1, 32);
      const depth = 1 - clamp(spec.inner, 0, 1);
      const radii = new Float64Array(CURVE_SAMPLES);
      for (let i = 0; i < radii.length; i++) {
        const theta = (i / radii.length) * 2 * Math.PI;
        radii[i] = 1 - depth + depth * Math.abs(Math.cos((petals * theta) / 2));
      }
      return polar(radii);
    }
    case 'superformula': {
      // r(θ) = (|cos(mθ/4)|^n2 + |sin(mθ/4)|^n2)^(-1/n1), normalised to an outer radius of 1.
      const m = clampInt(spec.sides, 1, 32);
      const n1 = clamp(spec.n1, 0.2, 20);
      const n2 = clamp(spec.n2, 0.2, 20);
      const radii = new Float64Array(CURVE_SAMPLES);
      let max = 0;
      for (let i = 0; i < radii.length; i++) {
        const q = (m * ((i / radii.length) * 2 * Math.PI)) / 4;
        const r = (Math.abs(Math.cos(q)) ** n2 + Math.abs(Math.sin(q)) ** n2) ** (-1 / n1);
        radii[i] = Number.isFinite(r) ? r : 0;
        max = Math.max(max, radii[i]);
      }
      if (!(max > 0) || !Number.isFinite(max)) return null;
      for (let i = 0; i < radii.length; i++) radii[i] /= max;
      return polar(radii);
    }
  }
}

/** Unit outline as [x0, y0, x1, y1, …]; null means a perfect circle. */
export function shapeOutline(spec: ShapeSpec): Float32Array | null {
  const key = `${spec.kind}|${spec.sides}|${spec.inner}|${spec.n1}|${spec.n2}`;
  let outline = cache.get(key);
  if (outline === undefined) {
    if (cache.size >= CACHE_LIMIT) cache.clear();
    outline = build(spec);
    cache.set(key, outline);
  }
  return outline;
}

/** Appends a closed figure to `path`. */
export function addShape(
  path: Path2D,
  outline: Float32Array | null,
  x: number,
  y: number,
  radius: number,
  rotation: number,
): void {
  if (!outline) {
    path.moveTo(x + radius, y);
    path.arc(x, y, radius, 0, 2 * Math.PI);
    return;
  }
  const c = Math.cos(rotation) * radius;
  const s = Math.sin(rotation) * radius;
  path.moveTo(x + outline[0] * c - outline[1] * s, y + outline[0] * s + outline[1] * c);
  for (let i = 2; i < outline.length; i += 2) {
    path.lineTo(x + outline[i] * c - outline[i + 1] * s, y + outline[i] * s + outline[i + 1] * c);
  }
  path.closePath();
}
