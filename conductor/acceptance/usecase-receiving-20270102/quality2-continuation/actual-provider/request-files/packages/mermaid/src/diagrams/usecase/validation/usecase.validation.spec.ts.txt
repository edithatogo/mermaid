// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { fc } from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/grammar-contracts.js';
import {
  canonical,
  locatedError,
} from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/grammar-loader.js';
import adapter from './adapter.js';
import { coverageCases, invalidInputs, isolationCases } from './cases.js';
import { nativeExamples, nativeGrammarCases } from './native-examples.js';

const expectRoundTrip = async (testCase: (typeof isolationCases)[number]): Promise<void> => {
  const db = adapter.createDb();
  await adapter.parse(testCase.source, db);
  expect(canonical(db.snapshot())).toBe(canonical(testCase.expected));
  const roundTrip = adapter.createDb();
  await adapter.parse(adapter.serialize(db.snapshot()), roundTrip);
  expect(canonical(roundTrip.snapshot())).toBe(canonical(testCase.expected));
};

describe('independent production usecase validation', () => {
  it.each(coverageCases)(
    'matches independent $feature semantics and reconstructs source',
    expectRoundTrip
  );

  it.each(
    nativeGrammarCases.map((testCase, index) => ({ ...testCase, name: nativeExamples[index].id }))
  )('preserves native $name semantics', expectRoundTrip);

  it('retains the exact native browser inputs, including their original frontmatter', () => {
    for (const example of nativeExamples) {
      const source = readFileSync(
        fileURLToPath(
          new URL(
            `../../../../../../e2e/diagrams/usecase/nightly-check/${example.id}.mmd`,
            import.meta.url
          )
        ),
        'utf8'
      );
      expect(example.source.startsWith(source.trimEnd() + '\n')).toBe(true);
      expect(example.source.slice(source.trimEnd().length)).toMatch(
        /^\naccTitle: [^\n]+\naccDescr: [^\n]+\n$/
      );
    }
  });

  it('matches varied independently generated UML models and canonical round trips', async () => {
    await fc.assert(fc.asyncProperty(adapter.validCases, expectRoundTrip), {
      seed: 78011916,
      numRuns: 24,
    });
  }, 30_000);

  it.each(invalidInputs)(
    'locates rejected input and leaves exact empty state for %s',
    async (source) => {
      const db = adapter.createDb();
      const baseline = canonical(db.snapshot());
      await adapter.parse(isolationCases[0].source, db);
      const failure = await Promise.resolve()
        .then(() => adapter.parse(source, db))
        .then(
          () => undefined,
          (error: unknown) => error
        );
      expect(failure).toBeInstanceOf(Error);
      expect(locatedError(failure, source)).toBeDefined();
      expect(canonical(db.snapshot())).toBe(baseline);
    }
  );

  it('interleaves independent bindings and resets all state with retained detached snapshots', async () => {
    const dbs = isolationCases.map(() => adapter.createDb());
    const empty = canonical(dbs[0].snapshot());
    await Promise.all(dbs.map((db, index) => adapter.parse(isolationCases[index].source, db)));
    const retained = dbs.map((db) => db.snapshot());
    for (let index = 0; index < dbs.length; index++) {
      expect(canonical(retained[index])).toBe(canonical(isolationCases[index].expected));
    }
    dbs[0].clear();
    dbs[0].clear();
    expect(canonical(dbs[0].snapshot())).toBe(empty);
    expect(canonical(dbs[1].snapshot())).toBe(canonical(isolationCases[1].expected));
    expect(canonical(retained[0])).toBe(canonical(isolationCases[0].expected));
    await adapter.parse(isolationCases[1].source, dbs[0]);
    expect(canonical(dbs[0].snapshot())).toBe(canonical(isolationCases[1].expected));
  });
});
