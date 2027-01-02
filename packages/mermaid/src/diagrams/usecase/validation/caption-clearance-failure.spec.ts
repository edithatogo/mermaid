// @vitest-environment node
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nativeExamples } from './native-examples.js';
import { runActorCaptionClearance } from './verify-actor-caption-clearance.js';

// Unit doubles isolate CLI failure handling; these tests are not browser evidence.
const state = vi.hoisted(() => ({
  pages: 0,
  renders: vi.fn(),
  launch: vi.fn(),
  acquire: vi.fn(),
  closePage: vi.fn(),
  closeSession: vi.fn(),
}));
vi.mock('../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/browser-core.js', () => ({
  launchSession: state.launch,
  newRenderPage: state.acquire,
  renderFixture: state.renders,
  sampleGeometry: () => Promise.resolve({ nodes: [], edges: [], labels: [], unsupported: [] }),
}));
vi.mock(
  '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/geometry-core.js',
  () => ({ auditGeometry: () => [] })
);
vi.mock('../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/quality-core.js', () => ({
  auditContrast: () => ({ diagnostics: [] }),
}));

const docPath = 'packages/mermaid/src/docs/syntax/usecase.md';
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const causes = (error: unknown): unknown[] =>
  error instanceof AggregateError ? error.errors.flatMap(causes) : [error];

describe('required caption/docs CLI failure controls', () => {
  let root: string;
  let markdown: string;
  let manifest: Record<string, unknown>;
  beforeEach(async () => {
    state.pages = 0;
    state.renders.mockReset();
    state.closePage.mockReset().mockResolvedValue(undefined);
    state.closeSession.mockReset().mockResolvedValue(undefined);
    state.launch.mockReset().mockResolvedValue({
      browser: { version: () => 'unit-browser-double' },
      close: state.closeSession,
    });
    state.acquire.mockReset().mockImplementation(() => {
      const ordinal = state.pages++;
      let calls = 0;
      return Promise.resolve({
        page: {
          evaluate: () => Promise.resolve(ordinal === 0 && calls++ === 1 ? [] : '<svg></svg>'),
          screenshot: () => Promise.resolve(),
        },
        errors: [],
        dialogs: [],
        blockedRequests: [],
        close: () => state.closePage(ordinal),
      });
    });
    markdown = await readFile(new URL('../../../docs/syntax/usecase.md', import.meta.url), 'utf8');
    root = await mkdtemp(path.join(tmpdir(), 'caption-cli-'));
    await mkdir(path.join(root, path.dirname(docPath)), { recursive: true });
    await writeFile(path.join(root, docPath), markdown);
    const module = 'export default {};\n';
    await writeFile(path.join(root, 'candidate.mjs'), module);
    await writeFile(
      path.join(root, 'candidate.json'),
      JSON.stringify({
        schemaVersion: 1,
        entry: 'candidate.mjs',
        build: {
          tool: 'esbuild',
          version: 'unit',
          optionsHash: hash('unit'),
          sourceRevision: 'unit-source',
        },
        outputs: {
          'candidate.mjs': {
            bytes: Buffer.byteLength(module),
            sha256: hash(module),
            imports: [],
            modules: [],
          },
        },
      })
    );
    manifest = {
      schemaVersion: 1,
      diagramId: 'usecase',
      browser: { module: 'candidate.mjs', fixtures: structuredClone(nativeExamples) },
      bundle: {
        baseline: 'baseline.json',
        candidate: 'candidate.json',
        diagramModule: 'diagram.ts',
        detectorModule: 'detector.ts',
      },
    };
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(root, { recursive: true, force: true });
  });

  const run = async () => {
    await writeFile(path.join(root, 'manifest.json'), JSON.stringify(manifest));
    const args = process.argv,
      priorExit = process.exitCode;
    const cwd = vi.spyOn(process, 'cwd').mockReturnValue(root);
    process.argv = [
      args[0],
      args[1],
      path.join(root, 'evidence'),
      'manifest.json',
      'classic',
      'default',
    ];
    process.exitCode = undefined;
    let error: unknown;
    let exit: typeof process.exitCode;
    try {
      await runActorCaptionClearance();
    } catch (caught) {
      error = caught;
    } finally {
      exit = process.exitCode;
      process.argv = args;
      process.exitCode = priorExit;
      cwd.mockRestore();
    }
    const report = await readFile(path.join(root, 'evidence/summary.json'), 'utf8')
      .then((text) => JSON.parse(text))
      .catch(() => null);
    return { accepted: !error && exit === 0 && report?.passed === true, report, error, exit };
  };

  it('grants success only after all 24 bound examples render', async () => {
    const result = await run();
    expect(result.accepted).toBe(true);
    expect(result.report.documentation).toMatchObject({ expected: 24, rendered: 24 });
    expect(state.renders).toHaveBeenCalledTimes(25);
  });
  it('rejects a thrown docs output-setup error after successful caption checks', async () => {
    await mkdir(path.join(root, 'evidence'), { recursive: true });
    await writeFile(path.join(root, 'evidence/documentation'), 'not a directory');
    expect((await run()).accepted).toBe(false);
  });
  it('rejects missing documentation', async () => {
    await rm(path.join(root, docPath));
    expect((await run()).accepted).toBe(false);
  });
  it.each(['zero', 'removed', 'changed', 'duplicated'])(
    'rejects %s canonical coverage',
    async (mutation) => {
      const block = /^```mermaid-example[^\n]*\r?\n[\S\s]*?\r?\n```/m;
      const modified =
        mutation === 'zero'
          ? 'No examples'
          : mutation === 'removed'
            ? markdown.replace(block, '')
            : mutation === 'changed'
              ? markdown.replace(block, (source) =>
                  source.replace('usecase-beta', 'usecase-beta\n%% modified')
                )
              : markdown + '\n' + block.exec(markdown)![0];
      await writeFile(path.join(root, docPath), modified);
      expect((await run()).accepted).toBe(false);
    }
  );
  it('rejects an absent captured candidate binding', async () => {
    delete manifest.bundle;
    expect((await run()).accepted).toBe(false);
  });

  it('reports failed session acquisition without attempting unacquired cleanup', async () => {
    const failure = new Error('Session acquisition failed');
    state.launch.mockRejectedValueOnce(failure);
    const result = await run();
    expect.soft(result.accepted).toBe(false);
    expect.soft(result.exit).toBe(1);
    expect.soft(result.report).toMatchObject({ passed: false, error: String(failure) });
    expect.soft(causes(result.error)).toContain(failure);
    expect.soft(state.acquire).not.toHaveBeenCalled();
    expect.soft(state.closePage).not.toHaveBeenCalled();
    expect.soft(state.closeSession).not.toHaveBeenCalled();
  });

  it('closes the session and reports failure when the first page cannot be acquired', async () => {
    const failure = new Error('Page acquisition failed');
    state.acquire.mockRejectedValueOnce(failure);
    const result = await run();
    expect.soft(result.accepted).toBe(false);
    expect.soft(result.exit).toBe(1);
    expect.soft(result.report).toMatchObject({ passed: false, error: String(failure) });
    expect.soft(causes(result.error)).toContain(failure);
    expect.soft(state.closeSession).toHaveBeenCalledTimes(1);
    expect.soft(state.closePage).not.toHaveBeenCalled();
    expect.soft(state.renders).not.toHaveBeenCalled();
  });

  it('still closes the session and records failure when the caption page close rejects', async () => {
    const failure = new Error('Caption page close failed');
    state.closePage.mockImplementation((ordinal: number) =>
      ordinal === 0 ? Promise.reject(failure) : Promise.resolve()
    );
    const result = await run();
    expect.soft(result.accepted).toBe(false);
    expect.soft(result.exit).toBe(1);
    expect.soft(result.report).toMatchObject({
      passed: false,
      documentation: { expected: 24, rendered: 24 },
      cleanupErrors: [{ resource: 'page', error: String(failure) }],
    });
    expect.soft(causes(result.error)).toContain(failure);
    expect.soft(state.closePage).toHaveBeenCalledTimes(25);
    expect.soft(state.closePage).toHaveBeenCalledWith(0);
    expect.soft(state.closeSession).toHaveBeenCalledTimes(1);
  });

  it('records session close failure instead of issuing a successful receipt', async () => {
    const failure = new Error('Session close failed');
    state.closeSession.mockRejectedValueOnce(failure);
    const result = await run();
    expect.soft(result.accepted).toBe(false);
    expect.soft(result.exit).toBe(1);
    expect.soft(result.report).toMatchObject({
      passed: false,
      documentation: { expected: 24, rendered: 24 },
      cleanupErrors: [{ resource: 'session', error: String(failure) }],
    });
    expect.soft(causes(result.error)).toContain(failure);
    expect.soft(state.closePage).toHaveBeenCalledTimes(25);
    expect.soft(state.closeSession).toHaveBeenCalledTimes(1);
  });

  it('retains the work failure and both cleanup failures after attempting every close', async () => {
    const workFailure = new Error('Caption render failed');
    const pageFailure = new Error('Caption page close failed');
    const sessionFailure = new Error('Session close failed');
    state.renders.mockRejectedValueOnce(workFailure);
    state.closePage.mockRejectedValueOnce(pageFailure);
    state.closeSession.mockRejectedValueOnce(sessionFailure);
    const result = await run();
    expect.soft(result.accepted).toBe(false);
    expect.soft(result.exit).toBe(1);
    expect.soft(result.report).toMatchObject({
      passed: false,
      error: String(workFailure),
      cleanupErrors: [
        { resource: 'page', error: String(pageFailure) },
        { resource: 'session', error: String(sessionFailure) },
      ],
    });
    expect.soft(causes(result.error)).toEqual([workFailure, pageFailure, sessionFailure]);
    expect.soft(state.closePage).toHaveBeenCalledTimes(1);
    expect.soft(state.closeSession).toHaveBeenCalledTimes(1);
  });

  it('retains page acquisition and session cleanup failures in the final failed summary', async () => {
    const acquisitionFailure = new Error('Page acquisition failed');
    const sessionFailure = new Error('Session close failed');
    state.acquire.mockRejectedValueOnce(acquisitionFailure);
    state.closeSession.mockRejectedValueOnce(sessionFailure);
    const result = await run();
    expect.soft(result.accepted).toBe(false);
    expect.soft(result.exit).toBe(1);
    expect.soft(result.report).toMatchObject({
      passed: false,
      error: String(acquisitionFailure),
      cleanupErrors: [{ resource: 'session', error: String(sessionFailure) }],
    });
    expect.soft(causes(result.error)).toEqual([acquisitionFailure, sessionFailure]);
    expect.soft(state.closePage).not.toHaveBeenCalled();
    expect.soft(state.closeSession).toHaveBeenCalledTimes(1);
  });

  it('closes resources and keeps a non-success outcome when the summary cannot be written', async () => {
    await mkdir(path.join(root, 'evidence/summary.json'), { recursive: true });
    const result = await run();
    expect.soft(result.accepted).toBe(false);
    expect.soft(result.exit).toBe(1);
    expect.soft(result.report).toBeNull();
    expect
      .soft(causes(result.error))
      .toEqual(expect.arrayContaining([expect.objectContaining({ code: 'EISDIR' })]));
    expect.soft(state.closePage).toHaveBeenCalledTimes(25);
    expect.soft(state.closeSession).toHaveBeenCalledTimes(1);
  });
});
