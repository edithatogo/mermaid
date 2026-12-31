#!/usr/bin/env python3
"""Fail-closed readiness check; does not qualify any Mermaid diagram."""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys


def probe_browser(root: Path) -> tuple[str, str | None]:
    """Exercise the runner's browser selection without invoking a provider."""
    source = r"""
// Normal Node exit runs Playwright's child-process cleanup before the outer deadline.
const deadline = setTimeout(() => process.exit(1), 7000);
try {
  const moduleUrl = new URL('./scripts/lib/browser-core.ts', import.meta.url);
  process.chdir(process.argv[1]);
  const { launchBrowser } = await import(moduleUrl.href);
  const browser = await launchBrowser(5000);
  try {
    const page = await browser.newPage();
    await page.goto('data:text/html,%3Chtml%3E%3Cbody%3Ebrowser-ok%3C/body%3E%3C/html%3E', {
      waitUntil: 'load', timeout: 1000,
    });
    if (await page.locator('body').innerText({ timeout: 1000 }) !== 'browser-ok') {
      throw new Error('Browser smoke page did not render the expected body.');
    }
  } finally {
    await browser.close();
  }
  process.stdout.write('browser-ok\n');
} finally {
  clearTimeout(deadline);
}
"""
    try:
        probe = subprocess.run(
            ['node', '--import', 'tsx', '--input-type=module', '--eval', source, str(root.resolve())],
            cwd=root / 'skills/mermaid-diagram-synthesizer',
            capture_output=True, text=True, timeout=8, check=False,
        )
        if probe.returncode == 0 and probe.stdout.strip() == 'browser-ok':
            return 'smoke_pass', None
        return 'smoke_fail', 'Playwright Chromium process or page rendering failed; inspect the browser runner.'
    except (OSError, subprocess.TimeoutExpired):
        return 'smoke_blocked', 'Playwright Chromium could not complete a real page within eight seconds.'


def inspect(root: Path, diagram: str) -> dict:
    blockers: list[str] = []
    provider_ok = False
    worker = os.environ.get('CONDUCTOR_WORKER_COMMAND', '')
    if worker.strip():
        try:
            argv = json.loads(worker)
            provider_ok = (isinstance(argv, list) and bool(argv) and
                           all(isinstance(part, str) and part for part in argv) and
                           shutil.which(argv[0]) is not None)
        except (ValueError, TypeError):
            provider_ok = False
        if not provider_ok:
            blockers.append('CONDUCTOR_WORKER_COMMAND requires a JSON argv array with a resolvable executable.')
    else:
        model = os.environ.get('CONDUCTOR_MODEL', '')
        provider_ok = bool(os.environ.get('GEMINI_API_KEY')) and bool(re.fullmatch(r'[a-zA-Z0-9._-]+', model))
    if not provider_ok:
        blockers.append('An authorized synthesis worker or a valid Gemini key and model are required.')
    if not re.fullmatch(r'[a-z][a-z0-9_-]{1,39}', diagram):
        blockers.append('Diagram id must use the production two-to-forty-character safe identifier.')
    package = root / 'packages/mermaid/package.json'
    if not package.is_file():
        blockers.append('An actual Mermaid checkout with packages/mermaid/package.json is required.')
    else:
        try:
            if json.loads(package.read_text(encoding='utf8')).get('name') != 'mermaid':
                blockers.append('Target package is not Mermaid.')
        except ValueError:
            blockers.append('Target Mermaid package metadata is malformed.')
    for path, reason in (
        ('conductor/index.md', 'Conductor project index is absent.'),
        ('.agents/plugins/conductor/plugin.json', 'Pinned Conductor plugin is not installed.'),
        ('.agents/conductor-gemini-bridge/gemini-extension.json', 'Gemini bridge is not installed.'),
        ('skills/mermaid-diagram-synthesizer/node_modules/.package-lock.json', 'Harness npm ci has not completed.'),
        ('node_modules/.modules.yaml', 'Mermaid pnpm dependencies have not been installed.'),
    ):
        file = root / path
        if file.is_symlink() or not file.is_file():
            blockers.append(reason)
    if not shutil.which('pnpm'):
        blockers.append('pnpm executable is not available.')
    if not shutil.which('node'):
        blockers.append('Node.js executable is not available.')
    browser = 'not_executed'
    if not blockers:
        browser, error = probe_browser(root)
        if error:
            blockers.append(error)
    return {'schemaVersion': 1, 'status': 'blocked' if blockers else 'ready',
            'diagram': diagram, 'providerConfigured': provider_ok, 'browser': browser,
            'blockers': blockers,
            'limitations': ['Ready means prerequisites are present, not that grammar, SVG, quality or bundle gates passed.']}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path.cwd())
    parser.add_argument('--diagram', required=True)
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    result = inspect(args.root.resolve(), args.diagram)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(result, indent=2) + '\n', encoding='utf8')
    print(json.dumps(result, indent=2))
    return 2 if result['status'] == 'blocked' else 0


if __name__ == '__main__':
    sys.exit(main())
