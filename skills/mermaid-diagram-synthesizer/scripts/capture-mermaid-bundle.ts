import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { BuildOptions, Metafile } from 'esbuild';
import type * as Esbuild from 'esbuild';
import {
  argumentsFor,
  executeGate,
  existingWithinRoot,
  isMain,
  optionsFrom,
  printReport,
  withinRoot,
  writeJson,
} from './lib/gate.js';
import type { GateOptions } from './lib/gate.js';
import { captureEsbuildSnapshot } from './lib/bundle-core.js';
import { mustRun } from './lib/process.js';
import { sha256 } from './lib/worker.js';

export async function captureSourceInputs(
  root: string,
  cwd: string,
  metadata: Metafile
): Promise<Record<string, { sha256?: string; bytes: number; virtual?: true }>> {
  const inputs: Record<string, { sha256?: string; bytes: number; virtual?: true }> = {};
  for (const [filename, record] of Object.entries(metadata.inputs).sort(([left], [right]) =>
    left.localeCompare(right)
  )) {
    if (filename.startsWith('(') || filename.includes(':')) {
      inputs[filename] = { bytes: record.bytes, virtual: true };
      continue;
    }
    const physical = filename.split('?')[0];
    const relative = path.relative(root, path.resolve(cwd, physical)).split(path.sep).join('/');
    const bytes = await readFile(await existingWithinRoot(root, relative));
    inputs[filename] = { sha256: sha256(bytes), bytes: bytes.length };
  }
  return inputs;
}

export async function captureMermaidBundle(options: GateOptions & { out: string }) {
  return executeGate('capture-mermaid-bundle', options, async (report) => {
    const root = options.root;
    const require = createRequire(withinRoot(root, 'package.json'));
    const esbuildPath = require.resolve('esbuild');
    const builder = (await import(pathToFileURL(esbuildPath).href)) as typeof Esbuild;
    const utilPath = await existingWithinRoot(root, '.esbuild/util.ts');
    const commonPath = await existingWithinRoot(root, '.build/common.ts');
    const util = (await import(pathToFileURL(utilPath).href)) as {
      defaultOptions: Record<string, unknown>;
      getBuildConfig(options: Record<string, unknown>): BuildOptions;
    };
    const common = (await import(pathToFileURL(commonPath).href)) as {
      packageOptions: { mermaid: unknown };
    };
    const overrides = {
      core: false,
      minify: true,
      format: 'esm',
      metafile: true,
      sourcemap: false,
      profiling: false,
      includeLargeFeatures: true,
    };
    const config = util.getBuildConfig({
      ...util.defaultOptions,
      ...overrides,
      options: common.packageOptions.mermaid,
    });
    const outdir = withinRoot(root, `${options.out}/chunks`);
    const sourceCommit = await mustRun('git', ['rev-parse', 'HEAD'], root);
    const identity = {
      tool: 'esbuild',
      version: builder.version,
      sourceRevision: sourceCommit,
      optionsHash: sha256(
        JSON.stringify({
          overrides,
          buildUtil: sha256(await readFile(utilPath)),
          buildCommon: sha256(await readFile(commonPath)),
          lockfile: sha256(await readFile(await existingWithinRoot(root, 'pnpm-lock.yaml'))),
          nodeMajor: Number(process.versions.node.split('.')[0]),
        })
      ),
    };
    const result = await builder.build({
      ...config,
      outdir,
      write: true,
      logLevel: 'silent',
    });
    if (!result.metafile) {
      throw new Error('Mermaid build returned no metafile.');
    }
    const cwd = config.absWorkingDir ?? root;
    const sourceInputs = await captureSourceInputs(root, cwd, result.metafile);
    const defaultsHelper = await readFile(await existingWithinRoot(root, '.build/jsonSchema.ts'));
    sourceInputs['build-helper:.build/jsonSchema.ts'] = {
      sha256: sha256(defaultsHelper),
      bytes: defaultsHelper.length,
    };
    const sourceManifestSha256 = sha256(JSON.stringify(sourceInputs));
    identity.sourceRevision = `${sourceCommit}:inputs-sha256:${sourceManifestSha256}`;
    const sourceManifest = `${options.out}/source-inputs.json`;
    await writeJson(withinRoot(root, sourceManifest), {
      schemaVersion: 1,
      sourceCommit,
      sourceManifestSha256,
      inputs: sourceInputs,
    });
    const normalized: Metafile = { inputs: {}, outputs: {} };
    const normalize = (filename: string) =>
      path.relative(root, path.resolve(cwd, filename)).split(path.sep).join('/');
    for (const [filename, value] of Object.entries(result.metafile.inputs)) {
      normalized.inputs[normalize(filename)] = value;
    }
    for (const [filename, value] of Object.entries(result.metafile.outputs)) {
      normalized.outputs[normalize(filename)] = {
        ...value,
        inputs: Object.fromEntries(
          Object.entries(value.inputs).map(([key, contribution]) => [normalize(key), contribution])
        ),
        imports: value.imports.map((item) =>
          item.external ? item : { ...item, path: normalize(item.path) }
        ),
        ...(value.entryPoint ? { entryPoint: normalize(value.entryPoint) } : {}),
      };
    }
    const entry = Object.entries(normalized.outputs).find(
      ([, info]) => info.entryPoint === 'packages/mermaid/src/mermaid.ts'
    )?.[0];
    if (!entry) {
      throw new Error('Could not identify Mermaid ESM entry in build metafile.');
    }
    const metafile = `${options.out}/metafile.json`;
    const output = `${options.out}/bundle-snapshot.json`;
    await writeJson(withinRoot(root, metafile), normalized);
    const snapshot = await captureEsbuildSnapshot({
      root,
      metafile,
      entry,
      build: identity,
      output,
    });
    report.measurements = {
      entry,
      snapshot: output,
      sourceManifest,
      sourceManifestSha256,
      outputCount: Object.keys(snapshot.outputs).length,
      build: identity,
    };
  });
}

if (isMain(import.meta.url)) {
  const args = argumentsFor({ out: { type: 'string' } });
  if (typeof args.out !== 'string') {
    throw new Error('--out is required.');
  }
  printReport(await captureMermaidBundle({ ...optionsFrom(args), out: args.out }));
}
