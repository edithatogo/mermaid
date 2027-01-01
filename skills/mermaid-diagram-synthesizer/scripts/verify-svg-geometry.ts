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

export async function verifySvgGeometry(options: GateOptions) {
  return executeGate('svg-geometry', options, async (report) => {
    if (!options.manifest) {
      throw new Error('--manifest is required.');
    }
    const manifest = validateBrowserManifest(
      await jsonFile(await existingWithinRoot(options.root, options.manifest))
    );
    const session = await launchSession(options.root, manifest);
    const counts: Record<string, unknown>[] = [];
    try {
      for (const fixture of manifest.browser.fixtures) {
        const rendered = await newRenderPage(session);
        try {
          await renderFixture(rendered.page, fixture.id, fixture.source, 'classic', 'default');
          const sample = await sampleGeometry(rendered.page, manifest.browser.geometry);
          report.diagnostics.push(...auditGeometry(sample, fixture));
          counts.push({
            fixture: fixture.id,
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
