import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Browser, Page } from '@playwright/test';
import type { ViteDevServer } from 'vite';
import { createBrowserServer, launchBrowser, sampleGeometry } from '../scripts/lib/browser-core.js';
import { auditGeometry } from '../scripts/lib/geometry-core.js';

const fixture = {
  id: 'marker-contract',
  source: 'native marker contract',
  minNodes: 2,
  minLabels: 2,
  minEdges: 1,
  expectedLabels: ['S', 'T'],
};
function drawing(
  options: {
    marker?: string;
    paint?: string;
    path?: string;
    edge?: string;
    transform?: string;
  } = {}
) {
  return `<svg id="root" xmlns="http://www.w3.org/2000/svg" width="260" height="240" viewBox="0 0 260 240" style="font:16px Arial;fill:black;background:white">
    <defs><marker id="tip" ${options.marker ?? 'viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"'}>
      ${options.paint ?? '<path d="M0 0 L10 5 L0 10z" fill="black" stroke="none"/>'}
    </marker></defs>
    <g ${options.transform ? `transform="${options.transform}"` : ''}>
      <g class="node" data-node-id="source"><rect x="20" y="35" width="30" height="40" fill="white"/><text x="30" y="60">S</text></g>
      <g class="node" data-node-id="target"><rect x="140" y="35" width="50" height="40" fill="white"/><text x="155" y="60">T</text></g>
      <path id="edge" data-source="source" data-target="target" d="${options.path ?? 'M50 55 L136 55'}" fill="none" stroke="black" ${options.edge ?? 'marker-end="url(#tip)"'}/>
    </g>
  </svg>`;
}

describe('actual rendered marker endpoint contract', () => {
  let server: ViteDevServer;
  let browser: Browser;
  let page: Page;
  beforeAll(async () => {
    server = await createBrowserServer(process.cwd());
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') {
      throw new Error('Missing live server');
    }
    browser = await launchBrowser();
    page = await browser.newPage();
    await page.goto(`http://127.0.0.1:${address.port}/__conductor__/index.html`);
  });
  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });
  async function measure(svg: string) {
    await page.locator('#fixture').evaluate((element, markup) => {
      element.innerHTML = markup;
    }, svg);
    return sampleGeometry(page);
  }
  it('locates a rotated circular terminal analytically without mistaking chord sag for point error', async () => {
    const sample = await measure(
      drawing({
        marker:
          'viewBox="0 0 10 10" refX="11" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="13" style="overflow:visible"',
        paint: '<circle cx="5" cy="5" r="5" fill="none" stroke="black" stroke-width="1"/>',
        path: 'M50 55 L140 55',
      })
    );
    expect(sample.edges[0].endMarker?.point.x).toBeCloseTo(
      148 - 6.6 * Math.cos((13 * Math.PI) / 180) + 6.05,
      6
    );
    expect(sample.edges[0].endMarker?.point.y).toBeCloseTo(
      63 - 6.6 * Math.sin((13 * Math.PI) / 180),
      6
    );
  });
  it('measures the native point tip instead of its correctly shortened centerline', async () => {
    const sample = await measure(drawing());
    expect(sample.edges[0].end.x).toBe(144);
    expect(sample.edges[0].endMarker).toMatchObject({ markerId: 'tip', point: { x: 148, y: 63 } });
    expect(auditGeometry(sample, fixture)).toEqual([]);
  });
  it('measures the actual native point stroke with a continuous zero-gap dash pattern', async () => {
    const sample = await measure(
      drawing({
        paint:
          '<path d="M0 0L10 5L0 10Z" fill="black" stroke="black" stroke-width="1" stroke-dasharray="1,0"/>',
      })
    );
    expect(sample.edges[0].endMarker?.point.x).toBeCloseTo(148, 5);
    expect(auditGeometry(sample, fixture)).toEqual([]);
  });
  it('rejects marker samples whose claimed painted parts have nonfinite opacity', async () => {
    const sample = await measure(drawing());
    sample.edges[0].endMarker!.parts[0].opacity = NaN;
    expect(
      auditGeometry(sample, fixture).some((item) => item.code === 'INVALID_MARKER_ENDPOINT')
    ).toBe(true);
  });
  it('adds marker approximation uncertainty at the unchanged two-pixel boundary', async () => {
    const sample = await measure(drawing({ path: 'M50 55 L134 55' }));
    sample.edges[0].endMarker!.approximationErrorPx = 0.01;
    expect(
      auditGeometry(sample, fixture).some((item) => item.code === 'EDGE_ENDPOINT_UNCERTAIN')
    ).toBe(true);
  });
  it('uses the live CSS d geometry instead of a displaced presentation attribute', async () => {
    const sample = await measure(
      drawing({
        marker:
          'viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto" style="overflow:visible"',
        paint: `<path d="M0 0L10 5L0 10Z" style="d:path('M0 0L14 5L0 10Z')" fill="black" stroke="none"/>`,
        path: 'M50 55 L132.8 55',
      })
    );
    expect(sample.edges[0].endMarker?.point.x).toBeCloseTo(148, 5);
    expect(auditGeometry(sample, fixture)).toEqual([]);
  });
  it('derives changed marker size and reference from actual DOM geometry, without a trim table', async () => {
    const sample = await measure(
      drawing({
        marker:
          'viewBox="0 0 10 10" refX="3" refY="5" markerWidth="10" markerHeight="10" markerUnits="userSpaceOnUse" orient="auto"',
        path: 'M50 55 L133 55',
      })
    );
    expect(sample.edges[0].endMarker?.point).toEqual({ x: 148, y: 63 });
    expect(auditGeometry(sample, fixture)).toEqual([]);
  });
  it('measures the actual native start triangle', async () => {
    const sample = await measure(
      drawing({
        marker:
          'viewBox="0 0 10 10" refX="4.5" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"',
        paint: '<path d="M0 5 L10 10 L10 0z" fill="black" stroke="none"/>',
        path: 'M53.6 55 L140 55',
        edge: 'marker-start="url(#tip)"',
      })
    );
    expect(sample.edges[0].startMarker?.point.x).toBeCloseTo(58, 5);
    expect(auditGeometry(sample, fixture)).toEqual([]);
  });
  it('honors auto-start-reverse for one marker shared at both ends', async () => {
    const sample = await measure(
      drawing({
        marker:
          'viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto-start-reverse"',
        path: 'M54 55 L136 55',
        edge: 'marker-start="url(#tip)" marker-end="url(#tip)"',
      })
    );
    expect(sample.edges[0].startMarker?.point.x).toBeCloseTo(58, 5);
    expect(sample.edges[0].endMarker?.point.x).toBeCloseTo(148, 5);
    expect(auditGeometry(sample, fixture)).toEqual([]);
  });
  it('applies markerUnits strokeWidth using the actual edge style', async () => {
    const sample = await measure(
      drawing({
        marker:
          'viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" markerUnits="strokeWidth" orient="auto"',
        path: 'M50 55 L132 55',
        edge: 'stroke-width="2" marker-end="url(#tip)"',
      })
    );
    expect(sample.edges[0].endMarker?.point.x).toBeCloseTo(148, 5);
    expect(auditGeometry(sample, fixture)).toEqual([]);
  });
  it.each(['xMaxYMin meet', 'xMinYMax slice', 'none'])(
    'applies a nonzero viewBox, ref and %s alignment',
    async (alignment) => {
      const scale = alignment === 'xMaxYMin meet' ? 0.8 : 1.6;
      const sample = await measure(
        drawing({
          marker: `viewBox="20 30 10 10" refX="25" refY="35" markerWidth="16" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto" preserveAspectRatio="${alignment}"`,
          paint: '<path d="M20 30 L30 35 L20 40z" fill="black" stroke="none"/>',
          path: `M50 55 L${140 - 5 * scale} 55`,
        })
      );
      expect(sample.edges[0].endMarker?.point.x).toBeCloseTo(148, 5);
      expect(auditGeometry(sample, fixture)).toEqual([]);
    }
  );
  it('transforms the measured tip through the actual edge CTM', async () => {
    const sample = await measure(drawing({ transform: 'translate(220 0) rotate(90)' }));
    expect(sample.edges[0].endMarker?.point.x).toBeCloseTo(173, 5);
    expect(sample.edges[0].endMarker?.point.y).toBeCloseTo(148, 5);
    expect(auditGeometry(sample, fixture)).toEqual([]);
  });
  it('uses the exact final cubic tangent for auto orientation', async () => {
    const sample = await measure(drawing({ path: 'M50 55 C70 80 120 55 136 55' }));
    expect(sample.edges[0].endMarker?.point).toEqual({ x: 148, y: 63 });
    expect(auditGeometry(sample, fixture)).toEqual([]);
  });
  it('honors a fixed numeric marker orientation', async () => {
    const sample = await measure(
      drawing({
        marker:
          'viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="180"',
        paint: '<path d="M0 5 L10 0 L10 10z" fill="black" stroke="none"/>',
      })
    );
    expect(sample.edges[0].endMarker?.point.x).toBeCloseTo(148, 5);
    expect(auditGeometry(sample, fixture)).toEqual([]);
  });
  it('clips marker paint to the actual default marker viewport', async () => {
    const sample = await measure(
      drawing({ paint: '<path d="M0 0 L12 5 L0 10z" fill="black" stroke="none"/>' })
    );
    expect(sample.edges[0].endMarker?.point.x).toBeCloseTo(148, 5);
    expect(auditGeometry(sample, fixture)).toEqual([]);
  });
  it('uses unclipped paint when marker overflow is explicitly visible', async () => {
    const sample = await measure(
      drawing({
        marker:
          'viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto" style="overflow:visible"',
        paint: '<path d="M0 0 L12 5 L0 10z" fill="black" stroke="none"/>',
        path: 'M50 55 L134.4 55',
      })
    );
    expect(sample.edges[0].endMarker?.point.x).toBeCloseTo(148, 5);
  });
  it('measures a native extension including its actual miter stroke and viewport clipping', async () => {
    const sample = await measure(
      drawing({
        marker:
          'refX="1" refY="7" markerWidth="20" markerHeight="28" markerUnits="userSpaceOnUse" orient="auto"',
        paint: '<path d="M1 1 V13 L18 7Z" fill="white" stroke="black" stroke-width="1.5"/>',
        path: 'M50 55 L122.75 55',
      })
    );
    expect(sample.edges[0].endMarker?.point.x).toBeCloseTo(149.75, 5);
    expect(auditGeometry(sample, fixture)).toEqual([]);
  });
  it('measures native circle marker paint including viewport-clipped stroke', async () => {
    const sample = await measure(
      drawing({
        marker:
          'viewBox="0 0 10 10" refX="11" refY="5" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto"',
        paint: '<circle cx="5" cy="5" r="5" fill="none" stroke="black" stroke-width="1"/>',
        path: 'M50 55 L140 55',
      })
    );
    expect(sample.edges[0].endMarker?.point.x).toBeCloseTo(146.9, 3);
    expect(auditGeometry(sample, fixture)).toEqual([]);
  });
  it('measures a native cross with relative line commands', async () => {
    const sample = await measure(
      drawing({
        marker:
          'viewBox="0 0 11 11" refX="12" refY="5.2" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto"',
        paint: '<path d="M1 1 l9 9 M10 1 l-9 9" fill="none" stroke="black" stroke-width="2"/>',
        path: 'M50 55 L140 55',
      })
    );
    expect(sample.edges[0].endMarker?.point.x).toBeCloseTo(146 + Math.SQRT1_2, 4);
    expect(auditGeometry(sample, fixture)).toEqual([]);
  });
  it.each([
    {
      seed: 1,
      width: 547.4095458984375,
      maxWidth: 547.41,
      path: 'M109.62129363283249 68.61062576202677 C127.6066083741458 68.6371563765922 145.94756400367322 69.10577504669813 168.18337587537243 68.67584761707113',
    },
    {
      seed: 20261118,
      width: 556.3924560546875,
      maxWidth: 556.392,
      path: 'M109.83489849069821 68.9126842910424 C124.8650730650009 68.64740868476603 139.56484354842223 68.52833292750094 168.01009019371122 68.527936267294',
    },
  ])('accounts for native cross-corner witness precision from seed $seed', async (captured) => {
    // Retain the captured terminal cubic and viewport scale: both exposed a
    // native stroke hit-test miss at one exact analytic butt-cap corner.
    const sample = await measure(
      drawing({
        marker:
          'viewBox="0 0 11 11" refX="12" refY="5.2" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto"',
        paint:
          '<path d="M1 1 l9 9 M10 1 l-9 9" fill="none" stroke="black" stroke-width="2" stroke-dasharray="1,0"/>',
        path: captured.path,
      })
        .replace(
          'width="260" height="240" viewBox="0 0 260 240"',
          `width="100%" viewBox="-8 -8 ${captured.width} 161"`
        )
        .replace('font:16px Arial', `max-width:${captured.maxWidth}px;font:16px Arial`)
    );
    expect(sample.unsupported).toEqual([]);
    const marker = sample.edges[0].endMarker;
    expect(marker).toBeDefined();
    const witness = await page.evaluate((terminal) => {
      const edge = document.querySelector<SVGPathElement>('#edge')!;
      const paint = document.querySelector<SVGPathElement>('#tip path')!;
      const values = getComputedStyle(edge)
        .getPropertyValue('d')
        .match(/[-+]?(?:\d*\.?\d+)(?:e[-+]?\d+)?/gi)!
        .map(Number);
      const [x, y] = values.slice(-2);
      const [cx, cy] = values.slice(-4, -2);
      const angle = Math.atan2(y - cy, x - cx);
      const matrix = edge.getScreenCTM()!;
      const transform = new DOMMatrix([
        matrix.a,
        matrix.b,
        matrix.c,
        matrix.d,
        matrix.e,
        matrix.f,
      ]).multiply(
        new DOMMatrix([
          Math.cos(angle),
          Math.sin(angle),
          -Math.sin(angle),
          Math.cos(angle),
          x,
          y,
        ]).translate(-12, -5.2)
      );
      const point = new DOMPoint(terminal.x, terminal.y).matrixTransform(transform.inverse());
      const ideal = new DOMPoint(10 + Math.SQRT1_2, 1 + Math.SQRT1_2).matrixTransform(transform);
      return {
        nativePainted: paint.isPointInStroke(point),
        displacement: Math.hypot(terminal.x - ideal.x, terminal.y - ideal.y),
      };
    }, marker!.point);
    expect(witness.nativePainted).toBe(true);
    expect(witness.displacement).toBeGreaterThan(0);
    expect(marker!.approximationErrorPx).toBeGreaterThanOrEqual(witness.displacement - 1e-12);
    expect(marker!.approximationErrorPx).toBeLessThanOrEqual(0.1);
    expect(marker!.parts).toHaveLength(2);
    expect(
      marker!.parts.every((part) => !part.approximate && part.approximationErrorPx === 0)
    ).toBe(true);
  });
  it('rejects native cross-corner witnesses outside the existing screen-space error budget', async () => {
    const sample = await measure(
      drawing({
        marker:
          'viewBox="0 0 11 11" refX="12" refY="5.2" markerWidth="11" markerHeight="11" markerUnits="userSpaceOnUse" orient="auto"',
        paint:
          '<path d="M1 1 l9 9 M10 1 l-9 9" fill="none" stroke="black" stroke-width="2" stroke-dasharray="1,0"/>',
        path: 'M50 55 L140 55',
        transform: 'scale(100000)',
      })
    );
    expect(sample.edges[0].endMarker).toBeUndefined();
    expect(sample.unsupported.some((message) => /terminal.*(?:paint|envelope)/.test(message))).toBe(
      true
    );
  });
  it.each([
    { gap: 2, fail: false },
    { gap: 2.001, fail: true },
  ])('keeps the actual-tip two-pixel boundary at $gap', async ({ gap, fail }) => {
    const sample = await measure(drawing({ path: `M50 55 L${136 - gap} 55` }));
    expect(auditGeometry(sample, fixture).some((item) => item.code === 'EDGE_ENDPOINT_DRIFT')).toBe(
      fail
    );
  });
  it.each([
    { marker: 'viewBox="0 0 10 10" markerWidth="8" markerHeight="8" style="clip-path:inset(1px)"' },
    { paint: '<path d="M0 0L10 5L0 10Z" fill="url(#unmeasured-gradient)"/>' },
    { paint: '<path d="M0 0L10 5L0 10Z" fill="none" stroke="black" stroke-dasharray="2 4"/>' },
    { paint: '<path d="M0 0C10 0 10 10 0 10Z" fill="black"/>' },
    {
      marker: 'viewBox="4 4 2 2" markerWidth="2" markerHeight="2"',
      paint: '<circle cx="5" cy="5" r="5" fill="none" stroke="black"/>',
    },
    { edge: 'marker-end="url(#missing)"' },
    { edge: 'marker-end="url(https://invalid.example/other.svg#tip)"' },
  ])('rejects unsupported marker paint, clipping or references %#', async (options) => {
    const sample = await measure(drawing(options));
    expect(sample.unsupported.some((message) => /marker/i.test(message))).toBe(true);
  });
});
