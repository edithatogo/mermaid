import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Browser, Page } from '@playwright/test';
import type { ViteDevServer } from 'vite';
import { createBrowserServer, launchBrowser, sampleGeometry } from '../scripts/lib/browser-core.js';
import type {
  GeometrySample,
  PaintedGeometryPart,
  Point,
} from '../scripts/lib/browser-contracts.js';
import { auditGeometry, bounds } from '../scripts/lib/geometry-core.js';
import { auditContrast } from '../scripts/lib/quality-core.js';

const rectangle = (x: number, y: number, w: number, h: number): Point[] => [
  { x, y },
  { x: x + w, y },
  { x: x + w, y: y + h },
  { x, y: y + h },
];
const fixture = {
  id: 'composite',
  source: 'contract fixture',
  minNodes: 2,
  minLabels: 2,
  minEdges: 1,
  expectedLabels: ['Actor', 'Task'],
};
function compositeSample(): GeometrySample {
  const head = rectangle(40, 15, 20, 20);
  const target = rectangle(140, 35, 50, 40);
  const viewport = rectangle(0, 0, 220, 130);
  const parts: PaintedGeometryPart[] = [
    {
      id: 'head',
      kind: 'fill',
      points: head,
      closed: true,
      bounds: bounds(head),
      color: 'rgb(255,255,255)',
      opacity: 1,
      approximate: false,
      approximationErrorPx: 0,
    },
    {
      id: 'body',
      kind: 'stroke',
      points: [
        { x: 50, y: 35 },
        { x: 50, y: 80 },
      ],
      closed: false,
      bounds: { minX: 49, minY: 34, maxX: 51, maxY: 81 },
      color: 'rgb(0,0,0)',
      opacity: 1,
      strokeWidthPx: 2,
      approximate: false,
      approximationErrorPx: 0,
    },
  ];
  return {
    viewBox: { x: 0, y: 0, width: 220, height: 130 },
    viewport: { svgId: 'root', polygon: viewport, bounds: bounds(viewport) },
    nodes: [
      {
        id: 'actor',
        nodeId: 'actor',
        ancestors: [],
        polygon: [],
        bounds: { minX: 40, minY: 15, maxX: 60, maxY: 81 },
        fill: 'none',
        opacity: 1,
        approximate: false,
        parts,
      },
      {
        id: 'task',
        nodeId: 'task',
        ancestors: [],
        polygon: target,
        bounds: bounds(target),
        fill: 'rgb(255,255,255)',
        opacity: 1,
        approximate: false,
      },
    ],
    labels: [
      {
        id: 'actor-label',
        nodeId: 'actor',
        placement: 'external',
        text: 'Actor',
        polygon: rectangle(32, 92, 36, 12),
        bounds: bounds(rectangle(32, 92, 36, 12)),
        fill: 'rgb(0,0,0)',
        opacity: 1,
        fontSize: 16,
        fontWeight: 400,
      },
      {
        id: 'task-label',
        nodeId: 'task',
        text: 'Task',
        polygon: rectangle(150, 45, 28, 12),
        bounds: bounds(rectangle(150, 45, 28, 12)),
        fill: 'rgb(0,0,0)',
        opacity: 1,
        fontSize: 16,
        fontWeight: 400,
      },
    ],
    edges: [
      {
        id: 'association',
        source: 'actor',
        target: 'task',
        start: { x: 51, y: 55 },
        end: { x: 140, y: 55 },
      },
    ],
    pageBackground: 'rgb(255,255,255)',
    svgBackground: 'rgba(0,0,0,0)',
    unsupported: [],
  };
}

describe('painted composite geometry contract', () => {
  it('accepts a measured actor glyph, external label and attachment to its real stroke', () => {
    expect(auditGeometry(compositeSample(), fixture)).toEqual([]);
  });
  it('rejects attachment to the old invisible layout rectangle', () => {
    const sample = compositeSample();
    sample.edges[0].start = { x: 80, y: 55 };
    expect(auditGeometry(sample, fixture).some((d) => d.code === 'EDGE_ENDPOINT_DRIFT')).toBe(true);
  });
  it('does not permit a fabricated enclosing polygon for a composite', () => {
    const sample = compositeSample();
    sample.nodes[0].polygon = rectangle(20, 5, 60, 110);
    expect(
      auditGeometry(sample, fixture).some((d) => d.code === 'INVALID_COMPOSITE_GEOMETRY')
    ).toBe(true);
  });
  it('retains all external-label versus painted-glyph collision checks', () => {
    const sample = compositeSample();
    sample.labels[0].polygon = rectangle(45, 50, 20, 12);
    sample.labels[0].bounds = bounds(sample.labels[0].polygon);
    expect(auditGeometry(sample, fixture).some((d) => d.code === 'LABEL_NODE_OVERLAP')).toBe(true);
  });
  it('retains external label viewport containment', () => {
    const sample = compositeSample();
    sample.labels[0].polygon = rectangle(-1, 92, 36, 12);
    sample.labels[0].bounds = bounds(sample.labels[0].polygon);
    expect(auditGeometry(sample, fixture).some((d) => d.code === 'LABEL_VIEWPORT_OVERFLOW')).toBe(
      true
    );
  });
  it('cannot use external placement to bypass an ordinary filled node', () => {
    const sample = compositeSample();
    sample.labels[1].placement = 'external';
    expect(auditGeometry(sample, fixture).some((d) => d.code === 'INVALID_EXTERNAL_LABEL')).toBe(
      true
    );
  });
  it('rejects invisible parts and unbounded curve approximation', () => {
    const sample = compositeSample();
    sample.nodes[0].parts![0].opacity = 0;
    sample.nodes[0].parts![1].approximate = true;
    sample.nodes[0].parts![1].approximationErrorPx = Number.NaN;
    expect(
      auditGeometry(sample, fixture).some((d) => d.code === 'INVALID_COMPOSITE_GEOMETRY')
    ).toBe(true);
  });
  it('rejects undersized aggregate bounds that could hide a painted collision', () => {
    const sample = compositeSample();
    sample.nodes[0].bounds.maxY = 30;
    expect(
      auditGeometry(sample, fixture).some((d) => d.code === 'INVALID_COMPOSITE_GEOMETRY')
    ).toBe(true);
  });
  it('rejects part bounds that do not cover the actual painted stroke width', () => {
    const sample = compositeSample();
    sample.nodes[0].parts![1].bounds.minX = 50;
    expect(
      auditGeometry(sample, fixture).some((d) => d.code === 'INVALID_COMPOSITE_GEOMETRY')
    ).toBe(true);
  });
  it('uses only actual fully containing painted fills for text contrast', () => {
    const sample = compositeSample();
    const label = sample.labels[0];
    delete label.placement;
    label.polygon = rectangle(44, 19, 12, 10);
    label.bounds = bounds(label.polygon);
    label.fill = 'rgb(255,255,255)';
    sample.nodes[0].parts![0].color = 'rgb(0,0,0)';
    expect(auditContrast(sample).diagnostics).toEqual([]);
  });
  it('does not invent an actor background below its actual painted head', () => {
    const sample = compositeSample();
    sample.svgBackground = 'rgb(0,0,0)';
    sample.labels[0].fill = 'rgb(255,255,255)';
    expect(auditContrast(sample).diagnostics).toEqual([]);
  });
  it('audits the painted HTML background beyond the visible text bounds', () => {
    const sample = compositeSample();
    const polygon = rectangle(30, 60, 40, 48);
    sample.labels[0].htmlBackgrounds = [
      { color: 'rgb(255,255,255)', polygon, bounds: bounds(polygon) },
    ];
    expect(auditGeometry(sample, fixture).some((d) => d.code === 'LABEL_NODE_OVERLAP')).toBe(true);
  });
  it('rejects a second glyph stroke crossing an internal composite label', () => {
    const sample = compositeSample();
    const label = sample.labels[0];
    delete label.placement;
    label.polygon = rectangle(44, 19, 12, 10);
    label.bounds = bounds(label.polygon);
    sample.nodes[0].parts!.push({
      id: 'crossing-stroke',
      kind: 'stroke',
      closed: false,
      points: [
        { x: 40, y: 25 },
        { x: 60, y: 25 },
      ],
      bounds: { minX: 39, minY: 24, maxX: 61, maxY: 26 },
      color: 'rgb(0,0,0)',
      opacity: 1,
      strokeWidthPx: 2,
      approximate: false,
      approximationErrorPx: 0,
    });
    sample.nodes[0].bounds.minX = 39;
    sample.nodes[0].bounds.maxX = 61;
    expect(auditGeometry(sample, fixture).some((d) => d.code === 'LABEL_NODE_OVERLAP')).toBe(true);
  });
  it.each([
    { offset: 3, failure: false },
    { offset: 3.001, failure: true },
  ])('retains the exact two-pixel painted-stroke threshold: $offset', ({ offset, failure }) => {
    const sample = compositeSample();
    sample.edges[0].start.x = 50 + offset;
    expect(auditGeometry(sample, fixture).some((d) => d.code === 'EDGE_ENDPOINT_DRIFT')).toBe(
      failure
    );
  });
  it('allows a sibling in unpainted space inside the aggregate actor bounds', () => {
    const sample = compositeSample();
    sample.nodes[1].polygon = rectangle(55, 50, 10, 10);
    sample.nodes[1].bounds = bounds(sample.nodes[1].polygon);
    expect(auditGeometry(sample, fixture).some((d) => d.code === 'NODE_OVERLAP')).toBe(false);
  });
});

const actorSvg = (
  label = '<text data-label-placement="external" x="50" y="108" text-anchor="middle">Actor</text>'
) => `
<svg id="root" xmlns="http://www.w3.org/2000/svg" width="240" height="140" viewBox="0 0 240 140" style="background:white;font:16px Arial;fill:black">
  <g class="node" data-node-id="actor" data-geometry="composite">
    <rect x="20" y="5" width="60" height="115" opacity="0"/>
    <path d="M 50 35 C 63 35 63 15 50 15 C 37 15 37 35 50 35 Z M 50 35 L 50 65 M 33 44 H 67 M 50 65 L 35 85 M 50 65 L 65 85" fill="white" stroke="black" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    ${label}
  </g>
  <g class="node" data-node-id="task"><rect x="150" y="35" width="70" height="45" fill="white" stroke="black"/><text x="168" y="62">Task</text></g>
  <path id="association" data-source="actor" data-target="task" d="M 51 55 L 150 55" fill="none" stroke="black"/>
</svg>`;

const rectangleSvg = (body: string, edges = '') => `
<svg id="root" xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000" style="background:white;stroke-linecap:round;stroke-linejoin:round">
  <g class="node" data-node-id="boundary" data-geometry="composite">${body}</g>
  ${edges}
</svg>`;
const rectangleFixture = {
  id: 'rectangle-contract',
  source: 'bounded primitive contract',
  minNodes: 1,
  minLabels: 0,
  minEdges: 0,
  expectedLabels: [],
};

interface EllipseParameters {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
}
interface AffineMatrix {
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
}
interface EllipseCase extends EllipseParameters {
  name: string;
  markup: string;
}
const ellipseCases: EllipseCase[] = [
  {
    name: 'large circle',
    cx: 400,
    cy: 300,
    rx: 150,
    ry: 150,
    markup: '<circle cx="400" cy="300" r="150" fill="white"/>',
  },
  {
    name: 'large ellipse',
    cx: 400,
    cy: 300,
    rx: 260,
    ry: 70,
    markup: '<ellipse cx="400" cy="300" rx="260" ry="70" fill="white"/>',
  },
  {
    name: 'CSS circle percentages',
    cx: 400,
    cy: 300,
    rx: 100,
    ry: 100,
    markup: '<circle cx="20" cy="30" r="4" style="cx:40%;cy:30%;r:10%" fill="white"/>',
  },
  {
    name: 'CSS ellipse radii',
    cx: 350,
    cy: 280,
    rx: 180,
    ry: 65,
    markup:
      '<ellipse cx="20" cy="30" rx="4" ry="5" style="cx:350px;cy:280px;rx:180px;ry:65px" fill="white"/>',
  },
  {
    name: 'ellipse with unequal scales and shear',
    cx: 100,
    cy: 90,
    rx: 80,
    ry: 35,
    markup:
      '<ellipse cx="100" cy="90" rx="80" ry="35" transform="matrix(2 .75 .5 1.5 200 120)" fill="white"/>',
  },
];

// Independent dense point-to-segment oracle: no sampler count or error formula
// is used. Probe a prime number of angles against every actual reported segment.
function maxEllipseChordDistance(
  outline: Point[],
  expected: EllipseParameters,
  matrix: AffineMatrix
): number {
  let maximum = 0;
  for (const index of Array.from({ length: 4093 }, (_, index) => index)) {
    const angle = (2 * Math.PI * index) / 4093;
    const local = {
      x: expected.cx + expected.rx * Math.cos(angle),
      y: expected.cy + expected.ry * Math.sin(angle),
    };
    const point = {
      x: matrix.a * local.x + matrix.c * local.y + matrix.e,
      y: matrix.b * local.x + matrix.d * local.y + matrix.f,
    };
    const distance = outline.reduce((nearest, start, at) => {
      const end = outline[(at + 1) % outline.length];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const fraction = Math.max(
        0,
        Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy))
      );
      return Math.min(
        nearest,
        Math.hypot(point.x - start.x - fraction * dx, point.y - start.y - fraction * dy)
      );
    }, Number.POSITIVE_INFINITY);
    maximum = Math.max(maximum, distance);
  }
  return maximum;
}

describe('native browser composite sampling', () => {
  let server: ViteDevServer;
  let browser: Browser;
  let page: Page;
  beforeAll(async () => {
    server = await createBrowserServer(process.cwd());
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') {
      throw new Error('Missing live server address');
    }
    browser = await launchBrowser();
    page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${address.port}/__conductor__/index.html`);
  });
  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });
  async function sample(svg: string, labelSelector = 'text') {
    await page.locator('#fixture').evaluate((element, markup) => {
      element.innerHTML = markup;
    }, svg);
    return sampleGeometry(page, { labelSelector });
  }
  async function liveEllipse() {
    return page.locator('.node circle,.node ellipse').evaluate((element) => {
      const shape = element as SVGGraphicsElement;
      const box = shape.getBBox();
      const matrix = shape.getScreenCTM();
      if (!matrix) {
        throw new Error('Missing actual ellipse transform.');
      }
      return {
        box: { x: box.x, y: box.y, width: box.width, height: box.height },
        matrix: { a: matrix.a, b: matrix.b, c: matrix.c, d: matrix.d, e: matrix.e, f: matrix.f },
      };
    });
  }
  it.each(['', ' M 200 100 C 205 100 205 110 210 110'])(
    'retains a proven native round point stroke beside compound paint: %s',
    async (suffix) => {
      const measured = await sample(
        rectangleSvg(
          '<rect x="20" y="20" width="40" height="40" fill="black"/>' +
            `<path id="point-paint" d="M 100 100 C 100 100 100 100 100 100${suffix}" fill="none" stroke="black" stroke-width="2"/>`
        )
      );
      const native = await page.locator('#point-paint').evaluate((element) => {
        const geometry = element as SVGGeometryElement;
        return {
          length: geometry.getTotalLength(),
          inside: geometry.isPointInStroke(new DOMPoint(100.8, 100)),
          outside: geometry.isPointInStroke(new DOMPoint(101.2, 100)),
        };
      });
      expect(native.inside).toBe(true);
      expect(native.outside).toBe(false);
      if (!suffix.includes('M')) {
        expect(native.length).toBe(0);
      }
      const pointPaint = measured.nodes[0].parts!.find(
        (part) =>
          part.kind === 'stroke' &&
          part.points.length === 2 &&
          part.points[0].x === part.points[1].x &&
          part.points[0].y === part.points[1].y
      );
      expect(pointPaint).toBeDefined();
      expect(pointPaint!.strokeWidthPx).toBe(2);
      expect(pointPaint!.bounds).toEqual({ minX: 107, minY: 107, maxX: 109, maxY: 109 });
      expect(measured.unsupported).toEqual([]);
      expect(auditGeometry(measured, rectangleFixture)).toEqual([]);
    }
  );
  it.each([
    {
      name: 'inline',
      style: 'style="d:path(\'M100 100 C100.0002 100 100.0002 100.0002 100 100.0002\')"',
      rules: '',
    },
    {
      name: 'stylesheet',
      style: '',
      rules:
        '<style>#point-paint { d:path("M100 100 C100.0002 100 100.0002 100.0002 100 100.0002") }</style>',
    },
    {
      name: 'nested rule',
      style: '',
      rules:
        '<style>@media (min-width:0px) { #point-paint { d:path("M100 100 C100.0002 100 100.0002 100.0002 100 100.0002") } }</style>',
    },
  ])('does not certify point attribute paint over a real $name CSS curve', async (entry) => {
    const measured = await sample(
      rectangleSvg(
        entry.rules +
          '<rect x="20" y="20" width="40" height="40" fill="black"/>' +
          `<path id="point-paint" d="M 100 100 C 100 100 100 100 100 100" fill="none" stroke="black" stroke-width="2" ${entry.style}/>`
      )
    );
    expect(
      await page
        .locator('#point-paint')
        .evaluate((element) => (element as SVGGeometryElement).getTotalLength())
    ).toBeGreaterThan(0);
    expect(measured.unsupported.some((message) => /collapsed.*paint/i.test(message))).toBe(true);
  });
  it('does not certify a point while an SVG animation can change its attribute geometry', async () => {
    const measured = await sample(
      rectangleSvg(
        '<rect x="20" y="20" width="40" height="40" fill="black"/>' +
          '<path id="point-paint" d="M 100 100 C 100 100 100 100 100 100" fill="none" stroke="black" stroke-width="2"><set attributeName="d" to="M 100 100 C 100 100 100 100 100 100" begin="100s"/></path>'
      )
    );
    expect(measured.unsupported.some((message) => /collapsed.*paint/i.test(message))).toBe(true);
  });
  it('does not certify a point from an adopted CSS geometry declaration', async () => {
    await sample(
      rectangleSvg(
        '<rect x="20" y="20" width="40" height="40" fill="black"/><path id="point-paint" d="M 100 100 C 100 100 100 100 100 100" fill="none" stroke="black" stroke-width="2"/>'
      )
    );
    await page.evaluate(() => {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(
        '#point-paint { d:path("M100 100 C100.0002 100 100.0002 100.0002 100 100.0002") }'
      );
      document.adoptedStyleSheets = [sheet];
    });
    try {
      const measured = await sampleGeometry(page);
      expect(
        await page
          .locator('#point-paint')
          .evaluate((element) => (element as SVGGeometryElement).getTotalLength())
      ).toBeGreaterThan(0);
      expect(measured.unsupported.some((message) => /collapsed.*paint/i.test(message))).toBe(true);
    } finally {
      await page.evaluate(() => {
        document.adoptedStyleSheets = [];
      });
    }
  });
  it.each(ellipseCases)(
    'bounds $name with actual browser geometry and an independent chord oracle',
    async (entry) => {
      const measured = await sample(rectangleSvg(entry.markup));
      const live = await liveEllipse();
      expect(live.box).toEqual({
        x: entry.cx - entry.rx,
        y: entry.cy - entry.ry,
        width: 2 * entry.rx,
        height: 2 * entry.ry,
      });
      expect(measured.unsupported).toEqual([]);
      expect(measured.nodes[0].parts).toHaveLength(1);
      const part = measured.nodes[0].parts![0];
      expect(part.closed).toBe(true);
      expect(part.approximate).toBe(true);
      expect(part.points.length).toBeGreaterThanOrEqual(32);
      expect(part.points.length).toBeLessThanOrEqual(4096);
      expect(part.approximationErrorPx).toBeGreaterThan(0);
      expect(part.approximationErrorPx).toBeLessThanOrEqual(0.1);
      const observedError = maxEllipseChordDistance(part.points, entry, live.matrix);
      expect(observedError).toBeGreaterThan(0);
      expect(observedError).toBeLessThanOrEqual(part.approximationErrorPx);
      expect(auditGeometry(measured, rectangleFixture)).toEqual([]);
    }
  );
  it('bounds a rotated ellipse stroke with its actual width and opacity', async () => {
    const measured = await sample(
      rectangleSvg(
        '<ellipse cx="120" cy="100" rx="80" ry="25" fill="none" stroke="black" stroke-width="2" stroke-opacity="0.6" transform="translate(250 100) rotate(30) scale(1.5)"/>'
      )
    );
    const part = measured.nodes[0].parts![0];
    expect(part).toMatchObject({ kind: 'stroke', closed: true, opacity: 0.6, approximate: true });
    expect(part.strokeWidthPx).toBeCloseTo(3, 6);
    expect(part.approximationErrorPx).toBeLessThanOrEqual(0.1);
    expect(
      maxEllipseChordDistance(
        part.points,
        { cx: 120, cy: 100, rx: 80, ry: 25 },
        (await liveEllipse()).matrix
      )
    ).toBeLessThanOrEqual(part.approximationErrorPx);
    expect(auditGeometry(measured, rectangleFixture)).toEqual([]);
  });
  it.each(ellipseCases.filter((entry) => entry.name.startsWith('CSS')))(
    'measures $name through the legacy single-outline selector',
    async (entry) => {
      const measured = await sample(
        rectangleSvg(entry.markup).replace(' data-geometry="composite"', '')
      );
      const shape = measured.nodes[0];
      expect(measured.unsupported).toEqual([]);
      expect(shape.parts).toBeUndefined();
      expect(shape.approximationErrorPx).toBeLessThanOrEqual(0.1);
      expect(
        maxEllipseChordDistance(shape.polygon, entry, (await liveEllipse()).matrix)
      ).toBeLessThanOrEqual(shape.approximationErrorPx!);
    }
  );
  it.each([
    '<circle cx="400" cy="300" r="0"/>',
    '<circle cx="400" cy="300" r="100" style="r:0"/>',
    '<ellipse cx="400" cy="300" rx="0" ry="80"/>',
    '<ellipse cx="400" cy="300" rx="80" ry="0"/>',
    '<ellipse cx="400" cy="300" rx="80" ry="70" style="rx:0"/>',
    '<ellipse cx="400" cy="300" rx="80" ry="70" style="ry:0"/>',
  ])('rejects an actually disabled circle or ellipse: %s', async (markup) => {
    await expect(
      sample(rectangleSvg(markup.replace('/>', ' fill="white" stroke="black"/>')))
    ).rejects.toThrow(/actual visible painted geometry/);
  });
  it.each([
    '<circle cx="300" cy="300" r="1000000" fill="white"/>',
    '<ellipse cx="300" cy="300" rx="1000000" ry="500000" fill="white"/>',
  ])('retains the curve cap and reports excessive circle or ellipse error: %s', async (markup) => {
    const measured = await sample(rectangleSvg(markup));
    const part = measured.nodes[0].parts![0];
    expect(part.points).toHaveLength(4096);
    expect(part.approximationErrorPx).toBeGreaterThan(0.1);
    expect(measured.unsupported.some((message) => message.includes('0.1 pixel'))).toBe(true);
  });
  it('supports a large circle just within the unchanged sampling cap', async () => {
    const measured = await sample(
      rectangleSvg('<circle cx="300" cy="300" r="230000" fill="white"/>')
    );
    const part = measured.nodes[0].parts![0];
    expect(part.points.length).toBeGreaterThan(3900);
    expect(part.points.length).toBeLessThanOrEqual(4096);
    expect(part.approximationErrorPx).toBeLessThanOrEqual(0.1);
    expect(measured.unsupported).toEqual([]);
  });
  it('does not admit a circle or ellipse stroke under unequal scaling', async () => {
    const measured = await sample(
      rectangleSvg(
        '<ellipse cx="200" cy="300" rx="180" ry="70" fill="white" stroke="black" transform="scale(2 1)"/>'
      )
    );
    expect(measured.nodes[0].parts![0].approximationErrorPx).toBeLessThanOrEqual(0.1);
    expect(measured.unsupported.some((message) => message.includes('similarity transform'))).toBe(
      true
    );
  });
  it('rejects singular ellipse transforms before measuring any paint', async () => {
    await expect(
      sample(
        rectangleSvg(
          '<ellipse cx="200" cy="300" rx="180" ry="70" fill="white" transform="scale(0)"/>'
        )
      )
    ).rejects.toThrow(/SVG transform/);
  });
  it('measures the actual large cubic path within the unchanged envelope and sample cap', async () => {
    const measured = await sample(
      rectangleSvg(
        '<path d="M 800 500 C 800 665.69 665.69 800 500 800 C 334.31 800 200 665.69 200 500 C 200 334.31 334.31 200 500 200 C 665.69 200 800 334.31 800 500 Z" fill="white"/>'
      )
    );
    const part = measured.nodes[0].parts![0];
    expect(part.points.length).toBeGreaterThan(2);
    expect(part.points.length).toBeLessThanOrEqual(4096);
    expect(part.approximationErrorPx).toBeGreaterThan(0);
    expect(part.approximationErrorPx).toBeLessThanOrEqual(0.1);
    expect(measured.unsupported).toEqual([]);
  });
  it.each([349, 167])(
    'measures a production-sized 208 by %i rectangle exactly without consuming curve capacity',
    async (height) => {
      const measured = await sample(
        rectangleSvg(
          `<rect x="40" y="50" width="208" height="${height}" fill="white" stroke="black" stroke-width="2"/>`
        )
      );
      expect(measured.unsupported).toEqual([]);
      expect(measured.nodes[0].parts).toHaveLength(2);
      for (const part of measured.nodes[0].parts!) {
        expect(part.points).toEqual(rectangle(48, 58, 208, height));
        expect(part.closed).toBe(true);
        expect(part.approximate).toBe(false);
        expect(part.approximationErrorPx).toBe(0);
      }
      expect(measured.nodes[0].parts![1].bounds).toEqual({
        minX: 47,
        minY: 57,
        maxX: 257,
        maxY: 59 + height,
      });
      expect(measured.nodes[0].approximate).toBe(false);
      expect(auditGeometry(measured, rectangleFixture)).toEqual([]);
    }
  );
  it('uses effective CSS rectangle dimensions and the actual affine transform', async () => {
    const measured = await sample(
      rectangleSvg(
        '<rect x="10" y="20" width="12" height="16" fill="white" stroke="none" style="x:40px;y:50px;width:208px;height:349px" transform="matrix(1.2 .25 .3 .8 150 75)"/>'
      )
    );
    const live = await page.locator('.node rect').evaluate((element) => {
      const rect = element as SVGRectElement;
      const box = rect.getBBox();
      const screen = rect.getBoundingClientRect();
      const start = rect.getPointAtLength(0);
      return {
        box: { x: box.x, y: box.y, width: box.width, height: box.height },
        screen: { minX: screen.left, minY: screen.top, maxX: screen.right, maxY: screen.bottom },
        start: { x: start.x, y: start.y },
      };
    });
    expect(live.box).toEqual({ x: 40, y: 50, width: 208, height: 349 });
    expect(live.start).toEqual({ x: 40, y: 50 });
    const part = measured.nodes[0].parts![0];
    expect(part.points).toHaveLength(4);
    const expected = [
      { x: 221, y: 133 },
      { x: 470.6, y: 185 },
      { x: 575.3, y: 464.2 },
      { x: 325.7, y: 412.2 },
    ];
    for (const [index, point] of part.points.entries()) {
      expect(point.x).toBeCloseTo(expected[index].x, 4);
      expect(point.y).toBeCloseTo(expected[index].y, 4);
    }
    for (const coordinate of ['minX', 'minY', 'maxX', 'maxY'] as const) {
      expect(part.bounds[coordinate]).toBeCloseTo(live.screen[coordinate], 4);
    }
    expect(part.approximate).toBe(false);
    expect(part.approximationErrorPx).toBe(0);
    expect(auditGeometry(measured, rectangleFixture)).toEqual([]);
  });
  it('measures a stroke-only rectangle with its actual width, opacity and similarity transform', async () => {
    const measured = await sample(
      rectangleSvg(
        '<rect x="40" y="50" width="208" height="349" fill="none" stroke="black" stroke-width="2" stroke-opacity="0.5" transform="translate(40 60) scale(1.5)"/>'
      )
    );
    expect(measured.nodes[0].parts).toHaveLength(1);
    expect(measured.nodes[0].parts![0]).toMatchObject({
      kind: 'stroke',
      closed: true,
      strokeWidthPx: 3,
      opacity: 0.5,
      approximate: false,
      approximationErrorPx: 0,
      bounds: { minX: 106.5, minY: 141.5, maxX: 421.5, maxY: 668 },
    });
    expect(measured.nodes[0].parts![0].points).toEqual(rectangle(108, 143, 312, 523.5));
    const live = await page.locator('.node rect').evaluate((element) => ({
      inside: (element as SVGRectElement).isPointInStroke(new DOMPoint(39.25, 100)),
      outside: (element as SVGRectElement).isPointInStroke(new DOMPoint(38.9, 100)),
    }));
    expect(live).toEqual({ inside: true, outside: false });
    expect(auditGeometry(measured, rectangleFixture)).toEqual([]);
  });
  it('rejects unequal scaling of a rectangle stroke', async () => {
    const measured = await sample(
      rectangleSvg(
        '<rect x="40" y="50" width="208" height="167" fill="white" stroke="black" transform="scale(2 1)"/>'
      )
    );
    expect(measured.nodes[0].parts![0].points).toHaveLength(4);
    expect(measured.unsupported.some((message) => message.includes('similarity transform'))).toBe(
      true
    );
  });
  it.each(
    [
      { name: 'presentation attribute', width: 'stroke-width="0"', inherited: '' },
      {
        name: 'computed CSS override',
        width: 'stroke-width="4" style="stroke-width:0px"',
        inherited: '',
      },
      { name: 'inherited width', width: '', inherited: 'stroke-width="0"' },
    ].flatMap((entry) =>
      ['translate(0 0)', 'scale(2 1)'].map((transform) => ({ ...entry, transform }))
    )
  )('ignores zero-width stroke paint from $name under $transform', async (entry) => {
    const measured = await sample(
      rectangleSvg(
        `<g ${entry.inherited} transform="${entry.transform}"><rect x="40" y="50" width="208" height="167" fill="white" stroke="black" ${entry.width}/></g>`
      )
    );
    const actual = await page.locator('.node rect').evaluate((element) => ({
      stroke: getComputedStyle(element).stroke,
      strokeWidth: getComputedStyle(element).strokeWidth,
      paintsOutsideBoundary: (element as SVGRectElement).isPointInStroke(new DOMPoint(39.99, 100)),
    }));
    expect(actual).toEqual({
      stroke: 'rgb(0, 0, 0)',
      strokeWidth: '0px',
      paintsOutsideBoundary: false,
    });
    expect(measured.unsupported).toEqual([]);
    expect(measured.nodes[0].parts).toHaveLength(1);
    expect(measured.nodes[0].parts![0].kind).toBe('fill');
    expect(auditGeometry(measured, rectangleFixture)).toEqual([]);
  });
  it('does not manufacture paint for a stroke-only primitive with zero width', async () => {
    await expect(
      sample(
        rectangleSvg(
          '<rect x="40" y="50" width="208" height="167" fill="none" stroke="black" stroke-width="0"/>'
        )
      )
    ).rejects.toThrow(/actual visible painted geometry/);
  });
  it.each([0.125, 0.5])('retains actual positive subpixel stroke width %s', async (width) => {
    const measured = await sample(
      rectangleSvg(
        `<rect x="40" y="50" width="208" height="167" fill="white" stroke="black" stroke-width="${width}"/>`
      )
    );
    expect(measured.unsupported).toEqual([]);
    expect(measured.nodes[0].parts).toHaveLength(2);
    expect(measured.nodes[0].parts![1]).toMatchObject({ kind: 'stroke', strokeWidthPx: width });
  });
  it('rejects unresolved computed stroke width without manufacturing a positive-width part', async () => {
    const measured = await sample(
      rectangleSvg(
        '<rect x="40" y="50" width="208" height="167" fill="white" stroke="black" style="stroke-width:calc(1px + 1%)"/>'
      )
    );
    const actual = await page.locator('.node rect').evaluate((element) => ({
      width: getComputedStyle(element).strokeWidth,
      painted: (element as SVGRectElement).isPointInStroke(new DOMPoint(39.99, 100)),
    }));
    expect(actual.width).toContain('calc(');
    expect(actual.painted).toBe(true);
    expect(measured.unsupported.some((message) => message.includes('stroke requires'))).toBe(true);
    expect(measured.nodes[0].parts).toHaveLength(1);
    expect(measured.nodes[0].parts![0].kind).toBe('fill');
  });
  it('retains real fill beside an unfilled zero-length line with zero stroke width', async () => {
    const measured = await sample(
      rectangleSvg(
        '<rect x="40" y="50" width="208" height="167" fill="white"/><line id="empty-line" x1="100" y1="100" x2="100" y2="100" stroke="black" stroke-width="0"/>'
      )
    );
    const native = await page.locator('#empty-line').evaluate((element) => ({
      filled: (element as SVGLineElement).isPointInFill(new DOMPoint(100, 100)),
      stroked: (element as SVGLineElement).isPointInStroke(new DOMPoint(100.01, 100)),
    }));
    expect(native).toEqual({ filled: false, stroked: false });
    expect(measured.unsupported).toEqual([]);
    expect(measured.nodes[0].parts).toHaveLength(1);
    expect(auditGeometry(measured, rectangleFixture)).toEqual([]);
  });
  it('retains the unsupported marker gate when zero-width stroke still has native marker paint', async () => {
    const measured = await sample(
      rectangleSvg(
        '<rect x="40" y="50" width="208" height="167" fill="white"/><path id="zero-stroke-marker" d="M 300 300 L 340 300" fill="none" stroke="black" stroke-width="0" marker-end="url(#marker-paint)"/>',
        '<defs><marker id="marker-paint" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="0" refY="6" orient="auto"><rect width="12" height="12" fill="black"/></marker></defs>'
      )
    );
    const scroll = await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }));
    try {
      const withMarker = await page.locator('#fixture > svg').screenshot();
      await page.locator('#zero-stroke-marker').evaluate((element) => {
        element.removeAttribute('marker-end');
      });
      const withoutMarker = await page.locator('#fixture > svg').screenshot();
      expect(withMarker.equals(withoutMarker)).toBe(false);
    } finally {
      await page.evaluate(({ x, y }) => window.scrollTo(x, y), scroll);
    }
    expect(measured.unsupported.some((message) => message.includes('Composite marker paint'))).toBe(
      true
    );
  });
  it.each(['rx="12"', 'rx="0" ry="0" style="rx:12px;ry:12px"'])(
    'retains curve measurement for actually rounded rectangles: %s',
    async (rounding) => {
      const measured = await sample(
        rectangleSvg(
          `<rect x="40" y="50" width="80" height="60" fill="white" stroke="black" ${rounding}/>`
        )
      );
      const paintedCorner = await page
        .locator('.node rect')
        .evaluate((element) => (element as SVGRectElement).isPointInFill(new DOMPoint(40.1, 50.1)));
      expect(paintedCorner).toBe(false);
      expect(measured.unsupported).toEqual([]);
      for (const part of measured.nodes[0].parts!) {
        expect(part.points.length).toBeGreaterThan(4);
        expect(part.approximate).toBe(true);
        expect(part.approximationErrorPx).toBeGreaterThan(0);
        expect(part.approximationErrorPx).toBeLessThanOrEqual(0.1);
      }
    }
  );
  it('uses sharp corners when CSS zero radii override rounded presentation attributes', async () => {
    const measured = await sample(
      rectangleSvg(
        '<rect x="40" y="50" width="208" height="349" rx="12" ry="12" style="rx:0;ry:0" fill="white"/>'
      )
    );
    expect(
      await page
        .locator('.node rect')
        .evaluate((element) => (element as SVGRectElement).isPointInFill(new DOMPoint(40.1, 50.1)))
    ).toBe(true);
    expect(measured.nodes[0].parts![0].points).toEqual(rectangle(48, 58, 208, 349));
    expect(measured.nodes[0].parts![0].approximationErrorPx).toBe(0);
    expect(auditGeometry(measured, rectangleFixture)).toEqual([]);
  });
  it('retains the 4096 point cap and 0.1 pixel failure for a large rounded rectangle', async () => {
    const measured = await sample(
      rectangleSvg('<rect x="40" y="50" width="208" height="349" rx="12" fill="white"/>')
    );
    expect(measured.nodes[0].parts![0].points).toHaveLength(4096);
    expect(measured.nodes[0].parts![0].approximate).toBe(true);
    expect(measured.nodes[0].parts![0].approximationErrorPx).toBeGreaterThan(0.1);
    expect(
      measured.unsupported.some((message) => /0.1 pixel path sampling envelope/.test(message))
    ).toBe(true);
  });
  it.each(['width:0px', 'height:0px', 'opacity:0', 'display:none', 'fill:none;stroke:none'])(
    'does not manufacture rectangle paint from a disabled CSS primitive: %s',
    async (style) => {
      await expect(
        sample(
          rectangleSvg(
            `<rect x="40" y="50" width="208" height="349" fill="white" stroke="black" style="${style}"/>`
          )
        )
      ).rejects.toThrow(/actual visible painted geometry/);
    }
  );
  it.each([
    { width: 0, height: 349 },
    { width: 208, height: 0 },
  ])(
    'does not manufacture rectangle paint from zero dimensions: $width by $height',
    async ({ width, height }) => {
      await expect(
        sample(
          rectangleSvg(
            `<rect x="40" y="50" width="${width}" height="${height}" fill="white" stroke="black"/>`
          )
        )
      ).rejects.toThrow(/actual visible painted geometry/);
    }
  );
  it.each([
    { offset: 2, failure: false },
    { offset: 2.001, failure: true },
  ])(
    'retains the exact 2px tolerance at a real rectangle stroke: $offset',
    async ({ offset, failure }) => {
      const measured = await sample(
        rectangleSvg(
          '<rect x="40" y="50" width="208" height="167" fill="white" stroke="black" stroke-width="2"/>',
          `<path id="connection" data-source="boundary" data-target="boundary" d="M ${249 + offset} 100 L 100 218" fill="none" stroke="black"/>`
        )
      );
      const diagnostics = auditGeometry(measured, { ...rectangleFixture, minEdges: 1 });
      if (failure) {
        expect(diagnostics.some((diagnostic) => diagnostic.code === 'EDGE_ENDPOINT_DRIFT')).toBe(
          true
        );
      } else {
        expect(diagnostics).toEqual([]);
      }
    }
  );
  it('AG-01 measures a CSS d override that moves actual composite paint 100 pixels', async () => {
    const control = await sample(actorSvg());
    const shifted =
      'M 150 35 C 163 35 163 15 150 15 C 137 15 137 35 150 35 Z M 150 35 L 150 65 M 133 44 H 167 M 150 65 L 135 85 M 150 65 L 165 85';
    const measured = await sample(
      actorSvg().replace('<path d=', `<path style="d:path('${shifted}')" d=`)
    );
    const actualStart = await page
      .locator('.node path')
      .evaluate((element) => (element as SVGPathElement).getPointAtLength(0).x);
    expect(actualStart).toBe(150);
    expect(measured.nodes[0].bounds.minX - control.nodes[0].bounds.minX).toBeCloseTo(100, 4);
    expect(measured.nodes[0].parts).toHaveLength(6);
    const codes = auditGeometry(measured, fixture).map((diagnostic) => diagnostic.code);
    expect(codes).toContain('EDGE_ENDPOINT_DRIFT');
    expect(codes).toContain('NODE_OVERLAP');
  });
  it('AG-01 does not substitute attribute paint when CSS d suppresses the actual path', async () => {
    await expect(sample(actorSvg().replace('<path d=', '<path style="d:none" d='))).rejects.toThrow(
      /visible painted geometry|effective svg path/i
    );
  });
  it('AG-02 supports ordinary homogeneous nested SVG text spans and complete literal text', async () => {
    const measured = await sample(
      actorSvg(
        '<text data-label-placement="external" x="50" y="108" text-anchor="middle"><tspan class="text-outer-tspan"><tspan class="text-inner-tspan" font-weight="normal">Act</tspan><tspan class="text-inner-tspan" font-weight="normal">or</tspan></tspan></text>'
      )
    );
    expect(measured.labels[0].text).toBe('Actor');
    expect(measured.labels[0].fill).toBe('rgb(0, 0, 0)');
    expect(auditGeometry(measured, fixture)).toEqual([]);
    expect(auditContrast(measured).diagnostics).toEqual([]);
  });
  it.each([
    '<tspan fill="white">Actor</tspan>',
    '<tspan><tspan fill="white">Actor</tspan></tspan>',
  ])(
    'AG-02 measures actual white descendant paint instead of the black parent: %s',
    async (content) => {
      const measured = await sample(
        actorSvg(
          `<text data-label-placement="external" x="50" y="108" text-anchor="middle">${content}</text>`
        )
      );
      expect(measured.labels[0].text).toBe('Actor');
      expect(measured.labels[0].fill).toBe('rgb(255, 255, 255)');
      const contrast = auditContrast(measured);
      expect(contrast.diagnostics.some((diagnostic) => diagnostic.code === 'TEXT_CONTRAST')).toBe(
        true
      );
      expect(contrast.minimumRatio).toBe(1);
    }
  );
  it('AG-02 rejects heterogeneous visible SVG text runs without dropping any text', async () => {
    await expect(
      sample(
        actorSvg(
          '<text data-label-placement="external" x="50" y="108" text-anchor="middle">Act<tspan fill="white">or</tspan></text>'
        )
      )
    ).rejects.toThrow(/heterogeneous svg|svg.*heterogeneous/i);
  });
  it.each([
    'display:none',
    'visibility:hidden',
    'opacity:0',
    'font-size:0',
    'fill-opacity:0',
    'stroke:white;stroke-width:6',
  ])('AG-02 rejects hidden or unsupported descendant paint: %s', async (style) => {
    await expect(
      sample(
        actorSvg(
          `<text data-label-placement="external" x="50" y="108" text-anchor="middle"><tspan>Act</tspan><tspan style="${style}">or</tspan></text>`
        )
      )
    ).rejects.toThrow(/svg label|svg text/i);
  });
  it('AG-02 measures actual small descendant font metrics and retains 4.5:1', async () => {
    const measured = await sample(
      actorSvg(
        '<text data-label-placement="external" x="50" y="108" text-anchor="middle" font-size="32"><tspan font-size="12" fill="#888">Actor</tspan></text>'
      )
    );
    expect(measured.labels[0].fontSize).toBe(12);
    expect(auditContrast(measured).diagnostics).toContainEqual(
      expect.objectContaining({
        code: 'TEXT_CONTRAST',
        details: expect.objectContaining({ required: 4.5 }),
      })
    );
  });
  it('AG-02 retains the 3:1 threshold for homogeneous qualifying large descendant text', async () => {
    const measured = await sample(
      actorSvg(
        '<text data-label-placement="external" x="50" y="125" text-anchor="middle"><tspan font-size="24" fill="#888">Actor</tspan></text>'
      )
    );
    expect(measured.labels[0].fontSize).toBe(24);
    expect(auditGeometry(measured, fixture)).toEqual([]);
    const contrast = auditContrast(measured);
    expect(contrast.minimumRatio).toBeGreaterThan(3);
    expect(contrast.minimumRatio).toBeLessThan(4.5);
    expect(contrast.diagnostics).toEqual([]);
  });
  it('AG-02 measures descendant fill opacity in contrast', async () => {
    const measured = await sample(
      actorSvg(
        '<text data-label-placement="external" x="50" y="108" text-anchor="middle"><tspan fill-opacity="0.5">Actor</tspan></text>'
      )
    );
    expect(measured.labels[0].opacity).toBe(0.5);
    expect(
      auditContrast(measured).diagnostics.some((diagnostic) => diagnostic.code === 'TEXT_CONTRAST')
    ).toBe(true);
  });
  it('AG-02 still rejects visible SVG labels omitted from selection', async () => {
    const measured = await sample(actorSvg(), 'text:not([data-label-placement])');
    expect(
      measured.unsupported.some((message) => message.includes('outside the audited label selector'))
    ).toBe(true);
    expect(
      auditGeometry(measured, fixture).some(
        (diagnostic) => diagnostic.code === 'LABEL_TEXT_MISMATCH'
      )
    ).toBe(true);
  });
  it('measures all subpaths and excludes the genuinely invisible layout rectangle', async () => {
    const measured = await sample(actorSvg());
    expect(measured.nodes[0].parts).toHaveLength(6);
    expect(measured.nodes[0].polygon).toEqual([]);
    expect(measured.nodes[0].bounds.minX).toBeGreaterThan(20);
    expect(auditGeometry(measured, fixture)).toEqual([]);
    expect(auditContrast(measured).diagnostics).toEqual([]);
  });
  it('measures selected plain HTML label text in its actual foreignObject layout', async () => {
    const measured = await sample(
      actorSvg(
        '<foreignObject x="20" y="92" width="60" height="25"><div xmlns="http://www.w3.org/1999/xhtml" data-audit-html-label="" data-label-placement="external" style="font:16px Arial;color:black;text-align:center;white-space:nowrap">Actor</div></foreignObject>'
      ),
      'text,[data-audit-html-label]'
    );
    expect(measured.labels.map((label) => label.text)).toEqual(['Actor', 'Task']);
    expect(auditGeometry(measured, fixture)).toEqual([]);
    expect(auditContrast(measured).diagnostics).toEqual([]);
  });
  it('rejects foreignObject text omitted from the label selector', async () => {
    const measured = await sample(
      actorSvg(
        '<foreignObject x="20" y="92" width="60" height="25"><div xmlns="http://www.w3.org/1999/xhtml">Actor</div></foreignObject>'
      )
    );
    expect(measured.unsupported.some((message) => /foreignObject|HTML/.test(message))).toBe(true);
  });
  it('rejects unsupported dashed glyph paint rather than pretending it is solid', async () => {
    const measured = await sample(
      actorSvg().replace('stroke-width="2"', 'stroke-width="2" stroke-dasharray="2 6"')
    );
    expect(measured.unsupported.some((message) => /dash/i.test(message))).toBe(true);
  });
  it('measures actual solid HTML background paint for contrast and collision', async () => {
    const measured = await sample(
      actorSvg(
        '<foreignObject x="20" y="92" width="60" height="25"><div xmlns="http://www.w3.org/1999/xhtml" data-audit-html-label="" data-label-placement="external" style="font:16px Arial;color:white;background:black;text-align:center;white-space:nowrap">Actor</div></foreignObject>'
      ),
      'text,[data-audit-html-label]'
    );
    expect(measured.labels[0].htmlBackgrounds?.[0]).toMatchObject({
      color: 'rgb(0, 0, 0)',
      bounds: { minX: 28, maxX: 88 },
    });
    expect(auditGeometry(measured, fixture)).toEqual([]);
    expect(auditContrast(measured).diagnostics).toEqual([]);
  });
  it('rejects a relative compound moveto that cannot be independently sampled', async () => {
    await expect(sample(actorSvg().replace('M 50 35 L', 'm 50 35 L'))).rejects.toThrow(/compound/);
  });
  it.each([
    'zoom:0.5',
    '-webkit-text-fill-color:white',
    '-webkit-text-stroke:1px white',
    'text-transform:uppercase',
  ])('rejects unsupported HTML text paint or scale: %s', async (extraStyle) => {
    const measured = await sample(
      actorSvg(
        `<foreignObject x="20" y="92" width="60" height="25"><div xmlns="http://www.w3.org/1999/xhtml" data-audit-html-label="" data-label-placement="external" style="font:16px Arial;color:black;white-space:nowrap;${extraStyle}">Actor</div></foreignObject>`
      ),
      'text,[data-audit-html-label]'
    );
    expect(measured.unsupported.some((message) => message.includes('HTML'))).toBe(true);
  });
});
