import { mkdtemp, mkdir, readFile, rm, writeFile, copyFile, symlink } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, expect, it } from 'vitest';

const temporary: string[] = [];
afterEach(async () => {
  for (const directory of temporary.splice(0)) {
    await rm(directory, { recursive: true, force: true });
  }
});

async function fixture() {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'mermaid-overlay-install-'));
  temporary.push(directory);
  const source = path.join(directory, 'overlay');
  const target = path.join(directory, 'mermaid');
  await mkdir(path.join(source, 'scripts'), { recursive: true });
  await mkdir(path.join(source, 'conductor'), { recursive: true });
  const sourceFiles = {
    'package.json': '{"name":"mermaid-monorepo","private":true}\n',
    'packages/mermaid/package.json': '{"name":"mermaid"}\n',
    'pnpm-lock.yaml': "lockfileVersion: '9.0'\n",
    'packages/mermaid/src/diagram-api/types.ts': 'export interface DiagramDefinition {}\n',
    'packages/mermaid/src/diagram-api/diagram-orchestration.ts': 'export const diagrams = {};\n',
    'packages/mermaid/src/diagrams/common/parser/runChevrotainParse.ts':
      'export function runChevrotainParse() {}\n',
  };
  for (const [relative, contents] of Object.entries(sourceFiles)) {
    const filename = path.join(target, relative);
    await mkdir(path.dirname(filename), { recursive: true });
    await writeFile(filename, contents);
  }
  const git = (...args: string[]) => {
    const result = spawnSync('git', args, { cwd: target, encoding: 'utf8' });
    expect(result.status, result.stdout + result.stderr).toBe(0);
    return result.stdout.trim();
  };
  git('init', '--quiet');
  git('add', '.');
  git(
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.invalid',
    'commit',
    '--quiet',
    '-m',
    'Explicit Mermaid installer source fixture'
  );
  const fixtureRevision = git('rev-parse', 'HEAD');
  const program = path.join(source, 'scripts/apply-overlay.py');
  await copyFile(
    fileURLToPath(new URL('../../../scripts/apply-overlay.py', import.meta.url)),
    program
  );
  const productionPreflight = await readFile(
    fileURLToPath(new URL('../../../scripts/mermaid_source.py', import.meta.url)),
    'utf8'
  );
  const productionRevision = /MERMAID_REVISION = '([\da-f]{40})'/.exec(productionPreflight)?.[1];
  expect(productionRevision).toHaveLength(40);
  // This temporary source commit exercises the unchanged real Git ancestry and
  // source-file checks. It is fixture evidence, never production installation.
  await writeFile(
    path.join(source, 'scripts/mermaid_source.py'),
    productionPreflight.replace(
      `MERMAID_REVISION = '${productionRevision}'`,
      `MERMAID_REVISION = '${fixtureRevision}'`
    )
  );
  const contents = '# Fixture context\n';
  await writeFile(path.join(source, 'conductor/index.md'), contents);
  await writeFile(
    path.join(source, 'files-manifest.json'),
    JSON.stringify({
      schemaVersion: 1,
      files: [
        { path: 'conductor/index.md', sha256: createHash('sha256').update(contents).digest('hex') },
      ],
    })
  );
  const run = () => spawnSync('python3', [program, '--target', target], { encoding: 'utf8' });
  return { directory, source, target, run, contents, git };
}

it('installs exact bytes and preserves existing ignore rules on a second run', async () => {
  const f = await fixture();
  await writeFile(path.join(f.target, '.gitignore'), 'user-artifacts/\n');
  const first = f.run();
  expect(first.status, first.stdout + first.stderr).toBe(0);
  expect(await readFile(path.join(f.target, 'conductor/index.md'), 'utf8')).toBe(f.contents);
  const firstIgnore = await readFile(path.join(f.target, '.gitignore'), 'utf8');
  const again = f.run();
  expect(again.status, again.stdout + again.stderr).toBe(0);
  expect(JSON.parse(again.stdout).copied).toEqual([]);
  expect(await readFile(path.join(f.target, '.gitignore'), 'utf8')).toBe(firstIgnore);
  expect(firstIgnore).toContain('user-artifacts/');
});

it('reports existing context conflicts without overwriting bytes', async () => {
  const f = await fixture();
  await mkdir(path.join(f.target, 'conductor'));
  await writeFile(path.join(f.target, 'conductor/index.md'), '# User context\n');
  const result = f.run();
  expect(result.status).toBe(2);
  expect(JSON.parse(result.stdout).files).toEqual(['conductor/index.md']);
  expect(await readFile(path.join(f.target, 'conductor/index.md'), 'utf8')).toBe(
    '# User context\n'
  );
});

it('rejects tampered source bytes before copying', async () => {
  const f = await fixture();
  await writeFile(path.join(f.source, 'conductor/index.md'), 'tampered');
  const result = f.run();
  expect(result.status, result.stdout + result.stderr).toBe(2);
  expect(JSON.parse(result.stderr).error).toContain('Overlay integrity check failed');
  await expect(readFile(path.join(f.target, 'conductor/index.md'))).rejects.toMatchObject({
    code: 'ENOENT',
  });
});

it('rejects a linked ignore file before any overlay mutation', async () => {
  const f = await fixture();
  const outside = path.join(f.directory, 'outside-ignore');
  await writeFile(outside, 'retained\n');
  await symlink(outside, path.join(f.target, '.gitignore'));
  const result = f.run();
  expect(result.status, result.stdout + result.stderr).toBe(2);
  expect(JSON.parse(result.stderr).error).toContain('linked .gitignore');
  expect(await readFile(outside, 'utf8')).toBe('retained\n');
  await expect(readFile(path.join(f.target, 'conductor/index.md'))).rejects.toMatchObject({
    code: 'ENOENT',
  });
});

it('rejects an unrelated Git history before copying the overlay', async () => {
  const f = await fixture();
  f.git('checkout', '--orphan', 'unrelated');
  f.git(
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.invalid',
    'commit',
    '--quiet',
    '-m',
    'Unrelated history with matching fixture paths'
  );
  const result = f.run();
  expect(result.status, result.stdout + result.stderr).toBe(2);
  const report = JSON.parse(result.stdout);
  expect(report.reason).toContain('Pinned Mermaid source preflight failed');
  expect(report.diagnostics.some((message: string) => message.includes('not an ancestor'))).toBe(
    true
  );
  await expect(readFile(path.join(f.target, 'conductor/index.md'))).rejects.toMatchObject({
    code: 'ENOENT',
  });
});
