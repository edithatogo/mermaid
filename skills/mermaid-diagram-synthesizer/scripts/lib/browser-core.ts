import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { createServer, transformWithEsbuild, type ViteDevServer } from 'vite';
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

const samplingModuleUrl = '/__conductor__/browser-sampling.ts';
const samplingModuleId = '\0conductor-browser-sampling.ts';

export async function createBrowserServer(root: string): Promise<ViteDevServer> {
  return createServer({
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
        name: 'conductor-browser-sampling',
        resolveId(id) {
          if (id === samplingModuleUrl) {
            return samplingModuleId;
          }
        },
        async load(id) {
          if (id === samplingModuleId) {
            // This fixed, owned module also works when a fixture root lives
            // outside the harness. Keep the existing filesystem allowlist.
            const filename = new URL('./browser-sampling.ts', import.meta.url);
            return transformWithEsbuild(await readFile(filename, 'utf8'), fileURLToPath(filename), {
              loader: 'ts',
              target: 'es2022',
            });
          }
        },
      },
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
}

export async function launchSession(
  root: string,
  manifest: BrowserManifest
): Promise<BrowserSession> {
  const filename = await existingWithinRoot(root, manifest.browser.module);
  const server = await createBrowserServer(root);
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
  try {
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
  } catch (error) {
    try {
      await context.close();
    } catch (cleanupError) {
      throw new AggregateError([error, cleanupError], 'Browser context setup and cleanup failed.', {
        cause: error,
      });
    }
    throw error;
  }
}

export async function renderFixture(
  page: Page,
  id: string,
  source: string,
  look: string,
  theme: string,
  securityLevel = 'strict',
  handDrawnSeed = 20261118
): Promise<void> {
  // Rough.js uses its unseeded random source for zero. Keep the gate's existing
  // declared seed inside its nonzero random-generator state range.
  if (!Number.isSafeInteger(handDrawnSeed) || handDrawnSeed < 1 || handDrawnSeed > 2147483647) {
    throw new Error('Browser rendering seed must be an integer from 1 to 2147483647.');
  }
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
        handDrawnSeed: input.handDrawnSeed,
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
    { id, source, look, theme, securityLevel, handDrawnSeed }
  );
}

export async function sampleGeometry(
  page: Page,
  overrides: Partial<GeometrySelectors> = {}
): Promise<GeometrySample> {
  const browser = typeof page.context === 'function' ? page.context().browser?.() : null;
  const browserProfile = browser
    ? `${browser.browserType().name()}/${browser.version()}`
    : undefined;
  // Keep this import in browser-owned source, as with loadBrowserRuntime.
  // Serializing a host-transformed callback can retain free helpers such as
  // tsx's __name, even when every authored dependency appears local.
  return page.evaluate(`(async () => {
    const sampler = await import(${JSON.stringify(samplingModuleUrl)});
    return sampler.sampleGeometry(${JSON.stringify({ ...defaultSelectors, ...overrides })}, ${JSON.stringify(browserProfile)});
  })()`);
}
