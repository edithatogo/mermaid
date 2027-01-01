import RBush from 'rbush';
import type { Diagnostic } from './gate.js';
import type {
  Bounds,
  BrowserFixture,
  GeometrySample,
  LabelContainerSample,
  LabelSample,
  NonNodeLabelOwner,
  Point,
  ShapeSample,
  ViewportSample,
} from './browser-contracts.js';

const EPSILON = 1e-6;
export function bounds(points: Point[]): Bounds {
  if (points.length < 3 || points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))) {
    throw new Error('A polygon requires at least three finite points.');
  }
  return {
    minX: Math.min(...points.map((p) => p.x)),
    minY: Math.min(...points.map((p) => p.y)),
    maxX: Math.max(...points.map((p) => p.x)),
    maxY: Math.max(...points.map((p) => p.y)),
  };
}
export function pointSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const denominator = dx * dx + dy * dy;
  const t =
    denominator === 0
      ? 0
      : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / denominator));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
export function perimeterDistance(point: Point, polygon: Point[]): number {
  return Math.min(
    ...polygon.map((p, i) => pointSegmentDistance(point, p, polygon[(i + 1) % polygon.length]))
  );
}
export function nearestPerimeterPoint(point: Point, polygon: Point[]): Point {
  let nearest = polygon[0];
  let distance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < polygon.length; index++) {
    const start = polygon[index];
    const end = polygon[(index + 1) % polygon.length];
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const square = dx * dx + dy * dy;
    const fraction =
      square === 0
        ? 0
        : Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / square));
    const projected = {
      x: start.x + fraction * dx,
      y: start.y + fraction * dy,
    };
    const separation = Math.hypot(projected.x - point.x, projected.y - point.y);
    if (separation < distance) {
      distance = separation;
      nearest = projected;
    }
  }
  return nearest;
}
export function contains(point: Point, polygon: Point[], tolerance = 0): boolean {
  if (perimeterDistance(point, polygon) <= tolerance + EPSILON) {
    return true;
  }
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (
      a.y > point.y !== b.y > point.y &&
      point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
    ) {
      inside = !inside;
    }
  }
  return inside;
}
function cross(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
export function polygonContains(container: Point[], polygon: Point[], tolerance = 0): boolean {
  if (!polygon.every((point) => contains(point, container, tolerance))) {
    return false;
  }
  for (let index = 0; index < polygon.length; index++) {
    const start = polygon[index];
    const end = polygon[(index + 1) % polygon.length];
    for (let outline = 0; outline < container.length; outline++) {
      const a = container[outline];
      const b = container[(outline + 1) % container.length];
      if (
        cross(start, end, a) * cross(start, end, b) < -EPSILON &&
        cross(a, b, start) * cross(a, b, end) < -EPSILON
      ) {
        return false;
      }
    }
    if (!contains({ x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 }, container, tolerance)) {
      return false;
    }
  }
  return true;
}
export function polygonsOverlap(a: Point[], b: Point[]): boolean {
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      const aa = a[i];
      const ab = a[(i + 1) % a.length];
      const ba = b[j];
      const bb = b[(j + 1) % b.length];
      if (
        cross(aa, ab, ba) * cross(aa, ab, bb) < -EPSILON &&
        cross(ba, bb, aa) * cross(ba, bb, ab) < -EPSILON
      ) {
        return true;
      }
    }
  }
  if (a.some((p) => contains(p, b) && perimeterDistance(p, b) > EPSILON)) {
    return true;
  }
  if (b.some((p) => contains(p, a) && perimeterDistance(p, a) > EPSILON)) {
    return true;
  }
  const midpoints = (points: Point[]) =>
    points.map((point, index) => {
      const next = points[(index + 1) % points.length];
      return { x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 };
    });
  if (midpoints(a).some((p) => contains(p, b) && perimeterDistance(p, b) > EPSILON)) {
    return true;
  }
  if (midpoints(b).some((p) => contains(p, a) && perimeterDistance(p, a) > EPSILON)) {
    return true;
  }
  const area = (points: Point[]) =>
    Math.abs(
      points.reduce((sum, point, index) => {
        const next = points[(index + 1) % points.length];
        return sum + point.x * next.y - next.x * point.y;
      }, 0)
    ) / 2;
  if (
    area(a) > EPSILON &&
    area(b) > EPSILON &&
    [...a, ...midpoints(a)].every((point) => perimeterDistance(point, b) <= EPSILON) &&
    [...b, ...midpoints(b)].every((point) => perimeterDistance(point, a) <= EPSILON)
  ) {
    return true;
  }
  // Coincident shapes have no strictly interior vertices but overlap in area.
  const middle = (points: Point[]) => ({
    x: points.reduce((s, p) => s + p.x, 0) / points.length,
    y: points.reduce((s, p) => s + p.y, 0) / points.length,
  });
  return [middle(a), middle(b)].some(
    (p) =>
      contains(p, a) &&
      contains(p, b) &&
      perimeterDistance(p, a) > EPSILON &&
      perimeterDistance(p, b) > EPSILON
  );
}
export function separatingDelta(a: Bounds, b: Bounds): Point {
  const candidates = [
    { x: b.minX - a.maxX, y: 0 },
    { x: b.maxX - a.minX, y: 0 },
    { x: 0, y: b.minY - a.maxY },
    { x: 0, y: b.maxY - a.minY },
  ];
  return candidates.sort((x, y) => Math.hypot(x.x, x.y) - Math.hypot(y.x, y.y))[0];
}

export function polygonBoundarySeparation(a: Point[], b: Point[]): number {
  return Math.min(
    ...a.map((point) => perimeterDistance(point, b)),
    ...b.map((point) => perimeterDistance(point, a))
  );
}
function selfIntersects(polygon: Point[]): boolean {
  const segments = polygon.map((start, index) => {
    const end = polygon[(index + 1) % polygon.length];
    return {
      index,
      start,
      end,
      minX: Math.min(start.x, end.x),
      minY: Math.min(start.y, end.y),
      maxX: Math.max(start.x, end.x),
      maxY: Math.max(start.y, end.y),
    };
  });
  const index = new RBush<(typeof segments)[number]>();
  index.load(segments);
  for (const segment of segments) {
    for (const other of index.search(segment)) {
      if (
        other.index <= segment.index ||
        other.index === segment.index + 1 ||
        (segment.index === 0 && other.index === polygon.length - 1)
      ) {
        continue;
      }
      const crossing =
        cross(segment.start, segment.end, other.start) *
          cross(segment.start, segment.end, other.end) <
          0 &&
        cross(other.start, other.end, segment.start) * cross(other.start, other.end, segment.end) <
          0;
      if (
        crossing ||
        pointSegmentDistance(segment.start, other.start, other.end) <= EPSILON ||
        pointSegmentDistance(segment.end, other.start, other.end) <= EPSILON
      ) {
        return true;
      }
    }
  }
  return false;
}
function expandedBounds(box: Bounds, error: number): Bounds {
  return {
    minX: box.minX - error,
    minY: box.minY - error,
    maxX: box.maxX + error,
    maxY: box.maxY + error,
  };
}
function validOwner(value: unknown): value is NonNodeLabelOwner {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const owner = value as Record<string, unknown>;
  const keys = Object.keys(owner);
  return (
    keys.length === 2 &&
    keys.every((key) => key === 'kind' || key === 'id') &&
    (owner.kind === 'edge' || owner.kind === 'title') &&
    typeof owner.id === 'string' &&
    owner.id.length > 0 &&
    owner.id.trim() === owner.id
  );
}
function validViewport(value: GeometrySample['viewport']): value is ViewportSample {
  if (
    !value ||
    typeof value.svgId !== 'string' ||
    !Array.isArray(value.polygon) ||
    value.polygon.length !== 4 ||
    value.polygon.some(
      (point) => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y)
    ) ||
    !value.bounds ||
    ![value.bounds.minX, value.bounds.minY, value.bounds.maxX, value.bounds.maxY].every(
      Number.isFinite
    )
  ) {
    return false;
  }
  const measured = bounds(value.polygon);
  if (
    measured.maxX <= measured.minX ||
    measured.maxY <= measured.minY ||
    (Object.keys(measured) as (keyof Bounds)[]).some(
      (key) => Math.abs(measured[key] - value.bounds[key]) > EPSILON
    )
  ) {
    return false;
  }
  // An affine SVG viewport is a convex quadrilateral with nonzero area, in either
  // orientation. A bounding rectangle alone cannot certify rotated corners.
  const turns = value.polygon.map((point, index) =>
    cross(point, value.polygon[(index + 1) % 4], value.polygon[(index + 2) % 4])
  );
  return (
    turns.every(Number.isFinite) &&
    (turns.every((turn) => turn > 0) || turns.every((turn) => turn < 0))
  );
}
export function auditGeometry(sample: GeometrySample, fixture: BrowserFixture): Diagnostic[] {
  const failures: Diagnostic[] = [];
  const record = (code: string, message: string, details: Record<string, unknown> = {}) =>
    failures.push({
      code,
      message,
      details: { fixture: fixture.id, ...details },
    });
  const box = sample.viewBox;
  if (
    ![box.x, box.y, box.width, box.height].every(Number.isFinite) ||
    box.width <= 0 ||
    box.height <= 0
  ) {
    record('INVALID_VIEWBOX', 'SVG viewBox must have finite coordinates and positive dimensions.', {
      viewBox: box,
    });
  }
  for (const unsupported of sample.unsupported) {
    record('UNSUPPORTED_SVG_GEOMETRY', unsupported);
  }
  if (sample.nodes.length < (fixture.minNodes ?? 1)) {
    record('MISSING_NODES', 'Node count is below the declared fixture minimum.', {
      found: sample.nodes.length,
      required: fixture.minNodes ?? 1,
    });
  }
  if (sample.labels.length < (fixture.minLabels ?? 1)) {
    record('MISSING_LABELS', 'Label count is below the declared fixture minimum.', {
      found: sample.labels.length,
      required: fixture.minLabels ?? 1,
    });
  }
  if (fixture.expectedLabels !== undefined) {
    const expected = [...fixture.expectedLabels].sort();
    const labelTexts = sample.labels.map((label) => label.text);
    const actual = [...labelTexts].sort();
    if (
      expected.length !== actual.length ||
      expected.some((text, index) => text !== actual[index])
    ) {
      record(
        'LABEL_TEXT_MISMATCH',
        'Rendered label text must exactly match the declared values and duplicate counts.',
        {
          expectedLabels: fixture.expectedLabels,
          labelTexts,
        }
      );
    }
  }
  if (sample.edges.length < (fixture.minEdges ?? 0)) {
    record('MISSING_EDGES', 'Edge count is below the declared fixture minimum.', {
      found: sample.edges.length,
      required: fixture.minEdges ?? 0,
    });
  }
  const byId = new Map(sample.nodes.map((node) => [node.nodeId, node]));
  if (byId.size !== sample.nodes.length) {
    record('DUPLICATE_NODE_ID', 'Node identifiers must be unique.');
  }
  const labelContainers = sample.labelContainers ?? [];
  const labelContainersById = new Map(
    labelContainers.map((container) => [container.containerId, container])
  );
  if (labelContainersById.size !== labelContainers.length) {
    record('INVALID_LABEL_CONTAINER', 'Label container identifiers must be unique.');
  }
  for (const container of labelContainers) {
    const ownedLabels = sample.labels.filter(
      (label) => label.containerId === container.containerId
    );
    if (
      typeof container.containerId !== 'string' ||
      !container.containerId ||
      container.containerId.trim() !== container.containerId ||
      ownedLabels.length !== 1 ||
      ownedLabels[0]?.nodeId !== null ||
      !validOwner(ownedLabels[0]?.owner)
    ) {
      record(
        'INVALID_LABEL_CONTAINER',
        'Each filled label container must correspond to exactly one explicitly owned edge/title label.',
        {
          labelContainer: container.containerId,
        }
      );
    }
  }
  const auditedShapes = [...sample.nodes, ...labelContainers];
  const shapeDetails = (shape: ShapeSample | LabelContainerSample) =>
    'nodeId' in shape ? { node: shape.nodeId } : { labelContainer: shape.containerId };
  const edgeIds = new Map<string, number>();
  for (const edge of sample.edges) {
    edgeIds.set(edge.id, (edgeIds.get(edge.id) ?? 0) + 1);
  }
  const viewport = validViewport(sample.viewport) ? sample.viewport : undefined;
  if (sample.viewport !== undefined && !viewport) {
    record(
      'INVALID_VIEWPORT',
      'The sampled SVG viewport must be a finite quadrilateral with nonzero area and matching bounds.'
    );
  }
  for (const shape of auditedShapes) {
    if (selfIntersects(shape.polygon)) {
      record(
        'SELF_INTERSECTING_OUTLINE',
        'Self-intersecting outlines need a fill-rule-aware geometry adapter.',
        shapeDetails(shape)
      );
    }
    if (
      shape.approximate &&
      (!Number.isFinite(shape.approximationErrorPx) || shape.approximationErrorPx! < 0)
    ) {
      record(
        'UNBOUNDED_APPROXIMATION',
        'Sampled geometry must carry a finite screen-space error envelope.',
        shapeDetails(shape)
      );
    }
    if (shape.bounds.maxX <= shape.bounds.minX || shape.bounds.maxY <= shape.bounds.minY) {
      record(
        'nodeId' in shape ? 'DEGENERATE_NODE' : 'DEGENERATE_LABEL_CONTAINER',
        'Audited container has no positive area.',
        shapeDetails(shape)
      );
    }
  }
  const auditLabelContainment = (label: LabelSample, shape: ShapeSample | LabelContainerSample) => {
    const outside = label.polygon.filter((point) => !contains(point, shape.polygon));
    if (!polygonContains(shape.polygon, label.polygon)) {
      record('LABEL_OVERFLOW', 'Label bounds extend beyond their containing shape.', {
        label: label.id,
        ...shapeDetails(shape),
        outside,
        vertexCorrections: outside.map((point) => {
          const nearest = nearestPerimeterPoint(point, shape.polygon);
          return {
            point,
            nearestPerimeter: nearest,
            deltaPx: { x: nearest.x - point.x, y: nearest.y - point.y },
          };
        }),
        overflowPx: {
          left: Math.max(0, shape.bounds.minX - label.bounds.minX),
          right: Math.max(0, label.bounds.maxX - shape.bounds.maxX),
          top: Math.max(0, shape.bounds.minY - label.bounds.minY),
          bottom: Math.max(0, label.bounds.maxY - shape.bounds.maxY),
        },
      });
    }
    if (shape.approximate) {
      const clearance = polygonBoundarySeparation(label.polygon, shape.polygon);
      if (clearance <= (shape.approximationErrorPx ?? Number.POSITIVE_INFINITY)) {
        record(
          'LABEL_CURVE_CLEARANCE_UNCERTAIN',
          'Label clearance is within the sampled outline error envelope.',
          {
            label: label.id,
            ...shapeDetails(shape),
            clearancePx: clearance,
            approximationErrorPx: shape.approximationErrorPx,
          }
        );
      }
    }
  };
  for (const label of sample.labels) {
    if (label.containerId !== undefined) {
      const container = labelContainersById.get(label.containerId);
      if (!container || label.nodeId !== null || !validOwner(label.owner)) {
        record(
          'INVALID_LABEL_CONTAINER',
          'A label container reference must resolve to an actual filled container for an edge/title label.',
          {
            label: label.id,
            labelContainer: label.containerId,
          }
        );
      } else {
        auditLabelContainment(label, container);
      }
    }
    if (label.owner !== undefined) {
      if (!validOwner(label.owner) || label.nodeId !== null) {
        record(
          'INVALID_LABEL_OWNER',
          'Explicit edge/title ownership must be complete and cannot override a node container.',
          {
            label: label.id,
            node: label.nodeId,
            owner: label.owner,
          }
        );
        if (!label.nodeId) {
          continue;
        }
        // Still apply the legacy node containment check when metadata conflicts.
      } else {
        const owner = label.owner;
        if (owner.kind === 'edge' && edgeIds.get(owner.id) !== 1) {
          record('INVALID_LABEL_OWNER', 'An edge label must resolve to one actual sampled edge.', {
            label: label.id,
            owner,
          });
          continue;
        }
        if (!viewport) {
          if (sample.viewport === undefined) {
            record('INVALID_VIEWPORT', 'Edge and title labels require the measured SVG viewport.', {
              label: label.id,
              owner,
            });
          }
          continue;
        }
        if (owner.kind === 'title' && owner.id !== viewport.svgId) {
          record('INVALID_LABEL_OWNER', 'A diagram title must resolve to the actual root SVG.', {
            label: label.id,
            owner,
            svgId: viewport.svgId,
          });
          continue;
        }
        const outside = label.polygon.filter((point) => !contains(point, viewport.polygon));
        if (!polygonContains(viewport.polygon, label.polygon)) {
          record(
            'LABEL_VIEWPORT_OVERFLOW',
            'Edge or title text extends beyond the rendered SVG viewport.',
            {
              label: label.id,
              owner,
              svgId: viewport.svgId,
              outside,
              vertexCorrections: outside.map((point) => {
                const nearest = nearestPerimeterPoint(point, viewport.polygon);
                return {
                  point,
                  nearestPerimeter: nearest,
                  deltaPx: { x: nearest.x - point.x, y: nearest.y - point.y },
                };
              }),
              overflowPx: {
                left: Math.max(0, viewport.bounds.minX - label.bounds.minX),
                right: Math.max(0, label.bounds.maxX - viewport.bounds.maxX),
                top: Math.max(0, viewport.bounds.minY - label.bounds.minY),
                bottom: Math.max(0, label.bounds.maxY - viewport.bounds.maxY),
              },
            }
          );
        }
        continue;
      }
    }
    if (!label.nodeId) {
      record(
        'UNBOUND_LABEL',
        'Each audited label must resolve to a node container or an explicit edge/title owner.',
        {
          label: label.id,
        }
      );
      continue;
    }
    const node = byId.get(label.nodeId);
    if (!node) {
      record('MISSING_LABEL_CONTAINER', 'No geometry exists for label container.', {
        label: label.id,
        node: label.nodeId,
      });
      continue;
    }
    auditLabelContainment(label, node);
  }
  const shapeIndex = new RBush<Bounds & { index: number }>();
  shapeIndex.load(
    auditedShapes.map((node, index) => ({
      ...expandedBounds(node.bounds, node.approximationErrorPx ?? 0),
      index,
    }))
  );
  for (const label of sample.labels) {
    if (label.nodeId !== null || label.owner === undefined) {
      continue;
    }
    for (const candidate of shapeIndex.search(label.bounds)) {
      const node = auditedShapes[candidate.index];
      if ('containerId' in node && node.containerId === label.containerId) {
        continue;
      }
      if (polygonsOverlap(label.polygon, node.polygon)) {
        record(
          'nodeId' in node ? 'LABEL_NODE_OVERLAP' : 'LABEL_CONTAINER_OVERLAP',
          'Edge or title text overlaps another audited container.',
          {
            label: label.id,
            owner: label.owner,
            ...shapeDetails(node),
            separatingTranslationPx: separatingDelta(label.bounds, node.bounds),
          }
        );
      } else if (node.approximate) {
        const clearance = polygonBoundarySeparation(label.polygon, node.polygon);
        if (clearance <= (node.approximationErrorPx ?? Number.POSITIVE_INFINITY)) {
          record(
            'nodeId' in node
              ? 'LABEL_NODE_CURVE_CLEARANCE_UNCERTAIN'
              : 'LABEL_CONTAINER_CURVE_CLEARANCE_UNCERTAIN',
            'Edge/title text clearance lies within the sampled node outline error envelope.',
            {
              label: label.id,
              owner: label.owner,
              ...shapeDetails(node),
              clearancePx: clearance,
              approximationErrorPx: node.approximationErrorPx,
            }
          );
        }
      }
    }
  }
  auditedShapes.forEach((node, index) => {
    for (const candidate of shapeIndex.search(
      expandedBounds(node.bounds, node.approximationErrorPx ?? 0)
    )) {
      if (candidate.index <= index) {
        continue;
      }
      const other = auditedShapes[candidate.index];
      if (
        'nodeId' in node &&
        'nodeId' in other &&
        (node.ancestors.includes(other.nodeId) || other.ancestors.includes(node.nodeId))
      ) {
        continue;
      }
      if (polygonsOverlap(node.polygon, other.polygon)) {
        record(
          'nodeId' in node && 'nodeId' in other ? 'NODE_OVERLAP' : 'LABEL_CONTAINER_OVERLAP',
          'Unrelated audited containers overlap.',
          {
            ...shapeDetails(node),
            other: 'nodeId' in other ? other.nodeId : other.containerId,
            separatingTranslationPx: separatingDelta(node.bounds, other.bounds),
          }
        );
      } else {
        const uncertainty = (node.approximationErrorPx ?? 0) + (other.approximationErrorPx ?? 0);
        if (
          uncertainty > 0 &&
          polygonBoundarySeparation(node.polygon, other.polygon) <= uncertainty
        ) {
          record(
            'nodeId' in node && 'nodeId' in other
              ? 'NODE_CURVE_CLEARANCE_UNCERTAIN'
              : 'LABEL_CONTAINER_CURVE_CLEARANCE_UNCERTAIN',
            'Node separation lies within the combined outline error envelopes.',
            {
              ...shapeDetails(node),
              other: 'nodeId' in other ? other.nodeId : other.containerId,
              approximationErrorPx: uncertainty,
            }
          );
        }
      }
    }
  });
  const labelIndex = new RBush<Bounds & { index: number }>();
  labelIndex.load(sample.labels.map((label, index) => ({ ...label.bounds, index })));
  sample.labels.forEach((label, index) => {
    for (const candidate of labelIndex.search(label.bounds)) {
      if (candidate.index <= index) {
        continue;
      }
      const other = sample.labels[candidate.index];
      if (polygonsOverlap(label.polygon, other.polygon)) {
        record('LABEL_OVERLAP', 'Text labels overlap.', {
          label: label.id,
          other: other.id,
          separatingTranslationPx: separatingDelta(label.bounds, other.bounds),
        });
      }
    }
  });
  for (const edge of sample.edges) {
    for (const [end, point, id] of [
      ['source', edge.start, edge.source],
      ['target', edge.end, edge.target],
    ] as const) {
      const node = byId.get(id);
      if (!node) {
        record('MISSING_EDGE_NODE', 'Edge endpoint references an unknown node.', {
          edge: edge.id,
          end,
          node: id,
        });
        continue;
      }
      const distance = perimeterDistance(point, node.polygon);
      const nearest = nearestPerimeterPoint(point, node.polygon);
      if (!Number.isFinite(distance) || distance > 2) {
        record(
          'EDGE_ENDPOINT_DRIFT',
          'Edge endpoint is more than two pixels from its node perimeter.',
          {
            edge: edge.id,
            end,
            node: id,
            point,
            distancePx: distance,
            requiredCorrectionPx: Math.max(0, distance - 2),
            nearestPerimeter: nearest,
            deltaPx: { x: nearest.x - point.x, y: nearest.y - point.y },
          }
        );
      } else if (
        node.approximate &&
        distance + (node.approximationErrorPx ?? Number.POSITIVE_INFINITY) > 2
      ) {
        record(
          'EDGE_ENDPOINT_UNCERTAIN',
          'Endpoint lies within the outline error envelope at the two-pixel acceptance boundary.',
          {
            edge: edge.id,
            end,
            node: id,
            distancePx: distance,
            approximationErrorPx: node.approximationErrorPx,
          }
        );
      }
    }
  }
  return failures;
}
