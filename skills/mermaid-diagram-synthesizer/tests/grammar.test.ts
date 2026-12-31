import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyGrammar } from '../scripts/verify-grammar.js';
import { fuzzGrammar } from '../scripts/fuzz-grammar.js';
import { verifyDbIsolation } from '../scripts/verify-db-isolation.js';
import { canonical, errorLocation, locatedError } from '../scripts/lib/grammar-loader.js';
import type { GateOptions } from '../scripts/lib/gate.js';
import type { JsonValue } from '../scripts/lib/grammar-contracts.js';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const fixtureRoot = 'skills/mermaid-diagram-synthesizer/tests/fixtures/grammar';
let temporary: string;

async function options(adapter: string, timeoutMs = 60000): Promise<GateOptions> {
  const filename = path.join(temporary, `${adapter}.json`);
  await writeFile(
    filename,
    JSON.stringify({
      schemaVersion: 1,
      diagramId: 'harness',
      grammar: {
        adapter: `${fixtureRoot}/${adapter}.ts`,
        cases: 1000,
        maxParseMs: 15,
        timeoutMs,
      },
    })
  );
  return { root, manifest: path.relative(root, filename), seed: 20261118 };
}

beforeAll(async () => {
  temporary = await mkdtemp(path.join(root, '.grammar-tests-'));
});
afterAll(async () => {
  if (temporary) {
    await rm(temporary, { recursive: true, force: true });
  }
});

describe('Chevrotain qualification', () => {
  it('validates a complete grammar, fixtures, and located invalid inputs', async () => {
    const report = await verifyGrammar(await options('adapter'));
    expect(report.status, JSON.stringify(report.diagnostics)).toBe('pass');
    expect(report.measurements.ruleCount).toBe(2);
    expect(report.measurements.coveredFeatures).toHaveLength(7);
  });
  it('rejects a shadowed token vocabulary', async () => {
    const report = await verifyGrammar(await options('shadowed-adapter'));
    expect(report.status).toBe('fail');
    expect(report.diagnostics.map((item) => item.code)).toContain('LEXER_DEFINITION_INVALID');
  });
  it('rejects ambiguous alternatives through Chevrotain self-analysis', async () => {
    const report = await verifyGrammar(await options('ambiguous-adapter'));
    expect(report.status).toBe('fail');
    expect(report.diagnostics.map((item) => item.code)).toContain('PARSER_DEFINITION_INVALID');
  });
  it('rejects error responses without source locations', async () => {
    const report = await verifyGrammar(await options('unlocated-adapter'));
    expect(report.status).toBe('fail');
    expect(report.diagnostics.map((item) => item.code)).toContain('UNSTRUCTURED_PARSE_ERROR');
  });
  it('rejects message-only locations without structured error fields', async () => {
    const report = await verifyGrammar(await options('message-only-adapter'));
    expect(report.status).toBe('fail');
    expect(report.diagnostics.map((item) => item.code)).toContain('UNSTRUCTURED_PARSE_ERROR');
  });
  it('terminates a synchronous hang in a separate process', async () => {
    const report = await verifyGrammar(await options('hanging-adapter', 1000));
    expect(report.status).toBe('fail');
    expect(report.diagnostics.map((item) => item.code)).toContain('HARNESS_TIMEOUT');
  }, 5000);
});

describe('Bidirectional property testing', () => {
  it('checks 1000 valid inputs and 1000 token mutations with deterministic replay', async () => {
    const report = await fuzzGrammar(await options('adapter'));
    expect(report.status, JSON.stringify(report.diagnostics)).toBe('pass');
    expect(report.measurements.validCases).toBe(1000);
    const mutations = report.measurements.mutations as {
      accepted: number;
      rejected: number;
    };
    expect(mutations.accepted + mutations.rejected).toBe(1000);
    expect(mutations.rejected).toBeGreaterThan(0);
  }, 15000);
  it('rejects semantically incorrect independent expectations', async () => {
    const report = await fuzzGrammar(await options('incorrect-adapter'));
    expect(report.status).toBe('fail');
    expect(report.diagnostics[0]?.code).toBe('VALID_FUZZ_FAILURE');
    expect(report.diagnostics[0]?.details?.seed).toBe(20261118);
  });
});

describe('Instance state isolation', () => {
  it('verifies sequential reuse and asynchronous interleaving in one isolate', async () => {
    const report = await verifyDbIsolation(await options('adapter'));
    expect(report.status, JSON.stringify(report.diagnostics)).toBe('pass');
    expect(report.measurements.sequentialParses).toBe(100);
    expect(report.measurements.concurrentParses).toBe(50);
  });
  it('rejects module-scoped accessibility metadata even when node state is separate', async () => {
    const report = await verifyDbIsolation(await options('leaking-adapter'));
    expect(report.status).toBe('fail');
    expect(report.diagnostics[0]?.code).toBe('DATABASE_STATE_LEAK');
  });
});

describe('Snapshot and error normalization', () => {
  it('compares reordered plain JSON safely including prototype-like keys', () => {
    const value = JSON.parse('{"__proto__":{"polluted":true},"b":2,"a":1}') as JsonValue;
    expect(canonical(value)).toBe('{"__proto__":{"polluted":true},"a":1,"b":2}');
    expect(Object.prototype).not.toHaveProperty('polluted');
  });
  it('rejects hidden Map state and nonfinite values', () => {
    expect(() => canonical(new Map() as unknown as JsonValue)).toThrow(/plain records/);
    expect(() => canonical({ value: Number.NaN })).toThrow(/non-finite/);
    expect(() => canonical({ value: undefined } as unknown as JsonValue)).toThrow(/explicit JSON/);
  });
  it('requires structured locations and rejects invalid coordinates', () => {
    expect(errorLocation(new Error('Error lexing at line 2, column 8 [5,6)'))).toBeUndefined();
    expect(errorLocation({ line: 2, column: 8 })).toMatchObject({ line: 2, column: 8 });
    expect(errorLocation({ line: -1, column: Number.NaN })).toBeUndefined();
    expect(locatedError({ line: 999, column: 1 }, 'harness')).toBeUndefined();
    expect(locatedError({ line: 1, column: 999 }, 'harness')).toBeUndefined();
  });
});
