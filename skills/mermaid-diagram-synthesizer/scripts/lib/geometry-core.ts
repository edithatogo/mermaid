import RBush from 'rbush';
import type { Diagnostic } from './gate.js';
import type {
  Bounds,
  BrowserFixture,
  GeometrySample,
  LabelContainerSample,
  LabelSample,
  NonNodeLabelOwner,
  PaintedGeometryPart,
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

interface FillRegionModel {
  source: [Point, Point][];
  boundary: [Point, Point][];
  interior: Point[];
  error?: string;
}

/** A fresh cache belongs to one synchronous audit; mutable samples never share it. */
export function createFillRegionAudit() {
  const cache = new WeakMap<PaintedGeometryPart, FillRegionModel>();
  const winding = (point: Point, segments: [Point, Point][]) => {
    let count = 0;
    for (const [a, b] of segments) {
      const turn = cross(a, b, point);
      if (a.y <= point.y && b.y > point.y && turn > 0) {
        count++;
      } else if (a.y > point.y && b.y <= point.y && turn < 0) {
        count--;
      }
    }
    return count;
  };
  const model = (part: PaintedGeometryPart): FillRegionModel => {
    const cached = cache.get(part);
    if (cached) {
      return cached;
    }
    const measured: FillRegionModel = { source: [], boundary: [], interior: [] };
    cache.set(part, measured);
    try {
      const region = part.region;
      if (
        part.kind !== 'fill' ||
        !part.closed ||
        part.points.length !== 0 ||
        !region ||
        region.fillRule !== 'nonzero' ||
        !Array.isArray(region.contours) ||
        region.contours.length === 0 ||
        region.contours.length > 256 ||
        region.contours.some(
          (contour) =>
            !Array.isArray(contour) ||
            contour.length < 3 ||
            contour.some(
              (point) => !point || !Number.isFinite(point.x) || !Number.isFinite(point.y)
            )
        ) ||
        region.contours.reduce((sum, contour) => sum + contour.length, 0) > 4096
      ) {
        throw new Error('Unsupported or excessive nonzero fill region.');
      }
      const segments = region.contours.flatMap((contour, contourIndex) =>
        contour.map((a, index) => {
          const b = contour[(index + 1) % contour.length];
          return {
            a,
            b,
            contourIndex,
            index,
            count: contour.length,
            ordinal: 0,
            minX: Math.min(a.x, b.x),
            minY: Math.min(a.y, b.y),
            maxX: Math.max(a.x, b.x),
            maxY: Math.max(a.y, b.y),
            cuts: [
              { fraction: 0, point: a },
              { fraction: 1, point: b },
            ],
          };
        })
      );
      for (const [ordinal, segment] of segments.entries()) {
        segment.ordinal = ordinal;
        if (Math.hypot(segment.b.x - segment.a.x, segment.b.y - segment.a.y) <= EPSILON) {
          throw new Error('Fill region has a zero or unresolved short segment.');
        }
      }
      measured.source = segments.map(({ a, b }) => [a, b]);
      const index = new RBush<(typeof segments)[number]>();
      index.load(segments);
      let crossings = 0;
      for (const first of segments) {
        for (const second of index.search(expandedBounds(first, EPSILON))) {
          if (second.ordinal <= first.ordinal) {
            continue;
          }
          const r = { x: first.b.x - first.a.x, y: first.b.y - first.a.y };
          const s = { x: second.b.x - second.a.x, y: second.b.y - second.a.y };
          const offset = { x: second.a.x - first.a.x, y: second.a.y - first.a.y };
          const denominator = r.x * s.y - r.y * s.x;
          const arithmetic =
            Number.EPSILON * 32 * Math.max(1, Math.abs(r.x * s.y) + Math.abs(r.y * s.x));
          const adjacent =
            first.contourIndex === second.contourIndex &&
            (Math.abs(first.index - second.index) === 1 ||
              Math.abs(first.index - second.index) === first.count - 1);
          if (Math.abs(denominator) <= arithmetic) {
            const distance = Math.min(
              pointSegmentDistance(first.a, second.a, second.b),
              pointSegmentDistance(first.b, second.a, second.b),
              pointSegmentDistance(second.a, first.a, first.b),
              pointSegmentDistance(second.b, first.a, first.b)
            );
            if (distance <= EPSILON && (!adjacent || r.x * s.x + r.y * s.y < 0)) {
              throw new Error(
                'Coincident or reversing fill edges require another measured adapter.'
              );
            }
            continue;
          }
          if (adjacent) {
            continue;
          }
          const one = (offset.x * s.y - offset.y * s.x) / denominator;
          const two = (offset.x * r.y - offset.y * r.x) / denominator;
          const marginOne = EPSILON / Math.hypot(r.x, r.y);
          const marginTwo = EPSILON / Math.hypot(s.x, s.y);
          if (one < -marginOne || one > 1 + marginOne || two < -marginTwo || two > 1 + marginTwo) {
            continue;
          }
          if (
            one <= marginOne ||
            one >= 1 - marginOne ||
            two <= marginTwo ||
            two >= 1 - marginTwo
          ) {
            throw new Error(
              'Unresolved non-adjacent fill contact requires another measured adapter.'
            );
          }
          crossings++;
          if (crossings > 4096) {
            throw new Error('Fill region exceeds the bounded intersection capacity.');
          }
          const point = { x: first.a.x + one * r.x, y: first.a.y + one * r.y };
          first.cuts.push({ fraction: one, point });
          second.cuts.push({ fraction: two, point });
        }
      }
      for (const segment of segments) {
        segment.cuts.sort((a, b) => a.fraction - b.fraction);
        for (let at = 1; at < segment.cuts.length; at++) {
          const a = segment.cuts[at - 1].point;
          const b = segment.cuts[at].point;
          const length = Math.hypot(b.x - a.x, b.y - a.y);
          if (length <= EPSILON) {
            throw new Error(
              'Multiple or unresolved fill intersections require another measured adapter.'
            );
          }
          const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
          const reach = Math.min(1, length / 4);
          let clearance = reach;
          for (const other of index.search({
            minX: middle.x - reach,
            minY: middle.y - reach,
            maxX: middle.x + reach,
            maxY: middle.y + reach,
          })) {
            if (other.ordinal !== segment.ordinal) {
              clearance = Math.min(clearance, pointSegmentDistance(middle, other.a, other.b));
            }
          }
          if (clearance <= 16 * EPSILON) {
            throw new Error('Fill boundary classification is numerically unresolved.');
          }
          const step = clearance / 4;
          const normal = { x: (-(b.y - a.y) / length) * step, y: ((b.x - a.x) / length) * step };
          const left =
            winding({ x: middle.x + normal.x, y: middle.y + normal.y }, measured.source) !== 0;
          const right =
            winding({ x: middle.x - normal.x, y: middle.y - normal.y }, measured.source) !== 0;
          if (left !== right) {
            measured.boundary.push([a, b]);
            measured.interior.push(
              left
                ? { x: middle.x + normal.x, y: middle.y + normal.y }
                : { x: middle.x - normal.x, y: middle.y - normal.y }
            );
          }
        }
      }
      if (!measured.boundary.length) {
        throw new Error('Fill region has no certifiable visible boundary.');
      }
      if (!matchingBounds(part.bounds, bounds(measured.boundary.flat()))) {
        throw new Error('Canceled source contours extend outside measured fill paint.');
      }
    } catch (error) {
      measured.error = error instanceof Error ? error.message : String(error);
      measured.boundary = [];
    }
    return measured;
  };
  const distance = (point: Point, segments: [Point, Point][]) => {
    let nearest = Infinity;
    for (const [a, b] of segments) {
      nearest = Math.min(nearest, pointSegmentDistance(point, a, b));
    }
    return nearest;
  };
  const containsPoint = (part: PaintedGeometryPart, point: Point) => {
    if (!part.region) {
      return contains(point, part.points);
    }
    const measured = model(part);
    return (
      !measured.error &&
      (winding(point, measured.source) !== 0 || distance(point, measured.boundary) <= EPSILON)
    );
  };
  const polygon = (part: PaintedGeometryPart, points: Point[]) => {
    if (!part.region) {
      return { contained: polygonContains(part.points, points), uncertain: false, partial: false };
    }
    const measured = model(part);
    if (measured.error) {
      return { contained: false, uncertain: true, partial: true };
    }
    let clearance = Infinity;
    let enclosedContour = false;
    for (const [a, b] of measured.source) {
      if (contains(a, points)) {
        enclosedContour = true;
      }
      for (let at = 0; at < points.length; at++) {
        clearance = Math.min(
          clearance,
          segmentSeparation(a, b, points[at], points[(at + 1) % points.length])
        );
      }
    }
    const filled = points.map((point) => winding(point, measured.source) !== 0);
    const uncertain = enclosedContour || clearance <= part.approximationErrorPx + EPSILON;
    return {
      contained: filled.every(Boolean) && !uncertain,
      uncertain,
      partial: uncertain || (filled.some(Boolean) && !filled.every(Boolean)),
    };
  };
  const endpoint = (part: PaintedGeometryPart, point: Point, a: Point, b: Point) => {
    const measured = model(part);
    if (measured.error) {
      return false;
    }
    if (part.approximationErrorPx === 0) {
      return true;
    }
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const radius = 2 * part.approximationErrorPx + 4 * EPSILON;
    const normal = { x: (-(b.y - a.y) / length) * radius, y: ((b.x - a.x) / length) * radius };
    const left = { x: point.x + normal.x, y: point.y + normal.y };
    const right = { x: point.x - normal.x, y: point.y - normal.y };
    return (
      distance(left, measured.source) > part.approximationErrorPx + EPSILON &&
      distance(right, measured.source) > part.approximationErrorPx + EPSILON &&
      (winding(left, measured.source) !== 0) !== (winding(right, measured.source) !== 0)
    );
  };
  return { model, contains: containsPoint, polygon, endpoint };
}
type FillRegionAudit = ReturnType<typeof createFillRegionAudit>;

type AuditedShape = ShapeSample | LabelContainerSample;
function matchingBounds(actual: Bounds, expected: Bounds): boolean {
  return (['minX', 'minY', 'maxX', 'maxY'] as const).every(
    (key) => Number.isFinite(actual[key]) && Math.abs(actual[key] - expected[key]) <= EPSILON
  );
}
function unionBounds(boxes: Bounds[]): Bounds {
  return {
    minX: Math.min(...boxes.map((box) => box.minX)),
    minY: Math.min(...boxes.map((box) => box.minY)),
    maxX: Math.max(...boxes.map((box) => box.maxX)),
    maxY: Math.max(...boxes.map((box) => box.maxY)),
  };
}
function partBounds(part: PaintedGeometryPart): Bounds {
  const radius = paintRadius(part);
  const coordinates = part.region ? part.region.contours.flat() : part.points;
  return {
    minX: Math.min(...coordinates.map((point) => point.x)) - radius,
    minY: Math.min(...coordinates.map((point) => point.y)) - radius,
    maxX: Math.max(...coordinates.map((point) => point.x)) + radius,
    maxY: Math.max(...coordinates.map((point) => point.y)) + radius,
  };
}
function paintedParts(shape: AuditedShape): PaintedGeometryPart[] {
  if ('parts' in shape && shape.parts !== undefined) {
    return shape.parts.filter(
      (part) =>
        Array.isArray(part.points) &&
        (part.region
          ? part.points.length === 0 &&
            Array.isArray(part.region.contours) &&
            part.region.contours.length > 0 &&
            part.region.contours.every(
              (contour) =>
                Array.isArray(contour) &&
                contour.length >= 3 &&
                contour.every(
                  (point) => point && Number.isFinite(point.x) && Number.isFinite(point.y)
                )
            )
          : part.points.length >= (part.kind === 'fill' ? 3 : 2) &&
            part.points.every((point) => Number.isFinite(point.x) && Number.isFinite(point.y)))
    );
  }
  return [
    {
      id: shape.id,
      kind: 'fill',
      points: shape.polygon,
      closed: true,
      bounds: shape.bounds,
      color: shape.fill,
      opacity: shape.opacity,
      approximate: shape.approximate,
      approximationErrorPx: shape.approximationErrorPx ?? 0,
    },
  ];
}
function partSegments(
  part: PaintedGeometryPart,
  regions: FillRegionAudit,
  source = false
): [Point, Point][] {
  if (part.region) {
    const measured = regions.model(part);
    return source ? measured.source : measured.boundary;
  }
  const count = part.points.length - (part.closed ? 0 : 1);
  return Array.from({ length: count }, (_, index) => [
    part.points[index],
    part.points[(index + 1) % part.points.length],
  ]);
}
function segmentSeparation(a: Point, b: Point, c: Point, d: Point): number {
  if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) {
    return 0;
  }
  return Math.min(
    pointSegmentDistance(a, c, d),
    pointSegmentDistance(b, c, d),
    pointSegmentDistance(c, a, b),
    pointSegmentDistance(d, a, b)
  );
}
function paintRadius(part: PaintedGeometryPart): number {
  return part.kind === 'stroke' ? (part.strokeWidthPx ?? 0) / 2 : 0;
}
function partSeparation(
  a: PaintedGeometryPart,
  b: PaintedGeometryPart,
  regions: FillRegionAudit
): number {
  if (a.region || b.region) {
    const first = partSegments(a, regions);
    const second = partSegments(b, regions);
    if (a.kind === 'fill' && b.kind === 'fill') {
      for (const [start, end] of first) {
        for (const [otherStart, otherEnd] of second) {
          if (
            cross(start, end, otherStart) * cross(start, end, otherEnd) < 0 &&
            cross(otherStart, otherEnd, start) * cross(otherStart, otherEnd, end) < 0
          ) {
            return -1;
          }
        }
      }
      const distance = (point: Point, segments: [Point, Point][]) => {
        let nearest = Infinity;
        for (const [start, end] of segments) {
          nearest = Math.min(nearest, pointSegmentDistance(point, start, end));
        }
        return nearest;
      };
      if (
        first.some(([point]) => regions.contains(b, point) && distance(point, second) > EPSILON) ||
        second.some(([point]) => regions.contains(a, point) && distance(point, first) > EPSILON)
      ) {
        return -1;
      }
      for (const part of [a, b]) {
        if (
          part.region &&
          regions
            .model(part)
            .interior.some(
              (point) =>
                regions.contains(a, point) &&
                regions.contains(b, point) &&
                distance(point, first) > EPSILON &&
                distance(point, second) > EPSILON
            )
        ) {
          return -1;
        }
      }
    } else if (
      (a.kind === 'fill' && b.points.some((point) => regions.contains(a, point))) ||
      (b.kind === 'fill' && a.points.some((point) => regions.contains(b, point)))
    ) {
      return -1;
    }
    let nearest = Infinity;
    for (const [start, end] of first) {
      for (const [otherStart, otherEnd] of second) {
        nearest = Math.min(nearest, segmentSeparation(start, end, otherStart, otherEnd));
      }
    }
    return nearest - paintRadius(a) - paintRadius(b);
  }
  if (a.kind === 'fill' && b.kind === 'fill' && polygonsOverlap(a.points, b.points)) {
    return -1;
  }
  if (
    a.kind === 'fill' &&
    b.kind === 'stroke' &&
    b.points.some((point) => contains(point, a.points))
  ) {
    return -1;
  }
  if (
    b.kind === 'fill' &&
    a.kind === 'stroke' &&
    a.points.some((point) => contains(point, b.points))
  ) {
    return -1;
  }
  let distance = Number.POSITIVE_INFINITY;
  for (const [start, end] of partSegments(a, regions)) {
    for (const [otherStart, otherEnd] of partSegments(b, regions)) {
      distance = Math.min(distance, segmentSeparation(start, end, otherStart, otherEnd));
    }
  }
  return distance - paintRadius(a) - paintRadius(b);
}
function paintRelation(
  a: AuditedShape,
  b: AuditedShape,
  regions: FillRegionAudit
): { overlap: boolean; uncertain: boolean; clearancePx: number } {
  let overlap = false;
  let uncertain = false;
  let clearancePx = Number.POSITIVE_INFINITY;
  for (const first of paintedParts(a)) {
    for (const second of paintedParts(b)) {
      const distance = partSeparation(first, second, regions);
      clearancePx = Math.min(clearancePx, distance);
      if (distance < -EPSILON) {
        overlap = true;
      }
      const error = first.approximationErrorPx + second.approximationErrorPx;
      let possibleDistance = distance;
      if (error > 0 && (first.region || second.region)) {
        const firstSource = partSegments(first, regions, true);
        const secondSource = partSegments(second, regions, true);
        if (
          (second.kind === 'fill' &&
            firstSource.some(([point]) => regions.contains(second, point))) ||
          (first.kind === 'fill' && secondSource.some(([point]) => regions.contains(first, point)))
        ) {
          possibleDistance = -1;
        } else {
          for (const [start, end] of firstSource) {
            for (const [otherStart, otherEnd] of secondSource) {
              possibleDistance = Math.min(
                possibleDistance,
                segmentSeparation(start, end, otherStart, otherEnd) -
                  paintRadius(first) -
                  paintRadius(second)
              );
            }
          }
        }
      }
      if (error > 0 && possibleDistance <= error) {
        uncertain = true;
      }
    }
  }
  return { overlap, uncertain, clearancePx };
}
function shapeError(shape: AuditedShape): number {
  return Math.max(0, ...paintedParts(shape).map((part) => part.approximationErrorPx));
}
function labelPaint(label: LabelSample) {
  return [{ polygon: label.polygon, bounds: label.bounds }, ...(label.htmlBackgrounds ?? [])];
}
function labelShape(label: LabelSample): ShapeSample {
  return {
    id: label.id,
    nodeId: label.id,
    ancestors: [],
    polygon: [],
    bounds: unionBounds(labelPaint(label).map((paint) => paint.bounds)),
    fill: 'none',
    opacity: 1,
    approximate: false,
    parts: labelPaint(label).map((paint, index) => ({
      id: `${label.id}-${index}`,
      kind: 'fill',
      points: paint.polygon,
      closed: true,
      bounds: paint.bounds,
      color: label.fill,
      opacity: 1,
      approximate: false,
      approximationErrorPx: 0,
    })),
  };
}
function paintedEndpoint(point: Point, node: ShapeSample, regions: FillRegionAudit) {
  const candidates = paintedParts(node).map((part) => {
    let nearest = part.points[0];
    let distance = Number.POSITIVE_INFINITY;
    for (const [start, end] of partSegments(part, regions)) {
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const square = dx * dx + dy * dy;
      const fraction =
        square === 0
          ? 0
          : Math.max(
              0,
              Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / square)
            );
      const projected = { x: start.x + fraction * dx, y: start.y + fraction * dy };
      const measured = Math.hypot(projected.x - point.x, projected.y - point.y);
      if (measured < distance && (!part.region || regions.endpoint(part, projected, start, end))) {
        distance = measured;
        nearest = projected;
      }
    }
    return {
      nearest,
      distance: Math.max(0, distance - paintRadius(part)),
      error:
        part.region && part.approximationErrorPx > 0
          ? 2 * part.approximationErrorPx + 4 * EPSILON
          : part.approximationErrorPx,
      approximate: part.approximate,
    };
  });
  return (
    candidates.sort((a, b) => a.distance + a.error - (b.distance + b.error))[0] ?? {
      nearest: point,
      distance: Number.POSITIVE_INFINITY,
      error: 0,
      approximate: false,
    }
  );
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
  const regions = createFillRegionAudit();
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
    if ('parts' in shape && shape.parts !== undefined) {
      const parts = paintedParts(shape);
      const invalid =
        shape.polygon.length !== 0 ||
        shape.parts.length === 0 ||
        parts.length !== shape.parts.length ||
        new Set(parts.map((part) => part.id)).size !== parts.length ||
        !matchingBounds(shape.bounds, unionBounds(parts.map((part) => part.bounds))) ||
        parts.some(
          (part) =>
            (part.kind !== 'fill' && part.kind !== 'stroke') ||
            typeof part.closed !== 'boolean' ||
            typeof part.approximate !== 'boolean' ||
            !Number.isFinite(part.opacity) ||
            part.opacity <= 0 ||
            part.opacity > 1 ||
            !/^rgba?\(/.test(part.color) ||
            /^rgba\([^)]*,\s*0(?:\.0*)?\s*\)$/.test(part.color) ||
            !Number.isFinite(part.approximationErrorPx) ||
            part.approximationErrorPx < 0 ||
            (!part.approximate && part.approximationErrorPx !== 0) ||
            (part.region !== undefined &&
              (part.approximationErrorPx > 0.1 || regions.model(part).error !== undefined)) ||
            (part.kind === 'fill' &&
              (!part.closed || (!part.region && selfIntersects(part.points)))) ||
            (part.kind === 'stroke' &&
              (!Number.isFinite(part.strokeWidthPx) || part.strokeWidthPx! <= 0)) ||
            !matchingBounds(part.bounds, partBounds(part)) ||
            part.bounds.maxX <= part.bounds.minX ||
            part.bounds.maxY <= part.bounds.minY
        );
      if (invalid) {
        record(
          'INVALID_COMPOSITE_GEOMETRY',
          'Composite nodes require real visible painted parts with finite geometry and bounded sampling; an enclosing polygon cannot substitute for their paint.',
          shapeDetails(shape)
        );
      }
    }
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
    for (const layer of label.htmlBackgrounds ?? []) {
      if (!validViewport({ svgId: label.id, ...layer })) {
        record(
          'INVALID_HTML_BACKGROUND',
          'HTML label backgrounds require actual finite measured rectangular paint.',
          { label: label.id }
        );
      }
    }
    const paintedLabels = labelPaint(label).map((paint) => ({ ...label, ...paint }));
    if (label.placement !== undefined) {
      const node = label.nodeId === null ? undefined : byId.get(label.nodeId);
      if (
        label.placement !== 'external' ||
        !node?.parts?.length ||
        label.owner !== undefined ||
        label.containerId !== undefined
      ) {
        record(
          'INVALID_EXTERNAL_LABEL',
          'An external label must belong to its actual enclosing composite node and cannot override other ownership.',
          { label: label.id, node: label.nodeId }
        );
      } else {
        if (!viewport) {
          record('INVALID_VIEWPORT', 'External node labels require the measured SVG viewport.', {
            label: label.id,
          });
        } else if (
          paintedLabels.some((paint) => !polygonContains(viewport.polygon, paint.polygon))
        ) {
          record(
            'LABEL_VIEWPORT_OVERFLOW',
            'External node text extends beyond the rendered SVG viewport.',
            { label: label.id, node: label.nodeId, svgId: viewport.svgId }
          );
        }
        continue;
      }
    }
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
        for (const paint of paintedLabels) {
          auditLabelContainment(paint, container);
        }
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
        if (paintedLabels.some((paint) => !polygonContains(viewport.polygon, paint.polygon))) {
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
    if (node.parts !== undefined) {
      const fills = node.parts.filter((part) => part.kind === 'fill');
      const containing = fills.find((part) =>
        paintedLabels.every((paint) => regions.polygon(part, paint.polygon).contained)
      );
      if (!containing) {
        record(
          'LABEL_OVERFLOW',
          'An internal composite-node label must fit one actual filled part.',
          { label: label.id, node: node.nodeId }
        );
      } else {
        if (!containing.region) {
          for (const paint of paintedLabels) {
            auditLabelContainment(paint, {
              ...node,
              polygon: containing.points,
              bounds: containing.bounds,
              approximate: containing.approximate,
              approximationErrorPx: containing.approximationErrorPx,
            });
          }
        }
        for (const part of node.parts) {
          // A fully containing fill supplies a uniform background. Other paint,
          // including glyph strokes, must not cross an internal label.
          if (
            part.kind === 'fill' &&
            paintedLabels.every((paint) => regions.polygon(part, paint.polygon).contained)
          ) {
            continue;
          }
          const relation = paintRelation(labelShape(label), { ...node, parts: [part] }, regions);
          if (relation.overlap || relation.uncertain) {
            record(
              relation.overlap ? 'LABEL_NODE_OVERLAP' : 'LABEL_NODE_CURVE_CLEARANCE_UNCERTAIN',
              'Internal composite text overlaps another glyph part or its sampling envelope.',
              {
                label: label.id,
                node: node.nodeId,
                part: part.id,
                clearancePx: relation.clearancePx,
                approximationErrorPx: part.approximationErrorPx,
              }
            );
          }
        }
      }
    } else {
      for (const paint of paintedLabels) {
        auditLabelContainment(paint, node);
      }
    }
  }
  const shapeIndex = new RBush<Bounds & { index: number }>();
  shapeIndex.load(
    auditedShapes.map((node, index) => ({
      ...expandedBounds(node.bounds, shapeError(node)),
      index,
    }))
  );
  for (const label of sample.labels) {
    const external =
      label.placement === 'external' &&
      label.nodeId !== null &&
      byId.get(label.nodeId)?.parts !== undefined;
    if (!external && (label.nodeId !== null || label.owner === undefined)) {
      continue;
    }
    const labelGeometry = labelShape(label);
    for (const candidate of shapeIndex.search(labelGeometry.bounds)) {
      const node = auditedShapes[candidate.index];
      if ('containerId' in node && node.containerId === label.containerId) {
        continue;
      }
      if (
        external &&
        'nodeId' in node &&
        byId.get(label.nodeId!)?.ancestors.includes(node.nodeId) &&
        labelPaint(label).every((paint) => polygonContains(node.polygon, paint.polygon))
      ) {
        continue;
      }
      const relation = paintRelation(labelGeometry, node, regions);
      if (relation.overlap) {
        record(
          'nodeId' in node ? 'LABEL_NODE_OVERLAP' : 'LABEL_CONTAINER_OVERLAP',
          'Externally placed text overlaps audited paint.',
          {
            label: label.id,
            owner: label.owner,
            ...shapeDetails(node),
            separatingTranslationPx: separatingDelta(label.bounds, node.bounds),
          }
        );
      } else if (relation.uncertain) {
        record(
          'nodeId' in node
            ? 'LABEL_NODE_CURVE_CLEARANCE_UNCERTAIN'
            : 'LABEL_CONTAINER_CURVE_CLEARANCE_UNCERTAIN',
          'Edge/title text clearance lies within the sampled node outline error envelope.',
          {
            label: label.id,
            owner: label.owner,
            ...shapeDetails(node),
            clearancePx: relation.clearancePx,
            approximationErrorPx: shapeError(node),
          }
        );
      }
    }
  }
  auditedShapes.forEach((node, index) => {
    for (const candidate of shapeIndex.search(expandedBounds(node.bounds, shapeError(node)))) {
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
      const relation = paintRelation(node, other, regions);
      if (relation.overlap) {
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
        const uncertainty = shapeError(node) + shapeError(other);
        if (relation.uncertain) {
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
  labelIndex.load(sample.labels.map((label, index) => ({ ...labelShape(label).bounds, index })));
  sample.labels.forEach((label, index) => {
    for (const candidate of labelIndex.search(labelShape(label).bounds)) {
      if (candidate.index <= index) {
        continue;
      }
      const other = sample.labels[candidate.index];
      if (paintRelation(labelShape(label), labelShape(other), regions).overlap) {
        record('LABEL_OVERLAP', 'Text labels overlap.', {
          label: label.id,
          other: other.id,
          separatingTranslationPx: separatingDelta(label.bounds, other.bounds),
        });
      }
    }
  });
  for (const edge of sample.edges) {
    for (const [end, pathPoint, id, marker] of [
      ['source', edge.start, edge.source, edge.startMarker],
      ['target', edge.end, edge.target, edge.endMarker],
    ] as const) {
      const point = marker?.point ?? pathPoint;
      const markerError = marker?.approximationErrorPx ?? 0;
      if (
        marker &&
        (!marker.markerId ||
          !Number.isFinite(marker.point.x) ||
          !Number.isFinite(marker.point.y) ||
          !Number.isFinite(markerError) ||
          markerError < 0 ||
          markerError > 0.1 ||
          !marker.parts.length ||
          !Number.isFinite(marker.orientationDegrees) ||
          !['strokeWidth', 'userSpaceOnUse'].includes(marker.markerUnits) ||
          new Set(marker.parts.map((part) => part.id)).size !== marker.parts.length ||
          !matchingBounds(marker.bounds, unionBounds(marker.parts.map((part) => part.bounds))) ||
          marker.parts.some(
            (part) =>
              part.kind !== 'fill' ||
              part.region !== undefined ||
              !part.closed ||
              part.points.length < 3 ||
              part.points.some(
                (vertex) => !Number.isFinite(vertex.x) || !Number.isFinite(vertex.y)
              ) ||
              !matchingBounds(part.bounds, partBounds(part)) ||
              part.bounds.maxX <= part.bounds.minX ||
              part.bounds.maxY <= part.bounds.minY ||
              !Number.isFinite(part.opacity) ||
              part.opacity <= 0 ||
              part.opacity > 1 ||
              !/^rgba?\(/.test(part.color) ||
              /^rgba\([^)]*,\s*0(?:\.0*)?\s*\)$/.test(part.color) ||
              (!part.approximate && part.approximationErrorPx !== 0) ||
              !Number.isFinite(part.approximationErrorPx) ||
              part.approximationErrorPx < 0 ||
              part.approximationErrorPx > markerError
          ) ||
          !marker.parts.some((part) =>
            contains(marker.point, part.points, part.approximationErrorPx)
          ))
      ) {
        record(
          'INVALID_MARKER_ENDPOINT',
          'Marker endpoint requires measured visible terminal paint and a bounded screen-space envelope.',
          { edge: edge.id, end }
        );
      }
      const node = byId.get(id);
      if (!node) {
        record('MISSING_EDGE_NODE', 'Edge endpoint references an unknown node.', {
          edge: edge.id,
          end,
          node: id,
        });
        continue;
      }
      const painted = paintedEndpoint(point, node, regions);
      const distance = painted.distance;
      const nearest = painted.nearest;
      if (!Number.isFinite(distance)) {
        record(
          'EDGE_ENDPOINT_UNCERTAIN',
          'No painted boundary can be certified within the declared contour error envelope.',
          { edge: edge.id, end, node: id, point, approximationErrorPx: painted.error }
        );
        continue;
      }
      if (distance > 2) {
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
        (painted.approximate || markerError > 0) &&
        distance + painted.error + markerError > 2
      ) {
        record(
          'EDGE_ENDPOINT_UNCERTAIN',
          'Endpoint lies within the outline error envelope at the two-pixel acceptance boundary.',
          {
            edge: edge.id,
            end,
            node: id,
            distancePx: distance,
            approximationErrorPx: painted.error + markerError,
          }
        );
      }
    }
  }
  return failures;
}
