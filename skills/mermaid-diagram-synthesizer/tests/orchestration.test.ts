import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import type { Metafile } from 'esbuild';
import {
  applyProposal,
  assertAllowedPath,
  currentStageFiles,
  invokeWorker,
  parseWorkerResponse,
  preserveExistingWiring,
  sha256,
} from '../scripts/lib/worker.js';
import type { WorkerRequest } from '../scripts/lib/worker.js';
import { command, mustRun } from '../scripts/lib/process.js';
import { completeGateSequence, runGateCommand } from '../scripts/lib/run-gates.js';
import type { GateCommand } from '../scripts/lib/run-gates.js';
import type * as RunGates from '../scripts/lib/run-gates.js';
import type { GateOptions, GateReport } from '../scripts/lib/gate.js';
import { orchestrate, trackId, validateResumeChanges } from '../scripts/orchestrate-diagram.js';
import { captureSourceInputs } from '../scripts/capture-mermaid-bundle.js';

const state = vi.hoisted(() => ({
  mockContext: false,
  truncateQuality: false,
}));
vi.mock('../scripts/lib/run-gates.js', async (importOriginal) => {
  const original = await importOriginal<typeof RunGates>();
  return {
    ...original,
    runGateSequence: async (options: GateOptions, gates: GateCommand[], destination: string) => {
      if (!state.mockContext) {
        return original.runGateSequence(options, gates, destination);
      }
      const reports: GateReport[] = [];
      for (const gate of gates) {
        if (gate.script === 'extract-ast-contracts.ts') {
          await writeFile(
            path.join(options.root, 'conductor/ast-contracts.json'),
            JSON.stringify({
              schemaVersion: 1,
              contracts: [
                {
                  name: 'DiagramDefinition',
                  signature: 'interface DiagramDefinition {}',
                },
              ],
            })
          );
        }
        if (gate.script === 'route-exemplar.ts') {
          const track = gate.args[gate.args.indexOf('--track') + 1];
          await writeFile(
            path.join(options.root, track, 'context-slice.json'),
            JSON.stringify({
              schemaVersion: 1,
              diagramId: 'sample',
              topology: 'DirectedGraph',
              stages: {
                grammar: { fixture: true },
                layout: { fixture: true },
                quality: { fixture: true },
              },
            })
          );
        }
        if (gate.script === 'capture-mermaid-bundle.ts') {
          const output = gate.args[gate.args.indexOf('--out') + 1];
          await mkdir(path.join(options.root, output), { recursive: true });
          const content = 'export const fixture = true;\n';
          await writeFile(path.join(options.root, output, 'entry.mjs'), content);
          await writeFile(
            path.join(options.root, output, 'bundle-snapshot.json'),
            JSON.stringify({
              entry: `${output}/entry.mjs`,
              outputs: {
                [`${output}/entry.mjs`]: {
                  sha256: sha256(content),
                  bytes: Buffer.byteLength(content),
                },
              },
            })
          );
        }
        reports.push(pass(gate.gate));
      }
      if (state.truncateQuality && gates.some((gate) => gate.gate === 'quality')) {
        reports.pop();
      }
      await writeFile(
        path.join(options.root, destination),
        JSON.stringify({ schemaVersion: 1, reports })
      );
      return reports;
    },
  };
});

const temporaryDirectories: string[] = [];
async function temporary(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mermaid-orchestration-'));
  temporaryDirectories.push(root);
  return root;
}
function pass(gate: string): GateReport {
  return {
    schemaVersion: 1,
    gate,
    status: 'pass',
    diagnostics: [],
    measurements: {},
    startedAt: '2026-11-18T00:00:00Z',
    finishedAt: '2026-11-18T00:00:01Z',
  };
}
async function put(root: string, relative: string, content: string): Promise<void> {
  await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
  await writeFile(path.join(root, relative), content);
}
function request(): WorkerRequest {
  return {
    schemaVersion: 1,
    diagramId: 'sample',
    stage: 'grammar',
    specification: 'Create a directed graph.',
    context: {},
    instructions: 'Produce the requested source.',
    contracts: {},
    currentFiles: [],
    diagnostics: [],
  };
}

async function orchestrationRepository(): Promise<string> {
  const root = await temporary();
  await mustRun('git', ['init', '-q'], root);
  await put(root, '.gitignore', '.conductor-lock/\nconductor/.runtime/\n');
  await put(root, 'packages/mermaid/package.json', '{"name":"mermaid"}\n');
  await put(root, 'packages/mermaid/src/config.type.ts', 'export interface MermaidConfig {}\n');
  for (const name of ['index', 'tech-stack', 'workflow', 'tracks']) {
    await put(root, `conductor/${name}.md`, `# ${name}\n`);
  }
  await mustRun('git', ['add', '.'], root);
  await mustRun(
    'git',
    [
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.invalid',
      'commit',
      '-qm',
      'State machine fixture baseline',
    ],
    root
  );
  return root;
}

function configureStateMachineWorker(): void {
  // Gates are replaced only for these state-machine tests; no generated fixture is qualified as production code.
  const source = `let input = ''; process.stdin.on('data', part => input += part); process.stdin.on('end', () => {
    const request = JSON.parse(input); const prefix = 'packages/mermaid/src/diagrams/sample/';
    const grammar = ['parser/sample.tokens.ts','parser/sample.lexer.ts','parser/sample.parser.ts','parser/sample.visitor.ts','parser/sampleModelBuilder.ts','parser/sample.chevrotain.ts','sampleTypes.ts','sampleDb.ts','validation/adapter.ts','validation/manifest.json'];
    const layout = ['sampleRenderer.ts','styles.ts','sampleDiagram.ts','sampleDetector.ts'];
    const paths = request.stage === 'grammar' ? grammar.map(name => prefix + name) : request.stage === 'layout' ? layout.map(name => prefix + name) : ['packages/mermaid/src/docs/syntax/sample.md','.changeset/conductor-sample.md'];
    const manifest = {schemaVersion:1,diagramId:'sample',grammar:{adapter:prefix+'validation/adapter.ts',cases:1000,maxParseMs:15},browser:{fixtures:[{id:'ordinary',source:'sample',minNodes:1,minLabels:1},{id:'long',source:'sample',minNodes:1,minLabels:1},{id:'unicode',source:'sample',minNodes:1,minLabels:1}]}};
    const files = paths.map(path => ({path,content:path.endsWith('manifest.json') ? JSON.stringify(manifest) : path.endsWith('.md') ? '# State machine fixture\\n' : 'export {};\\n',previousSha256:request.currentFiles.find(file => file.path === path)?.sha256 ?? null}));
    process.stdout.write(JSON.stringify({summary:'State machine fixture response.',files}));
  });`;
  vi.stubEnv('CONDUCTOR_WORKER_COMMAND', JSON.stringify([process.execPath, '-e', source]));
}
afterEach(async () => {
  state.mockContext = false;
  state.truncateQuality = false;
  vi.unstubAllEnvs();
  for (const directory of temporaryDirectories.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

describe('Worker protocol and mutation boundaries', () => {
  it('validates complete response objects and rejects unknown properties and duplicates', () => {
    const file = {
      path: 'packages/mermaid/src/diagrams/sample/sampleDb.ts',
      content: 'export class SampleDb {}',
      previousSha256: null,
    };
    expect(
      parseWorkerResponse({ summary: 'Added instance state.', files: [file] }).files
    ).toHaveLength(1);
    expect(() =>
      parseWorkerResponse({
        summary: 'Changed source.',
        files: [file],
        success: true,
      })
    ).toThrow(/unknown properties/);
    expect(() => parseWorkerResponse({ summary: 'Changed source.', files: [file, file] })).toThrow(
      /Duplicate/
    );
  });
  it('rejects traversal, hidden files, another diagram, and renderer changes during grammar synthesis', () => {
    for (const filename of [
      '../outside.ts',
      'packages/mermaid/src/diagrams/sample/../other/otherDb.ts',
      'packages/mermaid/src/diagrams/sample/.hidden.ts',
      'packages/mermaid/src/diagrams/other/otherDb.ts',
      'packages/mermaid/src/diagrams/sample/sampleRenderer.ts',
    ]) {
      expect(() => assertAllowedPath('sample', 'grammar', filename)).toThrow();
    }
  });
  it('checks every file hash before writing any proposed file', async () => {
    const root = await temporary();
    const first = 'packages/mermaid/src/diagrams/sample/sampleDb.ts';
    const second = 'packages/mermaid/src/diagrams/sample/sampleTypes.ts';
    await put(root, first, 'export const original = true;');
    await put(root, second, 'export type Value = string;');
    await expect(
      applyProposal(root, 'sample', 'grammar', {
        summary: 'Update source.',
        files: [
          {
            path: first,
            content: 'export const changed = true;',
            previousSha256: sha256('export const original = true;'),
          },
          {
            path: second,
            content: 'export type Value = number;',
            previousSha256: '0'.repeat(64),
          },
        ],
      })
    ).rejects.toThrow(/Stale file/);
    expect(await readFile(path.join(root, first), 'utf8')).toBe('export const original = true;');
  });
  it('rejects symlink targets, ancestors, and diagram context roots', async () => {
    const root = await temporary();
    const external = await temporary();
    await mkdir(path.join(root, 'packages/mermaid/src/diagrams'), {
      recursive: true,
    });
    await symlink(external, path.join(root, 'packages/mermaid/src/diagrams/sample'));
    await expect(
      applyProposal(root, 'sample', 'grammar', {
        summary: 'Create DB.',
        files: [
          {
            path: 'packages/mermaid/src/diagrams/sample/sampleDb.ts',
            content: 'export class SampleDb {}',
            previousSha256: null,
          },
        ],
      })
    ).rejects.toThrow(/Symlink/);
    await expect(currentStageFiles(root, 'sample', 'grammar')).rejects.toThrow(/Symlink/);
  });
  it('accepts a source update with its exact previous digest', async () => {
    const root = await temporary();
    const filename = 'packages/mermaid/src/diagrams/sample/sampleDb.ts';
    await put(root, filename, 'export const version = 1;');
    await applyProposal(root, 'sample', 'grammar', {
      summary: 'Change version.',
      files: [
        {
          path: filename,
          content: 'export const version = 2;',
          previousSha256: sha256('export const version = 1;'),
        },
      ],
    });
    expect(await readFile(path.join(root, filename), 'utf8')).toContain('version = 2');
  });
  it('passes requests through an argv worker without shell interpolation', async () => {
    const root = await temporary();
    const source = `let data=''; process.stdin.on('data', part => data += part); process.stdin.on('end', () => { const request=JSON.parse(data); process.stdout.write(JSON.stringify({summary:request.specification,files:[{path:'packages/mermaid/src/diagrams/sample/sampleDb.ts',content:'export class SampleDb {}',previousSha256:null}]})); });`;
    vi.stubEnv('CONDUCTOR_WORKER_COMMAND', JSON.stringify([process.execPath, '-e', source]));
    const response = await invokeWorker(request(), root);
    expect(response.summary).toBe('Create a directed graph.');
  });
  it('reports missing synthesis providers explicitly', async () => {
    vi.stubEnv('CONDUCTOR_WORKER_COMMAND', '');
    vi.stubEnv('GEMINI_API_KEY', '');
    vi.stubEnv('CONDUCTOR_MODEL', '');
    await expect(invokeWorker(request(), await temporary())).rejects.toThrow(
      /No synthesis provider/
    );
  });
});

describe('Preservation of shared Mermaid wiring', () => {
  const defaultsPath = '.build/jsonSchema.ts';
  const defaultsBefore =
    "const MERMAID_CONFIG_DIAGRAM_KEYS = ['flowchart', 'usecase'] as const;\nexport const seed = () => MERMAID_CONFIG_DIAGRAM_KEYS.map(key => ({ key }));\n";
  const defaultsAfter = defaultsBefore.replace("'usecase']", "'usecase', 'sample']");
  it('permits only the target name in the existing defaults key array', () => {
    expect(() =>
      preserveExistingWiring('sample', defaultsPath, defaultsBefore, defaultsAfter)
    ).not.toThrow();
    expect(() =>
      preserveExistingWiring('sample', defaultsPath, defaultsAfter, defaultsAfter)
    ).not.toThrow();
    expect(() => assertAllowedPath('sample', 'layout', defaultsPath)).not.toThrow();
    expect(() => assertAllowedPath('sample', 'quality', defaultsPath)).not.toThrow();
    expect(() => assertAllowedPath('sample', 'grammar', defaultsPath)).toThrow();
  });
  it('rejects other defaults keys, duplicated target keys, and changed generator logic', () => {
    for (const invalid of [
      defaultsAfter.replace("'flowchart'", "'other'"),
      defaultsAfter.replace("'sample']", "'sample', 'sample']"),
      defaultsAfter.replace('({ key })', '({ key, changed: true })'),
      defaultsAfter.replace('as const', 'as string[]'),
    ]) {
      expect(() =>
        preserveExistingWiring('sample', defaultsPath, defaultsBefore, invalid)
      ).toThrow();
    }
  });
  it('provides defaults source to layout workers and applies its protected update', async () => {
    const root = await temporary();
    await put(root, defaultsPath, defaultsBefore);
    const layout = await currentStageFiles(root, 'sample', 'layout');
    expect(layout.find((file) => file.path === defaultsPath)?.sha256).toBe(sha256(defaultsBefore));
    expect(
      (await currentStageFiles(root, 'sample', 'grammar')).some(
        (file) => file.path === defaultsPath
      )
    ).toBe(false);
    const changed = await applyProposal(root, 'sample', 'layout', {
      summary: 'Register sample default configuration.',
      files: [
        {
          path: defaultsPath,
          content: defaultsAfter,
          previousSha256: sha256(defaultsBefore),
        },
      ],
    });
    expect(changed).toEqual([defaultsPath]);
    expect(await readFile(path.join(root, defaultsPath), 'utf8')).toBe(defaultsAfter);
  });
  const filename = 'packages/mermaid/src/diagram-api/diagram-orchestration.ts';
  const original =
    "import existing from '../diagrams/existing/existingDetector.js';\nimport { registerLazyLoadedDiagrams } from './detectType.js';\nexport const addDiagrams = () => { registerLazyLoadedDiagrams(existing); };\n";
  const changed =
    "import sample from '../diagrams/sample/sampleDetector.js';\n" +
    original.replace(
      'registerLazyLoadedDiagrams(existing)',
      'registerLazyLoadedDiagrams(existing, sample)'
    );
  it('permits the new detector import and one registration', () => {
    expect(() => preserveExistingWiring('sample', filename, original, changed)).not.toThrow();
  });
  it('rejects removal of another detector or unrelated executable changes', () => {
    expect(() =>
      preserveExistingWiring(
        'sample',
        filename,
        original,
        changed.replace('existing, sample', 'sample')
      )
    ).toThrow(/Unrelated/);
    expect(() =>
      preserveExistingWiring('sample', filename, original, changed + 'throw new Error("changed");')
    ).toThrow(/Unrelated/);
  });
  it('preserves other schema properties, requirements and definitions', () => {
    const before =
      'type: object\nrequired: [theme]\nproperties:\n  theme: {type: string}\n$defs:\n  BaseDiagramConfig: {type: object}\n';
    const after =
      'type: object\nrequired: [theme, sample]\nproperties:\n  theme: {type: string}\n  sample: {$ref: "#/$defs/SampleConfig"}\n$defs:\n  BaseDiagramConfig: {type: object}\n  SampleConfig: {type: object}\n';
    expect(() =>
      preserveExistingWiring(
        'sample',
        'packages/mermaid/src/schemas/config.schema.yaml',
        before,
        after
      )
    ).not.toThrow();
    expect(() =>
      preserveExistingWiring(
        'sample',
        'packages/mermaid/src/schemas/config.schema.yaml',
        before,
        after.replace('theme: {type: string}', 'theme: {type: number}')
      )
    ).toThrow(/Unrelated/);
  });
});

describe('Gate admission and process execution', () => {
  it('requires every named gate in order, with no failed or diagnostic-bearing passes', () => {
    const required = [
      { gate: 'grammar', args: [] },
      { gate: 'geometry', args: [] },
      { gate: 'quality', args: [] },
    ];
    expect(
      completeGateSequence([pass('grammar'), pass('geometry'), pass('quality')], required)
    ).toBe(true);
    expect(completeGateSequence([pass('grammar'), pass('geometry')], required)).toBe(false);
    expect(
      completeGateSequence([pass('grammar'), pass('quality'), pass('geometry')], required)
    ).toBe(false);
    expect(
      completeGateSequence(
        [
          pass('grammar'),
          pass('geometry'),
          {
            ...pass('quality'),
            diagnostics: [{ code: 'FAILED', message: 'Failed.' }],
          },
        ],
        required
      )
    ).toBe(false);
    expect(completeGateSequence([], [])).toBe(false);
  });
  it('resolves the actual tsx loader and executes the real grammar gate', async () => {
    const root = fileURLToPath(new URL('../../../', import.meta.url));
    const report = await runGateCommand(
      { root, seed: 20261118 },
      {
        gate: 'required-grammar',
        script: 'verify-grammar.ts',
        args: [
          '--manifest',
          'skills/mermaid-diagram-synthesizer/tests/fixtures/grammar/manifest.json',
        ],
      }
    );
    expect(report.status, JSON.stringify(report)).toBe('pass');
    expect(report.gate).toBe('required-grammar');
    expect(report.measurements.reportedGate).toBe('grammar');
  });
  it('fails a command with a nonzero exit code and terminates timeouts', async () => {
    const root = await temporary();
    const failed = await runGateCommand(
      { root, seed: 1 },
      {
        gate: 'failing-command',
        executable: process.execPath,
        args: ['-e', 'process.exit(7)'],
      }
    );
    expect(failed.status).toBe('fail');
    const timeout = await command(process.execPath, ['-e', 'setInterval(()=>{},1000)'], root, 50);
    expect(timeout.timedOut).toBe(true);
    expect(timeout.exitCode).not.toBe(0);
  });
  it('rejects oversized output even if a process races to a zero exit', async () => {
    const result = await command(
      process.execPath,
      ['-e', 'process.stdout.write("x".repeat(9*1024*1024))'],
      await temporary()
    );
    expect(result.exitCode).not.toBe(0);
    expect(result.stderr).toContain('8 MiB');
  });
});

describe('State records, resume integrity and source evidence', () => {
  it('adopts existing unregistered grammar only when explicitly requested and preserves its source', async () => {
    const root = await orchestrationRepository();
    const grammar = 'packages/mermaid/src/diagrams/sample/sampleDb.ts';
    await put(root, grammar, 'export const existing = true;\n');
    await mustRun('git', ['add', grammar], root);
    await mustRun(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        'commit',
        '-qm',
        'Existing grammar',
      ],
      root
    );
    await expect(orchestrate({ root, name: 'sample', spec: 'A directed graph.' })).rejects.toThrow(
      'already exists'
    );
    state.mockContext = true;
    vi.stubEnv('CONDUCTOR_WORKER_COMMAND', '');
    vi.stubEnv('GEMINI_API_KEY', '');
    const outcome = await orchestrate({
      root,
      name: 'sample',
      spec: 'A directed graph.',
      adoptExisting: true,
    });
    expect(outcome.status).toBe('blocked');
    expect(outcome.blocker).toContain('No synthesis provider');
    expect(await readFile(path.join(root, grammar), 'utf8')).toBe(
      'export const existing = true;\n'
    );
    const metadata = JSON.parse(
      await readFile(path.join(root, outcome.track, 'metadata.json'), 'utf8')
    );
    expect(metadata.phases.context).toBe('completed');
    expect(metadata.adoptedSource).toMatch(/^[\da-f]{40}$/);
    expect(metadata.attempts.grammar).toBe(0);
    await expect(
      orchestrate({ root, name: 'sample', spec: 'A directed graph.', adoptExisting: true })
    ).rejects.toThrow('existing track');
  });

  it('refuses adoption after a renderer exists because its baseline would already include the diagram', async () => {
    const root = await orchestrationRepository();
    await put(root, 'packages/mermaid/src/diagrams/sample/sampleDetector.ts', 'export {};\n');
    await mustRun('git', ['add', '.'], root);
    await mustRun(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        'commit',
        '-qm',
        'Registered target',
      ],
      root
    );
    await expect(
      orchestrate({ root, name: 'sample', spec: 'A directed graph.', adoptExisting: true })
    ).rejects.toThrow('unregistered grammar');
  });

  it('archives accepted state and persists all receipts and capability records with controlled gates', async () => {
    const root = await orchestrationRepository();
    configureStateMachineWorker();
    state.mockContext = true;
    const outcome = await orchestrate({
      root,
      name: 'sample',
      spec: 'A directed graph.',
    });
    expect(outcome.status, JSON.stringify(outcome)).toBe('completed');
    expect(outcome.track).toContain('/archive/diagram_sample_');
    const metadata = JSON.parse(
      await readFile(path.join(root, outcome.track, 'metadata.json'), 'utf8')
    ) as { commits: { phase: string; commit: string }[] };
    expect(metadata.commits.map((receipt) => receipt.phase)).toEqual([
      'context',
      'grammar',
      'layout',
      'quality',
      'archive',
    ]);
    const capabilities = JSON.parse(
      await readFile(path.join(root, 'conductor/capabilities.json'), 'utf8')
    ) as {
      diagrams: {
        sample: {
          track: string;
          commits: unknown[];
          contractArtifact: { sha256: string };
          contractSignatures: unknown[];
        };
      };
    };
    expect(capabilities.diagrams.sample.track).toBe(outcome.track);
    expect(capabilities.diagrams.sample.commits).toHaveLength(5);
    expect(capabilities.diagrams.sample.contractArtifact.sha256).toMatch(/^[\da-f]{64}$/);
    expect(capabilities.diagrams.sample.contractSignatures).toHaveLength(1);
    expect(await mustRun('git', ['status', '--porcelain=v1'], root)).toBe('');
  });
  it('blocks an incomplete quality-gate sequence after five attempts', async () => {
    const root = await orchestrationRepository();
    configureStateMachineWorker();
    state.mockContext = true;
    state.truncateQuality = true;
    const outcome = await orchestrate({
      root,
      name: 'sample',
      spec: 'A directed graph.',
    });
    expect(outcome.status).toBe('blocked');
    expect(outcome.blocker).toContain('quality exhausted five repair attempts');
    const metadata = JSON.parse(
      await readFile(path.join(root, outcome.track, 'metadata.json'), 'utf8')
    ) as { phases: Record<string, string>; attempts: Record<string, number> };
    expect(metadata.phases.quality).toBe('blocked');
    expect(metadata.attempts.quality).toBe(5);
    await expect(
      readFile(path.join(root, 'conductor/capabilities.json'), 'utf8')
    ).rejects.toThrow();
  });
  it('uses Brisbane dates and specification-derived stable track ids', () => {
    expect(trackId('sample', 'A graph.', new Date('2026-11-18T16:00:00Z'))).toMatch(
      /^diagram_sample_20261119_[\da-f]{8}$/
    );
    expect(() => trackId('../sample', 'A graph.', new Date())).toThrow();
  });
  it('allows recorded failed-stage work to resume but rejects later changes', async () => {
    const root = await temporary();
    await mustRun('git', ['init', '-q'], root);
    const filename = 'packages/mermaid/src/diagrams/sample/sampleDb.ts';
    const content = 'export class SampleDb {}';
    await put(root, filename, content);
    const pending = [{ path: filename, sha256: sha256(content) }];
    await expect(validateResumeChanges(root, 'sample', pending)).resolves.toBeUndefined();
    await writeFile(path.join(root, filename), 'export class ChangedDb {}');
    await expect(validateResumeChanges(root, 'sample', pending)).rejects.toThrow(
      /Unrecorded file content/
    );
  });
  it('binds bundle evidence to dirty input bytes rather than just Git HEAD', async () => {
    const root = await temporary();
    await put(root, 'source.ts', 'export const value = 1;');
    const metadata: Metafile = {
      inputs: { 'source.ts': { bytes: 23, imports: [] } },
      outputs: {},
    };
    const before = await captureSourceInputs(root, root, metadata);
    await writeFile(path.join(root, 'source.ts'), 'export const value = 2;');
    const after = await captureSourceInputs(root, root, metadata);
    expect(before['source.ts']?.sha256).not.toBe(after['source.ts']?.sha256);
  });
  it('records a blocked missing-provider state and durable context commit receipt without consuming a repair', async () => {
    const root = await temporary();
    await mustRun('git', ['init', '-q'], root);
    await put(root, '.gitignore', '.conductor-lock/\nconductor/.runtime/\n');
    await put(root, 'packages/mermaid/package.json', '{"name":"mermaid"}\n');
    for (const name of ['index', 'tech-stack', 'workflow', 'tracks']) {
      await put(root, `conductor/${name}.md`, `# ${name}\n`);
    }
    await mustRun('git', ['add', '.'], root);
    await mustRun(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        'commit',
        '-qm',
        'Fixture baseline',
      ],
      root
    );
    vi.stubEnv('CONDUCTOR_WORKER_COMMAND', '');
    vi.stubEnv('GEMINI_API_KEY', '');
    vi.stubEnv('CONDUCTOR_MODEL', '');
    state.mockContext = true;
    const outcome = await orchestrate({
      root,
      name: 'sample',
      spec: 'A directed graph.',
    });
    expect(outcome.status).toBe('blocked');
    expect(outcome.blocker).toContain('No synthesis provider');
    const metadata = JSON.parse(
      await readFile(path.join(root, outcome.track, 'metadata.json'), 'utf8')
    ) as {
      status: string;
      phases: Record<string, string>;
      attempts: Record<string, number>;
      commits: { phase: string; commit: string }[];
    };
    expect(metadata.status).toBe('blocked');
    expect(metadata.phases.context).toBe('completed');
    expect(metadata.phases.grammar).toBe('blocked');
    expect(metadata.attempts.grammar).toBe(0);
    expect(metadata.commits[0]?.phase).toBe('context');
    expect(metadata.commits[0]?.commit).toMatch(/^[\da-f]{40}$/);
    await expect(readFile(path.join(root, '.conductor-lock/owner.json'), 'utf8')).rejects.toThrow();
  });
});
