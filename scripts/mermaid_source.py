#!/usr/bin/env python3
"""Fail-closed verification of a real Mermaid Git checkout before installation.

A directory with the correct package name is insufficient. The pinned source
commit must be an ancestor of the worktree's HEAD and contain the expected
Mermaid entrypoints. This is source/ancestry assurance, not a clean-tree or
production-test qualification.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import subprocess
import sys

MERMAID_REVISION = '7a027f757cbecf87d93cb7da591506b66f6f134d'
SOURCE_PATHS = (
    'package.json',
    'pnpm-lock.yaml',
    'packages/mermaid/package.json',
    'packages/mermaid/src/diagram-api/types.ts',
    'packages/mermaid/src/diagram-api/diagram-orchestration.ts',
    'packages/mermaid/src/diagrams/common/parser/runChevrotainParse.ts',
)


def git(root: Path, *args: str) -> subprocess.CompletedProcess[str]:
    try:
        return subprocess.run(['git', '-C', str(root), *args], text=True,
                              capture_output=True, timeout=12, check=False)
    except (OSError, subprocess.TimeoutExpired) as error:
        return subprocess.CompletedProcess(args, 127, '', str(error))


def verify_mermaid_checkout(root: Path, *, expected_pin: str = MERMAID_REVISION) -> list[str]:
    """Return independently actionable failures; an empty list is preflight success."""
    root = root.resolve()
    issues = []
    top = git(root, 'rev-parse', '--show-toplevel')
    if top.returncode != 0 or not top.stdout.strip() or Path(top.stdout.strip()).resolve() != root:
        return ['Target must be the root of an existing Git worktree; refusing git init.']
    for relative, name in (('package.json', 'mermaid-monorepo'),
                           ('packages/mermaid/package.json', 'mermaid')):
        file = root / relative
        if file.is_symlink() or not file.is_file() or not file.resolve().is_relative_to(root):
            issues.append(f'Missing or unsafe actual Mermaid manifest: {relative}')
            continue
        try:
            if json.loads(file.read_text(encoding='utf8')).get('name') != name:
                issues.append(f'Unexpected package name in {relative} (expected {name})')
        except (ValueError, OSError):
            issues.append(f'Unparseable Mermaid manifest: {relative}')
    pin = git(root, 'cat-file', '-e', f'{expected_pin}^{{commit}}')
    if pin.returncode != 0:
        issues.append(f'Mermaid pinned commit is missing from local Git objects: {expected_pin}')
        return issues
    ancestor = git(root, 'merge-base', '--is-ancestor', expected_pin, 'HEAD')
    if ancestor.returncode != 0:
        issues.append(f'Pinned Mermaid revision {expected_pin} is not an ancestor of HEAD')
    for relative in SOURCE_PATHS:
        check = git(root, 'cat-file', '-e', f'{expected_pin}:{relative}')
        if check.returncode != 0:
            issues.append(f'Missing required source in pinned Mermaid revision: {relative}')
        file = root / relative
        if file.is_symlink() or not file.is_file() or not file.resolve().is_relative_to(root):
            issues.append(f'Missing or unsafe source in current worktree: {relative}')
    return issues


def submodule_is_clean(plugin: Path) -> bool:
    """Reject edited, staged, or untracked plugin content despite a correct HEAD."""
    status = git(plugin, 'status', '--porcelain=v1', '--untracked-files=all')
    return status.returncode == 0 and not status.stdout.strip()


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path.cwd())
    args = parser.parse_args()
    issues = verify_mermaid_checkout(args.root)
    print(json.dumps({'schemaVersion': 1, 'status': 'blocked' if issues else 'verified',
                      'pinnedRevision': MERMAID_REVISION, 'diagnostics': issues}, indent=2))
    return 2 if issues else 0


if __name__ == '__main__':
    sys.exit(main())
