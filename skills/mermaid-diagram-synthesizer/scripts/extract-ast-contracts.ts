import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import {
  argumentsFor,
  executeGate,
  isMain,
  optionsFrom,
  printReport,
  safeOutputWithinRoot,
  withinRoot,
  writeJson,
  type GateOptions,
} from './lib/gate.js';
import {
  createProject,
  declarationRecord,
  gitRevision,
  sha256,
  sourceFile,
  type ContractArtifact,
  type ContractRecord,
} from './lib/context.js';
import { validateContractSnapshot } from './lib/contract-integrity.js';

interface PackageManifest {
  engines?: { node?: string };
  packageManager?: string;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
}

export async function extractContracts(root: string): Promise<ContractArtifact> {
  const project = createProject();
  const diagram = await sourceFile(project, root, 'packages/mermaid/src/diagram-api/types.ts');
  const config = await sourceFile(project, root, 'packages/mermaid/src/config.type.ts');
  const viewport = await sourceFile(
    project,
    root,
    'packages/mermaid/src/rendering-util/setupViewPortForSVG.ts'
  );
  const parser = await sourceFile(
    project,
    root,
    'packages/mermaid/src/diagrams/common/parser/runChevrotainParse.ts'
  );
  const theme = await sourceFile(project, root, 'packages/mermaid/src/themes/theme-default.js');
  const commonDb = await sourceFile(
    project,
    root,
    'packages/mermaid/src/diagrams/common/commonDb.ts'
  );
  const contracts: ContractRecord[] = [
    ...[
      'DiagramDefinition',
      'DiagramDB',
      'DiagramDBBase',
      'ParserDefinition',
      'DiagramRenderer',
      'ExternalDiagramDefinition',
    ].map((name) => declarationRecord(diagram, root, name)),
    declarationRecord(config, root, 'MermaidConfig'),
    declarationRecord(viewport, root, 'setupViewPortForSVG'),
    declarationRecord(parser, root, 'runChevrotainParse'),
  ];
  const themeFactory =
    theme.getVariableDeclaration('getThemeVariables') ?? theme.getFunction('getThemeVariables');
  if (!themeFactory) {
    throw new Error('The default theme no longer exports getThemeVariables.');
  }
  const callSignatures = themeFactory.getType().getCallSignatures();
  const returnType = callSignatures[0]?.getReturnType();
  if (!returnType) {
    throw new Error('Cannot resolve the live getThemeVariables return type.');
  }
  contracts.push({
    name: 'ThemeVariables',
    sourcePath: 'packages/mermaid/src/themes/theme-default.js',
    kind: 'DerivedTypeAlias',
    signature:
      "type ThemeVariables = ReturnType<typeof import('../../themes/theme-default.js').getThemeVariables>;",
    sha256: sha256(theme.getFullText()),
    properties: returnType
      .getProperties()
      .map((property) => property.getName())
      .sort(),
    provenanceNote:
      'Mermaid has no canonical exported ThemeVariables interface in diagram-api. This alias derives from the actual default-theme factory, following existing Mermaid renderer practice.',
  });
  for (const name of [
    'setAccTitle',
    'getAccTitle',
    'setAccDescription',
    'getAccDescription',
    'setDiagramTitle',
    'getDiagramTitle',
    'clear',
  ]) {
    contracts.push({
      ...declarationRecord(commonDb, root, name),
      provenanceNote:
        'These upstream helpers share module-scoped metadata. Store metadata per DB instance; a direct method alias does not establish isolation.',
    });
  }
  const rootManifestText = await readFile(withinRoot(root, 'package.json'), 'utf8');
  const mermaidManifestText = await readFile(
    withinRoot(root, 'packages/mermaid/package.json'),
    'utf8'
  );
  const rootManifest = JSON.parse(rootManifestText) as PackageManifest;
  const mermaidManifest = JSON.parse(mermaidManifestText) as PackageManifest;
  const dependencyNames = new Set([
    'typescript',
    'chevrotain',
    'd3',
    'roughjs',
    'dagre-d3-es',
    'vitest',
    'fast-check',
    '@playwright/test',
    'axe-core',
    'ts-morph',
    'rbush',
    'eslint',
    'oxlint',
    'esbuild',
    'vite',
    'tsx',
  ]);
  const rootDeclarations = {
    ...rootManifest.dependencies,
    ...rootManifest.devDependencies,
  };
  const mermaidDeclarations = {
    ...mermaidManifest.dependencies,
    ...mermaidManifest.devDependencies,
  };
  const declarations = { ...mermaidDeclarations, ...rootDeclarations };
  const declaredDependencies = Object.fromEntries(
    Object.entries(declarations)
      .filter(([name]) => dependencyNames.has(name))
      .sort(([a], [b]) => a.localeCompare(b))
  );
  const selectDependencies = (items: Record<string, string>) =>
    Object.fromEntries(
      Object.entries(items)
        .filter(([name]) => dependencyNames.has(name))
        .sort(([a], [b]) => a.localeCompare(b))
    );
  let lockfile: ContractArtifact['toolchain']['lockfile'] = null;
  try {
    const lock = await readFile(withinRoot(root, 'pnpm-lock.yaml'), 'utf8');
    lockfile = { path: 'pnpm-lock.yaml', sha256: sha256(lock) };
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT')) {
      throw error;
    }
  }
  return {
    schemaVersion: 1,
    sourceRevision: gitRevision(root),
    extractedAt: new Date().toISOString(),
    contracts,
    toolchain: {
      nodeRequirement: rootManifest.engines?.node ?? null,
      nodeObserved: process.version,
      packageManager: rootManifest.packageManager ?? null,
      declaredDependencies,
      rootDeclaredDependencies: selectDependencies(rootDeclarations),
      mermaidDeclaredDependencies: selectDependencies(mermaidDeclarations),
      lockfile,
      manifests: {
        root: { path: 'package.json', sha256: sha256(rootManifestText) },
        mermaid: {
          path: 'packages/mermaid/package.json',
          sha256: sha256(mermaidManifestText),
        },
      },
    },
  };
}

export async function verifyContext(options: GateOptions) {
  return executeGate('context-contracts', options, async (report) => {
    const output = await safeOutputWithinRoot(options.root, 'conductor/ast-contracts.json');
    const artifact = await extractContracts(options.root);
    await validateContractSnapshot(options.root, artifact);
    let snapshot = artifact;
    let unchanged = false;
    try {
      const previous = JSON.parse(await readFile(output, 'utf8')) as ContractArtifact;
      const timestamp = previous?.extractedAt;
      if (
        typeof timestamp === 'string' &&
        Number.isFinite(Date.parse(timestamp)) &&
        isDeepStrictEqual(previous, {
          ...artifact,
          extractedAt: timestamp,
          sourceRevision: previous.sourceRevision,
        })
      ) {
        try {
          // Preserve an older revision only after independently checking its
          // ancestry and every current source/manifest/lockfile hash.
          await validateContractSnapshot(options.root, previous);
          snapshot = previous;
          unchanged = true;
        } catch {
          // Invalid or stale provenance is replaced by the freshly admitted
          // artifact; it must never be retained merely because content matches.
        }
      }
    } catch (error) {
      if (
        !(error instanceof SyntaxError) &&
        !(error instanceof Error && 'code' in error && error.code === 'ENOENT')
      ) {
        throw error;
      }
    }
    // The gate report records the current checkout separately. An identical,
    // admitted source snapshot keeps its original provenance and bytes.
    await safeOutputWithinRoot(options.root, output);
    if (!unchanged) {
      await writeJson(output, artifact);
    }
    report.measurements = {
      artifact: path.relative(options.root, output),
      contracts: artifact.contracts.length,
      sourceRevision: snapshot.sourceRevision,
      checkoutRevision: artifact.sourceRevision,
      lockfileSha256: artifact.toolchain.lockfile?.sha256 ?? null,
      themeType: 'derived from live JS factory; not a claimed upstream interface',
    };
  });
}

if (isMain(import.meta.url)) {
  const options = optionsFrom(argumentsFor());
  printReport(await verifyContext(options));
}
