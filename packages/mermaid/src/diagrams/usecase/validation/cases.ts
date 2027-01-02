// cspell:words Lecteur français Réviser
import { fc } from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/grammar-contracts.js';
import type {
  GrammarCase,
  GrammarFeature,
  JsonValue,
} from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/grammar-contracts.js';
import type {
  ActorType,
  ArrowType,
  Direction,
  RelationshipType,
  UseCaseShape,
} from '../usecaseTypes.js';
import { actor, expectedSnapshot, relationship, useCase } from './model.js';
import type { ExpectedUsecaseModel } from './model.js';

export const makeCase = (source: string, model: ExpectedUsecaseModel): GrammarCase => ({
  source,
  expected: expectedSnapshot(model) as unknown as JsonValue,
});

// Plain usecase strings intentionally preserve backslashes; JSON alone has escapes.
const quote = (text: string): string => {
  if (!text.includes('"')) {
    return `"${text}"`;
  }
  if (!text.includes("'")) {
    return `'${text}'`;
  }
  throw new Error('Plain usecase labels containing both quote types require entity codes');
};

export const coverageCases: (GrammarCase & { feature: GrammarFeature })[] = [
  {
    feature: 'unicode',
    ...makeCase(
      'usecase-beta\nactor Reader("Lecteur français")\nReview("審査する")\nReader --> Review',
      {
        actors: [actor('Reader', 'Lecteur français')],
        useCases: [useCase('Review', '審査する')],
        relationships: [relationship('edge-0', 'Reader', 'Review')],
      }
    ),
  },
  {
    feature: 'emoji',
    ...makeCase('usecase-beta\nactor Pilot("Pilot 🧭")\nLaunch("Launch 🚀")\nPilot --> Launch', {
      actors: [actor('Pilot', 'Pilot 🧭')],
      useCases: [useCase('Launch', 'Launch 🚀')],
      relationships: [relationship('edge-0', 'Pilot', 'Launch')],
    }),
  },
  {
    feature: 'escaped-quotes',
    ...makeCase(
      String.raw`usecase-beta
actor Reader("Reader")
Review("Review data")
Reader --> Review
json Payload@{"text":"says \"ready\"","path":"C:\\files"}
Review --> Payload`,
      {
        actors: [actor('Reader')],
        useCases: [useCase('Review', 'Review data')],
        relationships: [
          relationship('edge-0', 'Reader', 'Review'),
          relationship('edge-1', 'Review', 'Payload'),
        ],
        jsonNodes: [
          {
            id: 'Payload',
            value: { text: 'says "ready"', path: 'C:\\files' },
            propertyOrder: { '': ['text', 'path'] },
            classes: [],
            styles: [],
          },
        ],
      }
    ),
  },
  {
    feature: 'crlf',
    ...makeCase(
      'usecase-beta\r\ndirection TD\r\nactor Operator\r\nOperate[Operate system]\r\nOperator --> Operate\r\n',
      {
        direction: 'TB',
        actors: [actor('Operator')],
        useCases: [useCase('Operate', 'Operate system', { shape: 'rect' })],
        relationships: [relationship('edge-0', 'Operator', 'Operate')],
      }
    ),
  },
  {
    feature: 'comments',
    ...makeCase(
      'usecase-beta\n%% preserved source comment\n\nactor Observer\n  %% indented comment\nInspect\nObserver --> Inspect',
      {
        actors: [actor('Observer')],
        useCases: [useCase('Inspect')],
        relationships: [relationship('edge-0', 'Observer', 'Inspect')],
      }
    ),
  },
  {
    feature: 'accTitle',
    ...makeCase(
      'usecase-beta\naccTitle: Accessible catalogue\nactor Customer\nBrowse\nCustomer --> Browse',
      {
        accTitle: 'Accessible catalogue',
        actors: [actor('Customer')],
        useCases: [useCase('Browse')],
        relationships: [relationship('edge-0', 'Customer', 'Browse')],
      }
    ),
  },
  {
    feature: 'accDescr',
    ...makeCase(
      'usecase-beta\naccDescr {\nFirst line\n  Second line\n}\nactor Member\nJoin\nMember --> Join',
      {
        accDescription: 'First line\n  Second line',
        actors: [actor('Member')],
        useCases: [useCase('Join')],
        relationships: [relationship('edge-0', 'Member', 'Join')],
      }
    ),
  },
];

export const isolationCases: GrammarCase[] = [
  makeCase(
    'usecase-beta\naccTitle: Storefront\naccDescr: Customer browses products\nactor Customer("Customer")\nBrowse("Browse products")\nCustomer --> Browse',
    {
      accTitle: 'Storefront',
      accDescription: 'Customer browses products',
      actors: [actor('Customer')],
      useCases: [useCase('Browse', 'Browse products')],
      relationships: [relationship('edge-0', 'Customer', 'Browse')],
    }
  ),
  makeCase(
    'usecase-beta\ndirection TB\naccTitle: Administration\naccDescr: Administrator manages the store\nactor Admin("Administrator")\nManage[Manage store]\nAdmin --> Manage',
    {
      direction: 'TB',
      accTitle: 'Administration',
      accDescription: 'Administrator manages the store',
      actors: [actor('Admin', 'Administrator')],
      useCases: [useCase('Manage', 'Manage store', { shape: 'rect' })],
      relationships: [relationship('edge-0', 'Admin', 'Manage')],
    }
  ),
];

export const invalidInputs = [
  'usecase-beta\nactor "unterminated',
  'usecase-beta\nactor @',
  'usecase-beta\nactor',
  'usecase-beta\nA -->',
  'usecase-beta\nactor A\nA ..> : include B',
  'usecase-beta\nsystemBoundary Box\nA --> B\nend',
  'usecase-beta\njson Payload@{"invalid":,}',
  'usecase-beta\njson Payload@{"value": 1e999}',
  'usecase-beta\nA[Rectangle]@{business:true}',
  'usecase-beta\nactor A@{type:awesome,business:true}',
  'usecase-beta\nnote for Missing "unresolved"',
];

interface GeneratedOptions {
  serial: number;
  direction: Direction;
  actorType: ActorType;
  business: boolean;
  shape: UseCaseShape;
  boundary: boolean;
  packageBoundary: boolean;
  styled: boolean;
  json: boolean;
  note: boolean;
  semantic: RelationshipType;
  arrowType: ArrowType;
  length: number;
  label: string;
  markdown: boolean;
  crlf: boolean;
}

export const generatedCase = (options: GeneratedOptions): GrammarCase => {
  const suffix = String(options.serial);
  const aid = `Actor${suffix}`;
  const uid = `Action${suffix}`;
  const vid = `Other${suffix}`;
  const group = `System${suffix}`;
  const edge = `Link${suffix}`;
  const jsonId = `Payload${suffix}`;
  const actorBusiness = options.business && ['normal', 'hollow'].includes(options.actorType);
  const caseBusiness = options.business && options.shape === 'ellipse';
  const actorMetadata =
    options.actorType === 'icon' ? 'icon: "fa:user"' : `type: ${options.actorType}`;
  const labelType = options.markdown ? 'markdown' : 'text';
  const text = options.markdown ? `**${options.label}**` : options.label;
  const encoded = options.markdown ? `"\`${text}\`"` : quote(text);
  const css = options.styled ? ['emphasis'] : [];
  const lines = [
    'usecase-beta',
    `direction ${options.direction}`,
    `accTitle: Scenario ${suffix}`,
    `accDescr: Actor completes scenario ${suffix}`,
    '%% generated independent semantic case',
  ];
  if (options.styled) {
    lines.push('classDef emphasis fill:#eef,stroke:#369,stroke-width:2px');
  }
  lines.push(
    `actor ${aid}(${quote(`Participant ${suffix}`)})@{${actorMetadata}, business:${actorBusiness}} <<External>>${options.styled ? ':::emphasis' : ''}`
  );
  if (options.boundary) {
    lines.push(
      `systemBoundary ${group}("Example system")@{type:${options.packageBoundary ? 'package' : 'rect'}}`
    );
  }
  lines.push(
    `${uid}${options.shape === 'rect' ? '[' : '('}${encoded}${options.shape === 'rect' ? ']' : ')'}@{business:${caseBusiness}} <<Primary>>${options.styled ? ':::emphasis' : ''}`
  );
  lines.push(`${vid}("Other action")`);
  if (options.boundary) {
    lines.push('end');
  }
  lines.push(`${aid} --> ${uid}`);
  const dashes = '-'.repeat(options.length + 1);
  const operators = [
    `-- "continues" ${dashes}>`,
    `<-- "continues" ${dashes}`,
    `-- "continues" ${dashes}`,
    '-- "continues" --o',
    '-- "continues" --x',
    'o-- "continues" --',
    'x-- "continues" --',
  ];
  const semanticOperator =
    options.semantic === 'association'
      ? operators[options.arrowType]
      : options.semantic === 'generalization'
        ? '--|>'
        : `..> : ${options.semantic}`;
  lines.push(`${uid} ${edge}@${semanticOperator} ${vid}`);
  lines.push(`${edge}@{animation:slow}`);
  if (options.styled) {
    lines.push(`class ${edge} emphasis`, `style ${uid} stroke-dasharray:5\\,5`);
  }
  if (options.note) {
    lines.push(`note for ${uid} "Remember the precondition"`);
  }
  if (options.json) {
    lines.push(
      `json ${jsonId}@{"10":"ten","2":"two","active":true,"nested":{"value":${options.serial}}}`,
      `${vid} --> ${jsonId}`
    );
  }
  const model: ExpectedUsecaseModel = {
    direction: options.direction,
    accTitle: `Scenario ${suffix}`,
    accDescription: `Actor completes scenario ${suffix}`,
    actors: [
      actor(aid, `Participant ${suffix}`, {
        type: options.actorType,
        business: actorBusiness,
        ...(options.actorType === 'icon' ? { icon: 'fa:user' } : {}),
        stereotype: 'External',
        classes: css,
      }),
    ],
    useCases: [
      useCase(uid, text, {
        labelType,
        shape: options.shape,
        business: caseBusiness,
        stereotype: 'Primary',
        classes: css,
        ...(options.boundary ? { parentId: group } : {}),
        styles: options.styled ? ['stroke-dasharray:5,5'] : [],
      }),
      useCase(vid, 'Other action', options.boundary ? { parentId: group } : {}),
    ],
    relationships: [
      relationship('edge-0', aid, uid),
      relationship(edge, uid, vid, {
        explicitId: true,
        type: options.semantic,
        arrowType: options.semantic === 'association' ? options.arrowType : 0,
        ...(options.semantic === 'association'
          ? { label: 'continues', labelType: 'text' }
          : options.semantic === 'generalization'
            ? {}
            : { label: options.semantic, labelType: 'text' }),
        minlen:
          options.semantic === 'association' && [0, 1, 2].includes(options.arrowType)
            ? options.length
            : 1,
        animate: true,
        animation: 'slow',
        classes: css,
      }),
    ],
    ...(options.boundary
      ? {
          systemBoundaries: [
            {
              id: group,
              label: 'Example system',
              labelType: 'text',
              type: options.packageBoundary ? 'package' : 'rect',
              members: [uid, vid],
              classes: [],
              styles: [],
            },
          ],
        }
      : {}),
    ...(options.styled
      ? {
          classDefs: [{ id: 'emphasis', styles: ['fill:#eef', 'stroke:#369', 'stroke-width:2px'] }],
        }
      : {}),
    ...(options.note
      ? {
          notes: [
            { id: 'note-0', target: uid, label: 'Remember the precondition', labelType: 'text' },
          ],
        }
      : {}),
  };
  if (options.json) {
    model.jsonNodes = [
      {
        id: jsonId,
        value: { '10': 'ten', '2': 'two', active: true, nested: { value: options.serial } },
        propertyOrder: { '': ['10', '2', 'active', 'nested'], '/nested': ['value'] },
        classes: [],
        styles: [],
      },
    ];
    model.relationships!.push(relationship('edge-1', vid, jsonId));
  }
  return makeCase(lines.join(options.crlf ? '\r\n' : '\n'), model);
};

export const validCases = fc
  .record({
    serial: fc.integer({ min: 0, max: 999999 }),
    direction: fc.constantFrom<Direction>('LR', 'RL', 'TB', 'TD', 'BT'),
    actorType: fc.constantFrom<ActorType>('normal', 'hollow', 'awesome', 'icon'),
    business: fc.boolean(),
    shape: fc.constantFrom<UseCaseShape>('ellipse', 'rect'),
    boundary: fc.boolean(),
    packageBoundary: fc.boolean(),
    styled: fc.boolean(),
    json: fc.boolean(),
    note: fc.boolean(),
    semantic: fc.constantFrom<RelationshipType>(
      'association',
      'include',
      'extend',
      'generalization'
    ),
    arrowType: fc.constantFrom<ArrowType>(0, 1, 2, 3, 4, 5, 6),
    length: fc.integer({ min: 1, max: 4 }),
    label: fc.constantFrom(
      'Review request',
      'Réviser le dossier',
      '審査する',
      'Launch 🚀',
      'Read "quoted" text',
      'Literal \\n text'
    ),
    markdown: fc.boolean(),
    crlf: fc.boolean(),
  })
  .map(generatedCase);
