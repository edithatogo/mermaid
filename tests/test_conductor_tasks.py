"""Task-level sequential verification never confuses a plan with executed evidence."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

RUNNER = Path(__file__).resolve().parents[1] / 'scripts/conductor-task.py'


def task(name, deps=(), command=None, inputs=()):
    return {'id': name, 'track': 'track_01_context_engine_ast', 'title': name,
            'description': 'A bounded test-first implementation with a deterministic exit status.',
            'dependsOn': list(deps), 'reads': [], 'writes': ['example.py'],
            'inputs': list(inputs), 'testFirst': ['python3', '-m', 'py_compile', 'example.py'],
            'verify': [command or ['python3', '-m', 'py_compile', 'example.py']],
            'success': 'Exit 0 and evidence receipt; no skipped checks.',
            'blockedAction': 'Record the missing dependency and preserve source.'}


class TaskExecutorTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        (self.root / 'example.py').write_text('value=1\n')
        self.catalog = self.root / 'catalog.json'

    def write(self, tasks):
        self.catalog.write_text(json.dumps({'schemaVersion': 1, 'tasks': tasks}))

    def run_task(self, *args):
        return subprocess.run([sys.executable, str(RUNNER), '--root', str(self.root),
                               '--catalog', str(self.catalog), *args], text=True, capture_output=True)

    def bundle_task(self):
        # Synthetic receipt fixtures do not exercise production build acceptance.
        manifest = 'validation/manifest.json'
        runtime = 'conductor/.runtime/diagram_carepath_20270101_abc123'
        paths = {stage: f'{runtime}/{stage}/bundle-snapshot.json'
                 for stage in ('baseline', 'candidate')}
        source_names = ('src/entry.ts', 'src/lazy.ts')
        source_commit = 'a' * 40
        helper = '.build/jsonSchema.ts'
        (self.root / helper).parent.mkdir(parents=True, exist_ok=True)
        (self.root / helper).write_text('export const defaults = {};\n')
        for stage, relative in paths.items():
            file = self.root / relative
            file.parent.mkdir(parents=True, exist_ok=True)
            inputs = {}
            meta_inputs = {}
            for name in source_names:
                source = f'export const value = {stage!r};\n'.encode()
                physical = f'packages/mermaid/{name}'
                if stage == 'candidate':
                    (self.root / physical).parent.mkdir(parents=True, exist_ok=True)
                    (self.root / physical).write_bytes(source)
                inputs[name] = {'sha256': hashlib.sha256(source).hexdigest(), 'bytes': len(source)}
                meta_inputs[physical] = {'bytes': len(source), 'imports': []}
            helper_bytes = (self.root / helper).read_bytes()
            inputs[f'build-helper:{helper}'] = {
                'sha256': hashlib.sha256(helper_bytes).hexdigest(), 'bytes': len(helper_bytes)}
            source_hash = hashlib.sha256(json.dumps(
                inputs, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()
            (file.parent / 'source-inputs.json').write_text(json.dumps({
                'schemaVersion': 1, 'sourceCommit': source_commit,
                'sourceManifestSha256': source_hash, 'inputs': inputs}))
            entry = f'{file.parent.relative_to(self.root)}/chunks/mermaid.esm.min.mjs'
            chunk = f'{file.parent.relative_to(self.root)}/chunks/lazy.mjs'
            outputs, meta_outputs = {}, {}
            for name, source_name, content in (
                (entry, source_names[0], b"export const load = () => import('./lazy.mjs');\n"),
                (chunk, source_names[1], f'export const stage = {stage!r};\n'.encode()),
            ):
                target = self.root / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(content)
                imports = [{'path': chunk, 'kind': 'dynamic'}] if name == entry else []
                modules = [f'packages/mermaid/{source_name}']
                outputs[name] = {'bytes': len(content), 'sha256': hashlib.sha256(content).hexdigest(),
                                 'modules': modules, 'imports': imports}
                meta_outputs[name] = {
                    'bytes': len(content), 'inputs': {modules[0]: {'bytesInOutput': len(content)}},
                    'imports': [{'path': item['path'], 'kind': 'dynamic-import'} for item in imports],
                }
            (file.parent / 'metafile.json').write_text(json.dumps({
                'inputs': meta_inputs, 'outputs': meta_outputs}))
            file.write_text(json.dumps({
                'schemaVersion': 1,
                'build': {'tool': 'esbuild', 'version': 'fixture-1', 'optionsHash': 'b' * 64,
                          'sourceRevision': f'{source_commit}:inputs-sha256:{source_hash}'},
                'entry': entry, 'outputs': outputs,
            }))
        (self.root / manifest).parent.mkdir(parents=True, exist_ok=True)
        (self.root / manifest).write_text(json.dumps({
            'schemaVersion': 1, 'bundle': paths,
            'browser': {'module': f'{runtime}/candidate/chunks/mermaid.esm.min.mjs'},
        }))
        item = task('T03-10', inputs=[manifest])
        item['writes'].append(manifest)
        item['bundleManifest'] = manifest
        return item, paths

    def selected_test_task(self):
        first = ['pnpm', 'exec', 'vitest', 'run', 'first.spec.ts']
        checks = [
            ['pnpm', 'exec', 'vitest', 'run', 'all.spec.ts'],
            ['pnpm', 'exec', 'vitest', 'run', 'inventory.spec.ts'],
            ['pnpm', 'exec', 'tsc', '--noEmit'],
            ['node', '--import', 'tsx',
             'skills/mermaid-diagram-synthesizer/scripts/lint-diagram-ast.ts'],
        ]
        item = task('T03-09')
        item['testFirst'] = first
        item['verify'] = checks
        item['requireTestsRunFor'] = [first, *checks[:2]]
        reports = {' '.join(argv[1:]): {'stdout': 'Tests 3 passed (3)\n'}
                   for argv in item['requireTestsRunFor']}
        for name in ('pnpm', 'node'):
            fake = self.root / name
            fake.write_text(
                '#!/usr/bin/env python3\nimport json, sys\nfrom pathlib import Path\n'
                "reports = json.loads(Path('command-results.json').read_text())\n"
                "report = reports.get(' '.join(sys.argv[1:]), {})\n"
                "sys.stdout.write(report.get('stdout', ''))\n"
                "sys.stderr.write(report.get('stderr', ''))\n"
                "sys.exit(report.get('exitCode', 0))\n")
            fake.chmod(0o755)
        previous = os.environ.get('PATH', '')
        os.environ['PATH'] = str(self.root) + os.pathsep + previous
        self.addCleanup(os.environ.__setitem__, 'PATH', previous)
        return item, reports

    def test_rejects_cyclic_task_dependencies(self):
        self.write([task('T01-01', ['T01-02']), task('T01-02', ['T01-01'])])
        r = self.run_task('--check')
        self.assertEqual(r.returncode, 2)
        self.assertIn('cycle', r.stdout.lower())

    def test_rejects_shell_commands_and_path_escape(self):
        self.write([task('T01-01', command=['bash', '-c', 'exit 0'])])
        self.assertEqual(self.run_task('--check').returncode, 2)
        self.write([task('T01-01', inputs=['../outside'])])
        self.assertEqual(self.run_task('--check').returncode, 2)

    def test_rejects_redundant_dot_segment_in_owned_path(self):
        item = task('T01-01')
        item['writes'] = ['./example.py']
        self.write([item])
        self.assertEqual(self.run_task('--check').returncode, 2)

    def test_rejects_ambiguous_double_separator_path(self):
        item = task('T01-01')
        item['inputs'] = ['folder//example.py']
        self.write([item])
        self.assertEqual(self.run_task('--check').returncode, 2)

    def test_executes_real_check_then_records_input_hash(self):
        self.write([task('T01-01', inputs=['example.py'])])
        r = self.run_task('--verify', 'T01-01')
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        receipt = json.loads((self.root / 'conductor/.runtime/task-receipts/T01-01.json').read_text())
        self.assertEqual(receipt['status'], 'pass')
        self.assertEqual(len(receipt['inputs']['example.py']), 64)
        self.assertEqual(receipt['commands'][0]['exitCode'], 0)
        self.assertEqual(json.loads(self.run_task('--next').stdout)['status'], 'complete')

    def test_next_lists_ready_implementation_even_before_outputs_exist(self):
        item = task('T01-01', inputs=['example.py'])
        item['writes'] = ['new-implementation.py']
        self.write([item])
        next_result = self.run_task('--next')
        self.assertEqual(next_result.returncode, 0, next_result.stdout)
        self.assertEqual(json.loads(next_result.stdout)['task']['id'], 'T01-01')
        self.assertEqual(self.run_task('--verify', 'T01-01').returncode, 2)

    def test_unready_queue_reports_missing_inputs_not_just_task_names(self):
        self.write([task('T01-01', inputs=['no-checkout/package.json'])])
        r = self.run_task('--next')
        self.assertEqual(r.returncode, 2)
        data = json.loads(r.stdout)
        self.assertTrue(any('no-checkout/package.json' in x for x in data.get('blockedPrerequisites', [])))

    def test_missing_input_is_blocked_and_fails_closed(self):
        self.write([task('T01-01', inputs=['missing.py'])])
        r = self.run_task('--verify', 'T01-01')
        self.assertEqual(r.returncode, 2)
        self.assertEqual(json.loads(r.stdout)['status'], 'blocked')
        self.assertEqual(json.loads((self.root / 'conductor/.runtime/task-receipts/T01-01.json').read_text())['status'], 'blocked')

    def test_dependencies_require_verified_evidence_not_metadata(self):
        self.write([task('T01-01'), task('T01-02', deps=['T01-01'])])
        self.assertEqual(self.run_task('--verify', 'T01-02').returncode, 2)
        self.assertEqual(json.loads(self.run_task('--next').stdout)['task']['id'], 'T01-01')
        self.assertEqual(self.run_task('--verify', 'T01-01').returncode, 0)
        self.assertEqual(self.run_task('--verify', 'T01-02').returncode, 0)

    def test_source_changed_invalidates_prior_verification(self):
        self.write([task('T01-01', inputs=['example.py'])])
        self.assertEqual(self.run_task('--verify', 'T01-01').returncode, 0)
        (self.root / 'example.py').write_text('value=2\n')
        self.assertEqual(json.loads(self.run_task('--next').stdout)['task']['id'], 'T01-01')

    def test_missing_owned_output_blocks_even_with_a_passing_command(self):
        item = task('T01-01', inputs=['example.py'])
        item['writes'] = ['missing-output.py']
        self.write([item])
        result = self.run_task('--verify', 'T01-01')
        self.assertEqual(result.returncode, 2)
        self.assertIn('missing-output.py', result.stdout)

    def test_mutated_owned_output_invalidates_receipt(self):
        item = task('T01-01', inputs=[])
        self.write([item])
        self.assertEqual(self.run_task('--verify', 'T01-01').returncode, 0)
        (self.root / 'example.py').write_text('value = 99\n')
        self.assertEqual(json.loads(self.run_task('--next').stdout)['task']['id'], 'T01-01')

    def test_eval_style_tsx_command_is_not_permitted(self):
        item = task('T01-01', command=['pnpm', 'exec', 'tsx', '-e', 'process.exit(0)'])
        self.write([item])
        self.assertEqual(self.run_task('--check').returncode, 2)

    def test_bundle_receipt_binds_exact_generated_track_snapshots(self):
        item, paths = self.bundle_task()
        self.write([item])
        result = self.run_task('--verify', item['id'])
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        receipt = json.loads(result.stdout)
        for stage, role in [('baseline', 'inputs'), ('candidate', 'outputs')]:
            with self.subTest(stage=stage):
                checksum = hashlib.sha256((self.root / paths[stage]).read_bytes()).hexdigest()
                self.assertEqual(receipt[role][paths[stage]], checksum)
        self.assertFalse((self.root / 'conductor/.runtime/carepath').exists())
        self.assertEqual(json.loads(self.run_task('--next').stdout)['status'], 'complete')

    def test_bundle_receipt_binds_companions_all_chunks_and_candidate_source(self):
        item, paths = self.bundle_task()
        self.write([item])
        result = self.run_task('--verify', item['id'])
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        receipt = json.loads(result.stdout)
        for stage, role in (('baseline', 'inputs'), ('candidate', 'outputs')):
            parent = Path(paths[stage]).parent
            for suffix in ('metafile.json', 'source-inputs.json',
                           'chunks/mermaid.esm.min.mjs', 'chunks/lazy.mjs'):
                relative = str(parent / suffix)
                with self.subTest(relative=relative):
                    self.assertEqual(receipt[role].get(relative), hashlib.sha256(
                        (self.root / relative).read_bytes()).hexdigest())
        for relative in ('packages/mermaid/src/entry.ts', 'packages/mermaid/src/lazy.ts',
                         '.build/jsonSchema.ts'):
            self.assertEqual(receipt['inputs'].get(relative), hashlib.sha256(
                (self.root / relative).read_bytes()).hexdigest())

    def test_capture_paths_support_loader_queries_dependencies_and_virtual_inputs(self):
        item, paths = self.bundle_task()
        directory = self.root / Path(paths['candidate']).parent
        manifest = json.loads((directory / 'source-inputs.json').read_text())
        metadata = json.loads((directory / 'metafile.json').read_text())
        snapshot = json.loads((directory / 'bundle-snapshot.json').read_text())
        inputs = (
            ('src/config.yaml?only-defaults=true',
             'packages/mermaid/src/config.yaml?only-defaults=true', 'packages/mermaid/src/config.yaml'),
            ('../../node_modules/.pnpm/dep@1/node_modules/dep/index.js',
             'node_modules/.pnpm/dep@1/node_modules/dep/index.js',
             'node_modules/.pnpm/dep@1/node_modules/dep/index.js'),
            ('(virtual):layout', 'packages/mermaid/(virtual):layout', None),
        )
        for raw, normalized, physical in inputs:
            if physical:
                target = self.root / physical
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_bytes(b'captured source\n')
                manifest['inputs'][raw] = {'sha256': hashlib.sha256(target.read_bytes()).hexdigest(),
                                           'bytes': target.stat().st_size}
            else:
                manifest['inputs'][raw] = {'bytes': 42, 'virtual': True}
            # A loader can emit more bytes than its physical source file.
            metadata['inputs'][normalized] = {'bytes': 42, 'imports': []}
            metadata['outputs'][snapshot['entry']]['inputs'][normalized] = {'bytesInOutput': 5}
            snapshot['outputs'][snapshot['entry']]['modules'].append(normalized)
        checksum = hashlib.sha256(json.dumps(
            manifest['inputs'], ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()
        manifest['sourceManifestSha256'] = checksum
        snapshot['build']['sourceRevision'] = f"{manifest['sourceCommit']}:inputs-sha256:{checksum}"
        for filename, data in (('source-inputs.json', manifest), ('metafile.json', metadata),
                               ('bundle-snapshot.json', snapshot)):
            (directory / filename).write_text(json.dumps(data))
        self.write([item])
        result = self.run_task('--verify', item['id'])
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        receipt = json.loads(result.stdout)
        for _, normalized, physical in inputs:
            if physical:
                self.assertIn(physical, receipt['inputs'])
            else:
                self.assertNotIn(normalized, receipt['inputs'])

    def test_bound_bundle_artifact_or_candidate_source_drift_invalidates_dependents(self):
        changes = [(stage, suffix) for stage in ('baseline', 'candidate')
                   for suffix in ('metafile.json', 'source-inputs.json',
                                  'chunks/mermaid.esm.min.mjs', 'chunks/lazy.mjs')]
        changes.append(('source', 'packages/mermaid/src/entry.ts'))
        for stage, suffix in changes:
            with self.subTest(stage=stage, suffix=suffix):
                item, paths = self.bundle_task()
                dependent = task('T03-11', deps=[item['id']])
                self.write([item, dependent])
                self.assertEqual(self.run_task('--verify', item['id']).returncode, 0)
                self.assertEqual(self.run_task('--verify', dependent['id']).returncode, 0)
                relative = suffix if stage == 'source' else str(Path(paths[stage]).parent / suffix)
                file = self.root / relative
                file.write_bytes(file.read_bytes() + b'\n')
                listed = json.loads(self.run_task('--list').stdout)['tasks']
                self.assertEqual([entry['verified'] for entry in listed], [False, False])
                self.assertEqual(self.run_task('--verify', dependent['id']).returncode, 2)

    def test_browser_module_must_be_the_candidate_snapshot_entry(self):
        for module in (None, '../outside.mjs', 'missing.mjs', 'baseline', 'candidate-chunk'):
            with self.subTest(module=module):
                item, paths = self.bundle_task()
                manifest = self.root / item['bundleManifest']
                data = json.loads(manifest.read_text())
                if module == 'baseline':
                    module = str(Path(paths['baseline']).parent / 'chunks/mermaid.esm.min.mjs')
                elif module == 'candidate-chunk':
                    module = str(Path(paths['candidate']).parent / 'chunks/lazy.mjs')
                data['browser']['module'] = module
                manifest.write_text(json.dumps(data))
                self.write([item])
                result = self.run_task('--verify', item['id'])
                self.assertEqual(result.returncode, 2, result.stdout)
                self.assertIsNone(json.loads(result.stdout)['testFirstRun'])

    def test_stale_or_inconsistent_bundle_provenance_cannot_be_verified(self):
        cases = ('chunk-bytes', 'source-empty', 'source-hash', 'source-identity', 'source-coverage',
                 'metafile-output', 'snapshot-hash', 'unbound-import', 'physical-as-virtual')
        for case in cases:
            with self.subTest(case=case):
                item, paths = self.bundle_task()
                directory = self.root / Path(paths['candidate']).parent
                if case == 'chunk-bytes':
                    (directory / 'chunks/lazy.mjs').write_text('changed artifact')
                elif case.startswith('source-') or case == 'physical-as-virtual':
                    target = directory / 'source-inputs.json'
                    data = json.loads(target.read_text())
                    if case == 'source-empty':
                        data = {}
                    elif case == 'source-hash':
                        data['sourceManifestSha256'] = '0' * 64
                    elif case == 'source-identity':
                        data['sourceCommit'] = 'c' * 40
                    elif case == 'source-coverage':
                        del data['inputs']['src/lazy.ts']
                    else:
                        data['inputs']['src/entry.ts'] = {'virtual': True, 'bytes': 10}
                    if case in ('source-coverage', 'physical-as-virtual'):
                        checksum = hashlib.sha256(json.dumps(
                            data['inputs'], ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()
                        data['sourceManifestSha256'] = checksum
                        snapshot = json.loads((directory / 'bundle-snapshot.json').read_text())
                        snapshot['build']['sourceRevision'] = (
                            f"{data['sourceCommit']}:inputs-sha256:{checksum}")
                        (directory / 'bundle-snapshot.json').write_text(json.dumps(snapshot))
                    target.write_text(json.dumps(data))
                elif case == 'metafile-output':
                    target = directory / 'metafile.json'
                    data = json.loads(target.read_text())
                    del data['outputs'][str(Path(paths['candidate']).parent / 'chunks/lazy.mjs')]
                    target.write_text(json.dumps(data))
                else:
                    target = self.root / paths['candidate']
                    data = json.loads(target.read_text())
                    if case == 'snapshot-hash':
                        data['outputs'][data['entry']]['sha256'] = '0' * 64
                    else:
                        data['outputs'][data['entry']]['imports'][0]['path'] = 'missing-chunk.mjs'
                    target.write_text(json.dumps(data))
                self.write([item])
                result = self.run_task('--verify', item['id'])
                self.assertEqual(result.returncode, 2, result.stdout)
                self.assertIsNone(json.loads(result.stdout)['testFirstRun'])

    def test_missing_bundle_companions_keep_input_and_output_roles(self):
        for stage in ('baseline', 'candidate'):
            for suffix in ('metafile.json', 'source-inputs.json', 'chunks/lazy.mjs'):
                with self.subTest(stage=stage, suffix=suffix):
                    item, paths = self.bundle_task()
                    relative = str(Path(paths[stage]).parent / suffix)
                    (self.root / relative).unlink()
                    self.write([item])
                    verified = self.run_task('--verify', item['id'])
                    self.assertEqual(verified.returncode, 2, verified.stdout)
                    self.assertIn(relative, verified.stdout)
                    ready = json.loads(self.run_task('--next').stdout)
                    if stage == 'baseline':
                        self.assertEqual(ready['status'], 'blocked')
                        self.assertIn(relative, ready['blockedPrerequisites'])
                    else:
                        self.assertEqual(ready['status'], 'ready')
                        self.assertIn(relative, ready['missingOutputs'])

    def test_candidate_source_symlink_blocks_fresh_provenance(self):
        item, paths = self.bundle_task()
        source = self.root / 'packages/mermaid/src/entry.ts'
        other = self.root / 'same-bytes.ts'
        source.rename(other)
        source.symlink_to(other)
        self.write([item])
        result = self.run_task('--verify', item['id'])
        self.assertEqual(result.returncode, 2, result.stdout)
        self.assertIsNone(json.loads(result.stdout)['testFirstRun'])

    def test_verification_cannot_mutate_bound_chunk_or_candidate_source(self):
        for field in ('chunk', 'source'):
            with self.subTest(field=field):
                item, paths = self.bundle_task()
                relative = (str(Path(paths['candidate']).parent / 'chunks/lazy.mjs')
                            if field == 'chunk' else 'packages/mermaid/src/entry.ts')
                module = f'change_{field}'
                (self.root / f'{module}.py').write_text(
                    'import unittest\nfrom pathlib import Path\n'
                    'class MutationTest(unittest.TestCase):\n'
                    '    def test_change(self):\n'
                    f'        p = Path({relative!r})\n'
                    '        p.write_bytes(p.read_bytes() + b"\\n")\n')
                item['reads'] = [f'{module}.py']
                item['verify'] = [['python3', '-m', 'unittest', module]]
                self.write([item])
                result = self.run_task('--verify', item['id'])
                self.assertEqual(result.returncode, 1, result.stdout)
                self.assertEqual(json.loads(result.stdout)['commands'][0]['exitCode'], 0)

    def test_bundle_snapshot_drift_invalidates_receipt_and_dependents(self):
        for stage in ('baseline', 'candidate'):
            for change in ('modify', 'move'):
                with self.subTest(stage=stage, change=change):
                    item, paths = self.bundle_task()
                    dependent = task('T03-11', deps=[item['id']])
                    self.write([item, dependent])
                    self.assertEqual(self.run_task('--verify', item['id']).returncode, 0)
                    self.assertEqual(self.run_task('--verify', dependent['id']).returncode, 0)
                    file = self.root / paths[stage]
                    if change == 'modify':
                        # Valid JSON byte drift still invalidates the captured receipt.
                        file.write_bytes(file.read_bytes() + b'\n')
                    else:
                        file.rename(file.with_suffix('.moved'))
                    listed = json.loads(self.run_task('--list').stdout)['tasks']
                    self.assertEqual([entry['verified'] for entry in listed], [False, False])
                    self.assertEqual(self.run_task('--verify', dependent['id']).returncode, 2)
                    next_result = json.loads(self.run_task('--next').stdout)
                    if stage == 'baseline' and change == 'move':
                        self.assertEqual(next_result['status'], 'blocked')
                    else:
                        self.assertEqual(next_result['task']['id'], item['id'])

    def test_missing_bundle_snapshots_block_verification_and_report_their_roles(self):
        for stage in ('baseline', 'candidate'):
            with self.subTest(stage=stage):
                item, paths = self.bundle_task()
                self.write([item])
                (self.root / paths[stage]).unlink()
                result = self.run_task('--verify', item['id'])
                self.assertEqual(result.returncode, 2, result.stdout)
                receipt = json.loads(result.stdout)
                self.assertEqual(receipt['status'], 'blocked')
                self.assertIsNone(receipt['testFirstRun'])
                self.assertEqual(receipt['commands'], [])
                self.assertIn(paths[stage], result.stdout)
                next_result = self.run_task('--next')
                next_task = json.loads(next_result.stdout)
                if stage == 'baseline':
                    self.assertEqual(next_result.returncode, 2, next_result.stdout)
                    self.assertIn(paths[stage], next_task['blockedPrerequisites'])
                else:
                    self.assertEqual(next_result.returncode, 0, next_result.stdout)
                    self.assertEqual(next_task['status'], 'ready')
                    self.assertIn(paths[stage], next_task['missingOutputs'])

    def test_invalid_bundle_manifest_bindings_fail_closed(self):
        item, paths = self.bundle_task()
        invalid = [
            None, 'not json', [], {'schemaVersion': 1}, {'schemaVersion': 1, 'bundle': []},
            {'schemaVersion': 2, 'bundle': paths},
            {'schemaVersion': 1, 'bundle': {'baseline': paths['baseline']}},
            {'schemaVersion': 1, 'bundle': {'candidate': paths['candidate']}},
        ]
        for bad_path in (None, '', '../outside.json', '/outside.json', './snapshot.json',
                         'runtime//snapshot.json', paths['baseline'], item['bundleManifest']):
            invalid.append({'schemaVersion': 1, 'bundle': {**paths, 'candidate': bad_path}})
        self.write([item])
        for content in invalid:
            with self.subTest(content=content):
                self.bundle_task()
                self.assertEqual(self.run_task('--verify', item['id']).returncode, 0)
                if content is None:
                    (self.root / item['bundleManifest']).unlink()
                else:
                    (self.root / item['bundleManifest']).write_text(
                        content if isinstance(content, str) else json.dumps(content))
                self.assertFalse(json.loads(self.run_task('--list').stdout)['tasks'][0]['verified'])
                result = self.run_task('--verify', item['id'])
                self.assertEqual(result.returncode, 2, result.stdout)
                self.assertIsNone(json.loads(result.stdout)['testFirstRun'])
                self.assertEqual(self.run_task('--next').returncode, 2)
                self.assertFalse(json.loads(self.run_task('--list').stdout)['tasks'][0]['verified'])

    def test_linked_or_directory_bundle_snapshots_cannot_be_accepted(self):
        for stage in ('baseline', 'candidate'):
            for kind in ('symlink', 'directory'):
                with self.subTest(stage=stage, kind=kind):
                    item, paths = self.bundle_task()
                    unsafe = f'{stage}-{kind}.json'
                    if kind == 'symlink':
                        (self.root / unsafe).symlink_to(self.root / paths[stage])
                    else:
                        (self.root / unsafe).mkdir()
                    (self.root / item['bundleManifest']).write_text(json.dumps({
                        'schemaVersion': 1, 'bundle': {**paths, stage: unsafe}}))
                    self.write([item])
                    result = self.run_task('--verify', item['id'])
                    self.assertEqual(result.returncode, 2, result.stdout)
                    self.assertIsNone(json.loads(result.stdout)['testFirstRun'])

    def test_verification_cannot_mutate_manifest_bound_snapshots(self):
        for stage in ('baseline', 'candidate'):
            with self.subTest(stage=stage):
                item, paths = self.bundle_task()
                module = f'mutate_{stage}'
                (self.root / f'{module}.py').write_text(
                    'import unittest\nfrom pathlib import Path\n'
                    'class MutationTest(unittest.TestCase):\n'
                    '    def test_change_snapshot(self):\n'
                    f'        Path({paths[stage]!r}).write_text("changed")\n')
                item['reads'] = [f'{module}.py']
                item['verify'] = [['python3', '-m', 'unittest', module]]
                self.write([item])
                result = self.run_task('--verify', item['id'])
                self.assertEqual(result.returncode, 1, result.stdout)
                receipt = json.loads(result.stdout)
                self.assertEqual(receipt['commands'][0]['exitCode'], 0)
                self.assertIn('mutated', result.stdout)

    def test_bundle_manifest_field_requires_a_declared_normalized_input(self):
        for path in (None, '', '../manifest.json', './manifest.json', 'undeclared.json'):
            with self.subTest(path=path):
                item = task('T03-10', inputs=['manifest.json'])
                item['bundleManifest'] = path
                self.write([item])
                result = self.run_task('--check')
                self.assertEqual(result.returncode, 2, result.stdout)

    def test_node_builtin_contract_verification_allowed_but_not_arbitrary_scripts(self):
        item = task('T01-01', command=['node', '--experimental-strip-types', '--test',
                                      'tests/contract-integrity.test.mts'])
        self.write([item])
        self.assertEqual(self.run_task('--check').returncode, 0)
        item['verify'] = [['node', '--experimental-strip-types', '--test', 'tests/unknown.mts']]
        self.write([item])
        self.assertEqual(self.run_task('--check').returncode, 2)

    def test_node_tsx_loader_accepts_only_owned_gate_scripts(self):
        item = task('T01-01', command=['node', '--import', 'tsx',
                    'skills/mermaid-diagram-synthesizer/scripts/extract-ast-contracts.ts'])
        self.write([item])
        self.assertEqual(self.run_task('--check').returncode, 0)
        item['verify'] = [['node', '--import', 'tsx', 'tests/unknown.ts']]
        self.write([item])
        self.assertEqual(self.run_task('--check').returncode, 2)
        item['verify'] = [['node', '--import', 'unknown-loader',
                          'scripts/conductor-gate-runner.ts']]
        self.write([item])
        self.assertEqual(self.run_task('--check').returncode, 2)

    def test_browser_tasks_require_explicit_allowed_environment(self):
        item = task('T01-01')
        item['environment'] = {'RUN_BROWSER_TESTS': '1'}
        self.write([item])
        self.assertEqual(self.run_task('--check').returncode, 0)
        item['environment'] = {'NODE_OPTIONS': '--import malicious.mjs'}
        self.write([item])
        self.assertEqual(self.run_task('--check').returncode, 2)

    def test_per_command_test_admission_does_not_apply_to_type_or_ast_checks(self):
        item, reports = self.selected_test_task()
        self.write([item])
        (self.root / 'command-results.json').write_text(json.dumps(reports))
        result = self.run_task('--verify', item['id'])
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        receipt = json.loads(result.stdout)
        self.assertEqual(len(receipt['commands']), 4)
        self.assertEqual(receipt['commands'][2]['stdout'], '')
        self.assertEqual(receipt['commands'][3]['stdout'], '')
        self.assertTrue(json.loads(self.run_task('--list').stdout)['tasks'][0]['verified'])

    def test_each_selected_test_command_requires_positive_complete_execution(self):
        item, reports = self.selected_test_task()
        self.write([item])
        rejected = ('Tests 0 passed (0)\n', 'Test Files 1 passed (1)\n',
                    'Tests 2 passed | 1 skipped (3)\n', 'Tests 2 passed | 1 failed (3)\n',
                    'Tests 2 passed | 1 pending (3)\n', 'Tests 2 passed | 1 todo (3)\n')
        for argv in item['requireTestsRunFor']:
            key = ' '.join(argv[1:])
            for output in rejected:
                with self.subTest(argv=argv, output=output):
                    reports[key] = {'stdout': output}
                    (self.root / 'command-results.json').write_text(json.dumps(reports))
                    result = self.run_task('--verify', item['id'])
                    self.assertEqual(result.returncode, 1, result.stdout)
                    receipt = json.loads(result.stdout)
                    self.assertIn('Test gate', ' '.join(receipt['diagnostics']))
                    if argv == item['testFirst']:
                        self.assertEqual(receipt['commands'], [])
                    self.assertFalse(json.loads(self.run_task('--list').stdout)['tasks'][0]['verified'])
            reports[key] = {'stdout': 'Tests 3 passed (3)\n'}

    def test_selected_test_commands_must_be_declared_exact_unambiguous_arguments(self):
        invalid = (None, True, [], ['pnpm', 'exec', 'vitest', 'run'],
                   [['pnpm', 'exec', 'vitest', 'run', 'undeclared.spec.ts']])
        item, _ = self.selected_test_task()
        cases = [*invalid, [item['testFirst'], item['testFirst']]]
        for selection in cases:
            with self.subTest(selection=selection):
                item['requireTestsRunFor'] = selection
                self.write([item])
                result = self.run_task('--check')
                self.assertEqual(result.returncode, 2, result.stdout)

    def test_receipt_freshness_rechecks_every_declared_test_result(self):
        item, reports = self.selected_test_task()
        self.write([item])
        (self.root / 'command-results.json').write_text(json.dumps(reports))
        for change in ('test-first-skip', 'verify-skip', 'missing-command', 'wrong-command', 'failed-command'):
            with self.subTest(change=change):
                self.assertEqual(self.run_task('--verify', item['id']).returncode, 0)
                target = self.root / f"conductor/.runtime/task-receipts/{item['id']}.json"
                receipt = json.loads(target.read_text())
                if change == 'test-first-skip':
                    receipt['testFirstRun']['stdout'] = 'Tests 3 passed | 1 skipped (4)\n'
                elif change == 'verify-skip':
                    receipt['commands'][1]['stdout'] = 'Tests 3 passed | 1 skipped (4)\n'
                elif change == 'missing-command':
                    receipt['commands'].pop()
                elif change == 'wrong-command':
                    receipt['commands'][1]['argv'] = ['pnpm', 'exec', 'vitest', 'run', 'other.spec.ts']
                else:
                    receipt['commands'][1]['exitCode'] = 1
                target.write_text(json.dumps(receipt))
                self.assertFalse(json.loads(self.run_task('--list').stdout)['tasks'][0]['verified'])

    def test_reported_skipped_browser_test_cannot_pass(self):
        fake = self.root / 'node'
        fake.write_text('#!/bin/sh\necho "Tests 1 skipped"\n')
        fake.chmod(0o755)
        item = task('T01-01', command=['node', '--version'])
        item['requireTestsRun'] = True
        self.write([item])
        old = os.environ.get('PATH', '')
        try:
            os.environ['PATH'] = str(self.root) + os.pathsep + old
            result = self.run_task('--verify', 'T01-01')
        finally:
            os.environ['PATH'] = old
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn('skipped', result.stdout)

    def test_coloured_test_counts_preserve_strict_execution_admission(self):
        # Pinned Vitest on GitHub surrounds counts with SGR display sequences.
        colour = lambda text: '\x1b[1m\x1b[32m' + text + '\x1b[39m\x1b[22m'
        files = ' Test Files ' + colour('1 passed') + ' (1)\n'
        reports = [
            (files + '\x1b[2m      Tests \x1b[22m ' + colour('8 passed') + ' (8)\n', 0),
            ('Tests 8 passed (8)\n', 0),
            (files + 'Tests ' + colour('8 passed') + ' | ' + colour('1 skipped') + '\n', 1),
            (files + 'Tests ' + colour('8 passed') + ' | ' + colour('1 pending') + '\n', 1),
            (files + 'Tests ' + colour('8 passed') + ' | ' + colour('1 todo') + '\n', 1),
            (files + 'Tests ' + colour('8 passed') + ' | ' + colour('1 failed') + '\n', 1),
            (files + 'Tests ' + colour('0 passed') + ' (0)\n', 1),
            (files, 1),
            ('Test Files 1 passed (1)\nTests 0 passed (0)\n', 1),
            ('Test Files 1 passed (1)\n', 1),
            ('Ran 1 test in 0.1s\n\nOK\n', 0),
            ('Ran 1 test in 0.1s\n\nOK (skipped=1)\n', 1),
        ]
        fake = self.root / 'node'
        item = task('T01-01', command=['node', '--version'])
        item['requireTestsRun'] = True
        self.write([item])
        old = os.environ.get('PATH', '')
        try:
            os.environ['PATH'] = str(self.root) + os.pathsep + old
            for output, expected in reports:
                with self.subTest(output=output):
                    fake.write_text('#!/usr/bin/env python3\nimport sys\nsys.stdout.write(' + repr(output) + ')\n')
                    fake.chmod(0o755)
                    result = self.run_task('--verify', 'T01-01')
                    self.assertEqual(result.returncode, expected, result.stdout)
                    receipt = json.loads(result.stdout)
                    self.assertEqual(receipt['commands'][0]['stdout'], output)
        finally:
            os.environ['PATH'] = old

    def test_browser_environment_is_forwarded_to_the_check(self):
        fake = self.root / 'node'
        fake.write_text('#!/bin/sh\nif [ "$RUN_BROWSER_TESTS" = "1" ]; then echo "Tests 1 passed"; else echo "Tests 1 skipped"; fi\n')
        fake.chmod(0o755)
        item = task('T01-01', command=['node', '--version'])
        item['requireTestsRun'] = True
        item['environment'] = {'RUN_BROWSER_TESTS': '1'}
        self.write([item])
        old = os.environ.get('PATH', '')
        try:
            os.environ['PATH'] = str(self.root) + os.pathsep + old
            result = self.run_task('--verify', 'T01-01')
        finally:
            os.environ['PATH'] = old
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertEqual(json.loads(result.stdout)['commands'][0]['stdout'].strip(), 'Tests 1 passed')

    def test_failed_verification_does_not_write_a_passing_receipt(self):
        self.write([task('T01-01', command=['python3', '-m', 'py_compile', 'missing.py'])])
        result = self.run_task('--verify', 'T01-01')
        self.assertEqual(result.returncode, 1)
        self.assertEqual(json.loads(result.stdout)['status'], 'fail')
        self.assertEqual(json.loads((self.root / 'conductor/.runtime/task-receipts/T01-01.json').read_text())['status'], 'fail')

    def test_a_failing_test_first_command_blocks_verification_even_if_verify_would_pass(self):
        item = task('T01-01')
        item['testFirst'] = ['python3', '-m', 'py_compile', 'missing-test-file.py']
        self.write([item])
        result = self.run_task('--verify', 'T01-01')
        self.assertEqual(result.returncode, 1, result.stdout)
        receipt = json.loads(result.stdout)
        self.assertEqual(receipt['status'], 'fail')
        self.assertEqual(receipt['testFirstRun']['exitCode'], 1)
        self.assertEqual(receipt['commands'], [])

    def test_a_passing_test_first_command_is_bound_to_receipt(self):
        self.write([task('T01-01', inputs=['example.py'])])
        result = self.run_task('--verify', 'T01-01')
        self.assertEqual(result.returncode, 0, result.stdout)
        receipt = json.loads(result.stdout)
        self.assertEqual(receipt['testFirstRun']['argv'],
                         ['python3', '-m', 'py_compile', 'example.py'])
        self.assertEqual(receipt['testFirstRun']['exitCode'], 0)

    def test_read_only_context_change_invalidates_old_receipt(self):
        (self.root / 'context.md').write_text('stable context\n')
        item = task('T01-01')
        item['reads'] = ['context.md']
        self.write([item])
        result = self.run_task('--verify', 'T01-01')
        self.assertEqual(result.returncode, 0, result.stdout)
        receipt = json.loads(result.stdout)
        self.assertEqual(len(receipt['reads']['context.md']), 64)
        (self.root / 'context.md').write_text('revised context\n')
        self.assertEqual(json.loads(self.run_task('--next').stdout)['task']['id'], 'T01-01')

    def test_missing_read_only_context_is_a_blocker_not_a_ready_task(self):
        item = task('T01-01')
        item['reads'] = ['missing-styleguide.md']
        self.write([item])
        report = self.run_task('--next')
        self.assertEqual(report.returncode, 2)
        self.assertIn('missing-styleguide.md', report.stdout)
        self.assertEqual(self.run_task('--verify', 'T01-01').returncode, 2)

    def test_installed_checkout_excludes_overlay_only_maintenance_tasks(self):
        (self.root/'packages/mermaid').mkdir(parents=True)
        (self.root/'packages/mermaid/package.json').write_text('{"name":"mermaid"}\n')
        overlay=task('T01-01')
        overlay['executionScope']='overlay'
        installed=task('T01-02')
        installed['executionScope']='installed'
        self.write([overlay, installed])
        next_task=self.run_task('--next')
        self.assertEqual(next_task.returncode,0,next_task.stdout)
        self.assertEqual(json.loads(next_task.stdout)['task']['id'],'T01-02')
        wrong=self.run_task('--verify','T01-01')
        self.assertEqual(wrong.returncode,2,wrong.stdout)
        self.assertIn('not applicable',wrong.stdout.lower())

    def test_execution_scope_values_are_strictly_validated(self):
        bad=task('T01-01')
        bad['executionScope']='anywhere'
        self.write([bad])
        self.assertEqual(self.run_task('--check').returncode,2)


if __name__ == '__main__':
    unittest.main()
