import { select } from 'd3';
import type { SVG } from '../../diagram-api/types.js';
import type { Point } from '../../types.js';
import { insertEdge } from '../../rendering-util/rendering-elements/edges.js';
import { renderedUsecaseTerminals } from './usecaseMarkerGeometry.js';
import { intersectUsecasePaint } from './usecasePaintGeometry.js';
import type { UsecaseLayoutData, UsecaseLayoutEdge, UsecaseLayoutNode } from './usecaseTypes.js';

interface Box {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

type RoutePoint = Point & { axis?: 'h' | 'v' };

// Rebuild hand-drawn contacts before they reach the two-pixel boundary. Native
// curve coordinates and stroke hit tests have subpixel rounding uncertainty.
const HAND_DRAWN_CONTACT_CLEARANCE = 1.75;

// The JavaScript builder consumes a layout name, but its undefined default narrows
// inference for that optional argument. Preserve every other native parameter type.
type WithLayoutArgument<Arguments extends unknown[]> = {
  [Index in keyof Arguments]: Index extends '8'
    ? UsecaseLayoutData['layoutAlgorithm'] | undefined
    : Arguments[Index];
};
const insertRoutedEdge = insertEdge as (
  ...args: WithLayoutArgument<Parameters<typeof insertEdge>>
) => ReturnType<typeof insertEdge>;

const transform = (matrix: DOMMatrix, point: Point): Point => ({
  x: matrix.a * point.x + matrix.c * point.y + matrix.e,
  y: matrix.b * point.x + matrix.d * point.y + matrix.f,
});

const measureContacts = (points: Point[], screen: DOMMatrix, intersect: (point: Point) => Point) =>
  points
    .map((point) => {
      const nearest = intersect(point);
      const actual = transform(screen, point);
      const boundary = transform(screen, nearest);
      return {
        terminal: point,
        nearest,
        distance: Math.hypot(actual.x - boundary.x, actual.y - boundary.y),
      };
    })
    .reduce((a, b) => (a.distance >= b.distance ? a : b));

// A wide forward marker face needs a terminal normal to the actual contour.
// Its measured paint supplies the search points; no node proxy supplies a port.
const contourLead = (
  points: Point[],
  port: RoutePoint,
  adjacent: RoutePoint,
  intersect: (point: Point) => Point,
  residual: Point | undefined,
  path: SVGPathElement,
  start: boolean,
  screen: DOMMatrix
): RoutePoint[] | undefined => {
  let first = points[0];
  let last = first;
  let span = 0;
  for (const a of points) {
    for (const b of points) {
      const distance = Math.hypot(a.x - b.x, a.y - b.y);
      if (distance > span) {
        first = a;
        last = b;
        span = distance;
      }
    }
  }
  if (span < 1) {
    return undefined;
  }
  const center = { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 };
  const dx = adjacent.x - center.x;
  const dy = adjacent.y - center.y;
  const length = Math.hypot(dx, dy);
  if (length === 0) {
    return undefined;
  }
  const reach = Math.max(8, span * 2);
  const query = { x: center.x + (dx / length) * reach, y: center.y + (dy / length) * reach };
  const nearest = intersect(query);
  const normal = { x: query.x - nearest.x, y: query.y - nearest.y };
  const size = Math.hypot(normal.x, normal.y);
  if (size === 0) {
    return undefined;
  }
  const contact = residual ? { x: port.x + residual.x, y: port.y + residual.y } : nearest;
  const direct: RoutePoint[] = [
    { ...port, ...contact },
    { x: contact.x + (normal.x / size) * reach, y: contact.y + (normal.y / size) * reach },
  ];
  if (!residual) {
    return direct;
  }

  // At an open stroke's cap, query-minus-nearest is radial to the cap rather
  // than normal to the contour. Moving one tip there can leave the other tip
  // detached. Fit the complete observed face to actual interior paint instead.
  const pathLength = path.getTotalLength();
  const endpoint = path.getPointAtLength(start ? 0 : pathLength);
  const step = Math.min(0.01, pathLength / 2);
  const inward = path.getPointAtLength(start ? step : pathLength - step);
  const outLength = Math.hypot(inward.x - endpoint.x, inward.y - endpoint.y);
  if (outLength === 0) {
    return direct;
  }
  const outward = {
    x: (inward.x - endpoint.x) / outLength,
    y: (inward.y - endpoint.y) / outLength,
  };
  // Keep the measured constructor residual in path coordinates, while rotating
  // the marker's actual face-to-native-endpoint offset with its new orientation.
  const bias = { x: port.x - endpoint.x, y: port.y - endpoint.y };
  const rotation = (from: Point, to: Point) => {
    const cosine = from.x * to.x + from.y * to.y;
    const sine = from.x * to.y - from.y * to.x;
    return (point: Point): Point => ({
      x: cosine * point.x - sine * point.y,
      y: sine * point.x + cosine * point.y,
    });
  };
  const turnDirect = rotation(outward, { x: normal.x / size, y: normal.y / size });
  let bestDistance = measureContacts(
    points.map((point) => {
      const turned = turnDirect({ x: point.x - endpoint.x, y: point.y - endpoint.y });
      return { x: contact.x - bias.x + turned.x, y: contact.y - bias.y + turned.y };
    }),
    screen,
    intersect
  ).distance;
  if (bestDistance <= HAND_DRAWN_CONTACT_CLEARANCE) {
    return direct;
  }
  let selected = direct;
  const faceAxis = { x: (last.x - first.x) / span, y: (last.y - first.y) / span };
  // Four fixed probes are independent of the rendering seed. Each endpoint is
  // projected onto real paint; a candidate must span the complete marker face.
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const other = intersect({ x: nearest.x + dx * reach, y: nearest.y + dy * reach });
    const chord = { x: other.x - nearest.x, y: other.y - nearest.y };
    const chordLength = Math.hypot(chord.x, chord.y);
    if (chordLength < span) {
      continue;
    }
    const targetCenter = { x: (nearest.x + other.x) / 2, y: (nearest.y + other.y) / 2 };
    let axis = { x: chord.x / chordLength, y: chord.y / chordLength };
    let turn = rotation(faceAxis, axis);
    let leadDirection = turn(outward);
    if (
      leadDirection.x * (adjacent.x - targetCenter.x) +
        leadDirection.y * (adjacent.y - targetCenter.y) <
      0
    ) {
      axis = { x: -axis.x, y: -axis.y };
      turn = rotation(faceAxis, axis);
      leadDirection = turn(outward);
    }
    const predicted = points.map((point) => {
      const turned = turn({ x: point.x - center.x, y: point.y - center.y });
      return { x: targetCenter.x + turned.x, y: targetCenter.y + turned.y };
    });
    // Screen-space ranking uses every actual forward witness, including distinct
    // cross tips. The unchanged post-reconstruction measurement still decides.
    const distance = measureContacts(predicted, screen, intersect).distance;
    if (distance < bestDistance) {
      bestDistance = distance;
      const offset = turn({ x: endpoint.x - center.x, y: endpoint.y - center.y });
      const fitted = {
        ...port,
        x: targetCenter.x + offset.x + bias.x,
        y: targetCenter.y + offset.y + bias.y,
      };
      selected = [
        fitted,
        {
          x: fitted.x + leadDirection.x * reach,
          y: fitted.y + leadDirection.y * reach,
        },
      ];
    }
  }
  return selected;
};

const bounds = (points: Point[]): Box => ({
  minX: Math.min(...points.map((point) => point.x)),
  minY: Math.min(...points.map((point) => point.y)),
  maxX: Math.max(...points.map((point) => point.x)),
  maxY: Math.max(...points.map((point) => point.y)),
});

const corners = (box: Box): Point[] => [
  { x: box.minX, y: box.minY },
  { x: box.maxX, y: box.minY },
  { x: box.maxX, y: box.maxY },
  { x: box.minX, y: box.maxY },
];

const crosses = (start: Point, end: Point, box: Box): boolean => {
  let near = 0;
  let far = 1;
  for (const [axis, lower, upper] of [
    ['x', box.minX, box.maxX],
    ['y', box.minY, box.maxY],
  ] as const) {
    const delta = end[axis] - start[axis];
    if (Math.abs(delta) < 1e-12) {
      if (start[axis] < lower || start[axis] > upper) {
        return false;
      }
      continue;
    }
    const first = (lower - start[axis]) / delta;
    const last = (upper - start[axis]) / delta;
    near = Math.max(near, Math.min(first, last));
    far = Math.min(far, Math.max(first, last));
    if (near > far) {
      return false;
    }
  }
  return true;
};

/**
 * Native routers reserve the complete actor footprint, including its external caption.
 * Their centre-ray outline clipping assumes a filled, star-shaped node. Verify the
 * resulting terminal against the actual glyph and only repair a demonstrable miss.
 * The original routing spine remains; a short lead uses the already reserved
 * caption margin when a direct lead would cross visible text.
 */
const actorLead = (
  node: UsecaseLayoutNode,
  owner: SVGGElement,
  path: SVGPathElement,
  port: RoutePoint,
  adjacent: RoutePoint,
  routedAdjacent: RoutePoint,
  edge: UsecaseLayoutEdge,
  start: boolean,
  residual: boolean
): RoutePoint[] | undefined => {
  if (!node.intersect || !Number.isFinite(node.x) || !Number.isFinite(node.y)) {
    return undefined;
  }
  const screen = path.getScreenCTM();
  const ownerScreen = owner.getScreenCTM();
  if (!screen || !ownerScreen) {
    throw new Error('Usecase attachment requires rendered SVG transforms.');
  }
  const toPath = screen.inverse().multiply(ownerScreen);
  const toOwner = toPath.inverse();
  const intersect = (point: Point): Point => {
    const local = transform(toOwner, point);
    const target = { x: local.x + node.x!, y: local.y + node.y! };
    const glyph = owner.querySelector<SVGGElement>('.usecase-actor-glyph');
    const hit =
      node.look === 'handDrawn' && glyph
        ? intersectUsecasePaint(node, owner, glyph, target, 'outline')
        : node.intersect!(target);
    return transform(toPath, { x: hit.x - node.x!, y: hit.y - node.y! });
  };
  const terminals =
    node.look === 'handDrawn' ? renderedUsecaseTerminals(path, edge, start) : [port];
  const { terminal, nearest, distance } = measureContacts(terminals, screen, intersect);
  const attached = distance <= (node.look === 'handDrawn' ? HAND_DRAWN_CONTACT_CLEARANCE : 2);

  const labels = [...owner.querySelectorAll('[data-label-placement="external"]')].map((label) => {
    const box = label.getBoundingClientRect();
    return bounds(
      corners({ minX: box.left, minY: box.top, maxX: box.right, maxY: box.bottom }).map((point) =>
        transform(screen.inverse(), point)
      )
    );
  });
  const crossesCaption = labels.some((label) => crosses(port, routedAdjacent, label));
  if (attached && !crossesCaption) {
    return undefined;
  }
  const anchor =
    crossesCaption || labels.some((label) => crosses(port, adjacent, label)) ? adjacent : port;
  const contact =
    residual && node.look === 'handDrawn'
      ? { x: port.x + nearest.x - terminal.x, y: port.y + nearest.y - terminal.y }
      : nearest;
  const normal = contourLead(
    terminals,
    port,
    adjacent,
    intersect,
    residual ? { x: nearest.x - terminal.x, y: nearest.y - terminal.y } : undefined,
    path,
    start,
    screen
  );
  let lead: Point[] = normal ?? [contact, anchor];
  if (
    crossesCaption ||
    labels.some((label) =>
      lead.some((point, index) => crosses(point, lead[index + 1] ?? adjacent, label))
    )
  ) {
    const glyph = owner.querySelector<SVGGElement>('.usecase-actor-glyph');
    const glyphScreen = glyph?.getScreenCTM();
    if (!glyph || !glyphScreen) {
      throw new Error('Usecase actor has no actual glyph for its caption-safe attachment.');
    }
    const box = glyph.getBBox();
    const centre = transform(screen.inverse().multiply(glyphScreen), {
      x: box.x + box.width / 2,
      y: box.y + box.height / 2,
    });
    const footprint = bounds(
      corners({
        minX: -(node.width ?? 0) / 2,
        minY: -(node.height ?? 0) / 2,
        maxX: (node.width ?? 0) / 2,
        maxY: (node.height ?? 0) / 2,
      }).map((point) => transform(toPath, point))
    );
    const right = port.x > centre.x || (port.x === centre.x && adjacent.x >= centre.x);
    const side = right ? footprint.maxX : footprint.minX;
    const attachment = intersect({ x: side, y: centre.y });
    const corrected =
      residual && node.look === 'handDrawn'
        ? { x: port.x + attachment.x - terminal.x, y: port.y + attachment.y - terminal.y }
        : attachment;
    lead = [corrected, { x: side, y: attachment.y }, { x: side, y: anchor.y }, anchor];
  }
  return lead.map((point, index) => ({
    ...point,
    ...(port.axis
      ? {
          axis:
            Math.abs((lead[index + 1] ?? adjacent).x - point.x) >=
            Math.abs((lead[index + 1] ?? adjacent).y - point.y)
              ? ('h' as const)
              : ('v' as const),
        }
      : {}),
  }));
};

/**
 * Rough outline paint can differ from the ideal ellipse used during layout. Its
 * rendered edge may also differ from data-points. Measure that terminal with the
 * native marker pullback and change only a real miss, retaining all interior ports.
 */
const ellipseLead = (
  node: UsecaseLayoutNode,
  owner: SVGGElement,
  path: SVGPathElement,
  edge: UsecaseLayoutEdge,
  start: boolean,
  port: RoutePoint,
  adjacent: RoutePoint,
  residual: boolean
): RoutePoint[] | undefined => {
  if (
    node.look !== 'handDrawn' ||
    (node.shape !== 'usecaseEllipse' && node.shape !== 'usecaseBusiness') ||
    !Number.isFinite(node.x) ||
    !Number.isFinite(node.y)
  ) {
    return undefined;
  }
  const paint = owner.querySelector<SVGGElement>('.label-container');
  const screen = path.getScreenCTM();
  const ownerScreen = owner.getScreenCTM();
  if (!paint || !screen || !ownerScreen) {
    throw new Error('Usecase ellipse attachment requires its rendered paint and transforms.');
  }
  const toPath = screen.inverse().multiply(ownerScreen);
  const terminals = renderedUsecaseTerminals(path, edge, start);
  const intersect = (point: Point) => {
    const local = transform(toPath.inverse(), point);
    const hit = intersectUsecasePaint(
      node,
      owner,
      paint,
      { x: local.x + node.x!, y: local.y + node.y! },
      'outline'
    );
    return transform(toPath, { x: hit.x - node.x!, y: hit.y - node.y! });
  };
  const { terminal, nearest, distance } = measureContacts(terminals, screen, intersect);
  if (distance <= HAND_DRAWN_CONTACT_CLEARANCE) {
    return undefined;
  }
  const normal = contourLead(
    terminals,
    port,
    adjacent,
    intersect,
    residual ? { x: nearest.x - terminal.x, y: nearest.y - terminal.y } : undefined,
    path,
    start,
    screen
  );
  if (normal) {
    return normal;
  }
  return [
    {
      ...port,
      ...(residual
        ? { x: port.x + nearest.x - terminal.x, y: port.y + nearest.y - terminal.y }
        : nearest),
    },
  ];
};

export const repairUsecaseActorAttachments = (svg: SVG, data: UsecaseLayoutData): void => {
  const nodes = new Map(data.nodes.map((node) => [node.id, node]));
  const edges = new Map(data.edges.map((edge) => [edge.id, edge]));
  svg.selectAll<SVGPathElement, unknown>('path[data-et="edge"]').each((_datum, index, paths) => {
    let path = paths[index];
    const edge = edges.get(path.getAttribute('data-id') ?? '');
    if (!edge) {
      return;
    }
    const encoded = path.getAttribute('data-points');
    let points = (encoded ? JSON.parse(atob(encoded)) : edge.points) as RoutePoint[] | undefined;
    if (!points || points.length < 2) {
      return;
    }
    const originalPoints = points;
    const spine = originalPoints.slice(1, -1);
    let startLead = [originalPoints[0]];
    let endLead = [originalPoints.at(-1)!];
    const source = nodes.get(edge.source);
    const target = nodes.get(edge.target);
    // At most two reconstructions: a repaired Rough route is measured again, not
    // accepted merely because its requested ports now lie on the shape.
    for (let reconstruction = 0; reconstruction <= 2; reconstruction++) {
      const currentPoints: RoutePoint[] = points;
      const lead = (
        node: typeof source,
        at: number,
        routedAdjacent: number,
        start: boolean
      ): RoutePoint[] | undefined => {
        if (!node || node.isGroup) {
          return undefined;
        }
        const owner = svg.select<SVGGElement>(`#${node.domId}`).node();
        if (!owner) {
          return undefined;
        }
        // Build every new contact against the original router spine; caption
        // checks still inspect the current route after any accepted detour.
        const adjacent = start ? originalPoints[1] : originalPoints.at(-2)!;
        return node.shape.startsWith('usecaseActor')
          ? actorLead(
              node,
              owner,
              path,
              currentPoints[at],
              adjacent,
              currentPoints[routedAdjacent],
              edge,
              start,
              reconstruction > 0
            )
          : ellipseLead(
              node,
              owner,
              path,
              edge,
              start,
              currentPoints[at],
              adjacent,
              reconstruction > 0
            );
      };
      const start = lead(source, 0, 1, true);
      const end = lead(target, currentPoints.length - 1, currentPoints.length - 2, false);
      if (!start && !end) {
        return;
      }
      if (reconstruction === 2) {
        throw new Error('Usecase painted terminal remains detached after bounded native repair.');
      }
      // Replace each corrected lead independently. An accepted opposite lead
      // remains, while prior correction points never become part of the spine.
      startLead = start ?? startLead;
      endLead = end ?? endLead;
      const route = [...startLead, ...spine, ...[...endLead].reverse()].filter(
        (point, index, all) =>
          index === 0 || Math.hypot(point.x - all[index - 1].x, point.y - all[index - 1].y) > 1e-6
      );
      const parent = path.parentElement;
      if (!parent || !source || !target) {
        throw new Error('Usecase attachment lost its native edge or node owner.');
      }
      // Reuse the production edge builder for curves, Rough paint and marker pullback.
      // skipIntersect avoids applying the router's incompatible centre-ray clip again.
      insertRoutedEdge(
        select(parent),
        { ...edge, points: route },
        new Map(),
        'usecase',
        source,
        target,
        data.diagramId,
        true,
        data.layoutAlgorithm
      );
      const replacement = parent.lastElementChild;
      if (
        replacement?.localName !== 'path' ||
        replacement.namespaceURI !== 'http://www.w3.org/2000/svg'
      ) {
        throw new Error('Native usecase edge builder did not return its painted path.');
      }
      path.replaceWith(replacement);
      path = replacement as SVGPathElement;
      points = route;
      edge.points = route;
    }
  });
};
