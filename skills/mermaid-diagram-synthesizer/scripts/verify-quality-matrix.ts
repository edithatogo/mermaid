import axe from 'axe-core';
import {
  argumentsFor,
  executeGate,
  existingWithinRoot,
  isMain,
  jsonFile,
  optionsFrom,
  printReport,
  type GateOptions,
  type Diagnostic,
} from './lib/gate.js';
import { validateBrowserManifest, type BrowserManifest } from './lib/browser-contracts.js';
import {
  launchSession,
  newRenderPage,
  renderFixture,
  sampleGeometry,
  type BrowserSession,
} from './lib/browser-core.js';
import { auditGeometry } from './lib/geometry-core.js';
import { auditContrast, hasGraphicsDocumentRole } from './lib/quality-core.js';
import { auditBundle } from './lib/bundle-core.js';
import {
  browserEvidenceDirectory,
  retainBrowserRender,
  retainBrowserSample,
  type BrowserCapture,
} from './lib/browser-evidence.js';

async function securityAudit(
  session: BrowserSession,
  manifest: BrowserManifest,
  handDrawnSeed: number
): Promise<{
  diagnostics: Diagnostic[];
  measurements: Record<string, unknown>;
}> {
  const diagnostics: Diagnostic[] = [];
  const inputs = manifest.browser.securityInputs ?? [];
  const categories = {
    html: inputs.some((source) => /<img\b[^>]*\bonerror\s*=/i.test(source)),
    javascriptUrl: inputs.some((source) => /javascript\s*:/i.test(source)),
    prototype: inputs.some((source) => source.includes('__proto__')),
  };
  if (Object.values(categories).some((covered) => !covered)) {
    diagnostics.push({
      code: 'INCOMPLETE_SECURITY_CORPUS',
      message:
        'Provide diagram-valid securityInputs covering an img/onerror payload, a javascript: URL, and __proto__.',
      details: categories,
    });
  }
  const outcomes: Record<string, unknown>[] = [];
  for (const securityLevel of ['strict', 'loose']) {
    let accepted = 0;
    for (const [index, input] of inputs.entries()) {
      const rendered = await newRenderPage(session);
      try {
        const before = await rendered.page.evaluate(() =>
          Object.getOwnPropertyNames(Object.prototype).sort()
        );
        let rejection: string | undefined;
        try {
          await renderFixture(
            rendered.page,
            `security_${securityLevel}_${index}`,
            input,
            'classic',
            'default',
            securityLevel,
            handDrawnSeed
          );
          accepted++;
        } catch (error) {
          rejection = error instanceof Error ? error.message : String(error);
        }
        const hazardousDom = await rendered.page.evaluate(async () => {
          const findings: string[] = [];
          for (const element of document.querySelectorAll('#fixture *')) {
            if (['script', 'iframe', 'object', 'embed'].includes(element.localName.toLowerCase())) {
              findings.push(`active-element:${element.localName}`);
            }
            for (const attribute of element.attributes) {
              const name = attribute.localName.toLowerCase();
              const value = [...attribute.value]
                .filter((character) => character.charCodeAt(0) > 0x20)
                .join('')
                .toLowerCase();
              if (name.startsWith('on')) {
                findings.push(`handler:${name}`);
              }
              if (
                ['href', 'src', 'action'].includes(name) &&
                /^(javascript:|vbscript:|data:text\/html)/.test(value)
              ) {
                findings.push(`active-url:${name}`);
              }
            }
            for (const event of ['error', 'load', 'mouseover', 'focus']) {
              element.dispatchEvent(new Event(event));
            }
            if (element.localName === 'a') {
              element.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
            }
          }
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
          return findings;
        });
        const after = await rendered.page.evaluate(() =>
          Object.getOwnPropertyNames(Object.prototype).sort()
        );
        if (hazardousDom.length || rendered.dialogs.length || rendered.blockedRequests.length) {
          diagnostics.push({
            code: 'ACTIVE_CONTENT',
            message: `Security payload ${index} retained active content under ${securityLevel}.`,
            details: {
              securityLevel,
              index,
              hazardousDom,
              dialogs: rendered.dialogs,
              attemptedExternalRequests: rendered.blockedRequests,
            },
          });
        }
        if (JSON.stringify(before) !== JSON.stringify(after)) {
          diagnostics.push({
            code: 'PROTOTYPE_POLLUTION',
            message: 'Rendering changed Object.prototype.',
            details: { securityLevel, index, before, after },
          });
        }
        outcomes.push({
          securityLevel,
          index,
          handDrawnSeed,
          outcome: rejection ? 'rejected' : 'rendered',
          ...(rejection ? { rejection } : {}),
        });
      } finally {
        await rendered.close();
      }
    }
    if (accepted === 0) {
      diagnostics.push({
        code: 'NO_ADVERSARIAL_RENDER_COVERAGE',
        message: `No adversarial source reached the renderer under ${securityLevel}; parser rejections do not establish sanitization coverage.`,
      });
    }
    const poisoned = await newRenderPage(session);
    try {
      const result = await poisoned.page.evaluate((level) => {
        const before = Object.getOwnPropertyNames(Object.prototype).sort();
        const configuration = JSON.parse(
          '{"themeVariables":{"__proto__":{"__conductorPolluted":true},"constructor":{"prototype":{"__conductorPolluted":true}}},"__proto__":{"__conductorPolluted":true}}'
        ) as Record<string, unknown>;
        configuration.securityLevel = level;
        let rejected = false;
        try {
          window.__conductorMermaid!.initialize(configuration);
        } catch {
          rejected = true;
        }
        const after = Object.getOwnPropertyNames(Object.prototype).sort();
        const polluted =
          '__conductorPolluted' in {} ||
          '__conductorPolluted' in [] ||
          '__conductorPolluted' in (() => 0);
        return { rejected, polluted, before, after };
      }, securityLevel);
      if (result.polluted || JSON.stringify(result.before) !== JSON.stringify(result.after)) {
        diagnostics.push({
          code: 'CONFIG_PROTOTYPE_POLLUTION',
          message: `initialize() polluted prototypes under ${securityLevel}.`,
          details: result,
        });
      }
      outcomes.push({ securityLevel, configurationInjection: result });
    } finally {
      await poisoned.close();
    }
  }
  return {
    diagnostics,
    measurements: {
      categories,
      outcomes,
      policy:
        'Strict active-content prohibition in both Mermaid security modes; loose mode may intentionally violate this project policy.',
    },
  };
}

export async function verifyQualityMatrix(options: GateOptions) {
  return executeGate('quality-matrix', options, async (report) => {
    report.measurements.handDrawnSeed = options.seed;
    if (!options.manifest) {
      throw new Error('--manifest is required.');
    }
    const manifest = validateBrowserManifest(
      await jsonFile(await existingWithinRoot(options.root, options.manifest))
    );
    const session = await launchSession(options.root, manifest);
    const cells: Record<string, unknown>[] = [];
    const captureDirectory = browserEvidenceDirectory('quality');
    report.measurements.browserEvidenceDirectory = captureDirectory;
    report.measurements.cells = cells;
    report.measurements.expectedCells = 8 * manifest.browser.fixtures.length;
    try {
      report.measurements.browserVersion = session.browser.version();
      const batchSize = 2;
      report.measurements.matrixConcurrencyLimit = batchSize;
      const matrix = ['classic', 'handDrawn'].flatMap((look) =>
        ['default', 'dark', 'forest', 'neutral'].flatMap((theme) =>
          manifest.browser.fixtures.map((fixture, fixtureIndex) => ({
            look,
            theme,
            fixture,
            fixtureIndex,
          }))
        )
      );
      for (let offset = 0; offset < matrix.length; offset += batchSize) {
        const batch = matrix.slice(offset, offset + batchSize);
        const results = batch.map<{
          cell: Record<string, unknown>;
          diagnostics: Diagnostic[];
        }>(({ fixture, look, theme }) => ({
          cell: { fixture: fixture.id, look, theme, handDrawnSeed: options.seed, labelTexts: null },
          diagnostics: [],
        }));
        // Both independently owned contexts must settle before another pair is admitted.
        const settled = await Promise.allSettled(
          batch.map(async ({ look, theme, fixtureIndex, fixture }, index) => {
            const result = results[index];
            const rendered = await newRenderPage(session);
            let labelTexts: string[] | null = null;
            let capture: BrowserCapture | undefined;
            try {
              await renderFixture(
                rendered.page,
                `${fixture.id}_${look}_${theme}`,
                fixture.source,
                look,
                theme,
                'strict',
                options.seed
              );
              capture = await retainBrowserRender(
                options.root,
                rendered.page,
                `${captureDirectory}/${look}-${theme}-${fixtureIndex}`,
                {
                  fixture: fixture.id,
                  source: fixture.source,
                  look,
                  theme,
                  handDrawnSeed: options.seed,
                }
              );
              const sample = await sampleGeometry(rendered.page, manifest.browser.geometry);
              await retainBrowserSample(options.root, capture, sample);
              labelTexts = sample.labels.map((label) => label.text);
              const geometric = auditGeometry(sample, fixture);
              const contrast = auditContrast(sample);
              const accessibility = await rendered.page.evaluate(() => {
                const svg = document.querySelector('#fixture > svg');
                if (!(svg instanceof SVGSVGElement)) {
                  throw new Error('Missing SVG.');
                }
                const title = svg.querySelector(':scope > title');
                const description = svg.querySelector(':scope > desc');
                const labelledBy = (svg.getAttribute('aria-labelledby') ?? '').split(/\s+/);
                const describedBy = (svg.getAttribute('aria-describedby') ?? '').split(/\s+/);
                return {
                  role: svg.getAttribute('role'),
                  title: title?.textContent?.trim(),
                  description: description?.textContent?.trim(),
                  titleAssociated: Boolean(title?.id && labelledBy.includes(title.id)),
                  descriptionAssociated: Boolean(
                    description?.id && describedBy.includes(description.id)
                  ),
                };
              });
              const failures = [...geometric, ...contrast.diagnostics];
              if (
                !hasGraphicsDocumentRole(accessibility.role) ||
                !accessibility.title ||
                !accessibility.description ||
                !accessibility.titleAssociated ||
                !accessibility.descriptionAssociated
              ) {
                failures.push({
                  code: 'SVG_ACCESSIBILITY_METADATA',
                  message:
                    'SVG requires graphics-document role, nonempty title/desc, and valid aria-labelledby/aria-describedby associations.',
                  details: accessibility,
                });
              }
              await rendered.page.addScriptTag({ content: axe.source });
              const axeResult = await rendered.page.evaluate(() => {
                const axeRuntime = (window as unknown as { axe: typeof axe }).axe;
                return axeRuntime.run(document.getElementById('fixture')!, {
                  runOnly: {
                    type: 'tag',
                    values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
                  },
                });
              });
              for (const violation of axeResult.violations) {
                failures.push({
                  code: 'AXE_VIOLATION',
                  message: violation.help,
                  details: {
                    rule: violation.id,
                    impact: violation.impact,
                    nodes: violation.nodes.map((node) => ({
                      target: node.target,
                      summary: node.failureSummary,
                    })),
                  },
                });
              }
              for (const incomplete of axeResult.incomplete) {
                if (incomplete.id !== 'color-contrast') {
                  failures.push({
                    code: 'AXE_INCOMPLETE',
                    message: `Accessibility rule ${incomplete.id} needs additional evidence.`,
                    details: {
                      rule: incomplete.id,
                      nodes: incomplete.nodes.map((node) => ({
                        target: node.target,
                        summary: node.failureSummary,
                      })),
                    },
                  });
                }
              }
              if (rendered.errors.length > 0) {
                failures.push({
                  code: 'BROWSER_ERROR',
                  message: 'Fixture emitted JavaScript errors.',
                  details: { errors: rendered.errors },
                });
              }
              result.diagnostics.push(
                ...failures.map((diagnostic) => ({
                  ...diagnostic,
                  details: {
                    ...diagnostic.details,
                    fixture: fixture.id,
                    look,
                    theme,
                    handDrawnSeed: options.seed,
                  },
                }))
              );
              result.cell = {
                fixture: fixture.id,
                look,
                theme,
                handDrawnSeed: options.seed,
                capture,
                nodes: sample.nodes.length,
                labelContainers: sample.labelContainers?.length ?? 0,
                labels: contrast.labels,
                labelTexts,
                minimumContrast: contrast.minimumRatio,
                violations: failures.length,
                axeIncomplete: axeResult.incomplete.map((finding) => finding.id),
              };
            } catch (error) {
              result.diagnostics.push({
                code: 'MATRIX_CELL_FAILED',
                message: error instanceof Error ? error.message : String(error),
                details: { fixture: fixture.id, look, theme, handDrawnSeed: options.seed },
              });
              result.cell = {
                fixture: fixture.id,
                look,
                theme,
                handDrawnSeed: options.seed,
                ...(capture ? { capture } : {}),
                failed: true,
                labelTexts,
              };
            } finally {
              await rendered.close();
            }
          })
        );
        let unsafeContext = false;
        for (const [index, settlement] of settled.entries()) {
          const result = results[index];
          if (settlement.status === 'rejected') {
            unsafeContext = true;
            const error: unknown = settlement.reason;
            const { fixture, look, theme } = batch[index];
            const causes =
              error instanceof AggregateError
                ? error.errors.map((cause: unknown) =>
                    cause instanceof Error ? cause.message : String(cause)
                  )
                : undefined;
            result.cell.failed = true;
            result.diagnostics.push({
              code: 'MATRIX_CELL_FAILED',
              message: error instanceof Error ? error.message : String(error),
              details: {
                fixture: fixture.id,
                look,
                theme,
                handDrawnSeed: options.seed,
                ...(causes ? { causes } : {}),
              },
            });
          }
          // Preserve specification order even when the sibling completed first.
          cells.push(result.cell);
          report.diagnostics.push(...result.diagnostics);
        }
        if (unsafeContext) {
          throw new Error(
            'Matrix context setup or cleanup failed; no further contexts were admitted.'
          );
        }
      }
      const security = await securityAudit(session, manifest, options.seed);
      report.diagnostics.push(...security.diagnostics);
      report.measurements.security = security.measurements;
    } finally {
      await session.close();
    }
    report.measurements.cells = cells;
    const bundle = await auditBundle(options.root, manifest.bundle);
    report.diagnostics.push(...bundle.diagnostics);
    report.measurements.bundle = bundle.measurements;
    report.measurements.scope =
      'Computed WCAG contrast, SVG metadata, axe, finite geometry and adversarial fixtures; no aesthetic or universal security proof.';
  });
}
if (isMain(import.meta.url)) {
  printReport(await verifyQualityMatrix(optionsFrom(argumentsFor())));
}
