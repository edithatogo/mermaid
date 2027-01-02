import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GeometrySample } from '../scripts/lib/browser-contracts.js';
import { verifyQualityMatrix } from '../scripts/verify-quality-matrix.js';
import { verifySvgGeometry } from '../scripts/verify-svg-geometry.js';

const metadata = vi.hoisted(() => ({
  role: null as string | null,
  title: 'Audit title' as string | null,
  description: 'Audit description' as string | null,
  titleAssociated: true,
  descriptionAssociated: true,
  renderSeeds: [] as (number | undefined)[],
  launchFailure: false,
  sampleFailure: false,
}));

// Synthetic browser responses exercise the real quality gate's metadata check.
// They do not establish browser, axe, security, rendering, or bundle acceptance.
vi.mock('../scripts/lib/browser-core.js', () => {
  const sample: GeometrySample = {
    viewBox: { x: 0, y: 0, width: 100, height: 100 },
    nodes: [
      {
        id: 'node',
        nodeId: 'a',
        ancestors: [],
        polygon: [
          { x: 0, y: 0 },
          { x: 100, y: 0 },
          { x: 100, y: 100 },
          { x: 0, y: 100 },
        ],
        bounds: { minX: 0, minY: 0, maxX: 100, maxY: 100 },
        fill: 'rgb(255,255,255)',
        opacity: 1,
        approximate: false,
      },
    ],
    labels: [
      {
        id: 'label',
        nodeId: 'a',
        text: 'Input',
        polygon: [
          { x: 10, y: 10 },
          { x: 90, y: 10 },
          { x: 90, y: 30 },
          { x: 10, y: 30 },
        ],
        bounds: { minX: 10, minY: 10, maxX: 90, maxY: 30 },
        fill: 'rgb(0,0,0)',
        opacity: 1,
        fontSize: 16,
        fontWeight: 400,
      },
    ],
    edges: [],
    pageBackground: 'rgb(255,255,255)',
    svgBackground: 'rgb(255,255,255)',
    unsupported: [],
  };
  return {
    launchSession: () =>
      metadata.launchFailure
        ? Promise.reject(new Error('Browser launch unavailable'))
        : Promise.resolve({
            browser: { version: () => 'synthetic metadata test' },
            close: () => Promise.resolve(),
          }),
    newRenderPage: () =>
      Promise.resolve({
        page: {
          evaluate: (callback: (argument: unknown) => unknown, argument?: unknown) =>
            Promise.resolve(callback(argument)),
          addScriptTag: () => Promise.resolve(),
        },
        errors: [],
        dialogs: [],
        blockedRequests: [],
        close: () => Promise.resolve(),
      }),
    renderFixture: (
      _page: unknown,
      _id: string,
      _source: string,
      _look: string,
      _theme: string,
      _level?: string,
      seed?: number
    ) => {
      metadata.renderSeeds.push(seed);
      return Promise.resolve();
    },
    sampleGeometry: () =>
      metadata.sampleFailure
        ? Promise.reject(new Error('Geometry sampling unavailable'))
        : Promise.resolve(sample),
  };
});
vi.mock('../scripts/lib/bundle-core.js', () => ({
  auditBundle: () => Promise.resolve({ diagnostics: [], measurements: {} }),
}));

class MetadataSvg {
  outerHTML = '<svg xmlns="http://www.w3.org/2000/svg"><text>Input</text></svg>';

  getAttribute(name: string) {
    if (name === 'role') {
      return metadata.role;
    }
    if (name === 'aria-labelledby') {
      return metadata.titleAssociated ? 'fixture_title' : 'wrong_title';
    }
    if (name === 'aria-describedby') {
      return metadata.descriptionAssociated ? 'fixture_desc' : 'wrong_desc';
    }
    return null;
  }

  querySelector(selector: string) {
    if (selector === ':scope > title' && metadata.title !== null) {
      return { id: 'fixture_title', textContent: metadata.title };
    }
    if (selector === ':scope > desc' && metadata.description !== null) {
      return { id: 'fixture_desc', textContent: metadata.description };
    }
    return null;
  }
}

const directories: string[] = [];
beforeEach(() => {
  Object.assign(metadata, {
    role: null,
    title: 'Audit title',
    description: 'Audit description',
    titleAssociated: true,
    descriptionAssociated: true,
    renderSeeds: [],
    launchFailure: false,
    sampleFailure: false,
  });
  const svg = new MetadataSvg();
  vi.stubGlobal('SVGSVGElement', MetadataSvg);
  vi.stubGlobal('document', {
    querySelector: (selector: string) => (selector === '#fixture > svg' ? svg : null),
    querySelectorAll: () => [],
    getElementById: () => ({}),
  });
  vi.stubGlobal('window', {
    axe: { run: () => Promise.resolve({ violations: [], incomplete: [] }) },
    __conductorMermaid: { initialize: () => undefined },
  });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    callback(0);
    return 0;
  });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await Promise.all(
    directories.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});

async function auditRole(role: string | null, gate: 'quality' | 'geometry' = 'quality') {
  metadata.role = role;
  const root = await mkdtemp(path.join(os.tmpdir(), 'mermaid-role-metadata-'));
  directories.push(root);
  await writeFile(
    path.join(root, 'manifest.json'),
    JSON.stringify({
      schemaVersion: 1,
      diagramId: 'fixture',
      browser: {
        module: 'synthetic-browser-response.mjs',
        fixtures: [{ id: 'metadata', source: 'fixture' }],
        securityInputs: ['<img src=x onerror=alert(1)>', 'javascript:alert(1)', '__proto__'],
      },
    })
  );
  const verify = gate === 'quality' ? verifyQualityMatrix : verifySvgGeometry;
  return verify({ root, manifest: 'manifest.json', seed: 42 });
}

describe('quality matrix SVG role metadata with synthetic browser responses', () => {
  it('retains each quality render and its sampled geometry before auditing', async () => {
    const report = await auditRole('graphics-document');
    expect(report.status).toBe('pass');
    const root = directories.at(-1)!;
    const cells = report.measurements.cells as Record<string, unknown>[];
    const paths: string[] = [];
    for (const cell of cells) {
      const capture = cell.capture as {
        svg: { path: string; sha256: string; bytes: number };
        sample?: { path: string; sha256: string; bytes: number };
        input: { fixture: string; source: string; handDrawnSeed: number };
      };
      expect(capture).toBeDefined();
      expect(capture.input).toMatchObject({
        fixture: 'metadata',
        source: 'fixture',
        handDrawnSeed: 42,
      });
      expect(capture.svg.path).toMatch(/^conductor\/\.runtime\/browser-evidence\//);
      const svg = await readFile(path.join(root, capture.svg.path));
      expect(svg.toString()).toBe(new MetadataSvg().outerHTML);
      expect(capture.svg.bytes).toBe(svg.length);
      expect(capture.svg.sha256).toBe(createHash('sha256').update(svg).digest('hex'));
      expect(capture.sample).toBeDefined();
      const sample = await readFile(path.join(root, capture.sample!.path));
      expect(JSON.parse(sample.toString()).labels[0].text).toBe('Input');
      expect(capture.sample!.bytes).toBe(sample.length);
      expect(capture.sample!.sha256).toBe(createHash('sha256').update(sample).digest('hex'));
      paths.push(capture.svg.path, capture.sample!.path);
    }
    expect(paths).toHaveLength(16);
    expect(new Set(paths).size).toBe(paths.length);
  });

  it.each(['quality', 'geometry'] as const)(
    'retains the actual %s SVG when geometry sampling fails',
    async (gate) => {
      metadata.sampleFailure = true;
      const report = await auditRole('graphics-document', gate);
      expect(report.status).toBe(gate === 'quality' ? 'fail' : 'blocked');
      const root = directories.at(-1)!;
      const records = (
        gate === 'quality' ? report.measurements.cells : report.measurements.fixtures
      ) as Record<string, unknown>[];
      expect(records).toHaveLength(gate === 'quality' ? 8 : 1);
      for (const record of records) {
        const capture = record.capture as {
          svg: { path: string; sha256: string };
          sample?: unknown;
        };
        expect(capture).toBeDefined();
        expect(capture.sample).toBeUndefined();
        const svg = await readFile(path.join(root, capture.svg.path));
        expect(svg.toString()).toBe(new MetadataSvg().outerHTML);
        expect(capture.svg.sha256).toBe(createHash('sha256').update(svg).digest('hex'));
      }
      expect(
        report.diagnostics.some((finding) => finding.message === 'Geometry sampling unavailable')
      ).toBe(true);
    }
  );

  it.each(['quality', 'geometry'] as const)(
    'retains the declared seed when the %s browser cannot launch',
    async (gate) => {
      metadata.launchFailure = true;
      const report = await auditRole('graphics-document', gate);
      expect(report.status).toBe('blocked');
      expect(report.measurements.handDrawnSeed).toBe(42);
      expect(metadata.renderSeeds).toEqual([]);
    }
  );

  it('forwards and reports the declared seed for every quality and security render', async () => {
    const report = await auditRole('graphics-document');
    expect(report.status).toBe('pass');
    expect(metadata.renderSeeds).toHaveLength(14);
    expect(metadata.renderSeeds.every((seed) => seed === 42)).toBe(true);
    expect(report.measurements.handDrawnSeed).toBe(42);
    const cells = report.measurements.cells as Record<string, unknown>[];
    expect(cells).toHaveLength(8);
    expect(cells.every((cell) => cell.handDrawnSeed === 42)).toBe(true);
  });

  it('forwards and reports the declared seed in the geometry gate', async () => {
    const report = await auditRole('graphics-document', 'geometry');
    expect(report.status).toBe('pass');
    expect(metadata.renderSeeds).toEqual([42]);
    expect(report.measurements.handDrawnSeed).toBe(42);
  });

  it.each([
    'graphics-document',
    'graphics-document document',
    'graphics-document img',
    'graphics-document\tdocument',
    'graphics-document\ndocument',
    'graphics-document\rdocument',
    'graphics-document\fdocument',
    ' \t\r\n\fgraphics-document \t\r\n\fdocument \t\r\n\f',
  ])('accepts primary graphics-document in %j', async (role) => {
    const report = await auditRole(role);
    expect(report.diagnostics).toEqual([]);
    expect(report.status).toBe('pass');
    expect(report.measurements.expectedCells).toBe(8);
    expect(report.measurements.cells).toHaveLength(8);
  });

  it.each([
    null,
    '',
    ' \t\r\n\f',
    'img',
    'document',
    'presentation',
    'none',
    'graphics-object',
    'graphics-symbol',
    'img graphics-document',
    'document graphics-document document',
    'presentation graphics-document',
    'none graphics-document',
    'button graphics-document',
    'unknown-role graphics-document',
    'widget graphics-document',
    'GRAPHICS-DOCUMENT',
    'Graphics-document document',
    'graphics-documentation',
    'prefix-graphics-document',
    'graphics-document-extra',
    'graphics-document\u00a0document',
    'graphics-document\u2003document',
    'graphics-document\vdocument',
    'graphics-document\ufeffdocument',
    '\u00a0graphics-document document',
    '\vgraphics-document document',
    '\ufeffgraphics-document document',
    'graphics-document\u00a0',
  ])('rejects absent, reordered, or malformed role %j', async (role) => {
    const report = await auditRole(role);
    expect(report.status).toBe('fail');
    expect(report.diagnostics.map((failure) => failure.code)).toEqual(
      Array(8).fill('SVG_ACCESSIBILITY_METADATA')
    );
    expect(report.diagnostics.every((failure) => failure.details?.role === role)).toBe(true);
  });

  it.each([
    { name: 'missing title', change: { title: null } },
    { name: 'empty title', change: { title: '' } },
    { name: 'missing description', change: { description: null } },
    { name: 'empty description', change: { description: '' } },
    { name: 'title association', change: { titleAssociated: false } },
    { name: 'description association', change: { descriptionAssociated: false } },
  ])('retains the $name check with the fallback role', async ({ change }) => {
    Object.assign(metadata, change);
    const report = await auditRole('graphics-document document');
    expect(report.status).toBe('fail');
    expect(report.diagnostics.map((failure) => failure.code)).toEqual(
      Array(8).fill('SVG_ACCESSIBILITY_METADATA')
    );
  });
});
