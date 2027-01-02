import type {
  GeometrySample,
  GeometrySelectors,
  NonNodeLabelOwner,
  ViewportSample,
} from './browser-contracts.js';

// Loaded as a complete browser module; host transpiler helpers never cross
// Playwright's callback serialization boundary.
export function sampleGeometry(selectors: GeometrySelectors): GeometrySample {
  const svg = document.querySelector('#fixture > svg');
  if (!(svg instanceof SVGSVGElement)) {
    throw new Error('Renderer did not produce one root SVG.');
  }
  if (document.querySelectorAll('#fixture > svg').length !== 1) {
    throw new Error('Expected exactly one root SVG.');
  }
  const unsupported: string[] = [];
  if (svg.querySelector('foreignObject')) {
    unsupported.push(
      'SVG foreignObject content requires an HTML layout and contrast adapter; it is not covered by SVG text bounds.'
    );
  }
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
  const opacity = (element: Element, property: 'fillOpacity') => {
    let value = Number(getComputedStyle(element)[property]);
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
      if (style.clipPath !== 'none' || style.maskImage !== 'none' || style.filter !== 'none') {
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
      const cx = shape.cx.baseVal.value;
      const cy = shape.cy.baseVal.value;
      const rx = shape instanceof SVGCircleElement ? shape.r.baseVal.value : shape.rx.baseVal.value;
      const ry = shape instanceof SVGCircleElement ? shape.r.baseVal.value : shape.ry.baseVal.value;
      const radiusBound = Math.hypot(
        screenMatrix.a * rx,
        screenMatrix.b * rx,
        screenMatrix.c * ry,
        screenMatrix.d * ry
      );
      const requestedCount = Math.max(
        32,
        Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - 0.1 / Math.max(radiusBound, 0.1))))
      );
      const count = Math.min(4096, requestedCount);
      approximationErrorPx = radiusBound * (1 - Math.cos(Math.PI / count));
      if (requestedCount > count) {
        unsupported.push(
          `Node ${id} exceeds the curve sampling capacity for a 0.1 pixel envelope.`
        );
      }
      polygon = transform(
        shape,
        Array.from({ length: count }, (_unused, n) => ({
          x: cx + rx * Math.cos((n * Math.PI * 2) / count),
          y: cy + ry * Math.sin((n * Math.PI * 2) / count),
        }))
      );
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
      const description = shape.getAttribute('d') ?? '';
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
      ...sampleOutline(node, id, selectors.nodeSelector),
    };
  });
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
    return {
      id: element.id || `edge-${index}`,
      source,
      target,
      start: points[0],
      end: points[1],
    };
  });
  const labels = [...svg.querySelectorAll(selectors.labelSelector)]
    .filter(visible)
    .map((element, index) => {
      if (!(element instanceof SVGGraphicsElement)) {
        throw new Error(
          'Label selector must match SVG graphics elements; HTML foreignObject requires a separate audit.'
        );
      }
      checkEffects(element);
      const polygon = boxPolygon(element);
      const style = getComputedStyle(element);
      const enclosingNode = element.closest(selectors.nodeSelector);
      const labelId = element.id || `label-${index}`;
      const kind = element.getAttribute('data-label-owner');
      const ownerId = element.getAttribute('data-label-owner-id');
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
        text: element.textContent ?? '',
        polygon,
        bounds: polygonBounds(polygon),
        fill: style.fill,
        opacity: opacity(element, 'fillOpacity'),
        fontSize: Number.parseFloat(style.fontSize),
        fontWeight:
          Number.parseFloat(style.fontWeight) || (style.fontWeight === 'bold' ? 700 : 400),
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
