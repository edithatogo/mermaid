#!/usr/bin/env python3
"""Compute/check the exact SHA-256 manifest consumed by apply-overlay.py.

The manifest itself is excluded to avoid a recursive checksum. The source list
uses Git's tracked and nonignored untracked files, so new task files are not
silently omitted. No symlink or out-of-root source is admitted.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import subprocess
import sys


def collect(root: Path) -> dict:
    location = subprocess.run(['git', '-C', str(root), 'rev-parse', '--show-toplevel'],
                              text=True, capture_output=True, timeout=12, check=True)
    if Path(location.stdout.strip()).resolve() != root:
        raise ValueError('Manifest root must be the actual Git repository root')
    names = subprocess.run(['git', '-C', str(root), 'ls-files', '--cached', '--others',
                            '--exclude-standard', '-z'], capture_output=True,
                           timeout=20, check=True).stdout
    files = []
    for item in sorted(set(names.split(b'\x00'))):
        if not item:
            continue
        relative = item.decode('utf8')
        if relative == 'files-manifest.json':
            continue
        file = root / relative
        if not file.resolve().is_relative_to(root) or file.is_symlink() or not file.is_file():
            raise ValueError(f'Unsafe manifest source (missing, linked, or escaping): {relative}')
        if any(ancestor.is_symlink() for ancestor in file.parents if ancestor != root and root in ancestor.parents):
            raise ValueError(f'Linked source parent is forbidden: {relative}')
        content = file.read_bytes()
        files.append({'path': relative, 'bytes': len(content),
                      'sha256': hashlib.sha256(content).hexdigest()})
    return {'schemaVersion': 1, 'files': files}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument('--check', action='store_true')
    mode.add_argument('--write', action='store_true')
    args = parser.parse_args()
    root = args.root.resolve()
    target = root / 'files-manifest.json'
    try:
        if target.is_symlink():
            raise ValueError('Manifest destination is a symbolic link')
        current = collect(root)
        before = None
        if target.is_file():
            try:
                before = json.loads(target.read_text(encoding='utf8'))
            except (json.JSONDecodeError, UnicodeError):
                before = None
        changed = current != before
        if args.write and changed:
            staged = target.with_suffix('.json.tmp')
            if staged.exists() or staged.is_symlink():
                raise ValueError('Manifest temporary destination already exists')
            staged.write_text(json.dumps(current, indent=2) + '\n', encoding='utf8')
            staged.replace(target)
        status = 'written' if args.write else ('stale' if changed else 'current')
        print(json.dumps({'schemaVersion': 1, 'status': status,
                          'files': len(current['files']), 'changed': changed}))
        return 2 if status == 'stale' else 0
    except (OSError, ValueError, subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
        print(json.dumps({'schemaVersion': 1, 'status': 'blocked', 'reason': str(error)}))
        return 2


if __name__ == '__main__':
    sys.exit(main())
