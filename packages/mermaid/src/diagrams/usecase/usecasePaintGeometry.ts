import { color as parseColor } from 'd3';
import { getConfig } from '../../diagram-api/diagramAPI.js';
import { stampColorSlot } from '../common/colorThemeGate.js';
import { styles2String } from '../../rendering-util/rendering-elements/shapes/handDrawnShapeStyles.js';
import {
  getNodeClasses,
  insertLabel,
  labelHelper,
  updateNodeBounds,
} from '../../rendering-util/rendering-elements/shapes/util.js';
import type {
  UsecaseActorNode,
  UsecaseActorVariant,
} from '../../rendering-util/rendering-elements/shapes/usecaseActor.js';
import type { D3Selection, Point } from '../../types.js';
import type { Node } from '../../rendering-util/types.js';

/** Fit padded rectangular label corners inside the visible oval. */
export const fitUsecaseEllipse = (width: number, height: number, padding: number) => {
  const minimumRadiusX = width / 2 + padding * 2;
  const minimumRadiusY = height / 2 + padding * 2;
  const clearance = Math.max(4, padding / 2);
  const fit = Math.max(
    1,
    Math.hypot((width / 2 + clearance) / minimumRadiusX, (height / 2 + clearance) / minimumRadiusY)
  );
  return { radiusX: minimumRadiusX * fit, radiusY: minimumRadiusY * fit };
};

/** Keep paint and labels on their semantic node; the layout box is not painted geometry. */
export const prepareUsecasePaint = (shape: D3Selection<SVGGElement>) => {
  shape.attr('data-geometry', 'composite');
  shape
    .selectAll<SVGGeometryElement, unknown>('path,circle,ellipse,rect,line,polyline,polygon')
    .attr('stroke-linecap', 'round')
    .attr('stroke-linejoin', 'round')
    .each(function () {
      const dash = this.getAttribute('stroke-dasharray');
      if (dash?.split(/[\s,]+/).every((value) => Number(value) === 0)) {
        this.setAttribute('stroke-dasharray', 'none');
      }
    });
};

export const markExternalLabel = (label: D3Selection<SVGGElement>) => {
  label.selectAll('text').attr('data-label-placement', 'external');
  label
    .selectAll('foreignObject span.nodeLabel, foreignObject span.edgeLabel')
    .attr('data-audit-html-label', '')
    .attr('data-label-placement', 'external');
};

const transformPoint = (matrix: DOMMatrix, point: Point): Point => ({
  x: matrix.a * point.x + matrix.c * point.y + matrix.e,
  y: matrix.b * point.x + matrix.d * point.y + matrix.f,
});

const visibleGlyphElement = (element: SVGGeometryElement, owner: SVGGElement) => {
  if (element.closest('defs,clipPath,mask,marker,pattern,symbol')) {
    return false;
  }
  for (
    let current: Element | null = element;
    current !== owner.parentElement;
    current = current?.parentElement ?? null
  ) {
    if (!current) {
      return false;
    }
    const style = getComputedStyle(current);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      Number.parseFloat(style.opacity) === 0
    ) {
      return false;
    }
  }
  return true;
};

const hasPaintColor = (paint: string): boolean => {
  if (paint === 'none') {
    return false;
  }
  const color = parseColor(paint);
  if (color) {
    return color.opacity > 0;
  }
  // Computed CSS Color 4 functions retain a slash alpha; CSS variables are
  // already resolved. Paint servers retain their native SVG behavior.
  const alpha = /\/\s*([+-]?\d*\.?\d+(?:e[+-]?\d+)?%?)\s*\)$/i.exec(paint);
  return alpha ? Number.parseFloat(alpha[1]) > 0 : true;
};

const rulesKeepAttributePaths = (rules: CSSRuleList): boolean => {
  for (const rule of rules) {
    if (rule.type === CSSRule.IMPORT_RULE) {
      return false;
    }
    let inspected = false;
    if ('style' in rule) {
      const declaration = (rule as CSSStyleRule).style;
      if (declaration.getPropertyValue('d') || declaration.getPropertyValue('all')) {
        return false;
      }
      inspected = true;
    }
    if ('cssRules' in rule) {
      if (!rulesKeepAttributePaths((rule as CSSGroupingRule).cssRules)) {
        return false;
      }
      inspected = true;
    }
    if (!inspected) {
      return false;
    }
  }
  return true;
};

const documentKeepsAttributePaths = (owner: SVGGElement): boolean => {
  const ownerDocument = owner.ownerDocument;
  if (owner.getRootNode() !== ownerDocument) {
    return false;
  }
  try {
    for (const name of ['animate', 'set']) {
      if (ownerDocument.getElementsByTagNameNS('http://www.w3.org/2000/svg', name).length) {
        return false;
      }
    }
    return [...ownerDocument.styleSheets, ...(ownerDocument.adoptedStyleSheets ?? [])].every(
      (sheet) => rulesKeepAttributePaths(sheet.cssRules)
    );
  } catch {
    return false;
  }
};

interface CachedPathSamples {
  data: string;
  attribute: string | null;
  pathLength: string | null;
  length: number;
  points: Point[];
}

// One bounded local-coordinate sample set per live path; no model or transformed
// geometry is shared. Weak keys release samples with their rendered SVG elements.
const pathSamples = new WeakMap<SVGGeometryElement, CachedPathSamples>();

const coarsePaintPoints = (
  element: SVGGeometryElement,
  style: CSSStyleDeclaration,
  length: number,
  count: number,
  hasAnimation: boolean,
  attributePaths: boolean
): Point[] => {
  const data = element.localName === 'path' ? style.getPropertyValue('d') : '';
  const reusable =
    data.startsWith('path(') &&
    attributePaths &&
    !element.style.getPropertyValue('d') &&
    !element.style.getPropertyValue('all') &&
    !hasAnimation &&
    typeof element.getAnimations === 'function' &&
    element.getAnimations().length === 0;
  if (!reusable) {
    // An unobservable change must not survive a later return to cacheable geometry.
    pathSamples.delete(element);
  }
  const attribute = element.getAttribute('d');
  const pathLength = element.getAttribute('pathLength');
  const cached = reusable ? pathSamples.get(element) : undefined;
  if (
    cached &&
    cached.data === data &&
    cached.attribute === attribute &&
    cached.pathLength === pathLength &&
    cached.length === length &&
    cached.points.length === count + 1
  ) {
    return cached.points;
  }
  const step = length / count;
  const points = Array.from({ length: count + 1 }, (_, index) => {
    const { x, y } = element.getPointAtLength(index * step);
    return { x, y };
  });
  if (reusable) {
    pathSamples.set(element, { data, attribute, pathLength, length, points });
  }
  return points;
};

/**
 * Attach to the nearest actual glyph paint. Native geometry APIs preserve curves, icon
 * transforms and Rough.js strokes without treating the unpainted label footprint as a body.
 */
export const intersectUsecasePaint = (
  node: Node,
  owner: SVGGElement,
  glyph: SVGGElement,
  point: Point,
  contact: 'paint' | 'outline' = 'paint'
): Point => {
  const ownerMatrix = owner.getScreenCTM();
  if (!ownerMatrix) {
    throw new Error('Usecase actor geometry requires an attached SVG node');
  }
  let svg = owner.ownerSVGElement;
  while (svg?.ownerSVGElement) {
    svg = svg.ownerSVGElement;
  }
  const hasAnimation = Boolean(svg?.querySelector('animate,animateMotion,animateTransform,set'));
  // Computed d and native length can both hide a changed contour. Establish
  // attribute authority afresh before reusing the existing local path cache.
  const attributePaths = documentKeepsAttributePaths(owner);
  const target = { x: point.x - (node.x ?? 0), y: point.y - (node.y ?? 0) };
  let nearest: Point | undefined;
  let nearestDistance = Number.POSITIVE_INFINITY;
  const elements = [
    ...glyph.querySelectorAll<SVGGeometryElement>('path,circle,ellipse,rect,line,polyline,polygon'),
  ]
    .filter((element) => visibleGlyphElement(element, owner))
    .map((element) => {
      const style = getComputedStyle(element);
      return {
        element,
        style,
        filled: hasPaintColor(style.fill) && Number(style.fillOpacity) > 0,
        stroked:
          hasPaintColor(style.stroke) &&
          Number(style.strokeOpacity) > 0 &&
          Number.parseFloat(style.strokeWidth) > 0,
      };
    });
  // A native point on a visible stroke is a direct paint witness. Prefer that
  // contour for a repaired contact, avoiding hit-test expansion at a stroke edge.
  // Filled-only glyphs retain their actual fill contour.
  const strokeOutline = contact === 'outline' && elements.some(({ stroked }) => stroked);
  for (const { element, style, filled, stroked } of elements) {
    if ((!filled && !stroked) || (strokeOutline && !stroked)) {
      continue;
    }
    const matrix = element.getScreenCTM();
    if (!matrix) {
      continue;
    }
    const toOwner = ownerMatrix.inverse().multiply(matrix);
    const toElement = toOwner.inverse();
    const targetInsideFill = filled && element.isPointInFill(transformPoint(toElement, target));
    const length = element.getTotalLength();
    if (!Number.isFinite(length) || length <= 0) {
      continue;
    }
    const count = Math.min(4096, Math.max(32, Math.ceil(length / 0.75)));
    const step = length / count;
    const samples = coarsePaintPoints(element, style, length, count, hasAnimation, attributePaths);
    const atLength = (offset: number) => transformPoint(toOwner, element.getPointAtLength(offset));
    const distance = (sample: Point) => Math.hypot(target.x - sample.x, target.y - sample.y);
    let bestOffset = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let index = 0; index <= count; index++) {
      const offset = index * step;
      const candidateDistance = distance(transformPoint(toOwner, samples[index]));
      if (candidateDistance < bestDistance) {
        bestOffset = offset;
        bestDistance = candidateDistance;
      }
    }
    let low = Math.max(0, bestOffset - step);
    let high = Math.min(length, bestOffset + step);
    for (let iteration = 0; iteration < 24; iteration++) {
      const first = low + (high - low) / 3;
      const second = high - (high - low) / 3;
      if (distance(atLength(first)) < distance(atLength(second))) {
        high = second;
      } else {
        low = first;
      }
    }
    const origin = atLength((low + high) / 2);
    const originDistance = distance(origin);
    if (originDistance === 0) {
      return point;
    }
    const direction = {
      x: (target.x - origin.x) / originDistance,
      y: (target.y - origin.y) / originDistance,
    };
    const atDistance = (offset: number) => ({
      x: origin.x + direction.x * offset,
      y: origin.y + direction.y * offset,
    });
    const painted = (offset: number) => {
      const local = transformPoint(toElement, atDistance(offset));
      return (
        (!targetInsideFill && filled && element.isPointInFill(local)) ||
        (stroked && element.isPointInStroke(local))
      );
    };
    // A filled contour without a stroke may classify its exact boundary outside.
    // The contour remains the boundary when the target is inside the fill: expanding
    // through that interior would mistake an inward miss for an attached terminal.
    // Only expand toward the target through an actual stroke in that case.
    let inside = 0;
    let outside = 1;
    if (contact === 'paint' && painted(0)) {
      while (outside < originDistance && painted(outside)) {
        inside = outside;
        outside = Math.min(originDistance, outside * 2);
      }
      for (let iteration = 0; iteration < 24; iteration++) {
        const middle = (inside + outside) / 2;
        if (painted(middle)) {
          inside = middle;
        } else {
          outside = middle;
        }
      }
    }
    const candidate = atDistance(inside);
    const candidateDistance = distance(candidate);
    if (candidateDistance < nearestDistance) {
      nearest = candidate;
      nearestDistance = candidateDistance;
    }
  }
  if (!nearest) {
    throw new Error('Usecase actor has no measurable visible glyph');
  }
  return { x: nearest.x + (node.x ?? 0), y: nearest.y + (node.y ?? 0) };
};

const ACTOR_FIGURE_WIDTH = 56;
const ACTOR_FIGURE_HEIGHT = 72;

const ACTOR_LABEL_GAP = 8;
const STEREOTYPE_LABEL_GAP = 2;
const DEFAULT_ACTOR_PADDING = 8;

const variantClass: Record<UsecaseActorVariant, string> = {
  normal: 'usecase-actor-shape usecase-actor-normal',
  hollow: 'usecase-actor-hollow',
  awesome: 'usecase-actor-awesome',
  icon: 'usecase-actor-icon',
};

const BUSINESS_MARKER_ANGLE = Math.PI / 3;
const BUSINESS_MARKER_OFFSET_RATIO = 0.6;

const businessMarkerPathForCircle = (centerY: number, radius: number): string => {
  const centerOffset = radius * BUSINESS_MARKER_OFFSET_RATIO;
  const halfChord = radius * Math.sqrt(1 - BUSINESS_MARKER_OFFSET_RATIO ** 2);
  const directionX = Math.cos(BUSINESS_MARKER_ANGLE);
  const directionY = -Math.sin(BUSINESS_MARKER_ANGLE);
  const centerX = centerOffset * -directionY;
  const markerCenterY = centerY + centerOffset * directionX;
  const deltaX = halfChord * directionX;
  const deltaY = halfChord * directionY;

  return `M ${centerX - deltaX} ${markerCenterY - deltaY} L ${centerX + deltaX} ${
    markerCenterY + deltaY
  }`;
};

const businessMarkerPath: Record<UsecaseActorVariant, string> = {
  normal: businessMarkerPathForCircle(-24, 12),
  hollow: businessMarkerPathForCircle(-23, 9),
  awesome: businessMarkerPathForCircle(-21, 13),
  icon: 'M 12 -8 L 26 -26',
};

interface MeasuredBox {
  width: number;
  height: number;
  x?: number;
  y?: number;
  left?: number;
  top?: number;
}

export type ActorGlyphRenderer = (
  group: D3Selection<SVGGElement>,
  node: UsecaseActorNode
) => void | Promise<void>;

const positionLabel = (label: D3Selection<SVGGElement>, bbox: MeasuredBox, centerY: number) => {
  const originX = (bbox.x ?? 0) - (bbox.left ?? 0);
  const originY = (bbox.y ?? 0) - (bbox.top ?? 0);
  label.attr(
    'transform',
    `translate(${-bbox.width / 2 - originX},${centerY - bbox.height / 2 - originY})`
  );
};

const appendBusinessActorMarker = (
  group: D3Selection<SVGGElement>,
  node: UsecaseActorNode,
  variant: UsecaseActorVariant
) => {
  if (!node.business) {
    return;
  }

  group
    .append('path')
    .attr('class', 'usecase-business-marker usecase-actor-business-marker')
    .attr('d', businessMarkerPath[variant])
    .attr('fill', 'none')
    .attr('style', 'stroke: inherit !important; stroke-width: inherit !important');
};

export async function renderUsecaseActor<T extends SVGGraphicsElement>(
  parent: D3Selection<T>,
  node: UsecaseActorNode,
  variant: UsecaseActorVariant,
  drawGlyph: ActorGlyphRenderer
): Promise<D3Selection<SVGGElement>> {
  const { labelStyles, nodeStyles } = styles2String(node);
  node.labelStyle = labelStyles;
  // Actor icons render their own frame, and actor stereotypes render in a dedicated label below.
  // Remove those fields before measurement so the generic helper does not add icon decoration or
  // switch to the C4 multi-section label renderer.
  const labelNode: Node =
    variant === 'icon' || node.stereotype !== undefined
      ? {
          ...node,
          icon: variant === 'icon' ? undefined : node.icon,
          stereotype: undefined,
        }
      : node;
  const {
    shapeSvg,
    bbox: labelBox,
    label,
  } = await labelHelper(
    parent,
    labelNode,
    getNodeClasses(node, `usecase-actor-variant usecase-actor-${variant}`)
  );

  // `role="img"` without a name is worse than no role at all, so fall back to the
  // label and skip the role entirely when neither is available.
  const accessibleName = node.accessibleName ?? node.label;
  if (accessibleName) {
    shapeSvg.attr('role', 'img').attr('aria-label', accessibleName);
  }

  label.attr('class', 'label actor-label usecase-actor-label');

  // Per-item colour slot, stamped once here so all four actor variants share it.
  const { theme, themeVariables } = getConfig();
  stampColorSlot(shapeSvg, node.colorIndex, theme, themeVariables.borderColorArray);

  let stereotypeLabel: D3Selection<SVGGElement> | undefined;
  let stereotypeBox: MeasuredBox | undefined;
  if (node.stereotype) {
    const stereotype = await insertLabel(shapeSvg, `«${node.stereotype}»`, {
      labelStyle: labelStyles,
      useHtmlLabels: node.useHtmlLabels,
      padding: 0,
      centerLabel: true,
      width: node.wrappingWidth,
    });
    stereotypeLabel = stereotype.label.attr('class', 'label usecase-stereotype');
    stereotypeBox = stereotype.bbox;
  }

  const actorGroup = shapeSvg
    .append('g')
    .attr('class', `usecase-actor-glyph ${variantClass[variant]}`)
    .attr('style', nodeStyles || null);
  await drawGlyph(actorGroup, node);
  appendBusinessActorMarker(actorGroup, node, variant);

  const padding = node.padding ?? DEFAULT_ACTOR_PADDING;
  const stereotypeHeight = stereotypeBox?.height ?? 0;
  const contentHeight =
    ACTOR_FIGURE_HEIGHT +
    ACTOR_LABEL_GAP +
    labelBox.height +
    (stereotypeBox ? stereotypeHeight + STEREOTYPE_LABEL_GAP : 0);
  const totalWidth =
    Math.max(ACTOR_FIGURE_WIDTH, labelBox.width, stereotypeBox?.width ?? 0) + padding * 2;
  const totalHeight = contentHeight + padding * 2;
  const contentTop = -contentHeight / 2;

  actorGroup.attr('transform', `translate(0,${contentTop + ACTOR_FIGURE_HEIGHT / 2})`);

  let nextLabelCenter = contentTop + ACTOR_FIGURE_HEIGHT + ACTOR_LABEL_GAP;
  if (stereotypeLabel && stereotypeBox) {
    nextLabelCenter += stereotypeHeight / 2;
    positionLabel(stereotypeLabel, stereotypeBox, nextLabelCenter);
    nextLabelCenter += stereotypeHeight / 2 + STEREOTYPE_LABEL_GAP;
  }
  positionLabel(label, labelBox, nextLabelCenter + labelBox.height / 2);
  markExternalLabel(label);
  if (stereotypeLabel) {
    markExternalLabel(stereotypeLabel);
  }

  const outline = shapeSvg
    .insert('rect', ':first-child')
    .attr('class', 'usecase-actor-outline')
    .attr('x', -totalWidth / 2)
    .attr('y', -totalHeight / 2)
    .attr('width', totalWidth)
    .attr('height', totalHeight)
    .attr('opacity', 0)
    .attr('aria-hidden', 'true');

  updateNodeBounds(node, outline);
  prepareUsecasePaint(shapeSvg);
  node.intersect = (point) =>
    intersectUsecasePaint(node, shapeSvg.node()!, actorGroup.node()!, point);

  return shapeSvg;
}
