import { describe, expect, it } from 'vitest';
import { CarepathParseError } from '../carepathTypes.js';
import { carepath } from '../carepathDetector.js';
import type { CarepathModel } from '../carepathTypes.js';
import { createCarepathLexer } from './carepath.lexer.js';
import { CarepathParser } from './carepath.parser.js';
import { createCarepathVisitor } from './carepath.visitor.js';

function parseGrammar(source: string) {
  const lexed = createCarepathLexer().tokenize(source);
  const parser = new CarepathParser();
  parser.input = lexed.tokens;
  const cst = parser.document();
  return { parser, cst, lexErrors: lexed.errors, parseErrors: parser.errors };
}

function readModel(source: string): CarepathModel {
  const result = parseGrammar(source);
  expect(result.lexErrors, source).toEqual([]);
  expect(result.parseErrors, source).toEqual([]);
  return createCarepathVisitor(result.parser).visit(result.cst);
}

function semanticError(source: string): CarepathParseError {
  try {
    readModel(source);
  } catch (error) {
    expect(error).toBeInstanceOf(CarepathParseError);
    return error as CarepathParseError;
  }
  throw new Error('Expected semantic rejection of the production carepath model.');
}

const empty: CarepathModel = {
  nodes: [],
  edges: [],
  title: '',
  accTitle: '',
  accDescr: '',
};

describe('Received carepath beta CST grammar', () => {
  it('rejects the bare internal header at the public detection boundary', () => {
    expect(carepath.detector('carepath\nstep alpha "A"')).toBe(false);
  });
  it.each([
    ['header at EOF', 'carepath-beta'],
    ['leading blank and comment lines', '\n  %% first\r\n\rcarepath-beta'],
    ['trailing blank and comment lines', 'carepath-beta\n\n%% last\n'],
    ['trailing header comment', 'carepath-beta %% comment'],
  ])('accepts an empty model with %s', (_name, source) => {
    expect(readModel(source)).toEqual(empty);
  });

  it.each([
    ['LF', '\n'],
    ['CRLF', '\r\n'],
    ['CR', '\r'],
  ])('accepts labelled nodes and transitions with %s', (_name, newline) => {
    const source = [
      'carepath-beta',
      'step alpha "A"',
      'step beta "B"',
      'alpha --> beta "Next"',
    ].join(newline);
    expect(readModel(source)).toEqual({
      ...empty,
      nodes: [
        { id: 'alpha', label: 'A' },
        { id: 'beta', label: 'B' },
      ],
      edges: [{ source: 'alpha', target: 'beta', label: 'Next' }],
    });
  });

  it('exposes an analyzed grammar including the document entry point', () => {
    const parser = new CarepathParser();
    const names = parser
      .getSerializedGastProductions()
      .flatMap((production) =>
        'name' in production && typeof production.name === 'string' ? [production.name] : []
      );
    expect(names).toEqual([
      'document',
      'statement',
      'stepStatement',
      'edgeStatement',
      'metadataStatement',
    ]);
  });

  it.each([
    ['empty document', ''],
    ['comments without a header', '%% only\n'],
    ['uppercase header', 'Carepath-beta'],
    ['keyword prefix as header', 'carepath2'],
    ['numeric beta suffix', 'carepath-beta2'],
    ['alphabetic beta suffix', 'carepath-betax'],
    ['underscore beta suffix', 'carepath-beta_foo'],
    ['second header', 'carepath-beta\ncarepath-beta'],
    ['statement on header line', 'carepath-beta step alpha "A"'],
    ['two statements on one line', 'carepath-beta\nstep alpha "A" step beta "B"'],
    ['missing step identifier', 'carepath-beta\nstep "A"'],
    ['missing step label', 'carepath-beta\nstep alpha'],
    ['unquoted step label', 'carepath-beta\nstep alpha Label'],
    ['missing transition source', 'carepath-beta\n--> beta "B"'],
    ['missing transition target', 'carepath-beta\nalpha --> "B"'],
    ['missing transition label', 'carepath-beta\nalpha --> beta'],
    ['unquoted transition label', 'carepath-beta\nalpha --> beta Next'],
    ['missing metadata label', 'carepath-beta\naccTitle:'],
    ['unquoted metadata', 'carepath-beta\ntitle: Example'],
    ['unknown statement', 'carepath-beta\nnode alpha "A"'],
    ['extra tokens after a label', 'carepath-beta\nstep alpha "A" extra'],
    ['semicolon separator', 'carepath-beta\nstep alpha "A";'],
    ['literal backslash newline', 'carepath-beta\\nstep alpha "A"'],
    ['malformed JSON escape', 'carepath-beta\nstep alpha "\\q"'],
    ['digit-leading identifier', 'carepath-beta\nstep 1alpha "A"'],
  ])('rejects %s', (_name, source) => {
    const result = parseGrammar(source);
    expect(result.lexErrors.length + result.parseErrors.length, source).toBeGreaterThan(0);
  });

  it.each([
    ['step identifier', 'carepath-beta\nstep carepath-beta "Header is not an identifier"'],
    ['transition source', 'carepath-beta\nstep a "A"\ncarepath-beta --> a "Invalid source"'],
    ['transition target', 'carepath-beta\nstep a "A"\na --> carepath-beta "Invalid target"'],
  ])('rejects the beta header as a %s in the grammar', (_name, source) => {
    const result = parseGrammar(source);
    expect(result.lexErrors).toEqual([]);
    expect(result.parseErrors.length, source).toBeGreaterThan(0);
  });
});

describe('carepath v0 production model construction', () => {
  it('retains independent declaration order, metadata and forward references', () => {
    const source = [
      'carepath-beta',
      'beta --> alpha "Forward reference"',
      'accDescr: "A supplied directed graph"',
      'step beta "Beta"',
      'title: "Example"',
      'step alpha "Alpha"',
      'alpha --> beta "Return"',
      'accTitle: "Accessible title"',
    ].join('\n');
    expect(readModel(source)).toEqual({
      nodes: [
        { id: 'beta', label: 'Beta' },
        { id: 'alpha', label: 'Alpha' },
      ],
      edges: [
        { source: 'beta', target: 'alpha', label: 'Forward reference' },
        { source: 'alpha', target: 'beta', label: 'Return' },
      ],
      title: 'Example',
      accTitle: 'Accessible title',
      accDescr: 'A supplied directed graph',
    });
  });

  it('allows keyword identifiers without confusing declarations and transitions', () => {
    expect(
      readModel('carepath-beta\nstep step "Step"\nstep carepath "Path"\nstep --> carepath "Next"')
    ).toEqual({
      ...empty,
      nodes: [
        { id: 'step', label: 'Step' },
        { id: 'carepath', label: 'Path' },
      ],
      edges: [{ source: 'step', target: 'carepath', label: 'Next' }],
    });
  });

  it('keeps case-sensitive and prototype-like identifiers as ordinary data', () => {
    expect(
      readModel(
        'carepath-beta\nstep __proto__ "One"\nstep constructor "Two"\nstep A "Upper"\nstep a "Lower"\n__proto__ --> constructor "Next"'
      )
    ).toEqual({
      ...empty,
      nodes: [
        { id: '__proto__', label: 'One' },
        { id: 'constructor', label: 'Two' },
        { id: 'A', label: 'Upper' },
        { id: 'a', label: 'Lower' },
      ],
      edges: [{ source: '__proto__', target: 'constructor', label: 'Next' }],
    });
  });

  it('preserves cycles, self-loops and repeated parallel transitions', () => {
    expect(
      readModel(
        'carepath-beta\nstep a "A"\nstep b "B"\na --> b "Go"\nb --> a "Back"\na --> a ""\na --> b "Go"'
      ).edges
    ).toEqual([
      { source: 'a', target: 'b', label: 'Go' },
      { source: 'b', target: 'a', label: 'Back' },
      { source: 'a', target: 'a', label: '' },
      { source: 'a', target: 'b', label: 'Go' },
    ]);
  });

  it('decodes JSON text exactly while leaving metadata normalization to the DB', () => {
    expect(
      readModel(
        'carepath-beta\nstep a "Café 漢字 😀 \\"quoted\\" \\\\ \\n \\t %%" %% trailing\naccTitle: "  Title"\naccDescr: "One\\n  Two"\ntitle: "\\u0041"'
      )
    ).toEqual({
      ...empty,
      nodes: [{ id: 'a', label: 'Café 漢字 😀 "quoted" \\ \n \t %%' }],
      title: 'A',
      accTitle: '  Title',
      accDescr: 'One\n  Two',
    });
  });

  it('rejects repeated step identifiers at the repeated identifier token', () => {
    const source = 'carepath-beta\nstep alpha "One"\n  step alpha "One"';
    const offset = source.lastIndexOf('alpha');
    expect(semanticError(source)).toMatchObject({
      name: 'CarepathParseError',
      message: expect.stringContaining('Duplicate step'),
      line: 3,
      column: 8,
      offset,
      endOffset: offset + 5,
    });
  });

  it.each(['title', 'accTitle', 'accDescr'])(
    'rejects duplicate %s metadata at its marker',
    (field) => {
      const source = `carepath-beta\n${field}: "One"\n${field}: "Two"`;
      const offset = source.lastIndexOf(`${field}:`);
      expect(semanticError(source)).toMatchObject({
        name: 'CarepathParseError',
        message: expect.stringContaining('Duplicate metadata'),
        line: 3,
        column: 1,
        offset,
        endOffset: offset + field.length + 1,
      });
    }
  );

  it.each([
    ['source', 'missing --> a "Next"', 1],
    ['target', 'a --> missing "Next"', 7],
  ])('rejects an unresolved %s at the actual endpoint token', (_role, edge, column) => {
    const source = `carepath-beta\nstep a "A"\n${edge}`;
    const offset = source.indexOf('missing');
    expect(semanticError(source)).toMatchObject({
      name: 'CarepathParseError',
      message: expect.stringContaining('Undeclared step'),
      line: 3,
      column,
      offset,
      endOffset: offset + 7,
    });
  });

  it('does not retain model state across visits or independent parser contexts', () => {
    const first = parseGrammar('carepath-beta\nstep a "A"');
    const second = parseGrammar('carepath-beta\nstep b "B"');
    const visitor = createCarepathVisitor(first.parser);
    const a = visitor.visit(first.cst);
    const b = visitor.visit(second.cst);
    expect(a).toEqual({ ...empty, nodes: [{ id: 'a', label: 'A' }] });
    expect(b).toEqual({ ...empty, nodes: [{ id: 'b', label: 'B' }] });
    a.nodes[0].label = 'Changed';
    expect(visitor.visit(first.cst)).toEqual({ ...empty, nodes: [{ id: 'a', label: 'A' }] });
  });
});
