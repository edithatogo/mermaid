import { afterEach, describe, expect, it } from 'vitest';
import type { Point } from '../../types.js';
import type { UsecaseLayoutEdge } from './usecaseTypes.js';
import { renderedUsecaseTerminal, renderedUsecaseTerminals } from './usecaseMarkerGeometry.js';

const segmentContains = (point: Point, start: Point, end: Point, radius: number) => {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const projection = ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy);
  return (
    projection >= 0 &&
    projection <= 1 &&
    Math.hypot(point.x - start.x - projection * dx, point.y - start.y - projection * dy) <= radius
  );
};

afterEach(() => document.body.replaceChildren());

describe('actual native marker contacts', () => {
  it('uses the visible path endpoint when CSS disables its marker', () => {
    document.body.innerHTML = '<svg><path id="edge" style="marker-end:none"/></svg>';
    const path = document.getElementById('edge') as unknown as SVGPathElement;
    Object.assign(path, {
      getTotalLength: () => 100,
      getPointAtLength: (offset: number) => ({ x: offset, y: 0 }),
    });
    expect(
      renderedUsecaseTerminal(
        path,
        {
          arrowTypeStart: 'none',
          arrowTypeEnd: 'arrow_point',
        } as UsecaseLayoutEdge,
        false
      )
    ).toEqual({ x: 100, y: 0 });
  });

  it.each(
    [
      { kind: 'circle', start: false, expectedX: 99.45, units: 'userSpaceOnUse', strokeWidth: 1 },
      { kind: 'circle', start: true, expectedX: 0.55, units: 'userSpaceOnUse', strokeWidth: 1 },
      {
        kind: 'cross',
        start: false,
        expectedX: 98 + Math.SQRT1_2,
        units: 'userSpaceOnUse',
        strokeWidth: 1,
      },
      {
        kind: 'cross',
        start: true,
        expectedX: 2 - Math.SQRT1_2,
        units: 'userSpaceOnUse',
        strokeWidth: 1,
      },
      { kind: 'circle', start: false, expectedX: 99.45, units: 'userSpaceOnUse', strokeWidth: 2 },
      { kind: 'circle', start: false, expectedX: 98.9, units: 'strokeWidth', strokeWidth: 2 },
      {
        kind: 'circle',
        start: false,
        expectedX: 98.9,
        units: 'userSpaceOnUse',
        strokeWidth: 1,
        clipped: true,
      },
      {
        kind: 'cross',
        start: false,
        expectedX: 98 + Math.SQRT1_2,
        units: 'userSpaceOnUse',
        strokeWidth: 1,
        interiorWitness: true,
      },
      {
        kind: 'cross',
        start: true,
        expectedX: 2 - Math.SQRT1_2,
        units: 'userSpaceOnUse',
        strokeWidth: 1,
        interiorWitness: true,
      },
      {
        kind: 'cross',
        start: false,
        expectedX: 98 + Math.SQRT1_2,
        units: 'userSpaceOnUse',
        strokeWidth: 1,
        interiorWitness: true,
        nativeFloat: true,
      },
      {
        kind: 'cross',
        start: true,
        expectedX: 2 - Math.SQRT1_2,
        units: 'userSpaceOnUse',
        strokeWidth: 1,
        interiorWitness: true,
        nativeFloat: true,
      },
    ].map((row) => ({ clipped: false, interiorWitness: false, nativeFloat: false, ...row }))
  )(
    'measures the painted $kind contact for start=$start, units=$units and strokeWidth=$strokeWidth',
    ({ kind, start, expectedX, units, strokeWidth, clipped, interiorWitness, nativeFloat }) => {
      const circle = kind === 'circle';
      const width = 11;
      const extent = circle ? 10 : 11;
      const refX = start ? -1 : circle ? 11 : 12;
      const refY = circle ? 5 : 5.2;
      document.body.innerHTML = `<svg><defs><marker id="terminal" viewBox="0 0 ${extent} ${extent}" markerWidth="${width}" markerHeight="${width}" refX="${refX}" refY="${refY}" orient="auto" markerUnits="${units}" style="overflow:${clipped ? 'hidden' : 'visible'};opacity:1">${circle ? '<circle cx="5" cy="5" r="5" style="fill:black;fill-opacity:1;stroke:black;stroke-width:1;stroke-opacity:1;stroke-linecap:butt;stroke-linejoin:miter;stroke-miterlimit:4;opacity:1"/>' : '<path d="M1,1 L10,10 M10,1 L1,10" style="fill:none;fill-opacity:1;stroke:black;stroke-width:2;stroke-opacity:1;stroke-linecap:butt;stroke-linejoin:miter;stroke-miterlimit:4;opacity:1"/>'}</marker></defs><path id="edge" d="M0,0L100,0" style="marker-${start ? 'start' : 'end'}:url(#terminal);stroke-width:${strokeWidth}"/></svg>`;
      const marker = document.querySelector('marker')!;
      const geometry = marker.firstElementChild!;
      Object.assign(marker, {
        markerWidth: { baseVal: { value: width } },
        markerHeight: { baseVal: { value: width } },
        markerUnits: { baseVal: units === 'userSpaceOnUse' ? 1 : 2 },
        refX: { baseVal: { value: refX } },
        refY: { baseVal: { value: refY } },
        viewBox: { baseVal: { x: 0, y: 0, width: extent, height: extent } },
        preserveAspectRatio: { baseVal: { align: 6, meetOrSlice: 1 } },
      });
      const half = nativeFloat ? Math.fround(9 * Math.SQRT2) : 9 * Math.SQRT2;
      const inset = interiorWitness ? 2e-6 : 0;
      Object.assign(geometry, {
        getTotalLength: () => (circle ? 10 * Math.PI : half * 2),
        getPointAtLength: (offset: number) => {
          if (nativeFloat) {
            // Float coordinates and distance interpolation reproduce the captured
            // native cross endpoints, including the asymmetric last-side rounding.
            const at = Math.fround(offset);
            const first = at <= half;
            const remaining = Math.fround(Math.fround((first ? half : half * 2) - at) / half);
            const back = Math.fround(9 * remaining);
            return { x: Math.fround(first ? 10 - back : 1 + back), y: Math.fround(10 - back) };
          }
          return circle
            ? { x: 5 + 5 * Math.cos(offset / 5), y: 5 + 5 * Math.sin(offset / 5) }
            : offset <= half
              ? { x: 1 + (9 * offset) / half, y: 1 + (9 * offset) / half }
              : { x: 10 - (9 * (offset - half)) / half, y: 1 + (9 * (offset - half)) / half };
        },
        isPointInFill: (point: Point) => circle && Math.hypot(point.x - 5, point.y - 5) <= 5,
        isPointInStroke: (point: Point) =>
          circle
            ? Math.abs(Math.hypot(point.x - 5, point.y - 5) - 5) <= 0.5
            : segmentContains(
                point,
                { x: 1 + inset, y: 1 + inset },
                { x: 10 - inset, y: 10 - inset },
                1 - inset
              ) ||
              segmentContains(
                point,
                { x: 10 - inset, y: 1 + inset },
                { x: 1 + inset, y: 10 - inset },
                1 - inset
              ),
      });
      const path = document.getElementById('edge') as unknown as SVGPathElement;
      Object.assign(path, {
        getTotalLength: () => 100,
        getPointAtLength: (offset: number) => ({ x: offset, y: 0 }),
      });
      const edge = {
        arrowTypeStart: start ? `arrow_${kind}` : 'none',
        arrowTypeEnd: start ? 'none' : `arrow_${kind}`,
      } as UsecaseLayoutEdge;
      const point = renderedUsecaseTerminal(path, edge, start);
      expect(point.x).toBeCloseTo(expectedX, 4);
      expect(point.y).toBeCloseTo(circle ? 0 : 1 + Math.SQRT1_2 - refY, 4);
      expect(point.x).not.toBe(start ? 0 : 100);
      if (clipped) {
        const contacts = renderedUsecaseTerminals(path, edge, start);
        const extent = Math.sqrt(5.5 ** 2 - 5 ** 2) * 1.1;
        expect(Math.min(...contacts.map(({ y }) => y))).toBeCloseTo(-extent, 3);
        expect(Math.max(...contacts.map(({ y }) => y))).toBeCloseTo(extent, 3);
        for (const contact of contacts) {
          expect(contact.x).toBeCloseTo(expectedX, 3);
        }
      }
      if (!circle) {
        const contacts = renderedUsecaseTerminals(path, edge, start);
        expect(Math.min(...contacts.map(({ y }) => y))).toBeCloseTo(1 + Math.SQRT1_2 - refY, 4);
        expect(Math.max(...contacts.map(({ y }) => y))).toBeCloseTo(10 - Math.SQRT1_2 - refY, 4);
        for (const contact of contacts) {
          expect(contact.x).toBeCloseTo(expectedX, 3);
        }
      }
    }
  );
});
