import { color as parseColor } from 'd3';
import type { Point } from '../../types.js';
import type { UsecaseLayoutEdge } from './usecaseTypes.js';
import { markerTrim } from '../../rendering-util/rendering-elements/routePath.js';

const visibleColor = (value: string) => value !== 'none' && parseColor(value)?.opacity !== 0;

/** Measure the forward paint of the actual local marker, in edge coordinates. */
const markerContacts = (
  path: SVGPathElement,
  endpoint: Point,
  direction: Point,
  start: boolean
): Point[] | undefined => {
  const property = start ? 'marker-start' : 'marker-end';
  const reference =
    getComputedStyle(path).getPropertyValue(property) || path.getAttribute(property);
  if (reference === 'none') {
    return [endpoint];
  }
  const match = reference && /url\(\s*["']?[^#)]*#([^\s"')]+)["']?\s*\)/.exec(reference);
  if (!match) {
    return undefined;
  }
  let svg = path.ownerSVGElement;
  while (svg?.ownerSVGElement) {
    svg = svg.ownerSVGElement;
  }
  const marker = [...(svg?.querySelectorAll<SVGMarkerElement>('marker[id]') ?? [])].find(
    (element) => element.id === decodeURIComponent(match[1])
  );
  // Detached paths can precede marker insertion. Preserve the renderer's ordinary
  // pullback in that case; attached native markers are measured below.
  if (!marker) {
    return undefined;
  }
  const markerStyle = getComputedStyle(marker);
  if (
    markerStyle.display === 'none' ||
    markerStyle.visibility === 'hidden' ||
    Number.parseFloat(markerStyle.opacity) === 0
  ) {
    return [endpoint];
  }
  const width = marker.markerWidth.baseVal.value;
  const height = marker.markerHeight.baseVal.value;
  const referenceX = marker.refX.baseVal.value;
  const referenceY = marker.refY.baseVal.value;
  const box = marker.hasAttribute('viewBox') ? marker.viewBox.baseVal : undefined;
  let scaleX = box ? width / box.width : 1;
  let scaleY = box ? height / box.height : 1;
  let offsetX = 0;
  let offsetY = 0;
  if (box && marker.preserveAspectRatio.baseVal.align !== 1) {
    const ratio = marker.preserveAspectRatio.baseVal;
    scaleX = scaleY = ratio.meetOrSlice === 2 ? Math.max(scaleX, scaleY) : Math.min(scaleX, scaleY);
    offsetX = (((ratio.align - 2) % 3) * (width - box.width * scaleX)) / 2;
    offsetY = (Math.floor((ratio.align - 2) / 3) * (height - box.height * scaleY)) / 2;
  }
  const units =
    marker.markerUnits.baseVal === 2 ? Number.parseFloat(getComputedStyle(path).strokeWidth) : 1;
  const orient = marker.getAttribute('orient') ?? '0';
  const automatic = orient === 'auto' || orient === 'auto-start-reverse';
  let angle = automatic
    ? Math.atan2(start ? -direction.y : direction.y, start ? -direction.x : direction.x)
    : (marker.orientAngle.baseVal.value * Math.PI) / 180;
  if (start && orient === 'auto-start-reverse') {
    angle += Math.PI;
  }
  if (
    ![width, height, scaleX, scaleY, units].every((value) => Number.isFinite(value) && value > 0) ||
    !Number.isFinite(angle)
  ) {
    throw new Error('Usecase marker requires finite native dimensions and orientation.');
  }
  const cosine = Math.cos(angle),
    sine = Math.sin(angle);
  const toPath = (point: Point): Point => ({
    x:
      endpoint.x +
      units * (cosine * scaleX * (point.x - referenceX) - sine * scaleY * (point.y - referenceY)),
    y:
      endpoint.y +
      units * (sine * scaleX * (point.x - referenceX) + cosine * scaleY * (point.y - referenceY)),
  });
  const gradient = {
    x: scaleX * (cosine * direction.x + sine * direction.y),
    y: scaleY * (-sine * direction.x + cosine * direction.y),
  };
  const magnitude = Math.hypot(gradient.x, gradient.y);
  gradient.x /= magnitude;
  gradient.y /= magnitude;
  const projection = (point: Point) => {
    const actual = toPath(point);
    return (actual.x - endpoint.x) * direction.x + (actual.y - endpoint.y) * direction.y;
  };
  const clipped = (point: Point) =>
    markerStyle.overflow === 'hidden' &&
    ((point.x - (box?.x ?? 0)) * scaleX + offsetX < 0 ||
      (point.x - (box?.x ?? 0)) * scaleX + offsetX > width ||
      (point.y - (box?.y ?? 0)) * scaleY + offsetY < 0 ||
      (point.y - (box?.y ?? 0)) * scaleY + offsetY > height);
  interface Witness {
    local: Point;
    actual: Point;
    forward: number;
    lateral: number;
    hit: (point: Point) => boolean;
    reach: number;
  }
  const witnesses: Witness[] = [];
  let selected: Point | undefined;
  let bestProjection = -Infinity;
  let bestLateral = Infinity;
  for (const element of marker.querySelectorAll<SVGGeometryElement>(
    'path,circle,ellipse,rect,line,polyline,polygon'
  )) {
    const style = getComputedStyle(element);
    if (
      style.display === 'none' ||
      style.visibility === 'hidden' ||
      Number.parseFloat(style.opacity) === 0
    ) {
      continue;
    }
    if (
      element.parentNode !== marker ||
      element.hasAttribute('transform') ||
      (style.transform && style.transform !== 'none')
    ) {
      throw new Error('Usecase marker contact requires untransformed native marker primitives.');
    }
    const filled = visibleColor(style.fill) && Number.parseFloat(style.fillOpacity) !== 0;
    const radius = Number.parseFloat(style.strokeWidth) / 2;
    const stroked =
      visibleColor(style.stroke) && Number.parseFloat(style.strokeOpacity) !== 0 && radius > 0;
    if (!filled && !stroked) {
      continue;
    }
    const length = element.getTotalLength();
    if (!Number.isFinite(length) || length <= 0) {
      continue;
    }
    const hit = (point: Point) =>
      !clipped(point) &&
      ((filled && element.isPointInFill(point)) || (stroked && element.isPointInStroke(point)));
    const consider = (point: Point) => {
      if (!hit(point)) {
        return;
      }
      const actual = toPath(point);
      const forward = projection(point);
      const lateral = Math.abs(
        (actual.x - endpoint.x) * direction.y - (actual.y - endpoint.y) * direction.x
      );
      if (forward >= bestProjection - 1e-4) {
        witnesses.push({
          local: point,
          actual,
          forward,
          lateral: (actual.x - endpoint.x) * direction.y - (actual.y - endpoint.y) * direction.x,
          hit,
          reach: length + (stroked ? radius * 8 : 0),
        });
      }
      // Symmetric tips can differ by the final native float rounding unit.
      if (
        forward > bestProjection + 1e-4 ||
        (Math.abs(forward - bestProjection) <= 1e-4 && lateral < bestLateral)
      ) {
        selected = actual;
        bestProjection = forward;
        bestLateral = lateral;
      }
    };
    const count = Math.min(1024, Math.max(32, Math.ceil(length / 0.25)));
    const step = length / count;
    const samples = Array.from({ length: count + 1 }, (_, index) => ({
      offset: index * step,
      point: element.getPointAtLength(index * step),
    }));
    let peak = samples[0];
    for (const sample of samples) {
      if (projection(sample.point) > projection(peak.point)) {
        peak = sample;
      }
    }
    let low = Math.max(0, peak.offset - step),
      high = Math.min(length, peak.offset + step);
    for (let iteration = 0; iteration < 24; iteration++) {
      const first = low + (high - low) / 3,
        second = high - (high - low) / 3;
      if (
        projection(element.getPointAtLength(first)) > projection(element.getPointAtLength(second))
      ) {
        high = second;
      } else {
        low = first;
      }
    }
    const offset = (low + high) / 2;
    samples.push({ offset, point: element.getPointAtLength(offset) });
    // Native length joins can return the preceding subpath's endpoint. Inspect
    // both sides so a second equally forward tip remains a distinct paint witness.
    const nudge = Math.max(1e-5, length * 2 ** -23);
    for (const center of [peak.offset, offset]) {
      for (const side of [-1, 1]) {
        const adjacent = Math.min(length, Math.max(0, center + side * nudge));
        samples.push({ offset: adjacent, point: element.getPointAtLength(adjacent) });
      }
    }
    const reach = stroked
      ? radius * Math.max(1, Number.parseFloat(style.strokeMiterlimit) || 4)
      : 0;
    const scale = units * Math.max(scaleX, scaleY);
    const maximum = Math.max(...samples.map(({ point }) => projection(point)));
    for (const sample of samples) {
      if (projection(sample.point) + (reach + step) * scale < maximum) {
        continue;
      }
      const origins: Point[] = [sample.point];
      if (stroked) {
        // A tiny native point difference amplifies float rounding at butt caps.
        // Use the marker sampling scale and reject jumps between subpaths.
        const delta = Math.min(0.25, length / 2);
        for (const next of [
          Math.max(0, sample.offset - delta),
          Math.min(length, sample.offset + delta),
        ]) {
          const neighbor = element.getPointAtLength(next);
          const dx = neighbor.x - sample.point.x,
            dy = neighbor.y - sample.point.y;
          const size = Math.hypot(dx, dy);
          if (size === 0 || size > Math.abs(next - sample.offset) + 1e-4) {
            continue;
          }
          for (const sign of [-1, 1]) {
            // Butt-stroke corners can be excluded by native float rounding at
            // either the cap or the side. Seed refinement inside both edges.
            origins.push(
              {
                x: sample.point.x - ((sign * dy) / size) * radius * (1 - 1e-7),
                y: sample.point.y + ((sign * dx) / size) * radius * (1 - 1e-7),
              },
              {
                x: sample.point.x + (dx / size) * 1e-5 - ((sign * dy) / size) * radius * (1 - 1e-5),
                y: sample.point.y + (dy / size) * 1e-5 + ((sign * dx) / size) * radius * (1 - 1e-5),
              }
            );
          }
        }
      }
      for (const origin of origins) {
        consider(origin);
        if (!hit(origin)) {
          continue;
        }
        const at = (distance: number): Point => ({
          x: origin.x + gradient.x * distance,
          y: origin.y + gradient.y * distance,
        });
        let inside = 0,
          outside = Math.max(0.001, reach + 1);
        for (let iteration = 0; iteration < 24; iteration++) {
          const middle = (inside + outside) / 2;
          if (hit(at(middle))) {
            inside = middle;
          } else {
            outside = middle;
          }
        }
        consider(at(inside));
      }
    }
  }
  if (!selected) {
    throw new Error('Usecase marker has no measurable visible terminal paint.');
  }
  // Keep separated forward tips, and the native-painted ends of a clipped face.
  // The segment between two tips is never assumed to contain paint.
  const maximum = Math.max(...witnesses.map(({ forward }) => forward));
  const forward = witnesses.filter((witness) => maximum - witness.forward <= 1e-4);
  const extremes = [
    forward.reduce((a, b) => (a.lateral < b.lateral ? a : b)),
    forward.reduce((a, b) => (a.lateral > b.lateral ? a : b)),
  ];
  const contacts = [...forward];
  for (const witness of extremes) {
    const inset = {
      x: witness.local.x - gradient.x * 1e-6,
      y: witness.local.y - gradient.y * 1e-6,
    };
    const origin = witness.hit(inset) ? inset : witness.local;
    for (const side of [-1, 1]) {
      const at = (distance: number) => ({
        x: origin.x - side * gradient.y * distance,
        y: origin.y + side * gradient.x * distance,
      });
      let inside = 0;
      let outside = witness.reach;
      for (let iteration = 0; iteration < 24; iteration++) {
        const middle = (inside + outside) / 2;
        if (witness.hit(at(middle))) {
          inside = middle;
        } else {
          outside = middle;
        }
      }
      const local = at(inside);
      const actual = toPath(local);
      contacts.push({
        ...witness,
        local,
        actual,
        forward: projection(local),
        lateral: (actual.x - endpoint.x) * direction.y - (actual.y - endpoint.y) * direction.x,
      });
    }
  }
  const first = contacts.reduce((a, b) => (a.lateral < b.lateral ? a : b));
  const last = contacts.reduce((a, b) => (a.lateral > b.lateral ? a : b));
  if (Math.hypot(first.actual.x - last.actual.x, first.actual.y - last.actual.y) < 0.1) {
    return [selected];
  }
  const middle = { x: (first.local.x + last.local.x) / 2, y: (first.local.y + last.local.y) / 2 };
  const actual = [selected, first.actual, last.actual];
  if (forward.some(({ hit }) => hit(middle))) {
    actual.push(toPath(middle));
  }
  return actual.filter(
    (point, index, all) =>
      all.findIndex((other) => Math.hypot(other.x - point.x, other.y - point.y) < 1e-4) === index
  );
};

export const renderedUsecaseTerminals = (
  path: SVGPathElement,
  edge: UsecaseLayoutEdge,
  start: boolean
): Point[] => {
  const length = path.getTotalLength();
  if (!Number.isFinite(length) || length <= 0) {
    throw new Error('Usecase attachment requires a measurable painted edge.');
  }
  const endpoint = path.getPointAtLength(start ? 0 : length);
  const step = Math.min(0.01, length / 2);
  const inward = path.getPointAtLength(start ? step : length - step);
  const dx = endpoint.x - inward.x,
    dy = endpoint.y - inward.y;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) {
    return [endpoint];
  }
  const direction = { x: dx / distance, y: dy / distance };
  const measured = markerContacts(path, endpoint, direction, start);
  if (measured) {
    return measured;
  }
  const trim = markerTrim(start ? edge.arrowTypeStart : edge.arrowTypeEnd);
  return [{ x: endpoint.x + direction.x * trim, y: endpoint.y + direction.y * trim }];
};

export const renderedUsecaseTerminal = (
  path: SVGPathElement,
  edge: UsecaseLayoutEdge,
  start: boolean
): Point => renderedUsecaseTerminals(path, edge, start)[0];
