import { lstat, mkdir, readFile, rename, writeFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

export interface Diagnostic {
  code: string;
  message: string;
  file?: string;
  line?: number;
  column?: number;
  details?: Record<string, unknown>;
}

export interface GateReport {
  schemaVersion: 1;
  gate: string;
  status: 'pass' | 'fail' | 'blocked';
  startedAt: string;
  finishedAt: string;
  diagnostics: Diagnostic[];
  measurements: Record<string, unknown>;
}

export interface GateOptions {
  root: string;
  manifest?: string;
  report?: string;
  seed: number;
}

export function argumentsFor(
  extra: Record<string, { type: 'string' | 'boolean'; default?: string | boolean }> = {}
): Record<string, string | boolean | undefined> {
  return parseArgs({
    options: {
      root: { type: 'string', default: process.cwd() },
      manifest: { type: 'string' },
      report: { type: 'string' },
      seed: { type: 'string', default: '20261118' },
      ...extra,
    },
    strict: true,
  }).values;
}

export function optionsFrom(values: Record<string, string | boolean | undefined>): GateOptions {
  const seed = Number(values.seed ?? '20261118');
  if (!Number.isSafeInteger(seed)) {
    throw new Error('Seed must be an integer.');
  }
  return {
    root: path.resolve(String(values.root ?? process.cwd())),
    manifest: typeof values.manifest === 'string' ? values.manifest : undefined,
    report: typeof values.report === 'string' ? values.report : undefined,
    seed,
  };
}

export async function jsonFile<T>(filename: string): Promise<T> {
  return JSON.parse(await readFile(filename, 'utf8')) as T;
}

export async function writeJson(filename: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(filename), { recursive: true });
  const temporary = `${filename}.${process.pid}.tmp`;
  await writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  await rename(temporary, filename);
}

export function withinRoot(root: string, filename: string): string {
  const base = path.resolve(root);
  const resolved = path.resolve(base, filename);
  const relative = path.relative(base, resolved);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error(`Path escapes repository root: ${filename}`);
  }
  return resolved;
}

export async function existingWithinRoot(root: string, filename: string): Promise<string> {
  const base = await realpath(root);
  const resolved = await realpath(withinRoot(base, filename));
  withinRoot(base, resolved);
  return resolved;
}

/** Admit a regular output path without following linked files or ancestors. */
export async function safeOutputWithinRoot(root: string, filename: string): Promise<string> {
  const relative = path.relative(path.resolve(root), withinRoot(root, filename));
  if (!relative) {
    throw new Error('Output must be a file within the repository.');
  }
  const base = await realpath(root);
  const components = relative.split(path.sep);
  let current = base;
  for (const [index, component] of components.entries()) {
    current = path.join(current, component);
    try {
      const entry = await lstat(current);
      if (entry.isSymbolicLink()) {
        throw new Error(`Output path contains a symbolic link: ${relative}`);
      }
      if (index === components.length - 1 ? !entry.isFile() : !entry.isDirectory()) {
        throw new Error(`Output path has an incompatible file or directory: ${relative}`);
      }
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
        break;
      }
      throw error;
    }
  }
  return path.join(base, relative);
}

export function isMain(metaUrl: string): boolean {
  return Boolean(process.argv[1]) && fileURLToPath(metaUrl) === path.resolve(process.argv[1]);
}

export async function executeGate(
  gate: string,
  options: GateOptions,
  work: (report: GateReport) => void | Promise<void>
): Promise<GateReport> {
  const report: GateReport = {
    schemaVersion: 1,
    gate,
    status: 'pass',
    startedAt: new Date().toISOString(),
    finishedAt: '',
    diagnostics: [],
    measurements: {},
  };
  try {
    await work(report);
    if (report.diagnostics.length > 0 && report.status === 'pass') {
      report.status = 'fail';
    }
  } catch (error) {
    report.status = 'blocked';
    report.diagnostics.push({
      code: 'GATE_EXECUTION_ERROR',
      message: error instanceof Error ? error.message : String(error),
    });
  }
  report.finishedAt = new Date().toISOString();
  if (options.report) {
    try {
      await writeJson(await safeOutputWithinRoot(options.root, options.report), report);
    } catch (error) {
      report.status = 'blocked';
      report.diagnostics.push({
        code: 'GATE_REPORT_WRITE_ERROR',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return report;
}

export function printReport(report: GateReport): void {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exitCode = report.status === 'pass' ? 0 : report.status === 'fail' ? 1 : 2;
}
