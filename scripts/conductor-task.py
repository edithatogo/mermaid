#!/usr/bin/env python3
"""Sequential Conductor task verifier: preconditions, fixed commands, hashed receipts.

This checks work a coding agent has already implemented. It never edits product
source, marks a plan complete, fetches dependencies, or commits unreviewed work.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import os
import json
from pathlib import Path, PurePosixPath
import posixpath
import re
import subprocess
import sys

MAX_OUTPUT = 16000
MAX_TIME = 240
ALLOWED_ENV = {"RUN_BROWSER_TESTS": "1"}


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def relpath(name: str) -> bool:
    if not isinstance(name, str) or not name or '\\' in name:
        return False
    p = PurePosixPath(name)
    return str(p) == name and not p.is_absolute() and bool(p.parts) and all(x not in ('..', '.', '') for x in p.parts)


def safe_argv(argv: list[str]) -> bool:
    if not isinstance(argv, list) or not argv or not all(isinstance(x, str) and x for x in argv):
        return False
    exe, *args = argv
    if exe == 'python3':
        if args[:2] == ['-m', 'unittest'] or args[:2] == ['-m', 'py_compile']:
            return True
        return len(args) >= 1 and args[0] in (
            'scripts/conductor-doctor.py', 'scripts/conductor-task.py',
            'scripts/acceptance-preflight.py', 'scripts/generate-task-pages.py',
            'scripts/verify-production-acceptance.py', 'scripts/manifest-overlay.py',
            'scripts/verify-native-examples.py',
        ) and not any(a in ('-c', '--eval', '-e') for a in args[1:])
    if exe == 'bash':
        return len(args) >= 2 and args[0] == '-n' and all(relpath(a) for a in args[1:])
    if exe == 'node':
        if args[:3] == ['--import', 'tsx',
                       'packages/mermaid/src/diagrams/usecase/validation/verify-actor-caption-clearance.ts']:
            return (len(args) == 7
                    and args[4] == 'packages/mermaid/src/diagrams/usecase/validation/manifest.json'
                    and args[5] in ('classic', 'handDrawn')
                    and args[6] in ('default', 'dark', 'forest', 'neutral')
                    and args[3] == f'conductor/.runtime/usecase-caption-clearance/{args[5]}-{args[6]}')
        return (args == ['--version'] or
                args == ['--experimental-strip-types', '--test', 'tests/contract-integrity.test.mts'] or
                (len(args) >= 3 and args[:2] == ['--import', 'tsx']
                and relpath(args[2]) and (args[2] == 'scripts/conductor-gate-runner.ts' or
                    (args[2].startswith('skills/mermaid-diagram-synthesizer/scripts/')
                     and args[2].endswith('.ts')))
                and not any(a in ('-e', '--eval') for a in args)))
    if exe == 'npm':
        return ('test' in args or 'typecheck' in args or 'format:check' in args) and not any(
            a in ('install', 'ci', 'publish', 'exec', '-c', '--eval') for a in args)
    if exe == 'pnpm':
        if not args or args[0] not in ('exec', 'test', 'test:check:tsc', 'types:build-config', 'build'):
            return False
        if args[0] != 'exec':
            return True
        if len(args) < 3:
            return False
        if args[1] == 'tsx':
            script = args[2]
            return relpath(script) and (script == 'scripts/conductor-gate-runner.ts' or
                    (script.startswith('skills/mermaid-diagram-synthesizer/scripts/') and script.endswith('.ts')))
        return args[1] in ('vitest', 'tsc') and not any(a in ('-e', '--eval') for a in args[2:])
    if exe == 'git':
        return bool(args) and args[0] in ('status', 'rev-parse', 'submodule') and (
            args[0] != 'submodule' or args[1:2] == ['status'])
    return False


def catalog_file(root: Path, relative: Path) -> dict:
    return json.loads(relative.read_text(encoding='utf8'))


def validate(catalog: dict) -> list[dict]:
    if catalog.get('schemaVersion') != 1 or not isinstance(catalog.get('tasks'), list):
        raise ValueError('Catalog schemaVersion=1 and tasks array required')
    tasks = catalog['tasks']
    ids: set[str] = set()
    for t in tasks:
        if not isinstance(t, dict):
            raise ValueError('Task records must be JSON objects')
        id = t.get('id')
        if not isinstance(id, str) or not re.fullmatch(r'T\d{2}-\d{2}', id) or id in ids:
            raise ValueError(f'Invalid or duplicate task id: {id}')
        ids.add(id)
        for field in ('track', 'title', 'description', 'success', 'blockedAction'):
            if not isinstance(t.get(field), str) or not t[field].strip():
                raise ValueError(f'{id}: {field} required')
        if t.get('executionScope', 'both') not in ('both', 'overlay', 'installed'):
            raise ValueError(f'{id}: executionScope must be both, overlay or installed')
        for field in ('dependsOn', 'reads', 'writes', 'inputs'):
            if not isinstance(t.get(field), list) or not all(isinstance(x, str) for x in t[field]):
                raise ValueError(f'{id}: {field} must be an array of strings')
        if not all(relpath(x) for f in ('reads', 'writes', 'inputs') for x in t[f]):
            raise ValueError(f'{id}: path escape or invalid source path')
        if 'bundleManifest' in t and (not relpath(t['bundleManifest']) or
                                      t['bundleManifest'] not in t['inputs']):
            raise ValueError(f'{id}: bundleManifest must name a normalized, declared input')
        if not isinstance(t.get('testFirst'), list) or not safe_argv(t['testFirst']):
            raise ValueError(f'{id}: unsafe/missing test-first command')
        environment = t.get('environment', {})
        if not isinstance(environment, dict) or any(ALLOWED_ENV.get(k) != v for k,v in environment.items()):
            raise ValueError(f'{id}: unsupported task environment override')
        if t.get('requireTestsRun', False) not in (True, False):
            raise ValueError(f'{id}: requireTestsRun must be boolean')
        checks = t.get('verify')
        if not isinstance(checks, list) or not checks or not all(safe_argv(x) for x in checks):
            raise ValueError(f'{id}: unsafe/missing verification commands')
        if 'requireTestsRunFor' in t:
            selected = t['requireTestsRunFor']
            commands = [t['testFirst'], *checks]
            if (not isinstance(selected, list) or not selected or
                    not all(safe_argv(argv) and argv in commands for argv in selected) or
                    len({tuple(argv) for argv in selected}) != len(selected)):
                raise ValueError(f'{id}: requireTestsRunFor must select unique declared command arrays')
    mapping = {t['id']: t for t in tasks}
    for task in tasks:
        allowed = {'both': {'both'}, 'overlay': {'both', 'overlay'},
                   'installed': {'both', 'installed'}}[task.get('executionScope', 'both')]
        for dep in task['dependsOn']:
            if dep in mapping and mapping[dep].get('executionScope', 'both') not in allowed:
                raise ValueError(f'{task["id"]}: dependency {dep} is not applicable to the same checkout')
    visiting: set[str] = set()
    visited: set[str] = set()

    def visit(id: str) -> None:
        if id in visiting:
            raise ValueError(f'Task dependency cycle includes {id}')
        if id in visited:
            return
        visiting.add(id)
        for dep in mapping[id]['dependsOn']:
            if dep not in mapping:
                raise ValueError(f'{id}: unknown dependency {dep}')
            visit(dep)
        visiting.remove(id)
        visited.add(id)

    for id in mapping:
        visit(id)
    return tasks


def file_digest(root: Path, relative: str) -> str | None:
    file = root / relative
    if not file.resolve().is_relative_to(root) or any(
        ancestor.is_symlink() for ancestor in [file, *list(file.parents)[:-1]] if ancestor != root
    ):
        return None
    if file.is_file():
        return digest(file.read_bytes())
    if file.is_dir():
        contents: list[tuple[str, str]] = []
        for child in sorted(file.rglob('*')):
            if child.is_symlink():
                return None
            if child.is_file():
                contents.append((str(child.relative_to(file)), digest(child.read_bytes())))
        return digest(json.dumps(contents).encode())
    return None


def bundle_bytes(root: Path, relative: str) -> bytes | None:
    """Read a regular, root-contained artifact, preserving missing-file roles."""
    if not relpath(relative):
        raise ValueError(f'Invalid bundle artifact path: {relative}')
    file = root / relative
    if not file.resolve().is_relative_to(root) or any(
        ancestor.is_symlink() for ancestor in [file, *list(file.parents)[:-1]] if ancestor != root
    ):
        raise ValueError(f'Unsafe/linked bundle artifact: {relative}')
    if not file.exists():
        return None
    if not file.is_file():
        raise ValueError(f'Non-file bundle artifact: {relative}')
    return file.read_bytes()


def bundle_json(root: Path, relative: str) -> dict | None:
    content = bundle_bytes(root, relative)
    if content is None:
        return None
    data = json.loads(content)
    if not isinstance(data, dict):
        raise ValueError(f'Invalid bundle JSON object: {relative}')
    return data


def sha256_string(value: object) -> bool:
    return isinstance(value, str) and re.fullmatch(r'[0-9a-f]{64}', value) is not None


def byte_count(value: object) -> bool:
    return type(value) is int and value >= 0


def captured_file(root: Path, relative: str, record: dict, *, current: bool = True) -> None:
    if (not isinstance(record, dict) or not byte_count(record.get('bytes')) or
            not sha256_string(record.get('sha256')) or 'virtual' in record):
        raise ValueError(f'Invalid captured file record: {relative}')
    if current:
        content = bundle_bytes(root, relative)
        if content is not None and (len(content) != record['bytes'] or digest(content) != record['sha256']):
            raise ValueError(f'Bundle file changed after capture: {relative}')


def source_path(name: str) -> str:
    # esbuild inputs are relative to packages/mermaid, including ../../node_modules.
    if not isinstance(name, str) or not name or '\\' in name or posixpath.isabs(name):
        raise ValueError(f'Invalid source-input path: {name}')
    relative = posixpath.normpath(posixpath.join('packages/mermaid', name))
    if not relpath(relative):
        raise ValueError(f'Escaping source-input path: {name}')
    return relative


def bind_source_inputs(root: Path, filename: str, source: dict, snapshot: dict,
                       metadata: dict | None, *, current: bool) -> list[str]:
    records = source.get('inputs')
    commit, checksum = source.get('sourceCommit'), source.get('sourceManifestSha256')
    if (source.get('schemaVersion') != 1 or not isinstance(records, dict) or not records or
            not isinstance(commit, str) or re.fullmatch(r'[0-9a-f]{40}', commit) is None or
            not sha256_string(checksum)):
        raise ValueError(f'Invalid source-input manifest: {filename}')
    # Match captureSourceInputs' JSON.stringify byte identity and insertion order.
    if digest(json.dumps(records, ensure_ascii=False, separators=(',', ':')).encode('utf8')) != checksum:
        raise ValueError(f'Source-input manifest hash mismatch: {filename}')
    if snapshot['build']['sourceRevision'] != f'{commit}:inputs-sha256:{checksum}':
        raise ValueError(f'Source-input identity differs from bundle snapshot: {filename}')
    if 'build-helper:.build/jsonSchema.ts' not in records:
        raise ValueError(f'Missing captured build helper: {filename}')
    sources: list[str] = []
    normalized: set[str] = set()
    for name, record in records.items():
        if name.startswith('build-helper:'):
            physical = name.removeprefix('build-helper:')
            if not relpath(physical):
                raise ValueError(f'Invalid captured build-helper path: {name}')
        else:
            key = source_path(name)
            if key in normalized:
                raise ValueError(f'Duplicate normalized source-input path: {name}')
            normalized.add(key)
            if name.startswith('(') or ':' in name:
                if (not isinstance(record, dict) or record.get('virtual') is not True or
                        not byte_count(record.get('bytes')) or 'sha256' in record):
                    raise ValueError(f'Invalid virtual source-input record: {name}')
                continue
            # Loader query suffixes identify metadata inputs, not filesystem names.
            physical = source_path(name.split('?', 1)[0])
        captured_file(root, physical, record, current=current)
        if current and physical not in sources:
            sources.append(physical)
    if metadata is not None and normalized != set(metadata['inputs']):
        raise ValueError(f'Source-input manifest does not cover metafile inputs: {filename}')
    return sources


def bind_bundle_snapshot(root: Path, filename: str, *, current: bool) -> tuple[list[str], list[str], str | None]:
    directory = str(PurePosixPath(filename).parent)
    companions = [str(PurePosixPath(directory) / name) for name in ('metafile.json', 'source-inputs.json')]
    paths = [filename, *companions]
    snapshot = bundle_json(root, filename)
    metadata, source = (bundle_json(root, name) for name in companions)
    if snapshot is None:
        return paths, [], None
    build, outputs, entry = snapshot.get('build'), snapshot.get('outputs'), snapshot.get('entry')
    if (snapshot.get('schemaVersion') != 1 or not isinstance(build, dict) or
            build.get('tool') != 'esbuild' or not isinstance(build.get('version'), str) or not build['version'] or
            not sha256_string(build.get('optionsHash')) or not isinstance(build.get('sourceRevision'), str) or
            not isinstance(outputs, dict) or not outputs or not relpath(entry) or entry not in outputs):
        raise ValueError(f'Invalid bundle snapshot: {filename}')
    for name, record in outputs.items():
        if not relpath(name) or name in paths:
            raise ValueError(f'Invalid/colliding bundle output path: {name}')
        captured_file(root, name, record)
        modules, imports = record.get('modules'), record.get('imports')
        if (not isinstance(modules, list) or not all(relpath(module) for module in modules) or
                len(set(modules)) != len(modules) or not isinstance(imports, list)):
            raise ValueError(f'Invalid bundle output graph: {name}')
        for dependency in imports:
            if (not isinstance(dependency, dict) or dependency.get('kind') not in ('static', 'dynamic') or
                    not isinstance(dependency.get('path'), str) or not dependency['path'] or
                    type(dependency.get('external', False)) is not bool or
                    (not dependency.get('external', False) and dependency['path'] not in outputs)):
                raise ValueError(f'Invalid/unbound bundle import: {name}')
        paths.append(name)
    if metadata is not None:
        meta_inputs, meta_outputs = metadata.get('inputs'), metadata.get('outputs')
        if (not isinstance(meta_inputs, dict) or not isinstance(meta_outputs, dict) or
                set(meta_outputs) != set(outputs) or not all(relpath(name) for name in meta_inputs)):
            raise ValueError(f'Metafile input/output coverage differs from snapshot: {companions[0]}')
        for name, record in meta_outputs.items():
            if (not isinstance(record, dict) or not isinstance(record.get('inputs'), dict) or
                    not isinstance(record.get('imports'), list) or
                    record.get('bytes') != outputs[name]['bytes'] or
                    sorted(record['inputs']) != sorted(outputs[name]['modules']) or
                    not set(record['inputs']).issubset(meta_inputs)):
                raise ValueError(f'Metafile output differs from snapshot: {name}')
            imports = []
            for dependency in record['imports']:
                if (not isinstance(dependency, dict) or not isinstance(dependency.get('path'), str) or
                        not isinstance(dependency.get('kind'), str) or
                        type(dependency.get('external', False)) is not bool):
                    raise ValueError(f'Invalid metafile import: {name}')
                imports.append({'path': dependency['path'],
                                'kind': 'dynamic' if dependency['kind'] == 'dynamic-import' else 'static',
                                **({'external': True} if dependency.get('external') else {})})
            if imports != outputs[name]['imports']:
                raise ValueError(f'Metafile imports differ from snapshot: {name}')
    # Baseline sources belong to the historical capture. Only candidate sources
    # must match, and become receipt prerequisites in, the current checkout.
    sources = (bind_source_inputs(root, companions[1], source, snapshot, metadata, current=current)
               if source is not None else [])
    return paths, sources, entry


def task_paths(root: Path, task: dict) -> tuple[list[str], list[str]]:
    """Bind the complete capture used by the browser and bundle quality gates."""
    inputs, outputs = list(task['inputs']), list(task['writes'])
    if 'bundleManifest' not in task:
        return inputs, outputs
    filename = task['bundleManifest']
    manifest = bundle_json(root, filename)
    if (manifest is None or manifest.get('schemaVersion') != 1 or
            not isinstance(manifest.get('bundle'), dict)):
        raise ValueError(f'Missing/invalid bundle manifest: {filename}')
    browser = manifest.get('browser')
    if not isinstance(browser, dict) or not relpath(browser.get('module')):
        raise ValueError(f'Invalid browser.module path in {filename}')
    seen = {filename}
    for stage, paths in (('baseline', inputs), ('candidate', outputs)):
        relative = manifest['bundle'].get(stage)
        if not relpath(relative) or relative in seen:
            raise ValueError(f'Invalid bundle.{stage} snapshot path in {filename}: {relative}')
        artifacts, sources, entry = bind_bundle_snapshot(root, relative, current=stage == 'candidate')
        if stage == 'candidate':
            if entry is not None and browser['module'] != entry:
                raise ValueError(f'browser.module must equal bundle.candidate entry: {filename}')
            if browser['module'] not in artifacts:
                artifacts.append(browser['module'])
            bundle_bytes(root, browser['module'])
        if seen.intersection(artifacts):
            raise ValueError(f'Colliding bundle.{stage} artifact paths: {filename}')
        seen.update(artifacts)
        paths.extend(path for path in artifacts if path not in paths)
        inputs.extend(path for path in sources if path not in inputs)
    return inputs, outputs


def receipt_path(root: Path, id: str) -> Path:
    return root / 'conductor/.runtime/task-receipts' / f'{id}.json'


def task_digest(task: dict) -> str:
    return digest(json.dumps(task, sort_keys=True, ensure_ascii=False).encode('utf8'))


def requires_tests(task: dict, argv: list[str], *, first: bool = False) -> bool:
    # Preserve the historical requireTestsRun scope (verification commands only).
    # Explicit selectors also cover testFirst and allow mixed test/type/AST tasks.
    return argv in task.get('requireTestsRunFor', []) or (
        not first and task.get('requireTestsRun', False))


def complete_test_run(item: dict) -> bool:
    stdout, stderr = item.get('stdout'), item.get('stderr')
    if not isinstance(stdout, str) or not isinstance(stderr, str):
        return False
    # Counts may contain Vitest's display-only SGR sequences. A passing file is
    # not evidence that a positive number of tests executed.
    output = re.sub(r'\x1b\[[0-9;:]*m', '', stdout + '\n' + stderr)
    positive = (re.search(r'^\s*Tests\s+([1-9][0-9]*)\s+passed\b', output, re.I | re.M) or
                re.search(r'^\s*Ran\s+([1-9][0-9]*)\s+tests?\b', output, re.I | re.M))
    incomplete = (re.search(r'\b[1-9][0-9]*\s+(?:failed|skipped|pending|todo)\b', output, re.I) or
                  re.search(r'\b(?:failures|errors|skipped)=[1-9][0-9]*\b', output, re.I))
    return bool(positive) and not incomplete


def applicable(root: Path, task: dict) -> bool:
    """Overlay maintenance is not an installed Mermaid production prerequisite."""
    package = root / 'packages/mermaid/package.json'
    installed = False
    if package.is_file() and not package.is_symlink():
        try:
            installed = json.loads(package.read_text(encoding='utf8')).get('name') == 'mermaid'
        except (ValueError, TypeError):
            installed = False
    return task.get('executionScope', 'both') in ('both', 'installed' if installed else 'overlay')


def accepted(root: Path, task: dict, mapping: dict[str, dict], visiting: set[str] | None = None) -> bool:
    visiting = visiting or set()
    id = task['id']
    if id in visiting:
        return False
    receipt = receipt_path(root, id)
    if not receipt.is_file() or receipt.is_symlink():
        return False
    try:
        data = json.loads(receipt.read_text(encoding='utf8'))
        if data['status'] != 'pass' or data['taskDigest'] != task_digest(task):
            return False
        first = data.get('testFirstRun')
        if (not isinstance(first, dict) or first.get('argv') != task['testFirst']
            or first.get('exitCode') != 0):
            return False
        if requires_tests(task, task['testFirst'], first=True) and not complete_test_run(first):
            return False
        commands = data.get('commands')
        if not isinstance(commands, list) or len(commands) != len(task['verify']):
            return False
        for item, argv in zip(commands, task['verify']):
            if (not isinstance(item, dict) or item.get('argv') != argv or
                    item.get('exitCode') != 0 or
                    (requires_tests(task, argv) and not complete_test_run(item))):
                return False
        inputs, outputs = task_paths(root, task)
        if data['inputs'] != {p: file_digest(root, p) for p in inputs}:
            return False
        if data.get('reads') != {p: file_digest(root, p) for p in task['reads']}:
            return False
        if data.get('outputs') != {p: file_digest(root, p) for p in outputs}:
            return False
        if any(value is None for value in data['outputs'].values()):
            return False
        return all(accepted(root, mapping[dep], mapping, visiting | {id}) for dep in task['dependsOn'])
    except (OSError, ValueError, KeyError, TypeError):
        return False


def store(root: Path, record: dict) -> None:
    file = receipt_path(root, record['taskId'])
    if file.exists() and file.is_symlink():
        raise ValueError(f'Refusing to overwrite linked receipt: {file}')
    if any(parent.is_symlink() for parent in (file.parent, file.parent.parent, file.parent.parent.parent)):
        raise ValueError('Linked task receipt directory is not permitted')
    file.parent.mkdir(parents=True, exist_ok=True)
    tmp = file.with_suffix('.tmp')
    tmp.write_text(json.dumps(record, indent=2) + '\n', encoding='utf8')
    tmp.replace(file)


def verify(root: Path, task: dict, mapping: dict[str, dict]) -> dict:
    record = {'schemaVersion': 1, 'taskId': task['id'],
              'taskDigest': task_digest(task), 'at': datetime.now(timezone.utc).isoformat(),
              'status': 'blocked', 'inputs': {}, 'reads': {}, 'outputs': {},
              'testFirstRun': None, 'commands': [], 'diagnostics': []}
    missing_deps = [d for d in task['dependsOn'] if not accepted(root, mapping[d], mapping)]
    if missing_deps:
        record['diagnostics'].append(f'Unverified dependencies: {", ".join(missing_deps)}')
    try:
        inputs, outputs = task_paths(root, task)
    except (OSError, ValueError, TypeError) as error:
        record['diagnostics'].append(f'Invalid bundle bindings: {error}')
        inputs, outputs = task['inputs'], task['writes']
    for input in inputs:
        checksum = file_digest(root, input)
        if checksum is None:
            record['diagnostics'].append(f'Missing/unsafe prerequisite: {input}')
        else:
            record['inputs'][input] = checksum
    for relative in task['reads']:
        checksum = file_digest(root, relative)
        if checksum is None:
            record['diagnostics'].append(f'Missing/unsafe read-only context: {relative}')
        else:
            record['reads'][relative] = checksum
    for filename in outputs:
        checksum = file_digest(root, filename)
        if checksum is None:
            record['diagnostics'].append(f'Missing/unsafe owned output: {filename}')
        else:
            record['outputs'][filename] = checksum
    if record['diagnostics']:
        store(root, record)
        return record

    def run_command(argv: list[str]) -> dict:
        try:
            proc = subprocess.run(argv, cwd=root, text=True, capture_output=True,
                                  timeout=MAX_TIME, check=False,
                                  env={**os.environ, **task.get('environment', {})})
            return {'argv': argv, 'exitCode': proc.returncode,
                    'stdout': proc.stdout[-MAX_OUTPUT:], 'stderr': proc.stderr[-MAX_OUTPUT:]}
        except (OSError, subprocess.TimeoutExpired) as error:
            return {'argv': argv, 'exitCode': None, 'stdout': '', 'stderr': str(error)}

    record['testFirstRun'] = run_command(task['testFirst'])
    if record['testFirstRun']['exitCode'] != 0:
        record['status'] = 'fail'
        record['diagnostics'].append('Declared test-first command did not pass; no verification commands were run')
        store(root, record)
        return record
    if (requires_tests(task, task['testFirst'], first=True) and
            not complete_test_run(record['testFirstRun'])):
        record['status'] = 'fail'
        record['diagnostics'].append(
            'Test gate has zero executed passes or contains failed/skipped/pending/todo cases: testFirst')
        store(root, record)
        return record

    for argv in task['verify']:
        item = run_command(argv)
        record['commands'].append(item)
        if item['exitCode'] != 0:
            record['status'] = 'fail'
            record['diagnostics'].append(f'Verification failed: {argv[0]} {argv[1:]}')
            break
        if requires_tests(task, argv) and not complete_test_run(item):
            record['status'] = 'fail'
            record['diagnostics'].append(
                f'Test gate has zero executed passes or contains failed/skipped/pending/todo cases: {argv}')
            break
    else:
        record['status'] = 'pass'
        # Tests are not permitted to mutate their own source inputs unnoticed.
        try:
            inputs, outputs = task_paths(root, task)
        except (OSError, ValueError, TypeError) as error:
            record['status'] = 'fail'
            record['diagnostics'].append(f'Verification command mutated or invalidated bundle bindings: {error}')
        else:
            if record['inputs'] != {p: file_digest(root, p) for p in inputs}:
                record['status'] = 'fail'
                record['diagnostics'].append('Verification command mutated a prerequisite input')
            if record['outputs'] != {p: file_digest(root, p) for p in outputs}:
                record['status'] = 'fail'
                record['diagnostics'].append('Verification command mutated an owned output')
        if record['reads'] != {p: file_digest(root, p) for p in task['reads']}:
            record['status'] = 'fail'
            record['diagnostics'].append('Verification command mutated read-only context')
    store(root, record)
    return record


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path.cwd())
    parser.add_argument('--catalog', type=Path)
    actions = parser.add_mutually_exclusive_group(required=True)
    actions.add_argument('--check', action='store_true')
    actions.add_argument('--next', action='store_true')
    actions.add_argument('--list', action='store_true')
    actions.add_argument('--verify', metavar='TASK_ID')
    args = parser.parse_args()
    root = args.root.resolve()
    catalog = args.catalog or root / 'conductor/task-catalog.json'
    try:
        tasks = validate(catalog_file(root, catalog))
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(json.dumps({'schemaVersion': 1, 'status': 'blocked', 'reason': str(error)}))
        return 2
    if args.check:
        print(json.dumps({'schemaVersion': 1, 'status': 'valid', 'tasks': len(tasks)}))
        return 0
    mapping = {task['id']: task for task in tasks}
    if args.list:
        print(json.dumps({'schemaVersion': 1, 'tasks': [
            {'id': task['id'], 'title': task['title'], 'applicable': applicable(root, task),
             'verified': accepted(root, task, mapping) if applicable(root, task) else False}
            for task in tasks]}, indent=2))
        return 0
    if args.next:
        remaining = [task for task in tasks if applicable(root, task) and not accepted(root, task, mapping)]
        if not remaining:
            print(json.dumps({'schemaVersion': 1, 'status': 'complete'}))
            return 0
        missing: set[str] = set()
        diagnostics: list[str] = []
        for task in remaining:
            try:
                inputs, outputs = task_paths(root, task)
            except (OSError, ValueError, TypeError) as error:
                diagnostics.append(f'{task["id"]}: invalid bundle bindings: {error}')
                missing.add(task['bundleManifest'])
                missing.update(p for p in [*task['inputs'], *task['reads']]
                               if file_digest(root, p) is None)
                continue
            prerequisites = [p for p in [*inputs, *task['reads']] if file_digest(root, p) is None]
            missing.update(prerequisites)
            if all(accepted(root, mapping[d], mapping) for d in task['dependsOn']) and not prerequisites:
                print(json.dumps({'schemaVersion': 1, 'status': 'ready', 'task': task,
                                  'missingOutputs': [p for p in outputs
                                                     if file_digest(root, p) is None]}, indent=2))
                return 0
        print(json.dumps({'schemaVersion': 1, 'status': 'blocked', 'remaining':
                          [task['id'] for task in remaining],
                          'blockedPrerequisites': sorted(missing),
                          'diagnostics': diagnostics}))
        return 2
    if args.verify not in mapping:
        print(json.dumps({'schemaVersion': 1, 'status': 'blocked', 'reason': 'Unknown task id'}))
        return 2
    if not applicable(root, mapping[args.verify]):
        print(json.dumps({'schemaVersion': 1, 'status': 'blocked', 'taskId': args.verify,
                          'reason': 'Task is not applicable to this checkout scope.'}))
        return 2
    report = verify(root, mapping[args.verify], mapping)
    print(json.dumps(report, indent=2))
    return {'pass': 0, 'fail': 1, 'blocked': 2}[report['status']]


if __name__ == '__main__':
    sys.exit(main())
