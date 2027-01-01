import { describe, expect, it } from 'vitest';
import {
  auditGeometry,
  bounds,
  contains,
  perimeterDistance,
  polygonsOverlap,
  polygonContains,
} from '../scripts/lib/geometry-core.js';
import type { GeometrySample, Point } from '../scripts/lib/browser-contracts.js';
import { auditContrast } from '../scripts/lib/quality-core.js';

const rectangle = (x: number, y: number, width: number, height: number): Point[] => [
  { x, y },
  { x: x + width, y },
  { x: x + width, y: y + height },
  { x, y: y + height },
];
function sample(): GeometrySample {
  const left = rectangle(0, 0, 80, 40);
  const right = rectangle(120, 0, 80, 40);
  const label = rectangle(5, 5, 30, 15);
  return {
    viewBox: { x: 0, y: 0, width: 210, height: 50 },
    nodes: [
      {
        id: 'a',
        nodeId: 'a',
        ancestors: [],
        polygon: left,
        bounds: bounds(left),
        fill: 'rgb(255,255,255)',
        opacity: 1,
        approximate: false,
      },
      {
        id: 'b',
        nodeId: 'b',
        ancestors: [],
        polygon: right,
        bounds: bounds(right),
        fill: 'rgb(255,255,255)',
        opacity: 1,
        approximate: false,
      },
    ],
    labels: [
      {
        id: 'text',
        nodeId: 'a',
        text: 'Label',
        polygon: label,
        bounds: bounds(label),
        fill: 'rgb(0,0,0)',
        opacity: 1,
        fontSize: 16,
        fontWeight: 400,
      },
    ],
    edges: [
      {
        id: 'edge',
        source: 'a',
        target: 'b',
        start: { x: 80, y: 20 },
        end: { x: 120, y: 20 },
      },
    ],
    pageBackground: 'rgb(255,255,255)',
    svgBackground: 'rgba(0,0,0,0)',
    unsupported: [],
  };
}

function ownedLabelSample(): GeometrySample {
  const data = sample();
  const viewport = rectangle(-10, -40, 230, 120);
  data.viewport = { svgId: 'diagram', polygon: viewport, bounds: bounds(viewport) };
  const edge = rectangle(90, 45, 20, 15);
  const title = rectangle(0, -30, 200, 15);
  data.labels.push(
    {
      ...data.labels[0],
      id: 'edge-label',
      nodeId: null,
      owner: { kind: 'edge', id: 'edge' },
      text: 'Edge',
      polygon: edge,
      bounds: bounds(edge),
    },
    {
      ...data.labels[0],
      id: 'title-label',
      nodeId: null,
      owner: { kind: 'title', id: 'diagram' },
      text: 'Title',
      polygon: title,
      bounds: bounds(title),
    }
  );
  return data;
}

describe('geometry audit', () => {
  describe('explicit label ownership', () => {
    const fixture = {
      id: 'owned-labels',
      source: 'synthetic',
      minNodes: 2,
      minLabels: 3,
      minEdges: 1,
    };

    it('accepts genuine node, edge and diagram-title owners without inventing node shapes', () => {
      const data = ownedLabelSample();
      expect(data.nodes).toHaveLength(2);
      expect(data.labels).toHaveLength(3);
      expect(auditGeometry(data, fixture)).toEqual([]);
    });

    it.each([
      ['missing edge', 1, { kind: 'edge', id: 'absent' }],
      ['wrong diagram', 2, { kind: 'title', id: 'another-diagram' }],
      ['unknown owner kind', 1, { kind: 'caption', id: 'edge' }],
      ['empty owner identifier', 1, { kind: 'edge', id: '' }],
    ] as const)('rejects %s ownership', (_name, index, owner) => {
      const data = ownedLabelSample();
      Object.assign(data.labels[index], { owner });
      expect(
        auditGeometry(data, fixture).some(
          (failure) =>
            failure.code === 'INVALID_LABEL_OWNER' &&
            failure.details?.label === data.labels[index].id
        )
      ).toBe(true);
    });

    it.each(['edge', 'title'] as const)(
      'rejects explicit %s ownership on a label already inside a node',
      (kind) => {
        const data = ownedLabelSample();
        data.labels[0].owner = { kind, id: kind === 'edge' ? 'edge' : 'diagram' };
        expect(
          auditGeometry(data, fixture).some(
            (failure) => failure.code === 'INVALID_LABEL_OWNER' && failure.details?.label === 'text'
          )
        ).toBe(true);
      }
    );

    it('does not accept missing viewport evidence for non-node labels', () => {
      const data = ownedLabelSample();
      delete data.viewport;
      expect(
        auditGeometry(data, fixture).some((failure) => failure.code === 'INVALID_VIEWPORT')
      ).toBe(true);
    });

    it('rejects nonfinite viewport geometry', () => {
      const data = ownedLabelSample();
      data.viewport!.polygon[0].x = NaN;
      expect(
        auditGeometry(data, fixture).some((failure) => failure.code === 'INVALID_VIEWPORT')
      ).toBe(true);
    });

    it.each([1, 2])('detects subpixel viewport clipping for non-node label %i', (index) => {
      const data = ownedLabelSample();
      data.labels[index].polygon = rectangle(219.99, 60, 0.02, 5);
      data.labels[index].bounds = bounds(data.labels[index].polygon);
      expect(
        auditGeometry(data, fixture).some(
          (failure) =>
            failure.code === 'LABEL_VIEWPORT_OVERFLOW' &&
            failure.details?.label === data.labels[index].id
        )
      ).toBe(true);
    });

    it('uses the transformed viewport polygon rather than its axis-aligned bounds', () => {
      const data = ownedLabelSample();
      const viewport = [
        { x: 100, y: -180 },
        { x: 300, y: 20 },
        { x: 100, y: 220 },
        { x: -100, y: 20 },
      ];
      data.viewport = { svgId: 'diagram', polygon: viewport, bounds: bounds(viewport) };
      data.labels[1].polygon = rectangle(270, 190, 10, 10);
      data.labels[1].bounds = bounds(data.labels[1].polygon);
      expect(
        auditGeometry(data, fixture).some(
          (failure) =>
            failure.code === 'LABEL_VIEWPORT_OVERFLOW' && failure.details?.label === 'edge-label'
        )
      ).toBe(true);
    });

    it.each([
      [1, 10, 'a'],
      [2, 130, 'b'],
    ] as const)('rejects non-node label %i placed over a real node shape', (index, x, node) => {
      const data = ownedLabelSample();
      data.labels[index].polygon = rectangle(x, 25, 20, 10);
      data.labels[index].bounds = bounds(data.labels[index].polygon);
      expect(
        auditGeometry(data, fixture).some(
          (failure) =>
            failure.code === 'LABEL_NODE_OVERLAP' &&
            failure.details?.label === data.labels[index].id &&
            failure.details?.node === node
        )
      ).toBe(true);
    });

    it('keeps edge and title labels in the common label-overlap audit', () => {
      const data = ownedLabelSample();
      data.labels[1].polygon = [...data.labels[2].polygon];
      data.labels[1].bounds = bounds(data.labels[1].polygon);
      expect(auditGeometry(data, fixture).some((failure) => failure.code === 'LABEL_OVERLAP')).toBe(
        true
      );
    });

    it.each([1, 2])(
      'does not pass uncertain clearance from approximate nodes for label %i',
      (index) => {
        const data = ownedLabelSample();
        data.nodes[0].approximate = true;
        data.nodes[0].approximationErrorPx = 0.1;
        data.labels[index].polygon = rectangle(80.05, 25, 10, 10);
        data.labels[index].bounds = bounds(data.labels[index].polygon);
        const failure = auditGeometry(data, fixture).find(
          (item) =>
            item.code === 'LABEL_NODE_CURVE_CLEARANCE_UNCERTAIN' &&
            item.details?.label === data.labels[index].id
        );
        expect(failure?.details?.node).toBe('a');
        expect(failure?.details?.clearancePx).toBeCloseTo(0.05, 6);
        expect(failure?.details?.approximationErrorPx).toBe(0.1);
      }
    );

    it('rejects an edge owner whose identifier matches multiple sampled edges', () => {
      const data = ownedLabelSample();
      data.edges.push({ ...data.edges[0] });
      expect(
        auditGeometry(data, fixture).some(
          (failure) =>
            failure.code === 'INVALID_LABEL_OWNER' && failure.details?.label === 'edge-label'
        )
      ).toBe(true);
    });

    it('continues to reject an unannotated standalone label', () => {
      const data = ownedLabelSample();
      delete data.labels[1].owner;
      expect(
        auditGeometry(data, fixture).some(
          (failure) => failure.code === 'UNBOUND_LABEL' && failure.details?.label === 'edge-label'
        )
      ).toBe(true);
    });

    it('continues to require every node label to fit its actual node shape', () => {
      const data = ownedLabelSample();
      data.labels[0].polygon = rectangle(-0.1, 10, 25, 12);
      data.labels[0].bounds = bounds(data.labels[0].polygon);
      expect(
        auditGeometry(data, fixture).some(
          (failure) => failure.code === 'LABEL_OVERFLOW' && failure.details?.label === 'text'
        )
      ).toBe(true);
    });

    it('keeps all non-node labels in contrast measurements and failures', () => {
      const data = ownedLabelSample();
      data.labels[1].fill = 'rgb(255,255,255)';
      data.labels[2].fill = 'rgb(255,255,255)';
      const report = auditContrast(data);
      expect(
        report.diagnostics
          .filter((failure) => failure.code === 'TEXT_CONTRAST')
          .map((failure) => failure.details?.label)
          .sort()
      ).toEqual(['edge-label', 'title-label']);
    });
  });
  it('rejects self-intersecting outlines rather than assuming a fill rule', () => {
    const data = sample();
    data.nodes[0].polygon = [
      { x: 0, y: 0 },
      { x: 80, y: 40 },
      { x: 0, y: 40 },
      { x: 80, y: 0 },
    ];
    expect(
      auditGeometry(data, { id: 'crossing', source: 'x' }).some(
        (failure) => failure.code === 'SELF_INTERSECTING_OUTLINE'
      )
    ).toBe(true);
  });
  it('distinguishes shared boundary contact from a positive-area overlap', () => {
    expect(polygonsOverlap(rectangle(0, 0, 80, 40), rectangle(80, 0, 80, 40))).toBe(false);
    expect(polygonsOverlap(rectangle(0, 0, 80, 40), rectangle(79.99, 0, 80, 40))).toBe(true);
    const concave = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 20 },
      { x: 12, y: 20 },
      { x: 12, y: 5 },
      { x: 8, y: 5 },
      { x: 8, y: 20 },
      { x: 0, y: 20 },
    ];
    expect(polygonsOverlap(concave, [...concave].reverse())).toBe(true);
  });
  it('does not pass a sampled endpoint whose error envelope exceeds two pixels', () => {
    const data = sample();
    data.nodes[0].approximate = true;
    data.nodes[0].approximationErrorPx = 0.1;
    data.edges[0].start = { x: 81.95, y: 20 };
    expect(
      auditGeometry(data, { id: 'uncertain', source: 'x' }).some(
        (failure) => failure.code === 'EDGE_ENDPOINT_UNCERTAIN'
      )
    ).toBe(true);
  });
  it('does not pass subpixel clipping or an unbounded sampled outline', () => {
    const data = sample();
    data.labels[0].polygon = rectangle(-0.1, 10, 25, 12);
    data.labels[0].bounds = bounds(data.labels[0].polygon);
    data.nodes[0].approximate = true;
    const codes = auditGeometry(data, { id: 'subpixel', source: 'x' }).map(
      (failure) => failure.code
    );
    expect(codes).toContain('LABEL_OVERFLOW');
    expect(codes).toContain('UNBOUNDED_APPROXIMATION');
  });
  it('accepts contained labels and correctly anchored edges', () =>
    expect(auditGeometry(sample(), { id: 'valid', source: 'x', minEdges: 1 })).toEqual([]));
  it('reports clipping with pixel telemetry', () => {
    const data = sample();
    data.labels[0].polygon = rectangle(-6, 10, 25, 12);
    data.labels[0].bounds = bounds(data.labels[0].polygon);
    expect(
      auditGeometry(data, { id: 'clip', source: 'x' }).find(
        (entry) => entry.code === 'LABEL_OVERFLOW'
      )?.details?.overflowPx
    ).toEqual({ left: 6, right: 0, top: 0, bottom: 0 });
  });
  it('does not confuse axis-aligned broad-phase contact with polygon overlap', () => {
    const one = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 0, y: 10 },
    ];
    const two = [
      { x: 10, y: 10 },
      { x: 10, y: 1 },
      { x: 1, y: 10 },
    ];
    expect(polygonsOverlap(one, two)).toBe(false);
    expect(polygonsOverlap(one, one)).toBe(true);
  });
  it('rejects overlaps, missing nodes, invalid viewBox and unknown endpoints', () => {
    const data = sample();
    data.nodes[1].polygon = rectangle(70, 0, 80, 40);
    data.nodes[1].bounds = bounds(data.nodes[1].polygon);
    data.edges[0].source = 'absent';
    data.viewBox.width = NaN;
    const codes = auditGeometry(data, {
      id: 'bad',
      source: 'x',
      minNodes: 3,
    }).map((entry) => entry.code);
    expect(codes).toContain('NODE_OVERLAP');
    expect(codes).toContain('MISSING_NODES');
    expect(codes).toContain('INVALID_VIEWBOX');
    expect(codes).toContain('MISSING_EDGE_NODE');
  });
  it('uses a two pixel perimeter threshold, including points inside a shape', () => {
    const data = sample();
    data.edges[0].start = { x: 77.99, y: 20 };
    expect(
      auditGeometry(data, { id: 'drift', source: 'x' }).some(
        (entry) => entry.code === 'EDGE_ENDPOINT_DRIFT'
      )
    ).toBe(true);
    expect(perimeterDistance({ x: 40, y: 20 }, data.nodes[0].polygon)).toBe(20);
  });
  it('tests transformed quadrilateral containment directly', () => {
    const diamond = [
      { x: 0, y: 10 },
      { x: 10, y: 0 },
      { x: 20, y: 10 },
      { x: 10, y: 20 },
    ];
    expect(contains({ x: 10, y: 10 }, diamond)).toBe(true);
    expect(contains({ x: 1, y: 1 }, diamond)).toBe(false);
  });
  it('rejects label edges crossing a concave cutout despite contained corners', () => {
    const shape = [
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 20 },
      { x: 12, y: 20 },
      { x: 12, y: 5 },
      { x: 8, y: 5 },
      { x: 8, y: 20 },
      { x: 0, y: 20 },
    ];
    expect(polygonContains(shape, rectangle(3, 8, 14, 5))).toBe(false);
  });
});
