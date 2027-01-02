import { select } from 'd3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SVG } from '../../diagram-api/types.js';
import type { Point } from '../../types.js';
import { createUsecaseDb } from './usecaseDb.js';
import { intersectUsecasePaint } from './usecasePaintGeometry.js';
import { repairUsecaseActorAttachments } from './usecaseAttachments.js';
import * as markerGeometry from './usecaseMarkerGeometry.js';
import type { UsecaseLayoutData, UsecaseLayoutEdge, UsecaseLayoutNode } from './usecaseTypes.js';

const nativeEdge = vi.hoisted(() => vi.fn());
vi.mock('../../rendering-util/rendering-elements/edges.js', () => ({
  insertEdge: (...args: unknown[]) => nativeEdge(...args),
}));

const identity = (): DOMMatrix =>
  ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, inverse: identity, multiply: identity }) as DOMMatrix;
const screenDescriptor = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getScreenCTM');

const measureEdge = (element: SVGPathElement, start: Point, end: Point) => {
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  Object.assign(element, {
    getTotalLength: () => length,
    getPointAtLength: (offset: number) => ({
      x: start.x + ((end.x - start.x) * offset) / length,
      y: start.y + ((end.y - start.y) * offset) / length,
    }),
  });
};

beforeEach(() => {
  Object.defineProperty(SVGElement.prototype, 'getScreenCTM', {
    configurable: true,
    value: identity,
  });
  nativeEdge.mockImplementation((parent, edge) => {
    const path = parent.append('path').attr('data-et', 'edge').attr('data-id', edge.id);
    measureEdge(path.node(), edge.points[0], edge.points.at(-1));
  });
});

afterEach(() => {
  nativeEdge.mockReset();
  document.body.replaceChildren();
  if (screenDescriptor) {
    Object.defineProperty(SVGElement.prototype, 'getScreenCTM', screenDescriptor);
  } else {
    Reflect.deleteProperty(SVGElement.prototype, 'getScreenCTM');
  }
});

describe('rendered Usecase contact precision', () => {
  it.each([
    { shape: 'usecaseActor', start: true, terminal: 12.2, stroke: false, jitter: 0 },
    { shape: 'usecaseActor', start: true, terminal: 12.2, stroke: false, jitter: 2.2 },
    { shape: 'usecaseActor', start: false, terminal: 12.2, stroke: false, jitter: 0 },
    { shape: 'usecaseActor', start: true, terminal: 12.6, stroke: true, jitter: 0 },
    { shape: 'usecaseEllipse', start: true, terminal: 12.6, stroke: true, jitter: 0 },
    { shape: 'usecaseBusiness', start: false, terminal: 12.6, stroke: true, jitter: 0 },
    {
      shape: 'usecaseEllipse',
      start: false,
      terminal: 11.96113221886811,
      stroke: false,
      jitter: 0,
    },
  ] as const)(
    'corrects the rendered $shape $start terminal at $terminal using actual paint',
    ({ shape, start, terminal, stroke, jitter }) => {
      const glyphClass = shape === 'usecaseActor' ? 'usecase-actor-glyph' : 'label-container';
      document.body.innerHTML = `<svg id="precision"><g id="paint"><g class="${glyphClass}"><circle r="10" style="fill:${stroke ? 'none' : 'black'};stroke:${stroke ? 'black' : 'none'};stroke-width:1.3;fill-opacity:1;stroke-opacity:1;opacity:1"/></g></g><g id="other"/><g id="edges"><path id="original" data-et="edge" data-id="relationship"/></g></svg>`;
      const owner = document.getElementById('paint') as unknown as SVGGElement;
      const glyph = owner.querySelector('g')!;
      const circle = glyph.querySelector('circle')!;
      // Only browser primitives are analytic. Both production attachment and paint
      // helpers run; the existing edge constructor is replaced by a measured line.
      Object.assign(circle, {
        getTotalLength: () => 20 * Math.PI,
        getPointAtLength: (offset: number) => ({
          x: 10 * Math.cos(offset / 10),
          y: 10 * Math.sin(offset / 10),
        }),
        isPointInFill: ({ x, y }: Point) => Math.hypot(x, y) <= 10,
        isPointInStroke: ({ x, y }: Point) => Math.abs(Math.hypot(x, y) - 10) <= 0.65,
      });
      const node = {
        id: 'paint',
        domId: 'paint',
        shape,
        look: 'handDrawn',
        isGroup: false,
        labelType: 'text',
        x: 0,
        y: 0,
        width: 50,
        height: 40,
      } as UsecaseLayoutNode;
      node.intersect = (point) => intersectUsecasePaint(node, owner, glyph, point);
      const other = {
        id: 'other',
        domId: 'other',
        shape: 'rect',
        isGroup: false,
      } as UsecaseLayoutNode;
      const nominal = { x: 10, y: 0 };
      const middle = { x: 30, y: 0 };
      const remote = { x: 60, y: 0 };
      const points = start ? [nominal, middle, remote] : [remote, middle, nominal];
      const edge = {
        id: 'relationship',
        source: start ? 'paint' : 'other',
        target: start ? 'other' : 'paint',
        start: start ? 'paint' : 'other',
        end: start ? 'other' : 'paint',
        arrowTypeStart: 'none',
        arrowTypeEnd: 'none',
        points,
        curve: 'linear',
      } as UsecaseLayoutEdge;
      const original = document.getElementById('original') as unknown as SVGPathElement;
      original.setAttribute('data-points', btoa(JSON.stringify(points)));
      measureEdge(
        original,
        start ? { x: terminal, y: 0 } : remote,
        start ? remote : { x: terminal, y: 0 }
      );
      const data: UsecaseLayoutData = {
        ...createUsecaseDb().getData(),
        nodes: [node, other],
        edges: [edge],
        diagramId: 'precision',
        layoutAlgorithm: 'elk',
      };
      if (jitter) {
        nativeEdge.mockImplementation((parent, rebuilt) => {
          const path = parent.append('path').attr('data-et', 'edge').attr('data-id', rebuilt.id);
          const first = rebuilt.points[0] as Point;
          measureEdge(path.node(), { x: first.x + jitter, y: first.y }, rebuilt.points.at(-1));
        });
      }
      repairUsecaseActorAttachments(select('#precision') as unknown as SVG, data);
      expect(nativeEdge).toHaveBeenCalledTimes(jitter ? 2 : 1);
      const route = nativeEdge.mock.calls[0][1].points as Point[];
      const corrected = start ? route[0] : route.at(-1)!;
      expect(corrected.x).toBeCloseTo(10, 5);
      expect(corrected.y).toBeCloseTo(0, 3);
      expect(route).toContainEqual(middle);
      expect(route).toContainEqual(remote);
      const replacement = document.querySelector<SVGPathElement>('#edges path')!;
      const actual = replacement.getPointAtLength(start ? 0 : replacement.getTotalLength());
      expect(Math.hypot(actual.x, actual.y)).toBeCloseTo(10, 5);
      repairUsecaseActorAttachments(select('#precision') as unknown as SVG, data);
      expect(nativeEdge).toHaveBeenCalledTimes(jitter ? 2 : 1);
    }
  );

  it.each([true, false])(
    'replaces the repeated start=%s repair without accumulating leads or losing the accepted opposite lead',
    (repeatStart) => {
      document.body.innerHTML = `<svg id="stable-spine"><g id="source"><g class="usecase-actor-glyph"><circle r="10" style="fill:black;fill-opacity:1;stroke:none;stroke-opacity:1;opacity:1"/></g></g><g id="target"><g class="usecase-actor-glyph"><circle cx="60" r="10" style="fill:black;fill-opacity:1;stroke:none;stroke-opacity:1;opacity:1"/></g></g><g id="edges"><path id="original" data-et="edge" data-id="relationship"/></g></svg>`;
      const nodes = [
        { id: 'source', center: 0 },
        { id: 'target', center: 60 },
      ].map(({ id, center }) => {
        const owner = document.getElementById(id) as unknown as SVGGElement;
        const glyph = owner.querySelector('g')!;
        const circle = glyph.querySelector('circle')!;
        // The real contact and paint helpers use analytic SVG primitive methods,
        // as above; only the edge constructor supplies controlled terminal drift.
        Object.assign(circle, {
          getTotalLength: () => 20 * Math.PI,
          getPointAtLength: (offset: number) => ({
            x: center + 10 * Math.cos(offset / 10),
            y: 10 * Math.sin(offset / 10),
          }),
          isPointInFill: ({ x, y }: Point) => Math.hypot(x - center, y) <= 10,
          isPointInStroke: () => false,
        });
        const node = {
          id,
          domId: id,
          shape: 'usecaseActor',
          look: 'handDrawn',
          isGroup: false,
          labelType: 'text',
          x: 0,
          y: 0,
          width: 80,
          height: 40,
        } as UsecaseLayoutNode;
        node.intersect = (point) => intersectUsecasePaint(node, owner, glyph, point);
        return node;
      });
      const nominalStart = { x: 12, y: 0 };
      const spine = [
        { x: 30, y: 0 },
        { x: 40, y: 0 },
      ];
      const nominalEnd = { x: 48, y: 0 };
      const points = [nominalStart, ...spine, nominalEnd];
      const edge = {
        id: 'relationship',
        source: 'source',
        target: 'target',
        start: 'source',
        end: 'target',
        arrowTypeStart: 'none',
        arrowTypeEnd: 'none',
        points,
        curve: 'linear',
      } as UsecaseLayoutEdge;
      const original = document.getElementById('original') as unknown as SVGPathElement;
      original.setAttribute('data-points', btoa(JSON.stringify(points)));
      measureEdge(original, { x: 12.2, y: 0 }, { x: 47.8, y: 0 });
      const data: UsecaseLayoutData = {
        ...createUsecaseDb().getData(),
        nodes,
        edges: [edge],
        diagramId: 'stable-spine',
        layoutAlgorithm: 'elk',
      };
      nativeEdge.mockImplementation((parent, rebuilt) => {
        const path = parent.append('path').attr('data-et', 'edge').attr('data-id', rebuilt.id);
        const first = rebuilt.points[0] as Point;
        const last = rebuilt.points.at(-1) as Point;
        measureEdge(
          path.node(),
          { x: first.x + (repeatStart ? 2.2 : 0), y: first.y },
          { x: last.x - (repeatStart ? 0 : 2.2), y: last.y }
        );
      });

      repairUsecaseActorAttachments(select('#stable-spine') as unknown as SVG, data);

      expect(nativeEdge).toHaveBeenCalledTimes(2);
      const firstRoute = nativeEdge.mock.calls[0][1].points as Point[];
      const repairedRoute = nativeEdge.mock.calls[1][1].points as Point[];
      expect(repairedRoute).toHaveLength(6);
      expect(repairedRoute.slice(2, -2)).toEqual(spine);
      expect(repeatStart ? repairedRoute.slice(-2) : repairedRoute.slice(0, 2)).toEqual(
        repeatStart ? firstRoute.slice(-2) : firstRoute.slice(0, 2)
      );
      expect(repairedRoute).not.toContainEqual(repeatStart ? nominalStart : nominalEnd);
      expect(points).toEqual([
        { x: 12, y: 0 },
        { x: 30, y: 0 },
        { x: 40, y: 0 },
        { x: 48, y: 0 },
      ]);
      const replacement = document.querySelector<SVGPathElement>('#edges path')!;
      const actualStart = replacement.getPointAtLength(0);
      const actualEnd = replacement.getPointAtLength(replacement.getTotalLength());
      expect(actualStart.x).toBeCloseTo(10, 5);
      expect(actualStart.y).toBeCloseTo(0, 3);
      expect(actualEnd.x).toBeCloseTo(50, 5);
      expect(actualEnd.y).toBeCloseTo(0, 3);
      repairUsecaseActorAttachments(select('#stable-spine') as unknown as SVG, data);
      expect(nativeEdge).toHaveBeenCalledTimes(2);
    }
  );

  it.each([0, 2.2])(
    'checks a wide marker lead and its replacement bridge for captions at drift=%s',
    (jitter) => {
      document.body.innerHTML =
        '<svg id="caption-bridge"><g id="paint"><g class="usecase-actor-glyph"><circle r="10" style="fill:black;fill-opacity:1;stroke:none;stroke-opacity:1;opacity:1"/></g><text data-label-placement="external">Actor caption</text></g><g id="other"/><g id="edges"><path id="original" data-et="edge" data-id="relationship"/></g></svg>';
      const owner = document.getElementById('paint') as unknown as SVGGElement;
      const glyph = owner.querySelector('g')!;
      const circle = glyph.querySelector('circle')!;
      Object.assign(circle, {
        getTotalLength: () => 20 * Math.PI,
        getPointAtLength: (offset: number) => ({
          x: 10 * Math.cos(offset / 10),
          y: 10 * Math.sin(offset / 10),
        }),
        isPointInFill: ({ x, y }: Point) => Math.hypot(x, y) <= 10,
        isPointInStroke: () => false,
      });
      Object.assign(glyph, { getBBox: () => ({ x: -10, y: -10, width: 20, height: 20 }) });
      Object.assign(owner.querySelector('text')!, {
        getBoundingClientRect: () => ({ left: -40, right: 40, top: 8, bottom: 30 }),
      });
      const node = {
        id: 'paint',
        domId: 'paint',
        shape: 'usecaseActor',
        look: 'handDrawn',
        isGroup: false,
        labelType: 'text',
        x: 0,
        y: 0,
        width: 160,
        height: 80,
      } as UsecaseLayoutNode;
      node.intersect = (point) => intersectUsecasePaint(node, owner, glyph, point);
      const other = { id: 'other', domId: 'other', shape: 'rect' } as UsecaseLayoutNode;
      const adjacent = { x: 50, y: 60 };
      const remote = { x: 50, y: 100 };
      const points = [{ x: 50, y: 0 }, adjacent, remote];
      const edge = {
        id: 'relationship',
        source: 'paint',
        target: 'other',
        start: 'paint',
        end: 'other',
        arrowTypeStart: 'arrow_cross',
        arrowTypeEnd: 'none',
        points,
        curve: 'linear',
      } as UsecaseLayoutEdge;
      const original = document.getElementById('original') as unknown as SVGPathElement;
      original.setAttribute('data-points', btoa(JSON.stringify(points)));
      measureEdge(original, points[0], remote);
      const data: UsecaseLayoutData = {
        ...createUsecaseDb().getData(),
        nodes: [node, other],
        edges: [edge],
        diagramId: 'caption-bridge',
        layoutAlgorithm: 'elk',
      };
      // Isolate route validation with a wide terminal witness. Actual circle paint
      // is still measured; the marker helper has its own native primitive tests.
      const terminals = vi
        .spyOn(markerGeometry, 'renderedUsecaseTerminals')
        .mockImplementation((path, _edge, start) =>
          path === original
            ? [
                { x: -2, y: -40 },
                { x: 2, y: -40 },
              ]
            : [path.getPointAtLength(start ? 0 : path.getTotalLength())]
        );
      if (jitter) {
        nativeEdge.mockImplementation((parent, rebuilt) => {
          const path = parent.append('path').attr('data-et', 'edge').attr('data-id', rebuilt.id);
          const first = rebuilt.points[0] as Point;
          measureEdge(path.node(), { x: first.x + jitter, y: first.y }, rebuilt.points.at(-1));
        });
      }
      try {
        repairUsecaseActorAttachments(select('#caption-bridge') as unknown as SVG, data);
        expect(nativeEdge).toHaveBeenCalledTimes(jitter ? 2 : 1);
        const route = nativeEdge.mock.calls.at(-1)![1].points as Point[];
        const replacement = document.querySelector<SVGPathElement>('#edges path')!;
        const actual = replacement.getPointAtLength(0);
        expect(Math.hypot(actual.x, actual.y)).toBeCloseTo(10, 5);
        expect(route).toContainEqual(adjacent);
        expect(route.at(-1)).toEqual(remote);
        // At caption y=20, every crossing must remain beyond its painted width.
        // The unguarded normal-to-spine bridge crosses here inside (-40, 40).
        const crossings = route.slice(1).flatMap((to, index) => {
          const from = route[index];
          if (from.y === to.y || (from.y - 20) * (to.y - 20) > 0) {
            return [];
          }
          return [from.x + ((20 - from.y) * (to.x - from.x)) / (to.y - from.y)];
        });
        expect(crossings.length).toBeGreaterThan(0);
        expect(crossings.every((x) => Math.abs(x) > 40)).toBe(true);
        repairUsecaseActorAttachments(select('#caption-bridge') as unknown as SVG, data);
        expect(nativeEdge).toHaveBeenCalledTimes(jitter ? 2 : 1);
      } finally {
        terminals.mockRestore();
      }
    }
  );

  it.each([
    { start: false, angle: 0, markerScale: 1, scaleY: 1 },
    { start: true, angle: 0, markerScale: 1, scaleY: 1 },
    { start: false, angle: Math.PI / 3, markerScale: 1, scaleY: 1 },
    { start: true, angle: Math.PI / 3, markerScale: 1, scaleY: 1 },
    { start: false, angle: 0, markerScale: 0.2, scaleY: 3 },
  ])(
    'fits the complete cross face to an open actor stroke for start=$start, angle=$angle, markerScale=$markerScale, scaleY=$scaleY',
    ({ start, angle, markerScale, scaleY }) => {
      // The seed-1 complete native fixture exposes this finite-arm counterexample.
      // Analytic SVG primitive methods isolate the geometry. Production marker,
      // paint and attachment functions all run; no terminal helper is replaced.
      const rotate = ({ x, y }: Point): Point => ({
        x: x * Math.cos(angle) - y * Math.sin(angle),
        y: x * Math.sin(angle) + y * Math.cos(angle),
      });
      const diagonal = (a: number, d: number): DOMMatrix =>
        ({
          a,
          b: 0,
          c: 0,
          d,
          e: 0,
          f: 0,
          inverse: () => diagonal(1 / a, 1 / d),
          multiply: (other: DOMMatrix) => diagonal(a * other.a, d * other.d),
        }) as DOMMatrix;
      Object.defineProperty(SVGElement.prototype, 'getScreenCTM', {
        configurable: true,
        value: () => diagonal(1, scaleY),
      });
      const edgeStyle = `fill:none;stroke:black;stroke-width:2;marker-${start ? 'start' : 'end'}:url(#cross);marker-${start ? 'end' : 'start'}:none`;
      document.body.innerHTML = `<svg id="open-arm"><defs><marker id="cross" viewBox="0 0 11 11" markerWidth="${11 * markerScale}" markerHeight="${11 * markerScale}" refX="${start ? -1 : 12}" refY="5.2" orient="auto" markerUnits="userSpaceOnUse" style="overflow:hidden;opacity:1"><path d="M1,1 L10,10 M10,1 L1,10" style="fill:none;fill-opacity:1;stroke:black;stroke-width:2;stroke-opacity:1;stroke-linecap:butt;stroke-linejoin:miter;stroke-miterlimit:4;opacity:1"/></marker></defs><g id="paint"><g class="usecase-actor-glyph"><line style="fill:none;fill-opacity:1;stroke:black;stroke-width:1.3;stroke-opacity:1;stroke-linecap:round;opacity:1"/></g></g><g id="other"/><g id="edges"><path id="original" data-et="edge" data-id="relationship" style="${edgeStyle}"/></g></svg>`;
      const marker = document.getElementById('cross')!;
      Object.assign(marker, {
        markerWidth: { baseVal: { value: 11 * markerScale } },
        markerHeight: { baseVal: { value: 11 * markerScale } },
        markerUnits: { baseVal: 1 },
        refX: { baseVal: { value: start ? -1 : 12 } },
        refY: { baseVal: { value: 5.2 } },
        viewBox: { baseVal: { x: 0, y: 0, width: 11, height: 11 } },
        preserveAspectRatio: { baseVal: { align: 6, meetOrSlice: 1 } },
      });
      const segmentContains = (point: Point, from: Point, to: Point) => {
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const projection =
          ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy);
        return (
          projection >= 0 &&
          projection <= 1 &&
          Math.hypot(point.x - from.x - projection * dx, point.y - from.y - projection * dy) <= 1
        );
      };
      const half = 9 * Math.SQRT2;
      Object.assign(marker.firstElementChild!, {
        getTotalLength: () => half * 2,
        getPointAtLength: (offset: number) =>
          offset <= half
            ? { x: 1 + (9 * offset) / half, y: 1 + (9 * offset) / half }
            : { x: 10 - (9 * (offset - half)) / half, y: 1 + (9 * (offset - half)) / half },
        isPointInFill: () => false,
        isPointInStroke: (point: Point) =>
          segmentContains(point, { x: 1, y: 1 }, { x: 10, y: 10 }) ||
          segmentContains(point, { x: 10, y: 1 }, { x: 1, y: 10 }),
      });
      const owner = document.getElementById('paint') as unknown as SVGGElement;
      const glyph = owner.querySelector('g')!;
      const arm = glyph.querySelector('line')!;
      const from = rotate({ x: 0, y: 0 });
      const to = rotate({ x: 32, y: 0 });
      for (const [name, value] of [
        ['x1', from.x],
        ['y1', from.y],
        ['x2', to.x],
        ['y2', to.y],
      ] as const) {
        arm.setAttribute(name, String(value));
      }
      const armDistance = (point: Point) => {
        const local = {
          x: point.x * Math.cos(angle) + point.y * Math.sin(angle),
          y: -point.x * Math.sin(angle) + point.y * Math.cos(angle),
        };
        return Math.hypot(local.x - Math.max(0, Math.min(32, local.x)), local.y);
      };
      Object.assign(arm, {
        getTotalLength: () => 32,
        getPointAtLength: (offset: number) =>
          rotate({ x: Math.max(0, Math.min(32, offset)), y: 0 }),
        isPointInFill: () => false,
        isPointInStroke: (point: Point) => armDistance(point) <= 0.65,
      });
      const node = {
        id: 'paint',
        domId: 'paint',
        shape: 'usecaseActor',
        look: 'handDrawn',
        isGroup: false,
        labelType: 'text',
        x: 0,
        y: 0,
        width: 80,
        height: 80,
      } as UsecaseLayoutNode;
      node.intersect = (point) => intersectUsecasePaint(node, owner, glyph, point);
      const other = { id: 'other', domId: 'other', shape: 'rect' } as UsecaseLayoutNode;
      const port = rotate({ x: -2, y: 0 });
      const spine = rotate({ x: -20, y: 0 });
      const remote = rotate({ x: -50, y: 0 });
      const points = start ? [port, spine, remote] : [remote, spine, port];
      const originalPoints = points.map((point) => ({ ...point }));
      const edge = {
        id: 'relationship',
        source: start ? 'paint' : 'other',
        target: start ? 'other' : 'paint',
        start: start ? 'paint' : 'other',
        end: start ? 'other' : 'paint',
        arrowTypeStart: start ? 'arrow_cross' : 'none',
        arrowTypeEnd: start ? 'none' : 'arrow_cross',
        points,
        curve: 'linear',
      } as UsecaseLayoutEdge;
      const measureRoute = (path: SVGPathElement, route: Point[]) => {
        const segments = route.slice(1).map((end, index) => ({
          from: route[index],
          end,
          length: Math.hypot(end.x - route[index].x, end.y - route[index].y),
        }));
        const length = segments.reduce((total, segment) => total + segment.length, 0);
        path.setAttribute('data-points', btoa(JSON.stringify(route)));
        path.setAttribute(
          'd',
          route.map((point, index) => `${index ? 'L' : 'M'}${point.x},${point.y}`).join(' ')
        );
        Object.assign(path, {
          getTotalLength: () => length,
          getPointAtLength: (offset: number) => {
            let remaining = Math.max(0, Math.min(length, offset));
            for (const segment of segments) {
              if (segment.length > 0 && remaining <= segment.length) {
                const fraction = remaining / segment.length;
                return {
                  x: segment.from.x + fraction * (segment.end.x - segment.from.x),
                  y: segment.from.y + fraction * (segment.end.y - segment.from.y),
                };
              }
              remaining -= segment.length;
            }
            return { ...route.at(-1)! };
          },
        });
      };
      const original = document.getElementById('original') as unknown as SVGPathElement;
      measureRoute(original, points);
      const before = markerGeometry.renderedUsecaseTerminals(original, edge, start);
      expect(before.length).toBeGreaterThanOrEqual(2);
      expect(Math.max(...before.map(armDistance))).toBeGreaterThan(2);
      nativeEdge.mockImplementation((parent, rebuilt) => {
        const path = parent
          .append('path')
          .attr('data-et', 'edge')
          .attr('data-id', rebuilt.id)
          .attr('style', edgeStyle);
        measureRoute(path.node(), rebuilt.points);
      });
      const data: UsecaseLayoutData = {
        ...createUsecaseDb().getData(),
        nodes: [node, other],
        edges: [edge],
        diagramId: 'open-arm',
        layoutAlgorithm: 'elk',
      };

      expect(() =>
        repairUsecaseActorAttachments(select('#open-arm') as unknown as SVG, data)
      ).not.toThrow();

      expect(nativeEdge).toHaveBeenCalledTimes(2);
      const route = nativeEdge.mock.calls.at(-1)![1].points as Point[];
      expect(route).toContainEqual(spine);
      expect(route).toContainEqual(remote);
      expect(points).toEqual(originalPoints);
      const replacement = document.querySelector<SVGPathElement>('#edges path')!;
      const contacts = markerGeometry.renderedUsecaseTerminals(replacement, edge, start);
      expect(contacts.length).toBeGreaterThanOrEqual(2);
      expect(
        Math.max(...contacts.flatMap((a) => contacts.map((b) => Math.hypot(a.x - b.x, a.y - b.y))))
      ).toBeGreaterThan(7.5 * markerScale);
      for (const contact of contacts) {
        expect(arm.isPointInStroke(contact)).toBe(true);
        expect(armDistance(contact)).toBeLessThan(0.001);
        const nearest = intersectUsecasePaint(node, owner, glyph, contact, 'outline');
        expect(
          Math.hypot(contact.x - nearest.x, (contact.y - nearest.y) * scaleY)
        ).toBeLessThanOrEqual(1.75);
      }
      repairUsecaseActorAttachments(select('#open-arm') as unknown as SVG, data);
      expect(nativeEdge).toHaveBeenCalledTimes(2);
    }
  );
});
