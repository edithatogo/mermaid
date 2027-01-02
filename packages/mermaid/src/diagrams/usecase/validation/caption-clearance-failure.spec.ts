// @vitest-environment node
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { nativeExamples } from './native-examples.js';
import { runActorCaptionClearance } from './verify-actor-caption-clearance.js';

// Unit doubles isolate CLI failure handling; these tests are not browser evidence.
const state = vi.hoisted(() => ({ pages: 0, renders: vi.fn() }));
vi.mock('../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/browser-core.js', () => ({
  launchSession: () =>
    Promise.resolve({
      browser: { version: () => 'unit-browser-double' },
      close: () => Promise.resolve(),
    }),
  newRenderPage: () => {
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
      close: () => Promise.resolve(),
    });
  },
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

describe('required caption/docs CLI failure controls', () => {
  let root: string;
  let markdown: string;
  let manifest: Record<string, unknown>;
  beforeEach(async () => {
    state.pages = 0;
    state.renders.mockClear();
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
    return { accepted: !error && exit === 0 && report?.passed === true, report };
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
});
