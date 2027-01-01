import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Diagram } from '../../Diagram.js';
import { addDiagrams } from '../../diagram-api/diagram-orchestration.js';
import { getConfig } from '../../config.js';
import type { MermaidConfig } from '../../config.type.js';
import mermaid from '../../mermaid.js';
import type { CarepathDb } from './carepathDb.js';
import { diagram as definition } from './carepathDiagram.js';

const originalGetBBox = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');
const originalGetComputedTextLength = Object.getOwnPropertyDescriptor(
  SVGElement.prototype,
  'getComputedTextLength'
);
const glyphWidth = 8;
const lineHeight = 16;
const numberAttribute = (element: Element, name: string, fallback = 0): number =>
  Number.parseFloat(element.getAttribute(name) ?? String(fallback));

function union(boxes: DOMRect[]): DOMRect {
  if (boxes.length === 0) {
    return new DOMRect(0, 0, 0, 0);
  }
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.right));
  const bottom = Math.max(...boxes.map((box) => box.bottom));
  return new DOMRect(x, y, right - x, bottom - y);
}

function translateBounds(element: Element, box: DOMRect): DOMRect {
  const translations = [
    ...(element.getAttribute('transform') ?? '').matchAll(/translate\(([^)]+)\)/g),
  ];
  let x = box.x;
  let y = box.y;
  for (const match of translations) {
    const [dx, dy = 0] = match[1].split(/[ ,]+/).map(Number);
    x += dx;
    y += dy;
  }
  return new DOMRect(x, y, box.width, box.height);
}

function textBounds(element: Element, x: number, y: number): DOMRect {
  const lines = (element.textContent ?? '').split('\n');
  const width = Math.max(...lines.map((line) => [...line].length * glyphWidth));
  const anchor =
    element.getAttribute('text-anchor') ?? element.parentElement?.getAttribute('text-anchor');
  const left = anchor === 'middle' ? x - width / 2 : anchor === 'end' ? x - width : x;
  return new DOMRect(left, y - lineHeight * 0.8, width, lineHeight * lines.length);
}

/**
 * Deterministic jsdom geometry for renderer logic. This approximates path bounds using their
 * coordinate/control-point ranges and supports translations only. It is not browser geometry,
 * typography, edge anchoring, overlap, contrast, or accessibility qualification.
 */
function unitBounds(element: Element): DOMRect {
  const tag = element.tagName.toLowerCase();
  if (['defs', 'style', 'title', 'desc', 'marker'].includes(tag)) {
    return new DOMRect(0, 0, 0, 0);
  }
  if (tag === 'rect') {
    return new DOMRect(
      numberAttribute(element, 'x'),
      numberAttribute(element, 'y'),
      numberAttribute(element, 'width'),
      numberAttribute(element, 'height')
    );
  }
  if (tag === 'text') {
    const spans = [...element.children].filter((child) => child.tagName.toLowerCase() === 'tspan');
    let y = numberAttribute(element, 'y');
    if (spans.length > 0) {
      return union(
        spans.map((span) => {
          const dy = span.getAttribute('dy') ?? '0';
          y =
            numberAttribute(span, 'y', y) +
            Number.parseFloat(dy) * (dy.endsWith('em') ? lineHeight : 1);
          return textBounds(span, numberAttribute(span, 'x', numberAttribute(element, 'x')), y);
        })
      );
    }
    return textBounds(element, numberAttribute(element, 'x'), y);
  }
  if (tag === 'tspan') {
    return textBounds(element, numberAttribute(element, 'x'), numberAttribute(element, 'y'));
  }
  if (tag === 'path' || tag === 'polygon' || tag === 'polyline') {
    const values = (element.getAttribute(tag === 'path' ? 'd' : 'points') ?? '').match(
      /[+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?/gi
    );
    if (!values || values.length < 2) {
      return new DOMRect(0, 0, 0, 0);
    }
    const xs = values.filter((_, index) => index % 2 === 0).map(Number);
    const ys = values.filter((_, index) => index % 2 === 1).map(Number);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    return new DOMRect(x, y, Math.max(...xs) - x, Math.max(...ys) - y);
  }
  return union(
    [...element.children]
      .filter((child) => !['defs', 'style', 'title', 'desc'].includes(child.tagName.toLowerCase()))
      .map((child) => translateBounds(child, unitBounds(child)))
  );
}

beforeAll(() => {
  Object.defineProperty(SVGElement.prototype, 'getBBox', {
    configurable: true,
    value(this: SVGElement) {
      return unitBounds(this);
    },
  });
  Object.defineProperty(SVGElement.prototype, 'getComputedTextLength', {
    configurable: true,
    value(this: SVGElement) {
      return [...(this.textContent ?? '')].length * glyphWidth;
    },
  });
});

afterAll(() => {
  for (const [name, descriptor] of [
    ['getBBox', originalGetBBox],
    ['getComputedTextLength', originalGetComputedTextLength],
  ] as const) {
    if (descriptor) {
      Object.defineProperty(SVGElement.prototype, name, descriptor);
    } else {
      Reflect.deleteProperty(SVGElement.prototype, name);
    }
  }
});

const example = `carepath-beta
title: "Supplied graph"
accTitle: "Accessible graph"
accDescr: "A supplied transition between two steps."
step alpha "Alpha 😀"
step beta "Beta"
alpha --> beta "Next"
`;

function parseSvg(markup: string): SVGSVGElement {
  const document = new DOMParser().parseFromString(markup, 'image/svg+xml');
  const error = document.querySelector('parsererror');
  const column = Number(error?.textContent?.match(/\d+:(\d+):/)?.[1] ?? 0);
  expect(error, markup.slice(Math.max(0, column - 100), column + 100)).toBeNull();
  expect(document.documentElement.tagName.toLowerCase()).toBe('svg');
  return document.documentElement as unknown as SVGSVGElement;
}

function finiteViewport(svg: SVGSVGElement): number[] {
  const viewBox = (svg.getAttribute('viewBox') ?? '').trim().split(/[ ,]+/).map(Number);
  expect(viewBox).toHaveLength(4);
  expect(viewBox.every(Number.isFinite)).toBe(true);
  expect(viewBox[2]).toBeGreaterThan(0);
  expect(viewBox[3]).toBeGreaterThan(0);
  return viewBox;
}

function nodeIds(svg: SVGSVGElement): (string | null)[] {
  return [...svg.querySelectorAll('.node')].map((node) => node.getAttribute('data-node-id'));
}

function edgePaths(svg: SVGSVGElement): SVGPathElement[] {
  return [...svg.querySelectorAll<SVGPathElement>('path.edge[data-source][data-target]')];
}

function referencedName(svg: SVGSVGElement, element: Element): string {
  const ids = element.getAttribute('aria-labelledby')?.trim().split(/\s+/) ?? [];
  expect(ids.length).toBeGreaterThan(0);
  return ids
    .map((id) => {
      const label = svg.querySelector(`[id="${id}"]`);
      expect(label).not.toBeNull();
      return label!.textContent;
    })
    .join(' ');
}

async function drawInto(
  id: string,
  source: string
): Promise<{ svg: SVGSVGElement; parsed: Diagram }> {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = id;
  svg.append(document.createElementNS('http://www.w3.org/2000/svg', 'g'));
  document.body.append(svg);
  const parsed = await Diagram.fromText(source);
  await parsed.render(id, '0.0.0');
  return { svg, parsed };
}

type XmlTextField = 'node' | 'edge' | 'title' | 'accTitle' | 'accDescr';

function sourceWithText(field: XmlTextField, value: string): string {
  return [
    'carepath-beta',
    ...(['title', 'accTitle', 'accDescr'].includes(field)
      ? [`${field}: ${JSON.stringify(value)}`]
      : []),
    `step alpha ${JSON.stringify(field === 'node' ? value : 'Alpha')}`,
    `alpha --> alpha ${JSON.stringify(field === 'edge' ? value : 'Next')}`,
  ].join('\n');
}

async function captureError(operation: () => Promise<unknown>): Promise<unknown> {
  try {
    await operation();
    return undefined;
  } catch (error) {
    return error;
  }
}

describe('Carepath renderer integration with deterministic jsdom measurements', () => {
  beforeEach(() => {
    document.body.replaceChildren();
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
    addDiagrams();
  });

  afterEach(() => {
    document.body.replaceChildren();
    mermaid.initialize({ startOnLoad: false });
  });

  it.each(['default', 'dark', 'forest', 'neutral'] as const)(
    'exports the actual configured SVG background for the %s theme',
    async (theme) => {
      mermaid.initialize({ startOnLoad: false, theme });
      const expected = document.createElement('span');
      expected.style.backgroundColor = String(getConfig().themeVariables?.background);
      expect(expected.style.backgroundColor).not.toBe('');
      const svg = parseSvg((await mermaid.render(`carepath-background-${theme}`, example)).svg);
      expect(svg.style.backgroundColor).toBe(expected.style.backgroundColor);
      expect(svg.querySelectorAll('text')).toHaveLength(4);
      expect(svg.querySelectorAll('.node rect')).toHaveLength(2);
      expect(svg.querySelectorAll('[data-label-container] > rect.carepath-box')).toHaveLength(2);
      expect(nodeIds(svg)).toEqual(['alpha', 'beta']);
      expect(edgePaths(svg)).toHaveLength(1);
    }
  );

  it('uses a caller-supplied background on the SVG itself', async () => {
    const background = 'rgb(17, 34, 51)';
    mermaid.initialize({ startOnLoad: false, theme: 'dark', themeVariables: { background } });
    const svg = parseSvg((await mermaid.render('carepath-custom-background', example)).svg);
    expect(svg.style.backgroundColor).toBe(background);
    expect(svg.querySelectorAll('.node rect')).toHaveLength(2);
    expect(svg.querySelectorAll('[data-label-container] > rect.carepath-box')).toHaveLength(2);
    expect(svg.querySelectorAll('text')).toHaveLength(4);
  });

  it.each(
    (['classic', 'handDrawn'] as const).flatMap((look) =>
      (['strict', 'loose'] as const).map((securityLevel) => ({ look, securityLevel }))
    )
  )(
    'binds exported edge and title text to genuine owners in $look/$securityLevel',
    async ({ look, securityLevel }) => {
      mermaid.initialize({ startOnLoad: false, look, securityLevel });
      const id = `carepath-owned-labels-${look}-${securityLevel}`;
      const source = `carepath-beta
title: "Owned text"
step alpha "Alpha"
step beta "Beta"
alpha --> beta "Parallel"
alpha --> beta "Parallel"
alpha --> alpha "Loop"`;
      const svg = parseSvg((await mermaid.render(id, source)).svg);
      const edges = edgePaths(svg);
      const edgeLabels = [...svg.querySelectorAll('text.carepath-edge-label')];
      const title = svg.querySelector('text.carepath-title')!;
      expect(svg.querySelectorAll('.node')).toHaveLength(2);
      expect(svg.querySelectorAll('.carepath-node-shape')).toHaveLength(2);
      expect(edges).toHaveLength(3);
      expect(edgeLabels.map((label) => label.textContent)).toEqual([
        'Parallel',
        'Parallel',
        'Loop',
      ]);
      expect(svg.querySelectorAll('text')).toHaveLength(6);
      for (const [index, label] of edgeLabels.entries()) {
        expect(label.closest('.node')).toBeNull();
        expect(label.getAttribute('data-label-owner')).toBe('edge');
        expect(label.getAttribute('data-label-owner-id')).toBe(edges[index].id);
        expect(
          svg.querySelectorAll(`[id="${label.getAttribute('data-label-owner-id')}"]`)
        ).toHaveLength(1);
        expect(edges[index].getAttribute('d')).toBeTruthy();
        expect(label.closest('[data-label-container]')?.getAttribute('data-label-container')).toBe(
          edges[index].id
        );
        expect(
          label.closest('[data-label-container]')?.querySelector('rect.carepath-box')
        ).not.toBeNull();
      }
      expect(title).not.toBeNull();
      expect(title.closest('.node')).toBeNull();
      expect(title.textContent).toBe('Owned text');
      expect(title.getAttribute('data-label-owner')).toBe('title');
      expect(title.getAttribute('data-label-owner-id')).toBe(svg.id);
      expect(title.closest('[data-label-container]')?.getAttribute('data-label-container')).toBe(
        `${svg.id}-title`
      );
      expect(
        title.closest('[data-label-container]')?.querySelector('rect.carepath-box')
      ).not.toBeNull();
      expect(svg.id).toBe(id);
      for (const label of svg.querySelectorAll('.node text')) {
        expect(label.getAttribute('data-label-owner')).toBeNull();
        expect(label.getAttribute('data-label-owner-id')).toBeNull();
      }
    }
  );

  it.each(
    (['classic', 'handDrawn'] as const).flatMap((look) =>
      (['default', 'dark', 'forest', 'neutral'] as const).map((theme) => ({ look, theme }))
    )
  )(
    'renders native $look/$theme SVG with semantic identities and accessibility metadata',
    async ({ look, theme }) => {
      mermaid.initialize({ startOnLoad: false, look, theme, securityLevel: 'strict' });
      const id = `carepath-${look}-${theme}`;
      const result = await mermaid.render(id, example);
      expect(result.diagramType).toBe('carepath');
      const svg = parseSvg(result.svg);
      expect(nodeIds(svg)).toEqual(['alpha', 'beta']);
      const edges = edgePaths(svg);
      expect(edges).toHaveLength(1);
      expect(edges[0].getAttribute('data-source')).toBe('alpha');
      expect(edges[0].getAttribute('data-target')).toBe('beta');
      expect([...svg.querySelectorAll('.node')].map((node) => referencedName(svg, node))).toEqual([
        'Alpha 😀',
        'Beta',
      ]);
      expect(referencedName(svg, edges[0])).toBe('Next');
      expect(edges[0].getAttribute('d')).toBeTruthy();
      expect(result.svg).not.toMatch(/\b(?:NaN|Infinity)\b/);
      expect(svg.getAttribute('role')).toBe('graphics-document document');
      const titleId = svg.getAttribute('aria-labelledby');
      const descriptionId = svg.getAttribute('aria-describedby');
      expect(titleId).toBeTruthy();
      expect(descriptionId).toBeTruthy();
      expect(svg.querySelector(`[id="${titleId}"]`)?.textContent).toBe('Accessible graph');
      expect(svg.querySelector(`[id="${descriptionId}"]`)?.textContent).toBe(
        'A supplied transition between two steps.'
      );
      const style = svg.querySelector('style')?.textContent ?? '';
      expect(style).toContain(`#${id}`);
      expect(
        svg.querySelectorAll(look === 'classic' ? '.node rect' : '.node path').length
      ).toBeGreaterThanOrEqual(2);
      finiteViewport(svg);
    }
  );

  it.each(['strict', 'loose'] as const)(
    'keeps supplied markup as literal SVG text under %s security',
    async (securityLevel) => {
      const nodeLabel = '<b>Alpha</b> & β "quoted"';
      const edgeLabel = '<i>Next</i> & **literal**';
      const source = `carepath-beta\nstep alpha ${JSON.stringify(nodeLabel)}\nstep beta "Beta"\nalpha --> beta ${JSON.stringify(edgeLabel)}`;
      mermaid.initialize({ startOnLoad: false, securityLevel });
      const svg = parseSvg((await mermaid.render(`carepath-literal-${securityLevel}`, source)).svg);
      expect(svg.querySelector('[data-node-id="alpha"] text')?.textContent).toBe(nodeLabel);
      expect(referencedName(svg, svg.querySelector('[data-node-id="alpha"]')!)).toBe(nodeLabel);
      expect(referencedName(svg, edgePaths(svg)[0])).toBe(edgeLabel);
      expect([...svg.querySelectorAll('text')].map((text) => text.textContent)).toContain(
        edgeLabel
      );
      expect(svg.querySelector('b, i, foreignObject, image, script')).toBeNull();
    }
  );

  it.each(
    (['strict', 'loose'] as const).flatMap((securityLevel) =>
      ['#amp; #35; ﬂ°amp¶ß ﬂ°°35¶ß', 'style entry fill:#abc;', 'classDef entry fill:#def;'].map(
        (label, index) => ({ securityLevel, label, index })
      )
    )
  )(
    'preserves literal labels in exported $securityLevel SVG: $label',
    async ({ securityLevel, label, index }) => {
      const source = `carepath-beta
title: ${JSON.stringify(label)}
accTitle: ${JSON.stringify(label)}
step alpha ${JSON.stringify(label)}
alpha --> alpha ${JSON.stringify(label)}`;
      mermaid.initialize({ startOnLoad: false, securityLevel });
      const svg = parseSvg(
        (await mermaid.render(`carepath-literal-data-${securityLevel}-${index}`, source)).svg
      );
      const node = svg.querySelector('[data-node-id="alpha"]')!;
      expect(node.querySelector('text')?.textContent).toBe(label);
      expect(referencedName(svg, node)).toBe(label);
      expect(referencedName(svg, edgePaths(svg)[0])).toBe(label);
      expect(referencedName(svg, svg)).toBe(label);
      expect(
        [...svg.querySelectorAll('text')].filter((text) => text.textContent === label)
      ).toHaveLength(3);
    }
  );

  it.each(
    (['strict', 'loose'] as const).flatMap((securityLevel) =>
      ['Literal %%{wrap}%% label', 'Literal "quoted" %%{wrap}%% label'].map((label, index) => ({
        securityLevel,
        label,
        index,
      }))
    )
  )(
    'exports quoted directive text unchanged under $securityLevel: $label',
    async ({ securityLevel, label, index }) => {
      mermaid.initialize({ startOnLoad: false, securityLevel, wrap: false });
      const source = `carepath-beta\nstep alpha ${JSON.stringify(label)}\nalpha --> alpha ${JSON.stringify(label)}`;
      const svg = parseSvg(
        (await mermaid.render(`carepath-quoted-directive-${securityLevel}-${index}`, source)).svg
      );
      const node = svg.querySelector('[data-node-id="alpha"]')!;
      expect(node.querySelector('text')?.textContent).toBe(label);
      expect(referencedName(svg, node)).toBe(label);
      expect(referencedName(svg, edgePaths(svg)[0])).toBe(label);
      expect(mermaid.mermaidAPI.getConfig().wrap).toBe(false);
    }
  );

  it('exports literal directive text after a leading CR-only comment without enabling wrap', async () => {
    const label = 'Literal %%{wrap}%% label';
    const source = `%% before\rcarepath-beta\nstep alpha ${JSON.stringify(label)}`;
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', wrap: false });
    const svg = parseSvg((await mermaid.render('carepath-cr-comment', source)).svg);
    const node = svg.querySelector('.node')!;
    expect({
      label: node.querySelector('text')?.textContent,
      name: referencedName(svg, node),
      wrap: mermaid.mermaidAPI.getConfig().wrap,
    }).toEqual({ label, name: label, wrap: false });
  });

  it('applies an outside init directive while exporting nested quoted directive text literally', async () => {
    const label = 'Literal %%{init: {"wrap": false}}%% and %%{wrap}%% label';
    const source = `%%{init: {"wrap": true, "theme": "dark"}}%%\ncarepath-beta\nstep alpha ${JSON.stringify(label)}`;
    mermaid.initialize({ startOnLoad: false, wrap: false, theme: 'default' });
    const svg = parseSvg((await mermaid.render('carepath-outside-init', source)).svg);
    const node = svg.querySelector('.node')!;
    expect(node.querySelector('text')?.textContent).toBe(label);
    expect(referencedName(svg, node)).toBe(label);
    expect(mermaid.mermaidAPI.getConfig()).toMatchObject({ wrap: true, theme: 'dark' });
  });

  it('renders with a real directive following an unmatched quote in an ordinary comment', async () => {
    const source =
      '%% An unmatched " quote in a comment\n%%{init: {"wrap": true}}%%\ncarepath-beta\nstep alpha "Alpha"';
    mermaid.initialize({ startOnLoad: false, wrap: false });
    const svg = parseSvg((await mermaid.render('carepath-comment-quote', source)).svg);
    expect(svg.querySelector('.node text')?.textContent).toBe('Alpha');
    expect(mermaid.mermaidAPI.getConfig().wrap).toBe(true);
  });

  it.each(
    (['strict', 'loose'] as const).flatMap((securityLevel) =>
      (['node', 'edge', 'title', 'accTitle', 'accDescr'] as const).flatMap((field) =>
        [0x0000, 0x0008, 0x000c, 0xd800, 0xdc00, 0xfffe, 0xffff].map((code) => ({
          securityLevel,
          field,
          code,
          codepoint: `U+${code.toString(16).toUpperCase().padStart(4, '0')}`,
        }))
      )
    )
  )(
    'rejects XML-invalid $field text $codepoint under $securityLevel before changing the model or SVG',
    async ({ securityLevel, field, code, codepoint }) => {
      mermaid.initialize({ startOnLoad: false, securityLevel, suppressErrorRendering: true });
      const value = `before${String.fromCharCode(code)}after`;
      const source = sourceWithText(field, value);
      const parsed = await mermaid.mermaidAPI.getDiagramFromText(source);
      const db = parsed.db as CarepathDb;
      const snapshot = db.snapshot();
      const stored =
        field === 'node'
          ? snapshot.nodes[0].label
          : field === 'edge'
            ? snapshot.edges[0].label
            : snapshot[field];
      // These JSON escapes are valid parser input. Rendering must reject XML-invalid text
      // without silently rewriting the parsed model, including sanitised metadata that survives.
      expect(stored).toBe(value);
      const id = `carepath-invalid-${securityLevel}-${field}-${code}`;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.id = id;
      svg.innerHTML = '<g class="carepath-root"><text>Retained drawing</text></g>';
      document.body.append(svg);
      const before = svg.outerHTML;
      const rejections = {
        direct: await captureError(() => parsed.render(id, '0.0.0')),
        public: await captureError(() => mermaid.render(`${id}-public`, source)),
      };
      expect(db.snapshot()).toEqual(snapshot);
      expect(rejections).toEqual({
        direct: expect.objectContaining({ message: expect.stringContaining(codepoint) }),
        public: expect.objectContaining({ message: expect.stringContaining(codepoint) }),
      });
      const fieldPattern = new RegExp(
        field === 'node' || field === 'edge' ? `${field}.*label` : field,
        'i'
      );
      for (const error of Object.values(rejections)) {
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toMatch(fieldPattern);
      }
      expect(svg.outerHTML).toBe(before);
    }
  );

  it.each(
    (['strict', 'loose'] as const).flatMap((securityLevel) =>
      (['classic', 'handDrawn'] as const).map((look) => ({ securityLevel, look }))
    )
  )(
    'projects CRLF and CR to LF in $look/$securityLevel display text while preserving raw model labels',
    async ({ securityLevel, look }) => {
      mermaid.initialize({ startOnLoad: false, securityLevel, look });
      const raw = 'First\r\nSecond\rThird\nLast';
      const displayed = 'First\nSecond\nThird\nLast';
      const source = `carepath-beta\ntitle: ${JSON.stringify(raw)}\nstep alpha ${JSON.stringify(raw)}\nalpha --> alpha ${JSON.stringify(raw)}`;
      const { svg, parsed } = await drawInto(`carepath-newlines-${securityLevel}-${look}`, source);
      const snapshot = (parsed.db as CarepathDb).snapshot();
      expect(snapshot.nodes[0].label).toBe(raw);
      expect(snapshot.edges[0].label).toBe(raw);
      expect(snapshot.title).toBe(raw);
      // Check the live DOM, before XML parsing itself can normalise line endings.
      expect([...svg.querySelectorAll('text')].map((text) => text.textContent)).toEqual([
        displayed,
        displayed,
        displayed,
      ]);
      expect(referencedName(svg, svg.querySelector('.node')!)).toBe(displayed);
      expect(referencedName(svg, edgePaths(svg)[0])).toBe(displayed);
      const result = await mermaid.render(
        `carepath-newlines-export-${securityLevel}-${look}`,
        source
      );
      expect(result.svg).not.toContain('\r');
      const exported = parseSvg(result.svg);
      expect([...exported.querySelectorAll('text')].map((text) => text.textContent)).toEqual([
        displayed,
        displayed,
        displayed,
      ]);
      expect((parsed.db as CarepathDb).snapshot()).toEqual(snapshot);
    }
  );

  it.each(['strict', 'loose'] as const)(
    'allows XML-valid whitespace and Unicode boundaries under %s',
    async (securityLevel) => {
      mermaid.initialize({ startOnLoad: false, securityLevel });
      const label = 'Tab\t and boundaries \uD7FF\uE000\uFFFD \u{10000}\u{10FFFF}';
      const source = `carepath-beta\nstep alpha ${JSON.stringify(label)}`;
      const svg = parseSvg(
        (await mermaid.render(`carepath-valid-xml-${securityLevel}`, source)).svg
      );
      const node = svg.querySelector('.node')!;
      expect(node.querySelector('text')?.textContent).toBe(label);
      expect(referencedName(svg, node)).toBe(label);
    }
  );

  it('renders decoded multiline labels and measures all visible lines before enclosing them', async () => {
    const label = 'First line\nSecond line with Ω and 😀';
    const { svg, parsed } = await drawInto(
      'carepath-multiline',
      `carepath-beta\nstep alpha ${JSON.stringify(label)}`
    );
    const node = svg.querySelector('[data-node-id="alpha"]');
    const text = node?.querySelector<SVGTextElement>('text');
    const rect = node?.querySelector<SVGRectElement>('rect');
    expect(text).not.toBeNull();
    expect(rect).not.toBeNull();
    expect(text!.textContent).toBe(label);
    expect(
      [...text!.querySelectorAll('tspan')].map((span) => span.textContent?.replace(/\n$/, ''))
    ).toEqual(label.split('\n'));
    const labelBounds = text!.getBBox();
    expect(numberAttribute(rect!, 'width')).toBeGreaterThan(labelBounds.width);
    expect(numberAttribute(rect!, 'height')).toBeGreaterThan(labelBounds.height);
    expect((parsed.db as CarepathDb).getNodes()).toEqual([{ id: 'alpha', label }]);
  });

  it.each(['classic', 'handDrawn'] as const)(
    'preserves cycles, self-loops, identical parallel edges and isolated nodes in %s',
    async (look) => {
      mermaid.initialize({ startOnLoad: false, look });
      const source = `carepath-beta
step alpha "Alpha"
step beta "Beta"
step isolated "Isolated"
alpha --> beta "Repeated"
alpha --> beta "Repeated"
beta --> alpha "Return"
alpha --> alpha "Self"
beta --> beta "Other self"`;
      const { svg, parsed } = await drawInto(`carepath-graph-${look}`, source);
      expect(nodeIds(svg)).toEqual(['alpha', 'beta', 'isolated']);
      const edges = edgePaths(svg);
      expect(
        edges.map((edge) => [edge.getAttribute('data-source'), edge.getAttribute('data-target')])
      ).toEqual([
        ['alpha', 'beta'],
        ['alpha', 'beta'],
        ['beta', 'alpha'],
        ['alpha', 'alpha'],
        ['beta', 'beta'],
      ]);
      expect(edges[0].getAttribute('d')).not.toBe(edges[1].getAttribute('d'));
      for (const path of edges) {
        expect(path.getAttribute('d')).toBeTruthy();
        expect(path.getAttribute('d')).not.toMatch(/NaN|Infinity/);
      }
      expect(new Set(edges.map((edge) => edge.id)).size).toBe(edges.length);
      const snapshot = (parsed.db as CarepathDb).snapshot();
      await parsed.render(`carepath-graph-${look}`, '0.0.0');
      expect((parsed.db as CarepathDb).snapshot()).toEqual(snapshot);
      expect(edgePaths(svg)).toHaveLength(5);
      expect(nodeIds(svg)).toEqual(['alpha', 'beta', 'isolated']);
      finiteViewport(svg);
    }
  );

  it('scopes mutations and marker references to each SVG during repeated renders', async () => {
    const first = await drawInto('carepath-first', example);
    const firstMarkup = first.svg.outerHTML;
    const second = await drawInto('carepath-second', example);
    await second.parsed.render('carepath-second', '0.0.0');
    expect(first.svg.outerHTML).toBe(firstMarkup);
    expect(nodeIds(second.svg)).toEqual(['alpha', 'beta']);
    expect(edgePaths(second.svg)).toHaveLength(1);
    const firstIds = new Set([...first.svg.querySelectorAll('[id]')].map((element) => element.id));
    const secondIds = [...second.svg.querySelectorAll('[id]')].map((element) => element.id);
    expect(secondIds.length).toBeGreaterThan(0);
    expect(secondIds.some((id) => firstIds.has(id))).toBe(false);
    for (const svg of [first.svg, second.svg]) {
      for (const element of svg.querySelectorAll('[marker-end]')) {
        const marker = element.getAttribute('marker-end')?.match(/#([^\s"')]+)/)?.[1];
        expect(marker).toBeTruthy();
        expect(svg.querySelector(`[id="${marker}"]`)).not.toBeNull();
      }
    }
  });

  it('includes a title wider than the graph in the final viewport', async () => {
    const title = 'A supplied title considerably wider than its short one-node graph '.repeat(3);
    const { svg } = await drawInto(
      'carepath-wide-title',
      `carepath-beta\ntitle: ${JSON.stringify(title)}\nstep a "A"`
    );
    expect([...svg.querySelectorAll('text')].map((text) => text.textContent)).toContain(title);
    const [x, y, width, height] = finiteViewport(svg);
    const content = unitBounds(svg);
    expect(width).toBeGreaterThanOrEqual([...title].length * glyphWidth);
    expect(x).toBeLessThanOrEqual(content.x);
    expect(y).toBeLessThanOrEqual(content.y);
    expect(x + width).toBeGreaterThanOrEqual(content.right);
    expect(y + height).toBeGreaterThanOrEqual(content.bottom);
  });

  it.each(['classic', 'handDrawn'] as const)(
    'returns a finite positive empty viewport in %s',
    async (look) => {
      mermaid.initialize({ startOnLoad: false, look });
      const svg = parseSvg((await mermaid.render(`carepath-empty-${look}`, 'carepath-beta')).svg);
      expect(nodeIds(svg)).toEqual([]);
      expect(edgePaths(svg)).toEqual([]);
      finiteViewport(svg);
    }
  );

  it('derives diagram paint from supplied theme variables', () => {
    const variables = {
      primaryColor: 'var(--carepath-test-fill)',
      primaryTextColor: 'var(--carepath-test-text)',
      primaryBorderColor: 'var(--carepath-test-border)',
      lineColor: 'var(--carepath-test-line)',
      secondaryColor: 'var(--carepath-test-secondary)',
      tertiaryColor: 'var(--carepath-test-tertiary)',
    } satisfies NonNullable<MermaidConfig['themeVariables']>;
    const style = definition.styles(variables);
    for (const key of [
      'primaryColor',
      'primaryTextColor',
      'primaryBorderColor',
      'lineColor',
    ] as const) {
      expect(style).toContain(variables[key]);
    }
  });
});
