import type {
  GeometrySample,
  GeometrySelectors,
  NonNodeLabelOwner,
  PaintedGeometryPart,
  ViewportSample,
} from './browser-contracts.js';

// Loaded as a complete browser module; host transpiler helpers never cross
// Playwright's callback serialization boundary.
export function sampleGeometry(
  selectors: GeometrySelectors,
  browserProfile?: string
): GeometrySample {
  const svg = document.querySelector('#fixture > svg');
  if (!(svg instanceof SVGSVGElement)) {
    throw new Error('Renderer did not produce one root SVG.');
  }
  if (document.querySelectorAll('#fixture > svg').length !== 1) {
    throw new Error('Expected exactly one root SVG.');
  }
  const unsupported: string[] = [];
  const polygonBounds = (points: { x: number; y: number }[]) => ({
    minX: Math.min(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxX: Math.max(...points.map((p) => p.x)),
    maxY: Math.max(...points.map((p) => p.y)),
  });
  const transform = (element: SVGGraphicsElement, points: { x: number; y: number }[]) => {
    const ctm = element.getCTM();
    const screen = element.getScreenCTM();
    // SVGMatrix has six affine coefficients without DOMMatrix's is2D flag.
    // When the API supplies that flag, require an explicit 2D result.
    if (
      !ctm ||
      !screen ||
      ('is2D' in ctm && ctm.is2D !== true) ||
      ('is2D' in screen && screen.is2D !== true) ||
      !Number.isFinite(ctm.a * ctm.d - ctm.b * ctm.c) ||
      !Number.isFinite(screen.a * screen.d - screen.b * screen.c) ||
      ctm.a * ctm.d - ctm.b * ctm.c === 0 ||
      screen.a * screen.d - screen.b * screen.c === 0 ||
      ![
        ctm.a,
        ctm.b,
        ctm.c,
        ctm.d,
        ctm.e,
        ctm.f,
        screen.a,
        screen.b,
        screen.c,
        screen.d,
        screen.e,
        screen.f,
      ].every(Number.isFinite)
    ) {
      throw new Error(
        'Missing, non-finite SVG transform, singular transform, or non-2D transform.'
      );
    }
    return points.map((point) => ({
      x: screen.a * point.x + screen.c * point.y + screen.e,
      y: screen.b * point.x + screen.d * point.y + screen.f,
    }));
  };
  const boxPolygon = (element: SVGGraphicsElement) => {
    const box = element.getBBox();
    return transform(element, [
      { x: box.x, y: box.y },
      { x: box.x + box.width, y: box.y },
      { x: box.x + box.width, y: box.y + box.height },
      { x: box.x, y: box.y + box.height },
    ]);
  };
  const visible = (element: Element) => {
    for (let current: Element | null = element; current; current = current.parentElement) {
      const style = getComputedStyle(current);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) <= 0) {
        return false;
      }
    }
    return true;
  };
  const opacity = (element: Element, property?: 'fillOpacity' | 'strokeOpacity') => {
    let value = property ? Number(getComputedStyle(element)[property]) : 1;
    for (let ancestor: Element | null = element; ancestor; ancestor = ancestor.parentElement) {
      value *= Number(getComputedStyle(ancestor).opacity);
    }
    return value;
  };
  const checkEffects = (element: Element) => {
    for (
      let ancestor: Element | null = element;
      ancestor && ancestor !== svg.parentElement;
      ancestor = ancestor.parentElement
    ) {
      const style = getComputedStyle(ancestor);
      if (ancestor !== element && Number(style.opacity) !== 1) {
        unsupported.push(
          `Group opacity requires a compositing-aware fixture adapter: ${element.tagName}#${element.id}`
        );
      }
      if (
        style.clipPath !== 'none' ||
        style.maskImage !== 'none' ||
        style.filter !== 'none' ||
        style.mixBlendMode !== 'normal'
      ) {
        unsupported.push(
          `Clipping, masks, or filters require an explicit fixture-specific audit: ${element.tagName}#${element.id}`
        );
      }
      if (style.perspective !== 'none' || style.transform.startsWith('matrix3d(')) {
        unsupported.push(
          `Perspective or 3D transforms require an explicit fixture-specific audit: ${element.tagName}#${element.id}`
        );
      }
    }
  };
  const viewBox = svg.viewBox.baseVal;
  let viewport: ViewportSample | undefined;
  try {
    const pixels = (value: string): number => {
      if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?px$/i.test(value)) {
        throw new Error('Viewport dimensions must be resolved CSS pixel values.');
      }
      const parsed = Number(value.slice(0, -2));
      if (!Number.isFinite(parsed)) {
        throw new Error('Viewport dimensions must be finite.');
      }
      return parsed;
    };
    const style = getComputedStyle(svg);
    const width = pixels(style.width);
    const height = pixels(style.height);
    if (
      width <= 0 ||
      height <= 0 ||
      ![viewBox.x, viewBox.y, viewBox.width, viewBox.height].every(Number.isFinite) ||
      viewBox.width <= 0 ||
      viewBox.height <= 0
    ) {
      throw new Error('Viewport and viewBox dimensions must be finite and positive.');
    }
    for (const property of [
      'paddingTop',
      'paddingRight',
      'paddingBottom',
      'paddingLeft',
      'borderTopWidth',
      'borderRightWidth',
      'borderBottomWidth',
      'borderLeftWidth',
    ] as const) {
      if (pixels(style[property]) !== 0) {
        throw new Error('SVG padding or borders require an explicit viewport adapter.');
      }
    }
    for (let ancestor: Element | null = svg; ancestor; ancestor = ancestor.parentElement) {
      const ancestorStyle = getComputedStyle(ancestor);
      if (ancestorStyle.perspective !== 'none' || ancestorStyle.transform.startsWith('matrix3d(')) {
        throw new Error('Perspective or 3D transforms require an explicit viewport adapter.');
      }
    }
    const { align, meetOrSlice } = svg.preserveAspectRatio.baseVal;
    if (
      !Number.isInteger(align) ||
      align < 1 ||
      align > 10 ||
      (align !== 1 && meetOrSlice !== 1 && meetOrSlice !== 2)
    ) {
      throw new Error('Unsupported preserveAspectRatio mapping.');
    }
    let scaleX = width / viewBox.width;
    let scaleY = height / viewBox.height;
    if (align !== 1) {
      scaleX = scaleY = meetOrSlice === 1 ? Math.min(scaleX, scaleY) : Math.max(scaleX, scaleY);
    }
    // Invert the SVG viewBox fit before applying getScreenCTM. Transforming the
    // viewBox alone would overstate a slice viewport and omit unused meet margins.
    // SVG alignment values 2..10 enumerate xMin/xMid/xMax for each Y alignment.
    const offsetX =
      -viewBox.x * scaleX +
      (align === 1 ? 0 : (((align - 2) % 3) * (width - viewBox.width * scaleX)) / 2);
    const offsetY =
      -viewBox.y * scaleY +
      (align === 1 ? 0 : (Math.floor((align - 2) / 3) * (height - viewBox.height * scaleY)) / 2);
    const polygon = transform(svg, [
      { x: -offsetX / scaleX, y: -offsetY / scaleY },
      { x: (width - offsetX) / scaleX, y: -offsetY / scaleY },
      { x: (width - offsetX) / scaleX, y: (height - offsetY) / scaleY },
      { x: -offsetX / scaleX, y: (height - offsetY) / scaleY },
    ]);
    if (polygon.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))) {
      throw new Error('Viewport mapping produced non-finite screen coordinates.');
    }
    viewport = { svgId: svg.id, polygon, bounds: polygonBounds(polygon) };
  } catch (error) {
    unsupported.push(
      `SVG viewport mapping is unsupported: ${error instanceof Error ? error.message : String(error)}`
    );
  }
  const allNodes = [...svg.querySelectorAll(selectors.nodeSelector)].filter(visible);
  const labelContainerSelector = 'g[data-label-container]';
  const labelContainerElements = [...svg.querySelectorAll(labelContainerSelector)].filter(visible);
  const labelContainerIds = new Map<Element, string>();
  const usedContainerIds = new Set<string>();
  for (const container of labelContainerElements) {
    const id = container.getAttribute('data-label-container');
    if (
      !id ||
      id.trim() !== id ||
      usedContainerIds.has(id) ||
      container.closest(selectors.nodeSelector) ||
      container.parentElement?.closest(labelContainerSelector)
    ) {
      throw new Error(
        'INVALID_LABEL_CONTAINER: Label containers need unique IDs and cannot nest in graph nodes or each other.'
      );
    }
    usedContainerIds.add(id);
    labelContainerIds.set(container, id);
  }
  for (const shape of svg.querySelectorAll('rect, circle, ellipse, polygon, path')) {
    if (
      shape.closest('defs, marker, clipPath, mask, pattern, symbol') ||
      shape.closest(selectors.nodeSelector) ||
      !visible(shape)
    ) {
      continue;
    }
    const style = getComputedStyle(shape);
    if (style.fill !== 'none' && Number(style.fillOpacity) > 0) {
      const container = shape.closest(labelContainerSelector);
      if (
        container &&
        labelContainerIds.has(container) &&
        container.querySelector(selectors.shapeSelector) === shape
      ) {
        continue;
      }
      unsupported.push(
        `Filled shape outside audited nodes can alter label backgrounds: ${shape.tagName}#${shape.id}`
      );
    }
  }
  const nodeId = (element: Element) => element.getAttribute(selectors.idAttribute) ?? element.id;
  const visiblePaint = (color: string, alpha: number) =>
    color !== 'none' &&
    color !== 'transparent' &&
    !/^rgba\([^)]*,\s*0(?:\.0*)?\s*\)$/.test(color) &&
    !/^rgba?\([^)]*\/\s*0(?:\.0*)?%?\s*\)$/.test(color) &&
    alpha > 0;
  const pathData = (element: SVGPathElement) => {
    // CSS d overrides the presentation attribute. Subpath reconstruction and
    // closed-path validation must use the same effective geometry as the browser.
    const value = getComputedStyle(element).getPropertyValue('d').trim();
    if (value === 'none') {
      return '';
    }
    if (!value) {
      return element.getAttribute('d') ?? '';
    }
    const match = /^path\((["'])([^"'\\]*)\1\)$/.exec(value);
    if (!match) {
      throw new Error('Unsupported effective SVG path data.');
    }
    return match[2];
  };
  const sampleCubicPath = (element: SVGPathElement, description: string, owner: string) => {
    if (browserProfile !== 'chromium/159.0.8154.6') {
      return undefined;
    }
    // Other command families retain native sampling until their bounds are implemented.
    const tokens = description.match(/[A-DF-Za-df-z]|[+-]?\d*\.?\d+(?:[Ee][+-]?\d+)?/g) ?? [];
    if (tokens.some((token) => /^[A-Za-z]$/.test(token) && !/^[CLMZ]$/.test(token))) {
      return undefined;
    }
    if (tokens[0] !== 'M' || tokens.length < 3) {
      return undefined;
    }
    const matrix = element.getScreenCTM()!;
    const numbers = tokens.filter((token) => !/^[A-Za-z]$/.test(token)).map(Number);
    if (!numbers.every(Number.isFinite)) {
      throw new Error(`Composite ${owner} has non-finite cubic coordinates.`);
    }
    // The verified Chromium profile serializes six significant digits. Include
    // both coordinate uncertainties after the actual affine transform.
    const magnitude = numbers.reduce((maximum, value) => Math.max(maximum, Math.abs(value)), 1);
    const scale = Math.hypot(matrix.a, matrix.b, matrix.c, matrix.d);
    const serializedError = Math.SQRT2 * magnitude * 1e-5 * scale;
    const arithmeticError =
      Number.EPSILON * 512 * Math.max(1, Math.abs(matrix.e), Math.abs(matrix.f), scale * magnitude);
    const baseError = serializedError + arithmeticError;
    const budget = 0.025 - baseError;
    if (!(budget > 0) || !Number.isFinite(baseError)) {
      throw new Error(
        `Composite ${owner} cannot certify computed path precision with the supported allocation inside the 0.1 pixel envelope.`
      );
    }
    interface Vertex {
      x: number;
      y: number;
    }
    const points: Vertex[] = [];
    const midpoint = (a: Vertex, b: Vertex): Vertex => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const distance = (point: Vertex, a: Vertex, b: Vertex) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const square = dx * dx + dy * dy;
      const fraction =
        square === 0
          ? 0
          : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / square));
      return Math.hypot(point.x - a.x - fraction * dx, point.y - a.y - fraction * dy);
    };
    const append = (point: Vertex) => {
      const previous = points.at(-1);
      if (previous?.x === point.x && previous.y === point.y) {
        return;
      }
      if (points.length >= 4096) {
        throw new Error(
          `Composite ${owner} exceeds the 4096 cubic sampling capacity for the 0.1 pixel envelope.`
        );
      }
      points.push(point);
    };
    let flatness = 0;
    const cubic = (a: Vertex, b: Vertex, c: Vertex, d: Vertex) => {
      const pending = [{ a, b, c, d, depth: 0 }];
      while (pending.length) {
        const curve = pending.pop()!;
        const deviation = Math.max(
          distance(curve.b, curve.a, curve.d),
          distance(curve.c, curve.a, curve.d)
        );
        const coincident = curve.a.x === curve.d.x && curve.a.y === curve.d.y;
        if (deviation <= budget && (!coincident || deviation === 0)) {
          flatness = Math.max(flatness, deviation);
          append(curve.d);
          continue;
        }
        if (curve.depth >= 32 || points.length + pending.length >= 4096) {
          throw new Error(
            `Composite ${owner} exceeds the 4096 cubic sampling capacity for the 0.1 pixel envelope.`
          );
        }
        const ab = midpoint(curve.a, curve.b);
        const bc = midpoint(curve.b, curve.c);
        const cd = midpoint(curve.c, curve.d);
        const abc = midpoint(ab, bc);
        const bcd = midpoint(bc, cd);
        const center = midpoint(abc, bcd);
        pending.push(
          { a: center, b: bcd, c: cd, d: curve.d, depth: curve.depth + 1 },
          { a: curve.a, b: ab, c: abc, d: center, depth: curve.depth + 1 }
        );
      }
    };
    let at = 0;
    let command = '';
    let current: Vertex | undefined;
    let first: Vertex | undefined;
    const readPoint = () => {
      const x = Number(tokens[at++]);
      const y = Number(tokens[at++]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        throw new Error(`Composite ${owner} has unsupported cubic command syntax.`);
      }
      return {
        x: matrix.a * x + matrix.c * y + matrix.e,
        y: matrix.b * x + matrix.d * y + matrix.f,
      };
    };
    while (at < tokens.length) {
      if (/^[A-Za-z]$/.test(tokens[at])) {
        command = tokens[at++];
      }
      if (command === 'M') {
        current = readPoint();
        first = current;
        append(current);
        command = 'L';
      } else if (command === 'L' && current) {
        current = readPoint();
        append(current);
      } else if (command === 'C' && current) {
        const one = readPoint();
        const two = readPoint();
        const end = readPoint();
        cubic(current, one, two, end);
        current = end;
      } else if (command === 'Z' && current && first) {
        append(first);
        current = first;
        command = '';
      } else {
        throw new Error(`Composite ${owner} has unsupported cubic command syntax.`);
      }
    }
    return { points, error: baseError + flatness };
  };
  const needsFillRegion = (points: { x: number; y: number }[]) => {
    const turn = (
      a: { x: number; y: number },
      b: { x: number; y: number },
      c: { x: number; y: number }
    ) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      for (let j = i + 2; j < points.length; j++) {
        if (i === 0 && j === points.length - 1) {
          continue;
        }
        const c = points[j];
        const d = points[(j + 1) % points.length];
        if (turn(a, b, c) * turn(a, b, d) < 0 && turn(c, d, a) * turn(c, d, b) < 0) {
          return true;
        }
      }
    }
    // A collinear sampled contour can describe either no fill or a thin real
    // fill inside the declared error envelope. Keep its contours and require
    // region validation to fail closed; never substitute its nonzero bounds.
    const origin = points[0];
    const signedArea = points.reduce((sum, point, index) => {
      const next = points[(index + 1) % points.length];
      return (
        sum +
        (point.x - origin.x) * (next.y - origin.y) -
        (next.x - origin.x) * (point.y - origin.y)
      );
    }, 0);
    return signedArea === 0;
  };
  const sampleEllipse = (element: SVGCircleElement | SVGEllipseElement, description: string) => {
    const box = element.getBBox();
    if (
      ![box.x, box.y, box.width, box.height].every(Number.isFinite) ||
      box.width < 0 ||
      box.height < 0
    ) {
      throw new Error(`${description} has invalid measured ellipse geometry.`);
    }
    if (box.width === 0 || box.height === 0) {
      return undefined;
    }
    const rx = box.width / 2;
    const ry = box.height / 2;
    const cx = box.x + rx;
    const cy = box.y + ry;
    const matrix = element.getScreenCTM();
    transform(element, [{ x: 0, y: 0 }]);
    if (!matrix) {
      throw new Error(`${description} has no screen transform.`);
    }
    // This matrix norm bounds the screen-space chord error for the actual
    // CSS-resolved ellipse, including rotation, unequal scales and shear.
    const radiusBound = Math.hypot(matrix.a * rx, matrix.b * rx, matrix.c * ry, matrix.d * ry);
    if (!Number.isFinite(radiusBound) || radiusBound <= 0) {
      throw new Error(`${description} has an invalid ellipse transform bound.`);
    }
    const requestedCount = Math.max(
      32,
      Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - 0.1 / Math.max(radiusBound, 0.1))))
    );
    const count = Math.min(4096, requestedCount);
    const error = radiusBound * (1 - Math.cos(Math.PI / count));
    if (requestedCount > count || error > 0.1) {
      unsupported.push(
        `${description} exceeds the curve sampling capacity for a 0.1 pixel envelope.`
      );
    }
    return {
      points: transform(
        element,
        Array.from({ length: count }, (_, index) => ({
          x: cx + rx * Math.cos((index * Math.PI * 2) / count),
          y: cy + ry * Math.sin((index * Math.PI * 2) / count),
        }))
      ),
      error,
    };
  };
  // A computed path can round a real curve to a point. Only static attribute
  // geometry with an independently exact point subpath may use the round-cap
  // disk representation. Ambiguous CSS/animation provenance remains unsupported.
  const attributeGeometryIsAuthoritative = (element: SVGPathElement) => {
    if (
      element.getRootNode() !== document ||
      element.style.getPropertyValue('d') ||
      element.style.getPropertyValue('all') ||
      document.getAnimations().length !== 0 ||
      document.querySelector('animate,animateMotion,animateTransform,set,discard')
    ) {
      return false;
    }
    const visited = new Set<CSSStyleSheet>();
    const inspectRules = (rules: CSSRuleList): boolean => {
      for (const rule of rules) {
        if (rule instanceof CSSImportRule) {
          if (!rule.styleSheet || !inspectSheet(rule.styleSheet)) {
            return false;
          }
          continue;
        }
        const nested = rule as CSSRule & {
          style?: CSSStyleDeclaration;
          cssRules?: CSSRuleList;
        };
        if (
          nested.style &&
          (!(nested.style instanceof CSSStyleDeclaration) ||
            nested.style.getPropertyValue('d') ||
            nested.style.getPropertyValue('all'))
        ) {
          return false;
        }
        if (nested.cssRules) {
          if (!inspectRules(nested.cssRules)) {
            return false;
          }
        } else if (
          !nested.style &&
          rule.type !== CSSRule.CHARSET_RULE &&
          rule.type !== CSSRule.NAMESPACE_RULE
        ) {
          return false;
        }
      }
      return true;
    };
    const inspectSheet = (sheet: CSSStyleSheet): boolean => {
      if (visited.has(sheet)) {
        return true;
      }
      visited.add(sheet);
      return inspectRules(sheet.cssRules);
    };
    try {
      // A pending or unreadable sheet cannot provide a negative CSS certificate.
      for (const source of document.querySelectorAll('style,link[rel~="stylesheet"]')) {
        const sheet = (source as HTMLStyleElement | HTMLLinkElement).sheet;
        if (!sheet || !inspectSheet(sheet)) {
          return false;
        }
      }
      return [...document.styleSheets, ...document.adoptedStyleSheets].every(inspectSheet);
    } catch {
      return false;
    }
  };
  const nativePointStroke = (
    element: SVGPathElement,
    subpathIndex: number,
    computedCount: number,
    computedPath: string,
    computedPoint: { x: number; y: number },
    error: number
  ) => {
    if (!attributeGeometryIsAuthoritative(element)) {
      return undefined;
    }
    const authored = element.getAttribute('d') ?? '';
    if (!/^\s*M/.test(authored) || authored.includes('m')) {
      return undefined;
    }
    const subpaths = authored.match(/M[^M]*/g) ?? [];
    const source = subpaths[subpathIndex];
    if (subpaths.length !== computedCount || !source) {
      return undefined;
    }
    // This bounded form is the actual open Rough.js point stroke. Do not infer
    // other command families, fills or merely rounded coincident control points.
    const tokens = source.match(/[A-DF-Za-df-z]|[+-]?\d*\.?\d+(?:[Ee][+-]?\d+)?/g) ?? [];
    const computedTokens =
      computedPath.match(/[A-DF-Za-df-z]|[+-]?\d*\.?\d+(?:[Ee][+-]?\d+)?/g) ?? [];
    if (
      tokens.length !== 10 ||
      tokens[0] !== 'M' ||
      tokens[3] !== 'C' ||
      computedTokens.length !== 10 ||
      computedTokens[0] !== 'M' ||
      computedTokens[3] !== 'C'
    ) {
      return undefined;
    }
    const coordinates = [tokens[1], tokens[2], ...tokens.slice(4)].map(Number);
    if (
      !coordinates.every(Number.isFinite) ||
      !coordinates.every((coordinate, index) => coordinate === coordinates[index % 2])
    ) {
      return undefined;
    }
    const native = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    native.setAttribute('d', source);
    if (native.getTotalLength() !== 0) {
      return undefined;
    }
    const center = transform(element, [native.getPointAtLength(0)])[0];
    if (
      !Number.isFinite(center.x) ||
      !Number.isFinite(center.y) ||
      Math.hypot(center.x - computedPoint.x, center.y - computedPoint.y) > error
    ) {
      return undefined;
    }
    return center;
  };
  const sampleOutline = (node: Element, id: string, containerSelector: string) => {
    const selected = node.matches(selectors.shapeSelector)
      ? node
      : node.querySelector(selectors.shapeSelector);
    if (!(selected instanceof SVGGraphicsElement)) {
      throw new Error(`Node ${id} has no matching SVG shape.`);
    }
    const shape = selected;
    const shapeStyle = getComputedStyle(shape);
    if (shape.closest(containerSelector) !== node) {
      throw new Error(`Node ${id} selected another container's shape instead of its own outline.`);
    }
    if (
      !visible(shape) ||
      shapeStyle.fill === 'none' ||
      shapeStyle.fill === 'transparent' ||
      /[,/]\s*0(?:\.0*)?%?\s*\)$/.test(shapeStyle.fill) ||
      opacity(shape, 'fillOpacity') <= 0
    ) {
      throw new Error(
        `Node ${id} selected an invisible or unfilled audit shape; select its actual visible filled container.`
      );
    }
    checkEffects(shape);
    let polygon = boxPolygon(shape);
    let approximate = false;
    let approximationErrorPx = 0;
    const screenMatrix = shape.getScreenCTM()!;
    if (shape instanceof SVGCircleElement || shape instanceof SVGEllipseElement) {
      const curve = sampleEllipse(shape, `Node ${id}`);
      if (!curve) {
        throw new Error(`Node ${id} has no actual visible circle or ellipse geometry.`);
      }
      polygon = curve.points;
      approximationErrorPx = curve.error;
      approximate = true;
    } else if (shape instanceof SVGPolygonElement) {
      polygon = transform(
        shape,
        Array.from({ length: shape.points.numberOfItems }, (_unused, n) => {
          const p = shape.points.getItem(n);
          return { x: p.x, y: p.y };
        })
      );
    } else if (shape instanceof SVGPathElement) {
      const description = pathData(shape);
      if (!/[Zz]\s*$/.test(description) || (description.match(/[Mm]/g) ?? []).length !== 1) {
        unsupported.push(
          `Node ${id} has an open or compound outline; annotate a single closed audit outline.`
        );
      }
      const length = shape.getTotalLength();
      const scaleBound = Math.hypot(screenMatrix.a, screenMatrix.b, screenMatrix.c, screenMatrix.d);
      const requestedCount = Math.max(32, Math.ceil((scaleBound * length) / 0.2));
      const count = Math.min(4096, requestedCount);
      approximationErrorPx = (scaleBound * length) / (2 * count);
      if (requestedCount > count) {
        unsupported.push(
          `Node ${id} exceeds the path sampling capacity for a 0.1 pixel arc-length envelope.`
        );
      }
      polygon = transform(
        shape,
        Array.from({ length: count }, (_unused, n) => {
          const point = shape.getPointAtLength((n * length) / count);
          return { x: point.x, y: point.y };
        })
      );
      approximate = true;
    } else if (shape instanceof SVGRectElement) {
      if (shape.rx.baseVal.value > 0 || shape.ry.baseVal.value > 0) {
        unsupported.push(
          `Node ${id} has rounded corners; supply a closed path outline to audit corner clipping.`
        );
      }
    } else {
      unsupported.push(`Node ${id} uses unsupported ${shape.tagName} geometry.`);
    }
    if (polygon.length < 3 || polygon.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
      throw new Error(`Node ${id} has invalid outline coordinates.`);
    }
    const style = getComputedStyle(shape);
    return {
      polygon,
      bounds: polygonBounds(polygon),
      fill: style.fill,
      opacity: opacity(shape, 'fillOpacity'),
      approximate,
      approximationErrorPx,
    };
  };
  const sampleComposite = (node: Element, id: string) => {
    const parts: PaintedGeometryPart[] = [];
    const primitiveSelector = 'rect,circle,ellipse,polygon,path,line,polyline';
    const primitives = [
      ...(node.matches(primitiveSelector) ? [node] : []),
      ...node.querySelectorAll(primitiveSelector),
    ].filter(
      (element) =>
        element.closest(selectors.nodeSelector) === node &&
        visible(element) &&
        !element.closest('defs,marker,clipPath,mask,pattern,symbol')
    );
    if (node.querySelector('image,use')) {
      unsupported.push(`Composite ${id} contains an unsupported image or use reference.`);
    }
    for (const [index, element] of primitives.entries()) {
      if (!(element instanceof SVGGeometryElement)) {
        throw new Error(`Composite ${id} contains non-geometric paint.`);
      }
      const style = getComputedStyle(element);
      if (
        [style.markerStart, style.markerMid, style.markerEnd].some((marker) => marker !== 'none')
      ) {
        unsupported.push('Composite marker paint needs an explicit measured geometry adapter.');
      }
      const filled = visiblePaint(style.fill, opacity(element, 'fillOpacity'));
      // A computed zero width paints no stroke, even with an inherited stroke color.
      let stroked =
        Number.parseFloat(style.strokeWidth) !== 0 &&
        visiblePaint(style.stroke, opacity(element, 'strokeOpacity'));
      if (!filled && !stroked) {
        continue;
      }
      checkEffects(element);
      if ((filled && !/^rgba?\(/.test(style.fill)) || (stroked && !/^rgba?\(/.test(style.stroke))) {
        unsupported.push(
          `Composite ${id} needs solid computed fill/stroke colors; gradients and patterns are not measured.`
        );
      }
      const matrix = element.getScreenCTM();
      // Also validate the complete transform through the ordinary sampler.
      transform(element, [{ x: 0, y: 0 }]);
      if (!matrix) {
        throw new Error(`Composite ${id} has no screen transform.`);
      }
      const scaleX = Math.hypot(matrix.a, matrix.b);
      const scaleY = Math.hypot(matrix.c, matrix.d);
      const similarity =
        Math.abs(scaleX - scaleY) <= 1e-6 * Math.max(scaleX, scaleY) &&
        Math.abs(matrix.a * matrix.c + matrix.b * matrix.d) <= 1e-6 * scaleX * scaleY;
      const strokeWidthPx = Number.parseFloat(style.strokeWidth) * scaleX;
      if (
        stroked &&
        (!similarity ||
          style.vectorEffect !== 'none' ||
          style.strokeDasharray !== 'none' ||
          style.strokeLinecap !== 'round' ||
          style.strokeLinejoin !== 'round' ||
          !/^[\d.]+px$/.test(style.strokeWidth) ||
          !Number.isFinite(strokeWidthPx) ||
          strokeWidthPx <= 0)
      ) {
        unsupported.push(
          `Composite ${id} stroke requires a similarity transform, solid dash-free paint, round caps/joins and positive width.`
        );
        // Retain actual fill, but do not manufacture a measured stroke for unsupported paint.
        stroked = false;
      }
      const geometries: {
        geometry: SVGGeometryElement;
        closed: boolean;
        canFill: boolean;
        path?: string;
      }[] = [];
      if (element instanceof SVGPathElement) {
        const d = pathData(element);
        // Preserve the bounded adapter's absolute-source contract even when
        // computed d normalizes a relative presentation attribute to absolute.
        if (
          d.includes('m') ||
          (element.getAttribute('d') ?? '').includes('m') ||
          !/^\s*M/.test(d)
        ) {
          unsupported.push(
            `Composite ${id} requires absolute compound moveto coordinates for independent painted subpaths.`
          );
          continue;
        }
        const subpaths = d.match(/M[^M]*/g) ?? [];
        if (subpaths.length > 256) {
          unsupported.push(`Composite ${id} exceeds the bounded subpath sampling capacity.`);
          continue;
        }
        for (const subpath of subpaths) {
          const geometry = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          geometry.setAttribute('d', subpath);
          // A single straight segment has exactly zero filled area. Do not infer
          // a tiny filled triangle from getPointAtLength's floating-point noise.
          const tokens = subpath.match(/[A-DF-Za-df-z]|[+-]?\d*\.?\d+(?:[Ee][+-]?\d+)?/g) ?? [];
          const singleLine =
            tokens[0] === 'M' &&
            ((tokens.length === 6 && /^[Ll]$/.test(tokens[3])) ||
              (tokens.length === 5 && /^[HVhv]$/.test(tokens[3])));
          geometries.push({
            geometry,
            closed: /[Zz]\s*$/.test(subpath),
            canFill: !singleLine,
            path: subpath,
          });
        }
      } else {
        geometries.push({
          geometry: element,
          closed: !(element instanceof SVGLineElement || element instanceof SVGPolylineElement),
          canFill:
            !(element instanceof SVGLineElement) &&
            (!(element instanceof SVGPolylineElement) || element.points.numberOfItems > 2),
        });
      }
      const elementParts: PaintedGeometryPart[] = [];
      for (const [subpath, { geometry, closed, canFill, path }] of geometries.entries()) {
        if (!stroked && !(filled && canFill)) {
          continue;
        }
        const rect = geometry instanceof SVGRectElement ? geometry.getBBox() : undefined;
        if (
          rect &&
          (![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) ||
            rect.width < 0 ||
            rect.height < 0)
        ) {
          throw new Error(`Composite ${id} has invalid measured rectangle geometry.`);
        }
        // A zero dimension disables SVG rectangle paint, including its stroke.
        if (rect && (rect.width === 0 || rect.height === 0)) {
          continue;
        }
        const sharpRectangle =
          rect &&
          ['rx', 'ry'].every((property) =>
            /^(?:auto|0(?:px|%)?)$/.test(style.getPropertyValue(property).trim())
          );
        let points: { x: number; y: number }[];
        let approximate = false;
        let error = 0;
        const cubicPath =
          path && element instanceof SVGPathElement
            ? sampleCubicPath(element, path, id)
            : undefined;
        if (cubicPath) {
          points = cubicPath.points;
          error = cubicPath.error;
          approximate = true;
          if (
            closed &&
            points.length > 1 &&
            points[0].x === points.at(-1)!.x &&
            points[0].y === points.at(-1)!.y
          ) {
            points = points.slice(0, -1);
          }
          if (points.length < 2) {
            const center =
              !filled && stroked && points.length === 1 && path && element instanceof SVGPathElement
                ? nativePointStroke(element, subpath, geometries.length, path, points[0], error)
                : undefined;
            if (!center) {
              unsupported.push(
                `Composite ${id} computed path collapsed to a point; native paint cannot be certified.`
              );
              continue;
            }
            // The existing solid round-stroke capsule with coincident endpoints
            // is the real disk (SVG 2 painting#LineCaps), not empty geometry.
            points = [center, center];
          }
        } else if (sharpRectangle) {
          // getBBox resolves actual CSS geometry. For an unrounded rect only,
          // its four corners are the exact primitive, not a proxy for its paint.
          points = transform(element, [
            { x: rect.x, y: rect.y },
            { x: rect.x + rect.width, y: rect.y },
            { x: rect.x + rect.width, y: rect.y + rect.height },
            { x: rect.x, y: rect.y + rect.height },
          ]);
        } else if (geometry instanceof SVGCircleElement || geometry instanceof SVGEllipseElement) {
          const curve = sampleEllipse(geometry, `Composite ${id}`);
          if (!curve) {
            continue;
          }
          points = curve.points;
          error = curve.error;
          approximate = true;
        } else {
          const length = geometry.getTotalLength();
          if (!Number.isFinite(length) || length < 0) {
            throw new Error(`Composite ${id} has invalid path length.`);
          }
          if (length === 0) {
            unsupported.push(
              `Composite ${id} reconstructed path collapsed to zero length; native paint cannot be certified.`
            );
            continue;
          }
          const scaleBound = Math.hypot(matrix.a, matrix.b, matrix.c, matrix.d);
          const requestedCount = Math.max(32, Math.ceil((scaleBound * length) / 0.2));
          const count = Math.min(4096, requestedCount);
          error = (scaleBound * length) / (2 * count);
          approximate = true;
          if (requestedCount > count) {
            unsupported.push(`Composite ${id} exceeds the 0.1 pixel path sampling envelope.`);
          }
          points = transform(
            element,
            Array.from({ length: count + (closed ? 0 : 1) }, (_, at) => {
              const point = geometry.getPointAtLength((at * length) / count);
              return { x: point.x, y: point.y };
            })
          );
        }
        const box = polygonBounds(points);
        if (filled && canFill) {
          const fillPoints =
            points.length > 1 &&
            points[0].x === points.at(-1)!.x &&
            points[0].y === points.at(-1)!.y
              ? points.slice(0, -1)
              : points;
          elementParts.push({
            id: `${id}-${index}-${subpath}-fill`,
            kind: 'fill',
            points: fillPoints,
            closed: true,
            bounds: box,
            color: style.fill,
            opacity: opacity(element, 'fillOpacity'),
            approximate,
            approximationErrorPx: error,
          });
        }
        if (stroked) {
          const radius = strokeWidthPx / 2;
          elementParts.push({
            id: `${id}-${index}-${subpath}-stroke`,
            kind: 'stroke',
            points,
            closed,
            bounds: {
              minX: box.minX - radius,
              minY: box.minY - radius,
              maxX: box.maxX + radius,
              maxY: box.maxY + radius,
            },
            color: style.stroke,
            opacity: opacity(element, 'strokeOpacity'),
            strokeWidthPx,
            approximate,
            approximationErrorPx: error,
          });
        }
      }
      const fills = elementParts.filter((part) => part.kind === 'fill');
      if (fills.length > 1 || fills.some((part) => needsFillRegion(part.points))) {
        const contours = fills.map((part) => part.points);
        if (contours.reduce((sum, contour) => sum + contour.length, 0) > 4096) {
          unsupported.push(`Composite ${id} exceeds the 4096 fill-region sampling capacity.`);
        }
        const fillRule = style.fillRule;
        if (fillRule !== 'nonzero' && fillRule !== 'evenodd') {
          throw new Error(`Composite ${id} has an unknown computed fill rule.`);
        }
        if (fillRule !== 'nonzero') {
          unsupported.push(
            `Composite ${id} needs a measured adapter for its ${fillRule} fill rule.`
          );
        }
        parts.push({
          ...fills[0],
          id: `${id}-${index}-region-fill`,
          points: [],
          region: { fillRule, contours },
          bounds: polygonBounds(contours.flat()),
          approximate: fills.some((part) => part.approximate),
          approximationErrorPx: Math.max(...fills.map((part) => part.approximationErrorPx)),
        });
        parts.push(...elementParts.filter((part) => part.kind === 'stroke'));
      } else {
        parts.push(...elementParts);
      }
    }
    if (!parts.length) {
      throw new Error(
        `Composite ${id} has no actual visible painted geometry. ${unsupported.join(' ')}`
      );
    }
    return {
      parts,
      polygon: [],
      bounds: {
        minX: Math.min(...parts.map((part) => part.bounds.minX)),
        minY: Math.min(...parts.map((part) => part.bounds.minY)),
        maxX: Math.max(...parts.map((part) => part.bounds.maxX)),
        maxY: Math.max(...parts.map((part) => part.bounds.maxY)),
      },
      fill: 'none',
      opacity: 1,
      approximate: parts.some((part) => part.approximate),
      approximationErrorPx: Math.max(...parts.map((part) => part.approximationErrorPx)),
    };
  };
  const nodes = allNodes.map((node, index) => {
    const id = nodeId(node);
    if (!id) {
      throw new Error(`Node ${index} has no ${selectors.idAttribute} or id.`);
    }
    const ancestors: string[] = [];
    for (
      let parent = node.parentElement?.closest(selectors.nodeSelector);
      parent;
      parent = parent.parentElement?.closest(selectors.nodeSelector)
    ) {
      ancestors.push(nodeId(parent));
    }
    return {
      id: `node-${index}`,
      nodeId: id,
      ancestors,
      ...(node.getAttribute('data-geometry') === 'composite'
        ? sampleComposite(node, id)
        : sampleOutline(node, id, selectors.nodeSelector)),
    };
  });
  // SVG marker instances have no exposed DOM. Reconstruct only supported paint
  // from the referenced live marker, using SVG2 marker coordinates and clipping.
  const sampleMarker = (
    edge: SVGPathElement,
    end: 'start' | 'end'
  ): GeometrySample['edges'][number]['startMarker'] => {
    const edgeStyle = getComputedStyle(edge);
    const reference = end === 'start' ? edgeStyle.markerStart : edgeStyle.markerEnd;
    if (!reference || reference === 'none') {
      return undefined;
    }
    const fail = (message: string): never => {
      throw new Error(`Marker ${end}: ${message}`);
    };
    const urlMatch = /^url\(["']?([^"')]+)["']?\)$/.exec(reference);
    if (!urlMatch) {
      return fail('requires one actual local marker reference.');
    }
    const url = new URL(urlMatch[1], document.baseURI);
    if (url.href.split('#')[0] !== document.URL.split('#')[0] || !url.hash) {
      return fail('external marker references are not measured.');
    }
    const markerId = decodeURIComponent(url.hash.slice(1));
    const matches = [...svg.querySelectorAll('[id]')].filter((element) => element.id === markerId);
    const marker = matches[0];
    if (matches.length !== 1 || !(marker instanceof SVGMarkerElement)) {
      return fail('reference must resolve to one actual marker in this SVG.');
    }
    checkEffects(edge);
    checkEffects(marker);
    const markerStyle = getComputedStyle(marker);
    if (
      edgeStyle.vectorEffect !== 'none' ||
      markerStyle.transform !== 'none' ||
      marker.hasAttribute('transform') ||
      marker.querySelector('animate,animateTransform,set') ||
      markerStyle.animationName !== 'none'
    ) {
      return fail('unsupported vector effect, animation or marker transform.');
    }
    if (!['hidden', 'visible'].includes(markerStyle.overflow)) {
      return fail('unsupported marker viewport clipping mode.');
    }
    const lengthValue = (length: SVGAnimatedLength, name: string) => {
      const value = length.baseVal;
      if (![1, 5].includes(value.unitType) || !Number.isFinite(value.valueInSpecifiedUnits)) {
        return fail(`${name} requires a finite number or pixel length.`);
      }
      return value.valueInSpecifiedUnits;
    };
    const width = lengthValue(marker.markerWidth, 'markerWidth');
    const height = lengthValue(marker.markerHeight, 'markerHeight');
    const refX = lengthValue(marker.refX, 'refX');
    const refY = lengthValue(marker.refY, 'refY');
    if (width <= 0 || height <= 0) {
      return fail('has no positive viewport.');
    }
    const markerUnits =
      marker.markerUnits.baseVal === 1
        ? 'userSpaceOnUse'
        : marker.markerUnits.baseVal === 2
          ? 'strokeWidth'
          : undefined;
    if (!markerUnits) {
      return fail('unknown markerUnits.');
    }
    const unitScale = markerUnits === 'strokeWidth' ? Number.parseFloat(edgeStyle.strokeWidth) : 1;
    if (
      !(unitScale > 0) ||
      !Number.isFinite(unitScale) ||
      (markerUnits === 'strokeWidth' && !/^[\d.]+px$/.test(edgeStyle.strokeWidth))
    ) {
      return fail('unresolved edge stroke width.');
    }
    const vb = marker.hasAttribute('viewBox')
      ? marker.viewBox.baseVal
      : { x: 0, y: 0, width, height };
    if (
      ![vb.x, vb.y, vb.width, vb.height].every(Number.isFinite) ||
      vb.width <= 0 ||
      vb.height <= 0
    ) {
      return fail('invalid viewBox.');
    }
    let sx = width / vb.width;
    let sy = height / vb.height;
    const ratio = marker.preserveAspectRatio.baseVal;
    if (ratio.align < 1 || ratio.align > 10 || ![1, 2].includes(ratio.meetOrSlice)) {
      return fail('unsupported preserveAspectRatio.');
    }
    if (ratio.align !== 1) {
      sx = sy = ratio.meetOrSlice === 2 ? Math.max(sx, sy) : Math.min(sx, sy);
    }
    const alignX = ratio.align === 1 ? 0 : ((ratio.align - 2) % 3) / 2;
    const alignY = ratio.align === 1 ? 0 : Math.floor((ratio.align - 2) / 3) / 2;
    const clip = {
      minX: vb.x - (width / sx - vb.width) * alignX,
      minY: vb.y - (height / sy - vb.height) * alignY,
      maxX: vb.x - (width / sx - vb.width) * alignX + width / sx,
      maxY: vb.y - (height / sy - vb.height) * alignY + height / sy,
    };
    interface V {
      x: number;
      y: number;
    }
    interface Subpath {
      points: V[];
      closed: boolean;
      curved: boolean;
      first?: V;
      last?: V;
    }
    const subtract = (a: V, b: V): V => ({ x: a.x - b.x, y: a.y - b.y });
    const cross = (a: V, b: V) => a.x * b.y - a.y * b.x;
    const normalize = (v: V) => {
      const size = Math.hypot(v.x, v.y);
      return size > 0 ? { x: v.x / size, y: v.y / size } : undefined;
    };
    const parsePath = (data: string): Subpath[] => {
      const pattern = /[A-Za-z]|[+-]?(?:\d*\.\d+|\d+\.?\d*)(?:[Ee][+-]?\d+)?/g;
      const tokens = data.match(pattern) ?? [];
      if (data.replace(pattern, '').replace(/[\s,]/g, '') || tokens.length > 4096) {
        return fail('unparsed or excessive path data.');
      }
      const result: Subpath[] = [];
      let sub: Subpath | undefined;
      let current: V = { x: 0, y: 0 };
      let command = '';
      let previousCommand = '';
      let cubicControl: V | undefined;
      let quadraticControl: V | undefined;
      let at = 0;
      while (at < tokens.length) {
        if (/^[A-Za-z]$/.test(tokens[at])) {
          command = tokens[at++];
        }
        const upper = command.toUpperCase();
        const relative = command !== upper;
        if (upper === 'Z') {
          if (!sub || sub.closed) {
            return fail('invalid closed path.');
          }
          sub.closed = true;
          current = sub.points[0];
          command = '';
          previousCommand = upper;
          continue;
        }
        const count = (
          { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2 } as Record<string, number>
        )[upper];
        if (!count || at + count > tokens.length) {
          return fail('unsupported path command (arcs require a separate tangent adapter).');
        }
        const values = tokens.slice(at, at + count).map(Number);
        if (!values.every(Number.isFinite)) {
          return fail('invalid path coordinates.');
        }
        at += count;
        const point = (index: number): V => ({
          x: values[index] + (relative ? current.x : 0),
          y: values[index + 1] + (relative ? current.y : 0),
        });
        if (upper === 'M') {
          current = point(0);
          sub = { points: [current], closed: false, curved: false };
          result.push(sub);
          command = relative ? 'l' : 'L';
          cubicControl = quadraticControl = undefined;
          previousCommand = upper;
          continue;
        }
        if (!sub || sub.closed) {
          return fail('drawing command requires an open subpath.');
        }
        const start = current;
        let destination: V;
        let controls: V[] = [];
        if (upper === 'H') {
          destination = { x: values[0] + (relative ? current.x : 0), y: current.y };
        } else if (upper === 'V') {
          destination = { x: current.x, y: values[0] + (relative ? current.y : 0) };
        } else if (upper === 'C') {
          controls = [point(0), point(2)];
          destination = point(4);
        } else if (upper === 'S') {
          controls = [
            /[CS]/.test(previousCommand) && cubicControl
              ? { x: 2 * current.x - cubicControl.x, y: 2 * current.y - cubicControl.y }
              : current,
            point(0),
          ];
          destination = point(2);
        } else if (upper === 'Q') {
          controls = [point(0)];
          destination = point(2);
        } else if (upper === 'T') {
          controls = [
            /[QT]/.test(previousCommand) && quadraticControl
              ? { x: 2 * current.x - quadraticControl.x, y: 2 * current.y - quadraticControl.y }
              : current,
          ];
          destination = point(0);
        } else {
          destination = point(0);
        }
        const first = [...controls, destination]
          .map((value) => normalize(subtract(value, start)))
          .find(Boolean);
        const last = [...[...controls].reverse(), start]
          .map((value) => normalize(subtract(destination, value)))
          .find(Boolean);
        if (!sub.first && first) {
          sub.first = first;
        }
        if (last) {
          sub.last = last;
        }
        sub.curved ||= controls.length > 0;
        sub.points.push(destination);
        current = destination;
        cubicControl = /[CS]/.test(upper) ? controls[1] : undefined;
        quadraticControl = /[QT]/.test(upper) ? controls[0] : undefined;
        previousCommand = upper;
      }
      return result;
    };
    const edgePaths = parsePath(pathData(edge));
    const terminal = end === 'start' ? edgePaths[0] : edgePaths.at(-1);
    const tangent = end === 'start' ? terminal?.first : terminal?.last;
    if (!terminal || terminal.closed || !tangent) {
      return fail('requires an open terminal path with positive length and an exact tangent.');
    }
    const endpoint = end === 'start' ? terminal.points[0] : terminal.points.at(-1)!;
    const actualEndpoint = edge.getPointAtLength(end === 'start' ? 0 : edge.getTotalLength());
    if (Math.hypot(endpoint.x - actualEndpoint.x, endpoint.y - actualEndpoint.y) > 0.001) {
      return fail('parsed terminal does not match actual rendered path.');
    }
    const orient = marker.getAttribute('orient') ?? '0';
    let angle: number;
    if (orient === 'auto' || orient === 'auto-start-reverse') {
      angle =
        Math.atan2(tangent.y, tangent.x) +
        (orient === 'auto-start-reverse' && end === 'start' ? Math.PI : 0);
    } else {
      angle = (marker.orientAngle.baseVal.value * Math.PI) / 180;
      if (marker.orientType.baseVal !== 2 || !Number.isFinite(angle)) {
        return fail('unsupported orientation.');
      }
    }
    const cosine = Math.cos(angle);
    const sine = Math.sin(angle);
    transform(edge, [endpoint]);
    const matrix = edge.getScreenCTM()!;
    const screenPoint = (point: V): V => {
      const x = (point.x - refX) * sx * unitScale;
      const y = (point.y - refY) * sy * unitScale;
      const local = {
        x: endpoint.x + cosine * x - sine * y,
        y: endpoint.y + sine * x + cosine * y,
      };
      return {
        x: matrix.a * local.x + matrix.c * local.y + matrix.e,
        y: matrix.b * local.x + matrix.d * local.y + matrix.f,
      };
    };
    const origin = screenPoint({ x: refX, y: refY });
    const direction = normalize({
      x: (end === 'start' ? -1 : 1) * (matrix.a * tangent.x + matrix.c * tangent.y),
      y: (end === 'start' ? -1 : 1) * (matrix.b * tangent.x + matrix.d * tangent.y),
    })!;
    const columnX = subtract(screenPoint({ x: refX + 1, y: refY }), origin);
    const columnY = subtract(screenPoint({ x: refX, y: refY + 1 }), origin);
    const scaleBound = Math.hypot(columnX.x, columnX.y, columnY.x, columnY.y);
    const clipPolygon = (polygon: V[]): V[] => {
      if (markerStyle.overflow === 'visible') {
        return polygon;
      }
      let output = polygon;
      for (const [axis, boundary, greater] of [
        ['x', clip.minX, true],
        ['x', clip.maxX, false],
        ['y', clip.minY, true],
        ['y', clip.maxY, false],
      ] as const) {
        const input = output;
        output = [];
        if (!input.length) {
          break;
        }
        for (let index = 0; index < input.length; index++) {
          const a = input[index];
          const b = input[(index + 1) % input.length];
          const insideA = greater ? a[axis] >= boundary : a[axis] <= boundary;
          const insideB = greater ? b[axis] >= boundary : b[axis] <= boundary;
          if (insideA) {
            output.push(a);
          }
          if (insideA !== insideB) {
            const fraction = (boundary - a[axis]) / (b[axis] - a[axis]);
            output.push({ x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction });
          }
        }
      }
      return output;
    };
    interface Region {
      points: V[];
      error: number;
      kind: 'fill' | 'stroke';
      color: string;
      opacity: number;
      element: SVGGeometryElement;
    }
    const regions: Region[] = [];
    const curves: { center: V; inner: number; outer: number; region: Region }[] = [];
    const circle = (center: V, radius: number) => {
      const count = Math.max(
        32,
        Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - 0.025 / (radius * scaleBound))))
      );
      if (!Number.isFinite(count) || count > 4096) {
        return fail('circle exceeds bounded marker sampling capacity.');
      }
      return {
        points: Array.from({ length: count }, (_, index) => ({
          x: center.x + radius * Math.cos((2 * Math.PI * index) / count),
          y: center.y + radius * Math.sin((2 * Math.PI * index) / count),
        })),
        error: radius * (1 - Math.cos(Math.PI / count)) * scaleBound,
      };
    };
    for (const element of marker.children) {
      if (['title', 'desc', 'style'].includes(element.localName)) {
        continue;
      }
      if (!(element instanceof SVGGeometryElement) || element.parentNode !== marker) {
        return fail('only direct measured path/basic-shape paint is supported.');
      }
      const style = getComputedStyle(element);
      if (
        style.display === 'none' ||
        style.visibility !== 'visible' ||
        Number(style.opacity) === 0
      ) {
        continue;
      }
      checkEffects(element);
      if (
        style.transform !== 'none' ||
        element.hasAttribute('transform') ||
        style.vectorEffect !== 'none' ||
        style.animationName !== 'none' ||
        [style.markerStart, style.markerMid, style.markerEnd].some((value) => value !== 'none')
      ) {
        return fail('nested markers, animations or child transforms need a separate adapter.');
      }
      const paintColor = (value: string) =>
        value === 'context-stroke'
          ? edgeStyle.stroke
          : value === 'context-fill'
            ? edgeStyle.fill
            : value;
      const fill = paintColor(style.fill);
      const stroke = paintColor(style.stroke);
      const filled = visiblePaint(fill, opacity(element, 'fillOpacity'));
      const stroked =
        visiblePaint(stroke, opacity(element, 'strokeOpacity')) &&
        Number.parseFloat(style.strokeWidth) > 0;
      if ((filled && !/^rgba?\(/.test(fill)) || (stroked && !/^rgba?\(/.test(stroke))) {
        return fail('requires solid visible marker paint.');
      }
      if (!filled && !stroked) {
        continue;
      }
      const width = Number.parseFloat(style.strokeWidth);
      const radius = width / 2;
      const dash =
        style.strokeDasharray === 'none'
          ? []
          : style.strokeDasharray
              .split(/[ ,]+/)
              .map((value) => (/^[\d.]+(?:px)?$/.test(value) ? Number.parseFloat(value) : NaN));
      const pattern = dash.length % 2 ? [...dash, ...dash] : dash;
      if (
        stroked &&
        (!/^[\d.]+px$/.test(style.strokeWidth) ||
          !Number.isFinite(width) ||
          width <= 0 ||
          pattern.some(
            (value, index) =>
              !Number.isFinite(value) || value < 0 || (index % 2 === 1 && value !== 0)
          ) ||
          !['butt', 'round', 'square'].includes(style.strokeLinecap) ||
          !['miter', 'round', 'bevel'].includes(style.strokeLinejoin))
      ) {
        return fail('unsupported marker stroke width, dashing, cap or join.');
      }
      const add = (points: V[], kind: 'fill' | 'stroke', error = 0) =>
        regions.push({
          points,
          kind,
          error,
          element,
          color: kind === 'fill' ? fill : stroke,
          opacity: opacity(element, kind === 'fill' ? 'fillOpacity' : 'strokeOpacity'),
        });
      if (element instanceof SVGCircleElement) {
        const center = { x: element.cx.baseVal.value, y: element.cy.baseVal.value };
        const r = element.r.baseVal.value;
        if (!(r > 0) || ![center.x, center.y, r].every(Number.isFinite)) {
          return fail('invalid marker circle.');
        }
        if (filled) {
          const outline = circle(center, r);
          add(outline.points, 'fill', outline.error);
          curves.push({ center, inner: 0, outer: r, region: regions.at(-1)! });
        }
        if (stroked) {
          const outer = circle(center, r + radius);
          const inner = Math.max(0, r - radius);
          for (let index = 0; index < outer.points.length; index++) {
            const a = outer.points[index];
            const b = outer.points[(index + 1) % outer.points.length];
            const inset = (point: V) => ({
              x: center.x + ((point.x - center.x) * inner) / (r + radius),
              y: center.y + ((point.y - center.y) * inner) / (r + radius),
            });
            add([a, b, inset(b), inset(a)], 'stroke', outer.error);
          }
          curves.push({ center, inner, outer: r + radius, region: regions.at(-1)! });
        }
        continue;
      }
      let subpaths: Subpath[];
      if (element instanceof SVGPathElement) {
        subpaths = parsePath(pathData(element));
      } else if (element instanceof SVGPolygonElement || element instanceof SVGPolylineElement) {
        subpaths = [
          {
            points: [...element.points].map((point) => ({ x: point.x, y: point.y })),
            closed: element instanceof SVGPolygonElement,
            curved: false,
          },
        ];
      } else if (element instanceof SVGLineElement) {
        subpaths = [
          {
            points: [
              { x: element.x1.baseVal.value, y: element.y1.baseVal.value },
              { x: element.x2.baseVal.value, y: element.y2.baseVal.value },
            ],
            closed: false,
            curved: false,
          },
        ];
      } else if (
        element instanceof SVGRectElement &&
        element.rx.baseVal.value === 0 &&
        element.ry.baseVal.value === 0
      ) {
        const b = element.getBBox();
        subpaths = [
          {
            points: [
              { x: b.x, y: b.y },
              { x: b.x + b.width, y: b.y },
              { x: b.x + b.width, y: b.y + b.height },
              { x: b.x, y: b.y + b.height },
            ],
            closed: true,
            curved: false,
          },
        ];
      } else {
        return fail('unsupported marker primitive.');
      }
      if (subpaths.some((subpath) => subpath.curved)) {
        return fail('curved marker paths require a stroke-aware geometry adapter.');
      }
      let filledSubpaths = 0;
      for (const subpath of subpaths) {
        const points = subpath.points.filter(
          (point, index) =>
            index === 0 ||
            Math.hypot(
              point.x - subpath.points[index - 1].x,
              point.y - subpath.points[index - 1].y
            ) > 1e-10
        );
        if (
          points.length > 256 ||
          points.some((point) => !Number.isFinite(point.x) || !Number.isFinite(point.y))
        ) {
          return fail('invalid or excessive marker polygon.');
        }
        if (
          points.length > 2 &&
          points[0].x === points.at(-1)!.x &&
          points[0].y === points.at(-1)!.y
        ) {
          points.pop();
        }
        if (filled && points.length >= 3) {
          let orientation = 0;
          for (let index = 0; index < points.length; index++) {
            const a = points[index];
            const b = points[(index + 1) % points.length];
            for (const point of points) {
              const turn = cross(subtract(b, a), subtract(point, a));
              if (Math.abs(turn) < 1e-9) {
                continue;
              }
              const sign = Math.sign(turn);
              if (orientation && sign !== orientation) {
                return fail('non-convex or self-intersecting marker fill.');
              }
              orientation = sign;
            }
          }
          if (orientation) {
            filledSubpaths++;
            add(points, 'fill');
          }
        }
        if (!stroked || points.length < 2) {
          continue;
        }
        const count = points.length - (subpath.closed ? 0 : 1);
        const vectors = Array.from(
          { length: count },
          (_, index) => normalize(subtract(points[(index + 1) % points.length], points[index]))!
        );
        for (let index = 0; index < count; index++) {
          const a = points[index];
          const b = points[(index + 1) % points.length];
          const v = vectors[index];
          const start =
            !subpath.closed && index === 0 && style.strokeLinecap === 'square' ? radius : 0;
          const stop =
            !subpath.closed && index === count - 1 && style.strokeLinecap === 'square' ? radius : 0;
          add(
            [
              { x: a.x - v.x * start - v.y * radius, y: a.y - v.y * start + v.x * radius },
              { x: b.x + v.x * stop - v.y * radius, y: b.y + v.y * stop + v.x * radius },
              { x: b.x + v.x * stop + v.y * radius, y: b.y + v.y * stop - v.x * radius },
              { x: a.x - v.x * start + v.y * radius, y: a.y - v.y * start - v.x * radius },
            ],
            'stroke'
          );
        }
        if (!subpath.closed && style.strokeLinecap === 'round') {
          for (const point of [points[0], points.at(-1)!]) {
            const disk = circle(point, radius);
            add(disk.points, 'stroke', disk.error);
            curves.push({ center: point, inner: 0, outer: radius, region: regions.at(-1)! });
          }
        }
        for (
          let index = subpath.closed ? 0 : 1;
          index < (subpath.closed ? points.length : points.length - 1);
          index++
        ) {
          const v = points[index];
          const before = vectors[(index - 1 + count) % count];
          const after = vectors[index % count];
          const turn = cross(before, after);
          if (Math.abs(turn) < 1e-10) {
            continue;
          }
          if (style.strokeLinejoin === 'round') {
            const disk = circle(v, radius);
            add(disk.points, 'stroke', disk.error);
            curves.push({ center: v, inner: 0, outer: radius, region: regions.at(-1)! });
            continue;
          }
          const side = turn > 0 ? -1 : 1;
          const a = { x: v.x - before.y * radius * side, y: v.y + before.x * radius * side };
          const b = { x: v.x - after.y * radius * side, y: v.y + after.x * radius * side };
          const distance = cross(subtract(b, a), after) / turn;
          const miter = { x: a.x + before.x * distance, y: a.y + before.y * distance };
          const limit = Number(style.strokeMiterlimit);
          if (!Number.isFinite(limit) || limit < 0) {
            return fail('invalid miter limit.');
          }
          add(
            style.strokeLinejoin === 'miter' &&
              Math.hypot(miter.x - v.x, miter.y - v.y) <= radius * limit
              ? [a, miter, b, v]
              : [a, b, v],
            'stroke'
          );
        }
      }
      if (filledSubpaths > 1) {
        return fail('compound marker fill requires a fill-rule-aware adapter.');
      }
    }
    const parts: PaintedGeometryPart[] = [];
    const candidates: { point: V; local: V; region: Region; witness?: V }[] = [];
    for (const region of regions) {
      const local = clipPolygon(region.points);
      if (local.length < 3) {
        continue;
      }
      const area = Math.abs(
        local.reduce((sum, point, index) => {
          const next = local[(index + 1) % local.length];
          return sum + point.x * next.y - next.x * point.y;
        }, 0)
      );
      if (area < 1e-10) {
        continue;
      }
      const points = local.map(screenPoint);
      parts.push({
        id: `${markerId}-${parts.length}`,
        kind: 'fill',
        points,
        closed: true,
        bounds: polygonBounds(points),
        color: region.color,
        opacity: region.opacity,
        approximate: region.error > 0,
        approximationErrorPx: region.error,
      });
      for (let index = 0; index < points.length; index++) {
        candidates.push({ point: points[index], local: local[index], region });
        const a = points[index];
        const b = points[(index + 1) % points.length];
        const segment = subtract(b, a);
        if (Math.abs(segment.x * direction.x + segment.y * direction.y) < 1e-8) {
          const square = segment.x * segment.x + segment.y * segment.y;
          const fraction =
            square === 0
              ? 0
              : Math.max(
                  0,
                  Math.min(
                    1,
                    ((origin.x - a.x) * segment.x + (origin.y - a.y) * segment.y) / square
                  )
                );
          const first = local[index];
          const second = local[(index + 1) % local.length];
          candidates.push({
            point: { x: a.x + fraction * segment.x, y: a.y + fraction * segment.y },
            local: {
              x: first.x + fraction * (second.x - first.x),
              y: first.y + fraction * (second.y - first.y),
            },
            region,
          });
        }
      }
    }
    // Circle support and rectangle/circle intersections are analytic. Chord sag
    // bounds polygon approximation, not the distance to a terminal curve point.
    const localDirection = normalize({
      x: columnX.x * direction.x + columnX.y * direction.y,
      y: columnY.x * direction.x + columnY.y * direction.y,
    })!;
    for (const curve of curves) {
      const options: V[] = [];
      for (const radius of [curve.outer, curve.inner].filter((value) => value > 0)) {
        for (const sign of [-1, 1]) {
          options.push({
            x: curve.center.x + sign * radius * localDirection.x,
            y: curve.center.y + sign * radius * localDirection.y,
          });
        }
        if (markerStyle.overflow === 'hidden') {
          for (const x of [clip.minX, clip.maxX]) {
            const square = radius * radius - (x - curve.center.x) ** 2;
            if (square >= 0) {
              for (const sign of [-1, 1]) {
                options.push({ x, y: curve.center.y + sign * Math.sqrt(square) });
              }
            }
          }
          for (const y of [clip.minY, clip.maxY]) {
            const square = radius * radius - (y - curve.center.y) ** 2;
            if (square >= 0) {
              for (const sign of [-1, 1]) {
                options.push({ x: curve.center.x + sign * Math.sqrt(square), y });
              }
            }
          }
        }
      }
      if (markerStyle.overflow === 'hidden') {
        for (const x of [clip.minX, clip.maxX]) {
          for (const y of [clip.minY, clip.maxY]) {
            options.push({ x, y });
          }
        }
      }
      for (const local of options) {
        if (
          markerStyle.overflow === 'hidden' &&
          (local.x < clip.minX - 1e-10 ||
            local.x > clip.maxX + 1e-10 ||
            local.y < clip.minY - 1e-10 ||
            local.y > clip.maxY + 1e-10)
        ) {
          continue;
        }
        const distance = Math.hypot(local.x - curve.center.x, local.y - curve.center.y);
        if (distance < curve.inner - 1e-10 || distance > curve.outer + 1e-10) {
          continue;
        }
        const hit = (point: V) =>
          curve.region.kind === 'fill'
            ? curve.region.element.isPointInFill(new DOMPoint(point.x, point.y))
            : curve.region.element.isPointInStroke(new DOMPoint(point.x, point.y));
        const middle = (curve.inner + curve.outer) / 2;
        const factor = distance === 0 ? 0 : middle / distance;
        const inward = {
          x: local.x + (curve.center.x + (local.x - curve.center.x) * factor - local.x) * 1e-7,
          y: local.y + (curve.center.y + (local.y - curve.center.y) * factor - local.y) * 1e-7,
        };
        const witness = hit(local) ? local : hit(inward) ? inward : undefined;
        if (witness) {
          candidates.push({
            local,
            point: screenPoint(local),
            region: curve.region,
            witness,
          });
        }
      }
    }
    if (!parts.length) {
      return fail('has no measured visible paint after viewport clipping.');
    }
    const projection = (point: V) =>
      (point.x - origin.x) * direction.x + (point.y - origin.y) * direction.y;
    candidates.sort(
      (a, b) =>
        projection(b.point) - projection(a.point) ||
        Math.abs(cross(subtract(a.point, origin), direction)) -
          Math.abs(cross(subtract(b.point, origin), direction))
    );
    const selected = candidates[0];
    const hit = (point: V) =>
      selected.region.kind === 'fill'
        ? selected.region.element.isPointInFill(new DOMPoint(point.x, point.y))
        : selected.region.element.isPointInStroke(new DOMPoint(point.x, point.y));
    const nativeWitness = (point: V) =>
      (markerStyle.overflow !== 'hidden' ||
        (point.x >= clip.minX &&
          point.x <= clip.maxX &&
          point.y >= clip.minY &&
          point.y <= clip.maxY)) &&
      hit(point);
    const paintError = Math.max(...parts.map((part) => part.approximationErrorPx));
    let witness = selected.witness ?? selected.local;
    if (!nativeWitness(witness)) {
      const visible = clipPolygon(selected.region.points);
      const center = visible.reduce(
        (sum, point) => ({
          x: sum.x + point.x / visible.length,
          y: sum.y + point.y / visible.length,
        }),
        { x: 0, y: 0 }
      );
      // Native hit tests quantize boundary coordinates. Keep the selected support
      // and account for the full screen displacement of a real interior witness.
      for (const fraction of [1e-7, 1e-6, 1e-5, 1e-4, 1e-3]) {
        const inward = {
          x: selected.local.x + (center.x - selected.local.x) * fraction,
          y: selected.local.y + (center.y - selected.local.y) * fraction,
        };
        const point = screenPoint(inward);
        if (paintError + Math.hypot(point.x - selected.point.x, point.y - selected.point.y) > 0.1) {
          break;
        }
        if (visible.length && nativeWitness(inward)) {
          witness = inward;
          break;
        }
      }
    }
    if (!nativeWitness(witness)) {
      return fail('terminal candidate is not in the actual browser-painted fill/stroke.');
    }
    const point = screenPoint(witness);
    const approximationErrorPx =
      paintError + Math.hypot(point.x - selected.point.x, point.y - selected.point.y);
    if (!Number.isFinite(approximationErrorPx) || approximationErrorPx > 0.1) {
      return fail('terminal native witness exceeds the 0.1 pixel marker envelope.');
    }
    return {
      markerId,
      point,
      parts,
      bounds: {
        minX: Math.min(...parts.map((part) => part.bounds.minX)),
        minY: Math.min(...parts.map((part) => part.bounds.minY)),
        maxX: Math.max(...parts.map((part) => part.bounds.maxX)),
        maxY: Math.max(...parts.map((part) => part.bounds.maxY)),
      },
      approximationErrorPx,
      orientationDegrees: (angle * 180) / Math.PI,
      markerUnits,
    };
  };
  const edgeElements = [...svg.querySelectorAll(selectors.edgeSelector)].filter(visible);
  const edges = edgeElements.map((element, index) => {
    if (!(element instanceof SVGPathElement)) {
      throw new Error('Edge selector must match SVG paths.');
    }
    const source = element.getAttribute(selectors.sourceAttribute);
    const target = element.getAttribute(selectors.targetAttribute);
    if (!source || !target) {
      throw new Error(`Edge ${index} is missing source/target metadata.`);
    }
    const length = element.getTotalLength();
    const start = element.getPointAtLength(0);
    const end = element.getPointAtLength(length);
    const points = transform(element, [start, end]);
    const markers: Pick<GeometrySample['edges'][number], 'startMarker' | 'endMarker'> = {};
    for (const terminal of ['start', 'end'] as const) {
      try {
        const measured = sampleMarker(element, terminal);
        if (measured) {
          markers[terminal === 'start' ? 'startMarker' : 'endMarker'] = measured;
        }
      } catch (error) {
        unsupported.push(error instanceof Error ? error.message : String(error));
      }
    }
    return {
      id: element.id || `edge-${index}`,
      source,
      target,
      start: points[0],
      end: points[1],
      ...markers,
    };
  });
  const labelElements = [...svg.querySelectorAll(selectors.labelSelector)].filter(visible);
  for (const foreign of svg.querySelectorAll('foreignObject')) {
    if (!visible(foreign)) {
      continue;
    }
    const selected = labelElements.filter(
      (element) => element instanceof HTMLElement && foreign.contains(element)
    );
    if (selected.length !== 1 || foreign.querySelector('img,svg,canvas,video,iframe,object')) {
      unsupported.push(
        'SVG foreignObject requires one selected measurable plain HTML label without embedded painted content.'
      );
      continue;
    }
    const walker = document.createTreeWalker(foreign, NodeFilter.SHOW_TEXT);
    for (let child = walker.nextNode(); child; child = walker.nextNode()) {
      if (
        child.textContent?.trim() &&
        child.parentElement &&
        visible(child.parentElement) &&
        !selected[0].contains(child)
      ) {
        unsupported.push('Visible foreignObject text is outside the selected HTML label.');
      }
    }
  }
  for (const text of svg.querySelectorAll('text')) {
    if (visible(text) && text.textContent?.trim() && !labelElements.includes(text)) {
      unsupported.push(
        `Visible SVG text is outside the audited label selector: ${text.id || text.textContent}`
      );
    }
  }
  const sampleSvgLabel = (element: SVGGraphicsElement) => {
    const text: string[] = [];
    const styles: string[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let child = walker.nextNode(); child; child = walker.nextNode()) {
      const content = child.textContent ?? '';
      text.push(content);
      if (!content) {
        continue;
      }
      const parent = child.parentElement;
      if (!parent || !visible(parent)) {
        throw new Error('SVG label contains hidden text; no descendant text may be omitted.');
      }
      const style = getComputedStyle(parent);
      const fillOpacity = opacity(parent, 'fillOpacity');
      const fontSize = Number.parseFloat(style.fontSize);
      if (
        style.visibility !== 'visible' ||
        !visiblePaint(style.fill, fillOpacity) ||
        !/^rgba?\(/.test(style.fill) ||
        !Number.isFinite(fillOpacity) ||
        !Number.isFinite(fontSize) ||
        fontSize <= 0 ||
        visiblePaint(style.stroke, opacity(parent, 'strokeOpacity'))
      ) {
        throw new Error(
          'SVG label needs visible solid filled text with positive font metrics and no text stroke.'
        );
      }
      checkEffects(parent);
      for (
        let ancestor: Element | null = parent;
        ancestor && ancestor !== element.parentElement;
        ancestor = ancestor.parentElement
      ) {
        const paint = getComputedStyle(ancestor);
        if (
          paint.textShadow !== 'none' ||
          paint.textDecorationLine !== 'none' ||
          paint.textTransform !== 'none' ||
          paint.webkitTextStrokeWidth !== '0px'
        ) {
          throw new Error(
            'SVG label contains unsupported descendant text paint or transformed text.'
          );
        }
      }
      styles.push(
        JSON.stringify([
          style.fill,
          fillOpacity,
          fontSize,
          Number.parseFloat(style.fontWeight) || (style.fontWeight === 'bold' ? 700 : 400),
          style.fontFamily,
          style.fontStyle,
        ])
      );
    }
    if (!styles.length || text.join('') !== (element.textContent ?? '')) {
      throw new Error('SVG label has no complete measured text runs.');
    }
    if (new Set(styles).size !== 1) {
      throw new Error('Heterogeneous SVG text runs require an explicit per-run paint adapter.');
    }
    const first = JSON.parse(styles[0]) as [string, number, number, number, string, string];
    return {
      polygon: boxPolygon(element),
      text: text.join(''),
      fill: first[0],
      opacity: first[1],
      fontSize: first[2],
      fontWeight: first[3],
    };
  };
  const sampleHtmlLabel = (element: HTMLElement) => {
    const foreign = element.closest('foreignObject');
    if (!(foreign instanceof SVGGraphicsElement)) {
      throw new Error('HTML labels must belong to an actual SVG foreignObject.');
    }
    checkEffects(foreign);
    const screen = foreign.getScreenCTM();
    if (!screen || screen.b !== 0 || screen.c !== 0 || screen.a <= 0 || screen.d <= 0) {
      throw new Error('HTML label layout requires a finite positive axis-aligned SVG transform.');
    }
    const boxes: DOMRect[] = [];
    const styles: string[] = [];
    const layers: NonNullable<GeometrySample['labels'][number]['htmlBackgrounds']>[] = [];
    const measuredElements = new Set<Element>();
    const text: string[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let child = walker.nextNode(); child; child = walker.nextNode()) {
      const parent = child.parentElement;
      if (!parent || !visible(parent) || !child.textContent) {
        continue;
      }
      text.push(child.textContent);
      const style = getComputedStyle(parent);
      styles.push(JSON.stringify([style.color, style.fontSize, style.fontWeight, opacity(parent)]));
      const backgrounds: NonNullable<GeometrySample['labels'][number]['htmlBackgrounds']> = [];
      for (
        let ancestor: Element | null = parent;
        ancestor && ancestor !== foreign;
        ancestor = ancestor.parentElement
      ) {
        measuredElements.add(ancestor);
        checkEffects(ancestor);
        const paint = getComputedStyle(ancestor);
        if (
          paint.transform !== 'none' ||
          paint.backgroundImage !== 'none' ||
          paint.boxShadow !== 'none' ||
          paint.textShadow !== 'none' ||
          paint.mixBlendMode !== 'normal' ||
          paint.overflowX !== 'visible' ||
          paint.overflowY !== 'visible' ||
          Number(paint.opacity) !== 1 ||
          paint.borderTopLeftRadius !== '0px' ||
          paint.borderTopRightRadius !== '0px' ||
          paint.borderBottomLeftRadius !== '0px' ||
          paint.borderBottomRightRadius !== '0px' ||
          [
            paint.borderTopWidth,
            paint.borderRightWidth,
            paint.borderBottomWidth,
            paint.borderLeftWidth,
          ].some((width) => width !== '0px') ||
          paint.outlineStyle !== 'none' ||
          paint.textDecorationLine !== 'none' ||
          paint.textTransform !== 'none' ||
          (paint.zoom !== '1' && paint.zoom !== 'normal') ||
          paint.webkitTextFillColor !== paint.color ||
          paint.webkitTextStrokeWidth !== '0px' ||
          paint.backgroundClip !== 'border-box'
        ) {
          unsupported.push(
            'HTML label has unsupported text paint, transforms, clipping, compositing or non-solid background effects.'
          );
        }
        for (const pseudo of ['::before', '::after']) {
          const content = getComputedStyle(ancestor, pseudo).content;
          if (content !== 'none' && content !== 'normal') {
            unsupported.push(
              'HTML generated text or pseudo-element paint is not included in label measurements.'
            );
          }
        }
        if (visiblePaint(paint.backgroundColor, 1)) {
          if (
            !['block', 'inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid'].includes(
              paint.display
            )
          ) {
            unsupported.push(
              'Painted HTML label backgrounds require a measured rectangular CSS box.'
            );
          }
          const box = ancestor.getBoundingClientRect();
          const polygon = [
            { x: box.left, y: box.top },
            { x: box.right, y: box.top },
            { x: box.right, y: box.bottom },
            { x: box.left, y: box.bottom },
          ];
          backgrounds.unshift({
            color: paint.backgroundColor,
            polygon,
            bounds: polygonBounds(polygon),
          });
        }
      }
      layers.push(backgrounds);
      const range = document.createRange();
      range.selectNodeContents(child);
      boxes.push(...[...range.getClientRects()].filter((box) => box.width > 0 && box.height > 0));
    }
    for (const descendant of foreign.querySelectorAll('*')) {
      if (
        !(descendant instanceof HTMLElement) ||
        !visible(descendant) ||
        measuredElements.has(descendant)
      ) {
        continue;
      }
      const paint = getComputedStyle(descendant);
      if (
        visiblePaint(paint.backgroundColor, 1) ||
        paint.backgroundImage !== 'none' ||
        paint.boxShadow !== 'none' ||
        paint.outlineStyle !== 'none' ||
        [
          paint.borderTopWidth,
          paint.borderRightWidth,
          paint.borderBottomWidth,
          paint.borderLeftWidth,
        ].some((width) => width !== '0px') ||
        ['::before', '::after'].some(
          (pseudo) => !['none', 'normal'].includes(getComputedStyle(descendant, pseudo).content)
        )
      ) {
        unsupported.push(
          'HTML paint outside measured label text ancestors needs an explicit geometry adapter.'
        );
      }
    }
    if (!boxes.length) {
      throw new Error('HTML label has no visible text layout rectangles.');
    }
    if (
      new Set(styles).size !== 1 ||
      new Set(layers.map((layer) => JSON.stringify(layer))).size !== 1
    ) {
      unsupported.push(
        'HTML label needs homogeneous text styling and the same measured solid background under every text run.'
      );
    }
    const box = {
      minX: Math.min(...boxes.map((b) => b.left)),
      minY: Math.min(...boxes.map((b) => b.top)),
      maxX: Math.max(...boxes.map((b) => b.right)),
      maxY: Math.max(...boxes.map((b) => b.bottom)),
    };
    const polygon = [
      { x: box.minX, y: box.minY },
      { x: box.maxX, y: box.minY },
      { x: box.maxX, y: box.maxY },
      { x: box.minX, y: box.maxY },
    ];
    const outer = polygonBounds(boxPolygon(foreign));
    if (
      [box, ...(layers[0] ?? []).map((layer) => layer.bounds)].some(
        (paint) =>
          paint.minX < outer.minX ||
          paint.minY < outer.minY ||
          paint.maxX > outer.maxX ||
          paint.maxY > outer.maxY
      )
    ) {
      unsupported.push('HTML label text overflows and is clipped by its foreignObject viewport.');
    }
    const first = JSON.parse(styles[0]) as [string, string, string, number];
    return {
      polygon,
      text: text.join(''),
      fill: first[0],
      opacity: first[3],
      fontSize: Number.parseFloat(first[1]) * Math.min(1, screen.d),
      fontWeight: Number.parseFloat(first[2]) || (first[2] === 'bold' ? 700 : 400),
      htmlBackgrounds: layers[0],
    };
  };
  const labels = labelElements.map((element, index) => {
    if (!(element instanceof SVGGraphicsElement) && !(element instanceof HTMLElement)) {
      throw new Error(
        'Label selector must match SVG graphics elements; HTML foreignObject requires a separate audit.'
      );
    }
    checkEffects(element);
    if (labelElements.some((other) => other !== element && other.contains(element))) {
      throw new Error('Nested label selections duplicate the same visible text.');
    }
    const html = element instanceof HTMLElement ? sampleHtmlLabel(element) : undefined;
    const measured = html ?? sampleSvgLabel(element as SVGGraphicsElement);
    const polygon = measured.polygon;
    const enclosingNode = element.closest(selectors.nodeSelector);
    const labelId = element.id || `label-${index}`;
    const kind = element.getAttribute('data-label-owner');
    const ownerId = element.getAttribute('data-label-owner-id');
    const placement = element.getAttribute('data-label-placement');
    if (
      placement !== null &&
      (placement !== 'external' ||
        !enclosingNode ||
        enclosingNode.getAttribute('data-geometry') !== 'composite' ||
        kind !== null ||
        ownerId !== null)
    ) {
      throw new Error(
        `INVALID_EXTERNAL_LABEL: Label ${labelId} must remain owned by its enclosing composite node.`
      );
    }
    let owner: NonNodeLabelOwner | undefined;
    if (kind !== null || ownerId !== null) {
      if (
        enclosingNode ||
        (kind !== 'edge' && kind !== 'title') ||
        !ownerId ||
        ownerId.trim() !== ownerId
      ) {
        throw new Error(
          `INVALID_LABEL_OWNER: Label ${labelId} has incomplete or conflicting ownership.`
        );
      }
      const matches = [svg, ...svg.querySelectorAll('[id]')].filter(
        (candidate) => candidate.id === ownerId
      );
      if (
        matches.length !== 1 ||
        (kind === 'edge' && !edgeElements.includes(matches[0])) ||
        (kind === 'title' && matches[0] !== svg)
      ) {
        throw new Error(
          `INVALID_LABEL_OWNER: Label ${labelId} must reference one actual ${kind} owner ${ownerId}.`
        );
      }
      owner = { kind, id: ownerId };
    }
    const enclosingLabelContainer = element.closest(labelContainerSelector);
    const containerId = enclosingLabelContainer
      ? labelContainerIds.get(enclosingLabelContainer)
      : undefined;
    if (enclosingLabelContainer && (!containerId || !owner || enclosingNode)) {
      throw new Error(
        `INVALID_LABEL_CONTAINER: Label ${labelId} must have one explicit edge/title owner in its filled container.`
      );
    }
    return {
      id: labelId,
      nodeId: enclosingNode ? nodeId(enclosingNode) : null,
      ...(owner ? { owner } : {}),
      ...(containerId ? { containerId } : {}),
      ...(placement === 'external' ? { placement: 'external' as const } : {}),
      text: measured.text,
      polygon,
      bounds: polygonBounds(polygon),
      fill: measured.fill,
      opacity: measured.opacity,
      fontSize: measured.fontSize,
      fontWeight: measured.fontWeight,
      ...(html ? { htmlBackgrounds: html.htmlBackgrounds } : {}),
    };
  });
  const labelContainers = labelContainerElements.map((container, index) => {
    const containerId = labelContainerIds.get(container)!;
    const ownedLabels = labels.filter((label) => label.containerId === containerId);
    if (ownedLabels.length !== 1) {
      throw new Error(
        `INVALID_LABEL_CONTAINER: Container ${containerId} must enclose exactly one audited owned text label.`
      );
    }
    return {
      id: `label-container-${index}`,
      containerId,
      ...sampleOutline(container, containerId, labelContainerSelector),
    };
  });
  return {
    viewBox: {
      x: viewBox.x,
      y: viewBox.y,
      width: viewBox.width,
      height: viewBox.height,
    },
    ...(viewport ? { viewport } : {}),
    nodes,
    ...(labelContainers.length ? { labelContainers } : {}),
    labels,
    edges,
    pageBackground: getComputedStyle(document.body).backgroundColor,
    svgBackground: getComputedStyle(svg).backgroundColor,
    unsupported: [...new Set(unsupported)],
  };
}
