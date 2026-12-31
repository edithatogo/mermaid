#!/usr/bin/env python3
"""Independent final evidence auditor for a real generated Mermaid diagram.

Does not run tests or browser checks itself: requires their exact machine-readable
records, actual built artifacts and commits. Missing evidence blocks admission.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import subprocess
import sys

PHASE_GATES = {
    'grammar': ('ast', 'grammar', 'fuzz', 'isolation', 'diagram-tests'),
    'layout': ('ast', 'grammar', 'fuzz', 'isolation', 'config-types', 'diagram-tests',
               'repository-types', 'candidate-build', 'geometry'),
    'quality': ('ast', 'grammar', 'fuzz', 'isolation', 'config-types', 'diagram-tests',
                'repository-types', 'candidate-build', 'geometry', 'quality'),
}
PHASES = ('context', 'grammar', 'layout', 'quality', 'archive')


def inspect(root: Path, diagram: str, chosen: str | None = None) -> dict:
    issues: list[str] = []

    def git(*args: str) -> subprocess.CompletedProcess[str] | None:
        try:
            return subprocess.run(['git', '-C', str(root), *args], capture_output=True,
                                  text=True, timeout=8, check=False)
        except (OSError, subprocess.TimeoutExpired):
            return None

    def flag(message: str) -> None:
        issues.append(message)

    def read(rel: str) -> dict | None:
        file = root / rel
        if not file.resolve().is_relative_to(root) or file.is_symlink() or not file.is_file():
            flag(f'Missing/unsafe evidence: {rel}')
            return None
        try:
            data = json.loads(file.read_text(encoding='utf8'))
            if not isinstance(data, dict):
                flag(f'Invalid JSON object evidence: {rel}')
                return None
            return data
        except (ValueError, OSError):
            flag(f'Invalid JSON evidence: {rel}')
            return None

    if not re.fullmatch(r'[a-z][a-z0-9_-]{1,39}', diagram):
        flag('Invalid diagram id')
    track: str | None = chosen
    if not track:
        directory = root / 'conductor/tracks/archive'
        matches = sorted(directory.glob('diagram_' + diagram + '_*/metadata.json')) if directory.is_dir() else []
        if len(matches) != 1:
            flag(f'Expected exactly one archived track for {diagram}; found {len(matches)}')
        else:
            track = str(matches[0].parent.relative_to(root))
    if track and (not track.startswith('conductor/tracks/archive/') or '..' in Path(track).parts):
        flag('Acceptance requires a safe archived track under conductor/tracks/archive')
        track = None
    meta = read(f'{track}/metadata.json') if track else None
    if meta:
        if meta.get('status') != 'completed' or meta.get('diagramId') != diagram:
            flag('Archived metadata is not a completed track for the requested diagram')
        if any(meta.get('phases', {}).get(phase) != 'completed' for phase in PHASES[:-1]):
            flag('Not all four phase states are completed')
        commits = meta.get('commits')
        if not isinstance(commits, list) or [r.get('phase') for r in commits if isinstance(r, dict)] != list(PHASES):
            flag('Missing or wrongly ordered phase/archive commits')
        else:
            previous: str | None = None
            for entry in commits:
                sha = entry.get('commit')
                if not isinstance(sha, str) or not re.fullmatch(r'[a-f0-9]{40}', sha):
                    flag(f'Invalid commit SHA for {entry.get("phase")}')
                    continue
                check = git('cat-file', '-t', sha)
                if check is None:
                    flag(f'Cannot verify commit for {entry.get("phase")}')
                    continue
                if check.returncode != 0 or check.stdout.strip() != 'commit':
                    flag(f'Commit not present in target repository: {entry.get("phase")}')
                    continue
                if previous:
                    ancestor = git('merge-base', '--is-ancestor', previous, sha)
                    if ancestor is None or ancestor.returncode != 0:
                        flag(f'Phase commit ancestry is not preserved at {entry.get("phase")}')
                previous = sha
            archive = commits[-1].get('commit') if isinstance(commits[-1], dict) else None
            if isinstance(archive, str) and re.fullmatch(r'[a-f0-9]{40}', archive):
                ancestor = git('merge-base', '--is-ancestor', archive, 'HEAD')
                if ancestor is None or ancestor.returncode != 0:
                    flag('Archive commit ancestry is not reachable from the active HEAD')
        for phase, gates in PHASE_GATES.items():
            attempt = meta.get('attempts', {}).get(phase)
            if not isinstance(attempt, int) or not 1 <= attempt <= 5:
                flag(f'No bounded verified attempt for {phase}')
                continue
            record = read(f'{track}/attempt-{phase}-{attempt}.json')
            if not record:
                continue
            reports = record.get('reports')
            if not isinstance(reports, list) or not all(isinstance(r, dict) for r in reports) or [r.get('gate') for r in reports] != list(gates):
                flag(f'Incomplete {phase} gate sequence; expected {list(gates)}')
                continue
            for result in reports:
                if (result.get('schemaVersion') != 1 or result.get('status') != 'pass'
                    or result.get('diagnostics') != [] or not isinstance(result.get('measurements'), dict)
                    or not result.get('startedAt') or not result.get('finishedAt')):
                    flag(f'Unaccepted {phase} gate: {result.get("gate")}')
            if phase == 'quality':
                quality = reports[-1].get('measurements', {})
                man = read(f'packages/mermaid/src/diagrams/{diagram}/validation/manifest.json')
                fixtures = (man or {}).get('browser', {}).get('fixtures', [])
                if not isinstance(fixtures, list) or len(fixtures) < 3:
                    flag('Quality validation manifest lacks three independent fixtures')
                    fixtures = []
                expected = {(fixture.get('id'), look, theme) for fixture in fixtures if isinstance(fixture, dict)
                            for look in ('classic', 'handDrawn') for theme in ('default', 'dark', 'forest', 'neutral')}
                cells = quality.get('cells')
                actual = {(r.get('fixture'), r.get('look'), r.get('theme')) for r in cells if isinstance(r, dict)} if isinstance(cells, list) else set()
                if not isinstance(cells, list) or len(cells) != len(expected) or actual != expected:
                    flag('Quality browser matrix missing one or more fixture/look/theme cells')
                elif any(not isinstance(r, dict) or r.get('violations') != 0 or
                         not isinstance(r.get('nodes'), int) or r['nodes'] < 1 or
                         not isinstance(r.get('labels'), int) or r['labels'] < 1 or
                         r.get('failed', False) for r in cells):
                    flag('Quality matrix contains unverified content or failures')
                security = quality.get('security', {})
                categories = security.get('categories', {}) if isinstance(security, dict) else {}
                if not all(categories.get(key) is True for key in ('html', 'javascriptUrl', 'prototype')):
                    flag('Security adversarial corpus coverage is incomplete')
                outcomes = security.get('outcomes', []) if isinstance(security, dict) else []
                if not isinstance(outcomes, list):
                    outcomes = []
                for level in ('strict', 'loose'):
                    if not any(out.get('securityLevel') == level and out.get('outcome') == 'rendered'
                               for out in outcomes if isinstance(out, dict)):
                        flag(f'No adversarial source reached the real renderer under {level}')
                    if not any(out.get('securityLevel') == level and
                               isinstance(out.get('configurationInjection'), dict) and
                               out['configurationInjection'].get('polluted') is False
                               for out in outcomes if isinstance(out, dict)):
                        flag(f'Missing prototype configuration probe under {level}')
                bundle = quality.get('bundle', {})
                if (not isinstance(bundle, dict) or
                    not isinstance(bundle.get('addedBytes'), (int, float)) or
                    not math.isfinite(bundle['addedBytes']) or bundle['addedBytes'] >= 500 or
                    not isinstance(bundle.get('diagramChunks'), list) or
                    not bundle['diagramChunks'] or
                    not all(isinstance(chunk, str) and chunk for chunk in bundle['diagramChunks'])):
                    flag('Quality bundle result lacks verified lazy code and strict <500-byte growth')
    prefix = f'packages/mermaid/src/diagrams/{diagram}'
    production_files = (f'{prefix}/{diagram}Diagram.ts', f'{prefix}/{diagram}Db.ts',
                     f'{prefix}/validation/adapter.ts',f'{prefix}/validation/manifest.json',
                     f'packages/mermaid/src/docs/syntax/{diagram}.md',f'.changeset/conductor-{diagram}.md')
    for relative in production_files:
        f = root / relative
        if not f.is_file() or f.is_symlink() or not f.read_bytes().strip():
            flag(f'Missing/noncontent production deliverable: {relative}')
    # Every required source byte must be present at the nominated archive
    # commit, and still match the active checkout. Empty or unrelated commit
    # receipts cannot certify untracked local files.
    if meta and isinstance(meta.get('commits'), list) and len(meta['commits']) == len(PHASES):
        archive = meta['commits'][-1]
        sha = archive.get('commit') if isinstance(archive, dict) else None
        if isinstance(sha, str) and re.fullmatch(r'[a-f0-9]{40}', sha):
            for relative in production_files:
                f = root / relative
                if not f.is_file() or f.is_symlink():
                    continue
                tracked = git('rev-parse', '--verify', f'{sha}:{relative}')
                if tracked is None or tracked.returncode != 0 or not re.fullmatch(
                    r'[a-f0-9]{40}', tracked.stdout.strip()
                ):
                    flag(f'Production source not tracked in archive commit: {relative}')
                    continue
                current = git('hash-object', '--', relative)
                if current is None or current.returncode != 0 or current.stdout.strip() != tracked.stdout.strip():
                    flag(f'Production source differs from tracked archive commit: {relative}')
    caps = read('conductor/capabilities.json')
    if track and caps:
        capability = caps.get('diagrams', {}).get(diagram, {})
        if not isinstance(capability, dict) or capability.get('track') != track:
            flag('Capabilities do not refer to the archived production track')
    # Verify both real build snapshots against the current artifact bytes.
    if meta and track:
        runtime = f'conductor/.runtime/{meta.get("track_id","")}'
        for stage in ('baseline', 'candidate'):
            snapshot = read(f'{runtime}/{stage}/bundle-snapshot.json')
            if not snapshot:
                continue
            files = snapshot.get('outputs')
            if not isinstance(files, dict) or not files:
                flag(f'Empty {stage} bundle outputs')
                continue
            for filename, details in files.items():
                file = root / filename
                if not isinstance(filename, str) or not file.resolve().is_relative_to(root) or not file.is_file() or file.is_symlink():
                    flag(f'Unsafe/missing {stage} artifact: {filename}')
                    continue
                data = file.read_bytes()
                if not isinstance(details, dict) or len(data) != details.get('bytes') or hashlib.sha256(data).hexdigest() != details.get('sha256'):
                    flag(f'Changed {stage} build artifact: {filename}')
    return {'schemaVersion': 1, 'status': 'pass' if not issues else 'blocked',
            'diagram': diagram, 'track': track, 'blockers': issues,
            'scope': 'Independent verification of archived reports, real artifacts and commit objects; not a substitute for running the originating gates.'}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path.cwd())
    parser.add_argument('--diagram', required=True)
    parser.add_argument('--track')
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    result = inspect(args.root.resolve(), args.diagram, args.track)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps(result, indent=2))
    return 0 if result['status'] == 'pass' else 2


if __name__ == '__main__':
    sys.exit(main())
