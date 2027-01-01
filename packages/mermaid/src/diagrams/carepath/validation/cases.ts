// cspell:words مرحبا Unicodea otherpath
import { fc } from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/grammar-contracts.js';
import type {
  GrammarCase,
  GrammarFeature,
  JsonValue,
} from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/grammar-contracts.js';
import type { CarepathEdge, CarepathModel, CarepathNode } from '../carepathTypes.js';

export type CarepathCase = GrammarCase & { name: string; expected: CarepathModel };

/** Literal expected models are authored from carepath-v0.md, never by parsing source. */
export const positiveCases: CarepathCase[] = [
  {
    name: 'empty-document',
    source: 'carepath-beta',
    expected: { nodes: [], edges: [], title: '', accTitle: '', accDescr: '' },
  },
  {
    name: 'forward-references-and-declaration-order',
    source: [
      'carepath-beta',
      'z --> a "First edge"',
      'a --> z "Return"',
      'z --> a "First edge"',
      'a --> a ""',
      'step z "Zeta"',
      'step a "Alpha"',
    ].join('\n'),
    expected: {
      nodes: [
        { id: 'z', label: 'Zeta' },
        { id: 'a', label: 'Alpha' },
      ],
      edges: [
        { source: 'z', target: 'a', label: 'First edge' },
        { source: 'a', target: 'z', label: 'Return' },
        { source: 'z', target: 'a', label: 'First edge' },
        { source: 'a', target: 'a', label: '' },
      ],
      title: '',
      accTitle: '',
      accDescr: '',
    },
  },
  {
    name: 'keyword-and-prototype-like-identifiers',
    source: [
      'carepath-beta',
      'step step "Step identifier"',
      'step carepath "Header identifier"',
      'step stepper "Longer identifier"',
      'step __proto__ "Plain data"',
      'step constructor "Another identity"',
      'step toString "Case sensitive"',
      'step --> carepath "Keyword endpoints"',
      '__proto__ --> constructor "Ordinary endpoints"',
    ].join('\n'),
    expected: {
      nodes: [
        { id: 'step', label: 'Step identifier' },
        { id: 'carepath', label: 'Header identifier' },
        { id: 'stepper', label: 'Longer identifier' },
        { id: '__proto__', label: 'Plain data' },
        { id: 'constructor', label: 'Another identity' },
        { id: 'toString', label: 'Case sensitive' },
      ],
      edges: [
        { source: 'step', target: 'carepath', label: 'Keyword endpoints' },
        { source: '__proto__', target: 'constructor', label: 'Ordinary endpoints' },
      ],
      title: '',
      accTitle: '',
      accDescr: '',
    },
  },
  {
    name: 'unicode',
    source: 'carepath-beta\nstep A_1 "Café é 漢字 مرحبا"',
    expected: {
      nodes: [{ id: 'A_1', label: 'Café é 漢字 مرحبا' }],
      edges: [],
      title: '',
      accTitle: '',
      accDescr: '',
    },
  },
  {
    name: 'emoji',
    source: 'carepath-beta\nstep a "🧬 😀"\na --> a "↻ 😀"',
    expected: {
      nodes: [{ id: 'a', label: '🧬 😀' }],
      edges: [{ source: 'a', target: 'a', label: '↻ 😀' }],
      title: '',
      accTitle: '',
      accDescr: '',
    },
  },
  {
    name: 'escaped-quotes',
    source: 'carepath-beta\nstep a "Say \\"next\\""',
    expected: {
      nodes: [{ id: 'a', label: 'Say "next"' }],
      edges: [],
      title: '',
      accTitle: '',
      accDescr: '',
    },
  },
  {
    name: 'json-escapes-and-literal-labels',
    source: String.raw`carepath-beta
step a "Line\nTab\tBackslash\\Slash\/Quote\"Unicode\u0061"
a --> a "<em>Literal label</em> %% text"`,
    expected: {
      nodes: [{ id: 'a', label: 'Line\nTab\tBackslash\\Slash/Quote"Unicodea' }],
      edges: [{ source: 'a', target: 'a', label: '<em>Literal label</em> %% text' }],
      title: '',
      accTitle: '',
      accDescr: '',
    },
  },
  {
    name: 'crlf',
    source: 'carepath-beta\r\nstep a "Windows"\r\na --> a "Next"\r\n',
    expected: {
      nodes: [{ id: 'a', label: 'Windows' }],
      edges: [{ source: 'a', target: 'a', label: 'Next' }],
      title: '',
      accTitle: '',
      accDescr: '',
    },
  },
  {
    name: 'cr-only',
    source: '\r%% leading comment\rcarepath-beta\rstep a "Carriage return"\r',
    expected: {
      nodes: [{ id: 'a', label: 'Carriage return' }],
      edges: [],
      title: '',
      accTitle: '',
      accDescr: '',
    },
  },
  {
    name: 'comments',
    source:
      '\n%% before header\ncarepath-beta %% after header\n\tstep a "%% literal" %% after step\n\n',
    expected: {
      nodes: [{ id: 'a', label: '%% literal' }],
      edges: [],
      title: '',
      accTitle: '',
      accDescr: '',
    },
  },
  {
    name: 'accTitle',
    source: String.raw`carepath-beta
accTitle: " \t Accessible title"
step a "A"`,
    expected: {
      nodes: [{ id: 'a', label: 'A' }],
      edges: [],
      title: '',
      accTitle: 'Accessible title',
      accDescr: '',
    },
  },
  {
    name: 'accDescr',
    source: String.raw`carepath-beta
accDescr: "  First line\n \tSecond line\n\tThird line"`,
    expected: {
      nodes: [],
      edges: [],
      title: '',
      accTitle: '',
      accDescr: '  First line\nSecond line\nThird line',
    },
  },
  {
    name: 'metadata-sanitization-and-normalization',
    source: String.raw`carepath-beta
title: "<style>em { color: blue; }</style>Graph"
accTitle: "   <em>Accessible</em>"
accDescr: "  First\n   Second"`,
    expected: {
      nodes: [],
      edges: [],
      title: 'Graph',
      accTitle: '<em>Accessible</em>',
      accDescr: '  First\nSecond',
    },
  },
  {
    name: 'case-sensitive-identifiers-and-empty-labels',
    source: 'carepath-beta\nstep A ""\nstep a "lower"\nA --> a ""',
    expected: {
      nodes: [
        { id: 'A', label: '' },
        { id: 'a', label: 'lower' },
      ],
      edges: [{ source: 'A', target: 'a', label: '' }],
      title: '',
      accTitle: '',
      accDescr: '',
    },
  },
];

export const isolationCases: CarepathCase[] = [
  {
    name: 'instance-a',
    source:
      'carepath-beta\ntitle: "Graph A"\naccTitle: "Title A"\naccDescr: "Description A"\nstep a "Alpha"\na --> a "Loop A"',
    expected: {
      nodes: [{ id: 'a', label: 'Alpha' }],
      edges: [{ source: 'a', target: 'a', label: 'Loop A' }],
      title: 'Graph A',
      accTitle: 'Title A',
      accDescr: 'Description A',
    },
  },
  {
    name: 'instance-b',
    source:
      'carepath-beta\ntitle: "Graph B"\naccTitle: "Title B"\naccDescr: "Description B"\nstep b "Beta"\nstep c "Gamma"\nb --> c "Edge B"',
    expected: {
      nodes: [
        { id: 'b', label: 'Beta' },
        { id: 'c', label: 'Gamma' },
      ],
      edges: [{ source: 'b', target: 'c', label: 'Edge B' }],
      title: 'Graph B',
      accTitle: 'Title B',
      accDescr: 'Description B',
    },
  },
];

interface InvalidCase {
  name: string;
  kind: 'lexical' | 'syntactic' | 'semantic';
  source: string;
  location?: { line: number; column: number };
}

export const invalidCases: InvalidCase[] = [
  {
    name: 'unexpected-character',
    kind: 'lexical',
    source: 'carepath-beta\n@',
    location: { line: 2, column: 1 },
  },
  {
    name: 'malformed-escape',
    kind: 'lexical',
    source: String.raw`carepath-beta
step a "bad\q"`,
  },
  { name: 'raw-newline-in-label', kind: 'lexical', source: 'carepath-beta\nstep a "line\nbreak"' },
  { name: 'empty-source', kind: 'syntactic', source: '', location: { line: 1, column: 1 } },
  { name: 'wrong-header', kind: 'syntactic', source: 'otherpath\nstep a "A"' },
  {
    name: 'bare-prototype-header',
    kind: 'syntactic',
    source: 'carepath\nstep a "A"',
    location: { line: 1, column: 1 },
  },
  {
    name: 'beta-header-as-step-identifier',
    kind: 'syntactic',
    source: 'carepath-beta\nstep carepath-beta "Invalid identifier"',
  },
  {
    name: 'beta-header-as-edge-source',
    kind: 'syntactic',
    source: 'carepath-beta\nstep a "A"\ncarepath-beta --> a "Invalid source"',
    location: { line: 3, column: 1 },
  },
  {
    name: 'beta-header-as-edge-target',
    kind: 'syntactic',
    source: 'carepath-beta\nstep a "A"\na --> carepath-beta "Invalid target"',
    location: { line: 3, column: 7 },
  },
  { name: 'missing-step-label', kind: 'syntactic', source: 'carepath-beta\nstep a' },
  { name: 'unquoted-step-label', kind: 'syntactic', source: 'carepath-beta\nstep a label' },
  { name: 'missing-edge-label', kind: 'syntactic', source: 'carepath-beta\nstep a "A"\na --> a' },
  { name: 'missing-metadata-colon', kind: 'syntactic', source: 'carepath-beta\naccTitle "A"' },
  { name: 'same-line-statement', kind: 'syntactic', source: 'carepath-beta step a "A"' },
  {
    name: 'duplicate-step',
    kind: 'semantic',
    source: 'carepath-beta\nstep a "A"\nstep a "Again"',
    location: { line: 3, column: 6 },
  },
  {
    name: 'missing-source-reference',
    kind: 'semantic',
    source: 'carepath-beta\nmissing --> a "Next"\nstep a "A"',
    location: { line: 2, column: 1 },
  },
  {
    name: 'missing-target-reference',
    kind: 'semantic',
    source: 'carepath-beta\nstep a "😀"\na --> missing "Next"',
    location: { line: 3, column: 7 },
  },
  {
    name: 'duplicate-title',
    kind: 'semantic',
    source: 'carepath-beta\ntitle: "A"\ntitle: "B"',
    location: { line: 3, column: 1 },
  },
  {
    name: 'duplicate-accessibility-title',
    kind: 'semantic',
    source: 'carepath-beta\naccTitle: "A"\naccTitle: "B"',
    location: { line: 3, column: 1 },
  },
  {
    name: 'duplicate-accessibility-description',
    kind: 'semantic',
    source: 'carepath-beta\naccDescr: "A"\naccDescr: "B"',
    location: { line: 3, column: 1 },
  },
];

function featureCase(feature: GrammarFeature): CarepathCase & { feature: GrammarFeature } {
  const testCase = positiveCases.find((candidate) => candidate.name === feature);
  if (!testCase) {
    throw new Error(`No independent fixture for ${feature}.`);
  }
  return { ...testCase, feature };
}

export const coverageCases = [
  featureCase('unicode'),
  featureCase('emoji'),
  featureCase('escaped-quotes'),
  featureCase('crlf'),
  featureCase('comments'),
  featureCase('accTitle'),
  featureCase('accDescr'),
];

function isRecord(value: JsonValue): value is Record<string, JsonValue> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function exactKeys(value: Record<string, JsonValue>, keys: string[]): boolean {
  return (
    Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key))
  );
}

function requireModel(value: JsonValue): CarepathModel {
  if (
    !isRecord(value) ||
    !exactKeys(value, ['nodes', 'edges', 'title', 'accTitle', 'accDescr']) ||
    !Array.isArray(value.nodes) ||
    !Array.isArray(value.edges) ||
    typeof value.title !== 'string' ||
    typeof value.accTitle !== 'string' ||
    typeof value.accDescr !== 'string'
  ) {
    throw new TypeError('A carepath snapshot must have the five documented model fields.');
  }
  const nodes: CarepathNode[] = value.nodes.map((node) => {
    if (
      !isRecord(node) ||
      !exactKeys(node, ['id', 'label']) ||
      typeof node.id !== 'string' ||
      !/^[A-Z_a-z]\w*$/.test(node.id) ||
      typeof node.label !== 'string'
    ) {
      throw new TypeError('A carepath node must contain a valid identifier and a string label.');
    }
    return { id: node.id, label: node.label };
  });
  const ids = new Set(nodes.map((node) => node.id));
  if (ids.size !== nodes.length) {
    throw new TypeError('A carepath snapshot must not repeat a step identifier.');
  }
  const edges: CarepathEdge[] = value.edges.map((edge) => {
    if (
      !isRecord(edge) ||
      !exactKeys(edge, ['source', 'target', 'label']) ||
      typeof edge.source !== 'string' ||
      typeof edge.target !== 'string' ||
      typeof edge.label !== 'string' ||
      !ids.has(edge.source) ||
      !ids.has(edge.target)
    ) {
      throw new TypeError(
        'A carepath edge must retain both declared endpoints and its string label.'
      );
    }
    return { source: edge.source, target: edge.target, label: edge.label };
  });
  return { nodes, edges, title: value.title, accTitle: value.accTitle, accDescr: value.accDescr };
}

function sourceLines(model: CarepathModel, edgesFirst = false): string[] {
  const nodes = model.nodes.map((node) => `step ${node.id} ${JSON.stringify(node.label)}`);
  const edges = model.edges.map(
    (edge) => `${edge.source} --> ${edge.target} ${JSON.stringify(edge.label)}`
  );
  return [
    'carepath-beta',
    `title: ${JSON.stringify(model.title)}`,
    `accTitle: ${JSON.stringify(model.accTitle)}`,
    `accDescr: ${JSON.stringify(model.accDescr)}`,
    ...(edgesFirst ? [...edges, ...nodes] : [...nodes, ...edges]),
  ];
}

/** Serializes supplied model data; it never invokes the production parser. */
export function serializeCarepath(value: JsonValue): string {
  return sourceLines(requireModel(value)).join('\n');
}

const label = fc
  .array(
    fc.constantFrom('a', 'Z', ' ', 'é', '漢', '😀', '"', '\\', '\t', '\n', '\r', '%', '<', '>'),
    {
      minLength: 0,
      maxLength: 24,
    }
  )
  .map((parts) => parts.join(''));

// Metadata samples use plain text whose sanitization is identity. Separate literal
// fixtures above independently check the actual sanitizer and whitespace semantics.
const metadataLine = fc
  .tuple(
    fc.constantFrom('Text', 'É', '漢', '😀'),
    fc.array(fc.constantFrom('a', ' ', 'é', '漢', '😀', '"', '\\', '%'), { maxLength: 12 })
  )
  .map(([prefix, rest]) => prefix + rest.join(''));
const indentation = fc.constantFrom('', ' ', '\t', '  \t');

/** The semantic model is generated first; parsing is only the system under test. */
export const validCases = fc
  .record({
    labels: fc.array(label, { maxLength: 6 }),
    edgeChoices: fc.array(fc.tuple(fc.nat({ max: 31 }), fc.nat({ max: 31 }), label), {
      maxLength: 9,
    }),
    title: metadataLine,
    accTitle: metadataLine,
    titleIndentation: indentation,
    descriptionLines: fc.array(fc.tuple(indentation, metadataLine), { minLength: 1, maxLength: 3 }),
    metadata: fc.boolean(),
    keywordIds: fc.boolean(),
    reverseNodes: fc.boolean(),
    edgesFirst: fc.boolean(),
    comments: fc.boolean(),
    leadingBlank: fc.boolean(),
    trailingNewline: fc.boolean(),
    newline: fc.constantFrom('\n', '\r\n', '\r'),
  })
  .map((input): GrammarCase => {
    const specialIds = ['step', 'carepath', 'stepper', '__proto__', 'constructor', 'toString'];
    const nodes = input.labels.map((text, index) => ({
      id: input.keywordIds ? specialIds[index] : `n${index}`,
      label: text,
    }));
    if (input.reverseNodes) {
      nodes.reverse();
    }
    const edges = nodes.length
      ? input.edgeChoices.map(([from, to, text]) => ({
          source: nodes[from % nodes.length].id,
          target: nodes[to % nodes.length].id,
          label: text,
        }))
      : [];
    const title = input.metadata ? input.title : '';
    const accTitle = input.metadata ? input.accTitle : '';
    const accDescr = input.metadata
      ? input.descriptionLines
          .map(([prefix, text], index) => (index === 0 ? prefix : '') + text)
          .join('\n')
      : '';
    const expected = { nodes, edges, title, accTitle, accDescr } satisfies CarepathModel;
    const inputModel: CarepathModel = {
      nodes,
      edges,
      title,
      accTitle: input.metadata ? input.titleIndentation + input.accTitle : '',
      accDescr: input.metadata
        ? input.descriptionLines.map(([prefix, text]) => prefix + text).join('\n')
        : '',
    };
    let lines = sourceLines(inputModel, input.edgesFirst);
    if (!input.metadata) {
      lines = lines.filter((line) => !/^(title|accTitle|accDescr):/.test(line));
    }
    if (input.comments) {
      lines = [
        '%% generated leading comment',
        ...lines.map((line) => `${line} %% trailing comment`),
      ];
    }
    if (input.leadingBlank) {
      lines.unshift('');
    }
    if (input.trailingNewline) {
      lines.push('');
    }
    return { source: lines.join(input.newline), expected };
  });
