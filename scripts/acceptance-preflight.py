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
        binary = os.environ.get('CHROMIUM_EXECUTABLE_PATH') or shutil.which('chromium') or shutil.which('google-chrome')
        if not binary:
            blockers.append('No Chromium executable was found for a real browser probe.')
            browser = 'missing'
        else:
            try:
                probe = subprocess.run([binary, '--headless', '--no-sandbox', '--disable-gpu',
                                        '--disable-dev-shm-usage', '--disable-background-networking',
                                        '--dump-dom', 'data:text/html,%3Chtml%3E%3Cbody%3Ebrowser-ok%3C/body%3E%3C/html%3E'],
                                       capture_output=True, text=True, timeout=8, check=False)
                if probe.returncode == 0 and 'browser-ok' in probe.stdout:
                    browser = 'smoke_pass'
                else:
                    browser = 'smoke_fail'
                    blockers.append('Chromium process or page rendering failed; inspect the browser runner.')
            except (OSError, subprocess.TimeoutExpired):
                browser = 'smoke_blocked'
                blockers.append('Chromium could not complete a real page within eight seconds.')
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
