import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import mermaid from '../../mermaid.js';
import { CarepathDb } from './carepathDb.js';

// Functional serialization only. Native Chromium owns geometry/contrast acceptance.
const originalBox = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');
Object.defineProperty(SVGElement.prototype, 'getBBox', {
  configurable: true,
  value: () => ({ x: 0, y: 0, width: 160, height: 40 }),
});
afterAll(() => {
  if (originalBox) {
    Object.defineProperty(SVGElement.prototype, 'getBBox', originalBox);
  } else {
    Reflect.deleteProperty(SVGElement.prototype, 'getBBox');
  }
});

beforeEach(() => {
  document.body.innerHTML = '';
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true });
});

const sourceFor = (label: string) => `carepath-beta\nstep a ${JSON.stringify(label)}`;

describe('Carepath through the public Mermaid API', () => {
  it.each([
    'carepath',
    'carepath\nstep a "A"',
    '\n%% leading\r\ncarepath\r\nstep a "A"',
    '---\ntitle: Default title\n---\ncarepath\nstep a "A"',
  ])('rejects the legacy bare header at both public entry points: %j', async (source) => {
    await expect(mermaid.parse(source)).rejects.toThrow('No diagram type detected');
    await expect(mermaid.mermaidAPI.getDiagramFromText(source)).rejects.toThrow(
      'No diagram type detected'
    );
  });

  it.each([
    'Literal %%{wrap}%% marker',
    'Literal %%{note}%% marker',
    "Literal %%{init: {'theme':'dark'}}%% marker",
    'Literal <em title="Supplied text">value</em>',
    'Literal ¶ß and ﬂ°°65¶ß and #65; and #name;',
  ])('preserves the complete quoted label %j', async (label) => {
    const source = sourceFor(label);
    const result = await mermaid.parse(source);
    expect(result).toEqual({ diagramType: 'carepath', config: {} });
    const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
    expect(diagram.db).toBeInstanceOf(CarepathDb);
    expect((diagram.db as CarepathDb).getNodes()).toEqual([{ id: 'a', label }]);
  });

  it.each(['carepath-beta%% trailing', 'carepath-beta%% trailing\nstep a "A"'])(
    'accepts the grammar-valid adjacent comment in %j',
    async (source) => {
      await expect(mermaid.parse(source)).resolves.toMatchObject({ diagramType: 'carepath' });
      await expect(mermaid.mermaidAPI.getDiagramFromText(source)).resolves.toMatchObject({
        type: 'carepath',
      });
    }
  );

  it('applies actual directives while leaving quoted directive-looking text alone', async () => {
    const source =
      "%%{init: {'theme':'forest'}}%%\n" + sourceFor('Literal %%{wrap}%% marker') + '\n%%{wrap}%%';
    await expect(mermaid.parse(source)).resolves.toMatchObject({
      config: { theme: 'forest', wrap: true },
    });
    const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
    expect((diagram.db as CarepathDb).getNodes()[0].label).toBe('Literal %%{wrap}%% marker');
  });

  it('uses per-document title defaults without retaining a previous parsed title', async () => {
    const first = await mermaid.mermaidAPI.getDiagramFromText(sourceFor('First'), {
      title: 'Metadata title',
    });
    expect(first.db.getDiagramTitle?.()).toBe('Metadata title');
    const frontmatter = '---\ntitle: Frontmatter title\n---\n';
    const fromFrontmatter = await mermaid.mermaidAPI.getDiagramFromText(
      frontmatter + sourceFor('Second')
    );
    expect(fromFrontmatter.db.getDiagramTitle?.()).toBe('Frontmatter title');
    const explicit = await mermaid.mermaidAPI.getDiagramFromText(frontmatter + sourceFor('Third'), {
      title: 'Explicit metadata',
    });
    expect(explicit.db.getDiagramTitle?.()).toBe('Explicit metadata');
    const inline = await mermaid.mermaidAPI.getDiagramFromText(
      frontmatter + sourceFor('Fourth') + '\ntitle: "Inline title"'
    );
    expect(inline.db.getDiagramTitle?.()).toBe('Inline title');
    const empty = await mermaid.mermaidAPI.getDiagramFromText(
      frontmatter + sourceFor('Fifth') + '\ntitle: ""'
    );
    expect(empty.db.getDiagramTitle?.()).toBe('');
    const next = await mermaid.mermaidAPI.getDiagramFromText(sourceFor('Sixth'));
    expect(next.db.getDiagramTitle?.()).toBe('');
    expect(first.db.getDiagramTitle?.()).toBe('Metadata title');
    await next.parser.parse(sourceFor('Reused') + '\ntitle: "Temporary"');
    await next.parser.parse(sourceFor('Cleared'));
    expect(next.db.getDiagramTitle?.()).toBe('');
  });

  it('reads valid quoted frontmatter without rewriting its literal HTML attributes', async () => {
    const source =
      '---\ntitle: \'<span title="detail">Title</span>\'\n---\n' + sourceFor('Plain label');
    const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
    expect(diagram.db.getDiagramTitle?.()).toBe('<span title="detail">Title</span>');
  });

  it.each(['strict', 'loose'] as const)(
    'preserves literal Unicode in final serialized SVG under %s',
    async (securityLevel) => {
      mermaid.initialize({ startOnLoad: false, securityLevel, suppressErrorRendering: true });
      const label = 'Literal %%{wrap}%% ¶ß ﬂ°°65¶ß #65; #name;';
      const title = 'Title ¶ß ﬂ°°65¶ß';
      const edge = 'Edge ¶ß #name;';
      const source = [
        'carepath-beta',
        `title: ${JSON.stringify(title)}`,
        'accTitle: "Accessible ¶ß title"',
        'accDescr: "Accessible ﬂ°°65¶ß description"',
        `step a ${JSON.stringify(label)}`,
        'step b "Second"',
        `a --> b ${JSON.stringify(edge)}`,
      ].join('\n');
      const rendered = await mermaid.render(`literal-${securityLevel}`, source);
      const svg = new DOMParser().parseFromString(rendered.svg, 'image/svg+xml');
      expect(
        [...svg.querySelectorAll('.carepath-step text')].map((text) => text.textContent)
      ).toEqual([label, 'Second']);
      expect(svg.querySelectorAll('text.carepath-title')).toHaveLength(1);
      expect(svg.querySelector('text.carepath-title')?.textContent).toBe(title);
      expect(svg.querySelectorAll('text.carepath-edge-label')).toHaveLength(1);
      expect(svg.querySelector('text.carepath-edge-label')?.textContent).toBe(edge);
      expect(svg.querySelector('svg > title')?.textContent).toBe('Accessible ¶ß title');
      expect(svg.querySelector('svg > desc')?.textContent).toBe('Accessible ﬂ°°65¶ß description');
    }
  );

  it('retains the bounded comment fallback without altering a quoted label', async () => {
    mermaid.initialize({ startOnLoad: false, maxTextSize: 100 });
    const source = `carepath-beta\n%% ${'comment '.repeat(100)}\nstep a "Literal %%{wrap}%% marker"`;
    const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
    expect(diagram.text.length).toBeLessThanOrEqual(101);
    expect((diagram.db as CarepathDb).getNodes()[0].label).toBe('Literal %%{wrap}%% marker');
  });
});
