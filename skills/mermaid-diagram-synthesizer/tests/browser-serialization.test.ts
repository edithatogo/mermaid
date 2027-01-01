import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { promisify } from 'node:util';
import { transform } from 'esbuild';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const execute = promisify(execFile);
const require = createRequire(import.meta.url);

// This checks the real tsx -> Playwright serialization boundary in an isolated
// realm. The minimal DOM is not rendering or geometry acceptance evidence.
describe('browser callback serialization', () => {
  it('runs the actual tsx-transformed geometry callback without host helpers', async () => {
    const moduleUrl = new URL('../scripts/lib/browser-core.ts', import.meta.url).href;
    const { stdout } = await execute(
      process.execPath,
      [
        '--import',
        require.resolve('tsx'),
        '--input-type=module',
        '--eval',
        `
          import { sampleGeometry } from ${JSON.stringify(moduleUrl)};
          import { runInNewContext } from 'node:vm';
          class RootSvg {
            viewBox = { baseVal: { x: 0, y: 0, width: 120, height: 80 } };
            selectors = [];
            querySelector() { return null; }
            querySelectorAll(selector) { this.selectors.push(selector); return []; }
          }
          const svg = new RootSvg();
          const document = {
            querySelector: () => svg,
            querySelectorAll: () => [svg],
            body: {},
          };
          const page = {
            evaluate(callback, argument) {
              const isolated = runInNewContext('(' + callback.toString() + ')', {
                document,
                SVGSVGElement: RootSvg,
                getComputedStyle: () => ({ backgroundColor: 'rgb(255, 255, 255)' }),
              });
              return isolated(structuredClone(argument));
            },
          };
          const sample = await sampleGeometry(page, { nodeSelector: '[data-review-node]' });
          process.stdout.write(JSON.stringify({ sample, selectors: svg.selectors }));
        `,
      ],
      { env: { ...process.env, TSX_DISABLE_CACHE: '1' } }
    );
    const result = JSON.parse(stdout);
    expect(result.sample).toEqual({
      viewBox: { x: 0, y: 0, width: 120, height: 80 },
      nodes: [],
      labels: [],
      edges: [],
      pageBackground: 'rgb(255, 255, 255)',
      svgBackground: 'rgb(255, 255, 255)',
      unsupported: [],
    });
    expect(result.selectors).toContain('[data-review-node]');
  });

  it.each(['lib/browser-core.ts', 'verify-quality-matrix.ts'])(
    'keeps every serialized callback in %s free of emitted module helpers',
    async (filename) => {
      const source = await readFile(new URL(`../scripts/${filename}`, import.meta.url), 'utf8');
      const { code } = await transform(source, {
        loader: 'ts',
        target: 'es2022',
        format: 'esm',
        keepNames: true,
        minifyWhitespace: true,
      });
      const module = ts.createSourceFile(filename, code, ts.ScriptTarget.ES2022, true);
      const helpers = new Set(
        module.statements
          .filter(ts.isVariableStatement)
          .flatMap((statement) => statement.declarationList.declarations)
          .filter((declaration) => ts.isIdentifier(declaration.name))
          .map((declaration) => declaration.name.getText(module))
          .filter((name) => name.startsWith('__'))
      );
      let callbacks = 0;
      const unbound: string[] = [];
      function inspect(node: ts.Node): void {
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          node.expression.name.text === 'evaluate'
        ) {
          const callback = node.arguments[0];
          if (callback && (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))) {
            callbacks++;
            function references(child: ts.Node): void {
              if (ts.isIdentifier(child) && helpers.has(child.text)) {
                unbound.push(child.text);
              }
              ts.forEachChild(child, references);
            }
            references(callback);
          }
        }
        ts.forEachChild(node, inspect);
      }
      inspect(module);
      expect(callbacks).toBeGreaterThan(0);
      expect(unbound).toEqual([]);
    }
  );
});
