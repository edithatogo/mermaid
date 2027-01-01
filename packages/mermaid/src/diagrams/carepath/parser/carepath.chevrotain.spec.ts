import { describe, expect, it } from 'vitest';
import { CarepathDb } from '../carepathDb.js';
import { CarepathParseError } from '../carepathTypes.js';
import { createCarepathParser } from './carepath.chevrotain.js';

const sourceA = [
  'carepath-beta',
  'title: "Graph A"',
  'accTitle: "Accessible A"',
  'accDescr: "Description A"',
  'step a "Alpha"',
  'step b "Beta"',
  'a --> b "Next"',
].join('\n');
const empty = { nodes: [], edges: [], title: '', accTitle: '', accDescr: '' };

describe('Carepath production parser binding', () => {
  it('binds the actual supplied DB through the Mermaid parser interface', () => {
    const db = new CarepathDb();
    const parser = createCarepathParser(db);
    expect(parser.parser?.yy).toBe(db);
    parser.parse(sourceA);
    expect(db.snapshot()).toEqual({
      nodes: [
        { id: 'a', label: 'Alpha' },
        { id: 'b', label: 'Beta' },
      ],
      edges: [{ source: 'a', target: 'b', label: 'Next' }],
      title: 'Graph A',
      accTitle: 'Accessible A',
      accDescr: 'Description A',
    });
  });

  it('reuses one binding without retaining earlier graph or metadata', () => {
    const db = new CarepathDb();
    const parser = createCarepathParser(db);
    parser.parse(sourceA);
    parser.parse('carepath-beta\nstep next "New graph"');
    expect(db.snapshot()).toEqual({
      ...empty,
      nodes: [{ id: 'next', label: 'New graph' }],
    });
    parser.parse('carepath-beta');
    expect(db.snapshot()).toEqual(empty);
  });

  it.each([
    { source: 'carepath-beta\r\nstep a "A"\r\n@', line: 3, column: 1, marker: '@' },
    { source: 'carepath-beta\nstep a "unfinished', line: 2, column: 8, marker: '"' },
    { source: 'carepath-beta\nstep a', line: 2, column: 7, marker: '' },
    // The incomplete LL(2) alternative is diagnosed at its actual first token.
    { source: 'carepath-beta\rstep a "A"\rstep', line: 3, column: 1, marker: 'step', offset: 25 },
    {
      source: 'carepath-beta\nstep a "A"\na --> missing "Next"',
      line: 3,
      column: 7,
      marker: 'missing',
    },
  ])('reports real lexical, syntax, semantic and EOF positions: $source', (input) => {
    const db = new CarepathDb();
    const parser = createCarepathParser(db);
    parser.parse(sourceA);
    let observed: unknown;
    try {
      parser.parse(input.source);
    } catch (error) {
      observed = error;
    }
    expect(observed).toBeInstanceOf(CarepathParseError);
    expect(observed).toMatchObject({
      line: input.line,
      column: input.column,
      offset:
        input.offset ?? (input.marker ? input.source.indexOf(input.marker) : input.source.length),
    });
    expect(db.snapshot()).toEqual(empty);
    parser.parse(sourceA);
    expect(db.getDiagramTitle()).toBe('Graph A');
  });

  it('rejects duplicates without exposing a partial graph', () => {
    const db = new CarepathDb();
    const parser = createCarepathParser(db);
    for (const source of [
      'carepath-beta\nstep a "A"\nstep a "Repeated"',
      'carepath-beta\ntitle: "One"\ntitle: "Two"',
    ]) {
      parser.parse(sourceA);
      expect(() => parser.parse(source)).toThrow(CarepathParseError);
      expect(db.snapshot()).toEqual(empty);
    }
  });

  it('keeps independent bindings isolated when calls are interleaved', async () => {
    const first = new CarepathDb();
    const second = new CarepathDb();
    const firstParser = createCarepathParser(first);
    const secondParser = createCarepathParser(second);
    await Promise.all([
      Promise.resolve().then(() => firstParser.parse(sourceA)),
      Promise.resolve().then(() =>
        secondParser.parse('carepath-beta\naccTitle: "B"\nstep b "Other"')
      ),
    ]);
    expect(first.getAccTitle()).toBe('Accessible A');
    expect(second.snapshot()).toEqual({
      ...empty,
      nodes: [{ id: 'b', label: 'Other' }],
      accTitle: 'B',
    });
    second.clear();
    expect(first.getDiagramTitle()).toBe('Graph A');
    first.clear();
    expect(second.snapshot()).toEqual(empty);
  });
});
