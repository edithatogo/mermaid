import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Node } from '../../rendering-util/types.js';
import type { Point } from '../../types.js';
import { intersectUsecasePaint } from './usecasePaintGeometry.js';

// Only native SVG/CSS primitives are analytic here. The production paint helper
// executes without module replacements; real browser qualification is separate.
const matrix = (scale = 1, x = 0, y = 0): DOMMatrix =>
  ({
    a: scale,
    b: 0,
    c: 0,
    d: scale,
    e: x,
    f: y,
    inverse: () => matrix(1 / scale, -x / scale, -y / scale),
    multiply: (other: DOMMatrix) =>
      matrix(scale * other.a, x + scale * other.e, y + scale * other.f),
  }) as DOMMatrix;

const circleData = (radius: number, center = 0) =>
  `M ${center + radius} 0 A ${radius} ${radius} 0 1 1 ${center - radius} 0 A ${radius} ${radius} 0 1 1 ${center + radius} 0`;

const fixture = (length = 120) => {
  const radius = length / (2 * Math.PI);
  const state = {
    center: 0,
    data: circleData(radius),
    computedData: '',
    inlineData: '',
    localName: 'path',
    animated: false,
    smil: false,
    display: 'inline',
    ownerMatrix: matrix(),
    elementMatrix: matrix(),
  };
  const svg = { ownerSVGElement: null, querySelector: () => (state.smil ? {} : null) };
  const owner = {
    ownerDocument: document,
    getRootNode: () => document,
    parentElement: {},
    ownerSVGElement: svg,
    getScreenCTM: () => state.ownerMatrix,
  } as unknown as SVGGElement;
  const pointAtLength = vi.fn((offset: number) => ({
    x: state.center + radius * Math.cos(offset / radius),
    y: radius * Math.sin(offset / radius),
  }));
  const element = {
    style: { getPropertyValue: (name: string) => (name === 'd' ? state.inlineData : '') },
    get localName() {
      return state.localName;
    },
    parentElement: owner,
    ownerSVGElement: svg,
    closest: () => null,
    getAnimations: () => (state.animated ? [{}] : []),
    getAttribute: (name: string) => (name === 'd' ? state.data : null),
    getScreenCTM: () => state.elementMatrix,
    getTotalLength: () => length,
    getPointAtLength: pointAtLength,
    isPointInFill: ({ x, y }: Point) => Math.hypot(x - state.center, y) <= radius,
    isPointInStroke: () => false,
  } as unknown as SVGGeometryElement;
  const glyph = { querySelectorAll: () => [element] } as unknown as SVGGElement;
  const style = {
    get display() {
      return state.display;
    },
    visibility: 'visible',
    opacity: '1',
    fill: 'black',
    fillOpacity: '1',
    stroke: 'none',
    strokeOpacity: '1',
    strokeWidth: '0',
    getPropertyValue: (name: string) =>
      name === 'd' ? state.computedData || `path("${state.data}")` : '',
  };
  vi.stubGlobal('getComputedStyle', () => style);
  const node = { id: 'actor', x: 0, y: 0 } as Node;
  const intersect = (point = { x: radius * 3, y: 0 }) =>
    intersectUsecasePaint(node, owner, glyph, point);
  return { state, node, radius, element, pointAtLength, intersect };
};

afterEach(() => vi.unstubAllGlobals());

describe('native Usecase path sampling reuse', () => {
  it.each(['inline CSS', 'stylesheet CSS'])(
    'resamples unobservable %s geometry with unchanged path and length keys',
    (kind) => {
      const { state, element, radius, pointAtLength, intersect } = fixture();
      const sheet = document.createElement('style');
      const attribute = element.getAttribute('d');
      const computed = getComputedStyle(element).getPropertyValue('d');
      const length = element.getTotalLength();
      const firstPoint = element.getPointAtLength(0);
      intersect();
      // Analytic primitives make a hidden contour change discriminate the nearest
      // region. Native browser checks separately cover fine CSS serialization loss.
      state.center = radius * 4;
      const data = `path("${circleData(radius, state.center)}")`;
      if (kind === 'inline CSS') {
        state.inlineData = data;
      } else {
        sheet.textContent = `path { d: ${data}; }`;
        document.head.append(sheet);
      }
      try {
        expect(element.getAttribute('d')).toBe(attribute);
        expect(getComputedStyle(element).getPropertyValue('d')).toBe(computed);
        expect(element.getTotalLength()).toBe(length);
        expect(element.getPointAtLength(0)).not.toEqual(firstPoint);
        pointAtLength.mockClear();
        const next = intersect({ x: 0, y: radius * 2 });
        expect(next.x).toBeCloseTo(state.center - (radius * 4) / Math.sqrt(20), 3);
        expect(next.y).toBeCloseTo((radius * 2) / Math.sqrt(20), 3);
        expect(pointAtLength).toHaveBeenCalledTimes(160 + 1 + 49);
      } finally {
        sheet.remove();
        state.inlineData = '';
      }
    }
  );

  it('resamples unobservable contour changes when the animation API is unavailable', () => {
    const { state, element, radius, pointAtLength, intersect } = fixture();
    intersect();
    const animationProperty = Object.getOwnPropertyDescriptor(element, 'getAnimations');
    if (!animationProperty) {
      throw new Error('The native fixture requires its animation API');
    }
    Reflect.deleteProperty(element, 'getAnimations');
    pointAtLength.mockClear();
    state.center = radius * 4;
    const next = intersect({ x: 0, y: radius * 2 });
    expect(next.x).toBeCloseTo(state.center - (radius * 4) / Math.sqrt(20), 3);
    expect(next.y).toBeCloseTo((radius * 2) / Math.sqrt(20), 3);
    expect(pointAtLength).toHaveBeenCalledTimes(160 + 1 + 49);
    Object.defineProperty(element, 'getAnimations', animationProperty);
    pointAtLength.mockClear();
    expect(intersect({ x: 0, y: radius * 2 })).toEqual(next);
    expect(pointAtLength).toHaveBeenCalledTimes(160 + 1 + 49);
  });

  it.each([
    { length: 1, samples: 32 },
    { length: 120, samples: 160 },
    { length: 8000, samples: 4096 },
  ])('retains the $samples coarse samples and all refinements', ({ length, samples }) => {
    const { radius, pointAtLength, intersect } = fixture(length);
    const first = intersect();
    expect(first.x).toBeCloseTo(radius, 5);
    expect(first.y).toBeCloseTo(0, 3);
    // count + 1 coarse points, 24 refinement pairs and one final point.
    expect(pointAtLength).toHaveBeenCalledTimes(samples + 1 + 49);
    pointAtLength.mockClear();
    expect(intersect()).toEqual(first);
    expect(pointAtLength).toHaveBeenCalledTimes(49);
  });

  it.each(['attribute', 'computed CSS'])(
    'invalidates changed %s path data at the same length',
    (kind) => {
      const { state, radius, pointAtLength, intersect } = fixture();
      intersect();
      pointAtLength.mockClear();
      state.center = radius * 4;
      if (kind === 'attribute') {
        state.data = circleData(radius, state.center);
      } else {
        state.computedData = `path("${circleData(radius, state.center)}")`;
      }
      const next = intersect({ x: radius * 8, y: 0 });
      expect(next.x).toBeCloseTo(state.center + radius, 5);
      expect(next.y).toBeCloseTo(0, 3);
      expect(pointAtLength).toHaveBeenCalledTimes(160 + 1 + 49);
    }
  );

  it('uses current node positions, matrices, targets and visibility with cached local points', () => {
    const { state, node, radius, pointAtLength, intersect } = fixture();
    intersect();
    pointAtLength.mockClear();
    node.x = 100;
    node.y = 50;
    state.ownerMatrix = matrix(2, 300, 150);
    state.elementMatrix = state.ownerMatrix.multiply(matrix(3, 20, 10));
    const next = intersect({ x: 500, y: 60 });
    expect(next.x).toBeCloseTo(100 + 20 + radius * 3, 5);
    expect(next.y).toBeCloseTo(60, 3);
    expect(pointAtLength).toHaveBeenCalledTimes(49);
    state.display = 'none';
    expect(() => intersect()).toThrow('no measurable visible glyph');
  });

  it.each(['animation', 'SMIL', 'circle', 'unresolved CSS'])(
    'does not cache %s geometry',
    (kind) => {
      const { state, radius, pointAtLength, intersect } = fixture();
      if (kind === 'animation') {
        state.animated = true;
      } else if (kind === 'SMIL') {
        state.smil = true;
      } else if (kind === 'circle') {
        state.localName = 'circle';
      } else {
        state.computedData = 'none';
      }
      intersect();
      pointAtLength.mockClear();
      // Live native geometry may change without stable serializable path data.
      state.center = radius * 4;
      const next = intersect({ x: radius * 8, y: 0 });
      expect(next.x).toBeCloseTo(state.center + radius, 5);
      expect(next.y).toBeCloseTo(0, 3);
      expect(pointAtLength).toHaveBeenCalledTimes(160 + 1 + 49);
    }
  );
});
