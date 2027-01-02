import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { select } from 'd3';
import type { SVG } from '../../diagram-api/types.js';
import type { UsecaseLayoutData, UsecaseLayoutEdge, UsecaseLayoutNode } from './usecaseTypes.js';
import { repairUsecaseActorAttachments } from './usecaseAttachments.js';
import { createUsecaseDb } from './usecaseDb.js';

const nativeEdge = vi.hoisted(() => vi.fn());
const actualPaint = vi.hoisted(() => vi.fn());
vi.mock('../../rendering-util/rendering-elements/edges.js', () => ({
  insertEdge: (...args: unknown[]) => nativeEdge(...args),
}));
vi.mock('./usecasePaintGeometry.js', () => ({
  intersectUsecasePaint: (...args: unknown[]) => actualPaint(...args),
}));

const translation = (x = 0, y = 0) => ({
  a: 1,
  b: 0,
  c: 0,
  d: 1,
  e: x,
  f: y,
  inverse() {
    return translation(-x, -y);
  },
  multiply(matrix: { e: number; f: number }) {
    return translation(x + matrix.e, y + matrix.f);
  },
});
const identity = translation();
const screenDescriptor = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getScreenCTM');
const actor = (id: string, x = 0, radius = 10): UsecaseLayoutNode =>
  ({
    id,
    domId: id,
    shape: 'usecaseActor',
    isGroup: false,
    labelType: 'text',
    x,
    y: 0,
    width: 50,
    height: 40,
    intersect(point) {
      const distance = Math.hypot(point.x - x, point.y);
      return { x: x + (radius * (point.x - x)) / distance, y: (radius * point.y) / distance };
    },
  }) as UsecaseLayoutNode;

const fixture = (
  source = actor('A'),
  target = { id: 'B', domId: 'B', shape: 'usecaseEllipse' } as UsecaseLayoutNode,
  points = [
    { x: 20, y: 0 },
    { x: 60, y: 0 },
  ]
) => {
  document.body.innerHTML = `<svg id="attachment"><g id="A"><g class="usecase-actor-glyph"><circle r="10"/></g></g><g id="B"/><g id="edges"><path id="original" data-et="edge" data-id="relationship" d="M20,0L60,0" marker-end="url(#point)"/></g></svg>`;
  document.getElementById('original')!.setAttribute('data-points', btoa(JSON.stringify(points)));
  for (const node of [source, target]) {
    Object.defineProperty(document.getElementById(node.id), 'getScreenCTM', {
      value: () => translation(node.x ?? 0, node.y ?? 0),
    });
  }
  const relationship = {
    id: 'relationship',
    source: 'A',
    start: 'A',
    target: 'B',
    end: 'B',
    arrowTypeStart: 'none',
    arrowTypeEnd: 'extension',
    curve: 'rounded',
    points,
  } as UsecaseLayoutEdge;
  const data: UsecaseLayoutData = {
    ...createUsecaseDb().getData(),
    diagramId: 'attachment',
    layoutAlgorithm: 'elk',
    nodes: [source, target],
    edges: [relationship],
  };
  return {
    svg: select<SVGSVGElement, unknown>('#attachment') as unknown as SVG,
    data,
    relationship,
  };
};

beforeEach(() => {
  Object.defineProperty(SVGElement.prototype, 'getScreenCTM', {
    configurable: true,
    value: () => identity,
  });
  nativeEdge.mockImplementation((parent, edge) => {
    parent
      .append('path')
      .attr('data-et', 'edge')
      .attr('data-id', edge.id)
      .attr('d', 'native-regenerated-path');
    return { originalPath: edge.points };
  });
});
afterEach(() => {
  nativeEdge.mockReset();
  actualPaint.mockReset();
  if (screenDescriptor) {
    Object.defineProperty(SVGElement.prototype, 'getScreenCTM', screenDescriptor);
  } else {
    delete (SVGElement.prototype as unknown as Record<string, unknown>).getScreenCTM;
  }
});

const measuredPath = (path: Element, start: number, end: number) => {
  Object.assign(path, {
    getTotalLength: () => 100,
    getPointAtLength: (offset: number) => ({ x: start + ((end - start) * offset) / 100, y: 0 }),
  });
};

describe('actual hand-drawn usecase terminals after native layout', () => {
  const paintedNode = (
    id: string,
    x: number,
    shape: 'usecaseEllipse' | 'usecaseBusiness' = 'usecaseEllipse'
  ): UsecaseLayoutNode => ({ ...actor(id, x), isGroup: false, shape, look: 'handDrawn' });

  const body = (id: string) => {
    const owner = document.getElementById(id)!;
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.setAttribute('class', 'label-container');
    owner.appendChild(group);
  };

  beforeEach(() => {
    actualPaint.mockImplementation((node) => ({ x: node.id === 'A' ? 10 : 90, y: 0 }));
  });

  it.each(['usecaseEllipse', 'usecaseBusiness'] as const)(
    'repairs an actual %s terminal miss while retaining every interior point and native marker/curve',
    (shape) => {
      const { svg, data, relationship } = fixture(actor('A'), paintedNode('B', 100, shape), [
        { x: 10, y: 0 },
        { x: 30, y: 0 },
        { x: 70, y: 0 },
        { x: 88, y: 0 },
      ]);
      relationship.arrowTypeEnd = 'arrow_point';
      body('B');
      measuredPath(document.getElementById('original')!, 10, 83);
      nativeEdge.mockImplementationOnce((parent, edge) => {
        const path = parent.append('path').attr('data-et', 'edge').attr('data-id', edge.id);
        measuredPath(path.node(), 10, 86);
      });
      repairUsecaseActorAttachments(svg, data);
      expect(nativeEdge).toHaveBeenCalledTimes(1);
      expect(nativeEdge.mock.calls[0][1]).toMatchObject({
        curve: 'rounded',
        arrowTypeStart: 'none',
        arrowTypeEnd: 'arrow_point',
        points: [
          { x: 10, y: 0 },
          { x: 30, y: 0 },
          { x: 70, y: 0 },
          { x: 90, y: 0 },
        ],
      });
      expect(nativeEdge.mock.calls[0].slice(6)).toEqual(['attachment', true, 'elk']);
      const replacement = document.querySelector('#edges path');
      repairUsecaseActorAttachments(svg, data);
      expect(nativeEdge).toHaveBeenCalledTimes(1);
      expect(document.querySelector('#edges path')).toBe(replacement);
    }
  );

  it.each(['usecaseEllipse', 'usecaseBusiness'] as const)(
    'preserves a valid actual %s terminal even when the nominal route endpoint differs',
    (shape) => {
      const { svg, data, relationship } = fixture(actor('A'), paintedNode('B', 100, shape), [
        { x: 10, y: 0 },
        { x: 70, y: 0 },
      ]);
      relationship.arrowTypeEnd = 'arrow_point';
      body('B');
      const path = document.getElementById('original')!;
      measuredPath(path, 10, 84.5);
      const original = path.outerHTML;
      repairUsecaseActorAttachments(svg, data);
      expect(nativeEdge).not.toHaveBeenCalled();
      expect(path.outerHTML).toBe(original);
    }
  );

  it('measures a start marker in the outward direction and preserves its valid opposite end', () => {
    const { svg, data, relationship } = fixture(paintedNode('A', 0), actor('B', 100), [
      { x: 12, y: 0 },
      { x: 50, y: 0 },
      { x: 90, y: 0 },
    ]);
    relationship.arrowTypeStart = 'arrow_point';
    relationship.arrowTypeEnd = 'none';
    body('A');
    measuredPath(document.getElementById('original')!, 17, 90);
    nativeEdge.mockImplementationOnce((parent, edge) => {
      const path = parent.append('path').attr('data-et', 'edge').attr('data-id', edge.id);
      measuredPath(path.node(), 14, 90);
    });
    repairUsecaseActorAttachments(svg, data);
    expect(nativeEdge).toHaveBeenCalledTimes(1);
    expect(nativeEdge.mock.calls[0][1].points).toEqual([
      { x: 10, y: 0 },
      { x: 50, y: 0 },
      { x: 90, y: 0 },
    ]);
  });

  it('remeasures the rebuilt path and bounds reconstruction when native paint still misses', () => {
    const { svg, data, relationship } = fixture(actor('A'), paintedNode('B', 100), [
      { x: 10, y: 0 },
      { x: 88, y: 0 },
    ]);
    relationship.arrowTypeEnd = 'arrow_point';
    body('B');
    measuredPath(document.getElementById('original')!, 10, 83);
    nativeEdge.mockImplementation((parent, edge) => {
      const path = parent.append('path').attr('data-et', 'edge').attr('data-id', edge.id);
      measuredPath(path.node(), 10, 83);
    });
    expect(() => repairUsecaseActorAttachments(svg, data)).toThrow(/painted terminal/i);
    expect(nativeEdge).toHaveBeenCalledTimes(2);
  });
});

describe('actual actor terminals after native layout', () => {
  it.each([10, 11.5])('preserves an already qualified native path at x=%s byte for byte', (x) => {
    const { svg, data } = fixture(actor('A'), undefined, [
      { x, y: 0 },
      { x: 60, y: 0 },
    ]);
    const original = document.getElementById('original')!;
    repairUsecaseActorAttachments(svg, data);
    expect(nativeEdge).not.toHaveBeenCalled();
    expect(document.getElementById('original')).toBe(original);
    expect(original.getAttribute('d')).toBe('M20,0L60,0');
    expect(original.getAttribute('marker-end')).toBe('url(#point)');
  });

  it('rebuilds only an invalid actor lead through the native marker and curve constructor', () => {
    const { svg, data } = fixture();
    repairUsecaseActorAttachments(svg, data);
    expect(nativeEdge).toHaveBeenCalledTimes(1);
    const call = nativeEdge.mock.calls[0];
    expect(call[1]).toMatchObject({
      curve: 'rounded',
      arrowTypeStart: 'none',
      arrowTypeEnd: 'extension',
      points: [
        { x: 10, y: 0 },
        { x: 20, y: 0 },
        { x: 60, y: 0 },
      ],
    });
    expect(call.slice(3, 4)).toEqual(['usecase']);
    expect(call.slice(6)).toEqual(['attachment', true, 'elk']);
    expect(document.getElementById('original')).toBeNull();
    expect(document.querySelectorAll('#edges path')).toHaveLength(1);
  });

  it('retains the complete existing route when correcting a target actor', () => {
    const source = { id: 'A', domId: 'A', shape: 'usecaseEllipse' } as UsecaseLayoutNode;
    const { svg, data } = fixture(source, actor('B', 100), [
      { x: 0, y: 0 },
      { x: 80, y: 0 },
    ]);
    repairUsecaseActorAttachments(svg, data);
    expect(nativeEdge.mock.calls[0][1].points).toEqual([
      { x: 0, y: 0 },
      { x: 80, y: 0 },
      { x: 90, y: 0 },
    ]);
  });

  it('routes a downward lead around the actual external label within the reserved actor footprint', () => {
    const { svg, data } = fixture(actor('A', 0, 1), undefined, [
      { x: 0, y: 20 },
      { x: 0, y: 60 },
    ]);
    const owner = document.getElementById('A')!;
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.textContent = 'Actor caption';
    label.setAttribute('data-label-placement', 'external');
    Object.defineProperty(label, 'getBoundingClientRect', {
      value: () => ({ left: -5, right: 5, top: 2, bottom: 15 }),
    });
    owner.appendChild(label);
    Object.defineProperty(owner.querySelector('.usecase-actor-glyph'), 'getBBox', {
      value: () => ({ x: -1, y: -1, width: 2, height: 2 }),
    });
    repairUsecaseActorAttachments(svg, data);
    expect(nativeEdge.mock.calls[0][1].points).toEqual([
      { x: 1, y: 0 },
      { x: 25, y: 0 },
      { x: 25, y: 20 },
      { x: 0, y: 20 },
      { x: 0, y: 60 },
    ]);
  });

  it('repairs a caption-crossing route even when its original terminal already touches glyph paint', () => {
    const { svg, data } = fixture(actor('A', 0, 1), undefined, [
      { x: 0, y: 1 },
      { x: 0, y: 60 },
    ]);
    const owner = document.getElementById('A')!;
    const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    label.textContent = 'Actor caption';
    label.setAttribute('data-label-placement', 'external');
    Object.defineProperty(label, 'getBoundingClientRect', {
      value: () => ({ left: -5, right: 5, top: 2, bottom: 15 }),
    });
    owner.appendChild(label);
    Object.defineProperty(owner.querySelector('.usecase-actor-glyph'), 'getBBox', {
      value: () => ({ x: -1, y: -1, width: 2, height: 2 }),
    });
    repairUsecaseActorAttachments(svg, data);
    expect(nativeEdge.mock.calls[0][1].points).toEqual([
      { x: 1, y: 0 },
      { x: 25, y: 0 },
      { x: 25, y: 60 },
      { x: 0, y: 60 },
    ]);
  });
});
