// Wireframe meshes and their projection. Pure functions, so geometry and the perspective
// divide can be tested for finite output at every parameter extreme.

export const SOLID_OPTIONS = [
  { value: 'tetrahedron', label: 'Tetraeder' },
  { value: 'cube', label: 'Würfel' },
  { value: 'octahedron', label: 'Oktaeder' },
  { value: 'dodecahedron', label: 'Dodekaeder' },
  { value: 'icosahedron', label: 'Ikosaeder' },
  { value: 'sphere', label: 'Kugel (Geodäte)' },
  { value: 'torus', label: 'Torus' },
  { value: 'tesseract', label: 'Hyperwürfel (4D)' },
] as const;

export type SolidKind = (typeof SOLID_OPTIONS)[number]['value'];

export interface Mesh {
  /** Coordinates per vertex: 3 values, or 4 for the tesseract. */
  readonly vertices: Float32Array;
  readonly dimensions: 3 | 4;
  /** Vertex index pairs. */
  readonly edges: Uint16Array;
}

const PHI = (1 + Math.sqrt(5)) / 2;

function normalise(points: number[][]): number[][] {
  return points.map((p) => {
    const length = Math.hypot(...p);
    return p.map((v) => v / length);
  });
}

function signs(values: number[]): number[][] {
  // All sign combinations of the non-zero entries.
  let out: number[][] = [[]];
  for (const v of values) out = out.flatMap((prefix) => (v === 0 ? [[...prefix, 0]] : [[...prefix, v], [...prefix, -v]]));
  return out;
}

function cyclic(values: [number, number, number]): number[][] {
  const [a, b, c] = values;
  return [...signs([a, b, c]), ...signs([b, c, a]), ...signs([c, a, b])];
}

/** Edges are the pairs of vertices at the minimum distance (true for these solids). */
function shortestEdges(points: number[][]): [number, number][] {
  let min = Number.POSITIVE_INFINITY;
  const distance = (i: number, j: number) => Math.hypot(...points[i].map((v, k) => v - points[j][k]));
  for (let i = 0; i < points.length; i++) for (let j = i + 1; j < points.length; j++) min = Math.min(min, distance(i, j));
  const edges: [number, number][] = [];
  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) if (distance(i, j) < min * 1.001) edges.push([i, j]);
  }
  return edges;
}

function mesh(points: number[][], edges: [number, number][], dimensions: 3 | 4 = 3): Mesh {
  return { vertices: new Float32Array(points.flat()), dimensions, edges: new Uint16Array(edges.flat()) };
}

function geodesicSphere(): Mesh {
  const ico = normalise(cyclic([0, 1, PHI]));
  const icoEdges = shortestEdges(ico);
  const linked = new Set(icoEdges.map(([a, b]) => `${a},${b}`));
  const has = (a: number, b: number) => linked.has(a < b ? `${a},${b}` : `${b},${a}`);
  const faces: [number, number, number][] = [];
  for (const [a, b] of icoEdges) for (let c = b + 1; c < ico.length; c++) if (has(a, c) && has(b, c)) faces.push([a, b, c]);

  const points = [...ico];
  const midpoints = new Map<string, number>();
  const mid = (a: number, b: number) => {
    const key = a < b ? `${a},${b}` : `${b},${a}`;
    let index = midpoints.get(key);
    if (index === undefined) {
      index = points.push(normalise([points[a].map((v, k) => (v + points[b][k]) / 2)])[0]) - 1;
      midpoints.set(key, index);
    }
    return index;
  };
  const edges = new Set<string>();
  const add = (a: number, b: number) => edges.add(a < b ? `${a},${b}` : `${b},${a}`);
  for (const [a, b, c] of faces) {
    const ab = mid(a, b);
    const bc = mid(b, c);
    const ca = mid(c, a);
    for (const [x, y, z] of [
      [a, ab, ca],
      [ab, b, bc],
      [ca, bc, c],
      [ab, bc, ca],
    ]) {
      add(x, y);
      add(y, z);
      add(z, x);
    }
  }
  return mesh(points, [...edges].map((e) => e.split(',').map(Number) as [number, number]));
}

function torus(around = 24, tube = 12, major = 0.7, minor = 0.3): Mesh {
  const points: number[][] = [];
  const edges: [number, number][] = [];
  const index = (u: number, v: number) => ((u + around) % around) * tube + ((v + tube) % tube);
  for (let u = 0; u < around; u++) {
    const a = (u / around) * 2 * Math.PI;
    for (let v = 0; v < tube; v++) {
      const b = (v / tube) * 2 * Math.PI;
      const r = major + minor * Math.cos(b);
      points.push([r * Math.cos(a), minor * Math.sin(b), r * Math.sin(a)]);
      edges.push([index(u, v), index(u + 1, v)], [index(u, v), index(u, v + 1)]);
    }
  }
  return mesh(points, edges);
}

function tesseract(): Mesh {
  const points: number[][] = [];
  for (let i = 0; i < 16; i++) points.push([0, 1, 2, 3].map((bit) => ((i >> bit) & 1 ? 0.5 : -0.5)));
  const edges: [number, number][] = [];
  for (let i = 0; i < 16; i++) {
    for (let bit = 0; bit < 4; bit++) {
      const j = i ^ (1 << bit);
      if (j > i) edges.push([i, j]);
    }
  }
  return mesh(points, edges, 4);
}

export function buildMesh(kind: SolidKind): Mesh {
  switch (kind) {
    case 'tetrahedron': {
      const points = normalise([
        [1, 1, 1],
        [1, -1, -1],
        [-1, 1, -1],
        [-1, -1, 1],
      ]);
      return mesh(points, shortestEdges(points));
    }
    case 'cube': {
      const points = normalise(signs([1, 1, 1]));
      return mesh(points, shortestEdges(points));
    }
    case 'octahedron': {
      const points = cyclic([1, 0, 0]);
      return mesh(points, shortestEdges(points));
    }
    case 'dodecahedron': {
      const points = normalise([...signs([1, 1, 1]), ...cyclic([0, 1 / PHI, PHI])]);
      return mesh(points, shortestEdges(points));
    }
    case 'icosahedron': {
      const points = normalise(cyclic([0, 1, PHI]));
      return mesh(points, shortestEdges(points));
    }
    case 'sphere':
      return geodesicSphere();
    case 'torus':
      return torus();
    case 'tesseract':
      return tesseract();
  }
}

export interface Projection {
  /** Euler angles in radians, plus the 4D rotation angle for tesseracts. */
  readonly angles: readonly [number, number, number, number];
  /** Screen scale in pixels for a unit radius. */
  readonly scale: number;
  /** 0 = flat (orthographic) … 1 = strong perspective. */
  readonly perspective: number;
}

const NEAR = 0.25;

/**
 * Rotates and projects every vertex. `radial[i]` scales vertex i away from the center.
 * Writes x, y (pixels, relative to the center) and depth 0 (near) … 1 (far) per vertex.
 */
export function projectMesh(m: Mesh, radial: Float32Array, view: Projection, out: Float32Array): void {
  const [ax, ay, az, aw] = view.angles;
  const [sx, cx] = [Math.sin(ax), Math.cos(ax)];
  const [sy, cy] = [Math.sin(ay), Math.cos(ay)];
  const [sz, cz] = [Math.sin(az), Math.cos(az)];
  const [sw, cw] = [Math.sin(aw), Math.cos(aw)];
  const distance = 1.8 + (1 - Math.min(1, Math.max(0, view.perspective))) * 18;
  const count = m.vertices.length / m.dimensions;
  for (let i = 0; i < count; i++) {
    const o = i * m.dimensions;
    let x = m.vertices[o];
    let y = m.vertices[o + 1];
    let z = m.vertices[o + 2];
    if (m.dimensions === 4) {
      // Double rotation (xw and yz planes), then a perspective divide from 4D to 3D.
      let w = m.vertices[o + 3];
      [x, w] = [x * cw - w * sw, x * sw + w * cw];
      [y, z] = [y * cw - z * sw, y * sw + z * cw];
      const f = 1.5 / Math.max(NEAR, 2 - w);
      x *= f;
      y *= f;
      z *= f;
    }
    const r = Number.isFinite(radial[i]) ? radial[i] : 1;
    x *= r;
    y *= r;
    z *= r;
    [y, z] = [y * cx - z * sx, y * sx + z * cx];
    [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    [x, y] = [x * cz - y * sz, x * sz + y * cz];
    const depth = Math.max(NEAR, distance + z);
    const f = (view.scale * distance) / depth;
    out[i * 3] = x * f;
    out[i * 3 + 1] = y * f;
    out[i * 3 + 2] = Math.min(1, Math.max(0, (z + 1.2) / 2.4));
  }
}
