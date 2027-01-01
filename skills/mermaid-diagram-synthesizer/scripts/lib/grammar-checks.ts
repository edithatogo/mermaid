import * as fc from 'fast-check';
import { performance } from 'node:perf_hooks';
import { inspect } from 'node:util';
import { executeGate } from './gate.js';
import type { GateOptions, GateReport } from './gate.js';
import {
  canonical,
  locatedError,
  loadGrammarAdapter,
  loadGrammarLexerConstructor,
  loadGrammarManifest,
} from './grammar-loader.js';
import { requiredGrammarFeatures } from './grammar-contracts.js';
import type {
  GrammarAdapter,
  GrammarCase,
  GrammarDb,
  GrammarFeature,
  GrammarOperation,
  JsonValue,
} from './grammar-contracts.js';

function diagnosticMessage(error: unknown, fallback: string): string {
  if (error === null || error === undefined) {
    return fallback;
  }
  if (typeof error === 'string') {
    return error;
  }
  return error instanceof Error ? error.toString() : inspect(error);
}

function requireCase(testCase: GrammarCase): void {
  if (typeof testCase?.source !== 'string' || testCase.source.length === 0) {
    throw new Error('A valid case must contain nonempty source.');
  }
  canonical(testCase.expected);
}

function same(actual: JsonValue, expected: JsonValue, message: string): void {
  if (canonical(actual) !== canonical(expected)) {
    throw new Error(message);
  }
}

function snapshot(db: GrammarDb): JsonValue {
  const value = db.snapshot();
  return JSON.parse(canonical(value)) as JsonValue;
}

function featurePresent(feature: GrammarFeature, source: string): boolean {
  switch (feature) {
    case 'unicode':
      return /\P{ASCII}/u.test(source);
    case 'emoji':
      return /\p{Extended_Pictographic}/u.test(source);
    case 'escaped-quotes':
      return source.includes('\\"');
    case 'crlf':
      return source.includes('\r\n');
    case 'comments':
      return /^\s*%%/m.test(source);
    case 'accTitle':
      return /\baccTitle\s*:/.test(source);
    case 'accDescr':
      return /\baccDescr\s*[:{]/.test(source);
  }
}

async function timedParse(
  adapter: GrammarAdapter,
  source: string,
  db: GrammarDb,
  maxMs: number,
  durations: number[]
): Promise<void> {
  const started = performance.now();
  let failure: unknown;
  let failed = false;
  try {
    await adapter.parse(source, db);
  } catch (error) {
    failure = error;
    failed = true;
  }
  const duration = performance.now() - started;
  durations.push(duration);
  if (duration >= maxMs) {
    throw new Error(`Parse latency ${duration.toFixed(3)} ms is not less than ${maxMs} ms.`);
  }
  if (failed) {
    throw failure;
  }
}

function percentile(values: number[], fraction: number): number {
  if (values.length === 0) {
    return 0;
  }
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.max(0, Math.ceil(sorted.length * fraction) - 1)];
}

function recordLatency(report: GateReport, durations: number[]): void {
  report.measurements.latencyMs = {
    count: durations.length,
    maximum: durations.length ? Math.max(...durations) : 0,
    p50: percentile(durations, 0.5),
    p95: percentile(durations, 0.95),
    p99: percentile(durations, 0.99),
  };
  report.measurements.runtime = {
    node: process.version,
    platform: process.platform,
    architecture: process.arch,
  };
}

async function validateCase(
  adapter: GrammarAdapter,
  testCase: GrammarCase,
  maxMs: number,
  durations: number[]
): Promise<void> {
  requireCase(testCase);
  const db = adapter.createDb();
  db.clear();
  await timedParse(adapter, testCase.source, db, maxMs, durations);
  same(
    snapshot(db),
    testCase.expected,
    'Parsed snapshot differs from independently generated expected snapshot.'
  );
  const serialized = adapter.serialize(snapshot(db));
  if (typeof serialized !== 'string' || serialized.length === 0) {
    throw new Error('serialize() must return nonempty diagram source.');
  }
  const roundTrip = adapter.createDb();
  roundTrip.clear();
  await timedParse(adapter, serialized, roundTrip, maxMs, durations);
  same(snapshot(roundTrip), testCase.expected, 'Parse/serialize/parse changed the expected model.');
}

export async function checkGrammar(options: GateOptions): Promise<GateReport> {
  return executeGate('grammar', options, async (report) => {
    const manifest = await loadGrammarManifest(options);
    const adapter = await loadGrammarAdapter(options.root, manifest);
    // Independently reconstruct the lexer so an adapter cannot disable lexical checks.
    try {
      const Lexer = await loadGrammarLexerConstructor(options.root, manifest);
      new Lexer(adapter.tokens, { positionTracking: 'full', skipValidations: false });
    } catch (error) {
      report.diagnostics.push({
        code: 'LEXER_DEFINITION_INVALID',
        message: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    let parser;
    try {
      parser = adapter.createParser();
    } catch (error) {
      report.diagnostics.push({
        code: 'PARSER_DEFINITION_INVALID',
        message: error instanceof Error ? error.message : String(error),
      });
      return;
    }
    const runtime = parser as unknown as {
      definitionErrors?: unknown[];
      skipValidations?: boolean;
      selfAnalysisDone?: boolean;
    };
    if (runtime.skipValidations === true) {
      report.diagnostics.push({
        code: 'PARSER_VALIDATION_DISABLED',
        message: 'Chevrotain skipValidations must not be enabled.',
      });
    }
    if (runtime.definitionErrors && runtime.definitionErrors.length > 0) {
      report.diagnostics.push({
        code: 'PARSER_DEFINITION_ERRORS',
        message: 'Chevrotain reported grammar-definition errors.',
        details: { errors: runtime.definitionErrors },
      });
    }
    const gast = parser.getSerializedGastProductions();
    if (!Array.isArray(gast) || gast.length === 0 || runtime.selfAnalysisDone === false) {
      report.diagnostics.push({
        code: 'PARSER_NOT_ANALYZED',
        message:
          'Parser must finish performSelfAnalysis in its constructor and expose nonempty GAST.',
      });
    }
    const actualLexer = adapter.createLexer();
    const tokenNames = new Set(adapter.tokens.map((token) => token.name));
    if (tokenNames.size !== adapter.tokens.length) {
      report.diagnostics.push({
        code: 'DUPLICATE_TOKEN_NAMES',
        message: 'Token names must be unique.',
      });
    }
    const coverage: string[] = [];
    for (const feature of requiredGrammarFeatures) {
      const cases = adapter.coverageCases.filter((testCase) => testCase.feature === feature);
      if (
        cases.length === 0 ||
        cases.every((testCase) => !featurePresent(feature, testCase.source))
      ) {
        report.diagnostics.push({
          code: 'MISSING_GRAMMAR_FEATURE',
          message: `Supply a valid coverage case that contains ${feature}.`,
        });
        continue;
      }
      for (const testCase of cases) {
        requireCase(testCase);
        const result = actualLexer.tokenize(testCase.source);
        if (result.errors.length > 0) {
          report.diagnostics.push({
            code: 'COVERAGE_LEX_ERROR',
            message: `Coverage case ${feature} does not lex.`,
            details: { errors: result.errors },
          });
        }
        const db = adapter.createDb();
        db.clear();
        try {
          await adapter.parse(testCase.source, db);
          same(
            snapshot(db),
            testCase.expected,
            `Coverage case ${feature} has incorrect semantics.`
          );
        } catch (error) {
          report.diagnostics.push({
            code: 'COVERAGE_PARSE_ERROR',
            message: error instanceof Error ? error.message : String(error),
            details: { feature },
          });
        }
      }
      coverage.push(feature);
    }
    let lexicalErrors = 0;
    let syntacticErrors = 0;
    for (const source of adapter.invalidInputs) {
      if (typeof source !== 'string') {
        throw new Error('Every invalidInputs entry must be a string.');
      }
      const lex = actualLexer.tokenize(source);
      if (lex.errors.length > 0) {
        lexicalErrors += 1;
      } else {
        syntacticErrors += 1;
      }
      const db = adapter.createDb();
      const empty = snapshot(db);
      let rejected = false;
      try {
        await adapter.parse(source, db);
      } catch (error) {
        rejected = true;
        if (!locatedError(error, source)) {
          report.diagnostics.push({
            code: 'UNSTRUCTURED_PARSE_ERROR',
            message: 'Invalid input did not produce a positive line/column location.',
            details: {
              source,
              error: error instanceof Error ? error.message : String(error),
            },
          });
        }
      }
      if (!rejected) {
        report.diagnostics.push({
          code: 'INVALID_INPUT_ACCEPTED',
          message: 'The parser accepted a declared invalid fixture.',
          details: { source },
        });
      }
      db.clear();
      same(snapshot(db), empty, 'clear() did not restore the empty state after invalid input.');
    }
    if (!lexicalErrors || !syntacticErrors) {
      report.diagnostics.push({
        code: 'MISSING_ERROR_COVERAGE',
        message: 'Provide both a lexically invalid and a syntactically invalid fixture.',
      });
    }
    report.measurements = {
      diagramId: manifest.diagramId,
      tokenCount: adapter.tokens.length,
      ruleCount: gast.length,
      coveredFeatures: coverage,
      lexicalErrors,
      syntacticErrors,
      scope:
        'Chevrotain definition validation and concrete fixtures; no proof for unbounded input languages.',
    };
  });
}

export async function checkFuzz(options: GateOptions): Promise<GateReport> {
  return executeGate('fuzz', options, async (report) => {
    const manifest = await loadGrammarManifest(options);
    const adapter = await loadGrammarAdapter(options.root, manifest);
    const cases = manifest.grammar.cases ?? 1000;
    const maxMs = manifest.grammar.maxParseMs ?? 15;
    const durations: number[] = [];
    const lexer = adapter.createLexer();
    // Construct/warm module caches before measuring steady-state parse latency.
    for (const testCase of adapter.isolationCases) {
      const db = adapter.createDb();
      await adapter.parse(testCase.source, db);
    }
    let validCount = 0;
    let mutationsAccepted = 0;
    let mutationsRejected = 0;
    try {
      for (const feature of requiredGrammarFeatures) {
        const testCase = adapter.coverageCases.find(
          (candidate) => candidate.feature === feature && featurePresent(feature, candidate.source)
        );
        if (!testCase) {
          throw new Error(`Missing required ${feature} coverage case.`);
        }
        await validateCase(adapter, testCase, maxMs, durations);
      }
      const validResult = await fc.check(
        fc.asyncProperty(adapter.validCases, async (testCase) => {
          await validateCase(adapter, testCase, maxMs, durations);
          validCount += 1;
        }),
        { seed: options.seed, numRuns: cases, endOnFailure: true }
      );
      if (validResult.failed) {
        report.diagnostics.push({
          code: 'VALID_FUZZ_FAILURE',
          message: diagnosticMessage(validResult.errorInstance, 'A generated valid case failed.'),
          details: {
            seed: validResult.seed,
            path: validResult.counterexamplePath,
            counterexample: validResult.counterexample,
            numRuns: validResult.numRuns,
          },
        });
        return;
      }
      const mutationResult = await fc.check(
        fc.asyncProperty(
          adapter.validCases,
          fc.nat(),
          fc.constantFrom('delete', 'replace', 'duplicate'),
          async (testCase, index, operation) => {
            requireCase(testCase);
            const lexed = lexer.tokenize(testCase.source);
            if (lexed.errors.length || lexed.tokens.length === 0) {
              throw new Error('Generated valid case cannot be token-mutated.');
            }
            const token = lexed.tokens[index % lexed.tokens.length];
            if (
              !token ||
              !Number.isFinite(token.startOffset) ||
              !Number.isFinite(token.endOffset)
            ) {
              throw new Error('Mutation requires concrete token offsets.');
            }
            const start = token.startOffset;
            const end = token.endOffset! + 1;
            const replacement =
              operation === 'delete'
                ? ''
                : operation === 'duplicate'
                  ? token.image + token.image
                  : '\u0000';
            const mutated =
              testCase.source.slice(0, start) + replacement + testCase.source.slice(end);
            const db = adapter.createDb();
            db.clear();
            let accepted = false;
            try {
              await timedParse(adapter, mutated, db, maxMs, durations);
              accepted = true;
            } catch (error) {
              if (!locatedError(error, mutated)) {
                throw new Error(
                  `Mutation error lacks positive line/column: ${error instanceof Error ? error.message : String(error)}`
                );
              }
              mutationsRejected += 1;
            }
            if (accepted) {
              mutationsAccepted += 1;
              const model = snapshot(db);
              const reparse = adapter.createDb();
              reparse.clear();
              await timedParse(adapter, adapter.serialize(model), reparse, maxMs, durations);
              same(snapshot(reparse), model, 'A valid mutated input does not round-trip.');
            }
            db.clear();
            same(
              snapshot(db),
              snapshot(adapter.createDb()),
              'Mutation left residual state after clear().'
            );
          }
        ),
        { seed: options.seed ^ 0x5f3759df, numRuns: cases, endOnFailure: true }
      );
      if (mutationResult.failed) {
        report.diagnostics.push({
          code: 'MUTATION_FUZZ_FAILURE',
          message: diagnosticMessage(mutationResult.errorInstance, 'A mutation failed.'),
          details: {
            seed: mutationResult.seed,
            path: mutationResult.counterexamplePath,
            counterexample: mutationResult.counterexample,
            numRuns: mutationResult.numRuns,
          },
        });
      }
    } finally {
      report.measurements.diagramId = manifest.diagramId;
      report.measurements.seed = options.seed;
      report.measurements.requiredCasesPerFamily = cases;
      report.measurements.validCases = validCount;
      report.measurements.mutations = {
        accepted: mutationsAccepted,
        rejected: mutationsRejected,
      };
      report.measurements.maxParseMsExclusive = maxMs;
      report.measurements.scope =
        'Finite deterministic property-based sampling, independent generated expectations, and round-trip invariants.';
      recordLatency(report, durations);
    }
  });
}

export async function checkIsolation(options: GateOptions): Promise<GateReport> {
  return executeGate('isolation', options, async (report) => {
    const manifest = await loadGrammarManifest(options);
    const adapter = await loadGrammarAdapter(options.root, manifest);
    const cases = adapter.isolationCases;
    cases.forEach(requireCase);
    if (new Set(cases.map((testCase) => canonical(testCase.expected))).size < 2) {
      throw new Error('Isolation cases must have at least two different expected snapshots.');
    }
    const first = adapter.createDb();
    const second = adapter.createDb();
    if (first === second) {
      report.diagnostics.push({
        code: 'SINGLETON_DATABASE',
        message: 'createDb() returned the same database instance.',
      });
      return;
    }
    const baseline = snapshot(first);
    same(snapshot(second), baseline, 'Fresh instances have different initial state.');
    let sequential = 0;
    let concurrent = 0;
    try {
      const caseA = cases[0];
      const caseB = cases[1];
      await adapter.parse(caseA.source, first);
      same(snapshot(first), caseA.expected, 'Instance A parsed an unexpected model.');
      same(snapshot(second), baseline, 'Parsing A changed untouched instance B.');
      const retainedA = first.snapshot();
      const retainedACanonical = canonical(retainedA);
      await adapter.parse(caseB.source, second);
      same(snapshot(second), caseB.expected, 'Instance B parsed an unexpected model.');
      same(
        snapshot(first),
        caseA.expected,
        'Parsing B changed A (including accessibility metadata).'
      );
      if (canonical(retainedA) !== retainedACanonical) {
        throw new Error('A retained snapshot changed when B was parsed.');
      }
      second.clear();
      same(snapshot(second), baseline, 'clear() on B did not restore its exact empty baseline.');
      same(snapshot(first), caseA.expected, 'clear() on B changed A.');
      first.clear();
      same(snapshot(first), baseline, 'clear() on A did not restore its exact empty baseline.');
      first.clear();
      same(snapshot(first), baseline, 'clear() must be idempotent.');
      for (let round = 0; round < 50; round += 1) {
        for (const testCase of cases) {
          first.clear();
          await adapter.parse(testCase.source, first);
          same(snapshot(first), testCase.expected, 'Sequential reuse leaked state or metadata.');
          first.clear();
          same(snapshot(first), baseline, 'Sequential clear() left residual state.');
          sequential += 1;
        }
      }
      for (let round = 0; round < 25; round += 1) {
        const instances = cases.map(() => adapter.createDb());
        const observations = await Promise.all(
          cases.map(async (testCase, index) => {
            const db = instances[index];
            db.clear();
            // Start all parsers before awaiting completion; asynchronous parsers interleave.
            await adapter.parse(testCase.source, db);
            await Promise.resolve();
            same(
              snapshot(db),
              testCase.expected,
              "Concurrent parse observed another instance's state."
            );
            return snapshot(db);
          })
        );
        for (let index = 0; index < instances.length; index += 1) {
          const db = instances[index];
          same(snapshot(db), observations[index], 'Instance changed after the concurrent barrier.');
          db.clear();
          same(snapshot(db), baseline, 'Concurrent instance clear() left residual state.');
          for (let other = index + 1; other < instances.length; other += 1) {
            same(
              snapshot(instances[other]),
              observations[other],
              'Clearing one concurrent instance changed another.'
            );
          }
          concurrent += 1;
        }
      }
    } catch (error) {
      report.diagnostics.push({
        code: 'DATABASE_STATE_LEAK',
        message: error instanceof Error ? error.message : String(error),
      });
    }
    report.measurements = {
      diagramId: manifest.diagramId,
      sequentialParses: sequential,
      concurrentParses: concurrent,
      scope:
        'One V8 isolate with Promise.all scheduling; synchronous JavaScript calls remain serial, not parallel CPU execution.',
      clearedState: baseline,
    };
  });
}

export async function checkOperation(
  operation: GrammarOperation,
  options: GateOptions
): Promise<GateReport> {
  switch (operation) {
    case 'grammar':
      return checkGrammar(options);
    case 'fuzz':
      return checkFuzz(options);
    case 'isolation':
      return checkIsolation(options);
  }
}
