#!/usr/bin/env python3
"""Verify Conductor project wiring without treating an overlay as an installation.

Exit 0 means the selected scope is structurally ready; exit 2 means blocked.
This does not replace parser, browser, build, or production diagram acceptance.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path
import re
import subprocess

from mermaid_source import verify_mermaid_checkout, submodule_is_clean

SUBMODULE_PATH = '.agents/plugins/conductor'
SUBMODULE_URL = 'https://github.com/gemini-cli-extensions/conductor.git'
SUBMODULE_PIN = '6e8f9a860bcdd6a2c423473c12e745200688c633'
TRACK_RE = re.compile(r'^- \[([ x~])\] \*\*Track: ([a-z][a-z0-9_]*)\*\*', re.M)
SKILLS = ('conductor-status', 'conductor-implement', 'conductor-review',
          'conductor-revert', 'conductor-new-track', 'conductor-setup')
COMMANDS = ('status', 'implement', 'review', 'revert', 'newTrack', 'setup')
CORE = ('conductor/index.md', 'conductor/product.md', 'conductor/requirements.md',
        'conductor/design.md', 'conductor/workflow.md', 'conductor/tech-stack.md',
        'conductor/product-guidelines.md', 'conductor/tracks.md',
        'conductor/task-catalog.json', 'conductor/tasks/README.md',
        'scripts/conductor-task.py', 'scripts/generate-task-pages.py',
        'scripts/acceptance-preflight.py', 'scripts/verify-production-acceptance.py',
        'conductor/ast-contracts.json', 'conductor/capabilities.json',
        'conductor/code_styleguides/chevrotain-parser.md',
        'conductor/code_styleguides/db-state-isolation.md',
        'conductor/code_styleguides/d3-rough-renderer.md',
        'scripts/bootstrap-conductor.sh', 'scripts/build-gemini-bridge.py',
        'scripts/apply-overlay.py', 'scripts/mermaid_source.py',
        'skills/mermaid-diagram-synthesizer/SKILL.md')


def parse_registry(content: str) -> dict[str, str]:
    """Parse upstream conductor-status-compatible track entries."""
    result = {}
    for marker, name in TRACK_RE.findall(content):
        if name in result:
            raise ValueError(f'Duplicate canonical registry entry for {name}')
        result[name] = {'x': 'completed', '~': 'in_progress', ' ': 'pending'}[marker]
    return result


def registered_gitlink(root: Path) -> bool:
    """Require a stage-zero, mode 160000 index entry, not a copied plugin folder."""
    try:
        result = subprocess.run(
            ['git', '-C', str(root), 'ls-files', '--stage', '--', SUBMODULE_PATH],
            capture_output=True, text=True, timeout=10, check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return False
    if result.returncode != 0:
        return False
    lines = result.stdout.splitlines()
    if len(lines) != 1 or '\t' not in lines[0]:
        return False
    metadata, file = lines[0].split('\t', 1)
    parts = metadata.split()
    return (file == SUBMODULE_PATH and len(parts) == 3 and parts[0] == '160000'
            and parts[2] == '0' and parts[1] == SUBMODULE_PIN)


def pinned_submodule_registration(root: Path) -> bool:
    """Verify a unique .gitmodules registration with the expected URL."""
    config = root / '.gitmodules'
    if not config.is_file() or config.is_symlink():
        return False
    try:
        result = subprocess.run(
            ['git', 'config', '-f', str(config), '--get-regexp', r'^submodule\..*\.(path|url)$'],
            capture_output=True, text=True, timeout=10, check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return False
    if result.returncode != 0:
        return False
    modules: dict[str, dict[str, list[str]]] = {}
    for line in result.stdout.splitlines():
        if ' ' not in line:
            return False
        key, value = line.split(' ', 1)
        match = re.fullmatch(r'submodule\.(.+)\.(path|url)', key)
        if not match:
            return False
        modules.setdefault(match.group(1), {}).setdefault(match.group(2), []).append(value)
    owners = [item for item in modules.values() if SUBMODULE_PATH in item.get('path', [])]
    return (len(owners) == 1 and owners[0].get('path') == [SUBMODULE_PATH]
            and owners[0].get('url') == [SUBMODULE_URL])


def atomic_plan_complete(root: Path, track: str) -> bool:
    """A native completed marker must agree with every declared atomic plan item."""
    plan = root / 'conductor/tracks' / track / 'plan.md'
    if not plan.is_file() or plan.is_symlink():
        return False
    content = plan.read_text(encoding='utf8')
    start, end = ('<!-- conductor:atomic-tasks:start -->', '<!-- conductor:atomic-tasks:end -->')
    if content.count(start) != 1 or content.count(end) != 1:
        return False
    block = content.split(start, 1)[1].split(end, 1)[0]
    items: list[tuple[str, str]] = []
    for line in block.splitlines():
        if not line.startswith('- ['):
            continue
        match = re.match(r'^- \[([ x~!])\] \[(T\d{2}-\d{2}) — ', line)
        if not match:
            return False
        items.append((match.group(1), match.group(2)))
    try:
        catalog = json.loads((root / 'conductor/task-catalog.json').read_text(encoding='utf8'))
        expected = {task['id'] for task in catalog['tasks'] if task['track'] == track}
    except (OSError, ValueError, KeyError, TypeError):
        return False
    return bool(expected) and len(items) == len(expected) and set(id for _, id in items) == expected and all(
        status == 'x' for status, _ in items
    )


def inspect(root: Path, mode: str) -> dict:
    problems: list[dict[str, str]] = []

    def flag(path: str, reason: str) -> None:
        problems.append({'path': path, 'reason': reason})

    def exists(rel: str, *, directory: bool = False) -> bool:
        file = root / rel
        if not file.resolve().is_relative_to(root) or file.is_symlink():
            flag(rel, 'linked or escaping path is not accepted')
            return False
        if not (file.is_dir() if directory else file.is_file()):
            flag(rel, 'required directory is missing' if directory else 'required file is missing')
            return False
        return True

    for item in CORE:
        exists(item)
    registry = root / 'conductor/tracks.md'
    if registry.is_file() and not registry.is_symlink():
        try:
            entries = parse_registry(registry.read_text(encoding='utf8'))
        except ValueError as error:
            flag('conductor/tracks.md', str(error))
            entries = {}
        if not entries:
            flag('conductor/tracks.md', 'no upstream-compatible Track entries found')
        tracks = sorted((root / 'conductor/tracks').glob('track_*/metadata.json'))
        for f in tracks:
            rel = str(f.relative_to(root))
            try:
                meta = json.loads(f.read_text(encoding='utf8'))
                name = meta['track_id']
                status = meta['status']
            except (ValueError, KeyError, OSError) as error:
                flag(rel, f'invalid metadata: {error}')
                continue
            if name not in entries:
                flag('conductor/tracks.md', f'track {name} is not exposed to native Conductor status')
            elif status == 'completed' and entries[name] != 'completed':
                flag(rel, f'completed metadata disagrees with registry {entries[name]}')
            elif status != 'completed' and entries[name] == 'completed':
                flag(rel, 'unaccepted track is marked complete in registry')
            if status == 'completed' and not atomic_plan_complete(root, name):
                flag(rel, 'track is marked completed despite open or missing atomic tasks')
            directory = f.parent
            for file in ('index.md', 'spec.md', 'plan.md'):
                exists(str((directory / file).relative_to(root)))
        for name in entries:
            if not (root / 'conductor/tracks' / name / 'metadata.json').is_file() and not any(
                (root / 'conductor/tracks/archive' / name / 'metadata.json').is_file()
                for _ in [0]
            ):
                flag('conductor/tracks.md', f'canonical entry {name} has no corresponding metadata')
    index = root / 'conductor/index.md'
    if index.is_file() and not index.is_symlink():
        for rel in re.findall(r'\]\(\./([^#)]*)\)', index.read_text(encoding='utf8')):
            exists('conductor/' + rel)
    if mode == 'installed':
        for problem in verify_mermaid_checkout(root):
            flag('packages/mermaid', problem)
        mermaid = root / 'packages/mermaid/package.json'
        if not mermaid.is_file():
            flag('packages/mermaid/package.json', 'actual Mermaid checkout is required')
        else:
            try:
                if json.loads(mermaid.read_text())['name'] != 'mermaid':
                    flag('packages/mermaid/package.json', 'package is not mermaid')
            except (ValueError, KeyError):
                flag('packages/mermaid/package.json', 'invalid package metadata')
        if not pinned_submodule_registration(root):
            flag('.gitmodules', 'Conductor must have exactly one pinned URL/path registration')
        if not registered_gitlink(root):
            flag(SUBMODULE_PATH, 'Conductor is not a pinned Git index gitlink (mode 160000)')
        submodule = root / SUBMODULE_PATH
        if exists(SUBMODULE_PATH, directory=True):
            plugin = submodule / 'plugin.json'
            if not plugin.is_file():
                flag(SUBMODULE_PATH + '/plugin.json', 'plugin descriptor missing')
            for skill in SKILLS:
                exists(f'{SUBMODULE_PATH}/skills/{skill}/SKILL.md')
            git = subprocess.run(['git', '-C', str(submodule), 'rev-parse', 'HEAD'],
                                 capture_output=True, text=True, timeout=10)
            if git.returncode != 0 or git.stdout.strip() != SUBMODULE_PIN:
                flag(SUBMODULE_PATH, 'submodule HEAD does not match pinned revision')
            url = subprocess.run(['git', '-C', str(submodule), 'config', '--local', '--get', 'remote.origin.url'],
                                 capture_output=True, text=True, timeout=10)
            if url.returncode != 0 or url.stdout.strip() != SUBMODULE_URL:
                flag(SUBMODULE_PATH, 'submodule origin differs from approved URL')
            if not submodule_is_clean(submodule):
                flag(SUBMODULE_PATH, 'pinned Conductor submodule has changed or untracked files')
        bridge = '.agents/conductor-gemini-bridge'
        for file in ('gemini-extension.json', 'GEMINI.md'):
            exists(f'{bridge}/{file}')
        for command in COMMANDS:
            exists(f'{bridge}/commands/conductor/{command}.toml')
        link = root / '.gemini/extensions/conductor'
        if not link.is_symlink() or link.readlink() != Path('../../.agents/conductor-gemini-bridge'):
            flag('.gemini/extensions/conductor', 'relative Gemini compatibility bridge link missing/mismatched')
        for filename in ('AGENTS.md', 'GEMINI.md'):
            target = root / filename
            if not target.is_file() or target.is_symlink() or '<!-- mermaid-conductor:managed-context -->' not in target.read_text():
                flag(filename, 'managed Conductor context pointer missing')
    return {'schemaVersion': 1, 'mode': mode,
            'status': ('prepared' if mode == 'overlay' else 'installed') if not problems else 'blocked',
            'diagnostics': problems,
            'limitations': ['No parser, full build, browser, provider or new-diagram acceptance is implied.']}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--mode', choices=('overlay', 'installed'), default='overlay')
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    result = inspect(args.root.resolve(), args.mode)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps(result, indent=2))
    return 2 if result['status'] == 'blocked' else 0


if __name__ == '__main__':
    raise SystemExit(main())
