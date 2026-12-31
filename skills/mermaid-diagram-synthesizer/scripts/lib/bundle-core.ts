import path from 'node:path';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { existingWithinRoot, jsonFile, writeJson, withinRoot, type Diagnostic } from './gate.js';
import type { BundleConfiguration } from './browser-contracts.js';

export interface BuildIdentity {
  tool: string;
  version: string;
  optionsHash: string;
  sourceRevision: string;
}
export interface BundleSnapshot {
  schemaVersion: 1;
  build: BuildIdentity;
  entry: string;
  outputs: Record<
    string,
    {
      bytes: number;
      sha256: string;
      imports: {
        path: string;
        kind: 'static' | 'dynamic';
        external?: boolean;
      }[];
      modules: string[];
    }
  >;
}
interface EsbuildMetafile {
  outputs: Record<
    string,
    {
      bytes: number;
      imports: { path: string; kind: string; external?: boolean }[];
      inputs: Record<string, unknown>;
    }
  >;
}
const sha256 = (content: Uint8Array | string) => createHash('sha256').update(content).digest('hex');
const slash = (value: string) => value.split(path.sep).join('/');

export async function captureEsbuildSnapshot(options: {
  root: string;
  metafile: string;
  entry: string;
  build: BuildIdentity;
  output?: string;
}): Promise<BundleSnapshot> {
  if (
    !/^[\da-f]{64}$/.test(options.build.optionsHash) ||
    !options.build.tool ||
    !options.build.version ||
    !options.build.sourceRevision
  ) {
    throw new Error(
      'Build identity requires tool, version, sourceRevision and SHA-256 optionsHash.'
    );
  }
  const metadata = await jsonFile<EsbuildMetafile>(
    await existingWithinRoot(options.root, options.metafile)
  );
  if (!metadata.outputs || Object.keys(metadata.outputs).length === 0) {
    throw new Error('esbuild metafile has no outputs.');
  }
  const normalize = (name: string) =>
    slash(path.relative(path.resolve(options.root), withinRoot(options.root, name)));
  const outputNames = new Set(Object.keys(metadata.outputs).map(normalize));
  const snapshot: BundleSnapshot = {
    schemaVersion: 1,
    build: options.build,
    entry: normalize(options.entry),
    outputs: {},
  };
  for (const [name, info] of Object.entries(metadata.outputs)) {
    const output = normalize(name);
    const bytes = await readFile(await existingWithinRoot(options.root, name));
    if (bytes.length !== info.bytes) {
      throw new Error(`esbuild byte count disagrees with artifact: ${name}`);
    }
    snapshot.outputs[output] = {
      bytes: bytes.length,
      sha256: sha256(bytes),
      modules: Object.keys(info.inputs).map(normalize).sort(),
      imports: info.imports.map((dependency) => {
        const direct = dependency.external ? dependency.path : normalize(dependency.path);
        const relative = dependency.external
          ? dependency.path
          : normalize(path.join(path.dirname(name), dependency.path));
        return {
          path: outputNames.has(direct) ? direct : relative,
          kind: dependency.kind === 'dynamic-import' ? 'dynamic' : 'static',
          ...(dependency.external ? { external: true } : {}),
        };
      }),
    };
  }
  if (!snapshot.outputs[snapshot.entry]) {
    throw new Error('Requested entry is not an esbuild output.');
  }
  if (options.output) {
    await writeJson(withinRoot(options.root, options.output), snapshot);
  }
  return snapshot;
}

export function eagerClosure(snapshot: BundleSnapshot, entry = snapshot.entry): Set<string> {
  const seen = new Set<string>();
  const visit = (name: string) => {
    if (seen.has(name)) {
      return;
    }
    const output = snapshot.outputs[name];
    if (!output) {
      throw new Error(`Missing output in bundle graph: ${name}`);
    }
    seen.add(name);
    for (const dependency of output.imports) {
      if (dependency.kind === 'static' && !dependency.external) {
        visit(dependency.path);
      }
    }
  };
  visit(entry);
  return seen;
}
function fullClosure(snapshot: BundleSnapshot): Set<string> {
  const seen = new Set<string>();
  const pending = [snapshot.entry];
  while (pending.length > 0) {
    const next = pending.pop()!;
    if (seen.has(next)) {
      continue;
    }
    const output = snapshot.outputs[next];
    if (!output) {
      throw new Error(`Missing output in bundle graph: ${next}`);
    }
    seen.add(next);
    pending.push(
      ...output.imports
        .filter((dependency) => !dependency.external)
        .map((dependency) => dependency.path)
    );
  }
  return seen;
}
async function validateSnapshot(root: string, filename: string): Promise<BundleSnapshot> {
  const snapshot = await jsonFile<BundleSnapshot>(await existingWithinRoot(root, filename));
  if (
    snapshot.schemaVersion !== 1 ||
    !snapshot.build ||
    !snapshot.outputs ||
    !snapshot.entry ||
    !snapshot.outputs[snapshot.entry]
  ) {
    throw new Error(`Invalid bundle snapshot: ${filename}`);
  }
  if (
    !/^[\da-f]{64}$/.test(snapshot.build.optionsHash) ||
    !snapshot.build.tool ||
    !snapshot.build.version ||
    !snapshot.build.sourceRevision
  ) {
    throw new Error('Bundle snapshot lacks a complete build identity.');
  }
  for (const [filename, artifact] of Object.entries(snapshot.outputs)) {
    if (
      !Number.isSafeInteger(artifact.bytes) ||
      artifact.bytes < 0 ||
      !Array.isArray(artifact.imports) ||
      !Array.isArray(artifact.modules)
    ) {
      throw new Error(`Invalid output record: ${filename}`);
    }
    if (
      artifact.imports.some(
        (dependency) =>
          !['static', 'dynamic'].includes(dependency.kind) || typeof dependency.path !== 'string'
      )
    ) {
      throw new Error(`Invalid import graph: ${filename}`);
    }
    const bytes = await readFile(await existingWithinRoot(root, filename));
    if (bytes.length !== artifact.bytes || sha256(bytes) !== artifact.sha256) {
      throw new Error(`Bundle artifact changed after capture: ${filename}`);
    }
  }
  return snapshot;
}

export async function auditBundle(
  root: string,
  configuration: BundleConfiguration | undefined
): Promise<{
  diagnostics: Diagnostic[];
  measurements: Record<string, unknown>;
}> {
  if (!configuration) {
    return {
      diagnostics: [
        {
          code: 'MISSING_BUNDLE_BASELINE',
          message: 'A controlled before/after bundle comparison is required.',
        },
      ],
      measurements: {},
    };
  }
  const diagnostics: Diagnostic[] = [];
  const baseline = await validateSnapshot(root, configuration.baseline);
  const candidate = await validateSnapshot(root, configuration.candidate);
  const budget = configuration.maxAddedBytes ?? 500;
  if (!Number.isFinite(budget) || budget <= 0 || budget > 500) {
    throw new Error('Bundle budget must be positive and no greater than 500 bytes.');
  }
  for (const property of ['tool', 'version', 'optionsHash'] as const) {
    if (baseline.build[property] !== candidate.build[property]) {
      diagnostics.push({
        code: 'INCOMPARABLE_BUNDLE_BUILDS',
        message: `Before and after builds differ in ${property}.`,
      });
    }
  }
  const before = eagerClosure(baseline);
  const after = eagerClosure(candidate);
  const reachable = fullClosure(candidate);
  const size = (snapshot: BundleSnapshot, closure: Set<string>) =>
    [...closure].reduce((sum, name) => sum + snapshot.outputs[name].bytes, 0);
  const previousBytes = size(baseline, before);
  const currentBytes = size(candidate, after);
  const addedBytes = currentBytes - previousBytes;
  if (addedBytes >= budget) {
    diagnostics.push({
      code: 'CORE_BUNDLE_BUDGET',
      message: `Eager entry closure grew by ${addedBytes} bytes; it must grow by fewer than ${budget}.`,
      details: { previousBytes, currentBytes, addedBytes, budget },
    });
  }
  const diagramChunks = Object.entries(candidate.outputs)
    .filter(([, output]) => output.modules.includes(configuration.diagramModule))
    .map(([name]) => name);
  const detectorChunks = Object.entries(candidate.outputs)
    .filter(([, output]) => output.modules.includes(configuration.detectorModule))
    .map(([name]) => name);
  if (diagramChunks.length === 0) {
    diagnostics.push({
      code: 'MISSING_DIAGRAM_CHUNK',
      message: 'Diagram module is absent from candidate artifacts.',
    });
  }
  if (diagramChunks.some((chunk) => after.has(chunk))) {
    diagnostics.push({
      code: 'EAGER_DIAGRAM_IMPORT',
      message: 'Diagram implementation entered the eager entry closure.',
      details: { diagramChunks },
    });
  }
  if (diagramChunks.some((chunk) => !reachable.has(chunk))) {
    diagnostics.push({
      code: 'UNREACHABLE_DIAGRAM_CHUNK',
      message: 'Diagram chunk is not reachable through the entry import graph.',
    });
  }
  if (!detectorChunks.some((chunk) => after.has(chunk))) {
    diagnostics.push({
      code: 'MISSING_EAGER_DETECTOR',
      message: 'Detector is not registered in the eager entry graph.',
    });
  }
  for (const name of after) {
    if (
      candidate.outputs[name].imports.some(
        (dependency) => dependency.external && dependency.kind === 'static'
      )
    ) {
      diagnostics.push({
        code: 'UNMEASURED_EXTERNAL_IMPORT',
        message: `Eager chunk ${name} has an external dependency outside the measured closure.`,
      });
    }
  }
  return {
    diagnostics,
    measurements: {
      baseline: baseline.build,
      candidate: candidate.build,
      previousBytes,
      currentBytes,
      addedBytes,
      strictBudgetBytes: budget,
      diagramChunks,
      detectorChunks,
      method:
        'Raw minified artifact bytes across transitive static entry closure; SHA-256 validated.',
    },
  };
}
