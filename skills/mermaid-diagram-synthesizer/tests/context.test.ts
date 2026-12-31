import {
  cp,
  mkdtemp,
  mkdir,
  readFile,
  readlink,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractContracts, verifyContext } from '../scripts/extract-ast-contracts.js';
import { classifyTopology, createContextSlice, routeExemplar } from '../scripts/route-exemplar.js';
import { lintDiagram, lintSourceText } from '../scripts/lint-diagram-ast.js';
import { writeJson } from '../scripts/lib/gate.js';

const temporary: string[] = [];
afterEach(async () => {
  vi.useRealTimers();
  await Promise.all(
    temporary.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  );
});

async function workspace(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'mermaid-context-test-'));
  temporary.push(root);
  return root;
}

async function put(root: string, filename: string, text: string): Promise<void> {
  const target = path.join(root, filename);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, text);
}

async function fixture(): Promise<string> {
  const root = await workspace();
  await put(
    root,
    'package.json',
    JSON.stringify({
      engines: { node: '>=22.12.0' },
      packageManager: 'pnpm@10.30.3',
      devDependencies: { typescript: '~5.8.3' },
    })
  );
  await put(
    root,
    'packages/mermaid/package.json',
    JSON.stringify({ dependencies: { chevrotain: '^13.2.0' } })
  );
  await put(root, 'pnpm-lock.yaml', 'lockfileVersion: 9.0\n');
  await put(
    root,
    'packages/mermaid/src/diagram-api/types.ts',
    [
      'export interface DiagramDB { clear(): void; }',
      'export interface DiagramDefinition { db: DiagramDB; }',
      'export type DiagramDBBase<T> = DiagramDB & { config: T };',
      'export interface ParserDefinition { parse(input: string): void; }',
      'export interface DiagramRenderer { draw(): void; }',
      'export interface ExternalDiagramDefinition { id: string; }',
    ].join('\n')
  );
  await put(
    root,
    'packages/mermaid/src/config.type.ts',
    'export interface MermaidConfig { theme?: string; }'
  );
  await put(
    root,
    'packages/mermaid/src/rendering-util/setupViewPortForSVG.ts',
    'export const setupViewPortForSVG = (svg: unknown, padding: number, cssDiagram: string, useMaxWidth: boolean): void => {};'
  );
  await put(
    root,
    'packages/mermaid/src/diagrams/common/parser/runChevrotainParse.ts',
    'export function runChevrotainParse(config: unknown, input: string): void {}'
  );
  await put(
    root,
    'packages/mermaid/src/themes/theme-default.js',
    'export const getThemeVariables = () => ({ primaryColor: "blue", primaryTextColor: "black" });'
  );
  await put(
    root,
    'packages/mermaid/src/diagrams/common/commonDb.ts',
    [
      "let title = '';",
      "export const clear = (): void => { title = ''; };",
      ...['AccTitle', 'AccDescription', 'DiagramTitle'].flatMap((name) => [
        `export const set${name} = (value: string): void => { title = value; };`,
        `export const get${name} = (): string => title;`,
      ]),
    ].join('\n')
  );
  for (const guide of ['chevrotain-parser.md', 'db-state-isolation.md', 'd3-rough-renderer.md']) {
    await put(
      root,
      `conductor/code_styleguides/${guide}`,
      `# ${guide}\nUse the current contracts.\n`
    );
  }
  for (const name of ['usecase', 'pie', 'timeline', 'treemap']) {
    for (const filename of ['renderer.ts', 'detector.ts', 'diagram.ts', 'styles.ts']) {
      await put(
        root,
        `packages/mermaid/src/diagrams/${name}/${filename}`,
        `export const ${filename.split('.')[0]} = () => '${name}';\n`
      );
    }
  }
  return root;
}

describe('live contract extraction and bounded context', () => {
  it('retains verified source provenance across snapshot and unrelated Git commits', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T00:00:00.000Z'));
    const root = await fixture();
    const git = (...args: string[]) =>
      execFileSync('git', args, {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim();
    const commit = (message: string) => {
      git('add', '.');
      git(
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.invalid',
        'commit',
        '-m',
        message
      );
      return git('rev-parse', 'HEAD');
    };
    git('init', '-b', 'main');
    const sourceRevision = commit('Initial source fixture');
    const options = { root, seed: 20261118 };
    const output = path.join(root, 'conductor/ast-contracts.json');
    expect((await verifyContext(options)).status).toBe('pass');
    const first = await readFile(output, 'utf8');
    const routing = {
      ...options,
      name: 'sample',
      spec: 'A directed graph',
      topology: 'DirectedGraph',
      track: 'conductor/tracks/context_smoke',
    };
    const routedOutput = path.join(root, routing.track, 'context-slice.json');
    expect((await routeExemplar(routing)).status).toBe('pass');
    const firstRoute = await readFile(routedOutput, 'utf8');
    commit('Record context snapshots');
    await put(root, 'README.md', '# Unrelated documentation\n');
    const checkoutRevision = commit('Update documentation only');

    vi.setSystemTime(new Date('2026-12-31T00:01:00.000Z'));
    const repeated = await verifyContext(options);
    expect(repeated.status).toBe('pass');
    expect(await readFile(output, 'utf8')).toBe(first);
    expect(repeated.measurements.sourceRevision).toBe(sourceRevision);
    expect(repeated.measurements.checkoutRevision).toBe(checkoutRevision);
    expect((await routeExemplar(routing)).status).toBe('pass');
    expect(await readFile(routedOutput, 'utf8')).toBe(firstRoute);

    await put(
      root,
      'packages/mermaid/src/config.type.ts',
      'export interface MermaidConfig { changed: true; }'
    );
    const changedRevision = commit('Change a real source contract');
    vi.setSystemTime(new Date('2026-12-31T00:02:00.000Z'));
    const changed = await verifyContext(options);
    expect(changed.status).toBe('pass');
    expect(changed.measurements.sourceRevision).toBe(changedRevision);
    const refreshed = await readFile(output, 'utf8');
    expect(refreshed).not.toBe(first);
    expect(JSON.parse(refreshed).extractedAt).toBe('2026-12-31T00:02:00.000Z');

    git('checkout', '--orphan', 'unrelated');
    const unrelatedRevision = commit('Unrelated root with matching fixture content');
    git('checkout', 'main');
    for (const invalidRevision of [null, unrelatedRevision]) {
      await writeJson(output, { ...JSON.parse(refreshed), sourceRevision: invalidRevision });
      const recovered = await verifyContext(options);
      expect(recovered.status).toBe('pass');
      expect(recovered.measurements.sourceRevision).toBe(changedRevision);
      expect(JSON.parse(await readFile(output, 'utf8')).sourceRevision).toBe(changedRevision);
    }
  });

  it.each(['extractor', 'router'] as const)(
    'rejects linked %s snapshot files and destination ancestors',
    async (kind) => {
      for (const linkedPart of ['file', 'ancestor']) {
        const root = await fixture();
        const track = 'conductor/tracks/context_smoke';
        if (kind === 'router') {
          expect((await verifyContext({ root, seed: 20261118 })).status).toBe('pass');
        }
        const run = () =>
          kind === 'extractor'
            ? verifyContext({ root, seed: 20261118 })
            : routeExemplar({
                root,
                seed: 20261118,
                name: 'sample',
                spec: 'A directed graph',
                topology: 'DirectedGraph',
                track,
              });
        const output = path.join(
          root,
          kind === 'extractor' ? 'conductor/ast-contracts.json' : `${track}/context-slice.json`
        );
        let preserved = '';
        let original = '';
        if (linkedPart === 'file') {
          expect((await run()).status).toBe('pass');
          preserved = `${output}.original`;
          await rename(output, preserved);
          original = await readFile(preserved, 'utf8');
          await symlink(path.basename(preserved), output);
        } else {
          const parent = path.dirname(output);
          await mkdir(parent, { recursive: true });
          preserved = `${parent}-original`;
          await rename(parent, preserved);
          await symlink(path.basename(preserved), parent, 'dir');
        }
        const rejected = await run();
        expect(rejected.status).toBe('blocked');
        expect(rejected.diagnostics[0]?.message).toContain('symbolic link');
        if (linkedPart === 'file') {
          expect(await readFile(preserved, 'utf8')).toBe(original);
        } else {
          await expect(
            readFile(path.join(preserved, path.basename(output)), 'utf8')
          ).rejects.toMatchObject({ code: 'ENOENT' });
        }
      }
    }
  );

  it('refuses a linked gate report without changing the existing record', async () => {
    const root = await fixture();
    await put(root, 'reports/original.json', '{"preserve":true}\n');
    await symlink('original.json', path.join(root, 'reports/current.json'));
    const report = await verifyContext({ root, seed: 20261118, report: 'reports/current.json' });
    expect(report.status).toBe('blocked');
    expect(report.diagnostics.some((item) => item.message.includes('symbolic link'))).toBe(true);
    expect(await readFile(path.join(root, 'reports/original.json'), 'utf8')).toBe(
      '{"preserve":true}\n'
    );
    expect(await readlink(path.join(root, 'reports/current.json'))).toBe('original.json');
  });

  it('keeps unchanged extracted snapshots byte-stable and refreshes changed source', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T00:00:00.000Z'));
    const root = await fixture();
    const options = { root, seed: 20261118 };
    const output = path.join(root, 'conductor/ast-contracts.json');
    expect((await verifyContext(options)).status).toBe('pass');
    const first = await readFile(output, 'utf8');

    vi.setSystemTime(new Date('2026-12-31T00:01:00.000Z'));
    const secondRun = await verifyContext(options);
    expect(secondRun.status).toBe('pass');
    expect(secondRun.startedAt).toBe('2026-12-31T00:01:00.000Z');
    expect(await readFile(output, 'utf8')).toBe(first);

    await put(
      root,
      'packages/mermaid/src/config.type.ts',
      'export interface MermaidConfig { theme?: string; themeCSS?: string; }'
    );
    vi.setSystemTime(new Date('2026-12-31T00:02:00.000Z'));
    expect((await verifyContext(options)).status).toBe('pass');
    const changed = await readFile(output, 'utf8');
    expect(changed).not.toBe(first);
    expect(JSON.parse(changed).extractedAt).toBe('2026-12-31T00:02:00.000Z');
    expect(
      JSON.parse(changed).contracts.find((item: { name: string }) => item.name === 'MermaidConfig')
        .signature
    ).toContain('themeCSS');
  });

  it('keeps unchanged routed snapshots byte-stable and still validates fresh context', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-31T00:00:00.000Z'));
    const root = await fixture();
    expect((await verifyContext({ root, seed: 20261118 })).status).toBe('pass');
    const options = {
      root,
      seed: 20261118,
      name: 'sample',
      spec: 'A directed graph',
      topology: 'DirectedGraph',
      track: 'conductor/tracks/context_smoke',
    };
    const output = path.join(root, options.track, 'context-slice.json');
    expect((await routeExemplar(options)).status).toBe('pass');
    const first = await readFile(output, 'utf8');

    vi.setSystemTime(new Date('2026-12-31T00:01:00.000Z'));
    expect((await routeExemplar(options)).status).toBe('pass');
    expect(await readFile(output, 'utf8')).toBe(first);

    await put(
      root,
      'packages/mermaid/src/diagrams/usecase/renderer.ts',
      "export const renderer = () => 'changed usecase renderer';\n"
    );
    vi.setSystemTime(new Date('2026-12-31T00:02:00.000Z'));
    expect((await routeExemplar(options)).status).toBe('pass');
    const changed = await readFile(output, 'utf8');
    expect(changed).not.toBe(first);
    expect(JSON.parse(changed).provenance.extractedAt).toBe('2026-12-31T00:02:00.000Z');
    expect(changed).toContain('changed usecase renderer');

    await put(root, 'package.json', '{"name":"changed manifest"}');
    const stale = await routeExemplar(options);
    expect(stale.status).toBe('blocked');
    expect(stale.diagnostics[0]?.message).toContain('Stale package manifest');
    expect(await readFile(output, 'utf8')).toBe(changed);
  });

  it('extracts interfaces and derives the theme type from the real factory', async () => {
    const root = await fixture();
    const contracts = await extractContracts(root);
    expect(
      contracts.contracts.find((contract) => contract.name === 'DiagramDB')?.signature
    ).toContain('clear(): void');
    expect(
      contracts.contracts.find((contract) => contract.name === 'ThemeVariables')?.properties
    ).toEqual(['primaryColor', 'primaryTextColor']);
    expect(
      contracts.contracts.find((contract) => contract.name === 'setupViewPortForSVG')?.signature
    ).toContain('padding: number');
    expect(contracts.toolchain.declaredDependencies.chevrotain).toBe('^13.2.0');
    expect(contracts.toolchain.lockfile?.sha256).toHaveLength(64);
    expect(contracts.toolchain.manifests.root.sha256).toHaveLength(64);
    expect(contracts.toolchain.manifests.mermaid.sha256).toHaveLength(64);
    expect(contracts.sourceRevision).toBeNull();
  });
  it('routes the four topologies and refuses uncertain classification', () => {
    expect(classifyTopology('A directed dependency graph').topology).toBe('DirectedGraph');
    expect(classifyTopology('A percentage chart').topology).toBe('ProportionalChart');
    expect(classifyTopology('A sequential timeline').topology).toBe('SequentialGrid');
    expect(classifyTopology('A nested hierarchy').topology).toBe('NestedHierarchy');
    expect(() => classifyTopology('Make a useful view')).toThrow('unambiguous');
    expect(() => classifyTopology('A nested timeline')).toThrow('multiple');
    expect(classifyTopology('A nested timeline', 'NestedHierarchy').topology).toBe(
      'NestedHierarchy'
    );
  });
  it('classifies chronological release rows and milestones while rejecting mixed topology cues', () => {
    expect(
      classifyTopology(
        'Create releasegrid with chronological release rows, labelled milestones and accessibility metadata'
      ).topology
    ).toBe('SequentialGrid');
    expect(classifyTopology('A labelled milestone in a release column').topology).toBe(
      'SequentialGrid'
    );
    expect(classifyTopology('Release rows and columns').topology).toBe('SequentialGrid');
    expect(() => classifyTopology('A directed graph of chronological milestones')).toThrow(
      'multiple'
    );
    expect(() => classifyTopology('A nested hierarchy of release rows')).toThrow('multiple');
  });
  it('rejects incomplete or duplicate contract snapshots before routing', async () => {
    const root = await fixture();
    const extracted = await extractContracts(root);
    await writeJson(path.join(root, 'conductor/ast-contracts.json'), {
      ...extracted,
      contracts: extracted.contracts.filter((item) => item.name !== 'DiagramDB'),
    });
    await expect(createContextSlice(root, 'sample', 'A directed graph')).rejects.toThrow(
      'Missing required contracts'
    );
    await writeJson(path.join(root, 'conductor/ast-contracts.json'), {
      ...extracted,
      contracts: [...extracted.contracts, extracted.contracts[0]],
    });
    await expect(createContextSlice(root, 'sample', 'A directed graph')).rejects.toThrow(
      'Duplicate contract'
    );
  });
  it('rejects stale toolchain manifests and lockfile before routing', async () => {
    const root = await fixture();
    const extracted = await extractContracts(root);
    await writeJson(path.join(root, 'conductor/ast-contracts.json'), extracted);
    await put(root, 'package.json', '{"name":"mermaid-monorepo","dependencies":{"new":"1"}}');
    await expect(createContextSlice(root, 'sample', 'A directed graph')).rejects.toThrow(
      'Stale package manifest'
    );
    await put(
      root,
      'package.json',
      JSON.stringify({
        engines: { node: '>=22.12.0' },
        packageManager: 'pnpm@10.30.3',
        devDependencies: { typescript: '~5.8.3' },
      })
    );
    await put(root, 'pnpm-lock.yaml', 'lockfileVersion: 10.0\n');
    await expect(createContextSlice(root, 'sample', 'A directed graph')).rejects.toThrow(
      'Stale package lockfile'
    );
  });
  it('gives the grammar stage no renderer implementation and rejects stale source signatures', async () => {
    const root = await fixture();
    await writeJson(path.join(root, 'conductor/ast-contracts.json'), await extractContracts(root));
    const slice = await createContextSlice(root, 'sample', 'A directed graph');
    expect(slice.stages.layout.exemplar.id).toBe('usecase');
    expect(slice.stages.grammar.files.some((file) => file.path.includes('Renderer'))).toBe(false);
    expect(slice.stages.layout.exemplar.files.length).toBe(4);
    await put(
      root,
      'packages/mermaid/src/config.type.ts',
      'export interface MermaidConfig { changed: true; }'
    );
    await expect(createContextSlice(root, 'sample', 'A directed graph')).rejects.toThrow(
      'Stale AST'
    );
  });
});

describe('AST anti-pattern checks', () => {
  it('requires a real production helper call and accepts direct and namespace aliases', () => {
    const filename = 'packages/mermaid/src/diagrams/sample/parser/sample.chevrotain.ts';
    expect(
      lintSourceText(
        filename,
        "import { runChevrotainParse as run } from '../../common/parser/runChevrotainParse.js'; export const parse = (c: any, s: string) => run(c, s);"
      )
    ).toEqual([]);
    expect(
      lintSourceText(
        filename,
        "import * as helper from '../../common/parser/runChevrotainParse.js'; export const parse = (c: any, s: string) => helper.runChevrotainParse(c, s);"
      )
    ).toEqual([]);
    expect(
      lintSourceText(
        filename,
        "import { runChevrotainParse } from '../../common/parser/runChevrotainParse.js'; export const parse = (runChevrotainParse: () => void) => runChevrotainParse();"
      )[0]?.code
    ).toBe('MISSING_PRODUCTION_PARSE_HELPER');
    expect(
      lintSourceText(
        filename,
        'function runChevrotainParse() {} export const parse = () => runChevrotainParse();'
      )[0]?.code
    ).toBe('MISSING_PRODUCTION_PARSE_HELPER');
  });
  it('requires the exported diagram to use the actual DiagramDefinition contract', () => {
    const filename = 'packages/mermaid/src/diagrams/sample/sampleDiagram.ts';
    expect(
      lintSourceText(
        filename,
        "import type { DiagramDefinition as Definition } from '../../diagram-api/types.js'; export const diagram: Definition = {} as Definition;"
      )
    ).toEqual([]);
    expect(
      lintSourceText(
        filename,
        "import type * as Api from '../../diagram-api/types.js'; export const diagram: Api.DiagramDefinition = {} as Api.DiagramDefinition;"
      )
    ).toEqual([]);
    expect(
      lintSourceText(
        filename,
        'interface DiagramDefinition {} export const diagram: DiagramDefinition = {};'
      )[0]?.code
    ).toBe('UNTYPED_DIAGRAM_DEFINITION');
    expect(lintSourceText(filename, 'export const diagram = {};')[0]?.code).toBe(
      'UNTYPED_DIAGRAM_DEFINITION'
    );
  });
  it('rejects named colours in inline SVG attributes', () => {
    expect(
      lintSourceText(
        'sampleRenderer.ts',
        "export const draw = (svg: any) => svg.attr('fill', 'red');"
      )[0]?.code
    ).toBe('HARDCODED_COLOR');
    expect(
      lintSourceText(
        'sampleRenderer.ts',
        "export const draw = (svg: any) => svg.attr('fill', 'none');"
      )
    ).toEqual([]);
  });
  it('rejects module collection aliases, mutable bindings and static collection fields', () => {
    const diagnostics = lintSourceText(
      'sampleDb.ts',
      'let current = ""; const nodes = new Map(); const edges = []; class Db { static ids = new Set(); }'
    );
    expect(diagnostics.map((item) => item.code)).toEqual([
      'MODULE_MUTABLE_BINDING',
      'MODULE_MUTABLE_COLLECTION',
      'MODULE_MUTABLE_COLLECTION',
      'STATIC_DB_STATE',
    ]);
  });
  it('allows instance collections and truly frozen primitive configuration', () => {
    expect(
      lintSourceText(
        'sampleDb.ts',
        'const config = Object.freeze({ padding: 12 }); export class Db { nodes = new Map(); clear() { this.nodes.clear(); } }'
      )
    ).toEqual([]);
  });
  it('rejects mutable collections hidden beneath a shallow Object.freeze', () => {
    expect(
      lintSourceText('sampleDb.ts', 'const state = Object.freeze({ nodes: [] });').length
    ).toBe(1);
  });
  it('rejects direct, bound, destructured and document-alias global DOM lookups', () => {
    const source =
      'const doc = window.document; const find = doc.querySelector.bind(doc); const {querySelector: q} = document; export const draw = () => { document.querySelector("svg"); find("path"); q("text"); };';
    expect(
      lintSourceText('sampleRenderer.ts', source).filter((item) => item.code === 'GLOBAL_DOM_QUERY')
        .length
    ).toBe(4);
  });
  it('accepts scoped D3 selections and rejects CSS literals', () => {
    expect(
      lintSourceText('sampleRenderer.ts', 'export const draw = (svg: any) => svg.select(".node");')
    ).toEqual([]);
    expect(
      lintSourceText(
        'styles.ts',
        'export default () => `text { fill: #fff; stroke: rgb(1,2,3); }`;'
      )[0]?.code
    ).toBe('HARDCODED_COLOR');
    expect(
      lintSourceText(
        'styles.ts',
        'export default (options: any) => `text { fill: ${options.primaryTextColor}; }`;'
      )
    ).toEqual([]);
  });
  it('fails a diagram containing a legacy JISON source', async () => {
    const root = await workspace();
    await put(
      root,
      'packages/mermaid/src/diagrams/sample/sampleDb.ts',
      'export class Db { nodes = new Map(); }'
    );
    await put(
      root,
      'packages/mermaid/src/diagrams/sample/parser/sample.jison',
      '%start root\n%%\nroot: EOF;'
    );
    const report = await lintDiagram({ root, name: 'sample', seed: 1 });
    expect(report.status).toBe('fail');
    expect(report.diagnostics[0]?.code).toBe('LEGACY_JISON');
  });
});

describe('non-destructive Gemini compatibility bridge', () => {
  it('bootstraps the requested gitlink when Mermaid ignores .agents', async () => {
    const root = await fixture();
    const cached = await workspace();
    await put(root, '.gitignore', '.agents/\n');
    await put(root, 'package.json', '{"name":"mermaid-monorepo","private":true}\n');
    await put(root, 'packages/mermaid/package.json', '{"name":"mermaid"}\n');
    await put(
      root,
      'packages/mermaid/src/diagram-api/diagram-orchestration.ts',
      'export const diagrams = {};\n'
    );
    await put(root, 'AGENTS.md', '# Existing fixture instructions\n');
    await put(root, 'GEMINI.md', '# Existing fixture Gemini instructions\n');
    await put(cached, 'plugin.json', '{"name":"conductor"}\n');
    for (const name of ['status', 'implement', 'review', 'revert', 'new-track', 'setup']) {
      await put(cached, `skills/conductor-${name}/SKILL.md`, '# Local bootstrap fixture\n');
    }
    const git = (cwd: string, args: string[]) =>
      execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      }).trim();
    git(cached, ['init', '-b', 'main']);
    git(cached, ['add', '.']);
    git(cached, [
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.invalid',
      'commit',
      '-m',
      'Bootstrap fixture',
    ]);
    const fixturePin = git(cached, ['rev-parse', 'HEAD']);
    git(root, ['init', '-b', 'main']);
    git(root, ['add', '.']);
    git(root, [
      '-c',
      'user.name=Fixture',
      '-c',
      'user.email=fixture@example.invalid',
      'commit',
      '-m',
      'Explicit Mermaid source fixture',
    ]);
    const sourcePin = git(root, ['rev-parse', 'HEAD']);
    expect(git(root, ['check-ignore', '.agents/plugins/conductor'])).toBe(
      '.agents/plugins/conductor'
    );
    await mkdir(path.join(root, '.git/modules'), { recursive: true });
    git(root, ['clone', '--bare', cached, '.git/modules/conductor']);
    git(root, [
      '--git-dir=.git/modules/conductor',
      'config',
      'remote.origin.url',
      'https://github.com/gemini-cli-extensions/conductor.git',
    ]);
    git(root, ['--git-dir=.git/modules/conductor', 'config', 'core.bare', 'false']);
    const scripts = fileURLToPath(new URL('../../../scripts/', import.meta.url));
    const repository = path.dirname(scripts.replace(/\/$/, ''));
    await cp(scripts, path.join(root, 'scripts'), {
      recursive: true,
      filter: (filename) => !filename.split(path.sep).includes('__pycache__'),
    });
    await cp(path.join(repository, 'conductor'), path.join(root, 'conductor'), {
      recursive: true,
      filter: (filename) => !filename.split(path.sep).includes('.runtime'),
    });
    await put(
      root,
      'skills/mermaid-diagram-synthesizer/SKILL.md',
      await readFile(path.join(repository, 'skills/mermaid-diagram-synthesizer/SKILL.md'), 'utf8')
    );
    const productionBootstrap = await readFile(
      path.join(scripts, 'bootstrap-conductor.sh'),
      'utf8'
    );
    const fixtureBootstrap = productionBootstrap.replace(
      '6e8f9a860bcdd6a2c423473c12e745200688c633',
      fixturePin
    );
    expect(fixtureBootstrap).not.toBe(productionBootstrap);
    await put(root, 'scripts/bootstrap-conductor.sh', fixtureBootstrap);
    // Temporary commits test mechanics only. Production pins and gates remain
    // unchanged in the actual checkout used for installation acceptance.
    for (const [filename, originalPin, temporaryPin] of [
      ['mermaid_source.py', '7a027f757cbecf87d93cb7da591506b66f6f134d', sourcePin],
      ['conductor-doctor.py', '6e8f9a860bcdd6a2c423473c12e745200688c633', fixturePin],
    ] as const) {
      const original = await readFile(path.join(scripts, filename), 'utf8');
      expect(original).toContain(originalPin);
      await put(root, `scripts/${filename}`, original.replaceAll(originalPin, temporaryPin));
    }
    execFileSync('bash', ['scripts/bootstrap-conductor.sh'], {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    expect(git(root, ['ls-files', '--stage', '.agents/plugins/conductor'])).toMatch(/^160{4} /);
    expect(git(path.join(root, '.agents/plugins/conductor'), ['rev-parse', 'HEAD'])).toBe(
      fixturePin
    );
    expect(git(root, ['config', '-f', '.gitmodules', '--get', 'submodule.conductor.url'])).toBe(
      'https://github.com/gemini-cli-extensions/conductor.git'
    );
    const instructions = await readFile(path.join(root, 'AGENTS.md'), 'utf8');
    expect(instructions.startsWith('# Existing fixture instructions\n')).toBe(true);
    execFileSync('bash', ['scripts/bootstrap-conductor.sh'], {
      cwd: root,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    expect(await readFile(path.join(root, 'AGENTS.md'), 'utf8')).toBe(instructions);
    expect(await readFile(path.join(root, '.gitignore'), 'utf8')).toBe('.agents/\n');
    const installed = JSON.parse(
      execFileSync('python3', ['scripts/conductor-doctor.py', '--mode', 'installed'], {
        cwd: root,
        encoding: 'utf8',
      })
    );
    expect(installed.status).toBe('installed');
    expect(installed.diagnostics).toEqual([]);
  });
  it('preserves existing instructions and is byte-idempotent', async () => {
    const root = await workspace();
    await put(root, 'AGENTS.md', '# Existing instructions\nKeep existing content.\n');
    await put(root, '.agents/plugins/conductor/plugin.json', '{"name":"conductor"}\n');
    for (const name of ['status', 'implement', 'review', 'revert', 'new-track', 'setup']) {
      await put(
        root,
        `.agents/plugins/conductor/skills/conductor-${name}/SKILL.md`,
        '# Upstream skill\n'
      );
    }
    const helper = fileURLToPath(
      new URL('../../../scripts/build-gemini-bridge.py', import.meta.url)
    );
    execFileSync('python3', [helper, '--root', root]);
    const first = await readFile(path.join(root, 'AGENTS.md'), 'utf8');
    execFileSync('python3', [helper, '--root', root]);
    expect(await readFile(path.join(root, 'AGENTS.md'), 'utf8')).toBe(first);
    expect(first.startsWith('# Existing instructions')).toBe(true);
    expect(await readlink(path.join(root, '.gemini/extensions/conductor'))).toBe(
      '../../.agents/conductor-gemini-bridge'
    );
    expect(
      JSON.parse(
        await readFile(
          path.join(root, '.agents/conductor-gemini-bridge/gemini-extension.json'),
          'utf8'
        )
      ).name
    ).toBe('conductor');
    execFileSync('python3', [
      '-c',
      'import pathlib, tomllib, sys; [tomllib.loads(p.read_text()) for p in pathlib.Path(sys.argv[1]).rglob("*.toml")]',
      path.join(root, '.agents/conductor-gemini-bridge'),
    ]);
  });
});
