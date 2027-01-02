import path from 'node:path';
import { argumentsFor, existingWithinRoot, isMain, jsonFile, optionsFrom } from './lib/gate.js';
import { manifestFor } from './orchestrate-diagram.js';

/** Prepare the controller's exact bindings; task_paths still validates all capture hashes. */
export async function prepareCapturedManifest(
  root: string,
  name: string,
  runtime: string
): Promise<string> {
  if (!/^[a-z][\d_a-z-]{1,39}$/.test(name)) {
    throw new Error('Invalid diagram id for captured manifest preparation.');
  }
  if (
    !/^conductor\/\.runtime\/diagram_[\d_a-z-]+$/.test(runtime) ||
    !runtime.startsWith(`conductor/.runtime/diagram_${name}_`)
  ) {
    throw new Error('Captured manifest runtime must belong to the selected diagram.');
  }
  await existingWithinRoot(root, `${runtime}/baseline/bundle-snapshot.json`);
  const candidate = await jsonFile<{ entry?: unknown }>(
    await existingWithinRoot(root, `${runtime}/candidate/bundle-snapshot.json`)
  );
  if (
    typeof candidate.entry !== 'string' ||
    !candidate.entry.startsWith(`${runtime}/candidate/`) ||
    path.posix.normalize(candidate.entry) !== candidate.entry ||
    candidate.entry.includes('\\')
  ) {
    throw new Error('The browser entry must be inside the exact candidate capture.');
  }
  await existingWithinRoot(root, candidate.entry);
  return manifestFor(root, name, runtime, true);
}

if (isMain(import.meta.url)) {
  const args = argumentsFor({ name: { type: 'string' }, runtime: { type: 'string' } });
  try {
    if (typeof args.name !== 'string' || typeof args.runtime !== 'string') {
      throw new Error('--name and --runtime are required.');
    }
    const manifest = await prepareCapturedManifest(optionsFrom(args).root, args.name, args.runtime);
    process.stdout.write(
      `${JSON.stringify({ schemaVersion: 1, status: 'prepared', manifest, diagramAccepted: false })}\n`
    );
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 2;
  }
}
