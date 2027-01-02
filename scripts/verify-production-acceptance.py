#!/usr/bin/env python3
"""Independent final evidence auditor for a real generated Mermaid diagram.

Does not run tests or browser checks itself: requires their exact machine-readable
records, actual built artifacts and commits. Missing evidence blocks admission.
"""
from __future__ import annotations

import argparse
from datetime import datetime
import hashlib
from importlib.util import module_from_spec, spec_from_file_location
import json
import math
from pathlib import Path
import re
import subprocess
import sys

PHASE_GATES = {
    'grammar': ('ast', 'grammar', 'fuzz', 'isolation', 'diagram-tests'),
    'layout': ('ast', 'grammar', 'fuzz', 'isolation', 'config-types', 'diagram-tests',
               'native-build', 'repository-types', 'candidate-build', 'geometry'),
    'quality': ('ast', 'grammar', 'fuzz', 'isolation', 'config-types', 'diagram-tests',
                'native-build', 'repository-types', 'candidate-build', 'geometry', 'quality'),
}
PHASES = ('context', 'grammar', 'layout', 'quality', 'archive')
# Authoritative source and build controls must still match the archive, including
# tracked and nonignored additions. Ignored generation/caches are not authoritative
# tree additions; every physical candidate build input is bound separately below.
AUTHORITATIVE_SOURCE_PATHS = (
    'packages/mermaid/src', 'packages/parser/src', '.build', '.esbuild',
    'packages/mermaid/scripts', 'packages/parser/scripts',
    'package.json', 'packages/mermaid/package.json', 'packages/parser/package.json',
    'pnpm-lock.yaml', 'pnpm-workspace.yaml', 'package-lock.json', 'yarn.lock',
    'tsconfig.json', 'tsconfig.base.json', 'packages/mermaid/tsconfig.json',
    'packages/parser/tsconfig.json', 'packages/parser/langium-config.json',
    '.gitignore', 'packages/mermaid/.gitignore', 'packages/parser/.gitignore', '.npmrc',
)


def bundle_contracts():
    """Use the same source/artifact binding as Conductor task receipts."""
    spec = spec_from_file_location('conductor_bundle_contracts',
                                   Path(__file__).with_name('conductor-task.py'))
    if spec is None or spec.loader is None:
        raise ImportError('Cannot load the Conductor bundle provenance verifier')
    module = module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def inspect(root: Path, diagram: str, chosen: str | None = None) -> dict:
    issues: list[str] = []

    def git(*args: str, input_text: str | None = None) -> subprocess.CompletedProcess[str] | None:
        try:
            return subprocess.run(['git', '-C', str(root), *args], capture_output=True,
                                  text=True, input=input_text, timeout=8, check=False)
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
        if 'qualificationKind' in meta:
            if meta['qualificationKind'] not in ('new-diagram', 'adopted-grammar', 'existing-production'):
                flag('Invalid qualification mode')
            if not isinstance(meta.get('baselineSource'), str) or not re.fullmatch(r'[a-f0-9]{40}', meta['baselineSource']):
                flag('Qualification lacks an immutable exact baseline source commit')
        commits = meta.get('commits')
        if not isinstance(commits, list) or [r.get('phase') for r in commits if isinstance(r, dict)] != list(PHASES):
            flag('Missing or wrongly ordered phase/archive commits')
        else:
            baseline_source = meta.get('baselineSource')
            if isinstance(baseline_source, str) and re.fullmatch(r'[a-f0-9]{40}', baseline_source):
                context_sha = commits[0].get('commit')
                baseline_ancestor = git('merge-base', '--is-ancestor', baseline_source, context_sha) if isinstance(context_sha, str) else None
                if baseline_ancestor is None or baseline_ancestor.returncode != 0:
                    flag('Baseline source is not an ancestor of the context checkpoint')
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
            binding = record.get('provider')
            expected_provider = f'provider-{phase}-{attempt}'
            if not isinstance(binding, dict) or binding.get('directory') != expected_provider:
                flag(f'Missing exact provider invocation binding for {phase}')
            else:
                directory = f'{track}/{expected_provider}'
                request = read(f'{directory}/request.json')
                response = read(f'{directory}/response.json')
                receipt = read(f'{directory}/receipt.json')
                for filename, key in (('request.json', 'requestSha256'),
                                      ('response.json', 'responseSha256'),
                                      ('receipt.json', 'receiptSha256')):
                    file = root / directory / filename
                    if (file.is_file() and not file.is_symlink()
                            and hashlib.sha256(file.read_bytes()).hexdigest() != binding.get(key)):
                        flag(f'Changed provider {filename} bytes for {phase}')
                if not request or not response or not receipt:
                    flag(f'Incomplete provider protocol evidence for {phase}')
                else:
                    if (request.get('schemaVersion') != 1 or request.get('diagramId') != diagram
                            or request.get('stage') != phase
                            or not isinstance(request.get('specification'), str)
                            or hashlib.sha256(request['specification'].encode()).hexdigest()
                            != meta.get('specificationHash')):
                        flag(f'Provider request is not bound to this specification and phase: {phase}')
                    if (receipt.get('schemaVersion') != 1 or receipt.get('status') != 'response_received'
                            or receipt.get('diagramAccepted') is not False
                            or receipt.get('diagramId') != diagram or receipt.get('stage') != phase
                            or any(receipt.get(key) != binding.get(key)
                                   for key in ('requestSha256', 'responseSha256'))
                            or not isinstance(receipt.get('provider'), dict)
                            or receipt['provider'].get('kind') not in ('command', 'gemini')):
                        flag(f'Provider receipt does not establish the recorded invocation: {phase}')
                    try:
                        start = datetime.fromisoformat(receipt['startedAt'].replace('Z', '+00:00'))
                        finish = datetime.fromisoformat(receipt['finishedAt'].replace('Z', '+00:00'))
                        first_gate = datetime.fromisoformat(record['reports'][0]['startedAt'].replace('Z', '+00:00'))
                        if not start <= finish <= first_gate:
                            raise ValueError('Provider completion must precede its gates')
                    except (KeyError, TypeError, ValueError, AttributeError, IndexError):
                        flag(f'Provider/gate chronology is invalid for {phase}')
                    current = request.get('currentFiles')
                    if not isinstance(current, list) or any(
                        not isinstance(item, dict) or not isinstance(item.get('path'), str)
                        or not isinstance(item.get('content'), str)
                        or hashlib.sha256(item['content'].encode()).hexdigest() != item.get('sha256')
                        for item in current
                    ):
                        flag(f'Provider source-input hashes are invalid for {phase}')
                        current = []
                    previous = {item['path']: item['sha256'] for item in current}
                    proposed = response.get('files')
                    if (not isinstance(response.get('summary'), str) or not response['summary'].strip()
                            or not isinstance(proposed, list) or not 1 <= len(proposed) <= 40):
                        flag(f'Provider response contains no bounded full-file proposal for {phase}')
                        proposed = []
                    phase_sha = next((entry.get('commit') for entry in (commits if isinstance(commits, list) else [])
                                      if isinstance(entry, dict) and entry.get('phase') == phase), '')
                    for item in proposed:
                        if (not isinstance(item, dict) or not isinstance(item.get('path'), str)
                                or not isinstance(item.get('content'), str) or not item['content'].strip()
                                or item.get('previousSha256') != previous.get(item['path'])):
                            flag(f'Provider proposal has invalid content preconditions for {phase}')
                            continue
                        filename = item['path']
                        if (Path(filename).is_absolute() or '..' in Path(filename).parts
                                or not isinstance(phase_sha, str) or not re.fullmatch('[a-f0-9]{40}', phase_sha)):
                            flag(f'Provider proposal cannot be bound to its phase commit: {phase}')
                            continue
                        committed = git('show', f'{phase_sha}:{filename}')
                        if committed is None or committed.returncode != 0:
                            flag(f'Provider output is absent from its phase commit: {phase}/{filename}')
                            continue
                        expected_content = item['content']
                        actual_content = committed.stdout
                        if filename == f'packages/mermaid/src/diagrams/{diagram}/validation/manifest.json':
                            # The controller alone binds built module/snapshot paths after applying the proposal.
                            try:
                                expected_manifest = json.loads(expected_content)
                                actual_manifest = json.loads(actual_content)
                                for manifest in (expected_manifest, actual_manifest):
                                    manifest.pop('bundle', None)
                                    if isinstance(manifest.get('browser'), dict):
                                        manifest['browser'].pop('module', None)
                                matches = expected_manifest == actual_manifest
                            except (ValueError, TypeError, AttributeError):
                                matches = False
                        else:
                            matches = actual_content == expected_content
                        if not matches:
                            flag(f'Provider output differs from its phase commit: {phase}/{filename}')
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
                label_expectations: dict[str, list[str]] = {}
                for fixture in fixtures:
                    if not isinstance(fixture, dict) or not isinstance(fixture.get('id'), str):
                        flag('Production fixture has no valid identity for expectedLabels')
                        continue
                    declared = fixture.get('expectedLabels')
                    if (not isinstance(declared, list) or not declared
                            or any(not isinstance(label, str) for label in declared)):
                        flag(f'Production fixture requires nonempty exact expectedLabels: {fixture["id"]}')
                    elif fixture['id'] in label_expectations:
                        flag(f'Duplicate production fixture identity for expectedLabels: {fixture["id"]}')
                    else:
                        label_expectations[fixture['id']] = sorted(declared)
                expected = {(fixture.get('id'), look, theme) for fixture in fixtures
                            if isinstance(fixture, dict) and isinstance(fixture.get('id'), str)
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
                for cell in cells if isinstance(cells, list) else []:
                    if not isinstance(cell, dict):
                        continue
                    observed = cell.get('labelTexts')
                    fixture_id = cell.get('fixture')
                    expected_labels = label_expectations.get(fixture_id) if isinstance(fixture_id, str) else None
                    if (expected_labels is None or not isinstance(observed, list)
                            or any(not isinstance(label, str) for label in observed)
                            or sorted(observed) != expected_labels):
                        flag(f'Quality labelTexts do not match exact expectedLabels: '
                             f'{fixture_id}/{cell.get("look")}/{cell.get("theme")}')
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
    # Compare complete authoritative sources/build controls against the archive,
    # including added/deleted paths. Historical evidence is
    # audited in its historical checkout; there is no current-source exemption.
    if meta and isinstance(meta.get('commits'), list) and len(meta['commits']) == len(PHASES):
        archive = meta['commits'][-1]
        sha = archive.get('commit') if isinstance(archive, dict) else None
        if isinstance(sha, str) and re.fullmatch(r'[a-f0-9]{40}', sha):
            scopes = (*AUTHORITATIVE_SOURCE_PATHS, production_files[-1])
            tree = git('ls-tree', '-rz', '--full-tree', sha, '--', *scopes)
            expected: dict[str, str] = {}
            if tree is None or tree.returncode != 0 or not tree.stdout:
                flag('Cannot inspect the complete production source tree at the archive commit')
            else:
                for entry in tree.stdout.split('\0'):
                    if not entry:
                        continue
                    header, filename = entry.split('\t', 1)
                    mode, kind, blob = header.split()
                    if kind != 'blob' or mode not in ('100644', '100755'):
                        flag(f'Unsafe production source in archive commit: {filename}')
                    else:
                        expected[filename] = blob
            current: set[str] = set()
            listed = git('ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', *scopes)
            if listed is None or listed.returncode != 0:
                flag('Cannot enumerate tracked and nonignored production sources')
            else:
                for relative in set(listed.stdout.split('\0')) - {''}:
                    file = root / relative
                    if not file.exists() and not file.is_symlink():
                        continue
                    if (file.is_symlink() or not file.is_file() or not file.resolve().is_relative_to(root)
                            or any(parent.is_symlink() for parent in file.parents if parent.is_relative_to(root))):
                        flag(f'Unsafe production source: {relative}')
                    else:
                        current.add(relative)
            for relative in sorted(expected.keys() - current):
                flag(f'Production source missing from tracked archive commit: {relative}')
            for relative in sorted(current - expected.keys()):
                flag(f'Production source not tracked in archive commit: {relative}')
            filenames = sorted(current & expected.keys())
            if filenames:
                hashed = git('hash-object', '--no-filters', '--stdin-paths',
                             input_text=''.join(json.dumps(name, ensure_ascii=False) + '\n' for name in filenames))
                blobs = hashed.stdout.splitlines() if hashed is not None and hashed.returncode == 0 else []
                if len(blobs) != len(filenames):
                    flag('Cannot verify complete production source bytes')
                else:
                    for relative, blob in zip(filenames, blobs):
                        if blob != expected[relative]:
                            flag(f'Production source differs from tracked archive commit: {relative}')
            if track:
                original = git('show', f'{sha}:{track}/metadata.json')
                try:
                    accepted_meta = json.loads(original.stdout) if original is not None and original.returncode == 0 else None
                    if not isinstance(accepted_meta, dict) or any(
                        accepted_meta.get(key) != meta.get(key) for key in ('qualificationKind', 'baselineSource')
                    ):
                        flag('Qualification mode or baseline source differs from archived metadata')
                except ValueError:
                    flag('Cannot verify archived qualification identity')
    caps = read('conductor/capabilities.json')
    if track and caps:
        capability = caps.get('diagrams', {}).get(diagram, {})
        if not isinstance(capability, dict) or capability.get('track') != track:
            flag('Capabilities do not refer to the archived production track')
        elif meta and any(key in meta and capability.get(key) != meta[key]
                          for key in ('qualificationKind', 'baselineSource')):
            flag('Capabilities do not preserve the archived qualification mode and baseline source')
    # Bind complete snapshot graphs and physical source manifests using the task
    # verifier's existing contract. Baseline sources remain historical; candidate
    # sources (including ignored/generated/dependency files) must match now.
    if meta and track:
        runtime = f'conductor/.runtime/{meta.get("track_id","")}'
        try:
            provenance = bundle_contracts()
        except (ImportError, OSError) as error:
            provenance = None
            flag(f'Cannot load bundle provenance verifier: {error}')
        for stage in ('baseline', 'candidate'):
            snapshot_path = f'{runtime}/{stage}/bundle-snapshot.json'
            snapshot = read(snapshot_path)
            if not snapshot:
                continue
            if stage == 'baseline' and meta.get('baselineSource'):
                build = snapshot.get('build')
                revision = build.get('sourceRevision') if isinstance(build, dict) else None
                if not isinstance(revision, str) or revision.split(':')[0] != meta['baselineSource']:
                    flag('Baseline build does not identify the immutable baseline source commit')
            if provenance is None:
                continue
            try:
                artifacts, sources, _ = provenance.bind_bundle_snapshot(
                    root, snapshot_path, current=stage == 'candidate')
                # The shared helper preserves missing paths for task prerequisite
                # reporting. Final admission must explicitly require every one.
                for filename in dict.fromkeys([*artifacts, *sources]):
                    if provenance.bundle_bytes(root, filename) is None:
                        flag(f'Missing {stage} captured artifact/source: {filename}')
            except (ValueError, OSError, KeyError, TypeError) as error:
                flag(f'Invalid {stage} bundle/source provenance: {error}')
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
