import { afterEach, describe, expect, it, vi } from 'vitest';
import { chmod, mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import type * as FsPromises from 'node:fs/promises';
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
  configurationContext: false,
  failNextGeometry: false,
  failNextQuality: false,
  failReopenWrite: false,
  gateCommands: [] as { destination: string; gates: GateCommand[] }[],
}));
vi.mock('node:fs/promises', async (importOriginal) => {
  const original = await importOriginal<typeof FsPromises>();
  return {
    ...original,
    writeFile: async (...args: Parameters<typeof original.writeFile>) => {
      if (
        state.failReopenWrite &&
        typeof args[0] === 'string' &&
        args[0].includes('/quality-reopen-history/attempt-3/capabilities.json')
      ) {
        state.failReopenWrite = false;
        throw new Error('Injected quality history write failure.');
      }
      return original.writeFile(...args);
    },
  };
});
vi.mock('../scripts/lib/run-gates.js', async (importOriginal) => {
  const original = await importOriginal<typeof RunGates>();
  return {
    ...original,
    runGateSequence: async (options: GateOptions, gates: GateCommand[], destination: string) => {
      if (!state.mockContext) {
        return original.runGateSequence(options, gates, destination);
      }
      state.gateCommands.push({ destination, gates: structuredClone(gates) });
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
          const configDeclaration = state.configurationContext
            ? await readFile(path.join(options.root, 'packages/mermaid/src/config.type.ts'), 'utf8')
            : undefined;
          await writeFile(
            path.join(options.root, track, 'context-slice.json'),
            JSON.stringify({
              schemaVersion: 1,
              diagramId: 'sample',
              topology: 'DirectedGraph',
              stages: {
                grammar: { fixture: true },
                layout: { fixture: true, ...(configDeclaration ? { configDeclaration } : {}) },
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
              build: {
                sourceRevision: `${await mustRun('git', ['rev-parse', 'HEAD'], options.root)}:inputs-sha256:${sha256(content)}`,
              },
              outputs: {
                [`${output}/entry.mjs`]: {
                  sha256: sha256(content),
                  bytes: Buffer.byteLength(content),
                },
              },
            })
          );
        }
        if (gate.gate === 'config-types' && state.configurationContext && state.failNextGeometry) {
          await writeFile(
            path.join(options.root, 'packages/mermaid/src/config.type.ts'),
            'export interface MermaidConfig { sample?: { padding?: number } }\n'
          );
        }
        if (gate.gate === 'geometry' && state.failNextGeometry) {
          state.failNextGeometry = false;
          configurePendingWorker();
          reports.push({
            ...pass(gate.gate),
            status: 'fail',
            diagnostics: [
              {
                code: 'FIXTURE_LAYOUT_FAILURE',
                message: 'A controlled layout repair is required.',
              },
            ],
          });
          break;
        }
        if (gate.gate === 'quality' && state.failNextQuality) {
          state.failNextQuality = false;
          reports.push({
            ...pass(gate.gate),
            status: 'fail',
            diagnostics: [{ code: 'FIXTURE_QUALITY_FAILURE', message: 'Repair quality once.' }],
          });
        } else {
          reports.push(pass(gate.gate));
        }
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

function configurePendingWorker(tamperHash = false): void {
  // A protocol fixture only; production provider calls remain independently evidenced.
  const source = `const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');let input='';process.stdin.on('data',part=>input+=part);process.stdin.on('end',()=>{const file='conductor/.runtime/provider-requests/${'a'.repeat(32)}/request.json';fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,input);process.stdout.write(JSON.stringify({schemaVersion:1,status:'awaiting_provider',requestPath:file,requestSha256:${tamperHash ? "'0'.repeat(64)" : "crypto.createHash('sha256').update(input).digest('hex')"}}));process.exitCode=75;});`;
  vi.stubEnv('CONDUCTOR_WORKER_COMMAND', JSON.stringify([process.execPath, '-e', source]));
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

function configureStateMachineWorker(
  rejectFirst = false,
  existingGrammarIntegration = false,
  expectedLabels: string[] = []
): void {
  // Gates are replaced only for these state-machine tests; no generated fixture is qualified as production code.
  const source = `let input = ''; process.stdin.on('data', part => input += part); process.stdin.on('end', () => {
    if (${rejectFirst}) {
      const fs = require('node:fs'); const marker = 'conductor/.runtime/rejected-protocol-fixture';
      if (!fs.existsSync(marker)) {
        fs.writeFileSync(marker, 'A protocol fixture response was rejected once.');
        process.stdout.write(JSON.stringify({unexpected: true}));
        return;
      }
    }
    const request = JSON.parse(input); const prefix = 'packages/mermaid/src/diagrams/sample/';
    const grammar = ['parser/sample.tokens.ts','parser/sample.lexer.ts','parser/sample.parser.ts','parser/sample.visitor.ts','parser/sampleModelBuilder.ts','parser/sample.chevrotain.ts','sampleTypes.ts','sampleDb.ts','validation/adapter.ts','validation/manifest.json'];
    if (${existingGrammarIntegration}) grammar.push('sampleDiagram.ts', 'sample.spec.ts');
    const layout = ['sampleRenderer.ts','styles.ts','sampleDiagram.ts','sampleDetector.ts'];
    const paths = request.stage === 'grammar' ? grammar.map(name => prefix + name) : request.stage === 'layout' ? layout.map(name => prefix + name) : ['packages/mermaid/src/docs/syntax/sample.md','.changeset/conductor-sample.md'];
    const manifest = {schemaVersion:1,diagramId:'sample',grammar:{adapter:prefix+'validation/adapter.ts',cases:1000,maxParseMs:15},browser:{fixtures:[{id:'ordinary',source:'sample',minNodes:1,minLabels:1,expectedLabels:${JSON.stringify(expectedLabels)}},{id:'long',source:'sample',minNodes:1,minLabels:1},{id:'unicode',source:'sample',minNodes:1,minLabels:1}]}};
    const files = paths.map(path => ({path,content:path.endsWith('manifest.json') ? JSON.stringify(manifest) : path.endsWith('.md') ? '# State machine fixture\\n' : 'export {};\\n',previousSha256:request.currentFiles.find(file => file.path === path)?.sha256 ?? null}));
    process.stdout.write(JSON.stringify({summary:'State machine fixture response.',files}));
  });`;
  vi.stubEnv('CONDUCTOR_WORKER_COMMAND', JSON.stringify([process.execPath, '-e', source]));
}
afterEach(async () => {
  state.mockContext = false;
  state.truncateQuality = false;
  state.configurationContext = false;
  state.failNextGeometry = false;
  state.failNextQuality = false;
  state.failReopenWrite = false;
  state.gateCommands = [];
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
  it('retains exact provider bytes and refuses to consume the same attempt twice', async () => {
    const root = await temporary();
    configureStateMachineWorker();
    const directory = 'conductor/tracks/fixture/provider-grammar-1';
    const response = await invokeWorker(request(), root, directory);
    expect(response.invocation?.requestSha256).toBe(sha256(JSON.stringify(request())));
    const before = await readFile(path.join(root, directory, 'receipt.json'));
    await expect(invokeWorker(request(), root, directory)).rejects.toThrow(/already consumed/);
    expect(await readFile(path.join(root, directory, 'receipt.json'))).toEqual(before);
  });
  it('recognizes a deferred request only when its saved bytes match the exact invocation', async () => {
    const root = await temporary();
    configurePendingWorker();
    await expect(invokeWorker(request(), root)).rejects.toMatchObject({
      name: 'WorkerAwaitingProvider',
      requestSha256: sha256(JSON.stringify(request())),
      requestPath: `conductor/.runtime/provider-requests/${'a'.repeat(32)}/request.json`,
    });
    configurePendingWorker(true);
    await expect(invokeWorker(request(), root)).rejects.toThrow(/deferred request identity/i);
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

async function fixtureCommit(root: string): Promise<void> {
  await mustRun('git', ['add', '--all'], root);
  await mustRun(
    'git',
    [
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.invalid',
      'commit',
      '-qm',
      'Reopen fixture state',
    ],
    root
  );
}

async function registeredProductionFixture(root: string): Promise<string> {
  const prefix = 'packages/mermaid/src/diagrams/sample';
  for (const file of [
    'sampleDb.ts',
    'sampleTypes.ts',
    'sampleDiagram.ts',
    'sampleRenderer.ts',
    'sampleDetector.ts',
    'sample.spec.ts',
    'styles.ts',
    'parser/sample.tokens.ts',
    'parser/sample.lexer.ts',
    'parser/sample.parser.ts',
    'parser/sample.visitor.ts',
    'parser/sampleModelBuilder.ts',
    'parser/sample.chevrotain.ts',
  ]) {
    await put(root, `${prefix}/${file}`, 'export const existing = true;\n');
  }
  await put(
    root,
    'packages/mermaid/src/diagram-api/diagram-orchestration.ts',
    "import { sample } from '../diagrams/sample/sampleDetector.js';\nimport { registerLazyLoadedDiagrams } from './detectType.js';\nregisterLazyLoadedDiagrams(sample);\n"
  );
  await fixtureCommit(root);
  return mustRun('git', ['rev-parse', 'HEAD'], root);
}

describe('Existing production requalification', () => {
  it('retains the exact baseline and mode through sequential provider phases and archive', async () => {
    const root = await orchestrationRepository();
    const baselineSource = await registeredProductionFixture(root);
    configureStateMachineWorker(false, true);
    state.mockContext = true;
    const outcome = await orchestrate({
      root,
      name: 'sample',
      spec: 'Preserve the existing syntax.',
      requalifyExisting: true,
    });
    expect(outcome.status, JSON.stringify(outcome)).toBe('completed');
    const metadata = JSON.parse(
      await readFile(path.join(root, outcome.track, 'metadata.json'), 'utf8')
    );
    const capabilities = JSON.parse(
      await readFile(path.join(root, 'conductor/capabilities.json'), 'utf8')
    );
    expect(metadata.qualificationKind).toBe('existing-production');
    expect(metadata.baselineSource).toBe(baselineSource);
    expect(capabilities.diagrams.sample.qualificationKind).toBe('existing-production');
    expect(capabilities.diagrams.sample.baselineSource).toBe(baselineSource);
    expect(metadata.commits.map((item: { phase: string }) => item.phase)).toEqual([
      'context',
      'grammar',
      'layout',
      'quality',
      'archive',
    ]);
    for (const phase of ['grammar', 'layout', 'quality']) {
      const request = JSON.parse(
        await readFile(path.join(root, outcome.track, `provider-${phase}-1/request.json`), 'utf8')
      );
      expect(request.instructions).toContain(
        'Preserve the existing production syntax and registration'
      );
      if (phase === 'grammar') {
        expect(request.instructions).toContain('Bind the instance factories atomically');
        const paths = request.currentFiles.map((file: { path: string }) => file.path);
        expect(paths).toContain('packages/mermaid/src/diagrams/sample/sampleDiagram.ts');
        expect(paths).toContain('packages/mermaid/src/diagrams/sample/sample.spec.ts');
        expect(paths).not.toContain('packages/mermaid/src/diagrams/sample/sampleRenderer.ts');
        expect(paths).not.toContain('packages/mermaid/src/diagram-api/diagram-orchestration.ts');
      }
    }
    const lastQuality = [...state.gateCommands]
      .reverse()
      .find(({ gates }) => gates.some(({ gate }) => gate === 'quality'));
    expect(lastQuality?.gates.map(({ gate }) => gate)).toEqual(['geometry', 'quality']);
    const nativeStages = state.gateCommands.filter(({ gates }) =>
      gates.some(({ gate }) => gate === 'repository-types')
    );
    expect(nativeStages).toHaveLength(2);
    for (const { gates } of nativeStages) {
      const typeIndex = gates.findIndex(({ gate }) => gate === 'repository-types');
      expect(gates[typeIndex - 1]).toEqual({ gate: 'native-build', args: ['build'] });
      expect(gates[typeIndex - 2].gate).toBe('diagram-tests');
    }
  });

  it('rejects conflicting creation modes without changing the repository', async () => {
    const root = await orchestrationRepository();
    await registeredProductionFixture(root);
    const before = await repositoryBytes(root);
    await expect(
      orchestrate({
        root,
        name: 'sample',
        spec: 'A graph.',
        adoptExisting: true,
        requalifyExisting: true,
      })
    ).rejects.toThrow(/conflict|exclusive/i);
    expect(await repositoryBytes(root)).toEqual(before);
  });

  it.each(['unregistered', 'missing parser', 'untracked detector'])(
    'rejects %s source before creating a track',
    async (condition) => {
      const root = await orchestrationRepository();
      await registeredProductionFixture(root);
      const detector = 'packages/mermaid/src/diagrams/sample/sampleDetector.ts';
      if (condition === 'unregistered') {
        await put(
          root,
          'packages/mermaid/src/diagram-api/diagram-orchestration.ts',
          "import { sample } from '../diagrams/sample/sampleDetector.js';\n"
        );
      } else if (condition === 'missing parser') {
        await rm(path.join(root, 'packages/mermaid/src/diagrams/sample/parser/sample.parser.ts'));
      } else {
        await mustRun('git', ['rm', '--cached', detector], root);
        await put(root, '.gitignore', `.conductor-lock/\nconductor/.runtime/\n${detector}\n`);
      }
      await fixtureCommit(root);
      const before = await repositoryBytes(root);
      await expect(
        orchestrate({ root, name: 'sample', spec: 'A graph.', requalifyExisting: true })
      ).rejects.toThrow();
      expect(await repositoryBytes(root)).toEqual(before);
    }
  );

  it('resumes its recorded mode without a flag and rejects explicit mode drift or competing tracks', async () => {
    const root = await orchestrationRepository();
    const baselineSource = await registeredProductionFixture(root);
    state.mockContext = true;
    configurePendingWorker();
    const options = { root, name: 'sample', spec: 'Preserve the existing syntax.' };
    const first = await orchestrate({ ...options, requalifyExisting: true });
    expect(first.status).toBe('awaiting_provider');
    const metadata = JSON.parse(
      await readFile(path.join(root, first.track, 'metadata.json'), 'utf8')
    );
    const before = await repositoryBytes(root);
    await expect(
      orchestrate({ ...options, resume: metadata.track_id, adoptExisting: true })
    ).rejects.toThrow(/mode/i);
    expect(await repositoryBytes(root)).toEqual(before);
    await expect(
      orchestrate({ ...options, spec: 'A competing contract.', requalifyExisting: true })
    ).rejects.toThrow(/existing track|competing/i);
    configureStateMachineWorker();
    const resumed = await orchestrate({ ...options, resume: metadata.track_id });
    expect(resumed.status, JSON.stringify(resumed)).toBe('completed');
    const finished = JSON.parse(
      await readFile(path.join(root, resumed.track, 'metadata.json'), 'utf8')
    );
    expect(finished.baselineSource).toBe(baselineSource);
    expect(finished.qualificationKind).toBe('existing-production');
  });

  it.each(['changed', 'removed'])(
    'rejects %s baseline identity even when metadata was committed',
    async (change) => {
      const root = await orchestrationRepository();
      await registeredProductionFixture(root);
      state.mockContext = true;
      configurePendingWorker();
      const options = { root, name: 'sample', spec: 'Preserve the existing syntax.' };
      const first = await orchestrate({ ...options, requalifyExisting: true });
      const file = path.join(root, first.track, 'metadata.json');
      const metadata = JSON.parse(await readFile(file, 'utf8'));
      if (change === 'changed') {
        metadata.baselineSource = await mustRun('git', ['rev-parse', 'HEAD'], root);
      } else {
        delete metadata.baselineSource;
        delete metadata.qualificationKind;
      }
      await writeFile(file, JSON.stringify(metadata));
      await fixtureCommit(root);
      const before = await repositoryBytes(root);
      await expect(orchestrate({ ...options, resume: metadata.track_id })).rejects.toThrow(
        /baseline|immutable/i
      );
      expect(await repositoryBytes(root)).toEqual(before);
    }
  );
});

async function treeBytes(root: string, relative: string): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const entry of await readdir(path.join(root, relative), { withFileTypes: true })) {
    const filename = `${relative}/${entry.name}`;
    if (entry.isDirectory()) {
      Object.assign(result, await treeBytes(root, filename));
    } else {
      result[filename] = (await readFile(path.join(root, filename))).toString('base64');
    }
  }
  return result;
}

async function repositoryBytes(root: string): Promise<unknown> {
  const files: Record<string, string | null> = {};
  for (const filename of (
    await mustRun('git', ['ls-files', '-co', '--exclude-standard', '-z'], root)
  )
    .split('\0')
    .filter(Boolean)) {
    files[filename] = await readFile(path.join(root, filename))
      .then((bytes) => bytes.toString('base64'))
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code !== 'ENOENT') {
          throw error;
        }
        return null;
      });
  }
  return {
    head: await mustRun('git', ['rev-parse', 'HEAD'], root),
    index: (await readFile(path.join(root, '.git/index'))).toString('base64'),
    files,
  };
}

async function completedReopenFixture() {
  const root = await orchestrationRepository();
  state.mockContext = true;
  state.failNextQuality = true;
  configureStateMachineWorker();
  const options = { root, name: 'sample', spec: 'A directed graph.' };
  const outcome = await orchestrate(options);
  expect(outcome.status, JSON.stringify(outcome)).toBe('completed');
  const metadata = JSON.parse(
    await readFile(path.join(root, outcome.track, 'metadata.json'), 'utf8')
  );
  expect(metadata.attempts.quality).toBe(2);
  return { root, options, archive: outcome.track, metadata };
}

describe('Quality reopening', () => {
  it('preserves the archived bytes and earlier phases, pauses attempt three, and resumes its exact reason without a flag', async () => {
    const { root, options, archive, metadata: original } = await completedReopenFixture();
    const oldFiles = await treeBytes(root, archive);
    const oldCapabilities = await readFile(path.join(root, 'conductor/capabilities.json'));
    const reason =
      '  Repair the beta warning and registry consistency. 🧭\nKeep the exact specification.  ';
    configurePendingWorker();
    const paused = await orchestrate({
      ...options,
      resume: original.track_id,
      reopenQuality: reason,
    });
    expect(paused.status, JSON.stringify(paused)).toBe('awaiting_provider');
    expect(paused.track).toBe(`conductor/tracks/${original.track_id}`);
    await expect(readFile(path.join(root, archive, 'metadata.json'))).rejects.toThrow();
    const current = JSON.parse(
      await readFile(path.join(root, paused.track, 'metadata.json'), 'utf8')
    );
    expect(current.commits).toEqual(original.commits.slice(0, 3));
    expect(current.attempts).toEqual(original.attempts);
    expect(current.phases).toEqual({
      context: 'completed',
      grammar: 'completed',
      layout: 'completed',
      quality: 'awaiting_provider',
    });
    expect(current.pendingProvider.attempt).toBe(3);
    expect(current.pendingProvider.request.specification).toBe(options.spec);
    expect(current.pendingProvider.request.diagnostics).toEqual([
      { code: 'QUALITY_REOPEN', message: reason },
    ]);
    expect(current.pendingProvider.request.instructions).toContain('betaDiagrams.ts');
    expect(current.pendingProvider.request.instructions).toContain('```warning');
    const history = `${paused.track}/quality-reopen-history/attempt-3`;
    expect((await readFile(path.join(root, history, 'metadata.json'))).toString('base64')).toBe(
      oldFiles[`${archive}/metadata.json`]
    );
    expect(await readFile(path.join(root, history, 'capabilities.json'))).toEqual(oldCapabilities);
    for (const filename of [
      'plan.md',
      'gate-report.json',
      'context-slice.json',
      'browser-gates.json',
      'final-context.json',
    ]) {
      expect((await readFile(path.join(root, history, filename))).toString('base64')).toBe(
        oldFiles[`${archive}/${filename}`]
      );
    }
    const historyBytes = await treeBytes(root, history);
    for (const [filename, bytes] of Object.entries(oldFiles)) {
      if (/\/(attempt-|provider-)/.test(filename)) {
        expect(
          (await readFile(path.join(root, filename.replace(archive, paused.track)))).toString(
            'base64'
          )
        ).toBe(bytes);
      }
    }
    expect(
      JSON.parse(await readFile(path.join(root, 'conductor/capabilities.json'), 'utf8')).diagrams
        .sample
    ).toBeUndefined();
    expect(await readFile(path.join(root, 'conductor/tracks.md'), 'utf8')).not.toContain(
      'Accepted capability'
    );
    const reopening = await mustRun(
      'git',
      ['log', '--format=%H', '--grep=reopen quality', '-1'],
      root
    );
    expect(reopening).toMatch(/^[\da-f]{40}$/);
    const paths = (
      await mustRun('git', ['diff-tree', '--no-commit-id', '--name-only', '-r', reopening], root)
    ).split('\n');
    expect(paths.some((filename) => filename.startsWith(`${archive}/`))).toBe(true);
    expect(
      paths.every(
        (filename) =>
          filename.startsWith(`${archive}/`) ||
          filename.startsWith(`${paused.track}/`) ||
          ['conductor/tracks.md', 'conductor/capabilities.json'].includes(filename)
      )
    ).toBe(true);
    const originalRequest = await readFile(
      path.join(root, current.pendingProvider.requestPath),
      'utf8'
    );
    const waiting = await orchestrate({ ...options, resume: original.track_id });
    expect(waiting.status).toBe('awaiting_provider');
    const stillPending = JSON.parse(
      await readFile(path.join(root, waiting.track, 'metadata.json'), 'utf8')
    );
    expect(stillPending.pendingProvider).toEqual(current.pendingProvider);
    configureStateMachineWorker();
    const accepted = await orchestrate({ ...options, resume: original.track_id });
    expect(accepted.status, JSON.stringify(accepted)).toBe('completed');
    expect(accepted.track).toBe(archive);
    const final = JSON.parse(await readFile(path.join(root, archive, 'metadata.json'), 'utf8'));
    expect(final.attempts).toEqual({ ...original.attempts, quality: 3 });
    expect(final.commits.slice(0, 3)).toEqual(original.commits.slice(0, 3));
    expect(final.commits.map((receipt: { phase: string }) => receipt.phase)).toEqual([
      'context',
      'grammar',
      'layout',
      'quality',
      'archive',
    ]);
    expect(
      await readFile(path.join(root, archive, 'provider-quality-3/request.json'), 'utf8')
    ).toBe(originalRequest);
    for (const [filename, bytes] of Object.entries(historyBytes)) {
      expect(
        (await readFile(path.join(root, filename.replace(paused.track, archive)))).toString(
          'base64'
        )
      ).toBe(bytes);
    }
    const capability = JSON.parse(
      await readFile(path.join(root, 'conductor/capabilities.json'), 'utf8')
    ).diagrams.sample;
    expect(capability.commits).toEqual(final.commits);
    expect(capability.specificationHash).toBe(original.specificationHash);
    const report = JSON.parse(await readFile(path.join(root, archive, 'gate-report.json'), 'utf8'));
    expect(report.reports.map((entry: GateReport) => entry.gate)).toEqual([
      'ast',
      'grammar',
      'fuzz',
      'isolation',
      'config-types',
      'diagram-tests',
      'native-build',
      'repository-types',
      'candidate-build',
      'geometry',
      'quality',
    ]);
    const commands = state.gateCommands.flatMap(({ gates }) =>
      gates.filter((gate) => gate.gate === 'diagram-tests')
    );
    expect(commands[0].args).toEqual([
      'exec',
      'vitest',
      'run',
      'packages/mermaid/src/diagrams/sample',
    ]);
    expect(commands[1].args).toEqual(commands[0].args);
    for (const gate of commands.slice(2)) {
      expect(gate.args).toEqual([
        ...commands[0].args,
        'packages/mermaid/src/docs/.vitepress/betaDiagrams.spec.ts',
      ]);
    }
    expect(await mustRun('git', ['status', '--porcelain=v1'], root)).toBe('');
  });

  it.each(['', ' \n\t', '🧭'.repeat(2001)])(
    'rejects an empty or oversized reason without changing repository bytes (%#)',
    async (reopenQuality) => {
      const { root, options, metadata } = await completedReopenFixture();
      const before = await repositoryBytes(root);
      await expect(
        orchestrate({ ...options, resume: metadata.track_id, reopenQuality })
      ).rejects.toThrow(/reason|2000|nonblank/i);
      expect(await repositoryBytes(root)).toEqual(before);
    }
  );

  it.each([
    'missing resume',
    'wrong diagram',
    'wrong specification',
    'dirty tracked',
    'dirty untracked',
    'dirty index',
    'active twin',
  ])('rejects %s before mutation', async (scenario) => {
    const { root, options, metadata } = await completedReopenFixture();
    const supplied = {
      ...options,
      resume: metadata.track_id as string | undefined,
      reopenQuality: 'Repair beta documentation.',
    };
    if (scenario === 'missing resume') {
      supplied.resume = undefined;
    }
    if (scenario === 'wrong diagram') {
      supplied.name = 'another';
    }
    if (scenario === 'wrong specification') {
      supplied.spec += ' Different.';
    }
    if (scenario === 'dirty tracked' || scenario === 'dirty index') {
      await put(root, 'packages/mermaid/src/config.type.ts', 'export const dirty = true;\n');
    }
    if (scenario === 'dirty untracked') {
      await put(root, 'unrelated.txt', 'Do not commit me.\n');
    }
    if (scenario === 'dirty index') {
      await mustRun('git', ['add', 'packages/mermaid/src/config.type.ts'], root);
    }
    if (scenario === 'active twin') {
      await mkdir(path.join(root, 'conductor/tracks', metadata.track_id));
    }
    const before = await repositoryBytes(root);
    await expect(orchestrate(supplied)).rejects.toThrow();
    expect(await repositoryBytes(root)).toEqual(before);
  });

  it.each([
    'exhausted',
    'fractional attempts',
    'incomplete status',
    'incomplete phase',
    'pending changes',
    'pending provider',
    'missing receipt',
    'reordered receipts',
    'blob receipt',
    'unrelated commit receipt',
  ])('rejects an archive with %s without mutating it', async (scenario) => {
    const { root, options, archive, metadata } = await completedReopenFixture();
    if (scenario === 'exhausted') {
      metadata.attempts.quality = 5;
    }
    if (scenario === 'fractional attempts') {
      metadata.attempts.quality = 2.5;
    }
    if (scenario === 'incomplete status') {
      metadata.status = 'blocked';
    }
    if (scenario === 'incomplete phase') {
      metadata.phases.layout = 'pending';
    }
    if (scenario === 'pending changes') {
      metadata.pendingChanges = [];
    }
    if (scenario === 'pending provider') {
      metadata.pendingProvider = {};
    }
    if (scenario === 'missing receipt') {
      metadata.commits.pop();
    }
    if (scenario === 'reordered receipts') {
      [metadata.commits[0], metadata.commits[1]] = [metadata.commits[1], metadata.commits[0]];
    }
    if (scenario === 'blob receipt') {
      metadata.commits[4].commit = await mustRun(
        'git',
        ['rev-parse', 'HEAD:conductor/tracks.md'],
        root
      );
    }
    if (scenario === 'unrelated commit receipt') {
      const tree = await mustRun('git', ['rev-parse', 'HEAD^{tree}'], root);
      metadata.commits[4].commit = await mustRun(
        'git',
        [
          '-c',
          'user.name=Fixture',
          '-c',
          'user.email=fixture@example.invalid',
          'commit-tree',
          tree,
          '-m',
          'Unrelated root commit',
        ],
        root
      );
    }
    await put(root, `${archive}/metadata.json`, JSON.stringify(metadata));
    await fixtureCommit(root);
    const before = await repositoryBytes(root);
    await expect(
      orchestrate({
        ...options,
        resume: metadata.track_id,
        reopenQuality: 'Repair beta documentation.',
      })
    ).rejects.toThrow();
    expect(await repositoryBytes(root)).toEqual(before);
  });

  it.each(['history write', 'git commit'])(
    'restores the exact archive, registry, capabilities and index after an injected %s failure',
    async (failure) => {
      const { root, options, metadata } = await completedReopenFixture();
      if (failure === 'git commit') {
        await put(
          root,
          '.git/hooks/pre-commit',
          '#!/bin/sh\nprintf "Injected reopen commit failure.\\n" >&2\nexit 1\n'
        );
        await chmod(path.join(root, '.git/hooks/pre-commit'), 0o755);
      } else {
        state.failReopenWrite = true;
      }
      const before = await repositoryBytes(root);
      await expect(
        orchestrate({
          ...options,
          resume: metadata.track_id,
          reopenQuality: 'Repair beta documentation.',
        })
      ).rejects.toThrow(/injected|commit/i);
      expect(await repositoryBytes(root)).toEqual(before);
      await expect(
        readdir(path.join(root, 'conductor/tracks', metadata.track_id))
      ).rejects.toThrow();
    }
  );

  it('keeps working and staged acceptance withdrawn if a later archive commit fails', async () => {
    const { root, options, archive, metadata } = await completedReopenFixture();
    const oldMetadata = await readFile(path.join(root, archive, 'metadata.json'));
    await put(
      root,
      '.git/hooks/pre-commit',
      `#!/bin/sh\nif [ -f '${archive}/metadata.json' ]; then\n  rm -- "$0"\n  printf 'Injected later archive commit failure.\\n' >&2\n  exit 1\nfi\n`
    );
    await chmod(path.join(root, '.git/hooks/pre-commit'), 0o755);
    const outcome = await orchestrate({
      ...options,
      resume: metadata.track_id,
      reopenQuality: 'Repair beta documentation.',
    }).catch((error: Error) => ({ status: 'blocked', blocker: error.message }));
    expect(outcome.status).toBe('blocked');
    const blocked = JSON.parse(await readFile(path.join(root, archive, 'metadata.json'), 'utf8'));
    expect(blocked.status).toBe('blocked');
    expect(blocked.attempts.quality).toBe(3);
    expect(blocked.commits.slice(0, 3)).toEqual(metadata.commits.slice(0, 3));
    expect(
      await readFile(path.join(root, archive, 'quality-reopen-history/attempt-3/metadata.json'))
    ).toEqual(oldMetadata);
    expect(
      JSON.parse(await readFile(path.join(root, 'conductor/capabilities.json'), 'utf8')).diagrams
        .sample
    ).toBeUndefined();
    expect(
      JSON.parse(await mustRun('git', ['show', ':conductor/capabilities.json'], root)).diagrams
        .sample
    ).toBeUndefined();
    expect(
      JSON.parse(await mustRun('git', ['show', `:${archive}/metadata.json`], root)).status
    ).toBe('blocked');
  });

  it('accepts 2000 Unicode code points, retains the total attempt budget, and leaves no capability when repairs fail', async () => {
    const { root, options, archive, metadata } = await completedReopenFixture();
    state.truncateQuality = true;
    const result = await orchestrate({
      ...options,
      resume: metadata.track_id,
      reopenQuality: '🧭'.repeat(2000),
    });
    expect(result.status).toBe('blocked');
    expect(result.blocker).toContain('quality exhausted five repair attempts');
    const blocked = JSON.parse(
      await readFile(path.join(root, result.track, 'metadata.json'), 'utf8')
    );
    expect(blocked.attempts.quality).toBe(5);
    expect(blocked.commits).toEqual(metadata.commits.slice(0, 3));
    expect(
      JSON.parse(await readFile(path.join(root, 'conductor/capabilities.json'), 'utf8')).diagrams
        .sample
    ).toBeUndefined();
    await expect(readFile(path.join(root, archive, 'metadata.json'))).rejects.toThrow();
  });

  it('preserves the existing no-flag completed archive resume behavior', async () => {
    const { root, options, metadata } = await completedReopenFixture();
    const before = await repositoryBytes(root);
    await expect(orchestrate({ ...options, resume: metadata.track_id })).rejects.toThrow(/ENOENT/);
    expect(await repositoryBytes(root)).toEqual(before);
  });

  it('exposes the CLI flag and requires --resume before creating any track', async () => {
    const root = await orchestrationRepository();
    const before = await repositoryBytes(root);
    const result = await command(
      process.execPath,
      [
        '--import',
        'tsx',
        fileURLToPath(new URL('../scripts/orchestrate-diagram.ts', import.meta.url)),
        '--root',
        root,
        '--name',
        'sample',
        '--spec',
        'A directed graph.',
        '--reopen-quality',
        'Repair beta documentation.',
      ],
      fileURLToPath(new URL('..', import.meta.url))
    );
    expect(result.exitCode).toBe(2);
    expect(result.stderr).toMatch(/requires --resume/);
    expect(await repositoryBytes(root)).toEqual(before);
  });
});

describe('State records, resume integrity and source evidence', () => {
  it.each([80, 100])(
    'keeps the production manifest canonical through repeated gate writes at print width %i',
    async (printWidth) => {
      const root = await orchestrationRepository();
      await put(root, '.prettierrc.json', JSON.stringify({ printWidth }));
      await fixtureCommit(root);
      const labels = ['Alpha', 'Beta', 'Alpha', 'Next', 'Then', 'Synthetic steps'];
      configureStateMachineWorker(false, false, labels);
      state.mockContext = true;
      state.failNextQuality = true;
      const outcome = await orchestrate({ root, name: 'sample', spec: 'A directed graph.' });
      expect(outcome.status, JSON.stringify(outcome)).toBe('completed');
      const relative = 'packages/mermaid/src/diagrams/sample/validation/manifest.json';
      const filename = path.join(root, relative);
      const bytes = await readFile(filename, 'utf8');
      const formatted = await command(
        process.execPath,
        [
          fileURLToPath(new URL('../node_modules/prettier/bin/prettier.cjs', import.meta.url)),
          '--check',
          filename,
        ],
        root
      );
      expect(formatted.exitCode, formatted.stdout + formatted.stderr).toBe(0);
      expect(bytes.includes('"expectedLabels": ["Alpha"')).toBe(printWidth === 100);
      const manifest = JSON.parse(bytes);
      expect(manifest.browser.fixtures[0].expectedLabels).toEqual(labels);
      const metadata = JSON.parse(
        await readFile(path.join(root, outcome.track, 'metadata.json'), 'utf8')
      );
      const runtime = `conductor/.runtime/${metadata.track_id}`;
      expect(manifest.browser.module).toBe(`${runtime}/candidate/entry.mjs`);
      expect(manifest.bundle).toEqual({
        baseline: `${runtime}/baseline/bundle-snapshot.json`,
        candidate: `${runtime}/candidate/bundle-snapshot.json`,
        diagramModule: 'packages/mermaid/src/diagrams/sample/sampleDiagram.ts',
        detectorModule: 'packages/mermaid/src/diagrams/sample/sampleDetector.ts',
        maxAddedBytes: 500,
      });
      expect(manifest.grammar).toEqual({
        adapter: 'packages/mermaid/src/diagrams/sample/validation/adapter.ts',
        cases: 1000,
        maxParseMs: 15,
      });
      expect(metadata.attempts.quality).toBe(2);
      const layout = metadata.commits.find((entry: { phase: string }) => entry.phase === 'layout');
      const prior = await mustRun('git', ['show', `${layout.commit}:${relative}`], root);
      expect(bytes.trimEnd()).toBe(prior);
      expect(await mustRun('git', ['status', '--porcelain=v1'], root)).toBe('');
    }
  );

  it('refreshes configuration context before a failed layout repair pauses, then resumes the exact request', async () => {
    const root = await orchestrationRepository();
    state.mockContext = true;
    state.configurationContext = true;
    state.failNextGeometry = true;
    configureStateMachineWorker();
    const paused = await orchestrate({ root, name: 'sample', spec: 'A directed graph.' });
    expect(paused.status, JSON.stringify(paused)).toBe('awaiting_provider');
    const metadata = JSON.parse(
      await readFile(path.join(root, paused.track, 'metadata.json'), 'utf8')
    );
    expect(metadata.attempts.layout).toBe(1);
    expect(metadata.pendingProvider.attempt).toBe(2);
    expect(metadata.phases.grammar).toBe('completed');
    expect(metadata.phases.layout).toBe('awaiting_provider');
    expect(metadata.pendingProvider.request.diagnostics[0].gate).toBe('geometry');
    const original = await readFile(path.join(root, metadata.pendingProvider.requestPath), 'utf8');
    configureStateMachineWorker();
    const resumed = await orchestrate({
      root,
      name: 'sample',
      spec: 'A directed graph.',
      resume: metadata.track_id,
    });
    expect(resumed.status, JSON.stringify(resumed)).toBe('completed');
    expect(metadata.pendingProvider.request.context.configDeclaration).toContain(
      'padding?: number'
    );
    expect(
      await readFile(path.join(root, resumed.track, 'provider-layout-2/request.json'), 'utf8')
    ).toBe(original);
    const accepted = JSON.parse(
      await readFile(path.join(root, resumed.track, 'metadata.json'), 'utf8')
    );
    expect(accepted.attempts.layout).toBe(2);
    expect(accepted.pendingProvider).toBeUndefined();
    expect(await mustRun('git', ['status', '--porcelain=v1'], root)).toBe('');
  });

  it('retains a rejected deferred response and uses the next bounded repair attempt', async () => {
    const root = await orchestrationRepository();
    state.mockContext = true;
    configurePendingWorker();
    const paused = await orchestrate({ root, name: 'sample', spec: 'A directed graph.' });
    expect(paused.status).toBe('awaiting_provider');
    const metadata = JSON.parse(
      await readFile(path.join(root, paused.track, 'metadata.json'), 'utf8')
    );
    const original = await readFile(path.join(root, metadata.pendingProvider.requestPath), 'utf8');
    configureStateMachineWorker(true);
    const resumed = await orchestrate({
      root,
      name: 'sample',
      spec: 'A directed graph.',
      resume: metadata.track_id,
    });
    expect(resumed.status, JSON.stringify(resumed)).toBe('completed');
    const accepted = JSON.parse(
      await readFile(path.join(root, resumed.track, 'metadata.json'), 'utf8')
    );
    expect(accepted.attempts.grammar).toBe(2);
    expect(accepted.pendingProvider).toBeUndefined();
    const rejected = JSON.parse(
      await readFile(path.join(root, resumed.track, 'attempt-grammar-1.json'), 'utf8')
    );
    expect(rejected.status).toBe('blocked');
    expect(rejected.diagnostics[0].message).toMatch(/unknown properties/);
    expect(
      await readFile(path.join(root, resumed.track, 'provider-grammar-1/request.json'), 'utf8')
    ).toBe(original);
    expect(
      JSON.parse(
        await readFile(path.join(root, resumed.track, 'provider-grammar-1/response.json'), 'utf8')
      )
    ).toEqual({ unexpected: true });
    const repair = JSON.parse(
      await readFile(path.join(root, resumed.track, 'provider-grammar-2/request.json'), 'utf8')
    );
    expect(repair.diagnostics).toEqual(rejected.diagnostics);
    expect(await mustRun('git', ['status', '--porcelain=v1'], root)).toBe('');
  });

  it('checkpoints an outstanding provider without accepting a phase or consuming a repair, then resumes its exact request', async () => {
    const root = await orchestrationRepository();
    state.mockContext = true;
    configurePendingWorker();
    const first = await orchestrate({ root, name: 'sample', spec: 'A directed graph.' });
    expect(first.status, JSON.stringify(first)).toBe('awaiting_provider');
    const metadata = JSON.parse(
      await readFile(path.join(root, first.track, 'metadata.json'), 'utf8')
    );
    expect(metadata.phases.context).toBe('completed');
    expect(metadata.phases.grammar).not.toBe('completed');
    expect(metadata.attempts.grammar).toBe(0);
    expect(metadata.commits.map((item: { phase: string }) => item.phase)).toEqual(['context']);
    expect(metadata.pendingProvider.request.stage).toBe('grammar');
    const original = await readFile(path.join(root, metadata.pendingProvider.requestPath), 'utf8');
    expect(metadata.pendingProvider.requestSha256).toBe(sha256(original));
    const stillPending = await orchestrate({
      root,
      name: 'sample',
      spec: 'A directed graph.',
      resume: metadata.track_id,
    });
    expect(stillPending.status).toBe('awaiting_provider');
    const paused = JSON.parse(
      await readFile(path.join(root, stillPending.track, 'metadata.json'), 'utf8')
    );
    expect(paused.attempts.grammar).toBe(0);
    expect(paused.pendingProvider).toEqual(metadata.pendingProvider);
    configureStateMachineWorker();
    const resumed = await orchestrate({
      root,
      name: 'sample',
      spec: 'A directed graph.',
      resume: metadata.track_id,
    });
    expect(resumed.status, JSON.stringify(resumed)).toBe('completed');
    const attempt = JSON.parse(
      await readFile(path.join(root, resumed.track, 'attempt-grammar-1.json'), 'utf8')
    );
    const provider = path.join(root, resumed.track, attempt.provider.directory);
    expect(await readFile(path.join(provider, 'request.json'), 'utf8')).toBe(original);
    const receipt = JSON.parse(await readFile(path.join(provider, 'receipt.json'), 'utf8'));
    expect(receipt.status).toBe('response_received');
    expect(receipt.requestSha256).toBe(sha256(original));
    expect(receipt.responseSha256).toBe(
      sha256(await readFile(path.join(provider, 'response.json')))
    );
    expect(await mustRun('git', ['status', '--porcelain=v1'], root)).toBe('');
  });

  it('rejects committed source drift while a provider request is outstanding', async () => {
    const root = await orchestrationRepository();
    state.mockContext = true;
    configurePendingWorker();
    const first = await orchestrate({ root, name: 'sample', spec: 'A directed graph.' });
    const metadata = JSON.parse(
      await readFile(path.join(root, first.track, 'metadata.json'), 'utf8')
    );
    await put(
      root,
      'packages/mermaid/src/diagrams/sample/sampleDb.ts',
      'export const changed = true;\n'
    );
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
        'Changed source',
      ],
      root
    );
    configureStateMachineWorker();
    const result = await orchestrate({
      root,
      name: 'sample',
      spec: 'A directed graph.',
      resume: metadata.track_id,
    });
    expect(result.status).toBe('blocked');
    expect(result.blocker).toContain('Pending provider request context/source changed');
    const blocked = JSON.parse(
      await readFile(path.join(root, result.track, 'metadata.json'), 'utf8')
    );
    expect(blocked.attempts.grammar).toBe(0);
    expect(blocked.pendingProvider).toEqual(metadata.pendingProvider);
  });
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
  it.each([
    {
      caseName: 'invalid diagram name',
      name: '../sample',
      spec: 'A graph.',
      message: 'Use a 2–40 character lowercase diagram id',
    },
    {
      caseName: 'blank specification',
      name: 'sample',
      spec: ' \t\n',
      message: 'Specification must contain 1–32000 characters.',
    },
    {
      caseName: 'oversized specification',
      name: 'sample',
      spec: 'x'.repeat(32001),
      message: 'Specification must contain 1–32000 characters.',
    },
  ])('validates $caseName before resume filesystem work', async ({ name, spec, message }) => {
    const root = await temporary();
    await expect(
      orchestrate({ root, name, spec, resume: 'diagram_sample_20261119_abcd1234' })
    ).rejects.toThrow(message);
    expect(await readdir(root)).toEqual([]);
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
