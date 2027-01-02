interface StructuralSvgWindow {
  SVGElement: { prototype: SVGElement };
}

/**
 * Fill JSDOM's missing SVG APIs for tests of DOM structure and identity only.
 * The unit-circle path and identity matrix are structural stand-ins, like the
 * existing getBBox stubs. They are not geometry evidence; browser qualification
 * must continue to use native SVG measurements without this helper.
 */
export const installStructuralSvgMocks = (window: StructuralSvgWindow): (() => void) => {
  const prototype = window.SVGElement.prototype;
  const matrix = {
    a: 1,
    b: 0,
    c: 0,
    d: 1,
    e: 0,
    f: 0,
    inverse: () => matrix,
    multiply: () => matrix,
  };
  const methods = {
    getScreenCTM: () => matrix,
    getTotalLength: () => Math.PI * 2,
    getPointAtLength: (offset: number) => ({ x: Math.cos(offset), y: Math.sin(offset) }),
    isPointInFill: ({ x, y }: { x: number; y: number }) => Math.hypot(x, y) <= 1,
    isPointInStroke: ({ x, y }: { x: number; y: number }) => Math.abs(Math.hypot(x, y) - 1) <= 0.1,
  };
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [name, method] of Object.entries(methods)) {
    if (typeof Reflect.get(prototype, name) !== 'function') {
      previous.set(name, Object.getOwnPropertyDescriptor(prototype, name));
      Object.defineProperty(prototype, name, { configurable: true, value: method });
    }
  }

  // JSDOM also omits SVG initial computed values. Retain every explicit value,
  // including transparent paint, and restore the host getter when the test ends.
  const computed = globalThis.getComputedStyle;
  const defaults: Record<string, string> = {
    fill: 'black',
    stroke: 'none',
    fillOpacity: '1',
    strokeOpacity: '1',
    opacity: '1',
  };
  globalThis.getComputedStyle = (element, pseudoElement) => {
    const style = computed(element, pseudoElement);
    return new Proxy(style, {
      get(target, property) {
        const value = Reflect.get(target, property, target) as unknown;
        if (value === '' && typeof property === 'string' && property in defaults) {
          return defaults[property];
        }
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };

  let restored = false;
  return () => {
    if (restored) {
      return;
    }
    restored = true;
    for (const [name, descriptor] of previous) {
      if (descriptor) {
        Object.defineProperty(prototype, name, descriptor);
      } else {
        Reflect.deleteProperty(prototype, name);
      }
    }
    globalThis.getComputedStyle = computed;
  };
};
