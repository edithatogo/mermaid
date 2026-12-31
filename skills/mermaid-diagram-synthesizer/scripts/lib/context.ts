import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { Node, Project, ScriptTarget, ModuleKind, type SourceFile } from 'ts-morph';
import { existingWithinRoot } from './gate.js';

export interface ContractRecord {
  name: string;
  sourcePath: string;
  kind: string;
  signature: string;
  sha256: string;
  properties?: string[];
  provenanceNote?: string;
}

export interface ContractArtifact {
  schemaVersion: 1;
  sourceRevision: string | null;
  extractedAt: string;
  contracts: ContractRecord[];
  toolchain: {
    nodeRequirement: string | null;
    nodeObserved: string;
    packageManager: string | null;
    declaredDependencies: Record<string, string>;
    rootDeclaredDependencies: Record<string, string>;
    mermaidDeclaredDependencies: Record<string, string>;
    lockfile: { path: string; sha256: string } | null;
    manifests: {
      root: { path: 'package.json'; sha256: string };
      mermaid: { path: 'packages/mermaid/package.json'; sha256: string };
    };
  };
}

export interface SourceSlice {
  path: string;
  sha256: string;
  text: string;
}

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

export function createProject(): Project {
  return new Project({
    skipAddingFilesFromTsConfig: true,
    skipFileDependencyResolution: true,
    compilerOptions: {
      allowJs: true,
      checkJs: false,
      target: ScriptTarget.ES2022,
      module: ModuleKind.NodeNext,
    },
  });
}

export async function readSource(root: string, relative: string): Promise<SourceSlice> {
  const full = await existingWithinRoot(root, relative);
  const text = await readFile(full, 'utf8');
  return {
    path: relative.replaceAll(path.sep, '/'),
    sha256: sha256(text),
    text,
  };
}

export async function sourceFile(
  project: Project,
  root: string,
  relative: string
): Promise<SourceFile> {
  const full = await existingWithinRoot(root, relative);
  return project.addSourceFileAtPath(full);
}

export function declarationRecord(source: SourceFile, root: string, name: string): ContractRecord {
  const declaration =
    source.getInterface(name) ??
    source.getTypeAlias(name) ??
    source.getFunction(name) ??
    source.getVariableDeclaration(name);
  if (!declaration) {
    throw new Error(`Required declaration ${name} is missing from ${source.getFilePath()}`);
  }
  let signature = declaration.getText();
  if (Node.isFunctionDeclaration(declaration)) {
    const body = declaration.getBody();
    if (body) {
      signature = signature.slice(0, body.getStart() - declaration.getStart()).trimEnd() + ';';
    }
  } else if (Node.isVariableDeclaration(declaration)) {
    const initializer = declaration.getInitializer();
    if (
      initializer &&
      (Node.isArrowFunction(initializer) || Node.isFunctionExpression(initializer))
    ) {
      const parameters = initializer
        .getParameters()
        .map((parameter) => parameter.getText())
        .join(', ');
      signature = `export const ${name}: (${parameters}) => ${initializer.getReturnType().getText(initializer)};`;
    }
  }
  return {
    name,
    sourcePath: path.relative(root, source.getFilePath()).replaceAll(path.sep, '/'),
    kind: declaration.getKindName(),
    signature,
    sha256: sha256(source.getFullText()),
  };
}

export function gitRevision(root: string): string | null {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: root,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return null;
  }
}

export async function walkFiles(root: string, relative: string): Promise<string[]> {
  const full = await existingWithinRoot(root, relative);
  const entries = await readdir(full, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const next = path.join(relative, entry.name);
    if (entry.isSymbolicLink()) {
      throw new Error(`Symbolic links are not accepted in diagram source trees: ${next}`);
    }
    if (entry.isDirectory()) {
      files.push(...(await walkFiles(root, next)));
    } else if (entry.isFile()) {
      files.push(next.replaceAll(path.sep, '/'));
    }
  }
  return files;
}
