import {
  argumentsFor,
  executeGate,
  existingWithinRoot,
  isMain,
  jsonFile,
  optionsFrom,
  printReport,
  type GateOptions,
} from './lib/gate.js';
import { validateBrowserManifest } from './lib/browser-contracts.js';
import { launchSession, newRenderPage, renderFixture, sampleGeometry } from './lib/browser-core.js';
import { auditGeometry } from './lib/geometry-core.js';
import {
  browserEvidenceDirectory,
  retainBrowserRender,
  retainBrowserSample,
} from './lib/browser-evidence.js';

export async function verifySvgGeometry(options: GateOptions) {
  return executeGate('svg-geometry', options, async (report) => {
    report.measurements.handDrawnSeed = options.seed;
    if (!options.manifest) {
      throw new Error('--manifest is required.');
    }
    const manifest = validateBrowserManifest(
      await jsonFile(await existingWithinRoot(options.root, options.manifest))
    );
    const session = await launchSession(options.root, manifest);
    const counts: Record<string, unknown>[] = [];
    const captureDirectory = browserEvidenceDirectory('geometry');
    report.measurements.browserEvidenceDirectory = captureDirectory;
    report.measurements.browserVersion = session.browser.version();
    report.measurements.fixtures = counts;
    try {
      for (const [fixtureIndex, fixture] of manifest.browser.fixtures.entries()) {
        const rendered = await newRenderPage(session);
        const measurement: Record<string, unknown> = {
          fixture: fixture.id,
          handDrawnSeed: options.seed,
        };
        counts.push(measurement);
        try {
          await renderFixture(
            rendered.page,
            fixture.id,
            fixture.source,
            'classic',
            'default',
            'strict',
            options.seed
          );
          const capture = await retainBrowserRender(
            options.root,
            rendered.page,
            `${captureDirectory}/${fixtureIndex}`,
            {
              fixture: fixture.id,
              source: fixture.source,
              look: 'classic',
              theme: 'default',
              handDrawnSeed: options.seed,
            }
          );
          measurement.capture = capture;
          const sample = await sampleGeometry(rendered.page, manifest.browser.geometry);
          await retainBrowserSample(options.root, capture, sample);
          report.diagnostics.push(...auditGeometry(sample, fixture));
          Object.assign(measurement, {
            nodes: sample.nodes.length,
            labels: sample.labels.length,
            labelTexts: sample.labels.map((label) => label.text),
            edges: sample.edges.length,
            approximatedOutlines: sample.nodes.filter((node) => node.approximate).length,
          });
          if (rendered.errors.length > 0) {
            report.diagnostics.push({
              code: 'BROWSER_ERROR',
              message: 'Page emitted JavaScript errors.',
              details: { fixture: fixture.id, errors: rendered.errors },
            });
          }
        } finally {
          await rendered.close();
        }
      }
    } finally {
      await session.close();
    }
    report.measurements.fixtures = counts;
    report.measurements.coordinateSpace =
      'CSS viewport pixels, with getBBox/getCTM validation and getScreenCTM transformation';
    report.measurements.scope =
      'Finite fixture geometry audit with adaptive contour sampling, a 0.1 CSS-pixel target error envelope, and conservative rejection of ambiguous boundaries. Path bounds rely on browser-reported arc length. No universal geometry proof.';
  });
}
if (isMain(import.meta.url)) {
  printReport(await verifySvgGeometry(optionsFrom(argumentsFor())));
}
