import { describe, expect, it } from 'vitest';
import { layoutCarepath } from './carepathLayout.js';

describe('Carepath measured multigraph layout', () => {
  it('keeps declared nodes, self-loops, parallel edges, cycles and disconnected nodes', () => {
    const nodes = ['__proto__', 'constructor', 'isolated'].map((id) => ({
      id,
      label: id,
      width: 130,
      height: 48,
    }));
    const edges = [
      { source: '__proto__', target: 'constructor', label: 'First' },
      { source: '__proto__', target: 'constructor', label: 'Second' },
      { source: 'constructor', target: '__proto__', label: 'Return' },
      { source: '__proto__', target: '__proto__', label: 'Again' },
    ].map((edge) => ({ ...edge, width: 80, height: 36 }));
    const before = JSON.stringify({ nodes, edges });
    const result = layoutCarepath(nodes, edges);
    expect(result.nodes.map((node) => node.id)).toEqual(nodes.map((node) => node.id));
    expect(result.edges.map(({ source, target, label }) => ({ source, target, label }))).toEqual(
      edges.map(({ source, target, label }) => ({ source, target, label }))
    );
    expect(JSON.stringify({ nodes, edges })).toBe(before);
    expect(layoutCarepath(nodes, edges)).toEqual(result);
    for (const edge of result.edges) {
      expect(edge.points.length).toBeGreaterThanOrEqual(2);
      for (const [id, point] of [
        [edge.source, edge.points[0]],
        [edge.target, edge.points.at(-1)!],
      ] as const) {
        const node = result.nodes.find((candidate) => candidate.id === id)!;
        const dx = Math.abs(point.x - node.x);
        const dy = Math.abs(point.y - node.y);
        expect(dx).toBeLessThanOrEqual(node.width / 2 + 1e-8);
        expect(dy).toBeLessThanOrEqual(node.height / 2 + 1e-8);
        expect(
          Math.min(Math.abs(dx - node.width / 2), Math.abs(dy - node.height / 2))
        ).toBeLessThan(1e-8);
      }
      expect(edge.labelBox).toMatchObject({ width: 80, height: 36 });
    }
    const boxes = [...result.nodes, ...result.edges.map((edge) => edge.labelBox!)];
    boxes.forEach((a, index) => {
      expect([a.x, a.y, a.width, a.height].every(Number.isFinite)).toBe(true);
      for (const b of boxes.slice(index + 1)) {
        expect(
          Math.abs(a.x - b.x) >= (a.width + b.width) / 2 ||
            Math.abs(a.y - b.y) >= (a.height + b.height) / 2
        ).toBe(true);
      }
    });
  });

  it('supports the empty graph and edges without labels', () => {
    expect(layoutCarepath([], [])).toEqual({ nodes: [], edges: [] });
    const result = layoutCarepath(
      [{ id: 'a', label: '', width: 32, height: 32 }],
      [{ source: 'a', target: 'a', label: '', width: 0, height: 0 }]
    );
    expect(result.edges[0].labelBox).toBeUndefined();
    expect(result.edges[0].points.length).toBeGreaterThan(2);
  });

  it('rejects missing endpoints and nonfinite measured dimensions', () => {
    expect(() =>
      layoutCarepath([{ id: 'a', label: 'A', width: Number.NaN, height: 30 }], [])
    ).toThrow(/dimensions/);
    expect(() =>
      layoutCarepath(
        [{ id: 'a', label: 'A', width: 30, height: 30 }],
        [{ source: 'a', target: 'missing', label: '', width: 0, height: 0 }]
      )
    ).toThrow(/endpoint/);
  });
});
