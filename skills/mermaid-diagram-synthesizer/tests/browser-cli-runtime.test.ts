import { spawnSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

// Deterministic DOM measurements only exercise serialization and sampling data
// flow. The geometry/quality acceptance gates still require live Chromium.
const browserFixture = String.raw`
  const shapeSelector = 'rect, circle, ellipse, polygon, path';
  let rootPresent = true;
  let rootCount = 1;
  let invalidTransform = false;
  let ctmOverride;
  let screenOverride;
  // SVGMatrix exposes a-f without is2D. DOMMatrix exposes an inherited boolean.
  function fixtureMatrix(overrides = {}) {
    const coefficients = {
      a: invalidTransform ? NaN : 1, b: 0, c: 0, d: 1, e: 10, f: 20, ...overrides,
    };
    return matrixApi === 'DOMMatrix'
      ? Object.assign(Object.create({ get is2D() { return true; } }), coefficients)
      : coefficients;
  }
  class Element {
    constructor(tagName, id, parentElement = null) {
      this.tagName = tagName;
      this.id = id;
      this.parentElement = parentElement;
      this.attributes = {};
      this.style = {
        display: 'block', visibility: 'visible', opacity: '1', fillOpacity: '1',
        fill: 'rgb(255, 255, 255)', clipPath: 'none', maskImage: 'none', filter: 'none',
        fontSize: '16px', fontWeight: '400', backgroundColor: 'rgb(255, 255, 255)',
        perspective: 'none', transform: 'none',
        paddingTop: '0px', paddingRight: '0px', paddingBottom: '0px', paddingLeft: '0px',
        borderTopWidth: '0px', borderRightWidth: '0px', borderBottomWidth: '0px', borderLeftWidth: '0px',
      };
    }
    getAttribute(name) { return this.attributes[name] ?? null; }
    matches(selector) { return this === rect && selector === shapeSelector; }
    closest(selector) {
      if (selector === '.cli-node') {
        for (let current = this; current; current = current.parentElement) {
          if (current === node) return node;
        }
      }
      return null;
    }
  }
  class SVGGraphicsElement extends Element {
    getBBox() { return this.box; }
    getCTM() { return ctmOverride === undefined ? fixtureMatrix() : ctmOverride; }
    getScreenCTM() {
      return screenOverride === undefined ? fixtureMatrix() : screenOverride;
    }
  }
  class SVGSVGElement extends SVGGraphicsElement {}
  class SVGCircleElement extends SVGGraphicsElement {}
  class SVGEllipseElement extends SVGGraphicsElement {}
  class SVGPolygonElement extends SVGGraphicsElement {}
  class SVGPathElement extends SVGGraphicsElement {
    getTotalLength() { return 50; }
    getPointAtLength(length) { return { x: 100, y: 25 + length / 5 }; }
  }
  class SVGRectElement extends SVGGraphicsElement {}
  const body = new Element('body', 'body');
  const fixture = new Element('main', 'fixture', body);
  const svg = new SVGSVGElement('svg', 'svg', fixture);
  svg.viewBox = { baseVal: { x: 0, y: 0, width: 200, height: 120 } };
  svg.preserveAspectRatio = { baseVal: { align: 6, meetOrSlice: 1 } };
  svg.style.width = '200px';
  svg.style.height = '120px';
  const node = new SVGGraphicsElement('g', 'node', svg);
  node.attributes['data-node-id'] = 'a';
  const rect = new SVGRectElement('rect', 'rect', node);
  rect.box = { x: 0, y: 0, width: 100, height: 50 };
  rect.rx = rect.ry = { baseVal: { value: 0 } };
  const label = new SVGGraphicsElement('text', 'label', node);
  label.box = { x: 20, y: 10, width: 60, height: 15 };
  label.textContent = 'Clinical β';
  label.style.fill = 'rgb(0, 0, 0)';
  const edge = new SVGPathElement('path', 'edge', svg);
  edge.attributes = { 'data-source': 'a', 'data-target': 'a' };
  edge.style.fill = 'none';
  const edgeLabel = new SVGGraphicsElement('text', 'edge-label', svg);
  edgeLabel.attributes = { 'data-label-owner': 'edge', 'data-label-owner-id': 'edge' };
  edgeLabel.box = { x: 110, y: 60, width: 60, height: 15 };
  edgeLabel.textContent = 'Next';
  edgeLabel.style.fill = 'rgb(0, 0, 0)';
  const titleLabel = new SVGGraphicsElement('text', 'title-label', svg);
  titleLabel.attributes = { 'data-label-owner': 'title', 'data-label-owner-id': 'svg' };
  titleLabel.box = { x: 20, y: 90, width: 100, height: 15 };
  titleLabel.textContent = 'Diagram title';
  titleLabel.style.fill = 'rgb(0, 0, 0)';
  node.querySelector = (selector) => selector === shapeSelector ? rect : null;
  svg.querySelector = () => null;
  svg.querySelectorAll = (selector) => {
    if (selector === '.cli-node') return [node];
    if (selector === 'text') return [label, edgeLabel, titleLabel];
    if (selector === '.cli-edge') return [edge];
    if (selector === '[id]') return [node, rect, label, edge, edgeLabel, titleLabel];
    if (selector === shapeSelector) return [rect, edge];
    throw new Error('Unexpected selector: ' + selector);
  };
  const document = {
    body,
    querySelector: () => rootPresent ? svg : null,
    querySelectorAll: () => Array.from({ length: rootCount }, () => svg),
  };
  const getComputedStyle = (element) => element.style;
`;

it.each(['DOMMatrix', 'SVGMatrix'])(
  'samples through the actual tsx CLI and a browser-owned Vite module without host helpers (%s)',
  async (matrixApi) => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'browser-cli-runtime-'));
    try {
      const program = path.join(directory, 'check.mjs');
      const coreUrl = new URL('../scripts/lib/browser-core.ts', import.meta.url).href;
      await writeFile(
        program,
        String.raw`
        import assert from 'node:assert/strict';
        import path from 'node:path';
        import { fileURLToPath } from 'node:url';
        import { createContext, runInContext, SourceTextModule } from 'node:vm';
        const core = await import(${JSON.stringify(coreUrl)});
        const context = createContext({ matrixApi: ${JSON.stringify(matrixApi)} });
        runInContext(${JSON.stringify(browserFixture)}, context);
        const modules = new Map();
        const server = core.createBrowserServer
          ? await core.createBrowserServer(${JSON.stringify(directory)}) : undefined;
        try {
          await server?.listen();
          const address = server?.httpServer?.address();
          const origin = address && typeof address !== 'string'
            ? 'http://127.0.0.1:' + address.port : undefined;
          const page = {
            evaluate(expression, argument) {
              const source = typeof expression === 'string' ? expression
                : '(' + expression.toString() + ')(' + JSON.stringify(argument) + ')';
              return Promise.resolve(runInContext(source, context, {
                async importModuleDynamically(specifier) {
                  if (!modules.has(specifier)) {
                    assert.ok(origin, 'The browser module must use the fixture Vite server.');
                    const response = await fetch(new URL(specifier, origin));
                    const code = await response.text();
                    assert.equal(response.status, 200, code.slice(0, 200));
                    assert.match(response.headers.get('content-type'), /javascript/);
                    const module = new SourceTextModule(code, { context, identifier: specifier });
                    await module.link((dependency) => {
                      throw new Error('Unexpected browser runtime dependency: ' + dependency);
                    });
                    await module.evaluate();
                    modules.set(specifier, module);
                  }
                  return modules.get(specifier);
                },
              }));
            },
          };
          const selectors = { nodeSelector: '.cli-node', edgeSelector: '.cli-edge' };
          for (const getter of ['getCTM', 'getScreenCTM']) {
            assert.equal(runInContext('"is2D" in svg.' + getter + '()', context), ${JSON.stringify(matrixApi)} === 'DOMMatrix');
            assert.equal(runInContext('Object.hasOwn(svg.' + getter + '(), "is2D")', context), false);
            assert.equal(runInContext('Object.keys(svg.' + getter + '()).sort().join(",")', context), 'a,b,c,d,e,f');
          }
          const sample = JSON.parse(JSON.stringify(await core.sampleGeometry(page, selectors)));
          assert.deepEqual(sample.viewBox, { x: 0, y: 0, width: 200, height: 120 });
          assert.deepEqual(sample.viewport, {
            svgId: 'svg',
            polygon: [{ x: 10, y: 20 }, { x: 210, y: 20 }, { x: 210, y: 140 }, { x: 10, y: 140 }],
            bounds: { minX: 10, minY: 20, maxX: 210, maxY: 140 },
          });
          assert.equal(sample.nodes.length, 1);
          assert.equal(sample.nodes[0].nodeId, 'a');
          assert.deepEqual(sample.nodes[0].bounds, { minX: 10, minY: 20, maxX: 110, maxY: 70 });
          assert.equal(sample.labels[0].text, 'Clinical β');
          assert.equal(sample.labels[0].nodeId, 'a');
          assert.deepEqual(sample.labels[0].bounds, { minX: 30, minY: 30, maxX: 90, maxY: 45 });
          assert.equal(sample.labels.length, 3);
          assert.equal(sample.labels[1].nodeId, null);
          assert.deepEqual(sample.labels[1].owner, { kind: 'edge', id: 'edge' });
          assert.equal(sample.labels[1].text, 'Next');
          assert.equal(sample.labels[2].nodeId, null);
          assert.deepEqual(sample.labels[2].owner, { kind: 'title', id: 'svg' });
          assert.equal(sample.labels[2].text, 'Diagram title');
          assert.deepEqual(sample.edges[0], {
            id: 'edge', source: 'a', target: 'a', start: { x: 110, y: 45 }, end: { x: 110, y: 55 },
          });
          assert.deepEqual(sample.unsupported, []);
          runInContext('rootPresent = false', context);
          await assert.rejects(core.sampleGeometry(page, selectors), /one root SVG/);
          runInContext('rootPresent = true; rootCount = 2', context);
          await assert.rejects(core.sampleGeometry(page, selectors), /exactly one root SVG/);
          runInContext('rootCount = 1; invalidTransform = true', context);
          await assert.rejects(core.sampleGeometry(page, selectors), /non-finite SVG transform/);
          runInContext('invalidTransform = false', context);
          const invalidMatrices = [
            ['missing matrix', 'null'],
            ['non-finite x translation', 'fixtureMatrix({ e: NaN })'],
            ['non-finite y translation', 'fixtureMatrix({ f: Infinity })'],
            ['singular matrix', 'fixtureMatrix({ a: 1, b: 2, c: 2, d: 4 })'],
            ['overflowing determinant', 'fixtureMatrix({ a: Number.MAX_VALUE, d: Number.MAX_VALUE })'],
            ['explicit non-2D flag', '({ ...fixtureMatrix(), is2D: false })'],
            ['inherited non-2D flag', 'Object.assign(Object.create({ get is2D() { return false; } }), fixtureMatrix())'],
            ['flag with wrong type', '({ ...fixtureMatrix(), is2D: "true" })'],
            ['inherited flag with wrong type', 'Object.assign(Object.create({ is2D: 1 }), fixtureMatrix())'],
            ['present undefined flag', '({ ...fixtureMatrix(), is2D: undefined })'],
          ];
          let matrixRejectionChecks = 0;
          for (const override of ['ctmOverride', 'screenOverride']) {
            for (const [description, expression] of invalidMatrices) {
              runInContext(override + ' = ' + expression, context);
              await assert.rejects(core.sampleGeometry(page, selectors), /SVG transform/, override + ': ' + description);
              matrixRejectionChecks++;
            }
            runInContext(override + ' = undefined', context);
          }
          runInContext('screenOverride = fixtureMatrix({ a: 2, b: 1, c: 0.5, d: 3 })', context);
          const affineSample = JSON.parse(JSON.stringify(await core.sampleGeometry(page, selectors)));
          assert.deepEqual(affineSample.viewport.polygon, [
            { x: 10, y: 20 }, { x: 410, y: 220 }, { x: 470, y: 580 }, { x: 70, y: 380 },
          ]);
          assert.deepEqual(affineSample.nodes[0].bounds, { minX: 10, minY: 20, maxX: 235, maxY: 270 });
          assert.deepEqual(affineSample.labels[0].bounds, { minX: 55, minY: 70, maxX: 182.5, maxY: 175 });
          assert.deepEqual(affineSample.edges[0], {
            id: 'edge', source: 'a', target: 'a', start: { x: 222.5, y: 195 }, end: { x: 227.5, y: 225 },
          });
          assert.deepEqual(affineSample.unsupported, []);
          runInContext('screenOverride = undefined', context);
          assert.equal(runInContext('typeof __name', context), 'undefined');
          assert.equal(modules.size, 1);
          const outsideFile = fileURLToPath(${JSON.stringify(coreUrl)}).split(path.sep).join('/');
          const denied = await fetch(new URL('/@fs/' + outsideFile, origin));
          assert.equal(denied.status, 403, 'The Vite filesystem allowlist must remain restricted.');
          process.stdout.write(JSON.stringify({
            sampled: true, rejectionChecks: 3, browserModules: modules.size, outsideRootStatus: denied.status,
            matrixApi: ${JSON.stringify(matrixApi)}, matrixRejectionChecks, affineMappingChecks: 1,
          }));
        } finally {
          await server?.close();
        }
      `
      );
      const result = spawnSync(
        process.execPath,
        ['--import', 'tsx', '--experimental-vm-modules', program],
        {
          // Resolve the same root tsx loader used by the hosted gate CLI.
          cwd: fileURLToPath(new URL('../../../', import.meta.url)),
          encoding: 'utf8',
          timeout: 30000,
        }
      );
      expect(result.error).toBeUndefined();
      expect(result.status, result.stderr).toBe(0);
      expect(JSON.parse(result.stdout)).toEqual({
        sampled: true,
        rejectionChecks: 3,
        matrixApi,
        matrixRejectionChecks: 20,
        affineMappingChecks: 1,
        browserModules: 1,
        outsideRootStatus: 403,
      });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }
);
