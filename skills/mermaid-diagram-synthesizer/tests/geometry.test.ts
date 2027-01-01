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
