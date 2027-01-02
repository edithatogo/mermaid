export interface Point {
  x: number;
  y: number;
}
export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
export interface GeometrySelectors {
  nodeSelector: string;
  labelSelector: string;
  shapeSelector: string;
  edgeSelector: string;
  idAttribute: string;
  sourceAttribute: string;
  targetAttribute: string;
}
export interface BrowserFixture {
  id: string;
  source: string;
  minNodes?: number;
  minLabels?: number;
  minEdges?: number;
  /** Exact visible label textContent values, including duplicates; child tspan elements concatenate. */
  expectedLabels?: string[];
}
export interface BrowserConfiguration {
  module: string;
  fixtures: BrowserFixture[];
  geometry?: Partial<GeometrySelectors>;
  securityInputs?: string[];
  timeoutMs?: number;
}
export interface BundleConfiguration {
  baseline: string;
  candidate: string;
  diagramModule: string;
  detectorModule: string;
  maxAddedBytes?: number;
}
export interface BrowserManifest {
  schemaVersion: 1;
  diagramId: string;
  browser: BrowserConfiguration;
  bundle?: BundleConfiguration;
}
export interface ShapeSample {
  id: string;
  nodeId: string;
  ancestors: string[];
  polygon: Point[];
  bounds: Bounds;
  fill: string;
  opacity: number;
  approximate: boolean;
  approximationErrorPx?: number;
  /** Opt-in composite nodes use real painted parts; polygon must be empty, never a proxy outline. */
  parts?: PaintedGeometryPart[];
}
export interface PaintedGeometryPart {
  id: string;
  kind: 'fill' | 'stroke';
  points: Point[];
  /** One actual path fill operation. Points is empty; all contours retain implicit closure. */
  region?: {
    fillRule: 'nonzero' | 'evenodd';
    contours: Point[][];
  };
  closed: boolean;
  bounds: Bounds;
  color: string;
  opacity: number;
  /** Screen-space width of a solid round-cap, round-join stroke under a similarity transform. */
  strokeWidthPx?: number;
  approximate: boolean;
  approximationErrorPx: number;
}
export type NonNodeLabelOwner = { kind: 'edge'; id: string } | { kind: 'title'; id: string };
export type LabelContainerSample = Omit<ShapeSample, 'nodeId' | 'ancestors' | 'parts'> & {
  containerId: string;
};
export interface LabelSample {
  id: string;
  // The actual enclosing node remains authoritative, including for legacy samples.
  nodeId: string | null;
  owner?: NonNodeLabelOwner;
  /** A separate visible filled container for an explicitly owned edge/title label. */
  containerId?: string;
  text: string;
  polygon: Point[];
  bounds: Bounds;
  fill: string;
  opacity: number;
  fontSize: number;
  fontWeight: number;
  /** Explicit external label of its enclosing composite node; all collision/viewport checks remain. */
  placement?: 'external';
  /** Measured solid CSS backgrounds, from outermost to innermost, for supported HTML labels. */
  htmlBackgrounds?: { color: string; polygon: Point[]; bounds: Bounds }[];
}
export interface EdgeSample {
  id: string;
  source: string;
  target: string;
  start: Point;
  end: Point;
  /** Actual rendered marker terminal paint; path endpoints remain available above. */
  startMarker?: MarkerEndpointSample;
  endMarker?: MarkerEndpointSample;
}
export interface MarkerEndpointSample {
  markerId: string;
  point: Point;
  /** Actual clipped painted polygons, including stroke caps and joins, in screen pixels. */
  parts: PaintedGeometryPart[];
  bounds: Bounds;
  approximationErrorPx: number;
  orientationDegrees: number;
  markerUnits: 'strokeWidth' | 'userSpaceOnUse';
}
export interface ViewportSample {
  svgId: string;
  polygon: Point[];
  bounds: Bounds;
}
export interface GeometrySample {
  viewBox: { x: number; y: number; width: number; height: number };
  // Required to audit edge/title labels; optional for legacy node-only samples.
  viewport?: ViewportSample;
  nodes: ShapeSample[];
  labelContainers?: LabelContainerSample[];
  labels: LabelSample[];
  edges: EdgeSample[];
  pageBackground: string;
  svgBackground: string;
  unsupported: string[];
}
export const defaultSelectors: GeometrySelectors = {
  nodeSelector: '.node',
  labelSelector: 'text',
  shapeSelector: 'rect, circle, ellipse, polygon, path',
  edgeSelector: 'path[data-source][data-target]',
  idAttribute: 'data-node-id',
  sourceAttribute: 'data-source',
  targetAttribute: 'data-target',
};

export function validateBrowserManifest(input: unknown): BrowserManifest {
  if (!input || typeof input !== 'object') {
    throw new Error('Manifest must be an object.');
  }
  const value = input as Partial<BrowserManifest>;
  if (value.schemaVersion !== 1 || typeof value.diagramId !== 'string' || !value.diagramId) {
    throw new Error('Manifest requires schemaVersion 1 and a nonempty diagramId.');
  }
  const browser = value.browser;
  if (
    !browser ||
    typeof browser.module !== 'string' ||
    !browser.module ||
    !Array.isArray(browser.fixtures) ||
    browser.fixtures.length === 0
  ) {
    throw new Error('browser.module and at least one browser.fixtures item are required.');
  }
  const ids = new Set<string>();
  for (const fixture of browser.fixtures) {
    if (
      !fixture ||
      typeof fixture.id !== 'string' ||
      !/^[\w-]+$/.test(fixture.id) ||
      ids.has(fixture.id) ||
      typeof fixture.source !== 'string' ||
      !fixture.source.trim()
    ) {
      throw new Error('Fixtures require unique safe identifiers and nonempty source strings.');
    }
    ids.add(fixture.id);
    for (const key of ['minNodes', 'minLabels', 'minEdges'] as const) {
      const count = fixture[key];
      if (count !== undefined && (!Number.isSafeInteger(count) || count < 0)) {
        throw new Error(`${key} must be a nonnegative integer.`);
      }
    }
    if (
      fixture.expectedLabels !== undefined &&
      (!Array.isArray(fixture.expectedLabels) ||
        fixture.expectedLabels.some((label) => typeof label !== 'string'))
    ) {
      throw new Error('expectedLabels must be an array of exact label text strings.');
    }
  }
  if (
    browser.timeoutMs !== undefined &&
    (!Number.isSafeInteger(browser.timeoutMs) ||
      browser.timeoutMs < 1 ||
      browser.timeoutMs > 120000)
  ) {
    throw new Error('Browser timeout must be an integer from 1 to 120000 milliseconds.');
  }
  if (
    browser.securityInputs !== undefined &&
    (!Array.isArray(browser.securityInputs) ||
      browser.securityInputs.some((source) => typeof source !== 'string'))
  ) {
    throw new Error('securityInputs must be source strings.');
  }
  for (const [key, selector] of Object.entries(browser.geometry ?? {})) {
    if (!(key in defaultSelectors) || typeof selector !== 'string' || !selector.trim()) {
      throw new Error(`Invalid geometry selector ${key}.`);
    }
  }
  return value as BrowserManifest;
}
