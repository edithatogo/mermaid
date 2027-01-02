import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  applyProposal,
  assertAllowedPath,
  currentStageFiles,
  sha256,
} from '../scripts/lib/worker.js';

const roots: string[] = [];
const prefix = 'packages/mermaid/src/diagrams/sample/';

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('Existing production grammar transaction', () => {
  it.each(['sampleDiagram.ts', 'sample.parser.spec.ts', 'sampleIsolation.spec.ts'])(
    'permits same-diagram factory integration and tests only in explicit mode: %s',
    (filename) => {
      expect(() => assertAllowedPath('sample', 'grammar', prefix + filename)).toThrow();
      expect(() => assertAllowedPath('sample', 'grammar', prefix + filename, true)).not.toThrow();
    }
  );

  it.each([
    prefix + 'sampleRenderer.ts',
    prefix + 'sampleDetector.ts',
    prefix + 'styles.ts',
    'packages/mermaid/src/diagram-api/diagram-orchestration.ts',
    'packages/mermaid/src/diagrams/other/otherDiagram.ts',
    prefix + '../other/other.spec.ts',
  ])('retains grammar-stage source boundaries for %s', (filename) => {
    expect(() => assertAllowedPath('sample', 'grammar', filename, true)).toThrow();
  });

  it('supplies exact definition/test inputs and enforces their content preconditions', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'production-worker-'));
    roots.push(root);
    const filename = prefix + 'sampleDiagram.ts';
    const old = 'export const diagram = existingDefinition;\n';
    await mkdir(path.dirname(path.join(root, filename)), { recursive: true });
    await writeFile(path.join(root, filename), old);
    expect(await currentStageFiles(root, 'sample', 'grammar')).toEqual([]);
    expect(await currentStageFiles(root, 'sample', 'grammar', true)).toEqual([
      { path: filename, content: old, sha256: sha256(old) },
    ]);
    const proposal = {
      summary: 'Bind the existing definition to an instance factory.',
      files: [
        {
          path: filename,
          content: 'export const diagram = factoryDefinition;\n',
          previousSha256: sha256(old),
        },
      ],
    };
    await expect(applyProposal(root, 'sample', 'grammar', proposal)).rejects.toThrow();
    await expect(applyProposal(root, 'sample', 'grammar', proposal, true)).resolves.toEqual([
      filename,
    ]);
    expect(await readFile(path.join(root, filename), 'utf8')).toBe(proposal.files[0].content);
    await expect(applyProposal(root, 'sample', 'grammar', proposal, true)).rejects.toThrow(/Stale/);
  });
});
