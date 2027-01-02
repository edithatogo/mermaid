import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserSession } from '../scripts/lib/browser-core.js';
import { verifyQualityMatrix } from '../scripts/verify-quality-matrix.js';

const state = vi.hoisted(() => ({
  active: 0,
  maximum: 0,
  attempts: 0,
  failure: '',
  events: [] as string[],
  rendered: [] as { id: string; source: string; look: string; theme: string; seed?: number }[],
  finished: [] as string[],
  retained: [] as string[],
  sampled: [] as string[],
}));
type SyntheticPage = { id: string; ordinal: number };

// These stand-ins test scheduling and failure propagation, not acceptance.
// No security source or configuration callback is evaluated by these pages.
vi.mock('../scripts/lib/browser-core.js', () => ({
  launchSession: () =>
    Promise.resolve({
      browser: { version: () => 'synthetic scheduling test' },
      close: () => {
        state.events.push(`session-close:${state.active}`);
        state.active = 0;
        return Promise.resolve();
      },
    }),
  newRenderPage: () => {
    const ordinal = state.attempts++;
    if (ordinal === 0 && state.failure === 'setup') {
      return Promise.reject(new Error('setup failed'));
    }
    state.active++;
    state.maximum = Math.max(state.maximum, state.active);
    if (ordinal === 0 && state.failure === 'setup-close') {
      const original = new Error('setup failed');
      return Promise.reject(
        new AggregateError([original, new Error('cleanup failed')], 'Setup and cleanup failed', {
          cause: original,
        })
      );
    }
    const page = {
      id: '',
      ordinal,
      evaluate: (callback: () => unknown) => {
        const source = callback.toString();
        if (source.includes('axeRuntime')) {
          return Promise.resolve({ violations: [], incomplete: [] });
        }
        if (source.includes('Missing SVG.')) {
          return Promise.resolve({
            role: 'graphics-document',
            title: 'Title',
            description: 'Description',
            titleAssociated: true,
            descriptionAssociated: true,
          });
        }
        state.events.push('security');
        return Promise.resolve({ rejected: false, polluted: false, before: [], after: [] });
      },
      addScriptTag: () => Promise.resolve(),
    };
    return Promise.resolve({
      page,
      errors: [],
      dialogs: [],
      blockedRequests: [],
      close: async () => {
        if (ordinal === 1 && state.failure === 'close') {
          await delay(15);
        }
        state.events.push(`close:${page.id || 'security'}`);
        if (ordinal === 0 && state.failure === 'close') {
          throw new Error('close failed');
        }
        state.active--;
      },
    });
  },
  renderFixture: async (
    page: SyntheticPage,
    id: string,
    source: string,
    look: string,
    theme: string,
    _level?: string,
    seed?: number
  ) => {
    page.id = id;
    state.rendered.push({ id, source, look, theme, seed });
    if (page.ordinal === 0) {
      await delay(5);
      if (state.failure === 'render') {
        throw new Error('render failed');
      }
    }
    state.finished.push(id);
  },
  sampleGeometry: (page: SyntheticPage) => {
    if (state.failure === 'sample' && page.ordinal === 0) {
      return Promise.reject(new Error('sample failed'));
    }
    return Promise.resolve({
      viewBox: { x: 0, y: 0, width: 100, height: 100 },
      nodes: [],
      labels: [],
      edges: [],
      pageBackground: '#fff',
      svgBackground: '#fff',
      unsupported: [],
    });
  },
}));
vi.mock('../scripts/lib/browser-evidence.js', () => ({
  browserEvidenceDirectory: () => 'conductor/.runtime/browser-evidence/synthetic-matrix',
  retainBrowserRender: (
    _root: string,
    _page: SyntheticPage,
    prefix: string,
    input: Record<string, unknown>
  ) => {
    state.retained.push(prefix);
    return Promise.resolve({
      manifestPath: `${prefix}.capture.json`,
      input,
      svg: { path: `${prefix}.svg`, bytes: 6, sha256: 'synthetic' },
    });
  },
  retainBrowserSample: (_root: string, capture: { manifestPath: string }) => {
    state.sampled.push(capture.manifestPath);
    return Promise.resolve();
  },
}));
vi.mock('../scripts/lib/geometry-core.js', () => ({
  auditGeometry: (_sample: unknown, fixture: { id: string }) => [
    { code: 'SYNTHETIC_GEOMETRY', message: fixture.id },
  ],
}));
vi.mock('../scripts/lib/quality-core.js', () => ({
  auditContrast: () => ({ diagnostics: [], labels: 0, minimumRatio: 21 }),
  hasGraphicsDocumentRole: () => true,
}));
vi.mock('../scripts/lib/bundle-core.js', () => ({
  auditBundle: () => {
    state.events.push(`bundle:${state.active}`);
    return Promise.resolve({ diagnostics: [], measurements: {} });
  },
}));

const roots: string[] = [];
const fixtures = Array.from({ length: 7 }, (_, index) => ({
  id: `fixture${index}`,
  source: `diagram source ${index}`,
}));
const expected = ['classic', 'handDrawn'].flatMap((look) =>
  ['default', 'dark', 'forest', 'neutral'].flatMap((theme) =>
    fixtures.map((fixture) => ({ fixture: fixture.id, look, theme, handDrawnSeed: 42 }))
  )
);
beforeEach(() => {
  Object.assign(state, {
    active: 0,
    maximum: 0,
    attempts: 0,
    failure: '',
    events: [],
    rendered: [],
    finished: [],
    retained: [],
    sampled: [],
  });
});
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});
async function runMatrix() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mermaid-matrix-scheduling-'));
  roots.push(root);
  await writeFile(
    path.join(root, 'manifest.json'),
    JSON.stringify({
      schemaVersion: 1,
      diagramId: 'fixture',
      browser: { module: 'synthetic-runtime.mjs', fixtures },
    })
  );
  return verifyQualityMatrix({ root, manifest: 'manifest.json', seed: 42 });
}
function expectCompleteCleanup() {
  const firstSecurity = state.events.indexOf('security');
  const closes = state.events.flatMap((event, index) =>
    event.startsWith('close:fixture') ? [index] : []
  );
  expect(firstSecurity).toBeGreaterThan(Math.max(...closes));
  expect(state.events.at(-2)).toBe('session-close:0');
  expect(state.events.at(-1)).toBe('bundle:0');
  expect(state.active).toBe(0);
}

// All matrix checks below invoke the real verifier with explicit synthetic I/O.
// Actual Chromium and the complete production matrix remain native gate duties.
describe('bounded independent quality matrix cells', () => {
  it('runs two cells and preserves all 56 inputs, captures and ordered diagnostics', async () => {
    const report = await runMatrix();
    expect(state.maximum).toBe(2);
    expect(state.attempts).toBe(58);
    expect(state.rendered).toHaveLength(56);
    expect(state.rendered.map(({ id }) => id)).toEqual(
      expected.map(({ fixture, look, theme }) => `${fixture}_${look}_${theme}`)
    );
    expect(state.finished.indexOf('fixture1_classic_default')).toBeLessThan(
      state.finished.indexOf('fixture0_classic_default')
    );
    expect(state.rendered.every(({ seed }) => seed === 42)).toBe(true);
    expect(report.measurements.cells).toEqual(
      expected.map((cell) => expect.objectContaining(cell))
    );
    expect(report.measurements.expectedCells).toBe(56);
    expect(
      report.diagnostics
        .filter(({ code }) => code === 'SYNTHETIC_GEOMETRY')
        .map(({ details }) => details)
    ).toEqual(expected);
    expect(state.retained).toHaveLength(56);
    expect(new Set(state.retained).size).toBe(56);
    expect(state.sampled).toHaveLength(56);
    expectCompleteCleanup();
  });

  it.each(['render', 'sample'])(
    'retains a %s failure and completes the remaining cells',
    async (failure) => {
      state.failure = failure;
      const report = await runMatrix();
      const cells = report.measurements.cells as Record<string, unknown>[];
      expect(report.status).toBe('fail');
      expect(state.maximum).toBe(2);
      expect(cells).toHaveLength(56);
      expect(cells).toEqual(expected.map((cell) => expect.objectContaining(cell)));
      expect(cells[0]).toMatchObject({ ...expected[0], failed: true });
      expect(cells.slice(1).every((cell) => cell.failed !== true)).toBe(true);
      expect(report.diagnostics.filter(({ code }) => code === 'MATRIX_CELL_FAILED')).toEqual([
        expect.objectContaining({ message: `${failure} failed`, details: expected[0] }),
      ]);
      expect(state.retained).toHaveLength(failure === 'sample' ? 56 : 55);
      if (failure === 'sample') {
        expect(cells[0].capture).toBeDefined();
      }
      expectCompleteCleanup();
    }
  );

  it.each(['setup', 'close', 'setup-close'])(
    'settles the pair and stops admission when %s prevents safe context ownership',
    async (failure) => {
      state.failure = failure;
      const report = await runMatrix();
      const cells = report.measurements.cells as Record<string, unknown>[];
      expect(report.status).toBe('blocked');
      expect(state.attempts).toBe(2);
      expect(state.maximum).toBeLessThanOrEqual(2);
      expect(cells).toHaveLength(2);
      expect(cells).toEqual(expected.slice(0, 2).map((cell) => expect.objectContaining(cell)));
      expect(cells[0]).toMatchObject({ failed: true });
      expect(cells[1].failed).not.toBe(true);
      expect(cells[1].capture).toBeDefined();
      if (failure === 'close') {
        expect(cells[0].capture).toBeDefined();
      }
      const diagnostics = JSON.stringify(report.diagnostics);
      expect(diagnostics).toContain(failure === 'close' ? 'close failed' : 'setup failed');
      if (failure === 'setup-close') {
        expect(diagnostics).toContain('cleanup failed');
      }
      expect(state.events).not.toContain('security');
      expect(state.events.some((event) => event.startsWith('bundle:'))).toBe(false);
      expect(state.events.at(-1)).toBe(`session-close:${failure === 'setup' ? 0 : 1}`);
      expect(state.events).toContain('close:fixture1_classic_default');
      expect(state.active).toBe(0);
    }
  );
});

describe('actual browser page setup cleanup', () => {
  it.each(['route', 'page', 'runtime', 'runtime-and-close'])(
    'retains the original %s failure and closes the context before returning',
    async (stage) => {
      const { newRenderPage } = await vi.importActual<
        typeof import('../scripts/lib/browser-core.js')
      >('../scripts/lib/browser-core.js');
      const original = new Error(`${stage} setup unavailable`);
      const cleanup = new Error('context cleanup unavailable');
      const close = vi.fn(() =>
        stage === 'runtime-and-close' ? Promise.reject(cleanup) : Promise.resolve()
      );
      const context = {
        routeWebSocket: () => Promise.resolve(),
        route: () => (stage === 'route' ? Promise.reject(original) : Promise.resolve()),
        newPage: () =>
          stage === 'page'
            ? Promise.reject(original)
            : Promise.resolve({
                setDefaultTimeout: () => undefined,
                on: () => undefined,
                goto: () => Promise.resolve(),
                evaluate: () => Promise.reject(original),
              }),
        close,
      };
      const session = {
        browser: { newContext: () => Promise.resolve(context) },
        origin: 'http://127.0.0.1:1',
        moduleUrl: '/runtime.mjs',
        timeoutMs: 100,
      } as unknown as BrowserSession;
      if (stage === 'runtime-and-close') {
        await expect(newRenderPage(session)).rejects.toMatchObject({
          cause: original,
          errors: [original, cleanup],
        });
      } else {
        await expect(newRenderPage(session)).rejects.toBe(original);
      }
      expect(close).toHaveBeenCalledExactlyOnceWith();
    }
  );
});
