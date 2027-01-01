import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';
import { existingWithinRoot } from './gate.js';
import {
  defaultSelectors,
  type BrowserManifest,
  type GeometrySample,
  type GeometrySelectors,
} from './browser-contracts.js';

interface RenderResult {
  svg: string;
  bindFunctions?: (element: Element) => void;
}
interface MermaidRuntime {
  initialize: (configuration: Record<string, unknown>) => void;
  render: (id: string, source: string) => Promise<RenderResult>;
}
declare global {
  interface Window {
    __conductorMermaid?: MermaidRuntime;
    __conductorDialogs?: string[];
  }
}
export interface BrowserSession {
  browser: Browser;
  server: ViteDevServer;
  origin: string;
  moduleUrl: string;
  timeoutMs: number;
  close(): Promise<void>;
}
export interface RenderPage {
  context: BrowserContext;
  page: Page;
  dialogs: string[];
  errors: string[];
  blockedRequests: string[];
  close(): Promise<void>;
}

export async function launchBrowser(timeout = 30000): Promise<Browser> {
  const executablePath = [
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    process.env.CHROMIUM_EXECUTABLE_PATH,
  ].find((candidate) => candidate !== undefined && candidate.length > 0);
  return chromium.launch({
    headless: true,
    executablePath,
    timeout,
  });
}

export async function launchSession(
  root: string,
  manifest: BrowserManifest
): Promise<BrowserSession> {
  const filename = await existingWithinRoot(root, manifest.browser.module);
  const server = await createServer({
    root,
    configFile: false,
    appType: 'custom',
    logLevel: 'error',
    server: {
      host: '127.0.0.1',
      port: 0,
      strictPort: false,
      fs: { strict: true, allow: [root] },
    },
    plugins: [
      {
        name: 'conductor-fixture-page',
        configureServer(devServer) {
          devServer.middlewares.use('/__conductor__/index.html', (_request, response) => {
            response.setHeader('Content-Type', 'text/html; charset=utf-8');
            response.end(
              '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Diagram verification</title><style>body{margin:0;background:white}main{padding:8px}svg{display:block}</style></head><body><main aria-label="Diagram fixture" id="fixture"></main></body></html>'
            );
          });
        },
      },
    ],
  });
  await server.listen();
  try {
    const address = server.httpServer?.address();
    if (!address || typeof address === 'string') {
      throw new Error('Could not obtain the fixture server address.');
    }
    const browser = await launchBrowser();
    return {
      browser,
      server,
      origin: `http://127.0.0.1:${address.port}`,
      moduleUrl: `/@fs/${filename.split(path.sep).join('/')}`,
      timeoutMs: manifest.browser.timeoutMs ?? 30000,
      async close() {
        await browser.close();
        await server.close();
      },
    };
  } catch (error) {
    await server.close();
    throw error;
  }
}

export async function loadBrowserRuntime(
  page: Pick<Page, 'evaluate'>,
  moduleUrl: string
): Promise<void> {
  // Keep the native import in browser-owned source. Bundlers can rewrite imports
  // inside callbacks before Playwright serializes them into the browser realm.
  await page.evaluate(`(async () => {
    const imported = await import(${JSON.stringify(moduleUrl)});
    if (
      !imported.default ||
      typeof imported.default.initialize !== 'function' ||
      typeof imported.default.render !== 'function'
    ) {
      throw new Error(
        'Browser module must default-export Mermaid-compatible initialize() and render().'
      );
    }
    window.__conductorMermaid = imported.default;
  })()`);
}

export async function newRenderPage(session: BrowserSession): Promise<RenderPage> {
  const context = await session.browser.newContext({
    viewport: { width: 1600, height: 1200 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  const dialogs: string[] = [];
  const errors: string[] = [];
  const blockedRequests: string[] = [];
  await context.routeWebSocket('**/*', async (socket) => {
    blockedRequests.push(socket.url());
    await socket.close();
  });
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin === session.origin || url.protocol === 'data:' || url.protocol === 'blob:') {
      await route.continue();
    } else {
      blockedRequests.push(url.origin + url.pathname);
      await route.abort('blockedbyclient');
    }
  });
  const page = await context.newPage();
  page.setDefaultTimeout(session.timeoutMs);
  page.on('dialog', async (dialog) => {
    dialogs.push(dialog.message());
    await dialog.dismiss();
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${session.origin}/__conductor__/index.html`);
  await loadBrowserRuntime(page, session.moduleUrl);
  return {
    context,
    page,
    dialogs,
    errors,
    blockedRequests,
    async close() {
      await context.close();
    },
  };
}

export async function renderFixture(
  page: Page,
  id: string,
  source: string,
  look: string,
  theme: string,
  securityLevel = 'strict'
): Promise<void> {
  await page.evaluate(
    async (input) => {
      const runtime = window.__conductorMermaid;
      if (!runtime) {
        throw new Error('Mermaid runtime has not been loaded.');
      }
      runtime.initialize({
        startOnLoad: false,
        look: input.look,
        theme: input.theme,
        securityLevel: input.securityLevel,
        deterministicIds: true,
        deterministicIDSeed: input.id,
      });
      const result = await runtime.render(`conductor_${input.id}`, input.source);
      const container = document.getElementById('fixture');
      if (!container) {
        throw new Error('Fixture container is missing.');
      }
      container.innerHTML = result.svg;
      result.bindFunctions?.(container);
      await document.fonts.ready;
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      );
    },
    { id, source, look, theme, securityLevel }
  );
}

export async function sampleGeometry(
  page: Page,
  overrides: Partial<GeometrySelectors> = {}
): Promise<GeometrySample> {
  return page.evaluate(
    (selectors) => {
      const svg = document.querySelector('#fixture > svg');
      if (!(svg instanceof SVGSVGElement)) {
        throw new Error('Renderer did not produce one root SVG.');
      }
      if (document.querySelectorAll('#fixture > svg').length !== 1) {
        throw new Error('Expected exactly one root SVG.');
      }
      const unsupported: string[] = [];
      if (svg.querySelector('foreignObject')) {
        unsupported.push(
          'SVG foreignObject content requires an HTML layout and contrast adapter; it is not covered by SVG text bounds.'
        );
      }
      // Object methods stay self-contained when tsx preserves function names.
      // Named local functions gain a module-scoped __name helper which is lost
      // when Playwright serializes this callback into the browser realm.
      const { polygonBounds, transform, boxPolygon, visible, opacity, checkEffects, nodeId } = {
        polygonBounds(this: void, points: { x: number; y: number }[]) {
          return {
            minX: Math.min(...points.map((p) => p.x)),
            minY: Math.min(...points.map((p) => p.y)),
            maxX: Math.max(...points.map((p) => p.x)),
            maxY: Math.max(...points.map((p) => p.y)),
          };
        },
        transform(this: void, element: SVGGraphicsElement, points: { x: number; y: number }[]) {
          const ctm = element.getCTM();
          const screen = element.getScreenCTM();
          if (
            !ctm ||
            !screen ||
            ![
              ctm.a,
              ctm.b,
              ctm.c,
              ctm.d,
              ctm.e,
              ctm.f,
              screen.a,
              screen.b,
              screen.c,
              screen.d,
              screen.e,
              screen.f,
            ].every(Number.isFinite)
          ) {
            throw new Error('Missing or non-finite SVG transform.');
          }
          return points.map((point) => ({
            x: screen.a * point.x + screen.c * point.y + screen.e,
            y: screen.b * point.x + screen.d * point.y + screen.f,
          }));
        },
        boxPolygon(this: void, element: SVGGraphicsElement) {
          const box = element.getBBox();
          return transform(element, [
            { x: box.x, y: box.y },
            { x: box.x + box.width, y: box.y },
            { x: box.x + box.width, y: box.y + box.height },
            { x: box.x, y: box.y + box.height },
          ]);
        },
        visible(this: void, element: Element) {
          for (let current: Element | null = element; current; current = current.parentElement) {
            const style = getComputedStyle(current);
            if (
              style.display === 'none' ||
              style.visibility === 'hidden' ||
              Number(style.opacity) <= 0
            ) {
              return false;
            }
          }
          return true;
        },
        opacity(this: void, element: Element, property: 'fillOpacity') {
          let value = Number(getComputedStyle(element)[property]);
          for (
            let ancestor: Element | null = element;
            ancestor;
            ancestor = ancestor.parentElement
          ) {
            value *= Number(getComputedStyle(ancestor).opacity);
          }
          return value;
        },
        checkEffects(this: void, element: Element) {
          for (
            let ancestor: Element | null = element;
            ancestor && ancestor !== svg.parentElement;
            ancestor = ancestor.parentElement
          ) {
            const style = getComputedStyle(ancestor);
            if (ancestor !== element && Number(style.opacity) !== 1) {
              unsupported.push(
                `Group opacity requires a compositing-aware fixture adapter: ${element.tagName}#${element.id}`
              );
            }
            if (
              style.clipPath !== 'none' ||
              style.maskImage !== 'none' ||
              style.filter !== 'none'
            ) {
              unsupported.push(
                `Clipping, masks, or filters require an explicit fixture-specific audit: ${element.tagName}#${element.id}`
              );
            }
          }
        },
        nodeId(this: void, element: Element) {
          return element.getAttribute(selectors.idAttribute) ?? element.id;
        },
      };
      const allNodes = [...svg.querySelectorAll(selectors.nodeSelector)].filter(visible);
      for (const shape of svg.querySelectorAll('rect, circle, ellipse, polygon, path')) {
        if (
          shape.closest('defs, marker, clipPath, mask, pattern, symbol') ||
          shape.closest(selectors.nodeSelector) ||
          !visible(shape)
        ) {
          continue;
        }
        const style = getComputedStyle(shape);
        if (style.fill !== 'none' && Number(style.fillOpacity) > 0) {
          unsupported.push(
            `Filled shape outside audited nodes can alter label backgrounds: ${shape.tagName}#${shape.id}`
          );
        }
      }
      const nodes = allNodes.map((node, index) => {
        const id = nodeId(node);
        if (!id) {
          throw new Error(`Node ${index} has no ${selectors.idAttribute} or id.`);
        }
        const selected = node.matches(selectors.shapeSelector)
          ? node
          : node.querySelector(selectors.shapeSelector);
        if (!(selected instanceof SVGGraphicsElement)) {
          throw new Error(`Node ${id} has no matching SVG shape.`);
        }
        const shape = selected;
        const shapeStyle = getComputedStyle(shape);
        if (shape.closest(selectors.nodeSelector) !== node) {
          throw new Error(
            `Node ${id} selected a descendant node's shape instead of its own container.`
          );
        }
        if (
          !visible(shape) ||
          shapeStyle.fill === 'none' ||
          shapeStyle.fill === 'transparent' ||
          /[,/]\s*0(?:\.0*)?%?\s*\)$/.test(shapeStyle.fill) ||
          opacity(shape, 'fillOpacity') <= 0
        ) {
          throw new Error(
            `Node ${id} selected an invisible or unfilled audit shape; select its actual visible filled container.`
          );
        }
        checkEffects(shape);
        let polygon = boxPolygon(shape);
        let approximate = false;
        let approximationErrorPx = 0;
        const screenMatrix = shape.getScreenCTM()!;
        if (shape instanceof SVGCircleElement || shape instanceof SVGEllipseElement) {
          const cx = shape.cx.baseVal.value;
          const cy = shape.cy.baseVal.value;
          const rx =
            shape instanceof SVGCircleElement ? shape.r.baseVal.value : shape.rx.baseVal.value;
          const ry =
            shape instanceof SVGCircleElement ? shape.r.baseVal.value : shape.ry.baseVal.value;
          const radiusBound = Math.hypot(
            screenMatrix.a * rx,
            screenMatrix.b * rx,
            screenMatrix.c * ry,
            screenMatrix.d * ry
          );
          const requestedCount = Math.max(
            32,
            Math.ceil(Math.PI / Math.acos(Math.max(-1, 1 - 0.1 / Math.max(radiusBound, 0.1))))
          );
          const count = Math.min(4096, requestedCount);
          approximationErrorPx = radiusBound * (1 - Math.cos(Math.PI / count));
          if (requestedCount > count) {
            unsupported.push(
              `Node ${id} exceeds the curve sampling capacity for a 0.1 pixel envelope.`
            );
          }
          polygon = transform(
            shape,
            Array.from({ length: count }, (_unused, n) => ({
              x: cx + rx * Math.cos((n * Math.PI * 2) / count),
              y: cy + ry * Math.sin((n * Math.PI * 2) / count),
            }))
          );
          approximate = true;
        } else if (shape instanceof SVGPolygonElement) {
          polygon = transform(
            shape,
            Array.from({ length: shape.points.numberOfItems }, (_unused, n) => {
              const p = shape.points.getItem(n);
              return { x: p.x, y: p.y };
            })
          );
        } else if (shape instanceof SVGPathElement) {
          const description = shape.getAttribute('d') ?? '';
          if (!/[Zz]\s*$/.test(description) || (description.match(/[Mm]/g) ?? []).length !== 1) {
            unsupported.push(
              `Node ${id} has an open or compound outline; annotate a single closed audit outline.`
            );
          }
          const length = shape.getTotalLength();
          const scaleBound = Math.hypot(
            screenMatrix.a,
            screenMatrix.b,
            screenMatrix.c,
            screenMatrix.d
          );
          const requestedCount = Math.max(32, Math.ceil((scaleBound * length) / 0.2));
          const count = Math.min(4096, requestedCount);
          approximationErrorPx = (scaleBound * length) / (2 * count);
          if (requestedCount > count) {
            unsupported.push(
              `Node ${id} exceeds the path sampling capacity for a 0.1 pixel arc-length envelope.`
            );
          }
          polygon = transform(
            shape,
            Array.from({ length: count }, (_unused, n) => {
              const point = shape.getPointAtLength((n * length) / count);
              return { x: point.x, y: point.y };
            })
          );
          approximate = true;
        } else if (shape instanceof SVGRectElement) {
          if (shape.rx.baseVal.value > 0 || shape.ry.baseVal.value > 0) {
            unsupported.push(
              `Node ${id} has rounded corners; supply a closed path outline to audit corner clipping.`
            );
          }
        } else {
          unsupported.push(`Node ${id} uses unsupported ${shape.tagName} geometry.`);
        }
        if (
          polygon.length < 3 ||
          polygon.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))
        ) {
          throw new Error(`Node ${id} has invalid outline coordinates.`);
        }
        const ancestors: string[] = [];
        for (
          let parent = node.parentElement?.closest(selectors.nodeSelector);
          parent;
          parent = parent.parentElement?.closest(selectors.nodeSelector)
        ) {
          ancestors.push(nodeId(parent));
        }
        const style = getComputedStyle(shape);
        return {
          id: `node-${index}`,
          nodeId: id,
          ancestors,
          polygon,
          bounds: polygonBounds(polygon),
          fill: style.fill,
          opacity: opacity(shape, 'fillOpacity'),
          approximate,
          approximationErrorPx,
        };
      });
      const labels = [...svg.querySelectorAll(selectors.labelSelector)]
        .filter(visible)
        .map((element, index) => {
          if (!(element instanceof SVGGraphicsElement)) {
            throw new Error(
              'Label selector must match SVG graphics elements; HTML foreignObject requires a separate audit.'
            );
          }
          checkEffects(element);
          const polygon = boxPolygon(element);
          const style = getComputedStyle(element);
          const owner = element.closest(selectors.nodeSelector);
          return {
            id: element.id || `label-${index}`,
            nodeId: owner ? nodeId(owner) : null,
            text: element.textContent ?? '',
            polygon,
            bounds: polygonBounds(polygon),
            fill: style.fill,
            opacity: opacity(element, 'fillOpacity'),
            fontSize: Number.parseFloat(style.fontSize),
            fontWeight:
              Number.parseFloat(style.fontWeight) || (style.fontWeight === 'bold' ? 700 : 400),
          };
        });
      const edges = [...svg.querySelectorAll(selectors.edgeSelector)]
        .filter(visible)
        .map((element, index) => {
          if (!(element instanceof SVGPathElement)) {
            throw new Error('Edge selector must match SVG paths.');
          }
          const source = element.getAttribute(selectors.sourceAttribute);
          const target = element.getAttribute(selectors.targetAttribute);
          if (!source || !target) {
            throw new Error(`Edge ${index} is missing source/target metadata.`);
          }
          const length = element.getTotalLength();
          const start = element.getPointAtLength(0);
          const end = element.getPointAtLength(length);
          const points = transform(element, [start, end]);
          return {
            id: element.id || `edge-${index}`,
            source,
            target,
            start: points[0],
            end: points[1],
          };
        });
      const viewBox = svg.viewBox.baseVal;
      return {
        viewBox: {
          x: viewBox.x,
          y: viewBox.y,
          width: viewBox.width,
          height: viewBox.height,
        },
        nodes,
        labels,
        edges,
        pageBackground: getComputedStyle(document.body).backgroundColor,
        svgBackground: getComputedStyle(svg).backgroundColor,
        unsupported: [...new Set(unsupported)],
      };
    },
    { ...defaultSelectors, ...overrides }
  );
}
