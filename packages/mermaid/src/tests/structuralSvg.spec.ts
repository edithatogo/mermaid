import { JSDOM } from 'jsdom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installStructuralSvgMocks } from './structuralSvg.js';

const methods = [
  'getScreenCTM',
  'getTotalLength',
  'getPointAtLength',
  'isPointInFill',
  'isPointInStroke',
] as const;

describe('structural JSDOM SVG support', () => {
  let dom: JSDOM;
  let restore: (() => void) | undefined;

  beforeEach(() => {
    dom = new JSDOM('<svg xmlns="http://www.w3.org/2000/svg"><path/></svg>');
    restore = undefined;
  });

  afterEach(() => {
    restore?.();
    dom.window.close();
  });

  it('supplies missing transform and path APIs only in the selected realm and restores them', () => {
    const prototype = dom.window.SVGElement.prototype;
    const before = methods.map((name) => Object.getOwnPropertyDescriptor(prototype, name));
    const other = new JSDOM('<svg xmlns="http://www.w3.org/2000/svg"/>');
    try {
      restore = installStructuralSvgMocks(dom.window);
      const path = dom.window.document.querySelector('path')!;
      for (const name of methods) {
        expect(typeof Reflect.get(path, name), name).toBe('function');
        expect(Reflect.get(other.window.SVGElement.prototype, name), name).toBeUndefined();
      }
      const matrix = path.getScreenCTM();
      expect(matrix?.inverse().multiply(matrix)).toMatchObject({ a: 1, b: 0, c: 0, d: 1 });
      expect(Number.isFinite(path.getTotalLength())).toBe(true);
      expect(Number.isFinite(path.getPointAtLength(0).x)).toBe(true);
      restore();
      for (const [index, name] of methods.entries()) {
        expect(Object.getOwnPropertyDescriptor(prototype, name)).toEqual(before[index]);
      }
    } finally {
      other.window.close();
    }
  });

  it('preserves an existing geometry implementation and restores its exact descriptor', () => {
    const prototype = dom.window.SVGElement.prototype;
    const existing = () => ({ a: 4 });
    Object.defineProperty(prototype, 'getScreenCTM', { configurable: true, value: existing });
    const before = Object.getOwnPropertyDescriptor(prototype, 'getScreenCTM');
    restore = installStructuralSvgMocks(dom.window);
    expect(Reflect.get(prototype, 'getScreenCTM')).toBe(existing);
    expect(typeof Reflect.get(prototype, 'getTotalLength')).toBe('function');
    restore();
    expect(Object.getOwnPropertyDescriptor(prototype, 'getScreenCTM')).toEqual(before);
  });

  it('supplies missing SVG computed defaults, retains explicit paint and removes its wrapper', () => {
    const before = globalThis.getComputedStyle;
    restore = installStructuralSvgMocks(dom.window);
    const path = dom.window.document.querySelector('path')!;
    expect(globalThis.getComputedStyle(path).fillOpacity).toBe('1');
    expect(globalThis.getComputedStyle(path).strokeOpacity).toBe('1');
    path.style.fill = 'none';
    path.style.stroke = 'red';
    path.style.opacity = '0';
    path.style.fillOpacity = '0.25';
    const style = globalThis.getComputedStyle(path);
    expect(style.fill).toBe('none');
    expect(style.stroke).toBe('red');
    expect(style.opacity).toBe('0');
    expect(style.fillOpacity).toBe('0.25');
    expect(style.getPropertyValue('fill')).toBe('none');
    restore();
    expect(globalThis.getComputedStyle).toBe(before);
  });
});
