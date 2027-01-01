import type { Lexer } from 'chevrotain';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { existingWithinRoot, jsonFile, withinRoot } from './gate.js';
import type { GateOptions } from './gate.js';
import type { GrammarAdapter, GrammarManifest, JsonValue } from './grammar-contracts.js';

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export async function loadGrammarManifest(options: GateOptions): Promise<GrammarManifest> {
  if (!options.manifest) {
    throw new Error('A --manifest root-relative JSON file is required.');
  }
  const filename = await existingWithinRoot(options.root, options.manifest);
  const value = await jsonFile<unknown>(filename);
  if (
    !record(value) ||
    value.schemaVersion !== 1 ||
    typeof value.diagramId !== 'string' ||
    !/^[a-z][\d_a-z-]*$/.test(value.diagramId) ||
    !record(value.grammar) ||
    typeof value.grammar.adapter !== 'string'
  ) {
    throw new Error(
      'Invalid grammar manifest: schemaVersion 1, diagramId, and grammar.adapter are required.'
    );
  }
  withinRoot(options.root, value.grammar.adapter);
  const cases = value.grammar.cases ?? 1000;
  const maxParseMs = value.grammar.maxParseMs ?? 15;
  const timeoutMs = value.grammar.timeoutMs ?? 60000;
  if (typeof cases !== 'number' || !Number.isSafeInteger(cases) || cases < 1000 || cases > 100000) {
    throw new Error('grammar.cases must be an integer from 1000 to 100000.');
  }
  if (
    typeof maxParseMs !== 'number' ||
    !Number.isFinite(maxParseMs) ||
    maxParseMs <= 0 ||
    maxParseMs > 15
  ) {
    throw new Error('grammar.maxParseMs must be greater than zero and at most 15.');
  }
  if (
    typeof timeoutMs !== 'number' ||
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs < 1000 ||
    timeoutMs > 600000
  ) {
    throw new Error('grammar.timeoutMs must be an integer from 1000 to 600000.');
  }
  return {
    schemaVersion: 1,
    diagramId: value.diagramId,
    grammar: { adapter: value.grammar.adapter, cases, maxParseMs, timeoutMs },
  };
}

export async function loadGrammarAdapter(
  root: string,
  manifest: GrammarManifest
): Promise<GrammarAdapter> {
  const filename = await existingWithinRoot(root, manifest.grammar.adapter);
  const module: unknown = await import(pathToFileURL(filename).href);
  const adapter = record(module) ? module.default : undefined;
  if (!record(adapter)) {
    throw new Error('Grammar adapter must have a default object export.');
  }
  for (const name of ['createLexer', 'createParser', 'createDb', 'parse', 'serialize']) {
    if (typeof adapter[name] !== 'function') {
      throw new Error(`Grammar adapter lacks ${name}().`);
    }
  }
  if (!Array.isArray(adapter.tokens) || adapter.tokens.length === 0) {
    throw new Error('Adapter tokens must be a nonempty array.');
  }
  if (!record(adapter.validCases) || typeof adapter.validCases.generate !== 'function') {
    throw new Error('Adapter validCases must be a fast-check arbitrary.');
  }
  for (const name of ['invalidInputs', 'isolationCases', 'coverageCases']) {
    if (!Array.isArray(adapter[name]) || adapter[name].length === 0) {
      throw new Error(`Adapter ${name} must be a nonempty array.`);
    }
  }
  if ((adapter.isolationCases as unknown[]).length < 2) {
    throw new Error('At least two distinct isolation cases are required.');
  }
  return adapter as unknown as GrammarAdapter;
}

/** Use the adapter's installed dependency so token categories retain their owning runtime. */
export async function loadGrammarLexerConstructor(
  root: string,
  manifest: GrammarManifest
): Promise<typeof Lexer> {
  const adapterUrl = pathToFileURL(await existingWithinRoot(root, manifest.grammar.adapter));
  const filename = createRequire(adapterUrl).resolve('chevrotain');
  const module: unknown = await import(pathToFileURL(filename).href);
  if (!record(module) || typeof module.Lexer !== 'function') {
    throw new Error('The adapter Chevrotain dependency must export a Lexer constructor.');
  }
  return module.Lexer as typeof Lexer;
}

/** Canonical JSON rejects hidden non-JSON state instead of silently discarding it. */
export function canonical(value: JsonValue): string {
  const ancestors = new Set<object>();
  function normalize(item: JsonValue): JsonValue {
    if (item === null || typeof item === 'string' || typeof item === 'boolean') {
      return item;
    }
    if (typeof item === 'number') {
      if (!Number.isFinite(item)) {
        throw new Error('Snapshots cannot contain non-finite numbers.');
      }
      return item;
    }
    if (typeof item !== 'object' || item === undefined) {
      throw new Error('Snapshots must be explicit JSON values.');
    }
    if (ancestors.has(item)) {
      throw new Error('Snapshots cannot contain cycles.');
    }
    ancestors.add(item);
    let normalized: JsonValue;
    if (Array.isArray(item)) {
      normalized = item.map(normalize);
    } else {
      const prototype = Object.getPrototypeOf(item) as unknown;
      if (prototype !== Object.prototype && prototype !== null) {
        throw new Error(
          'Snapshot objects must be plain records; normalize Maps and Sets explicitly.'
        );
      }
      const result: Record<string, JsonValue> = Object.create(null) as Record<string, JsonValue>;
      for (const key of Object.keys(item).sort()) {
        result[key] = normalize(item[key]);
      }
      normalized = result;
    }
    ancestors.delete(item);
    return normalized;
  }
  return JSON.stringify(normalize(value));
}

export function errorLocation(
  error: unknown
): { line: number; column: number; message: string } | undefined {
  const message = error instanceof Error ? error.message : String(error);
  const candidate = error as {
    line?: unknown;
    column?: unknown;
    location?: { line?: unknown; column?: unknown };
  } | null;
  const line = candidate?.line ?? candidate?.location?.line;
  const column = candidate?.column ?? candidate?.location?.column;
  if (
    typeof line === 'number' &&
    typeof column === 'number' &&
    Number.isInteger(line) &&
    Number.isInteger(column) &&
    line > 0 &&
    column > 0
  ) {
    return { line, column, message };
  }
  return undefined;
}

export function locatedError(error: unknown, source: string): ReturnType<typeof errorLocation> {
  const location = errorLocation(error);
  if (!location) {
    return undefined;
  }
  const lines = source.split(/\r\n|\r|\n/);
  const line = lines[location.line - 1];
  if (line === undefined || location.column > line.length + 1) {
    return undefined;
  }
  return location;
}
