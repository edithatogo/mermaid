// @vitest-environment node
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { nativeExamples } from './native-examples.js';

const manifest = JSON.parse(
  readFileSync(fileURLToPath(new URL('./manifest.json', import.meta.url)), 'utf8')
);

describe('production browser qualification inputs', () => {
  it.each(nativeExamples)(
    'retains independently declared native $id source, text and count contracts',
    (example) => {
      expect(
        manifest.browser.fixtures.find((fixture: { id: string }) => fixture.id === example.id)
      ).toEqual(example);
    }
  );

  it.each(['03-actor-variants', '08-json-table'])(
    'preserves the native %s source and appends accessibility metadata',
    (id) => {
      const source = readFileSync(
        fileURLToPath(
          new URL(`../../../../../../e2e/diagrams/usecase/nightly-check/${id}.mmd`, import.meta.url)
        ),
        'utf8'
      ).trimEnd();
      const fixture = manifest.browser.fixtures.find((entry: { id: string }) => entry.id === id);
      expect(fixture.source.startsWith(source + '\n')).toBe(true);
      expect(fixture.source.slice(source.length)).toMatch(
        /^\naccTitle: [^\n]+\naccDescr: [^\n]+\n$/
      );
      expect(fixture.expectedLabels.length).toBe(fixture.minLabels);
    }
  );

  it('uses the native HTML-hosted business source in its equivalent direct API form', () => {
    const encoded = readFileSync(
      fileURLToPath(
        new URL(
          '../../../../../../e2e/diagrams/usecase/nightly-check/09-business-and-stereotypes.mmd',
          import.meta.url
        )
      ),
      'utf8'
    ).trimEnd();
    // The native viewer assigns innerHTML before mermaid.run; render() receives decoded DSL.
    const decoded = encoded.replaceAll('&lt;', '<').replaceAll('&gt;', '>');
    const fixture = manifest.browser.fixtures.find(
      (entry: { id: string }) => entry.id === '09-business-and-stereotypes'
    );
    expect(fixture.source.startsWith(decoded + '\n')).toBe(true);
    expect(fixture.expectedLabels).toEqual([
      '«Employee»',
      'Sales agent',
      'Broker',
      '«Core»',
      'Prepare quote',
      '«Record»Archive quote',
    ]);
  });

  it('covers real HTML labels, boundary nodes, long text, Unicode and the visible title', () => {
    expect(manifest.browser.geometry).toEqual({
      nodeSelector: '[data-node-id]',
      labelSelector: 'text, [data-audit-html-label]',
    });
    const fixture = manifest.browser.fixtures.find(
      (entry: { id: string }) => entry.id === 'long-and-unicode-labels'
    );
    expect(fixture.expectedLabels).toEqual([
      'Customer account administrator responsible for international catalogue access and scheduled order management',
      'Review the complete catalogue availability and delivery preferences before approving a recurring international order',
      'Zoë — Αθήνα — 東京',
      'Réviser le catalogue — Δοκιμή — 注文',
      'International account review',
    ]);
    expect(fixture.source).toContain('title: International account review');
    for (const label of fixture.expectedLabels.slice(0, 4)) {
      expect(fixture.source).toContain(label);
    }
    expect(fixture.source).toContain('accTitle: Long and Unicode labels');
    expect(fixture.source).toContain(
      'accDescr: Long labels and non-ASCII labels remain visible and accessible'
    );
  });
});
