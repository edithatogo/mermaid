import { mkdtemp, readFile, writeFile, rm, mkdir } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { afterEach, describe, expect, it } from 'vitest';
import {
  composite,
  contrastRatio,
  hasGraphicsDocumentRole,
  parseColor,
  relativeLuminance,
} from '../scripts/lib/quality-core.js';
import {
  auditBundle,
  captureEsbuildSnapshot,
  type BundleSnapshot,
} from '../scripts/lib/bundle-core.js';
import { verifySvgGeometry } from '../scripts/verify-svg-geometry.js';
import { verifyQualityMatrix } from '../scripts/verify-quality-matrix.js';
import type { BrowserCapture } from '../scripts/lib/browser-evidence.js';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((name) => rm(name, { recursive: true, force: true }))
  );
});
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
async function workspace() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mermaid-browser-'));
  directories.push(root);
  return root;
}
async function bundleFixture(root: string) {
  await writeFile(
    path.join(root, 'diagram.mjs'),
    'export const diagram = { name: "sample", nodes: [1,2,3] };\n'
  );
  await writeFile(
    path.join(root, 'detector.mjs'),
    'export const detector = { id: "sample", load: () => import("./diagram.mjs") };\n'
  );
  await writeFile(path.join(root, 'before.mjs'), 'export const registry = [];\n');
  await writeFile(
    path.join(root, 'after.mjs'),
    'import { detector } from "./detector.mjs"; export const registry = [detector];\n'
  );
  for (const name of ['before', 'after']) {
    const result = await build({
      absWorkingDir: root,
      entryPoints: [`${name}.mjs`],
      outdir: `dist-${name}`,
      bundle: true,
      format: 'esm',
      splitting: true,
      minify: true,
      metafile: true,
      write: true,
    });
    await writeFile(path.join(root, `${name}.meta.json`), JSON.stringify(result.metafile));
    await captureEsbuildSnapshot({
      root,
      metafile: `${name}.meta.json`,
      entry: `dist-${name}/${name}.js`,
      build: {
        tool: 'esbuild',
        version: 'test',
        optionsHash: sha256('same options'),
        sourceRevision: name,
      },
      output: `${name}.snapshot.json`,
    });
  }
  return {
    baseline: 'before.snapshot.json',
    candidate: 'after.snapshot.json',
    diagramModule: 'diagram.mjs',
    detectorModule: 'detector.mjs',
  };
}

describe('SVG accessibility role fallback lists', () => {
  it.each([
    'graphics-document',
    'graphics-document document',
    '  graphics-document  document  ',
    'graphics-document\tdocument',
    'graphics-document\ndocument',
  ])('accepts the required primary role in %j', (role) => {
    expect(hasGraphicsDocumentRole(role)).toBe(true);
  });
  it.each([
    null,
    '',
    ' ',
    'document',
    'document graphics-document',
    'img graphics-document',
    'graphics-documentary',
    'GRAPHICS-DOCUMENT',
    'unknown graphics-document',
    'graphics-document\u00a0document',
    '\u00a0graphics-document',
    'graphics-document\vdocument',
  ])('rejects a missing or different primary role in %j', (role) => {
    expect(hasGraphicsDocumentRole(role)).toBe(false);
  });
});

describe('contrast and bundle assurance', () => {
  it('matches WCAG reference ratios and alpha composition', () => {
    expect(contrastRatio(parseColor('rgb(0,0,0)'), parseColor('rgb(255,255,255)'))).toBe(21);
    expect(relativeLuminance(parseColor('rgb(255 255 255)'))).toBe(1);
    expect(composite(parseColor('rgba(0,0,0,0.5)'), parseColor('rgb(255,255,255)'))).toEqual({
      r: 0.5,
      g: 0.5,
      b: 0.5,
      a: 1,
    });
    expect(() => parseColor('url(#gradient)')).toThrow('Unsupported');
  });
  it('measures a real esbuild lazy import closure and rejects artifact tampering', async () => {
    const root = await workspace();
    const config = await bundleFixture(root);
    expect((await auditBundle(root, config)).diagnostics).toEqual([]);
    await writeFile(path.join(root, 'dist-after/after.js'), 'tampered');
    await expect(auditBundle(root, config)).rejects.toThrow('changed after capture');
  });
  it('rejects a transitive eager implementation even when entry delta is small', async () => {
    const root = await workspace();
    const config = await bundleFixture(root);
    const candidate = JSON.parse(
      await readFile(path.join(root, config.candidate), 'utf8')
    ) as BundleSnapshot;
    candidate.outputs[candidate.entry].modules.push('diagram.mjs');
    await writeFile(path.join(root, config.candidate), JSON.stringify(candidate));
    expect(
      (await auditBundle(root, config)).diagnostics.some(
        (failure) => failure.code === 'EAGER_DIAGRAM_IMPORT'
      )
    ).toBe(true);
  });
  it('does not pass absent baseline evidence', async () =>
    expect((await auditBundle('.', undefined)).diagnostics[0].code).toBe(
      'MISSING_BUNDLE_BASELINE'
    ));
  it('enforces the strict fewer-than-500 byte boundary', async () => {
    const root = await workspace();
    const config = await bundleFixture(root);
    const measurement = await auditBundle(root, config);
    const candidate = JSON.parse(
      await readFile(path.join(root, config.candidate), 'utf8')
    ) as BundleSnapshot;
    const artifact = candidate.outputs[candidate.entry];
    const original = await readFile(path.join(root, candidate.entry), 'utf8');
    const padding = 500 - Number(measurement.measurements.addedBytes);
    const contents = original + ' '.repeat(padding);
    await writeFile(path.join(root, candidate.entry), contents);
    artifact.bytes = Buffer.byteLength(contents);
    artifact.sha256 = sha256(contents);
    await writeFile(path.join(root, config.candidate), JSON.stringify(candidate));
    const audited = await auditBundle(root, config);
    expect(audited.measurements.addedBytes).toBe(500);
    expect(audited.diagnostics.some((failure) => failure.code === 'CORE_BUNDLE_BUDGET')).toBe(true);
  });
});

describe.runIf(process.env.RUN_BROWSER_TESTS === '1')('live Chromium browser fixture', () => {
  it('audits actual edge/title owners and transformed viewport clipping without excluding text', async () => {
    const root = await workspace();
    const fixtureModule = fileURLToPath(
      new URL('./fixtures/browser/fixture-runtime.mjs', import.meta.url)
    );
    await writeFile(path.join(root, 'runtime.mjs'), await readFile(fixtureModule));
    const variants = [
      'ok',
      'skew',
      'unbound-edge',
      'clipped-edge',
      'clipped-title',
      'node-overlap',
      'label-overlap',
      'slice',
      'skew-clipped',
    ];
    await writeFile(
      path.join(root, 'manifest.json'),
      JSON.stringify({
        schemaVersion: 1,
        diagramId: 'fixture',
        browser: {
          module: 'runtime.mjs',
          fixtures: variants.map((id) => ({
            id,
            source: `fixture owners ${id === 'ok' ? '' : id}`,
            minNodes: 2,
            minLabels: 4,
            minEdges: 1,
          })),
        },
      })
    );
    const report = await verifySvgGeometry({ root, manifest: 'manifest.json', seed: 42 });
    const failures = (id: string) =>
      report.diagnostics.filter((failure) => failure.details?.fixture === id);
    expect(report.status).toBe('fail');
    expect(failures('ok')).toEqual([]);
    expect(failures('skew')).toEqual([]);
    expect(failures('unbound-edge').some((failure) => failure.code === 'UNBOUND_LABEL')).toBe(true);
    for (const variant of ['clipped-edge', 'clipped-title', 'slice', 'skew-clipped']) {
      expect(
        failures(variant).some((failure) => failure.code === 'LABEL_VIEWPORT_OVERFLOW'),
        variant
      ).toBe(true);
    }
    expect(failures('node-overlap').some((failure) => failure.code === 'LABEL_NODE_OVERLAP')).toBe(
      true
    );
    expect(failures('label-overlap').some((failure) => failure.code === 'LABEL_OVERLAP')).toBe(
      true
    );
    const measurements = report.measurements.fixtures as (Record<string, unknown> & {
      capture: BrowserCapture;
      handDrawnSeed: number;
    })[];
    expect(
      measurements.map(({ capture, handDrawnSeed, ...geometry }) => {
        expect(handDrawnSeed).toBe(42);
        expect(capture).toBeDefined();
        return geometry;
      })
    ).toEqual(
      variants.map((fixture) => ({
        fixture,
        nodes: 2,
        labels: 4,
        labelTexts: ['Input', 'Output', 'Next', 'Diagram title'],
        edges: 1,
        approximatedOutlines: 0,
      }))
    );
    expect(report.measurements.handDrawnSeed).toBe(42);
    const captureDirectory = report.measurements.browserEvidenceDirectory;
    if (typeof captureDirectory !== 'string') {
      throw new TypeError('Geometry report must identify its retained capture directory.');
    }
    for (const [index, measurement] of measurements.entries()) {
      const fixture = variants[index];
      const capture = measurement.capture;
      const prefix = `${captureDirectory}/${index}`;
      expect(capture.input).toEqual({
        fixture,
        source: `fixture owners ${fixture === 'ok' ? '' : fixture}`,
        look: 'classic',
        theme: 'default',
        handDrawnSeed: 42,
      });
      expect(capture.manifestPath).toBe(`${prefix}.capture.json`);
      expect(JSON.parse(await readFile(path.join(root, capture.manifestPath), 'utf8'))).toEqual(
        capture
      );
      expect(capture.svg.path).toBe(`${prefix}.svg`);
      expect(capture.sample).toBeDefined();
      expect(capture.sample!.path).toBe(`${prefix}.sample.json`);
      for (const retained of [capture.svg, capture.sample!]) {
        const content = await readFile(path.join(root, retained.path), 'utf8');
        expect(retained.bytes).toBe(Buffer.byteLength(content, 'utf8'));
        expect(retained.sha256).toBe(sha256(content));
      }
    }
  }, 60000);

  it('does not admit invalid non-node owner annotations in actual SVG text', async () => {
    const root = await workspace();
    await writeFile(
      path.join(root, 'runtime.mjs'),
      await readFile(
        fileURLToPath(new URL('./fixtures/browser/fixture-runtime.mjs', import.meta.url))
      )
    );
    for (const variant of [
      'missing-edge',
      'wrong-root',
      'unknown-owner',
      'conflicting-node',
      'duplicate-edge',
    ]) {
      await writeFile(
        path.join(root, 'manifest.json'),
        JSON.stringify({
          schemaVersion: 1,
          diagramId: 'fixture',
          browser: {
            module: 'runtime.mjs',
            fixtures: [
              {
                id: variant,
                source: `fixture owners ${variant}`,
                minNodes: 2,
                minLabels: 4,
                minEdges: 1,
              },
            ],
          },
        })
      );
      const report = await verifySvgGeometry({ root, manifest: 'manifest.json', seed: 42 });
      expect(['fail', 'blocked'], variant).toContain(report.status);
      expect(
        report.diagnostics.some((failure) => failure.message.includes('INVALID_LABEL_OWNER')),
        variant
      ).toBe(true);
    }
  }, 60000);

  it('runs geometry positives and negative cases in Chromium', async () => {
    const root = await workspace();
    const fixtureModule = fileURLToPath(
      new URL('./fixtures/browser/fixture-runtime.mjs', import.meta.url)
    );
    await writeFile(path.join(root, 'runtime.mjs'), await readFile(fixtureModule));
    const manifest = {
      schemaVersion: 1,
      diagramId: 'fixture',
      browser: {
        module: 'runtime.mjs',
        fixtures: [
          { id: 'ok', source: 'fixture', minEdges: 1 },
          { id: 'clip', source: 'fixture clipping' },
          { id: 'overlap', source: 'fixture overlap' },
          { id: 'drift', source: 'fixture drift' },
        ],
      },
    };
    await writeFile(path.join(root, 'manifest.json'), JSON.stringify(manifest));
    const report = await verifySvgGeometry({
      root,
      manifest: 'manifest.json',
      seed: 42,
    });
    expect(report.status).toBe('fail');
    const codes = report.diagnostics.map((failure) => failure.code);
    expect(codes).toContain('LABEL_OVERFLOW');
    expect(codes).toContain('NODE_OVERLAP');
    expect(codes).toContain('EDGE_ENDPOINT_DRIFT');
    expect(report.diagnostics.filter((failure) => failure.details?.fixture === 'ok')).toEqual([]);
  }, 60000);
  it('runs all eight quality cells and both security levels with real bundle evidence', async () => {
    const root = await workspace();
    const config = await bundleFixture(root);
    const fixtureModule = fileURLToPath(
      new URL('./fixtures/browser/fixture-runtime.mjs', import.meta.url)
    );
    await writeFile(path.join(root, 'runtime.mjs'), await readFile(fixtureModule));
    await mkdir(path.join(root, 'reports'));
    const manifest = {
      schemaVersion: 1,
      diagramId: 'fixture',
      browser: {
        module: 'runtime.mjs',
        fixtures: [{ id: 'normal', source: 'fixture', minEdges: 1 }],
        securityInputs: ['<img src=x onerror=alert(1)>', 'javascript:alert(1)', '__proto__'],
      },
      bundle: config,
    };
    await writeFile(path.join(root, 'manifest.json'), JSON.stringify(manifest));
    const report = await verifyQualityMatrix({
      root,
      manifest: 'manifest.json',
      report: 'reports/quality.json',
      seed: 42,
    });
    expect(report.diagnostics).toEqual([]);
    expect(report.status).toBe('pass');
    expect(report.measurements.expectedCells).toBe(8);
    expect(report.measurements.cells).toHaveLength(8);
  }, 120000);
  it('rejects low contrast and executed event handlers', async () => {
    const root = await workspace();
    const config = await bundleFixture(root);
    await writeFile(
      path.join(root, 'runtime.mjs'),
      await readFile(
        fileURLToPath(new URL('./fixtures/browser/fixture-runtime.mjs', import.meta.url))
      )
    );
    await writeFile(
      path.join(root, 'manifest.json'),
      JSON.stringify({
        schemaVersion: 1,
        diagramId: 'fixture',
        browser: {
          module: 'runtime.mjs',
          fixtures: [
            { id: 'low', source: 'fixture contrast' },
            { id: 'role', source: 'fixture wrong-role' },
          ],
          securityInputs: [
            'unsafe:<img src=x onerror=alert(1)>',
            'javascript:alert(1)',
            '__proto__',
          ],
        },
        bundle: config,
      })
    );
    const report = await verifyQualityMatrix({
      root,
      manifest: 'manifest.json',
      seed: 42,
    });
    expect(report.status).toBe('fail');
    expect(report.diagnostics.some((failure) => failure.code === 'TEXT_CONTRAST')).toBe(true);
    expect(
      report.diagnostics.some((failure) => failure.code === 'SVG_ACCESSIBILITY_METADATA')
    ).toBe(true);
    expect(report.diagnostics.some((failure) => failure.code === 'ACTIVE_CONTENT')).toBe(true);
  }, 120000);
});
