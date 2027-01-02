import { select } from 'd3';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { Diagram } from '../../Diagram.js';
import type { SVG } from '../../diagram-api/types.js';
import type { NonClusterNode } from '../../rendering-util/types.js';
import type {
  UsecaseLayoutCluster,
  UsecaseLayoutData,
  UsecaseLayoutEdge,
  UsecaseLayoutNode,
} from './usecaseTypes.js';
import { createUsecaseDb } from './usecaseDb.js';
import { createUsecaseParser } from './parser/usecase.chevrotain.js';

const db = createUsecaseDb();
import {
  annotateUsecaseElements,
  solidifyUsecaseLabelBodies,
  padUsecaseHtmlLabelViewports,
  getUsecaseBoundaryAccessibleName,
  getUsecaseEdgeAccessibleName,
  getUsecaseNodeAccessibleName,
  prepareUsecaseLayoutData,
  renderer,
  USECASE_MARKERS,
  usecaseDomId,
} from './usecaseRenderer.js';

const renderCallStyles: (string | null)[] = [];

vi.mock('../../rendering-util/render.js', () => ({
  getRegisteredLayoutAlgorithm: () => 'dagre',
  render: (_data: UsecaseLayoutData, svg: SVG) => {
    // Labels are measured inside `render`, so record the fonts that were in force at that moment.
    renderCallStyles.push(svg.node()?.getAttribute('style') ?? null);
    return Promise.resolve();
  },
}));

const node = (overrides: Partial<UsecaseLayoutNode>): UsecaseLayoutNode =>
  ({
    id: 'Element',
    label: 'Element label',
    labelType: 'text',
    shape: 'usecaseEllipse',
    isGroup: false,
    ...overrides,
  }) as UsecaseLayoutNode;

const edge = (overrides: Partial<UsecaseLayoutEdge> = {}): UsecaseLayoutEdge =>
  ({
    id: 'edge-0',
    start: 'A',
    end: 'B',
    source: 'A',
    target: 'B',
    sourceLabel: 'Alpha',
    targetLabel: 'Beta',
    type: 'edge',
    relationshipType: 'association',
    pattern: 'solid',
    arrowTypeStart: 'none',
    arrowTypeEnd: 'point',
    internal: false,
    style: [],
    cssCompiledStyles: [],
    minlen: 1,
    ...overrides,
  }) as UsecaseLayoutEdge;

describe('usecase renderer integration', () => {
  it('requests every relationship marker and assigns sanitized pre-render node identities', () => {
    const data = {
      nodes: [node({ id: 'User' }), node({ id: 'quoted label/id' })],
      edges: [],
      markers: [],
      diagramId: '',
      nodeSpacing: 73,
      rankSpacing: 91,
      diagramPadding: 27,
      useMaxWidth: false,
    } as unknown as UsecaseLayoutData;

    prepareUsecaseLayoutData(data, 'diagram:id 1');

    expect(data.markers).toEqual(USECASE_MARKERS);
    expect(data.nodes.map(({ domId }) => domId)).toEqual([
      'usecase-User',
      'usecase-quoted_label_id',
    ]);
    expect(data).toMatchObject({
      nodeSpacing: 73,
      rankSpacing: 91,
      diagramPadding: 27,
      useMaxWidth: false,
    });
    expect(usecaseDomId('<diagram>', '<model>')).toBe('usecase-diagram-model');
  });

  it('keeps valid underscore identifiers distinct through rendering and annotation', async () => {
    const db = createUsecaseDb();
    await createUsecaseParser(db).parse(`usecase-beta
actor _Actor("Leading actor")
actor Actor("Plain actor")
actor Actor_("Trailing actor")
_Actor _relation@--> Actor
Actor relation@--> Actor_
Actor_ relation_@--> _Actor`);
    const data = prepareUsecaseLayoutData(db.getData(), 'identity');
    expect(data.nodes.map(({ id, domId }) => [id, domId])).toEqual([
      ['_Actor', 'usecase-_Actor'],
      ['Actor', 'usecase-Actor'],
      ['Actor_', 'usecase-Actor_'],
    ]);
    expect(data.edges.map(({ id }) => usecaseDomId(data.diagramId, id))).toEqual([
      'usecase-identity-_relation',
      'usecase-identity-relation',
      'usecase-identity-relation_',
    ]);

    const root = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const svg = select(root) as unknown as SVG;
    for (const node of data.nodes) {
      svg
        .append('g')
        .attr('id', node.domId ?? '')
        .append('text')
        .text(node.label ?? '');
    }
    annotateUsecaseElements(svg, data, {
      nodes: new Map([
        ['_Actor', 'actor Leading actor'],
        ['Actor', 'actor Plain actor'],
        ['Actor_', 'actor Trailing actor'],
      ]),
      edges: new Map(),
    });
    expect(
      [...root.querySelectorAll('[data-node-id]')].map((element) => [
        element.getAttribute('data-node-id'),
        element.getAttribute('aria-label'),
      ])
    ).toEqual([
      ['_Actor', 'actor Leading actor'],
      ['Actor', 'actor Plain actor'],
      ['Actor_', 'actor Trailing actor'],
    ]);
  });

  it('renders plain labels as literal text while preserving measured Markdown stereotypes', () => {
    const data = {
      nodes: [
        node({ id: 'Hostile', label: '<img src=x>& **literal**', labelType: 'text' }),
        node({
          id: 'PlainStereotype',
          label: '**literal with stereotype**',
          labelType: 'text',
          shape: 'usecaseEllipse',
          stereotype: 'Primary *actor*',
        }),
        node({
          id: 'Markdown',
          label: '**formatted**',
          labelType: 'markdown',
          shape: 'usecaseEllipse',
          stereotype: 'Main',
        }),
        node({
          id: 'ActorStereotype',
          shape: 'usecaseActor',
          stereotype: '<img src=x>',
        }),
      ],
      edges: [edge({ label: '<b>edge</b> **literal**', labelType: 'text' })],
      markers: [],
      diagramId: '',
    } as unknown as UsecaseLayoutData;

    prepareUsecaseLayoutData(data, 'diagram');

    expect(data.nodes[0].label).toBe('&lt;img src=x&gt;&amp; **literal**');
    expect(data.nodes[1]).toMatchObject({
      label: '«Primary \\*actor\\*»<br/>\\*\\*literal with stereotype\\*\\*',
      labelType: 'markdown',
    });
    expect(data.nodes[2].label).toBe('«Main»<br/>**formatted**');
    expect(data.edges[0].label).toBe('&lt;b&gt;edge&lt;/b&gt; **literal**');
    expect(data.nodes[3].stereotype).toBe('&lt;img src=x&gt;');
  });

  it.each([
    [
      'normal actor',
      node({ shape: 'usecaseActor', actorType: 'normal', label: 'Customer' }),
      'actor Customer',
    ],
    [
      'hollow actor',
      node({ shape: 'usecaseActorHollow', actorType: 'hollow', label: 'Customer' }),
      'hollow actor Customer',
    ],
    [
      'awesome actor',
      node({ shape: 'usecaseActorAwesome', actorType: 'awesome', label: 'Customer' }),
      'awesome actor Customer',
    ],
    [
      'icon actor',
      node({ shape: 'usecaseActorIcon', actorType: 'icon', label: 'Robot' }),
      'icon actor Robot',
    ],
    [
      'business actor stereotype',
      node({
        shape: 'usecaseActorHollow',
        actorType: 'hollow',
        business: true,
        stereotype: 'External',
        label: 'Customer',
      }),
      'business hollow actor Customer, stereotype External',
    ],
    [
      'business use case stereotype',
      node({ shape: 'usecaseBusiness', business: true, stereotype: 'Main', label: 'Checkout' }),
      'business use case Checkout, stereotype Main',
    ],
  ])('builds the %s semantic name from typed fields', (_name, layoutNode, expected) => {
    expect(getUsecaseNodeAccessibleName(layoutNode)).toBe(expected);
  });

  it('names boundaries, notes, and JSON rows in their semantic order', () => {
    const boundary = {
      id: 'Auth',
      label: 'Authentication',
      labelType: 'text',
      shape: 'usecaseSystemBoundary',
      isGroup: true,
      boundaryType: 'package',
    } as UsecaseLayoutCluster;
    const note = node({
      id: 'note-0',
      shape: 'note',
      noteTarget: 'Login',
      noteTargetLabel: 'Sign in',
      label: 'Requires a session',
    });
    const json = node({
      id: 'Payload',
      shape: 'usecaseJsonTable',
      label: 'Payload',
      jsonRows: [
        { key: 'fruit', accessibleKey: 'fruit', value: 'Apple' },
        { key: '', accessibleKey: 'colors', value: 'Green' },
      ],
    });

    expect(getUsecaseBoundaryAccessibleName(boundary)).toBe(
      'package system boundary Authentication'
    );
    expect(getUsecaseNodeAccessibleName(note)).toBe('Note for Sign in: Requires a session');
    expect(getUsecaseNodeAccessibleName(json)).toBe('Payload: fruit: Apple; colors: Green');
  });

  it('names semantic and labelled association relationships without inspecting label substrings', () => {
    expect(
      getUsecaseEdgeAccessibleName(
        edge({
          relationshipType: 'include',
          label: '«include»',
          sourceLabel: 'Checkout',
          targetLabel: 'Payment',
        })
      )
    ).toBe('include from Checkout to Payment');
    expect(
      getUsecaseEdgeAccessibleName(
        edge({
          relationshipType: 'extend',
          label: '«extend»',
          sourceLabel: 'Apply coupon',
          targetLabel: 'Checkout',
        })
      )
    ).toBe('extend from Apply coupon to Checkout');
    expect(
      getUsecaseEdgeAccessibleName(
        edge({ relationshipType: 'association', label: 'includes reporting' })
      )
    ).toBe('association includes reporting from Alpha to Beta');
    expect(getUsecaseEdgeAccessibleName(edge({ relationshipType: 'note', internal: true }))).toBe(
      ''
    );
  });
});

describe('usecase font custom properties', () => {
  const originalGetBBox = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');

  beforeAll(() => {
    Object.defineProperty(SVGElement.prototype, 'getBBox', {
      configurable: true,
      value: () => ({ x: 0, y: 0, width: 120, height: 60 }),
    });
  });

  afterAll(() => {
    if (originalGetBBox) {
      Object.defineProperty(SVGElement.prototype, 'getBBox', originalGetBBox);
    } else {
      // @ts-expect-error -- jsdom does not implement getBBox, so remove the stand-in again.
      delete SVGElement.prototype.getBBox;
    }
  });

  it('keeps the label fonts identical between measurement and the final paint', async () => {
    renderCallStyles.length = 0;
    db.clear();
    document.body.innerHTML = '<svg id="usecase-font-vars"></svg>';

    await renderer.draw('usecase-beta', 'usecase-font-vars', '1.0.0', {
      db,
    } as unknown as Diagram);

    const svgElement = document.getElementById('usecase-font-vars') as unknown as SVGSVGElement;
    const expectedFonts = {
      '--mermaid-usecase-actor-font-size': '14px',
      '--mermaid-usecase-actor-font-family': '"Open Sans", sans-serif',
      '--mermaid-usecase-actor-font-weight': 'normal',
      '--mermaid-usecase-font-size': '12px',
      '--mermaid-usecase-font-family': '"Open Sans", sans-serif',
      '--mermaid-usecase-font-weight': 'normal',
    };

    // The labels are sized while `render` runs...
    expect(renderCallStyles).toHaveLength(1);
    for (const [property, value] of Object.entries(expectedFonts)) {
      expect(renderCallStyles[0]).toContain(`${property}: ${value}`);
    }

    // ...and `setupViewPortForSVG` must not drop the same fonts before the diagram is painted,
    // otherwise every label falls back to a different typeface and overflows its foreignObject.
    for (const [property, value] of Object.entries(expectedFonts)) {
      expect(svgElement.style.getPropertyValue(property)).toBe(value);
    }
  });
});

describe('actual rendered usecase ownership', () => {
  it('binds nodes, every visible label and native edge paths to semantic owners', () => {
    document.body.innerHTML = `<svg id="ownership">
      <g id="usecase-Actor" class="node"><path d="M0,0L0,20"/>
        <g class="label"><foreignObject><div xmlns="http://www.w3.org/1999/xhtml"><span class="nodeLabel"><p>Actor</p></span></div></foreignObject></g>
      </g>
      <g id="usecase-Case" class="node"><ellipse/><text>Case</text></g>
      <path data-et="edge" data-id="relation" d="M12,0L40,0" marker-end="url(#point)"/>
      <g class="edgeLabel"><g class="label" data-id="relation"><rect/><text>includes</text></g></g>
      <g class="edgeLabel"><g class="label" data-id="note-link"><foreignObject><div xmlns="http://www.w3.org/1999/xhtml"><span class="edgeLabel"><p>note label</p></span></div></foreignObject></g></g>
      <path data-et="edge" data-id="note-link" d="M20,0L40,0"/>
    </svg>`;
    const svg = select<SVGSVGElement, unknown>('#ownership') as unknown as SVG;
    const data: UsecaseLayoutData = {
      ...createUsecaseDb().getData(),
      diagramId: 'ownership',
      nodes: [
        node({ id: 'Actor', domId: 'usecase-Actor', shape: 'usecaseActor' }),
        node({ id: 'Case', domId: 'usecase-Case' }),
      ],
      edges: [
        edge({ id: 'relation', source: 'Actor', target: 'Case' }),
        edge({
          id: 'note-link',
          source: 'Actor',
          target: 'Case',
          internal: true,
          relationshipType: 'note',
        }),
      ],
    };
    annotateUsecaseElements(svg, data, {
      nodes: new Map([
        ['Actor', 'actor Actor'],
        ['Case', 'use case Case'],
      ]),
      edges: new Map([['relation', 'association from Actor to Case']]),
    });
    const actor = document.getElementById('usecase-Actor')!;
    const path = document.getElementById('usecase-ownership-relation')!;
    expect(actor.getAttribute('data-node-id')).toBe('Actor');
    expect(actor.getAttribute('data-geometry')).toBe('composite');
    expect(actor.getAttribute('aria-label')).toBe('actor Actor');
    const label = actor.querySelector('[data-audit-html-label]')!;
    expect(label.textContent).toBe('Actor');
    expect(label.getAttribute('data-label-placement')).toBe('external');
    expect(path.getAttribute('data-source')).toBe('Actor');
    expect(path.getAttribute('data-target')).toBe('Case');
    expect(path.getAttribute('d')).toBe('M12,0L40,0');
    expect(path.getAttribute('marker-end')).toBe('url(#point)');
    const edgeLabel = document.querySelector('g.label[data-id="relation"] text')!;
    expect(edgeLabel.getAttribute('data-label-owner')).toBe('edge');
    expect(edgeLabel.getAttribute('data-label-owner-id')).toBe(path.id);
    expect(edgeLabel.closest('[data-label-container]')?.getAttribute('data-label-container')).toBe(
      'usecase-ownership-relation-label'
    );
    const noteLabel = document.querySelector(
      'g.label[data-id="note-link"] [data-audit-html-label]'
    )!;
    expect(noteLabel.getAttribute('data-label-owner-id')).toBe('usecase-ownership-note-link');
    expect(
      document.getElementById('usecase-ownership-note-link')?.getAttribute('aria-hidden')
    ).toBe('true');
  });

  it('retains actual node ancestry and the rendered transform when adopting boundary members', () => {
    document.body.innerHTML = `<svg id="boundary-ownership"><g class="clusters"><g id="usecase-System"><rect/><text>System</text></g></g><g class="nodes"><g id="usecase-Member" transform="translate(30,50)"><ellipse/><text>Member</text></g></g></svg>`;
    const boundary = document.getElementById('usecase-System')!;
    const member = document.getElementById('usecase-Member')!;
    const local = { a: 1, b: 0, c: 0, d: 1, e: 30, f: 50 };
    Object.defineProperty(member, 'getScreenCTM', { value: () => local });
    Object.defineProperty(boundary, 'getScreenCTM', {
      value: () => ({ inverse: () => ({ multiply: (matrix: unknown) => matrix }) }),
    });
    const data: UsecaseLayoutData = {
      ...createUsecaseDb().getData(),
      diagramId: 'boundary-ownership',
      nodes: [
        {
          id: 'System',
          domId: 'usecase-System',
          label: 'System',
          labelType: 'text',
          shape: 'usecaseSystemBoundary',
          isGroup: true,
          boundaryType: 'rect',
        },
        node({ id: 'Member', domId: 'usecase-Member', parentId: 'System' }),
      ],
      edges: [],
    };
    annotateUsecaseElements(
      select<SVGSVGElement, unknown>('#boundary-ownership') as unknown as SVG,
      data,
      { nodes: new Map(), edges: new Map() }
    );
    expect(member.parentElement).toBe(boundary);
    expect(member.getAttribute('transform')).toBe('matrix(1,0,0,1,30,50)');
    expect(boundary.getAttribute('data-node-id')).toBe('System');
    expect(boundary.getAttribute('role')).toBe('group');
    expect(boundary.getAttribute('data-geometry')).toBe('composite');
    expect(member.textContent).toBe('Member');
  });
});

describe('hand-drawn usecase label backgrounds', () => {
  it.each(['rect', 'squareRect'] as const)(
    'preserves the semantic label body and Rough outline after native shape normalization to %s',
    (nativeShape) => {
      document.body.innerHTML = `<svg id="rough-bodies"><g id="usecase-Box"><g class="label-container"><path id="hatch" d="M-50,-20L50,20" style="fill:none;stroke:rgb(220,220,220)"/><path id="outline" d="M-50,-20L50,-20L50,20L-50,20Z" fill="none" stroke="currentColor" stroke-dasharray="0 0"/></g><text>Box</text></g></svg>`;
      const outline = document.getElementById('outline')!;
      const box = node({
        id: 'Box',
        domId: 'usecase-Box',
        shape: 'rect',
        look: 'handDrawn',
        width: 100,
        height: 40,
      });
      const data: UsecaseLayoutData = {
        ...createUsecaseDb().getData(),
        nodes: [box],
      };
      prepareUsecaseLayoutData(data, 'rough-bodies');
      // insertNode normalizes rect to squareRect through its broader native node contract.
      const renderedNode: NonClusterNode = box;
      renderedNode.shape = nativeShape;
      solidifyUsecaseLabelBodies(
        select<SVGSVGElement, unknown>('#rough-bodies') as unknown as SVG,
        data
      );
      const body = document.querySelector('#usecase-Box .label-container > rect')!;
      expect(body).not.toBeNull();
      expect(body.getAttribute('x')).toBe('-50');
      expect(body.getAttribute('y')).toBe('-20');
      expect(body.getAttribute('width')).toBe('100');
      expect(body.getAttribute('height')).toBe('40');
      expect(body.getAttribute('fill')).toBe('rgb(220,220,220)');
      expect(document.getElementById('hatch')).toBeNull();
      expect(document.getElementById('outline')).toBe(outline);
      expect(outline.getAttribute('d')).toBe('M-50,-20L50,-20L50,20L-50,20Z');
      expect(outline.getAttribute('stroke-dasharray')).toBeNull();
      expect(document.querySelector('#usecase-Box text')?.textContent).toBe('Box');
    }
  );
});

describe('explicit transparent usecase label bodies', () => {
  it('preserves a single outline without adding a painted body', () => {
    document.body.innerHTML = `<svg id="transparent-body"><g id="usecase-Box"><g class="label-container"><path id="transparent-outline" d="M-50,-20L50,-20L50,20L-50,20Z" style="fill:none;stroke:rgb(220,220,220)"/></g><text>Box</text></g></svg>`;
    const original = document.querySelector('#usecase-Box')!.innerHTML;
    solidifyUsecaseLabelBodies(
      select<SVGSVGElement, unknown>('#transparent-body') as unknown as SVG,
      {
        ...createUsecaseDb().getData(),
        nodes: [
          node({
            id: 'Box',
            domId: 'usecase-Box',
            shape: 'rect',
            look: 'handDrawn',
            width: 100,
            height: 40,
          }),
        ],
      }
    );
    expect(document.querySelector('#usecase-Box')!.innerHTML).toBe(original);
  });
});

describe('fractional HTML label viewports', () => {
  it('retains the text origin while adding a real clipping margin exactly once', () => {
    document.body.innerHTML = `<svg id="html-margin"><foreignObject x="2" y="3" width="42.5" height="15"><div xmlns="http://www.w3.org/1999/xhtml" class="labelBkg"><span class="edgeLabel">include</span></div></foreignObject></svg>`;
    const svg = select<SVGSVGElement, unknown>('#html-margin') as unknown as SVG;
    const original = document.querySelector('.labelBkg')!;
    padUsecaseHtmlLabelViewports(svg);
    padUsecaseHtmlLabelViewports(svg);
    const foreign = document.querySelector('foreignObject')!;
    expect(foreign.getAttribute('x')).toBe('1');
    expect(foreign.getAttribute('y')).toBe('2');
    expect(foreign.getAttribute('width')).toBe('44.5');
    expect(foreign.getAttribute('height')).toBe('17');
    expect(foreign.firstElementChild?.firstElementChild).toBe(original);
    expect((foreign.firstElementChild as HTMLElement).style.padding).toBe('1px');
    expect((foreign.firstElementChild as HTMLElement).style.width).toBe('42.5px');
    expect((original as HTMLElement).style.display).toBe('block');
    expect(original.querySelector<HTMLElement>('.edgeLabel')!.style.display).toBe('block');
    expect(foreign.textContent).toBe('include');
  });
});
