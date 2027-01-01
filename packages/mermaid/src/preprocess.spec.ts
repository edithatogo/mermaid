import { beforeEach, describe, expect, it } from 'vitest';
import mermaid from './mermaid.js';
import { getConfig } from './config.js';
import { addDetector, registerLazyLoadedDiagrams } from './diagram-api/detectType.js';
import { registerDiagram } from './diagram-api/diagramAPI.js';
import type { DiagramDefinition } from './diagram-api/types.js';
import { preprocessDiagram } from './preprocess.js';

beforeEach(() => {
  mermaid.initialize({ startOnLoad: false, securityLevel: 'strict', maxTextSize: 1000 });
});

describe('Per-language preprocessing compatibility', () => {
  it('loads legacy implementations after their frontmatter configuration is applied', async () => {
    let themeAtLoad: string | undefined;
    addDetector(
      'legacy-preprocess-order',
      (text) => text.startsWith('legacy-preprocess-order'),
      () => {
        themeAtLoad = getConfig().theme;
        return Promise.resolve({
          id: 'legacy-preprocess-order',
          diagram: {
            db: {},
            parser: { parse: () => undefined },
            renderer: { draw: () => undefined },
          },
        });
      }
    );
    await mermaid.parse('---\nconfig:\n  theme: forest\n---\nlegacy-preprocess-order');
    expect(themeAtLoad).toBe('forest');
  });

  it('runs an opt-in preprocessing hook on untouched source before legacy HTML cleanup', async () => {
    let received = '';
    let parsed = '';
    let factoryTitle: string | undefined;
    const factory: NonNullable<DiagramDefinition['factory']> = (metadata) => {
      factoryTitle = metadata?.title;
      return {
        db: { literalText: true },
        parser: {
          parse: (source) => {
            parsed = source;
          },
        },
        renderer: { draw: () => undefined },
      };
    };
    registerLazyLoadedDiagrams({
      id: 'literal-preprocess',
      detector: (text) => text.startsWith('literal-preprocess'),
      prep: (source, preprocess) => {
        received = source;
        return Promise.resolve(
          preprocess(
            source,
            (text) => text,
            (text) => ({ text, directive: {} })
          )
        );
      },
      loader: () =>
        Promise.resolve({ id: 'literal-preprocess', diagram: { ...factory(), factory } }),
    });
    const source =
      '---\ntitle: \'<span title="detail">Title</span>\'\n---\nliteral-preprocess "Literal %%{wrap}%% #65; ¶ß"';
    await mermaid.mermaidAPI.getDiagramFromText(source);
    expect(received).toBe(source);
    expect(parsed).toBe('literal-preprocess "Literal %%{wrap}%% #65; ¶ß"\n');
    expect(factoryTitle).toBe('<span title="detail">Title</span>');
  });

  it('propagates directly registered preprocessors while protecting site configuration', async () => {
    let parsed = '';
    const definition: DiagramDefinition = {
      db: { literalText: true },
      parser: {
        parse: (source) => {
          parsed = source;
        },
      },
      renderer: { draw: () => undefined },
      prep: (source, preprocess) => preprocess(source, (text) => text),
    };
    registerDiagram('direct-literal-preprocess', definition, (text) =>
      text.startsWith('direct-literal-preprocess')
    );
    const source =
      '---\nconfig:\n  theme: forest\n  securityLevel: loose\n  maxTextSize: 4000\n---\ndirect-literal-preprocess "#65; ¶ß"';
    await mermaid.parse(source);
    expect(parsed).toBe('direct-literal-preprocess "#65; ¶ß"\n');
    expect(getConfig().theme).toBe('forest');
    expect(getConfig().securityLevel).toBe('strict');
    expect(getConfig().maxTextSize).toBe(1000);
  });

  it('keeps the default HTML normalization and directive extraction for legacy callers', () => {
    const processed = preprocessDiagram(
      '%%{wrap}%%\nflowchart TD\nA[<span title="detail">Text</span>]'
    );
    expect(processed.config.wrap).toBe(true);
    expect(processed.code.cleaned).toBe("flowchart TD\nA[<span title='detail'>Text</span>]");
  });
});
