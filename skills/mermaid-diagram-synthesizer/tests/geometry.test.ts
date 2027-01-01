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
import { validateBrowserManifest } from '../scripts/lib/browser-contracts.js';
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

function boxedLabelSample(): GeometrySample {
  const data = ownedLabelSample();
  data.labels[1].containerId = 'edge';
  data.labels[2].containerId = 'diagram-title';
  data.labelContainers = [
    { containerId: 'edge', polygon: rectangle(85, 42, 30, 22) },
    { containerId: 'diagram-title', polygon: rectangle(-5, -35, 210, 25) },
  ].map(({ containerId, polygon }) => ({
    id: `container-${containerId}`,
    containerId,
    polygon,
    bounds: bounds(polygon),
    fill: 'rgb(255,255,255)',
    opacity: 1,
    approximate: false,
  }));
  return data;
}

function labelledSample(texts: string[]): GeometrySample {
  const data = sample();
  const template = data.labels[0];
  data.labels = texts.map((text, index) => {
    const polygon = rectangle(index < 2 ? 5 : 125, index % 2 === 0 ? 5 : 25, 30, 10);
    return {
      ...template,
      id: `label-${index}`,
      nodeId: index < 2 ? 'a' : 'b',
      text,
      polygon,
      bounds: bounds(polygon),
    };
  });
  return data;
}

describe('browser fixture label contracts', () => {
  const manifest = (fixture: unknown) => ({
    schemaVersion: 1,
    diagramId: 'sample',
    browser: { module: 'runtime.mjs', fixtures: [fixture] },
  });
  it('rejects a declared label expectation that is not an array of exact strings', () => {
    for (const expectedLabels of [null, 'Label', {}, [7], ['Label', null]]) {
      expect(() =>
        validateBrowserManifest(manifest({ id: 'labels', source: 'sample', expectedLabels }))
      ).toThrow(/expectedLabels/);
    }
  });
  it('keeps legacy fixtures optional and preserves duplicate, whitespace and concatenated text expectations', () => {
    expect(
      validateBrowserManifest(manifest({ id: 'legacy', source: 'sample' })).browser.fixtures[0]
        .expectedLabels
    ).toBeUndefined();
    const expectedLabels = ['Literal ¶ß marker', ' First lineSecond line ', 'Literal ¶ß marker'];
    expect(
      validateBrowserManifest(manifest({ id: 'labels', source: 'sample', expectedLabels })).browser
        .fixtures[0].expectedLabels
    ).toEqual(expectedLabels);
  });
});

describe('geometry audit', () => {
  describe('filled edge/title label containers', () => {
    const fixture = {
      id: 'boxed-labels',
      source: 'synthetic',
      minNodes: 2,
      minLabels: 3,
      minEdges: 1,
      expectedLabels: ['Label', 'Edge', 'Title'],
    };

    it('audits explicit filled containers without counting them as graph nodes', () => {
      const data = boxedLabelSample();
      expect(data.nodes).toHaveLength(2);
      expect(data.labelContainers).toHaveLength(2);
      expect(data.labels).toHaveLength(3);
      expect(auditGeometry(data, fixture)).toEqual([]);
      expect(auditContrast(data).minimumRatio).toBe(21);
      expect(
        auditGeometry(data, { ...fixture, minNodes: 3 }).find(
          (failure) => failure.code === 'MISSING_NODES'
        )?.details?.found
      ).toBe(2);
    });

    it.each([0, 1])('rejects subpixel label overflow from filled container %i', (index) => {
      const data = boxedLabelSample();
      const label = data.labels[index + 1];
      const container = data.labelContainers![index];
      container.polygon = rectangle(
        label.bounds.minX + 0.01,
        label.bounds.minY,
        label.bounds.maxX - label.bounds.minX,
        label.bounds.maxY - label.bounds.minY
      );
      container.bounds = bounds(container.polygon);
      expect(
        auditGeometry(data, fixture).some(
          (failure) =>
            failure.code === 'LABEL_OVERFLOW' &&
            failure.details?.labelContainer === container.containerId
        )
      ).toBe(true);
    });

    it('checks filled label container overlap even when its text clears the graph node', () => {
      const data = boxedLabelSample();
      const container = data.labelContainers![0];
      container.polygon = rectangle(75, 35, 40, 30);
      container.bounds = bounds(container.polygon);
      expect(
        auditGeometry(data, fixture).some((failure) => failure.code === 'LABEL_CONTAINER_OVERLAP')
      ).toBe(true);
    });

    it.each(['orphan', 'duplicate', 'unknown', 'node-owned'])(
      'rejects %s label-container associations',
      (variant) => {
        const data = boxedLabelSample();
        if (variant === 'orphan') {
          delete data.labels[1].containerId;
        }
        if (variant === 'duplicate') {
          data.labelContainers!.push({ ...data.labelContainers![0] });
        }
        if (variant === 'unknown') {
          data.labels[1].containerId = 'absent';
        }
        if (variant === 'node-owned') {
          data.labels[0].containerId = 'edge';
        }
        expect(
          auditGeometry(data, fixture).some((failure) => failure.code === 'INVALID_LABEL_CONTAINER')
        ).toBe(true);
      }
    );

    it('requires a finite approximation envelope and certain label clearance', () => {
      const data = boxedLabelSample();
      const container = data.labelContainers![0];
      container.approximate = true;
      container.approximationErrorPx = 0.1;
      container.polygon = rectangle(89.95, 44.95, 20.1, 15.1);
      container.bounds = bounds(container.polygon);
      expect(
        auditGeometry(data, fixture).some(
          (failure) =>
            failure.code === 'LABEL_CURVE_CLEARANCE_UNCERTAIN' &&
            failure.details?.labelContainer === 'edge'
        )
      ).toBe(true);
      container.approximationErrorPx = NaN;
      expect(
        auditGeometry(data, fixture).some((failure) => failure.code === 'UNBOUNDED_APPROXIMATION')
      ).toBe(true);
    });

    it('measures contrast against the actual filled label containers', () => {
      const data = boxedLabelSample();
      for (const container of data.labelContainers!) {
        container.fill = 'rgb(0,0,0)';
      }
      const report = auditContrast(data);
      expect(report.minimumRatio).toBe(1);
      expect(
        report.diagnostics
          .filter((failure) => failure.code === 'TEXT_CONTRAST')
          .map((failure) => failure.details?.label)
          .sort()
      ).toEqual(['edge-label', 'title-label']);
    });
  });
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
  it('rejects literal label corruption even when node and label counts still pass', () => {
    const failures = auditGeometry(labelledSample(['Literal ; marker']), {
      id: 'literal',
      source: 'sample',
      minNodes: 2,
      minLabels: 1,
      expectedLabels: ['Literal ¶ß marker'],
    });
    expect(failures.map((failure) => failure.code)).toContain('LABEL_TEXT_MISMATCH');
    expect(
      failures.some((failure) => ['MISSING_NODES', 'MISSING_LABELS'].includes(failure.code))
    ).toBe(false);
  });
  it.each([
    { expected: ['Repeated', 'Repeated'], actual: ['Repeated'] },
    { expected: ['Repeated'], actual: ['Repeated', 'Repeated'] },
    { expected: ['Repeated', 'Repeated', 'Tail'], actual: ['Repeated', 'Tail', 'Tail'] },
  ])('rejects changed label multiplicity: $actual versus $expected', ({ expected, actual }) => {
    expect(
      auditGeometry(labelledSample(actual), {
        id: 'multiplicity',
        source: 'sample',
        expectedLabels: expected,
      }).some((failure) => failure.code === 'LABEL_TEXT_MISMATCH')
    ).toBe(true);
  });
  it('matches label values and duplicate counts without normalizing or mutating them', () => {
    const expectedLabels = ['Literal ¶ß marker', 'Literal ¶ß marker', ' First lineSecond line '];
    expect(
      auditGeometry(labelledSample([...expectedLabels].reverse()), {
        id: 'exact',
        source: 'sample',
        expectedLabels,
      })
    ).toEqual([]);
    expect(expectedLabels).toEqual([
      'Literal ¶ß marker',
      'Literal ¶ß marker',
      ' First lineSecond line ',
    ]);
    expect(
      auditGeometry(
        labelledSample(['Literal ¶ß marker', 'First lineSecond line', 'Literal ¶ß marker']),
        {
          id: 'whitespace',
          source: 'sample',
          expectedLabels,
        }
      ).some((failure) => failure.code === 'LABEL_TEXT_MISMATCH')
    ).toBe(true);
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
