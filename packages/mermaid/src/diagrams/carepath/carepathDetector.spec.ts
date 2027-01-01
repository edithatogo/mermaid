import { describe, expect, it } from 'vitest';
import { addDiagrams } from '../../diagram-api/diagram-orchestration.js';
import { detectors, detectType, getDiagramLoader } from '../../diagram-api/detectType.js';
import { getDiagram, registerDiagram } from '../../diagram-api/diagramAPI.js';
import mermaid from '../../mermaid.js';
import carepath from './carepathDetector.js';
import { CarepathDb } from './carepathDb.js';

describe('Carepath detector and lazy registration', () => {
  it.each([
    'carepath',
    'carepath\nstep a "A"',
    ' \tcarepath \t\nstep a "A"',
    '\n\ncarepath\n',
    '\r\ncarepath\r\nstep a "A"',
    '\rcarepath\rstep a "A"',
    '%% before header\ncarepath\nstep a "A"',
    '\t%% before header\r\n\r\ncarepath %% header comment\r\nstep a "A"',
    'carepath%% adjacent comment\n',
  ])('recognises the exact v0 header in %j', (text) => {
    expect(carepath.detector(text)).toBe(true);
  });

  it.each([
    '',
    ' \t\r\n',
    'carepathology',
    'carepath_v0',
    'carepath-v0',
    'carepath123',
    'Carepath',
    'CAREPATH',
    'carepath step a "A"',
    'carepath --> a "Label"',
    'prefix carepath',
    '%% carepath\nflowchart TD\na --> b',
    'step a "carepath"',
  ])('does not capture another token or statement in %j', (text) => {
    expect(carepath.detector(text)).toBe(false);
  });

  it('registers the matching lazy loader with the native detector registry', () => {
    addDiagrams();
    expect(carepath.id).toBe('carepath');
    expect(detectType('%% comment\ncarepath\nstep a "A"')).toBe('carepath');
    expect(getDiagramLoader('carepath')).toBe(carepath.loader);
    expect(detectors.carepath.literalText).toBe(true);
    expect(detectors['flowchart-v2'].literalText).toBeUndefined();
    expect(detectType('flowchart TD\na --> b')).toBe('flowchart-v2');
  });

  it('loads a renderer-bearing definition with a parser bound to its database', async () => {
    const loaded = await carepath.loader();
    expect(loaded.id).toBe('carepath');
    const { db, parser, renderer, styles } = loaded.diagram;
    expect(db).toBeInstanceOf(CarepathDb);
    expect(renderer.draw).toBeTypeOf('function');
    expect(styles).toBeTypeOf('function');
    expect(parser.parser).toBeDefined();
    // This is the binding performed by the native Diagram.fromText lifecycle.
    parser.parser!.yy = db;
    await parser.parse('carepath\nstep loaded "Loaded through lazy import"');
    expect((db as CarepathDb).getNodes()).toEqual([
      { id: 'loaded', label: 'Loaded through lazy import' },
    ]);
  });

  it('preserves literal text capability when a loaded diagram is explicitly registered with its detector', async () => {
    mermaid.initialize({ startOnLoad: false, wrap: false });
    await mermaid.mermaidAPI.getDiagramFromText('carepath');
    const originalDetector = detectors.carepath;
    const originalDiagram = getDiagram('carepath');
    try {
      const loaded = await carepath.loader();
      registerDiagram('carepath', loaded.diagram, carepath.detector);
      const literalText = detectors.carepath.literalText;
      const label = 'Literal %%{wrap}%% label';
      const source = `carepath\nstep alpha ${JSON.stringify(label)}`;
      const diagram = await mermaid.mermaidAPI.getDiagramFromText(source);
      const parsed = await mermaid.parse(source);
      expect({
        literalText,
        nodes: (diagram.db as CarepathDb).getNodes(),
        diagramType: parsed.diagramType,
        wrap: mermaid.mermaidAPI.getConfig().wrap,
      }).toEqual({
        literalText: true,
        nodes: [{ id: 'alpha', label }],
        diagramType: 'carepath',
        wrap: false,
      });
    } finally {
      registerDiagram('carepath', originalDiagram);
      detectors.carepath = originalDetector;
      mermaid.initialize({ startOnLoad: false });
    }
  });
});
