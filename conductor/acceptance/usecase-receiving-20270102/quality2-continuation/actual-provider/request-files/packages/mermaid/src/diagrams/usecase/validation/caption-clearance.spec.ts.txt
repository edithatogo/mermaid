// @vitest-environment node
import { createHash } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { BrowserManifest } from '../../../../../../skills/mermaid-diagram-synthesizer/scripts/lib/browser-contracts.js';
import { nativeExamples } from './native-examples.js';
import { bindCaptionModule, captionManifest } from './verify-actor-caption-clearance.js';

const production = (): BrowserManifest => ({
  schemaVersion: 1,
  diagramId: 'usecase',
  browser: {
    module: 'candidate.mjs',
    fixtures: nativeExamples.map((fixture) => ({
      ...fixture,
      expectedLabels: [...fixture.expectedLabels],
    })),
  },
});

describe('required actor-caption production regression binding', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), 'usecase-caption-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('changes only the native basic direction and keeps all independent expected labels', () => {
    const original = production();
    const manifest = captionManifest(original);
    expect(manifest.browser.fixtures).toHaveLength(1);
    expect(manifest.browser.fixtures[0]).toEqual({
      ...nativeExamples[0],
      id: '01-basic-use-cases-TB',
      source: nativeExamples[0].source.replace('direction LR', 'direction TB'),
    });
    expect(original.browser.fixtures[0]).toEqual(nativeExamples[0]);
    expect(manifest.browser.fixtures[0].expectedLabels).toEqual([
      'Customer',
      'Administrator',
      'Browse catalog',
      'Place order',
      'Manage catalog',
    ]);
  });

  it.each(['absent', 'missing actor', 'missing expectation'])(
    'rejects a weakened %s fixture',
    (change) => {
      const manifest = production();
      const fixture = manifest.browser.fixtures[0];
      if (change === 'absent') {
        manifest.browser.fixtures = manifest.browser.fixtures.slice(1);
      } else if (change === 'missing actor') {
        fixture.source = fixture.source.replace('actor Admin("Administrator")', '');
      } else {
        fixture.expectedLabels = fixture.expectedLabels?.slice(1);
      }
      expect(() => captionManifest(manifest)).toThrow('unchanged native basic production fixture');
    }
  );

  it('binds the current candidate bytes and rejects a later edit or another equal-byte entry', async () => {
    const bytes = 'export default { initialize() {}, render() {} };\n';
    const hash = createHash('sha256').update(bytes).digest('hex');
    await writeFile(path.join(root, 'candidate.mjs'), bytes);
    await writeFile(path.join(root, 'other.mjs'), bytes);
    const snapshot = {
      schemaVersion: 1,
      build: {
        tool: 'esbuild',
        version: 'unit',
        optionsHash: hash,
        sourceRevision: 'native-candidate',
      },
      entry: 'candidate.mjs',
      outputs: {
        'candidate.mjs': {
          bytes: Buffer.byteLength(bytes),
          sha256: hash,
          imports: [],
          modules: [],
        },
      },
    };
    await writeFile(path.join(root, 'snapshot.json'), JSON.stringify(snapshot));
    const manifest = production();
    manifest.bundle = {
      baseline: 'baseline.json',
      candidate: 'snapshot.json',
      diagramModule: 'usecaseDiagram.ts',
      detectorModule: 'usecaseDetector.ts',
    };
    expect(await bindCaptionModule(root, manifest)).toMatchObject({
      moduleSha256: hash,
      candidateSnapshot: 'snapshot.json',
      sourceRevision: 'native-candidate',
    });
    manifest.browser.module = 'other.mjs';
    await expect(bindCaptionModule(root, manifest)).rejects.toThrow(
      'differs from the captured candidate entry'
    );
    manifest.browser.module = 'candidate.mjs';
    await writeFile(path.join(root, 'candidate.mjs'), bytes + '// changed\n');
    await expect(bindCaptionModule(root, manifest)).rejects.toThrow(
      'changed after candidate capture'
    );
  });
});
