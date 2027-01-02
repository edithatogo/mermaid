import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  defaultSelectors,
  validateBrowserManifest,
} from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/browser-contracts.js';
import { CarepathDb } from '../carepathDb.js';
import { carepath } from '../carepathDetector.js';
import { createCarepathParser } from '../parser/carepath.chevrotain.js';

const directory = dirname(fileURLToPath(import.meta.url));
const manifest = (): unknown =>
  JSON.parse(readFileSync(resolve(directory, 'manifest.json'), 'utf8'));

const parse = (source: string) => {
  const db = new CarepathDb();
  createCarepathParser(db).parse(source);
  return db.snapshot();
};

describe('Carepath production browser fixture contract', () => {
  it('uses public beta fixtures without changing their legacy internal graph models', () => {
    const { browser } = validateBrowserManifest(manifest());
    const sources = [
      ...browser.fixtures.map(({ source }) => source),
      ...(browser.securityInputs ?? []),
    ];
    for (const source of sources) {
      expect(carepath.detector(source)).toBe(true);
      // The public detector admits leading comments and blank lines. Replace
      // only its exact header line, preserving every other supplied fixture byte.
      const legacy = source.replace(/^([\t ]*)carepath-beta(?=[\t ]*(?:%%|$))/m, '$1carepath');
      expect(legacy).not.toBe(source);
      expect(carepath.detector(legacy)).toBe(false);
      expect(parse(source)).toEqual(parse(legacy));
    }
  });

  it('retains grammar thresholds and audits every visible label and containing shape', () => {
    const input = manifest();
    expect(input).toMatchObject({
      schemaVersion: 1,
      diagramId: 'carepath',
      grammar: {
        adapter: 'packages/mermaid/src/diagrams/carepath/validation/adapter.ts',
        cases: 1000,
        maxParseMs: 15,
        timeoutMs: 60000,
      },
    });
    const { browser } = validateBrowserManifest(input);
    // The controller replaces this module with its captured production entry.
    expect(browser.module.endsWith('/mermaid.esm.min.mjs')).toBe(true);
    expect(browser.module).not.toContain('/tests/fixtures/');
    expect(browser.geometry).toEqual({
      ...defaultSelectors,
      shapeSelector: 'rect.carepath-box',
    });
    expect(browser.fixtures.length).toBeGreaterThanOrEqual(8);
    expect(new Set(browser.fixtures.map((fixture) => fixture.source)).size).toBe(
      browser.fixtures.length
    );
  });

  it('sets graph audit counts and exact text from independently specified production graphs', () => {
    const { browser } = validateBrowserManifest(manifest());
    const expected = [
      { id: 'ordinary', steps: 3, edges: 2, labels: 6 },
      { id: 'long-multiline-unicode', steps: 2, edges: 1, labels: 4 },
      { id: 'cycles-parallel-disconnected', steps: 4, edges: 5, labels: 10 },
      { id: 'literal-roundtrip', steps: 2, edges: 1, labels: 4 },
      { id: 'basic', steps: 3, edges: 2, labels: 6 },
      { id: 'graph-features', steps: 3, edges: 4, labels: 8 },
      { id: 'wide-title', steps: 1, edges: 0, labels: 2 },
      { id: 'unicode-multiline', steps: 2, edges: 1, labels: 4 },
    ];
    for (const required of expected) {
      const fixture = browser.fixtures.find(({ id }) => id === required.id);
      if (!fixture) {
        throw new Error(`Missing required carepath fixture ${required.id}.`);
      }
      const model = parse(fixture.source);
      expect(model.nodes).toHaveLength(required.steps);
      expect(model.edges).toHaveLength(required.edges);
      expect(model.title.trim()).not.toBe('');
      expect(model.accTitle.trim()).not.toBe('');
      expect(model.accDescr.trim()).not.toBe('');
      expect([...model.nodes, ...model.edges].every(({ label }) => label.trim())).toBe(true);
      // Graph nodes are distinct from filled edge/title label containers; every
      // step, nonempty transition label and title remains independently audited.
      expect(fixture.minNodes).toBe(required.steps);
      expect(fixture.minLabels).toBe(required.labels);
      expect(fixture.minEdges).toBe(required.edges);
      const expectedLabels = [
        ...model.nodes.map(({ label }) => label),
        ...model.edges.map(({ label }) => label).filter(Boolean),
        model.title,
      ].map((label) => label.replace(/\r\n?/g, '\n'));
      // The SVG text spans retain normalized LF characters in actual textContent.
      expect(fixture).toMatchObject({ expectedLabels });
    }
  });

  it('requires literal directive-looking and legacy entity-like text to round trip', () => {
    const { browser } = validateBrowserManifest(manifest());
    const fixture = browser.fixtures.find(({ id }) => id === 'literal-roundtrip');
    expect(fixture).toBeDefined();
    const model = parse(fixture!.source);
    const labels = [model.title, ...model.nodes.map(({ label }) => label), model.edges[0].label];
    for (const literal of ['%%{wrap}%%', '%%{note}%%', '¶ß', 'ﬂ°°65¶ß', '#65;', '#name;']) {
      expect(labels.some((label) => label.includes(literal))).toBe(true);
    }
  });

  it('covers multiline Unicode title, step and transition labels plus non-tree topology', () => {
    const { browser } = validateBrowserManifest(manifest());
    const long = parse(browser.fixtures.find(({ id }) => id === 'long-multiline-unicode')!.source);
    for (const value of [long.title, long.nodes[0].label, long.edges[0].label]) {
      expect(value).toContain('\n');
      expect([...value].some((character) => character.codePointAt(0)! > 127)).toBe(true);
    }
    expect(long.nodes[0].label.length).toBeGreaterThan(80);
    expect(long.edges[0].label.length).toBeGreaterThan(80);

    const cyclic = parse(
      browser.fixtures.find(({ id }) => id === 'cycles-parallel-disconnected')!.source
    );
    expect(cyclic.edges.map(({ source, target }) => [source, target])).toEqual([
      ['draft', 'check'],
      ['draft', 'check'],
      ['check', 'draft'],
      ['check', 'check'],
      ['check', 'archive'],
    ]);
    expect(cyclic.nodes.some(({ id }) => id === 'detached')).toBe(true);
    expect(cyclic.edges.some(({ source, target }) => [source, target].includes('detached'))).toBe(
      false
    );
  });

  it('keeps required security categories as parseable inert labels and identifiers', () => {
    const { browser } = validateBrowserManifest(manifest());
    const sources = browser.securityInputs ?? [];
    expect(sources).toHaveLength(7);
    expect(sources.some((source) => /<img\b[^>]*\bonerror\s*=/i.test(source))).toBe(true);
    expect(sources.some((source) => /javascript\s*:/i.test(source))).toBe(true);
    expect(sources.some((source) => source.includes('__proto__'))).toBe(true);
    const models = sources.map(parse);
    expect(models[0].nodes[0].label).toBe('<img onerror="">');
    expect(models[1].nodes[0].label).toBe('javascript:');
    expect(models[2].nodes.map(({ id }) => id)).toEqual(['__proto__', 'constructor']);
    expect(models[3].nodes[0].label).toBe("Literal <img src=x onerror='void 0'>");
    expect(models[4].nodes[0].label).toBe('Literal javascript:void(0) text');
    expect(models[5].nodes.map(({ id }) => id)).toEqual(['__proto__', 'constructor']);
    expect(models[6].nodes).toEqual([{ id: 'literal', label: '<img src=x onerror=alert(1)>' }]);
    expect(models.every((model) => model.nodes.length > 0)).toBe(true);
  });

  it('parses every published syntax example through the production parser', () => {
    const documentation = readFileSync(
      resolve(directory, '../../../docs/syntax/carepath.md'),
      'utf8'
    );
    const examples = [...documentation.matchAll(/```mermaid-example\n([\S\s]*?)\n```/g)];
    expect(examples.length).toBeGreaterThanOrEqual(3);
    for (const example of examples) {
      expect(carepath.detector(example[1])).toBe(true);
      expect(parse(example[1]).nodes.length).toBeGreaterThan(0);
    }
  });
});
