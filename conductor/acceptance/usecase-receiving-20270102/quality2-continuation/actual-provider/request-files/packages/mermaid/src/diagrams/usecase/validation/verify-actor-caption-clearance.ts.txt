// Native production regression: only the basic example's direction changes to TB.
// Run from the repository root: evidence directory, production manifest, look and theme.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import {
  validateBrowserManifest,
  type BrowserManifest,
} from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/browser-contracts.js';
import {
  launchSession,
  newRenderPage,
  renderFixture,
  sampleGeometry,
  type BrowserSession,
  type RenderPage,
} from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/browser-core.js';
import type { BundleSnapshot } from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/bundle-core.js';
import { existingWithinRoot } from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/gate.js';
import { auditGeometry } from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/geometry-core.js';
import { auditContrast } from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/quality-core.js';
import { nativeExamples } from './native-examples.js';
import documentationInventory from './documentation-examples.json' with { type: 'json' };

const sha256 = (value: Uint8Array | string): string =>
  createHash('sha256').update(value).digest('hex');

export function captionManifest(manifest: BrowserManifest): BrowserManifest {
  const expected = nativeExamples.find((fixture) => fixture.id === '01-basic-use-cases')!;
  const actual = manifest.browser.fixtures.find((fixture) => fixture.id === expected.id);
  if (!actual || !isDeepStrictEqual(actual, expected)) {
    throw new Error('Caption clearance requires the unchanged native basic production fixture.');
  }
  return {
    ...manifest,
    browser: {
      ...manifest.browser,
      fixtures: [
        {
          ...actual,
          id: actual.id + '-TB',
          source: actual.source.replace('direction LR', 'direction TB'),
        },
      ],
    },
  };
}

export async function bindCaptionModule(root: string, manifest: BrowserManifest) {
  if (!manifest.bundle) {
    throw new Error('Caption clearance requires an actual captured candidate snapshot.');
  }
  const filename = await existingWithinRoot(root, manifest.browser.module);
  const bytes = await readFile(filename);
  const moduleSha256 = sha256(bytes);
  const snapshotBytes = await readFile(await existingWithinRoot(root, manifest.bundle.candidate));
  const candidate = JSON.parse(snapshotBytes.toString('utf8')) as BundleSnapshot;
  if (
    candidate.schemaVersion !== 1 ||
    !candidate.entry ||
    !candidate.outputs?.[candidate.entry] ||
    typeof candidate.build?.tool !== 'string' ||
    !candidate.build.tool ||
    typeof candidate.build.version !== 'string' ||
    !candidate.build.version ||
    typeof candidate.build.sourceRevision !== 'string' ||
    !candidate.build.sourceRevision ||
    !/^[\da-f]{64}$/.test(candidate.build.optionsHash)
  ) {
    throw new Error('Caption clearance requires a valid captured candidate entry.');
  }
  if ((await existingWithinRoot(root, candidate.entry)) !== filename) {
    throw new Error('Caption module differs from the captured candidate entry.');
  }
  const captured = candidate.outputs[candidate.entry];
  if (captured.sha256 !== moduleSha256 || captured.bytes !== bytes.length) {
    throw new Error('Caption module changed after candidate capture.');
  }
  for (const [outputPath, output] of Object.entries(candidate.outputs)) {
    if (
      !Number.isSafeInteger(output.bytes) ||
      output.bytes < 0 ||
      !/^[\da-f]{64}$/.test(output.sha256) ||
      !Array.isArray(output.imports) ||
      !Array.isArray(output.modules) ||
      output.modules.some((name) => typeof name !== 'string') ||
      output.imports.some(
        (item) => typeof item.path !== 'string' || !['static', 'dynamic'].includes(item.kind)
      )
    ) {
      throw new Error('Caption clearance requires complete captured candidate output records.');
    }
    const actual = await readFile(await existingWithinRoot(root, outputPath));
    if (actual.length !== output.bytes || sha256(actual) !== output.sha256) {
      throw new Error(`Candidate output changed after capture: ${outputPath}`);
    }
  }
  return {
    module: manifest.browser.module,
    moduleSha256,
    candidateSnapshot: manifest.bundle.candidate,
    candidateSnapshotSha256: sha256(snapshotBytes),
    sourceRevision: candidate.build.sourceRevision,
  };
}

export function canonicalDocumentationSources(markdown: string): string[] {
  const sources = [...markdown.matchAll(/^```mermaid-example[^\n]*\r?\n([\S\s]*?)\r?\n```$/gm)].map(
    ([, source]) => source
  );
  if (
    sources.length !== 24 ||
    sources.length !== documentationInventory.expectedCount ||
    documentationInventory.snippets.length !== 24 ||
    sources.some(
      (source, index) =>
        documentationInventory.snippets[index].index !== index ||
        sha256(source) !== documentationInventory.snippets[index].sha256
    )
  ) {
    throw new Error(
      'Canonical documentation must contain the exact 24 independently bound snippets.'
    );
  }
  return sources;
}

export async function renderCanonicalDocs(
  root: string,
  session: BrowserSession,
  out: string,
  look: string,
  theme: string
) {
  const filename = 'packages/mermaid/src/docs/syntax/usecase.md';
  const markdown = await readFile(await existingWithinRoot(root, filename), 'utf8');
  const sources = canonicalDocumentationSources(markdown);
  const folder = path.join(out, 'documentation');
  await mkdir(folder, { recursive: true });
  const cases: Record<string, unknown>[] = [];
  for (const [index, source] of sources.entries()) {
    const id = `usecase-doc-example-${index}`;
    const rendered = await newRenderPage(session);
    const result: Record<string, unknown> = { id, sourceSha256: sha256(source), passed: false };
    try {
      await renderFixture(rendered.page, id, source, look, theme);
      const svg = await rendered.page.evaluate(() => {
        const element = document.querySelector('#fixture > svg');
        if (!(element instanceof SVGSVGElement)) {
          throw new Error('Documentation example did not render an SVG.');
        }
        return element.outerHTML;
      });
      await writeFile(path.join(folder, id + '.mmd'), source);
      await writeFile(path.join(folder, id + '.svg'), svg);
      result.svgSha256 = sha256(svg);
      result.passed =
        rendered.errors.length === 0 &&
        rendered.dialogs.length === 0 &&
        rendered.blockedRequests.length === 0;
    } catch (error) {
      result.error = String(error);
    } finally {
      Object.assign(result, {
        errors: rendered.errors,
        dialogs: rendered.dialogs,
        blockedRequests: rendered.blockedRequests,
      });
      cases.push(result);
      await rendered.close();
    }
  }
  return {
    filename,
    sha256: sha256(markdown),
    expected: sources.length,
    rendered: cases.filter((entry) => entry.passed).length,
    cases,
  };
}

export const sampleActorCaptionClearance = (page: RenderPage['page']) =>
  page.evaluate(() => {
    const svg = document.querySelector('#fixture svg');
    if (!(svg instanceof SVGSVGElement)) {
      throw new Error('Missing actual SVG');
    }
    const labels = [...svg.querySelectorAll('[data-label-placement="external"]')].map((label) => ({
      id: label.closest('[data-node-id]')?.getAttribute('data-node-id'),
      text: label.textContent,
      rect: label.getBoundingClientRect(),
    }));
    if (
      labels.length !== 2 ||
      labels
        .map((label) => label.text)
        .sort()
        .join('|') !== 'Administrator|Customer'
    ) {
      throw new Error('Both exact visible actor captions must remain selected');
    }
    const paths = svg.querySelectorAll<SVGPathElement>('path[data-edge]');
    if (paths.length !== 3) {
      throw new Error('All three native relationship paths must remain selected');
    }
    const crossings = [];
    for (const paintedPath of paths) {
      const matrix = paintedPath.getScreenCTM();
      const length = paintedPath.getTotalLength();
      if (!matrix) {
        throw new Error('Missing actual path transform');
      }
      // The matrix norm bounds the greatest scale under rotation, skew and nonuniform scale.
      const scale = Math.hypot(matrix.a, matrix.b, matrix.c, matrix.d);
      const steps = Math.max(1, Math.ceil((length * scale) / 0.25));
      const samplingError = (length * scale) / (2 * steps);
      const style = getComputedStyle(paintedPath);
      const strokeScale = style.vectorEffect === 'non-scaling-stroke' ? 1 : scale;
      const strokeRadius = (Number.parseFloat(style.strokeWidth) * strokeScale) / 2;
      const clearance = 2 + strokeRadius + samplingError;
      if (!Number.isFinite(clearance) || !Number.isFinite(steps)) {
        throw new Error('Non-finite painted path dimensions');
      }
      for (const label of labels) {
        for (let index = 0; index <= steps; index++) {
          const point = paintedPath
            .getPointAtLength((index * length) / steps)
            .matrixTransform(matrix);
          const r = label.rect;
          if (
            point.x > r.left - clearance &&
            point.x < r.right + clearance &&
            point.y > r.top - clearance &&
            point.y < r.bottom + clearance
          ) {
            crossings.push({
              edge: paintedPath.id,
              node: label.id,
              label: label.text,
              at: { x: point.x, y: point.y },
              clearancePx: 2,
              strokeRadius,
              samplingError,
            });
            break;
          }
        }
      }
    }
    return crossings;
  });

export async function runActorCaptionClearance(): Promise<void> {
  const root = process.cwd();
  const [out, manifestPath, look, theme] = process.argv.slice(2);
  if (!out || !manifestPath || !['classic', 'handDrawn'].includes(look)) {
    throw new Error(
      'Provide evidence directory, production manifest, classic/handDrawn and theme.'
    );
  }
  if (!['default', 'dark', 'forest', 'neutral'].includes(theme)) {
    throw new Error('Theme must be default, dark, forest or neutral.');
  }
  const manifestBytes = await readFile(await existingWithinRoot(root, manifestPath));
  const production = validateBrowserManifest(JSON.parse(manifestBytes.toString('utf8')));
  const binding = await bindCaptionModule(root, production);
  const manifest = captionManifest(production);
  const fixture = manifest.browser.fixtures[0];
  await mkdir(out, { recursive: true });
  const report: Record<string, unknown> = {
    schemaVersion: 1,
    gate: 'usecase-actor-caption-clearance',
    fixture: fixture.id,
    look,
    theme,
    manifest: manifestPath,
    manifestSha256: sha256(manifestBytes),
    binding,
    browserVersion: null,
    sourceSha256: sha256(fixture.source),
    sampling: {
      maximumStepCssPx: 0.25,
      minimumClearanceCssPx: 2,
      method:
        'Actual SVG path arc length and screen CTM; text bounding rectangles expanded by stroke radius and half-step error.',
    },
  };
  let passed = false;
  let session: BrowserSession | undefined;
  let rendered: RenderPage | undefined;
  const failures: unknown[] = [];
  const cleanupErrors: { resource: 'page' | 'session'; error: string }[] = [];
  try {
    session = await launchSession(root, manifest);
    report.browserVersion = session.browser.version();
    rendered = await newRenderPage(session);
    await renderFixture(rendered.page, fixture.id, fixture.source, look, theme);
    const markup = await rendered.page.evaluate(() => {
      const svg = document.querySelector('#fixture svg');
      if (!(svg instanceof SVGSVGElement)) {
        throw new Error('Missing actual SVG');
      }
      return svg.outerHTML;
    });
    await writeFile(path.join(out, fixture.id + '.svg'), markup);
    await rendered.page.screenshot({ path: path.join(out, fixture.id + '.png'), fullPage: true });
    const sample = await sampleGeometry(rendered.page, manifest.browser.geometry);
    const geometry = auditGeometry(sample, fixture);
    const contrast = auditContrast(sample);
    const externalLabelCrossings = await sampleActorCaptionClearance(rendered.page);
    Object.assign(report, { sample, geometry, contrast, externalLabelCrossings });
    const documentation = await renderCanonicalDocs(root, session, out, look, theme);
    report.documentation = documentation;
    passed =
      geometry.length === 0 &&
      contrast.diagnostics.length === 0 &&
      externalLabelCrossings.length === 0 &&
      rendered.errors.length === 0 &&
      rendered.dialogs.length === 0 &&
      rendered.blockedRequests.length === 0 &&
      documentation.expected === 24 &&
      documentation.rendered === 24;
  } catch (error) {
    passed = false;
    report.error = String(error);
    failures.push(error);
  } finally {
    // Close each acquired resource independently before finalizing the receipt.
    try {
      await rendered?.close();
    } catch (error) {
      passed = false;
      failures.push(error);
      cleanupErrors.push({ resource: 'page', error: String(error) });
    }
    try {
      await session?.close();
    } catch (error) {
      passed = false;
      failures.push(error);
      cleanupErrors.push({ resource: 'session', error: String(error) });
    }
    Object.assign(report, {
      passed,
      errors: rendered?.errors ?? [],
      dialogs: rendered?.dialogs ?? [],
      blockedRequests: rendered?.blockedRequests ?? [],
      cleanupErrors,
      completedAt: new Date().toISOString(),
    });
    try {
      await writeFile(path.join(out, 'summary.json'), JSON.stringify(report, null, 2) + '\n');
    } catch (error) {
      passed = false;
      report.passed = false;
      report.summaryWriteError = String(error);
      failures.push(error);
    }
  }
  process.exitCode = passed ? 0 : 1;
  process.stdout.write(
    JSON.stringify({ gate: report.gate, fixture: fixture.id, look, theme, passed }) + '\n'
  );
  if (failures.length === 1) {
    throw failures[0];
  }
  if (failures.length > 1) {
    throw new AggregateError(failures, 'Actor caption clearance failed during work or cleanup.');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await runActorCaptionClearance();
}
