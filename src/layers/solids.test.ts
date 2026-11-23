import { describe, expect, test } from 'vitest';
import { SOLID_OPTIONS, buildMesh, projectMesh, type SolidKind } from './solids';

const counts: Record<SolidKind, [number, number]> = {
  tetrahedron: [4, 6],
  cube: [8, 12],
  octahedron: [6, 12],
  dodecahedron: [20, 30],
  icosahedron: [12, 30],
  sphere: [42, 120],
  torus: [288, 576],
  tesseract: [16, 32],
};

describe('buildMesh', () => {
  test.each(Object.entries(counts))('%s has the expected vertices and edges', (kind, [vertices, edges]) => {
    const mesh = buildMesh(kind as SolidKind);
    expect(mesh.vertices.length / mesh.dimensions).toBe(vertices);
    expect(mesh.edges.length / 2).toBe(edges);
    for (const index of mesh.edges) expect(index).toBeLessThan(vertices);
  });

  test.each(['tetrahedron', 'cube', 'octahedron', 'dodecahedron', 'icosahedron', 'sphere', 'tesseract'] as const)(
    '%s lies on the unit sphere',
    (kind) => {
      const mesh = buildMesh(kind);
      for (let i = 0; i < mesh.vertices.length; i += mesh.dimensions) {
        expect(Math.hypot(...mesh.vertices.subarray(i, i + mesh.dimensions))).toBeCloseTo(1, 5);
      }
    },
  );

  test('every selectable solid can be built', () => {
    for (const option of SOLID_OPTIONS) expect(buildMesh(option.value).edges.length).toBeGreaterThan(0);
  });
});

describe('projectMesh', () => {
  test('stays finite for every solid at the extremes of perspective, deformation and rotation', () => {
    for (const option of SOLID_OPTIONS) {
      const mesh = buildMesh(option.value);
      const count = mesh.vertices.length / mesh.dimensions;
      const out = new Float32Array(count * 3);
      for (const perspective of [0, 1]) {
        for (const r of [0, 1, 3.5, Number.NaN]) {
          for (const angle of [0, 1.3, -7]) {
            projectMesh(mesh, new Float32Array(count).fill(r), { angles: [angle, angle, angle, angle], scale: 500, perspective }, out);
            for (const v of out) expect(Number.isFinite(v)).toBe(true);
            for (let i = 2; i < out.length; i += 3) {
              expect(out[i]).toBeGreaterThanOrEqual(0);
              expect(out[i]).toBeLessThanOrEqual(1);
            }
          }
        }
      }
    }
  });

  test('without rotation and perspective a unit vertex lands one scale unit away', () => {
    const mesh = buildMesh('octahedron');
    const out = new Float32Array(18);
    projectMesh(mesh, new Float32Array(6).fill(1), { angles: [0, 0, 0, 0], scale: 100, perspective: 0 }, out);
    // Vertex 0 is (1, 0, 0): straight to the right, depth exactly in the middle.
    expect(out[0]).toBeCloseTo(100, 3);
    expect(out[1]).toBeCloseTo(0, 3);
    expect(out[2]).toBeCloseTo(0.5, 3);
  });
});
