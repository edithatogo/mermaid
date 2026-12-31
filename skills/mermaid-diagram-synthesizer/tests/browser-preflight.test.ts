import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const directories: string[] = [];
afterEach(async () => {
  await Promise.all(
    directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  );
});

// A launch fixture exercises the real Python -> Node boundary and import-time cwd.
// This does not constitute a real Chromium or provider acceptance result.
describe('preflight browser configuration context', () => {
  it.each([
    ['canonical relative path', 'tools/browser', '', ''],
    ['legacy relative path', '', 'tools/browser', ''],
    ['managed cache relative path', '', '', 'browser-cache'],
  ])('%s', async (_name, canonical, legacy, managed) => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'preflight browser '));
    directories.push(root);
    const harness = path.join(root, 'skills/mermaid-diagram-synthesizer');
    await mkdir(path.join(harness, 'scripts/lib'), { recursive: true });
    await mkdir(path.join(root, 'tools'));
    await mkdir(path.join(root, 'browser-cache'));
    await writeFile(path.join(root, 'tools/browser'), 'fixture-only');
    await writeFile(path.join(harness, 'package.json'), '{"type":"module"}');
    await symlink(
      fileURLToPath(new URL('../node_modules', import.meta.url)),
      path.join(harness, 'node_modules'),
      'junction'
    );
    await writeFile(
      path.join(harness, 'scripts/lib/browser-core.ts'),
      `import assert from 'node:assert/strict';
import { existsSync, writeFileSync } from 'node:fs';
assert.equal(process.cwd(), process.env.CONDUCTOR_PREFLIGHT_FIXTURE_ROOT);
const selected = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH ||
  process.env.CHROMIUM_EXECUTABLE_PATH || process.env.PLAYWRIGHT_BROWSERS_PATH;
assert.ok(existsSync(selected));
export async function launchBrowser() {
  return {
    async newPage() {
      return {
        async goto() {},
        locator() { return { async innerText() { return 'browser-ok'; } }; },
      };
    },
    async close() { writeFileSync('browser-closed.txt', 'closed'); },
  };
}
`
    );
    const result = spawnSync(
      'python3',
      [
        '-c',
        `import importlib.util, json, sys
from pathlib import Path
spec = importlib.util.spec_from_file_location('preflight', sys.argv[1])
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
result = module.probe_browser(Path(sys.argv[2]))
print(json.dumps({'fixtureOnly': True, 'browser': result[0], 'error': result[1]}))
sys.exit(0 if result == ('smoke_pass', None) else 1)
`,
        fileURLToPath(new URL('../../../scripts/acceptance-preflight.py', import.meta.url)),
        root,
      ],
      {
        encoding: 'utf8',
        timeout: 12000,
        env: {
          ...process.env,
          CONDUCTOR_PREFLIGHT_FIXTURE_ROOT: root,
          PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH: canonical,
          CHROMIUM_EXECUTABLE_PATH: legacy,
          PLAYWRIGHT_BROWSERS_PATH: managed,
        },
      }
    );
    expect(result.error).toBeUndefined();
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(await readFile(path.join(root, 'browser-closed.txt'), 'utf8')).toBe('closed');
  });
});
