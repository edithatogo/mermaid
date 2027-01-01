import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { constants, runInNewContext } from 'node:vm';
import type { Page } from '@playwright/test';
import { afterEach, describe, expect, it } from 'vitest';
import { loadBrowserRuntime } from '../scripts/lib/browser-core.js';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  );
});

// Exercise Playwright's serialization boundary without a Chromium installation.
// Native ESM loading happens in an isolated VM realm with no Vitest import helpers.
// Geometry, rendering, and security still require the live Chromium test suite.
function serializedEvaluator() {
  const browserWindow: Pick<Window, '__conductorMermaid'> = {};
  const page: Pick<Page, 'evaluate'> = {
    evaluate<R>(
      expression: string | ((argument: never) => R | Promise<R>),
      argument?: unknown
    ): Promise<R> {
      const source =
        typeof expression === 'string'
          ? expression
          : `(${expression.toString()})(${JSON.stringify(argument)})`;
      return Promise.resolve(
        runInNewContext(
          source,
          { window: browserWindow },
          { importModuleDynamically: constants.USE_MAIN_CONTEXT_DEFAULT_LOADER }
        )
      );
    },
  };
  return { page, browserWindow };
}

describe('serialized browser runtime loading', () => {
  it('loads a real native module without host transformation helpers', async () => {
    const { page, browserWindow } = serializedEvaluator();
    const moduleUrl = new URL('./fixtures/browser/fixture-runtime.mjs', import.meta.url).href;
    await loadBrowserRuntime(page, moduleUrl);
    const runtime = browserWindow.__conductorMermaid;
    expect(runtime).toBeDefined();
    if (!runtime) {
      throw new Error('Expected the fixture runtime to be loaded.');
    }
    runtime.initialize({ look: 'classic', theme: 'default' });
    expect((await runtime.render('loader', 'fixture')).svg).toContain(
      'role="graphics-document document"'
    );
  });

  it.each([
    ['missing-default', 'export const runtime = {};'],
    ['missing-initialize', 'export default { render() {} };'],
    ['missing-render', 'export default { initialize() {} };'],
  ])('rejects an incompatible %s module', async (name, source) => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'browser-runtime-'));
    directories.push(root);
    const filename = path.join(root, `${name}.mjs`);
    await writeFile(filename, source);
    const { page, browserWindow } = serializedEvaluator();
    await expect(loadBrowserRuntime(page, pathToFileURL(filename).href)).rejects.toThrow(
      'Browser module must default-export Mermaid-compatible initialize() and render().'
    );
    expect(browserWindow.__conductorMermaid).toBeUndefined();
  });

  it('propagates a native module load failure', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'browser-runtime-'));
    directories.push(root);
    const { page, browserWindow } = serializedEvaluator();
    await expect(
      loadBrowserRuntime(page, pathToFileURL(path.join(root, 'missing.mjs')).href)
    ).rejects.toThrow('Cannot find module');
    expect(browserWindow.__conductorMermaid).toBeUndefined();
  });
});
