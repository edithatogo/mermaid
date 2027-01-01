import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Diagram } from '../../Diagram.js';
import { addDiagrams } from '../../diagram-api/diagram-orchestration.js';
import mermaid from '../../mermaid.js';
import { preprocessDiagram } from '../../preprocess.js';
import { CarepathDb } from './carepathDb.js';
import { createCarepathDiagram as createDiagramDefinition } from './carepathDiagram.js';

const source = `carepath-beta
title: "Supplied graph"
accTitle: "  Accessible graph"
accDescr: "First line\\n  Second line"
step alpha "Alpha 😀"
step beta "Beta"
alpha --> beta "Next"
`;

const expected = {
  nodes: [
    { id: 'alpha', label: 'Alpha 😀' },
    { id: 'beta', label: 'Beta' },
  ],
  edges: [{ source: 'alpha', target: 'beta', label: 'Next' }],
  title: 'Supplied graph',
  accTitle: 'Accessible graph',
  accDescr: 'First line\nSecond line',
};

function database(diagram: Diagram): CarepathDb {
  expect(diagram.db).toBeInstanceOf(CarepathDb);
  return diagram.db as CarepathDb;
}

describe('Carepath native diagram lifecycle', () => {
  beforeEach(() => {
    mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });
    addDiagrams();
  });

  afterEach(() => {
    mermaid.initialize({ startOnLoad: false });
  });

  it('parses carepath through the public Mermaid entry point and lazy registration', async () => {
    await expect(mermaid.parse(source)).resolves.toMatchObject({ diagramType: 'carepath' });
    const diagram = await Diagram.fromText(source);
    expect(diagram.getType()).toBe('carepath');
    expect(database(diagram).snapshot()).toEqual(expected);
    expect(diagram.getParser().parser?.yy).toBe(diagram.db);
    expect(diagram.renderer.draw).toBeTypeOf('function');
  });

  it('rejects the bare prototype header through the public Mermaid entry point', async () => {
    await expect(mermaid.parse('carepath\nstep alpha "Alpha"')).rejects.toThrow(
      /No diagram type detected/
    );
  });

  it('keeps retained diagram databases and parser bindings independent', async () => {
    const first = await Diagram.fromText(source);
    const second = await Diagram.fromText('carepath-beta\nstep other "Other"');
    expect(first.db).not.toBe(second.db);
    expect(first.getParser()).not.toBe(second.getParser());
    expect(database(first).snapshot()).toEqual(expected);
    expect(database(second).getNodes()).toEqual([{ id: 'other', label: 'Other' }]);

    await first.getParser().parse('carepath-beta\nstep replaced "Replacement"');
    expect(database(first).snapshot()).toEqual({
      nodes: [{ id: 'replaced', label: 'Replacement' }],
      edges: [],
      title: '',
      accTitle: '',
      accDescr: '',
    });
    expect(database(second).getNodes()).toEqual([{ id: 'other', label: 'Other' }]);
    expect(second.getParser().parser?.yy).toBe(second.db);
  });

  it('creates isolated explicit definitions with parsers bound to their own databases', async () => {
    const first = createDiagramDefinition();
    const second = createDiagramDefinition();
    expect(first.db).toBeInstanceOf(CarepathDb);
    expect(second.db).toBeInstanceOf(CarepathDb);
    expect(first.db).not.toBe(second.db);
    expect(first.parser).not.toBe(second.parser);
    expect(first.parser.parser?.yy).toBe(first.db);
    expect(second.parser.parser?.yy).toBe(second.db);
    await first.parser.parse(source);
    await second.parser.parse('carepath-beta\nstep other "Other"');
    expect((first.db as CarepathDb).snapshot()).toEqual(expected);
    expect((second.db as CarepathDb).getNodes()).toEqual([{ id: 'other', label: 'Other' }]);
    first.db.clear?.();
    expect((second.db as CarepathDb).getNodes()).toEqual([{ id: 'other', label: 'Other' }]);
  });

  it('does not clear a retained diagram when a later native parse fails', async () => {
    const first = await Diagram.fromText(source);
    await expect(
      Diagram.fromText('carepath-beta\nstep invalid "Invalid"\ninvalid --> missing "Rejected"')
    ).rejects.toThrow(/missing/);
    expect(database(first).snapshot()).toEqual(expected);

    const empty = await Diagram.fromText('carepath-beta');
    expect(database(empty).snapshot()).toEqual({
      nodes: [],
      edges: [],
      title: '',
      accTitle: '',
      accDescr: '',
    });
    expect(database(first).snapshot()).toEqual(expected);
  });

  it('retains source comment positions through the public parsing pipeline', async () => {
    await expect(
      mermaid.parse(
        '%% supplied comment\ncarepath-beta\n%% another comment\nstep a "A"\na --> absent "Next"'
      )
    ).rejects.toMatchObject({ name: 'CarepathParseError', line: 5, column: 7 });
  });

  it.each(['#amp; #35; ﬂ°amp¶ß ﬂ°°35¶ß', 'style entry fill:#abc;', 'classDef entry fill:#def;'])(
    'preserves JSON label %j verbatim through native preprocessing',
    async (label) => {
      const diagram = await Diagram.fromText(
        `carepath-beta\nstep alpha ${JSON.stringify(label)}\nalpha --> alpha ${JSON.stringify(label)}`
      );
      expect(database(diagram).getNodes()).toEqual([{ id: 'alpha', label }]);
      expect(database(diagram).getEdges()).toEqual([{ source: 'alpha', target: 'alpha', label }]);
    }
  );

  it.each(['Literal %%{wrap}%% label', 'Literal "quoted" %%{wrap}%% label'])(
    'preserves quoted directive text %j through native preprocessing without changing config',
    async (label) => {
      mermaid.initialize({ startOnLoad: false, wrap: false });
      const source = `carepath-beta\nstep alpha ${JSON.stringify(label)}`;
      const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
      expect(database(diagram).getNodes()).toEqual([{ id: 'alpha', label }]);
      expect(mermaid.mermaidAPI.getConfig().wrap).toBe(false);
      await expect(mermaid.parse(source)).resolves.toMatchObject({ diagramType: 'carepath' });
      expect(mermaid.mermaidAPI.getConfig().wrap).toBe(false);
      expect(database(diagram).getNodes()).toEqual([{ id: 'alpha', label }]);
    }
  );

  it('preserves literal labels and wrap configuration after a leading CR-only comment', async () => {
    const label = 'Literal %%{wrap}%% label';
    const source = `%% before\rcarepath-beta\nstep alpha ${JSON.stringify(label)}`;
    mermaid.initialize({ startOnLoad: false, wrap: false });
    const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
    const parsed = await mermaid.parse(source);
    expect({
      nodes: database(diagram).getNodes(),
      diagramType: parsed.diagramType,
      wrap: mermaid.mermaidAPI.getConfig().wrap,
    }).toEqual({
      nodes: [{ id: 'alpha', label }],
      diagramType: 'carepath',
      wrap: false,
    });
  });

  it.each(['\n', '\r'])(
    'preserves flowchart appearance scope after comments with %j line endings',
    async (newline) => {
      mermaid.initialize({
        startOnLoad: false,
        theme: 'default',
        look: 'classic',
        flowchart: { theme: 'forest', look: 'handDrawn' },
      });
      const observations: { theme: unknown; look: unknown }[] = [];
      const fromText = Diagram.fromText.bind(Diagram);
      // Observe the resolved configuration handed to the real native parser.
      // The API deliberately removes the diagram's scope after parsing returns.
      const observer = vi.spyOn(Diagram, 'fromText').mockImplementation((...args) => {
        const { theme, look } = mermaid.mermaidAPI.getConfig();
        observations.push({ theme, look });
        return fromText(...args);
      });
      try {
        await expect(
          mermaid.parse(`%% comment${newline}flowchart TD${newline}A --> B`)
        ).resolves.toMatchObject({ diagramType: 'flowchart-v2' });
        expect(observations).toEqual([{ theme: 'forest', look: 'handDrawn' }]);
      } finally {
        observer.mockRestore();
      }
    }
  );

  it('continues to apply an actual unquoted wrap directive', async () => {
    mermaid.initialize({ startOnLoad: false, wrap: false });
    await expect(
      mermaid.parse('%%{wrap}%%\ncarepath-beta\nstep alpha "Alpha"')
    ).resolves.toMatchObject({
      diagramType: 'carepath',
    });
    expect(mermaid.mermaidAPI.getConfig().wrap).toBe(true);
  });

  it('applies a real init directive with quoted JSON arguments while preserving quoted directive text', async () => {
    const label = 'Literal %%{init: {"wrap": false}}%% and %%{wrap}%% label';
    const source = `%%{init: {"wrap": true, "theme": "dark"}}%%\ncarepath-beta\nstep alpha ${JSON.stringify(label)}`;
    mermaid.initialize({ startOnLoad: false, wrap: false, theme: 'default' });
    await expect(mermaid.parse(source)).resolves.toMatchObject({
      diagramType: 'carepath',
      config: { wrap: true, theme: 'dark' },
    });
    expect(mermaid.mermaidAPI.getConfig()).toMatchObject({ wrap: true, theme: 'dark' });
    const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
    expect(database(diagram).getNodes()).toEqual([{ id: 'alpha', label }]);
  });

  it('keeps a real directive after an ordinary comment containing an unmatched quote', async () => {
    const source =
      '%% An unmatched " quote in a comment\n%%{init: {"wrap": true}}%%\ncarepath-beta\nstep alpha "Alpha"';
    mermaid.initialize({ startOnLoad: false, wrap: false });
    await expect(mermaid.parse(source)).resolves.toMatchObject({
      diagramType: 'carepath',
      config: { wrap: true },
    });
    expect(mermaid.mermaidAPI.getConfig().wrap).toBe(true);
    const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
    expect(database(diagram).getNodes()).toEqual([{ id: 'alpha', label: 'Alpha' }]);
  });

  it('retains legacy preprocessing for flowchart input', () => {
    const source = 'flowchart TD\nA["Literal %%{wrap}%% label"]';
    const result = preprocessDiagram(source);
    expect(result.config.wrap).toBe(true);
    expect(result.code.cleaned).toBe('flowchart TD\nA["Literal  label"]');
    const html = preprocessDiagram('flowchart TD\nA["<span title="plain">Label</span>"]');
    expect(html.code.cleaned).toContain("<span title='plain'>Label</span>");
  });

  it('keeps keyword-like and prototype-like identifiers as literal graph data', async () => {
    const diagram = await Diagram.fromText(`carepath-beta
step __proto__ "Prototype"
step constructor "Constructor"
step carepath "Header identifier"
step step "Step identifier"
__proto__ --> constructor "Prototype edge"
carepath --> step "Keyword edge"`);
    expect(
      database(diagram)
        .getNodes()
        .map(({ id }) => id)
    ).toEqual(['__proto__', 'constructor', 'carepath', 'step']);
    expect(database(diagram).getEdges()).toEqual([
      { source: '__proto__', target: 'constructor', label: 'Prototype edge' },
      { source: 'carepath', target: 'step', label: 'Keyword edge' },
    ]);
  });
});
