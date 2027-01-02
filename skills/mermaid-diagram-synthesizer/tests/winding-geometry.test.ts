import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Browser, Page } from '@playwright/test';
import type { ViteDevServer } from 'vite';
import { createBrowserServer, launchBrowser, sampleGeometry } from '../scripts/lib/browser-core.js';
import type { PaintedGeometryPart, Point } from '../scripts/lib/browser-contracts.js';
import { auditGeometry } from '../scripts/lib/geometry-core.js';
import { auditContrast } from '../scripts/lib/quality-core.js';

const fixture = {
  id: 'winding-region',
  source: 'bounded paint contract',
  minNodes: 1,
  minLabels: 0,
  minEdges: 0,
  expectedLabels: [],
};
const markup = (path: string, extra = '', attributes = '') =>
  `<svg id="root" xmlns="http://www.w3.org/2000/svg" width="600" height="400" viewBox="0 0 600 400" style="background:white;stroke-linecap:round;stroke-linejoin:round"><g data-node-id="region" class="node" data-geometry="composite"><path id="paint" d="${path}" fill="black" ${attributes}/>${extra}</g></svg>`;
const overlapping = 'M 60 60 L 180 60 L 180 200 L 60 200 Z M 120 80 L 240 80 L 240 220 L 120 220 Z';
const ring = 'M 50 50 L 250 50 L 250 250 L 50 250 Z M 100 100 L 100 200 L 200 200 L 200 100 Z';
const circlePath =
  'M 500 200 C 500 282.845 432.845 350 350 350 C 267.155 350 200 282.845 200 200 C 200 117.155 267.155 50 350 50 C 432.845 50 500 117.155 500 200 Z';
const withLabel = (text: string) => ({ ...fixture, minLabels: 1, expectedLabels: [text] });
function region(part: PaintedGeometryPart) {
  return (part as PaintedGeometryPart & { region?: { fillRule: string; contours: Point[][] } })
    .region;
}
function distanceToSegments(point: Point, points: Point[], closed: boolean) {
  let nearest = Infinity;
  for (let i = 0; i < points.length - (closed ? 0 : 1); i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const square = dx * dx + dy * dy;
    const t =
      square === 0
        ? 0
        : Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / square));
    nearest = Math.min(nearest, Math.hypot(point.x - a.x - t * dx, point.y - a.y - t * dy));
  }
  return nearest;
}

describe('actual browser nonzero winding paint', () => {
  let server: ViteDevServer;
  let browser: Browser;
  let page: Page;
  beforeAll(async () => {
    server = await createBrowserServer(process.cwd());
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') {
      throw new Error('Missing live browser server');
    }
    browser = await launchBrowser();
    page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${address.port}/__conductor__/index.html`);
  });
  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });
  async function sample(svg: string) {
    await page.locator('#fixture').evaluate((element, source) => {
      element.innerHTML = source;
    }, svg);
    return sampleGeometry(page);
  }
  async function painted(points: Point[]) {
    return page
      .locator('#paint')
      .evaluate(
        (element, probes) =>
          probes.map((point) =>
            (element as SVGGeometryElement).isPointInFill(new DOMPoint(point.x, point.y))
          ),
        points
      );
  }
  it('keeps overlapping contours as one actual paint operation with every contour', async () => {
    const result = await sample(markup(overlapping));
    const parts = result.nodes[0].parts!;
    expect(result.unsupported).toEqual([]);
    expect(parts).toHaveLength(1);
    expect(region(parts[0])?.fillRule).toBe('nonzero');
    expect(region(parts[0])?.contours).toHaveLength(2);
    expect(parts[0].points).toEqual([]);
    expect(
      await painted([
        { x: 80, y: 100 },
        { x: 150, y: 100 },
        { x: 220, y: 100 },
        { x: 270, y: 100 },
      ])
    ).toEqual([true, true, true, false]);
    expect(auditGeometry(result, fixture)).toEqual([]);
  });
  it('applies actual translucent fill opacity once in the overlap', async () => {
    const result = await sample(
      markup(
        overlapping,
        '<text x="132" y="150" font-size="12" fill="black">Ink</text>',
        'fill-opacity="0.5"'
      )
    );
    expect(auditGeometry(result, withLabel('Ink'))).toEqual([]);
    const contrast = auditContrast(result);
    expect(contrast.diagnostics).toEqual([]);
    expect(contrast.labels).toBe(1);
    expect(contrast.minimumRatio).toBeCloseTo(5.2808228, 5);
  });
  it('preserves a nonzero cancellation hole instead of filling its enclosing outline', async () => {
    const result = await sample(markup(ring));
    expect(result.unsupported).toEqual([]);
    expect(result.nodes[0].parts).toHaveLength(1);
    expect(region(result.nodes[0].parts![0])?.contours).toHaveLength(2);
    expect(
      await painted([
        { x: 75, y: 150 },
        { x: 150, y: 150 },
      ])
    ).toEqual([true, false]);
    expect(auditGeometry(result, fixture)).toEqual([]);
  });
  it('rejects label coverage inside a real hole and measures its actual canvas background', async () => {
    const result = await sample(
      markup(ring, '<text x="120" y="155" font-size="14" fill="white">Hole</text>')
    );
    expect(auditGeometry(result, withLabel('Hole')).some((d) => d.code === 'LABEL_OVERFLOW')).toBe(
      true
    );
    expect(
      auditContrast(result).diagnostics.some(
        (d) => d.code === 'TEXT_CONTRAST' && d.details?.ratio === 1
      )
    ).toBe(true);
  });
  it('does not miss a hole wholly enclosed by a measured label rectangle', async () => {
    const path = 'M 50 50 L 250 50 L 250 250 L 50 250 Z M 135 140 L 135 145 L 140 145 L 140 140 Z';
    const result = await sample(
      markup(path, '<text x="100" y="150" font-size="24" fill="white">Label</text>')
    );
    expect(auditGeometry(result, withLabel('Label')).some((d) => d.code.includes('LABEL_'))).toBe(
      true
    );
    expect(auditContrast(result).diagnostics.some((d) => d.code === 'UNSUPPORTED_CONTRAST')).toBe(
      true
    );
  });
  it('preserves both actual filled lobes of one transverse self crossing', async () => {
    const result = await sample(markup('M 60 60 L 240 240 L 60 240 L 240 60 Z'));
    expect(region(result.nodes[0].parts![0])?.contours).toHaveLength(1);
    expect(
      await painted([
        { x: 150, y: 90 },
        { x: 150, y: 210 },
        { x: 70, y: 150 },
      ])
    ).toEqual([true, true, false]);
    expect(auditGeometry(result, fixture)).toEqual([]);
  });
  it('does not turn an internal overlap seam into an edge attachment boundary', async () => {
    const source = markup(overlapping).replace(
      '</svg>',
      '<g class="node" data-node-id="target"><rect x="350" y="100" width="50" height="50" fill="white"/></g><path data-source="region" data-target="target" d="M 180 140 L 350 125" stroke="black" fill="none"/></svg>'
    );
    const result = await sample(source);
    expect(
      auditGeometry(result, { ...fixture, minNodes: 2, minEdges: 1 }).some(
        (d) => d.code === 'EDGE_ENDPOINT_DRIFT' && d.details?.end === 'source'
      )
    ).toBe(true);
  });
  it.each([
    { separation: 1.9, pass: true },
    { separation: 2.1, pass: false },
  ])(
    'retains the two pixel visible boundary gate at $separation pixels',
    async ({ separation, pass }) => {
      const source = markup(overlapping).replace(
        '</svg>',
        `<g class="node" data-node-id="target"><rect x="350" y="100" width="50" height="50" fill="white"/></g><path data-source="region" data-target="target" d="M ${240 + separation} 140 L 350 125" stroke="black" fill="none"/></svg>`
      );
      const result = await sample(source);
      expect(
        auditGeometry(result, { ...fixture, minNodes: 2, minEdges: 1 }).some(
          (d) => d.code === 'EDGE_ENDPOINT_DRIFT' && d.details?.end === 'source'
        )
      ).toBe(!pass);
    }
  );
  it('measures a real hole boundary without selecting a hidden internal contour seam', async () => {
    const source = markup(ring).replace(
      '</svg>',
      '<g class="node" data-node-id="target"><rect x="135" y="135" width="30" height="30" fill="white"/></g><path data-source="region" data-target="target" d="M 101 150 L 135 150" stroke="black" fill="none"/></svg>'
    );
    const result = await sample(source);
    expect(auditGeometry(result, { ...fixture, minNodes: 2, minEdges: 1 })).toEqual([]);
  });
  it('honors an effective CSS compound path override', async () => {
    const source = markup('M 10 10 L 20 10 L 20 20 Z', '', `style='d:path("${overlapping}")'`);
    const result = await sample(source);
    expect(region(result.nodes[0].parts![0])?.contours).toHaveLength(2);
    expect(result.nodes[0].bounds.minX).toBeCloseTo(68, 5);
    expect(auditGeometry(result, fixture)).toEqual([]);
  });
  it('measures transformed compound fill using the actual affine screen transform', async () => {
    const result = await sample(markup(overlapping, '', 'transform="matrix(1.1 .1 .15 .8 10 5)"'));
    expect(region(result.nodes[0].parts![0])?.contours).toHaveLength(2);
    expect(auditGeometry(result, fixture)).toEqual([]);
  });
  it.each([
    {
      name: 'opposite coincident contours',
      path: 'M 60 60 L 180 60 L 180 180 L 60 180 Z M 60 60 L 60 180 L 180 180 L 180 60 Z',
      attributes: '',
    },
    {
      name: 'partly coincident edges',
      path: 'M 60 60 L 180 60 L 180 180 L 60 180 Z M 100 60 L 220 60 L 220 200 L 100 200 Z',
      attributes: '',
    },
    { name: 'unsupported evenodd rule', path: overlapping, attributes: 'fill-rule="evenodd"' },
  ])('fails closed for $name', async ({ path, attributes }) => {
    const result = await sample(markup(path, '', attributes));
    expect(auditGeometry(result, fixture).some((d) => /UNSUPPORTED|INVALID_/.test(d.code))).toBe(
      true
    );
  });
  it.each([
    { name: 'large actual cubic loop', path: circlePath, attributes: '' },
    {
      name: 'unequal scale and shear',
      path: 'M 30 40 C 30 180 260 180 260 40',
      attributes: 'transform="matrix(1.2 .15 .3 1.3 15 20)"',
    },
    {
      name: 'CSS cubic override',
      path: 'M 0 0 L 1 1',
      attributes: `style='d:path("M 30 40 C 30 180 260 180 260 40")'`,
    },
  ])('bounds $name against independent native path-length probes', async ({ path, attributes }) => {
    const measured = await sample(markup(path, '', attributes));
    expect(measured.unsupported).toEqual([]);
    const part = measured.nodes[0].parts!.find((p) => p.kind === 'fill')!;
    expect(part.points.length).toBeLessThanOrEqual(4096);
    expect(part.points.length).toBeGreaterThan(2);
    expect(part.approximationErrorPx).toBeGreaterThan(0);
    expect(part.approximationErrorPx).toBeLessThanOrEqual(0.1);
    const probes = await page.locator('#paint').evaluate((element) => {
      const shape = element as SVGGeometryElement;
      const length = shape.getTotalLength();
      const matrix = shape.getScreenCTM()!;
      return Array.from({ length: 4093 }, (_, i) => {
        const point = shape.getPointAtLength((i * length) / 4092);
        return {
          x: matrix.a * point.x + matrix.c * point.y + matrix.e,
          y: matrix.b * point.x + matrix.d * point.y + matrix.f,
        };
      });
    });
    expect(
      Math.max(...probes.map((p) => distanceToSegments(p, part.points, true)))
    ).toBeLessThanOrEqual(part.approximationErrorPx);
  });
  it('preserves separate translucent paint operations instead of merging their opacity', async () => {
    const source = markup(
      'M 60 60 L 240 60 L 240 220 L 60 220 Z',
      '<path d="M 100 80 L 230 80 L 230 200 L 100 200 Z" fill="black" fill-opacity="0.5"/><text x="130" y="150" font-size="12" fill="black">Ink</text>',
      'fill-opacity="0.5"'
    );
    const result = await sample(source);
    expect(result.nodes[0].parts!.filter((part) => part.kind === 'fill')).toHaveLength(2);
    const contrast = auditContrast(result);
    expect(contrast.minimumRatio).toBeCloseTo(2.017521, 4);
    expect(contrast.diagnostics.some((d) => d.code === 'TEXT_CONTRAST')).toBe(true);
  });
  it.each([
    {
      name: 'collinear reversing cubic',
      path: 'M 50 150 C 450 150 -250 150 250 150',
      attributes: 'style="fill:none" stroke="black" stroke-width="2"',
    },
    {
      name: 'closed cubic with identical endpoints',
      path: 'M 100 100 C 300 30 300 200 100 100',
      attributes: '',
    },
  ])('retains actual paint for a $name', async ({ path, attributes }) => {
    const result = await sample(markup(path, '', attributes));
    expect(result.unsupported).toEqual([]);
    const part = result.nodes[0].parts![0];
    expect(part.points.length).toBeGreaterThan(2);
    expect(part.approximationErrorPx).toBeLessThanOrEqual(0.1);
    const probes = await page.locator('#paint').evaluate((element) => {
      const shape = element as SVGGeometryElement;
      const length = shape.getTotalLength();
      const matrix = shape.getScreenCTM()!;
      return Array.from({ length: 2053 }, (_, i) => {
        const point = shape.getPointAtLength((i * length) / 2052);
        return {
          x: matrix.a * point.x + matrix.c * point.y + matrix.e,
          y: matrix.b * point.x + matrix.d * point.y + matrix.f,
        };
      });
    });
    expect(
      Math.max(...probes.map((point) => distanceToSegments(point, part.points, part.closed)))
    ).toBeLessThanOrEqual(part.approximationErrorPx);
  });
  it('rejects an approximate boundary whose opposite-side fill witnesses cannot clear the contour envelope', async () => {
    const thinRing =
      'M 60 60 L 180 60 L 180 200 L 60 200 Z M 60.001 60.001 L 60.001 199.999 L 179.999 199.999 L 179.999 60.001 Z';
    const source = markup(thinRing).replace(
      '</svg>',
      '<g class="node" data-node-id="target"><rect x="350" y="100" width="50" height="50" fill="white"/></g><path data-source="region" data-target="target" d="M 180 140 L 350 125" stroke="black" fill="none"/></svg>'
    );
    const result = await sample(source);
    expect(
      auditGeometry(result, { ...fixture, minNodes: 2, minEdges: 1 }).some((d) =>
        d.code.startsWith('EDGE_ENDPOINT')
      )
    ).toBe(true);
  });
  it.each([
    {
      name: 'signed exponent coordinates',
      path: 'M -1.001234567e2 1.00555555e2 C -5.0123456e1 2.512345e1 -2.0987654e1 1.50123456e2 5.01234567e1 1.00555555e2',
      attributes: 'transform="translate(180 30)"',
    },
    {
      name: 'float subnormal coordinates',
      path: 'M 1e-42 -1e-42 C 120 40 120 140 1e-42 -1e-42',
      attributes: 'transform="translate(30 30)"',
    },
  ])('includes computed numeric rounding for $name', async ({ path, attributes }) => {
    const result = await sample(markup(path, '', attributes));
    expect(result.unsupported).toEqual([]);
    const part = result.nodes[0].parts![0];
    const probes = await page.locator('#paint').evaluate((element) => {
      const shape = element as SVGGeometryElement;
      const length = shape.getTotalLength();
      const matrix = shape.getScreenCTM()!;
      return Array.from({ length: 2053 }, (_, i) => {
        const point = shape.getPointAtLength((i * length) / 2052);
        return {
          x: matrix.a * point.x + matrix.c * point.y + matrix.e,
          y: matrix.b * point.x + matrix.d * point.y + matrix.f,
        };
      });
    });
    const contours = region(part)?.contours ?? [part.points];
    expect(contours.reduce((count, contour) => count + contour.length, 0)).toBeGreaterThan(2);
    expect(contours.reduce((count, contour) => count + contour.length, 0)).toBeLessThanOrEqual(
      4096
    );
    expect(
      Math.max(
        ...probes.map((point) =>
          Math.min(...contours.map((contour) => distanceToSegments(point, contour, true)))
        )
      )
    ).toBeLessThanOrEqual(part.approximationErrorPx);
    expect(part.approximationErrorPx).toBeGreaterThan(0);
    expect(part.approximationErrorPx).toBeLessThanOrEqual(0.1);
  });
  it('does not certify a zero-area filled cubic from its nonzero diagonal bounds', async () => {
    const result = await sample(markup('M 60 60 C 100 100 140 140 180 180 L 120 120 Z'));
    expect(
      await painted([
        { x: 100, y: 101 },
        { x: 101, y: 100 },
      ])
    ).toEqual([false, false]);
    expect(
      auditGeometry(result, fixture).some((diagnostic) =>
        /INVALID_|UNSUPPORTED/.test(diagnostic.code)
      )
    ).toBe(true);
  });
  it('fails closed when serialized collinearity hides an actually painted thin fill', async () => {
    const result = await sample(markup('M 60 60 C 100 100.0004 140 140.0004 180 180 L 120 120 Z'));
    expect(await painted([{ x: 120, y: 120.00015 }])).toEqual([true]);
    expect(
      auditGeometry(result, fixture).some((diagnostic) =>
        /INVALID_|UNSUPPORTED/.test(diagnostic.code)
      )
    ).toBe(true);
  });
  it.each([
    {
      name: 'cubic fill',
      path: 'M 100 100 C 100.0002 100 100.0002 100.0002 100 100.0002 Z',
      attributes: 'stroke="none"',
      stroke: false,
    },
    {
      name: 'cubic round stroke',
      path: 'M 100 100 C 100.0002 100 100.0002 100.0002 100 100.0002 Z',
      attributes: 'style="fill:none" stroke="black" stroke-width="2"',
      stroke: true,
    },
    {
      name: 'native-sampled fill',
      path: 'M 100 100 H 100.0002 V 100.0002 H 100 Z',
      attributes: 'stroke="none"',
      stroke: false,
    },
    {
      name: 'native-sampled round stroke',
      path: 'M 100 100 H 100.0002 V 100.0002 H 100 Z',
      attributes: 'style="fill:none" stroke="black" stroke-width="2"',
      stroke: true,
    },
  ])(
    'fails closed when computed serialization collapses actual $name to a point',
    async (entry) => {
      const result = await sample(
        markup(
          entry.path,
          '<rect x="20" y="20" width="40" height="40" fill="black"/>',
          entry.attributes
        )
      );
      const native = await page.locator('#paint').evaluate((element, stroke) => {
        const geometry = element as SVGGeometryElement;
        return {
          length: geometry.getTotalLength(),
          painted: stroke
            ? geometry.isPointInStroke(new DOMPoint(100.5, 100.0001))
            : geometry.isPointInFill(new DOMPoint(100.00005, 100.0001)),
        };
      }, entry.stroke);
      expect(native.length).toBeGreaterThan(0);
      expect(native.painted).toBe(true);
      expect(result.unsupported.some((message) => /collapsed.*paint/i.test(message))).toBe(true);
      expect(
        auditGeometry(result, fixture).some((diagnostic) => diagnostic.code.includes('UNSUPPORTED'))
      ).toBe(true);
    }
  );
  it('fails closed when computed coordinate precision alone exceeds the allowed envelope', async () => {
    await expect(
      sample(
        markup(
          'M 10000000.123456789 100 C 10000050.456789123 200 10000100.987654321 200 10000150.123456789 100',
          '',
          'transform="translate(-10000000 0)"'
        )
      )
    ).rejects.toThrow(/precision.*0.1 pixel/);
  });
  it('keeps the original bounded native route for an unverified browser version', async () => {
    await sample(markup(circlePath));
    const unverified = {
      evaluate: page.evaluate.bind(page),
      context: () => ({
        browser: () => ({
          browserType: () => ({ name: () => 'chromium' }),
          version: () => '158.0.0.0',
        }),
      }),
    } as unknown as Page;
    const result = await sampleGeometry(unverified);
    expect(
      result.unsupported.some((message) => message.includes('0.1 pixel path sampling envelope'))
    ).toBe(true);
  });
  it('retains the 4096 cap and explicit failure for a cubic path that needs more samples', async () => {
    const path =
      'M 50 50 ' +
      Array.from({ length: 130 }, (_, i) =>
        i % 2 ? 'C 50 150 150 150 150 50' : 'C 150 150 50 150 50 50'
      ).join(' ');
    try {
      const result = await sample(
        markup(path, '', 'style="fill:none" stroke="black" stroke-width="2"')
      );
      expect(result.unsupported.some((message) => /4096|capacity|0.1 pixel/.test(message))).toBe(
        true
      );
      expect(
        auditGeometry(result, fixture).some((d) => d.code === 'UNSUPPORTED_SVG_GEOMETRY')
      ).toBe(true);
    } catch (error) {
      expect(String(error)).toMatch(/4096.*0.1 pixel/);
    }
  });
});
