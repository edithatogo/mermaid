// @vitest-environment node
// Exercise the standalone adapter's real jsdom and schema-loading environment.
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkGrammar } from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/grammar-checks.js';
import {
  fc,
  requiredGrammarFeatures,
} from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/grammar-contracts.js';
import type { JsonValue } from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/grammar-contracts.js';
import adapter, { CarepathParseError, ValidationCarepathDb } from './adapter.js';
import {
  coverageCases,
  invalidCases,
  isolationCases,
  positiveCases,
  serializeCarepath,
  validCases,
} from './cases.js';

const empty = { nodes: [], edges: [], title: '', accTitle: '', accDescr: '' };

describe('Independent carepath production validation', () => {
  it('qualifies the production manifest with the Chevrotain installation that owns its tokens', async () => {
    const report = await checkGrammar({
      root: fileURLToPath(new URL('../../../../../../', import.meta.url)),
      manifest: 'packages/mermaid/src/diagrams/carepath/validation/manifest.json',
      seed: 20270101,
    });
    expect(report.diagnostics).toEqual([]);
    expect(report.status).toBe('pass');
  });

  for (const testCase of positiveCases) {
    it(`preserves the literal model for ${testCase.name}`, async () => {
      const db = adapter.createDb();
      await adapter.parse(testCase.source, db);
      expect(db.snapshot()).toEqual(testCase.expected);
      const roundTrip = adapter.createDb();
      await adapter.parse(adapter.serialize(db.snapshot()), roundTrip);
      expect(roundTrip.snapshot()).toEqual(testCase.expected);
    });
  }

  for (const testCase of invalidCases) {
    it(`rejects ${testCase.name} with a real location and no partial state`, async () => {
      const lexed = adapter.createLexer().tokenize(testCase.source);
      expect(lexed.errors.length > 0).toBe(testCase.kind === 'lexical');
      const db = adapter.createDb();
      await adapter.parse(isolationCases[0].source, db);
      let observed: unknown;
      try {
        await adapter.parse(testCase.source, db);
      } catch (error) {
        observed = error;
      }
      expect(observed).toBeInstanceOf(CarepathParseError);
      if (!(observed instanceof CarepathParseError)) {
        throw new Error('The production parser did not reject the invalid source.');
      }
      expect(observed.offset).toBeGreaterThanOrEqual(0);
      expect(observed.endOffset).toBeGreaterThanOrEqual(observed.offset);
      expect(observed.endOffset).toBeLessThanOrEqual(testCase.source.length);
      const prefixLines = testCase.source.slice(0, observed.offset).split(/\r\n|\r|\n/);
      expect(observed.line).toBe(prefixLines.length);
      expect(observed.column).toBe(prefixLines[prefixLines.length - 1].length + 1);
      if (testCase.location) {
        expect({ line: observed.line, column: observed.column }).toEqual(testCase.location);
      }
      expect(db.snapshot()).toEqual(empty);
    });
  }

  it('binds one distinct production parser to each validation database', async () => {
    const first = new ValidationCarepathDb();
    const second = new ValidationCarepathDb();
    expect(first.binding).not.toBe(second.binding);
    expect(first.binding.parser?.yy).toBe(first);
    expect(second.binding.parser?.yy).toBe(second);
    const firstBinding = first.binding;
    await adapter.parse(isolationCases[0].source, first);
    expect(first.binding).toBe(firstBinding);
    expect(second.snapshot()).toEqual(empty);
    await adapter.parse(isolationCases[1].source, second);
    expect(first.snapshot()).toEqual(isolationCases[0].expected);
    expect(second.snapshot()).toEqual(isolationCases[1].expected);
  });

  it('keeps retained snapshots detached while instances clear and reuse', async () => {
    const db = new ValidationCarepathDb();
    await adapter.parse(isolationCases[0].source, db);
    const retained = db.snapshot();
    retained.nodes[0].label = 'Changed outside the database';
    retained.edges[0].label = 'Changed edge';
    retained.title = 'Changed title';
    expect(db.snapshot()).toEqual(isolationCases[0].expected);
    await adapter.parse(isolationCases[1].source, db);
    expect(db.snapshot()).toEqual(isolationCases[1].expected);
    db.clear();
    db.clear();
    expect(db.snapshot()).toEqual(empty);
    expect(retained.nodes[0].label).toBe('Changed outside the database');
  });

  it('rejects an unrelated database without mutating it', () => {
    let cleared = false;
    const unrelated = {
      clear() {
        cleared = true;
      },
      snapshot: () => empty,
    };
    expect(() => adapter.parse('carepath-beta', unrelated)).toThrow(TypeError);
    expect(cleared).toBe(false);
  });

  it('covers every required feature using independently specified models', () => {
    expect(coverageCases.map((testCase) => testCase.feature).sort()).toEqual(
      [...requiredGrammarFeatures].sort()
    );
    expect(new Set(coverageCases.map((testCase) => testCase.source)).size).toBe(7);
    expect(new Set(invalidCases.map((testCase) => testCase.kind))).toEqual(
      new Set(['lexical', 'syntactic', 'semantic'])
    );
  });

  it('parses independently generated models and their canonical serialization', async () => {
    const samples = fc.sample(validCases, { seed: 20270101, numRuns: 32 });
    for (const testCase of samples) {
      const db = adapter.createDb();
      await adapter.parse(testCase.source, db);
      expect(db.snapshot()).toEqual(testCase.expected);
      const roundTrip = adapter.createDb();
      await adapter.parse(serializeCarepath(testCase.expected), roundTrip);
      expect(roundTrip.snapshot()).toEqual(testCase.expected);
    }
  });

  it.each<JsonValue>([
    null,
    { nodes: [], edges: [], title: '', accTitle: '' },
    { nodes: [], edges: [], title: '', accTitle: '', accDescr: '', extra: true },
    { nodes: [{ id: 'bad id', label: 'A' }], edges: [], title: '', accTitle: '', accDescr: '' },
    {
      nodes: [{ id: 'carepath-beta', label: 'Header is not an identifier' }],
      edges: [],
      title: '',
      accTitle: '',
      accDescr: '',
    },
    {
      nodes: [
        { id: 'a', label: 'A' },
        { id: 'a', label: 'Repeated' },
      ],
      edges: [],
      title: '',
      accTitle: '',
      accDescr: '',
    },
    {
      nodes: [{ id: 'a', label: 'A' }],
      edges: [{ source: 'a', target: 'absent', label: 'Edge' }],
      title: '',
      accTitle: '',
      accDescr: '',
    },
  ])('refuses to serialize an invalid snapshot: %j', (value) => {
    expect(() => serializeCarepath(value)).toThrow(TypeError);
  });
});
