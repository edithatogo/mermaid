/* eslint-disable @typescript-eslint/no-explicit-any */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { Buffer } from 'buffer';
import type { MermaidConfig } from '../../packages/mermaid/src/config.type.js';
import { applitoolsBatch, applitoolsTestName } from './applitools.ts';
import { buildCaptureMetadata, writeArgosMetadataSidecar } from './argos-metadata.ts';
import { collectCoverage, startCoverage } from './coverage.js';

interface E2EConfig {
  listUrl?: boolean;
  listId?: string;
  name?: string;
  screenshot?: boolean;
  /**
   * Relative path (without extension) for the captured screenshot, mirroring how
   * the source is stored — e.g. the mmd runner passes `diagrams/<type>/<name>`
   * so the composite sheets group by diagram folder instead of the runner spec file.
   * When unset, the screenshot is written under the spec's own folder.
   */
  screenshotPath?: string;
  /** Fail when mermaid renders its syntax-error diagram instead of the requested type. Default true. */
  rejectErrorDiagram?: boolean;
}
type E2EMermaidConfig = MermaidConfig & E2EConfig;

interface CodeObject {
  code: string | string[];
  mermaid: E2EMermaidConfig;
}

export const utf8ToB64 = (str: string): string => {
  return Buffer.from(decodeURIComponent(encodeURIComponent(str))).toString('base64');
};

/** Keep screenshot names within filesystem limits (ENAMETOOLONG on long test titles). */
const shortenScreenshotName = (name: string, maxLen = 180): string => {
  const sanitized = name.replace(/\s+/g, '-');
  if (sanitized.length <= maxLen) {
    return sanitized;
  }
  const hash = createHash('sha1').update(sanitized).digest('hex').slice(0, 8);
  return `${sanitized.slice(0, maxLen - 9)}-${hash}`;
};

export const mermaidUrl = (
  graphStr: string | string[],
  options: E2EMermaidConfig,
  api: boolean
): string => {
  options.handDrawnSeed = 1;
  options.architecture = { seed: 1, ...(options.architecture ?? {}) };
  options.cynefin = { seed: 1, ...(options.cynefin ?? {}) };
  const codeObject: CodeObject = {
    code: graphStr,
    mermaid: options,
  };
  const objStr: string = JSON.stringify(codeObject);
  let url = `/e2e.html?graph=${utf8ToB64(objStr)}`;
  if (api && typeof graphStr === 'string') {
    url = `/xss.html?graph=${graphStr}`;
  }

  if (options.listUrl) {
    console.log(options.listId, ' ', url);
  }

  return url;
};

export const imgSnapshotTest = async (
  page: Page,
  testInfo: TestInfo,
  graphStr: string,
  _options: E2EMermaidConfig = {},
  api = false,
  validation?: any
): Promise<void> => {
  const options: E2EMermaidConfig = {
    ..._options,
    fontFamily: _options.fontFamily ?? 'courier',
    // @ts-ignore TODO: Fix type of fontSize
    fontSize: _options.fontSize ?? '16px',
    sequence: {
      ...(_options.sequence ?? {}),
      actorFontFamily: 'courier',
      noteFontFamily: _options.sequence?.noteFontFamily ?? 'courier',
      messageFontFamily: 'courier',
    },
  };

  const url: string = mermaidUrl(graphStr, options, api);
  await openURLAndVerifyRendering(page, testInfo, url, options, validation);
};

export const urlSnapshotTest = async (
  page: Page,
  testInfo: TestInfo,
  url: string,
  options: E2EMermaidConfig = {},
  _api = false,
  validation?: any
): Promise<void> => {
  await openURLAndVerifyRendering(page, testInfo, url, options, validation);
};

export const renderGraph = async (
  page: Page,
  testInfo: TestInfo,
  graphStr: string | string[],
  options: E2EMermaidConfig = {},
  api = false
): Promise<void> => {
  const url: string = mermaidUrl(graphStr, options, api);
  await openURLAndVerifyRendering(page, testInfo, url, options);
};

/** Root mermaid diagram SVG — excludes nested icon/asset SVGs (e.g. architecture services). */
export const diagramSvg = (page: Page) => page.locator('svg[aria-roledescription]');

/** Assert the page shows a real diagram, not mermaid's syntax-error fallback SVG. */
export const assertDiagramNotError = async (page: Page): Promise<void> => {
  const svg = diagramSvg(page).first();
  await expect(svg).not.toHaveAttribute('aria-roledescription', 'error');
  await expect(svg.locator('.error-icon')).toHaveCount(0);
};

/**
 * Opens a diagram URL, waits for rendering, and runs optional validation and screenshot checks.
 * Rejects executed XSS payloads and, by default, error-diagram fallbacks. Sandbox validation
 * receives the iframe instead of the diagram SVG; browser errors supplement render timeouts.
 */
export const openURLAndVerifyRendering = async (
  page: Page,
  testInfo: TestInfo,
  url: string,
  { screenshot = true, rejectErrorDiagram = true, ...options }: E2EMermaidConfig,
  validation?: any
): Promise<void> => {
  const name: string = shortenScreenshotName(options.name ?? testInfo.titlePath.join(' '));

  // Capture browser-side errors so a render failure reports the real cause
  // instead of a bare "svg not visible" timeout.
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(`[pageerror] ${error.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      consoleErrors.push(`[console.error] ${msg.text()}`);
    } else if (msg.type() === 'log' && msg.text().startsWith('[usecase-native-failure] ')) {
      console.log(msg.text());
    }
  });

  await page.addInitScript(() => {
    let capturedUsecaseFailure = false;
    window.addEventListener('unhandledrejection', (event) => {
      const reason: unknown = event.reason;
      const detail = reason as
        | { error?: { stack?: unknown }; stack?: unknown; message?: unknown; str?: unknown }
        | null
        | undefined;
      console.error(
        '[unhandledrejection]',
        detail?.error?.stack ?? detail?.stack ?? detail?.message ?? detail?.str ?? String(reason)
      );

      const reported = detail?.error?.stack ?? detail?.stack ?? detail?.message ?? detail?.str;
      if (
        capturedUsecaseFailure ||
        String(reported ?? reason).split('\n', 1)[0] !==
          'Error: Usecase painted terminal remains detached after bounded native repair.'
      ) {
        return;
      }
      capturedUsecaseFailure = true;
      // Read the failed native DOM only. This does not suppress the rejection,
      // rerender the fixture, change paint, or change any assertion or timeout.
      try {
        const prefix = '[usecase-native-failure] ';
        const limits = { roots: 2, records: 256, recordChars: 65_536, totalChars: 524_288 };
        let characters = 0;
        let records = 0;
        let omitted = 0;
        let inspected = 0;
        const emit = (kind: string, value: unknown) => {
          const json = JSON.stringify({ schemaVersion: 1, kind, value });
          if (
            records >= limits.records ||
            json.length > limits.recordChars ||
            characters + json.length > limits.totalChars
          ) {
            omitted++;
            return;
          }
          records++;
          characters += json.length;
          console.log(prefix + json);
        };
        const read = <T>(operation: () => T) => {
          try {
            return operation();
          } catch (error) {
            return { error: String(error) };
          }
        };
        const matrix = (value: DOMMatrix | null) =>
          value ? [value.a, value.b, value.c, value.d, value.e, value.f] : null;
        const attributeNames = [
          'id',
          'class',
          'd',
          'points',
          'transform',
          'data-id',
          'data-et',
          'data-points',
          'data-source',
          'data-target',
          'data-node-id',
          'x',
          'y',
          'x1',
          'y1',
          'x2',
          'y2',
          'cx',
          'cy',
          'r',
          'rx',
          'ry',
          'width',
          'height',
          'viewBox',
          'preserveAspectRatio',
          'refX',
          'refY',
          'markerUnits',
          'markerWidth',
          'markerHeight',
          'orient',
          'pathLength',
          'marker-start',
          'marker-mid',
          'marker-end',
          'fill',
          'stroke',
          'stroke-width',
          'stroke-linecap',
          'stroke-linejoin',
          'stroke-dasharray',
          'stroke-dashoffset',
          'fill-rule',
          'clip-rule',
          'clip-path',
          'mask',
          'vector-effect',
          'opacity',
        ];
        const styleNames = [
          'd',
          'transform',
          'transform-origin',
          'fill',
          'fill-opacity',
          'fill-rule',
          'stroke',
          'stroke-width',
          'stroke-opacity',
          'stroke-linecap',
          'stroke-linejoin',
          'stroke-miterlimit',
          'stroke-dasharray',
          'stroke-dashoffset',
          'vector-effect',
          'marker-start',
          'marker-mid',
          'marker-end',
          'clip-path',
          'clip-rule',
          'mask',
          'opacity',
          'display',
          'visibility',
          'overflow',
          'animation-name',
        ];
        const roots = [...document.querySelectorAll<SVGSVGElement>('svg')].filter(
          (svg) => !svg.ownerSVGElement && svg.querySelector('.usecase-actor-glyph')
        );
        emit('capture', {
          stage: 'unhandledrejection-after-render-failure',
          devicePixelRatio: window.devicePixelRatio,
          viewport: [window.innerWidth, window.innerHeight],
          performanceTimeMs: performance.now(),
          rootsFound: roots.length,
          limits,
          sampleIntervals: 32,
          measurementScope: 'current failed DOM; not an acceptance result or pre-error CTM',
        });
        for (const [rootIndex, svg] of roots.slice(0, limits.roots).entries()) {
          const elements = [
            svg,
            ...svg.querySelectorAll(
              'path,circle,ellipse,rect,line,polyline,polygon,marker,g[id^="usecase-"],' +
                '.usecase-actor-glyph,[data-label-placement="external"]'
            ),
          ];
          emit('inventory', { rootIndex, elementsFound: elements.length });
          for (const [index, element] of elements.entries()) {
            if (inspected >= limits.records) {
              omitted += elements.length - index;
              break;
            }
            inspected++;
            emit(
              'element',
              read(() => {
                const style = getComputedStyle(element);
                const ancestors = [];
                let parent: Element | null = element.parentElement;
                while (parent && ancestors.length < 16) {
                  const inherited = getComputedStyle(parent);
                  ancestors.push({
                    tag: parent.localName,
                    id: parent.id,
                    transform: parent.getAttribute('transform'),
                    opacity: inherited.opacity,
                    display: inherited.display,
                    visibility: inherited.visibility,
                  });
                  if (parent === svg) {
                    break;
                  }
                  parent = parent.parentElement;
                }
                const datum = (element as Element & { __data__?: Record<string, unknown> })
                  .__data__;
                return {
                  rootIndex,
                  index,
                  tag: element.localName,
                  attributes: Object.fromEntries(
                    attributeNames.map((key) => [key, element.getAttribute(key)])
                  ),
                  style: Object.fromEntries(
                    styleNames.map((key) => [key, style.getPropertyValue(key)])
                  ),
                  ancestors,
                  ancestorLimitReached: ancestors.length === 16 && parent !== svg,
                  datum:
                    datum && typeof datum === 'object'
                      ? Object.fromEntries(
                          [
                            'id',
                            'domId',
                            'source',
                            'target',
                            'shape',
                            'look',
                            'x',
                            'y',
                            'width',
                            'height',
                            'arrowTypeStart',
                            'arrowTypeEnd',
                            'animate',
                            'animation',
                          ]
                            .filter((key) =>
                              ['string', 'number', 'boolean'].includes(typeof datum[key])
                            )
                            .map((key) => [key, datum[key]])
                        )
                      : null,
                  rect: read(() => {
                    const box = element.getBoundingClientRect();
                    return [box.x, box.y, box.width, box.height];
                  }),
                  native:
                    element instanceof SVGGraphicsElement
                      ? {
                          ctm: read(() => matrix(element.getCTM())),
                          screenCTM: read(() => matrix(element.getScreenCTM())),
                          bbox: read(() => {
                            const box = element.getBBox();
                            return [box.x, box.y, box.width, box.height];
                          }),
                          geometry:
                            element instanceof SVGGeometryElement
                              ? read(() => {
                                  const length = element.getTotalLength();
                                  if (!Number.isFinite(length) || length < 0) {
                                    return { length: String(length), invalidLength: true };
                                  }
                                  const offsets = [
                                    ...Array.from(
                                      { length: 33 },
                                      (_, part) => (length * part) / 32
                                    ),
                                    Math.min(0.01, length),
                                    Math.min(1, length),
                                    Math.max(0, length - 1),
                                    Math.max(0, length - 0.01),
                                  ];
                                  return {
                                    length,
                                    samples: offsets.map((offset) => {
                                      const point = element.getPointAtLength(offset);
                                      return [offset, point.x, point.y];
                                    }),
                                  };
                                })
                              : null,
                        }
                      : null,
                };
              })
            );
          }
        }
        console.log(
          prefix +
            JSON.stringify({
              schemaVersion: 1,
              kind: 'summary',
              value: {
                inspected,
                records,
                characters,
                omitted,
                omittedRoots: Math.max(0, roots.length - limits.roots),
              },
            })
        );
      } catch (error) {
        console.log(
          '[usecase-native-failure] ' +
            JSON.stringify({
              schemaVersion: 1,
              kind: 'capture-error',
              value: String(error),
            })
        );
      }
    });
  });

  await startCoverage(page);
  await page.goto(url);

  // Prefer the explicit rendered flag from viewer.js; fall back to SVG visibility.
  try {
    await page.waitForFunction(() => (window as any).rendered === true, undefined, {
      timeout: 5_000,
    });
  } catch {
    try {
      const renderedSvg = diagramSvg(page).first();
      await renderedSvg.waitFor({ state: 'visible', timeout: 15_000 });
    } catch (error) {
      const details = [...pageErrors, ...consoleErrors];
      if (details.length > 0) {
        throw new Error(
          `Diagram did not render (window.rendered never set, no SVG). Browser errors:\n${details.join('\n')}`
        );
      }
      throw error;
    }
  }

  // xssAttack() throws after injecting #the-malware and still leaves an SVG, so a
  // catch-only check misses it. Do not fail on every pageerror: error-diagram
  // tests and "render after error" cases throw mermaid parse errors on purpose.
  const xssErrors = pageErrors.filter((msg) => msg.includes('XSS Succeeded'));
  if (xssErrors.length > 0) {
    throw new Error(`XSS payload executed during render:\n${xssErrors.join('\n')}`);
  }

  if (options.securityLevel === 'sandbox') {
    const iframe = page.locator('iframe');
    await expect(iframe).toBeVisible();
    if (validation) {
      await validation(iframe);
    }
  } else {
    const svg = diagramSvg(page).first();
    await expect(svg).toBeVisible();
    await expect(svg).not.toHaveAttribute('viewbox'); // cspell:ignore viewbox

    if (rejectErrorDiagram) {
      await assertDiagramNotError(page);
    }

    if (validation) {
      await validation(svg);
    }
  }

  if (screenshot) {
    await verifyScreenshot(page, testInfo, name, options.screenshotPath, url);
  }

  await collectCoverage(page, testInfo);
};

export const verifyScreenshot = async (
  page: Page,
  testInfo: TestInfo,
  name: string,
  screenshotPath?: string,
  pageUrl?: string
): Promise<void> => {
  const useAppli = !!process.env.USE_APPLI;
  const useArgos = process.env.RUN_VISUAL_TEST === 'true';

  // Capture only the rendered diagram SVG so each screenshot is a tight crop of
  // the diagram rather than the whole viewport (mostly empty space). Fall back
  // to the full page when there is no top-level diagram SVG — e.g. sandboxed
  // diagrams (the SVG lives in an iframe) and the iife/xss/external-diagram tests.
  const svg = diagramSvg(page).first();
  const hasSvg = (await svg.count()) > 0;
  const target = hasSvg ? svg : page;
  const specRelPath = relative(testInfo.project.testDir, testInfo.file).split(sep).join('/');

  if (useAppli) {
    // One Applitools batch per diagram folder or spec file, a check per screenshot
    // scoped to the diagram SVG (full window when there is none). API key, branch,
    // and parent branch are read from the APPLITOOLS_* env vars by the SDK.
    // Imported lazily so the SDK is only loaded for Applitools runs.
    const { Eyes, ClassicRunner, Target } = await import('@applitools/eyes-playwright');
    const runId = process.env.APPLITOOLS_BATCH_ID;
    if (!runId) {
      throw new Error(
        'APPLITOOLS_BATCH_ID is unset; playwright.config.ts should seed it for USE_APPLI runs'
      );
    }
    const eyes = new Eyes(new ClassicRunner());
    eyes.setConfiguration({
      appName: 'Mermaid',
      batch: applitoolsBatch(runId, specRelPath, screenshotPath),
    });
    await eyes.open(page, 'Mermaid', applitoolsTestName(name, specRelPath, screenshotPath));
    await eyes.check(
      'Click!',
      hasSvg ? Target.region('svg[aria-roledescription]') : Target.window().fully()
    );
    await eyes.close(true);
    return;
  }

  if (useArgos) {
    // Capture a native PNG; a dedicated CI job composites these into sheets
    // (grouped by folder) and uploads them once.
    const screenshotDir = process.env.SCREENSHOT_DIR ?? 'e2e/screenshots';
    const sanitizeSegment = (segment: string) =>
      segment.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');
    let outPath: string;
    if (screenshotPath) {
      // Mirror the source's storage path (e.g. diagrams/<type>/<name>) so the
      // sheets group by that folder rather than the runner spec file.
      const safeSubpath = screenshotPath.split('/').map(sanitizeSegment).join('/');
      outPath = join(screenshotDir, `${safeSubpath}.png`);
    } else {
      // `name` carries the spec path + test title and may contain characters
      // GitHub artifacts reject (" : < > | * ?) or path separators; flatten it to
      // a safe slug. The spec folder lives in specRelPath, which the batch job
      // groups by, so the filename only needs to be unique within the spec.
      outPath = join(screenshotDir, specRelPath, `${sanitizeSegment(name)}.png`);
    }
    mkdirSync(dirname(outPath), { recursive: true });
    const buffer = await target.screenshot({ animations: 'disabled', scale: 'device' });
    writeFileSync(outPath, buffer);
    await writeArgosMetadataSidecar(
      outPath,
      buildCaptureMetadata({
        testInfo,
        screenshotPath,
        url: pageUrl ?? page.url(),
      })
    );
  } else {
    const snapshotName = `${name}.png`;
    const snapshotPath = testInfo.snapshotPath(snapshotName, { kind: 'screenshot' });

    const screenshotOptions = { animations: 'disabled', scale: 'device' } as const;

    if (!existsSync(snapshotPath)) {
      mkdirSync(dirname(snapshotPath), { recursive: true });
      const screenshot = await target.screenshot(screenshotOptions);
      writeFileSync(snapshotPath, screenshot);
      return;
    }

    await expect(target).toHaveScreenshot(snapshotName, screenshotOptions);
  }
};

/**
 * Asserts that no element ID appears more than once in the current document.
 */
export const assertNoDuplicateIds = async (page: Page): Promise<void> => {
  const duplicates = await page.evaluate(() => {
    const allElements = document.querySelectorAll('[id]');
    const idCounts: Record<string, number> = {};
    for (const el of allElements) {
      const id = el.getAttribute('id')!;
      idCounts[id] = (idCounts[id] || 0) + 1;
    }
    return Object.entries(idCounts).filter(([, count]) => count > 1);
  });

  expect(
    duplicates,
    `Duplicate IDs found: ${duplicates.map(([id, n]) => `${id} (${n}x)`).join(', ')}`
  ).toHaveLength(0);
};

export const verifyNumber = (value: number, expected: number, deltaPercent = 10): void => {
  const low = expected * (1 - deltaPercent / 100);
  const high = expected * (1 + deltaPercent / 100);
  expect(value).toBeGreaterThanOrEqual(low);
  expect(value).toBeLessThanOrEqual(high);
};
