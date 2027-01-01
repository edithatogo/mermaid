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

describe('Carepath document title defaults', () => {
  it('uses the supplied document title without changing graph or accessibility metadata', () => {
    const db = new CarepathDb();
    const parser = createCarepathParser(db, '  Document ¶ß ﬂ°°65¶ß');
    parser.parse(
      'carepath\naccTitle: "Accessible"\naccDescr: "Description"\nstep a "Alpha"\na --> a "Again"'
    );
    expect(db.snapshot()).toEqual({
      nodes: [{ id: 'a', label: 'Alpha' }],
      edges: [{ source: 'a', target: 'a', label: 'Again' }],
      title: '  Document ¶ß ﬂ°°65¶ß',
      accTitle: 'Accessible',
      accDescr: 'Description',
    });
  });

  it.each(['Inline title', ''])(
    'lets an explicit inline title override the default: %j',
    (title) => {
      const db = new CarepathDb();
      const parser = createCarepathParser(db, 'Document default');
      parser.parse(`carepath\ntitle: ${JSON.stringify(title)}`);
      expect(db.snapshot()).toEqual({ ...empty, title });
    }
  );

  it('applies the existing database sanitization to the document title', () => {
    const db = new CarepathDb();
    const parser = createCarepathParser(db, '<style>em { color: blue; }</style>Document');
    parser.parse('carepath');
    expect(db.snapshot()).toEqual({ ...empty, title: 'Document' });
  });

  it('restores only its own default after inline metadata, reuse and explicit clearing', () => {
    const db = new CarepathDb();
    const parser = createCarepathParser(db, 'Document default');
    parser.parse(sourceA);
    expect(db.getDiagramTitle()).toBe('Graph A');
    parser.parse('carepath\nstep next "Next"');
    expect(db.snapshot()).toEqual({
      ...empty,
      nodes: [{ id: 'next', label: 'Next' }],
      title: 'Document default',
    });
    parser.parse('carepath\ntitle: ""');
    expect(db.snapshot()).toEqual(empty);
    db.clear();
    db.clear();
    expect(db.snapshot()).toEqual(empty);
    parser.parse('carepath');
    expect(db.snapshot()).toEqual({ ...empty, title: 'Document default' });
  });

  it.each(['carepath\n@', 'carepath\nstep a', 'carepath\ntitle: ""\ntitle: "Repeated"'])(
    'leaves no title or graph after a rejected document: %s',
    (source) => {
      const db = new CarepathDb();
      const parser = createCarepathParser(db, 'Document default');
      parser.parse(sourceA);
      expect(() => parser.parse(source)).toThrow(CarepathParseError);
      expect(db.snapshot()).toEqual(empty);
      parser.parse('carepath');
      expect(db.snapshot()).toEqual({ ...empty, title: 'Document default' });
    }
  );

  it('keeps document defaults isolated across interleaved bindings and clearing', async () => {
    const first = new CarepathDb();
    const second = new CarepathDb();
    const firstParser = createCarepathParser(first, 'First document');
    const secondParser = createCarepathParser(second, 'Second document');
    await Promise.all([
      Promise.resolve().then(() => firstParser.parse('carepath\nstep a "Alpha"')),
      Promise.resolve().then(() => secondParser.parse('carepath\nstep b "Beta"')),
    ]);
    expect(first.snapshot()).toEqual({
      ...empty,
      nodes: [{ id: 'a', label: 'Alpha' }],
      title: 'First document',
    });
    expect(second.snapshot()).toEqual({
      ...empty,
      nodes: [{ id: 'b', label: 'Beta' }],
      title: 'Second document',
    });
    second.clear();
    expect(second.snapshot()).toEqual(empty);
    firstParser.parse('carepath');
    expect(first.snapshot()).toEqual({ ...empty, title: 'First document' });
    const untitled = new CarepathDb();
    createCarepathParser(untitled).parse('carepath');
    expect(untitled.snapshot()).toEqual(empty);
  });

  it('preserves directive-shaped text and literal Unicode labels alongside the default title', () => {
    const db = new CarepathDb();
    const parser = createCarepathParser(db, 'Literal ¶ß ﬂ°°65¶ß');
    parser.parse(
      ['carepath', 'step a "%%{init: {\\"theme\\": \\"dark\\"}}%% ¶ß"', 'a --> a "ﬂ°°65¶ß"'].join(
        '\n'
      )
    );
    expect(db.snapshot()).toEqual({
      nodes: [{ id: 'a', label: '%%{init: {"theme": "dark"}}%% ¶ß' }],
      edges: [{ source: 'a', target: 'a', label: 'ﬂ°°65¶ß' }],
      title: 'Literal ¶ß ﬂ°°65¶ß',
      accTitle: '',
      accDescr: '',
    });
  });
});
