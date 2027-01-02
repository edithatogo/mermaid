import { select } from 'd3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SVG } from '../../diagram-api/types.js';
import type { Point } from '../../types.js';
import { createUsecaseDb } from './usecaseDb.js';
import { repairUsecaseActorAttachments } from './usecaseAttachments.js';
import type { UsecaseLayoutData, UsecaseLayoutEdge, UsecaseLayoutNode } from './usecaseTypes.js';

const nativeEdge = vi.hoisted(() => vi.fn());
vi.mock('../../rendering-util/rendering-elements/edges.js', () => ({
  insertEdge: (...args: unknown[]) => nativeEdge(...args),
}));

const translation = (x = 0, y = 0) => ({
  a: 1,
  b: 0,
  c: 0,
  d: 1,
  e: x,
  f: y,
  inverse: () => translation(-x, -y),
  multiply: (other: { e: number; f: number }) => translation(x + other.e, y + other.f),
});
const screenDescriptor = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getScreenCTM');

const pathGeometry = (path: Element, end: Point) => {
  Object.assign(path, {
    getTotalLength: () => 100,
    getPointAtLength: (offset: number) => ({
      x: (end.x * offset) / 100,
      y: (end.y * offset) / 100,
    }),
  });
};

beforeEach(() => {
  Object.defineProperty(SVGElement.prototype, 'getScreenCTM', {
    configurable: true,
    writable: true,
    value: () => translation(),
  });
  nativeEdge.mockImplementation((parent, edge) => {
    const path = parent.append('path').attr('data-et', 'edge').attr('data-id', edge.id);
    pathGeometry(path.node(), edge.points.at(-1));
  });
});

afterEach(() => {
  nativeEdge.mockReset();
  if (screenDescriptor) {
    Object.defineProperty(SVGElement.prototype, 'getScreenCTM', screenDescriptor);
  } else {
    Reflect.deleteProperty(SVGElement.prototype, 'getScreenCTM');
  }
});

describe('filled perimeter attachment through the actual native paint helper', () => {
  it.each([
    { name: 'outside detached', terminal: 85, reconstructions: 1 },
    { name: 'inside detached', terminal: 95, reconstructions: 1 },
    { name: 'outside within two pixels', terminal: 88.5, reconstructions: 0 },
    { name: 'inside within two pixels', terminal: 91.5, reconstructions: 0 },
    { name: 'on the contour', terminal: 90, reconstructions: 0 },
  ])('$name', ({ terminal, reconstructions }) => {
    document.body.innerHTML = `<svg id="perimeter"><g id="A"/><g id="B"><g class="label-container"><circle r="10" style="fill:black;stroke:none;fill-opacity:1;stroke-opacity:1;opacity:1"/></g></g><g id="edges"><path id="original" data-et="edge" data-id="relationship" d="M0,0L40,0L${terminal},0"/></g></svg>`;
    const owner = document.getElementById('B')!;
    const circle = owner.querySelector('circle')!;
    Object.assign(owner, { getScreenCTM: () => translation(100, 0) });
    // Only SVG browser primitives are analytic here. The production paint helper
    // and attachment implementation both run unchanged; no paint result is mocked.
    Object.assign(circle, {
      getScreenCTM: () => translation(100, 0),
      getTotalLength: () => 20 * Math.PI,
      getPointAtLength: (offset: number) => ({
        x: 10 * Math.cos(offset / 10),
        y: 10 * Math.sin(offset / 10),
      }),
      isPointInFill: (point: Point) => Math.hypot(point.x, point.y) <= 10,
      isPointInStroke: () => false,
    });
    const nodes: UsecaseLayoutNode[] = [
      { id: 'A', domId: 'A', isGroup: false, shape: 'rect', labelType: 'text', x: 0, y: 0 },
      {
        id: 'B',
        domId: 'B',
        isGroup: false,
        shape: 'usecaseEllipse',
        labelType: 'text',
        look: 'handDrawn',
        x: 100,
        y: 0,
        width: 20,
        height: 20,
      },
    ];
    const edge: UsecaseLayoutEdge = {
      id: 'relationship',
      source: 'A',
      start: 'A',
      target: 'B',
      end: 'B',
      arrowTypeStart: 'none',
      arrowTypeEnd: 'none',
      curve: 'linear',
      points: [
        { x: 0, y: 0 },
        { x: 40, y: 0 },
        { x: terminal, y: 0 },
      ],
      relationshipType: 'association',
      type: 'edge',
      pattern: 'solid',
      internal: false,
      style: [],
      cssCompiledStyles: [],
      minlen: 1,
      sourceLabel: 'A',
      targetLabel: 'B',
      labelType: 'text',
    };
    const data: UsecaseLayoutData = {
      ...createUsecaseDb().getData(),
      diagramId: 'perimeter',
      layoutAlgorithm: 'elk',
      nodes,
      edges: [edge],
    };
    const original = document.getElementById('original')!;
    pathGeometry(original, { x: terminal, y: 0 });
    original.setAttribute('data-points', btoa(JSON.stringify(edge.points)));
    const originalMarkup = original.outerHTML;
    repairUsecaseActorAttachments(
      select<SVGSVGElement, unknown>('#perimeter') as unknown as SVG,
      data
    );
    expect(nativeEdge).toHaveBeenCalledTimes(reconstructions);
    if (reconstructions) {
      const route = nativeEdge.mock.calls[0][1].points as Point[];
      expect(route.slice(0, -1)).toEqual([
        { x: 0, y: 0 },
        { x: 40, y: 0 },
      ]);
      const endpoint = route.at(-1)!;
      expect(Math.hypot(endpoint.x - 100, endpoint.y)).toBeCloseTo(10, 6);
      expect(endpoint.x).toBeCloseTo(90, 6);
    } else {
      expect(document.getElementById('original')).toBe(original);
      expect(original.outerHTML).toBe(originalMarkup);
    }
  });
});
