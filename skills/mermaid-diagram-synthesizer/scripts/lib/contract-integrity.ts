/**
 * Verify that a scoped Conductor context is derived from complete, current
 * Mermaid source and toolchain provenance. This module intentionally imports
 * only Node builtins so source admission can be tested before npm install.
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import type { ContractArtifact } from './context.js';

const requiredContracts = new Set([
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
]);
const hex64 = /^[\da-f]{64}$/i;
const hex40 = /^[\da-f]{40}$/i;
const sha256 = (value: string): string => createHash('sha256').update(value).digest('hex');

function safePath(relative: string): boolean {
  return (
    typeof relative === 'string' &&
    relative.length > 0 &&
    !relative.includes('\\') &&
    relative.split('/').every((part) => part.length > 0 && part !== '..' && part !== '.') &&
    !path.posix.isAbsolute(relative) &&
    relative === path.posix.normalize(relative)
  );
}

async function rootedRead(root: string, relative: string): Promise<string> {
  if (!safePath(relative)) {
    throw new Error(`Unsafe source path: ${relative}`);
  }
  const base = await realpath(root);
  let current = base;
  try {
    for (const component of relative.split('/')) {
      current = path.join(current, component);
      if ((await lstat(current)).isSymbolicLink()) {
        throw new Error(`Unsafe source path: ${relative} (symlink)`);
      }
    }
    if (!path.relative(base, current) || path.relative(base, current).startsWith(`..${path.sep}`)) {
      throw new Error(`Unsafe source path: ${relative}`);
    }
    return await readFile(current, 'utf8');
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Unsafe source path:')) {
      throw error;
    }
    throw new Error(`Unsafe source path or missing source: ${relative}`, { cause: error });
  }
}

function ancestryConfirmed(root: string, revision: string): boolean {
  try {
    execFileSync('git', ['cat-file', '-e', `${revision}^{commit}`], {
      cwd: root,
      timeout: 10000,
      stdio: 'ignore',
    });
    execFileSync('git', ['merge-base', '--is-ancestor', revision, 'HEAD'], {
      cwd: root,
      timeout: 10000,
      stdio: 'ignore',
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Reject absent, tampered or stale declarations and build inputs before any
 * stage receives source context. A later unrelated commit may descend from the
 * recorded revision; changing a declaration or package manifest cannot pass.
 */
export async function validateContractSnapshot(
  root: string,
  artifact: ContractArtifact
): Promise<void> {
  if (artifact?.schemaVersion !== 1 || !Array.isArray(artifact.contracts)) {
    throw new Error('Unsupported AST contract artifact. Run extract-ast-contracts.ts first.');
  }
  const names = new Set<string>();
  const sources = new Map<string, string>();
  for (const contract of artifact.contracts) {
    if (!contract || typeof contract.name !== 'string') {
      throw new Error('Invalid contract name in AST artifact.');
    }
    if (names.has(contract.name)) {
      throw new Error(`Duplicate contract: ${contract.name}`);
    }
    names.add(contract.name);
    if (typeof contract.signature !== 'string' || !contract.signature.trim()) {
      throw new Error(`Contract ${contract.name} has invalid signature.`);
    }
    if (!safePath(contract.sourcePath)) {
      throw new Error(`Unsafe source path: ${contract.sourcePath}`);
    }
    if (typeof contract.sha256 !== 'string' || !hex64.test(contract.sha256)) {
      throw new Error(`Contract ${contract.name} has invalid source hash.`);
    }
    let current = sources.get(contract.sourcePath);
    if (current === undefined) {
      current = sha256(await rootedRead(root, contract.sourcePath));
      sources.set(contract.sourcePath, current);
    }
    if (current !== contract.sha256) {
      throw new Error(
        `Stale AST contract for ${contract.name}; run extract-ast-contracts.ts again.`
      );
    }
  }
  const missing = [...requiredContracts].filter((name) => !names.has(name));
  if (missing.length) {
    throw new Error(`Missing required contracts: ${missing.join(', ')}`);
  }

  const toolchain = artifact.toolchain;
  if (!toolchain?.manifests?.root || !toolchain.manifests?.mermaid) {
    throw new Error('Missing package manifest provenance; re-extract live contracts.');
  }
  for (const [label, expectedPath] of [
    ['root', 'package.json'],
    ['mermaid', 'packages/mermaid/package.json'],
  ] as const) {
    const record = toolchain.manifests[label];
    if (record.path !== expectedPath || !hex64.test(record.sha256)) {
      throw new Error(`Invalid package manifest provenance: ${label}`);
    }
    if (sha256(await rootedRead(root, record.path)) !== record.sha256) {
      throw new Error(`Stale package manifest: ${record.path}; re-extract live contracts.`);
    }
  }
  const lock = toolchain.lockfile;
  if (lock === null) {
    let unrecordedLockfile = false;
    try {
      await rootedRead(root, 'pnpm-lock.yaml');
      unrecordedLockfile = true;
    } catch (error) {
      if (
        !(
          error instanceof Error &&
          error.message.startsWith('Unsafe source path or missing source:')
        )
      ) {
        throw error;
      }
    }
    if (unrecordedLockfile || toolchain.packageManager?.startsWith('pnpm@')) {
      throw new Error('Missing package lockfile provenance; re-extract live contracts.');
    }
  } else {
    if (!lock || lock.path !== 'pnpm-lock.yaml' || !hex64.test(lock.sha256)) {
      throw new Error('Invalid package lockfile provenance.');
    }
    if (sha256(await rootedRead(root, lock.path)) !== lock.sha256) {
      throw new Error('Stale package lockfile; re-extract live contracts.');
    }
  }
  const revision = artifact.sourceRevision;
  if (
    revision !== null &&
    (typeof revision !== 'string' || !hex40.test(revision) || !ancestryConfirmed(root, revision))
  ) {
    throw new Error(`Source revision ${revision} is not an ancestor of the current worktree.`);
  }
  if (revision === null) {
    try {
      const current = execFileSync('git', ['rev-parse', '--verify', 'HEAD'], {
        cwd: root,
        encoding: 'utf8',
        timeout: 10000,
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (hex40.test(current)) {
        throw new Error(
          'Versioned Mermaid checkout cannot use a contract artifact without sourceRevision.'
        );
      }
    } catch (error) {
      if (error instanceof Error && error.message.includes('without sourceRevision')) {
        throw error;
      }
      // Unversioned, deliberately scoped test fixtures may record null.
    }
  }
}
