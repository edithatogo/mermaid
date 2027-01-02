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

describe('native browser composite sampling', () => {
  let server: ViteDevServer;
  let browser: Browser;
  let page: Page;
  beforeAll(async () => {
    server = await createBrowserServer(process.cwd());
    await server.listen();
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') throw new Error('Missing live server address');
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
      /visible painted geometry|effective SVG path/i
    );
  });
  it('AG-02 supports ordinary homogeneous nested native tspans and complete literal text', async () => {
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
    ).rejects.toThrow(/heterogeneous SVG|SVG.*heterogeneous/i);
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
    ).rejects.toThrow(/SVG label|SVG text/i);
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
      measured.unsupported.some((message) => /outside the audited label selector/.test(message))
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
    expect(measured.unsupported.some((message) => /HTML/.test(message))).toBe(true);
  });
});
