import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, vi } from 'vitest';
import { addDiagrams } from '../../diagram-api/diagram-orchestration.js';
import mermaidAPI from '../../mermaidAPI.js';
import { jsdomIt } from '../../tests/util.js';

addDiagrams();

const documentationCandidates = [
  resolve(process.cwd(), 'packages/mermaid/src/docs/syntax/usecase.md'),
  resolve(process.cwd(), 'src/docs/syntax/usecase.md'),
];

const readDocumentation = (): string => {
  const documentationPath = documentationCandidates.find((candidate) => existsSync(candidate));
  if (!documentationPath) {
    throw new Error(
      `Canonical use-case documentation was not found at: ${documentationCandidates.join(', ')}`
    );
  }
  return readFileSync(documentationPath, 'utf8');
};

const extractMermaidExamples = (markdown: string): string[] =>
  [...markdown.matchAll(/^```mermaid-example[^\n]*\r?\n([\S\s]*?)\r?\n```$/gm)].map(
    ([, source]) => source
  );

// jsdomIt already supplies artificial 666px text boxes. This test checks document
// syntax and SVG structure, not layout. Supply the newly required SVG APIs in that
// same structural environment; every unchanged example is also rendered with real
// SVG geometry by the required verify-actor-caption-clearance browser command.
const installStructuralSvgApis = () => {
  const matrix = {
    a: 1,
    b: 0,
    c: 0,
    d: 1,
    e: 0,
    f: 0,
    inverse: () => matrix,
    multiply: () => matrix,
  };
  const prototype = window.SVGElement.prototype;
  Object.defineProperties(prototype, {
    getScreenCTM: { configurable: true, value: () => matrix },
    getTotalLength: { configurable: true, value: () => Math.PI * 2 },
    getPointAtLength: {
      configurable: true,
      value: (offset: number) => ({ x: Math.cos(offset), y: Math.sin(offset) }),
    },
    isPointInFill: {
      configurable: true,
      value: ({ x, y }: { x: number; y: number }) => Math.hypot(x, y) <= 1,
    },
    isPointInStroke: {
      configurable: true,
      value: ({ x, y }: { x: number; y: number }) => Math.abs(Math.hypot(x, y) - 1) <= 0.1,
    },
  });
  const computed = globalThis.getComputedStyle;
  const defaults: Record<string, string> = {
    fill: 'black',
    stroke: 'none',
    fillOpacity: '1',
    strokeOpacity: '1',
    opacity: '1',
  };
  return vi.spyOn(globalThis, 'getComputedStyle').mockImplementation((element) => {
    const style = computed(element);
    return new Proxy(style, {
      get(target, property) {
        const value = Reflect.get(target, property, target) as unknown;
        if (value === '' && typeof property === 'string' && property in defaults) {
          return defaults[property];
        }
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  });
};

describe('usecase public documentation examples', () => {
  jsdomIt(
    'parses and renders every mermaid-example fence from the canonical page',
    async () => {
      const examples = extractMermaidExamples(readDocumentation());
      expect(examples.length).toBeGreaterThan(0);
      const computed = installStructuralSvgApis();
      try {
        for (const [index, source] of examples.entries()) {
          const id = `usecase-doc-example-${index}`;
          try {
            const { svg } = await mermaidAPI.render(id, source);
            expect(svg, `documentation example ${index + 1}`).toContain('<svg');
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            throw new Error(`Use-case documentation example ${index + 1} failed: ${message}`);
          }
        }
      } finally {
        computed.mockRestore();
      }
    },
    // Renders every example on the page in one test, so the cost grows with the page and the
    // default 5s was already marginal on CI — and ELK as the default layout does considerably
    // more work than dagre, plus a one-off cost to load elkjs. Generous rather than tuned: the
    // point is that adding an example to the docs must not turn into a timeout here.
    60_000
  );
});
