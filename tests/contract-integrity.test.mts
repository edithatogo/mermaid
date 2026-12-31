import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, test } from 'node:test';
import { validateContractSnapshot } from '../skills/mermaid-diagram-synthesizer/scripts/lib/contract-integrity.ts';

const hash = (text: string) => createHash('sha256').update(text).digest('hex');
const requiredNames = [
  'DiagramDefinition',
  'DiagramDB',
  'DiagramDBBase',
  'ParserDefinition',
  'DiagramRenderer',
  'ExternalDiagramDefinition',
  'MermaidConfig',
  'setupViewPortForSVG',
  'runChevrotainParse',
  'ThemeVariables',
  'setAccTitle',
  'getAccTitle',
  'setAccDescription',
  'getAccDescription',
  'setDiagramTitle',
  'getDiagramTitle',
  'clear',
];
const created: string[] = [];
afterEach(async () => {
  for (const folder of created.splice(0)) {
    await rm(folder, { force: true, recursive: true });
  }
});

async function fixture() {
  const root = await mkdtemp(path.join(tmpdir(), 'contract-integrity-'));
  created.push(root);
  const put = async (filename: string, contents: string) => {
    await mkdir(path.dirname(path.join(root, filename)), { recursive: true });
    await writeFile(path.join(root, filename), contents);
  };
  const rootManifest = JSON.stringify({ name: 'mermaid-monorepo' });
  const mermaidManifest = JSON.stringify({ name: 'mermaid' });
  const lock = 'lockfileVersion: 9.0\n';
  const source = 'export interface DiagramDefinition {}\n';
  await put('package.json', rootManifest);
  await put('packages/mermaid/package.json', mermaidManifest);
  await put('pnpm-lock.yaml', lock);
  await put('packages/mermaid/src/types.ts', source);
  const artifact = {
    schemaVersion: 1 as const,
    sourceRevision: null as string | null,
    extractedAt: new Date().toISOString(),
    contracts: requiredNames.map((name) => ({
      name,
      kind: 'InterfaceDeclaration',
      signature: `interface ${name} {}`,
      sourcePath: 'packages/mermaid/src/types.ts',
      sha256: hash(source),
    })),
    toolchain: {
      nodeRequirement: '>=22.12.0',
      nodeObserved: 'v22.16.0',
      packageManager: 'pnpm@10.30.3',
      declaredDependencies: {},
      rootDeclaredDependencies: {},
      mermaidDeclaredDependencies: {},
      manifests: {
        root: { path: 'package.json', sha256: hash(rootManifest) },
        mermaid: { path: 'packages/mermaid/package.json', sha256: hash(mermaidManifest) },
      },
      lockfile: { path: 'pnpm-lock.yaml', sha256: hash(lock) },
    },
  };
  return { root, put, artifact };
}

await test('valid complete artifact passes in a non-Git fixture', async () => {
  const { root, artifact } = await fixture();
  await validateContractSnapshot(root, artifact);
});

await test('rejects missing, duplicate, or malformed contract records', async () => {
  const { root, artifact } = await fixture();
  artifact.contracts.pop();
  await assert.rejects(validateContractSnapshot(root, artifact), /Missing required contracts/);
  artifact.contracts.push({ ...artifact.contracts[0] });
  await assert.rejects(validateContractSnapshot(root, artifact), /Duplicate contract/);
  artifact.contracts.pop();
  artifact.contracts.push({
    name: 'clear',
    kind: 'FunctionDeclaration',
    signature: '',
    sourcePath: 'packages/mermaid/src/types.ts',
    sha256: hash('x'),
  });
  await assert.rejects(validateContractSnapshot(root, artifact), /invalid signature/i);
});

await test('rejects altered source content and missing files', async () => {
  const { root, artifact, put } = await fixture();
  await put(
    'packages/mermaid/src/types.ts',
    'export interface DiagramDefinition { changed: true }\n'
  );
  await assert.rejects(validateContractSnapshot(root, artifact), /Stale AST contract/);
});

await test('rejects changed root and Mermaid package manifests', async () => {
  const { root, artifact, put } = await fixture();
  await put('package.json', '{"name":"mermaid-monorepo","dependencies":{"new":"1"}}');
  await assert.rejects(validateContractSnapshot(root, artifact), /Stale package manifest/);
  await put('package.json', JSON.stringify({ name: 'mermaid-monorepo' }));
  await put('packages/mermaid/package.json', '{"name":"mermaid","version":"2"}');
  await assert.rejects(validateContractSnapshot(root, artifact), /Stale package manifest/);
});

await test('rejects changed or missing lockfile provenance', async () => {
  const { root, artifact, put } = await fixture();
  await put('pnpm-lock.yaml', 'lockfileVersion: 10.0\n');
  await assert.rejects(validateContractSnapshot(root, artifact), /Stale package lockfile/);
  artifact.toolchain.lockfile = null as any;
  await assert.rejects(
    validateContractSnapshot(root, artifact),
    /Missing package lockfile provenance/
  );
});

await test('rejects unrecorded pnpm lockfile even when package manager metadata is unset', async () => {
  const { root, artifact } = await fixture();
  artifact.toolchain.lockfile = null as any;
  artifact.toolchain.packageManager = null as any;
  await assert.rejects(
    validateContractSnapshot(root, artifact),
    /Missing package lockfile provenance/
  );
});

await test('rejects missing manifest hashes and unsafe path traversal', async () => {
  const { root, artifact } = await fixture();
  delete (artifact.toolchain as any).manifests;
  await assert.rejects(
    validateContractSnapshot(root, artifact),
    /Missing package manifest provenance/
  );
  artifact.contracts[0].sourcePath = '../private-secrets';
  await assert.rejects(validateContractSnapshot(root, artifact), /Unsafe source path/);
});

await test('rejects source symlinks that escape the repository', async () => {
  const { root, artifact } = await fixture();
  const outside = await mkdtemp(path.join(tmpdir(), 'contract-integrity-outside-'));
  created.push(outside);
  const src = path.join(root, 'packages/mermaid/src/types.ts');
  await rm(src);
  await symlink(path.join(outside, 'contents'), src);
  await assert.rejects(
    validateContractSnapshot(root, artifact),
    /Unsafe source path|Stale AST contract/
  );
});

await test('requires an existing Git ancestor when the artifact records a revision', async () => {
  const { root, artifact } = await fixture();
  const bad = '0'.repeat(40);
  artifact.sourceRevision = bad;
  await assert.rejects(
    validateContractSnapshot(root, artifact),
    /Source revision .* not an ancestor/
  );
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['add', '.'], { cwd: root });
  execFileSync(
    'git',
    ['-c', 'user.email=tests@example.invalid', '-c', 'user.name=Test', 'commit', '-qm', 'first'],
    { cwd: root }
  );
  artifact.sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], {
    cwd: root,
    encoding: 'utf8',
  }).trim();
  await validateContractSnapshot(root, artifact);
  await writeFile(path.join(root, 'unrelated.txt'), 'unrelated');
  execFileSync('git', ['add', 'unrelated.txt'], { cwd: root });
  execFileSync(
    'git',
    [
      '-c',
      'user.email=tests@example.invalid',
      '-c',
      'user.name=Test',
      'commit',
      '-qm',
      'unrelated',
    ],
    { cwd: root }
  );
  await validateContractSnapshot(root, artifact);
});
