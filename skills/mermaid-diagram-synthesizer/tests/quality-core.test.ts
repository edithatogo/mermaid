import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GeometrySample } from '../scripts/lib/browser-contracts.js';
import { verifyQualityMatrix } from '../scripts/verify-quality-matrix.js';

const metadata = vi.hoisted(() => ({
  role: null as string | null,
  title: 'Audit title' as string | null,
  description: 'Audit description' as string | null,
  titleAssociated: true,
  descriptionAssociated: true,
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
      Promise.resolve({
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
    renderFixture: () => Promise.resolve(),
    sampleGeometry: () => Promise.resolve(sample),
  };
});
vi.mock('../scripts/lib/bundle-core.js', () => ({
  auditBundle: () => Promise.resolve({ diagnostics: [], measurements: {} }),
}));

class MetadataSvg {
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

async function auditRole(role: string | null) {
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
  return verifyQualityMatrix({ root, manifest: 'manifest.json', seed: 42 });
}

describe('quality matrix SVG role metadata with synthetic browser responses', () => {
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
