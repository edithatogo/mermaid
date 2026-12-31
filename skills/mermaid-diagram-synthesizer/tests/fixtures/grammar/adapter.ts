import { createToken, CstParser, EOF, Lexer } from 'chevrotain';
import type { CstChildrenDictionary, CstNode, IToken } from 'chevrotain';
import * as fc from 'fast-check';
import type {
  GrammarAdapter,
  GrammarCase,
  GrammarDb,
  JsonValue,
} from '../../../scripts/lib/grammar-contracts.js';

const WhiteSpace = createToken({
  name: 'WhiteSpace',
  pattern: /[\t ]+/,
  group: Lexer.SKIPPED,
});
const Comment = createToken({
  name: 'Comment',
  pattern: /%%[^\n\r]*/,
  group: Lexer.SKIPPED,
});
const Newline = createToken({
  name: 'Newline',
  pattern: /\r\n|\r|\n/,
  line_breaks: true,
});
const Header = createToken({ name: 'Header', pattern: /harness\b/ });
const AccTitle = createToken({ name: 'AccTitle', pattern: /accTitle:/ });
const AccDescr = createToken({ name: 'AccDescr', pattern: /accDescr:/ });
const Title = createToken({ name: 'Title', pattern: /title:/ });
const Node = createToken({ name: 'Node', pattern: /node\b/ });
const Identifier = createToken({
  name: 'Identifier',
  pattern: /[_a-z][\d_a-z]*/,
});
const StringLiteral = createToken({
  name: 'StringLiteral',
  // Raw string units exclude JSON control characters, quote and backslash.
  pattern: /"(?:[ !\u0023-\u005b\u005d-\uffff]|\\(?:["/\\bfnrt]|u[\dA-Fa-f]{4}))*"/,
});
const tokens = [
  WhiteSpace,
  Comment,
  Newline,
  Header,
  AccTitle,
  AccDescr,
  Title,
  Node,
  Identifier,
  StringLiteral,
];

class FixtureParser extends CstParser {
  public document = this.RULE('document', () => {
    this.CONSUME(Header);
    this.MANY(() => {
      this.CONSUME(Newline);
      this.OPTION(() => this.SUBRULE(this.statement));
    });
    this.CONSUME(EOF);
  });

  public statement = this.RULE('statement', () => {
    this.OR([
      {
        ALT: () => {
          this.CONSUME(AccTitle);
          this.CONSUME(StringLiteral);
        },
      },
      {
        ALT: () => {
          this.CONSUME(AccDescr);
          this.CONSUME2(StringLiteral);
        },
      },
      {
        ALT: () => {
          this.CONSUME(Title);
          this.CONSUME3(StringLiteral);
        },
      },
      {
        ALT: () => {
          this.CONSUME(Node);
          this.CONSUME(Identifier);
          this.CONSUME4(StringLiteral);
        },
      },
    ]);
  });

  constructor() {
    super(tokens, { maxLookahead: 2, recoveryEnabled: false });
    this.performSelfAnalysis();
  }
}

interface Model {
  nodes: { id: string; label: string }[];
  accTitle: string;
  accDescr: string;
  title: string;
}

type Statement =
  | { kind: 'node'; id: string; label: string }
  | { kind: 'accTitle' | 'accDescr' | 'title'; value: string };

const parser = new FixtureParser();
const BaseVisitor = parser.getBaseCstVisitorConstructor();
class ModelVisitor extends BaseVisitor {
  constructor() {
    super();
    this.validateVisitor();
  }
  document(ctx: CstChildrenDictionary): Statement[] {
    return (ctx.statement ?? []).map((statement) => this.visit(statement as CstNode) as Statement);
  }
  statement(ctx: CstChildrenDictionary): Statement {
    const value = JSON.parse((ctx.StringLiteral?.[0] as IToken).image) as string;
    if (ctx.Node) {
      return {
        kind: 'node',
        id: (ctx.Identifier?.[0] as IToken).image,
        label: value,
      };
    }
    if (ctx.AccTitle) {
      return { kind: 'accTitle', value };
    }
    if (ctx.AccDescr) {
      return { kind: 'accDescr', value };
    }
    return { kind: 'title', value };
  }
}
const visitor = new ModelVisitor();
const lexer = new Lexer(tokens, { positionTracking: 'full' });

export class FixtureDb implements GrammarDb {
  private nodes = new Map<string, string>();
  private accTitle = '';
  private accDescr = '';
  private title = '';
  clear(): void {
    this.nodes.clear();
    this.accTitle = '';
    this.accDescr = '';
    this.title = '';
  }
  apply(statements: Statement[]): void {
    for (const statement of statements) {
      if (statement.kind === 'node') {
        this.nodes.set(statement.id, statement.label);
      } else {
        this[statement.kind] = statement.value;
      }
    }
  }
  snapshot(): JsonValue {
    return {
      nodes: [...this.nodes]
        .map(([id, label]) => ({ id, label }))
        .sort((left, right) => left.id.localeCompare(right.id, 'en')),
      accTitle: this.accTitle,
      accDescr: this.accDescr,
      title: this.title,
    };
  }
}

class LocatedError extends Error {
  constructor(
    message: string,
    public readonly line: number,
    public readonly column: number
  ) {
    super(`${message} at line ${line}, column ${column}`);
  }
}

async function parse(source: string, db: GrammarDb): Promise<void> {
  if (!(db instanceof FixtureDb)) {
    throw new Error('Fixture parser requires FixtureDb.');
  }
  db.clear();
  const lexed = lexer.tokenize(source);
  const lexicalError = lexed.errors[0];
  if (lexicalError) {
    throw new LocatedError(lexicalError.message, lexicalError.line ?? 1, lexicalError.column ?? 1);
  }
  parser.input = lexed.tokens;
  const cst = parser.document();
  const syntaxError = parser.errors[0];
  if (syntaxError) {
    const fallbackLine = source.split(/\r\n|\r|\n/).length;
    const fallbackColumn =
      source.length - Math.max(source.lastIndexOf('\n'), source.lastIndexOf('\r'));
    const line =
      Number.isFinite(syntaxError.token.startLine) && (syntaxError.token.startLine ?? -1) > 0
        ? syntaxError.token.startLine!
        : fallbackLine;
    const column =
      Number.isFinite(syntaxError.token.startColumn) && (syntaxError.token.startColumn ?? -1) > 0
        ? syntaxError.token.startColumn!
        : fallbackColumn;
    throw new LocatedError(syntaxError.message, line, column);
  }
  const model = visitor.visit(cst) as Statement[];
  await Promise.resolve();
  db.apply(model);
}

function serialize(value: JsonValue): string {
  const model = value as unknown as Model;
  const lines = [
    'harness',
    `accTitle: ${JSON.stringify(model.accTitle)}`,
    `accDescr: ${JSON.stringify(model.accDescr)}`,
    `title: ${JSON.stringify(model.title)}`,
  ];
  for (const node of model.nodes) {
    lines.push(`node ${node.id} ${JSON.stringify(node.label)}`);
  }
  return lines.join('\n');
}

function testCase(
  label: string,
  accTitle = 'Accessible title',
  accDescr = 'Accessible description',
  id = 'n0'
): GrammarCase {
  const expected: JsonValue = {
    nodes: [{ id, label }],
    accTitle,
    accDescr,
    title: 'Example',
  };
  return { source: serialize(expected), expected };
}

const labels = fc
  .array(fc.constantFrom('a', 'z', ' ', 'é', '漢', '😀', '"', '\\', '\t', '\n'), {
    minLength: 1,
    maxLength: 30,
  })
  .map((characters) => characters.join(''));
const validCases = fc
  .record({
    labels: fc.array(labels, { minLength: 1, maxLength: 6 }),
    accTitle: labels,
    accDescr: labels,
    title: labels,
    crlf: fc.boolean(),
    comments: fc.boolean(),
  })
  .map((input): GrammarCase => {
    const expected: JsonValue = {
      nodes: input.labels.map((label, index) => ({ id: `n${index}`, label })),
      accTitle: input.accTitle,
      accDescr: input.accDescr,
      title: input.title,
    };
    let source = serialize(expected);
    if (input.comments) {
      source = source.replace('\n', '\n%% generated comment\n');
    }
    if (input.crlf) {
      source = source.replaceAll('\n', '\r\n');
    }
    return { source, expected };
  });

const unicode = testCase('Café 漢字');
const emoji = testCase('Hello 😀');
const quotes = testCase('Say "hello"');
const crlf = testCase('Windows newline');
crlf.source = crlf.source.replaceAll('\n', '\r\n');
const comments = testCase('Commented');
comments.source = comments.source.replace('\n', '\n%% fixture comment\n');

const adapter: GrammarAdapter = {
  tokens,
  createLexer: () => new Lexer(tokens, { positionTracking: 'full' }),
  createParser: () => new FixtureParser(),
  createDb: () => new FixtureDb(),
  parse,
  validCases,
  serialize,
  invalidInputs: [
    'harness\n@',
    'harness\nnode n0',
    'harness\nnode n0 "unterminated',
    'harness\naccTitle:',
  ],
  isolationCases: [
    testCase('Alpha', 'Title A', 'Description A', 'n0'),
    testCase('Beta', 'Title B', 'Description B', 'n1'),
  ],
  coverageCases: [
    { feature: 'unicode', ...unicode },
    { feature: 'emoji', ...emoji },
    { feature: 'escaped-quotes', ...quotes },
    { feature: 'crlf', ...crlf },
    { feature: 'comments', ...comments },
    { feature: 'accTitle', ...testCase('Title metadata') },
    { feature: 'accDescr', ...testCase('Description metadata') },
  ],
};

export default adapter;
