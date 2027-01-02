import { makeCase } from './cases.js';
import { actor, useCase, relationship } from './model.js';

// Exact native source including frontmatter is retained for production browser validation.
export const nativeExamples = [
  {
    id: '01-basic-use-cases',
    source:
      '---\ndescription: >-\n  Two actors (Customer, Administrator) with three use cases, one of them\n  written with square-bracket node shorthand — the simplest baseline\n  use-case diagram.\n---\nusecase-beta\n    direction LR\n    actor Customer("Customer")\n    actor Admin("Administrator")\n    Browse("Browse catalog")\n    Checkout("Place order")\n    Manage[Manage catalog]\n    Customer --> Browse\n    Customer --> Checkout\n    Admin --> Manage\naccTitle: Basic use cases\naccDescr: Customer and Administrator use the catalogue\n',
    minNodes: 5,
    minEdges: 3,
    minLabels: 5,
    expectedLabels: [
      'Customer',
      'Administrator',
      'Browse catalog',
      'Place order',
      'Manage catalog',
    ],
  },
  {
    id: '02-system-boundaries',
    source:
      '---\ndescription: >-\n  Two system boundaries (a default-type "Storefront" and a "package"-type\n  "Admin Panel" with an aliased id) each containing their own use cases,\n  with actors and use cases connecting both within and across boundaries.\n---\nusecase-beta\n  direction LR\n  actor Customer("Customer")\n  actor Support("Support agent")\n  systemBoundary Storefront\n    Browse("Browse products")\n    Order("Place order")\n    Track("Track order")\n  end\n  systemBoundary admin["Admin Panel"]@{ type: package }\n    Process[Process orders]\n    Returns[Handle returns]\n  end\n  Customer --> Browse\n  Customer --> Order\n  Customer --> Track\n  Order --> Process\n  Support --> Process\n  Support --> Returns\naccTitle: System boundaries\naccDescr: Storefront and Admin Panel use cases\n',
    minNodes: 9,
    minEdges: 6,
    minLabels: 9,
    expectedLabels: [
      'Storefront',
      'Browse products',
      'Place order',
      'Track order',
      'Admin Panel',
      'Process orders',
      'Handle returns',
      'Customer',
      'Support agent',
    ],
  },
  {
    id: '06-uml-relationships',
    source:
      '---\ndescription: >-\n  The UML relationship set — generalization between two actors, an\n  `include` and an `extend` relationship between use cases, and a\n  generalization between two use cases.\n---\nusecase-beta\n    direction LR\n    actor Admin\n    actor Person\n    Checkout("Checkout")\n    Payment("Process payment")\n    Coupon("Apply coupon")\n    Admin --|> Person\n    Checkout ..> : include Payment\n    Coupon ..> : extend Checkout\n    Coupon --|> Checkout\naccTitle: UML relationships\naccDescr: Generalization include and extend relationships\n',
    minNodes: 5,
    minEdges: 4,
    minLabels: 7,
    expectedLabels: [
      'Admin',
      'Person',
      'Checkout',
      'Process payment',
      'Apply coupon',
      '«include»',
      '«extend»',
    ],
  },
] as const;

const grammarSource = (index: number): string => {
  const source = nativeExamples[index].source;
  return source.slice(source.indexOf('usecase-beta'));
};

export const nativeGrammarCases = [
  makeCase(grammarSource(0), {
    accTitle: 'Basic use cases',
    accDescription: 'Customer and Administrator use the catalogue',
    actors: [actor('Customer'), actor('Admin', 'Administrator')],
    useCases: [
      useCase('Browse', 'Browse catalog'),
      useCase('Checkout', 'Place order'),
      useCase('Manage', 'Manage catalog', { shape: 'rect' }),
    ],
    relationships: [
      relationship('edge-0', 'Customer', 'Browse'),
      relationship('edge-1', 'Customer', 'Checkout'),
      relationship('edge-2', 'Admin', 'Manage'),
    ],
  }),
  makeCase(grammarSource(1), {
    accTitle: 'System boundaries',
    accDescription: 'Storefront and Admin Panel use cases',
    actors: [actor('Customer'), actor('Support', 'Support agent')],
    useCases: [
      useCase('Browse', 'Browse products', { parentId: 'Storefront' }),
      useCase('Order', 'Place order', { parentId: 'Storefront' }),
      useCase('Track', 'Track order', { parentId: 'Storefront' }),
      useCase('Process', 'Process orders', { parentId: 'admin', shape: 'rect' }),
      useCase('Returns', 'Handle returns', { parentId: 'admin', shape: 'rect' }),
    ],
    systemBoundaries: [
      {
        id: 'Storefront',
        label: 'Storefront',
        labelType: 'text',
        type: 'rect',
        members: ['Browse', 'Order', 'Track'],
        classes: [],
        styles: [],
      },
      {
        id: 'admin',
        label: 'Admin Panel',
        labelType: 'text',
        type: 'package',
        members: ['Process', 'Returns'],
        classes: [],
        styles: [],
      },
    ],
    relationships: [
      relationship('edge-0', 'Customer', 'Browse'),
      relationship('edge-1', 'Customer', 'Order'),
      relationship('edge-2', 'Customer', 'Track'),
      relationship('edge-3', 'Order', 'Process'),
      relationship('edge-4', 'Support', 'Process'),
      relationship('edge-5', 'Support', 'Returns'),
    ],
  }),
  makeCase(grammarSource(2), {
    accTitle: 'UML relationships',
    accDescription: 'Generalization include and extend relationships',
    actors: [actor('Admin'), actor('Person')],
    useCases: [
      useCase('Checkout'),
      useCase('Payment', 'Process payment'),
      useCase('Coupon', 'Apply coupon'),
    ],
    relationships: [
      relationship('edge-0', 'Admin', 'Person', { type: 'generalization' }),
      relationship('edge-1', 'Checkout', 'Payment', {
        type: 'include',
        label: 'include',
        labelType: 'text',
      }),
      relationship('edge-2', 'Coupon', 'Checkout', {
        type: 'extend',
        label: 'extend',
        labelType: 'text',
      }),
      relationship('edge-3', 'Coupon', 'Checkout', { type: 'generalization' }),
    ],
  }),
];
