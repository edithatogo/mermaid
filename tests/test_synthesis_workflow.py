"""Execute hosted workflow control code with local Git and archive fixtures.

These are workflow-boundary tests, not provider or production acceptance receipts.
The independent archive auditor runs unchanged; preflight and the external Node
controller are process fixtures so this suite needs only the Python standard library.
"""
from __future__ import annotations

import ast
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import textwrap
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / '.github/workflows/mermaid-conductor-synthesis.yml'
ACCEPTANCE_WORKFLOW = ROOT / '.github/workflows/mermaid-conductor-acceptance.yml'
ADMIT = 'Admit the exact control record and writable leaf branch'
RESTORE = 'Validate the checkpoint and deliver only its matching live response'
CONTROLLER = 'Execute the actual provider/controller sequence and fixed gates'
ENFORCE = 'Enforce the observed controller outcome'
CHECKPOINT = 'Preserve the exact checkpoint and unaccepted source, then push only this leaf'

SPEC = importlib.util.spec_from_file_location(
    'workflow_admission_fixture', Path(__file__).with_name('test_final_admission.py'))
assert SPEC and SPEC.loader
ADMISSION = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(ADMISSION)


def inline_python(step: str) -> str:
    """Read the executable heredoc from the existing workflow, without copying its logic."""
    section = WORKFLOW.read_text().split(f'      - name: {step}\n', 1)[1]
    section = section.split('\n      - ', 1)[0]
    return textwrap.dedent(section.split("          python3 - <<'PY'\n", 1)[1]
                          .split('          PY\n', 1)[0])


class AcceptanceContextTests(unittest.TestCase):
    def test_installed_upload_retains_caption_documentation_evidence_on_failure(self):
        step = 'Retain logs, actual reports and task receipts, including failed runs'
        section = ACCEPTANCE_WORKFLOW.read_text().split(f'      - name: {step}\n', 1)[1]
        section = section.split('\n      - ', 1)[0]
        self.assertIn('        if: always()\n', section)
        self.assertIn('          include-hidden-files: true\n', section)
        self.assertIn('          if-no-files-found: error\n', section)
        self.assertIn('          retention-days: 30\n', section)
        block = section.split('          path: |\n', 1)[1]
        block = block.split('          include-hidden-files:', 1)[0]
        paths = [line.strip() for line in block.splitlines() if line.strip()]
        for path in ('conductor/.runtime/task-receipts/',
                     'conductor/.runtime/diagram_usecase_*/',
                     'conductor/.runtime/browser-evidence/',
                     'conductor/.runtime/usecase-caption-clearance/'):
            with self.subTest(path=path):
                self.assertEqual(paths.count(path), 1)

    def test_preparation_executes_exact_immutable_task_requests(self):
        """Run the real preparation step; record only its external Node boundary."""
        step = 'Generate current source context before immutable receipt checks'
        section = ACCEPTANCE_WORKFLOW.read_text().split(f'      - name: {step}\n', 1)[1]
        script = textwrap.dedent(section.split('\n      - ', 1)[0].split('        run: |\n', 1)[1])
        catalog = json.loads((ROOT / 'conductor/task-catalog.json').read_text())
        tasks = {task['id']: task for task in catalog['tasks']}
        expected = [command for task_id in ('T01-05', 'T01-06')
                    for command in tasks[task_id]['verify'] if command[0] == 'node']
        with tempfile.TemporaryDirectory(prefix='acceptance-context-') as directory:
            root = Path(directory)
            (root / 'conductor').mkdir()
            (root / 'conductor/task-catalog.json').write_text(json.dumps(catalog))
            evidence = root / 'evidence'
            evidence.mkdir()
            binary = root / 'bin'
            binary.mkdir()
            node = binary / 'node'
            node.write_text(f'#!{sys.executable}\n' + textwrap.dedent("""
                import json, sys
                from pathlib import Path
                with Path('commands.jsonl').open('a') as output:
                    output.write(json.dumps(['node', *sys.argv[1:]]) + '\\n')
                print('{}')
            """))
            node.chmod(0o755)
            result = subprocess.run(
                ['bash', '-e', '-o', 'pipefail', '-c', script], cwd=root,
                env={**os.environ, 'EVIDENCE': str(evidence),
                     'PATH': str(binary) + os.pathsep + os.environ['PATH']},
                capture_output=True, text=True, timeout=20)
            self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
            observed = [json.loads(line) for line in (root / 'commands.jsonl').read_text().splitlines()]
            self.assertEqual(observed, expected)
            self.assertEqual([command[command.index('--track') + 1] for command in observed
                              if '--track' in command], ['conductor/tracks/context_smoke'])
            for name in ('context-extraction.log', 'context-routing.log'):
                self.assertEqual((evidence / name).read_text(), '{}\n')


class CheckpointValidatorTests(unittest.TestCase):
    def test_existing_production_mode_reaches_checkpoint_validator(self):
        """Run the workflow's real Node wrapper against a recording module."""
        script = ast.parse(inline_python(CHECKPOINT))
        validator = next(
            node.value.value for node in ast.walk(script)
            if isinstance(node, ast.Assign)
            and any(isinstance(target, ast.Name) and target.id == 'validator'
                    for target in node.targets)
            and isinstance(node.value, ast.Constant))
        with tempfile.TemporaryDirectory(prefix='checkpoint-validator-') as directory:
            root = Path(directory)
            module = root / 'skills/mermaid-diagram-synthesizer/scripts/orchestrate-diagram.ts'
            module.parent.mkdir(parents=True)
            module.write_text(
                "import { writeFileSync } from 'node:fs';\n"
                "export async function validateResumeChanges(...args) {\n"
                "  writeFileSync('observed.json', JSON.stringify(args));\n}\n")
            track = root / 'track'
            track.mkdir()
            for kind, expected in [('existing-production', True), ('new-diagram', False),
                                   ('adopted-grammar', False), (None, False)]:
                with self.subTest(kind=kind):
                    metadata = {'diagramId': 'usecase', 'pendingChanges': []}
                    if kind is not None:
                        metadata['qualificationKind'] = kind
                    (track / 'metadata.json').write_text(json.dumps(metadata))
                    subprocess.run(['node', '--input-type=module', '--eval', validator,
                                    str(track)], cwd=root, check=True, capture_output=True)
                    observed = json.loads((root / 'observed.json').read_text())
                    self.assertEqual(observed, [str(root), 'usecase', [], expected])


class SynthesisWorkflowTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(prefix='synthesis-workflow-')
        self.addCleanup(directory.cleanup)
        self.base = Path(directory.name)
        self.root = self.base / 'repository'
        self.archived = ADMISSION.FinalAdmissionTests().make_complete_shape_fixture(self.root)
        self.track = Path(self.archived).name
        # Model native checkpoints: build bytes live only in the retained runtime,
        # not in the source checkout that will be used for historical admission.
        for stage in ('baseline', 'candidate'):
            artifact = self.root / f'conductor/.runtime/{self.track}/{stage}/chunks/output.js'
            artifact.parent.mkdir(parents=True)
            artifact.write_bytes((self.root / f'dist/{stage}.js').read_bytes())
            snapshot = artifact.parent.parent / 'bundle-snapshot.json'
            original = json.loads(snapshot.read_text())
            original['outputs'] = {str(artifact.relative_to(self.root)):
                                   next(iter(original['outputs'].values()))}
            original['entry'] = str(artifact.relative_to(self.root))
            snapshot.write_text(json.dumps(original))
            metafile = snapshot.parent / 'metafile.json'
            if metafile.is_file():
                metadata = json.loads(metafile.read_text())
                metadata['outputs'] = {str(artifact.relative_to(self.root)):
                                       next(iter(metadata['outputs'].values()))}
                metafile.write_text(json.dumps(metadata))
        self.git('rm', '-rq', '--cached', '--ignore-unmatch', '--', 'conductor/.runtime')
        self.assertIn('conductor/.runtime/', (self.root / '.gitignore').read_text())
        self.git('add', '--', '.gitignore')
        self.git('commit', '-qm', 'Keep native runtime separate from source', '--allow-empty')
        self.ref = 'refs/heads/conductor/production-completion-fixture'
        self.git('checkout', '-qb', self.ref.removeprefix('refs/heads/'))
        self.remote = self.base / 'origin.git'
        subprocess.run(['git', 'init', '--bare', '-q', str(self.remote)], check=True)
        self.git('remote', 'add', 'origin', str(self.remote))
        self.evidence = self.base / 'evidence'
        self.evidence.mkdir()
        self.restore = self.base / 'restore'
        self.runtime = self.base / 'original-runtime'
        shutil.copytree(self.root / 'conductor/.runtime', self.runtime)
        self.environment = {
            **os.environ, 'GITHUB_REF': self.ref,
            'GITHUB_OUTPUT': str(self.base / 'output'),
            'GITHUB_STEP_SUMMARY': str(self.base / 'summary'),
            'SYNTHESIS_EVIDENCE': str(self.evidence),
            'SYNTHESIS_RESTORE': str(self.restore),
        }
        scripts = self.root / 'scripts'
        scripts.mkdir()
        shutil.copy2(ROOT / 'scripts/verify-production-acceptance.py', scripts)
        shutil.copy2(ROOT / 'scripts/conductor-task.py', scripts)
        (scripts / 'acceptance-preflight.py').write_text(
            '# Process fixture: prerequisite checks are outside this workflow-control test.\n')
        self.git('add', '--', 'scripts')
        self.git('commit', '-qm', 'Workflow process fixtures')
        self.control = {
            'schemaVersion': 1, 'name': 'carepath', 'spec': 'Structural admission fixture.',
            'track': self.track, 'previousRunId': 42,
        }
        self.save_control()
        self.prepare_checkpoint()
        binary = self.base / 'bin'
        binary.mkdir()
        node = binary / 'node'
        node.write_text(f'#!{sys.executable}\n' + textwrap.dedent("""
            import json, os, sys
            from pathlib import Path
            evidence = Path(os.environ['SYNTHESIS_EVIDENCE'])
            observed = {'argv': sys.argv[1:]}
            for name in ('reopen-original-acceptance.json', 'reopen-original-acceptance-exit.json',
                         'reopen-original-source.json'):
                file = evidence / name
                observed[name] = json.loads(file.read_text()) if file.is_file() else None
            (evidence / 'controller-invocation.json').write_text(json.dumps(observed))
            control = json.loads(Path('conductor/synthesis-control.json').read_text())
            print(json.dumps({'status': 'awaiting_provider',
                              'track': 'conductor/tracks/' + control.get('track', 'diagram_fixture_new')}))
            sys.exit(75)
        """))
        node.chmod(0o755)
        self.environment['PATH'] = str(binary) + os.pathsep + os.environ['PATH']
        self.executions = []

    def tearDown(self):
        destination = os.environ.get('SYNTHESIS_WORKFLOW_TEST_EVIDENCE')
        if destination:
            target = Path(destination) / self.id()
            shutil.copytree(self.evidence, target, dirs_exist_ok=True)
            (target / 'executions.json').write_text(json.dumps(self.executions, indent=2) + '\n')

    def git(self, *arguments):
        return subprocess.run(['git', '-C', str(self.root), *arguments], check=True,
                              text=True, capture_output=True).stdout.strip()

    def save_control(self):
        (self.root / 'conductor/synthesis-control.json').write_text(json.dumps(self.control))
        self.git('add', '--', 'conductor/synthesis-control.json')
        self.git('commit', '-qm', 'Workflow control fixture', '--allow-empty')
        self.head = self.git('rev-parse', 'HEAD')
        self.environment['GITHUB_SHA'] = self.head
        self.git('push', '-q', 'origin', f'HEAD:{self.ref}')

    def prepare_checkpoint(self, status='completed', **changes):
        shutil.rmtree(self.restore, ignore_errors=True)
        shutil.copytree(self.runtime, self.restore / 'runtime')
        shutil.rmtree(self.root / 'conductor/.runtime', ignore_errors=True)
        self.checkpoint = {
            'schemaVersion': 1, 'runId': 42, 'branch': self.ref, 'name': 'carepath',
            'track': self.track, 'headCommit': self.head, 'status': status,
            'specificationSha256': hashlib.sha256(self.control['spec'].encode()).hexdigest(),
            **changes,
        }
        (self.restore / 'checkpoint.json').write_text(json.dumps(self.checkpoint))
        (self.restore / 'outcome.json').write_text(json.dumps(
            {'status': 'completed', 'track': self.archived}))

    def run_step(self, step, **environment):
        script = inline_python(step)
        result = subprocess.run([sys.executable, '-c', script], cwd=self.root,
                                env={**self.environment, **environment}, capture_output=True,
                                text=True, timeout=20)
        self.executions.append({
            'step': step, 'scriptSha256': hashlib.sha256(script.encode()).hexdigest(),
            'control': dict(self.control), 'checkpoint': dict(self.checkpoint),
            'exitCode': result.returncode, 'stdout': result.stdout, 'stderr': result.stderr,
        })
        return result

    def assert_passes(self, result):
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)

    def capture_parser_distribution_input(self):
        """Model the physical parser/dist inputs emitted by the real hosted build."""
        old_key = '../parser/src/language/generated/module.ts'
        new_key = '../parser/dist/mermaid-parser.core.mjs'
        old_path = 'packages/parser/src/language/generated/module.ts'
        new_path = 'packages/parser/dist/mermaid-parser.core.mjs'
        runtime = self.restore / 'runtime' / self.track / 'candidate'
        source_file = runtime / 'source-inputs.json'
        source = json.loads(source_file.read_text())
        source['inputs'][new_key] = source['inputs'].pop(old_key)
        checksum = hashlib.sha256(json.dumps(source['inputs'], ensure_ascii=False,
                                             separators=(',', ':')).encode()).hexdigest()
        source['sourceManifestSha256'] = checksum
        source_file.write_text(json.dumps(source))
        metafile = runtime / 'metafile.json'
        metadata = json.loads(metafile.read_text())
        metadata['inputs'][new_path] = metadata['inputs'].pop(old_path)
        for output in metadata['outputs'].values():
            output['inputs'][new_path] = output['inputs'].pop(old_path)
        metafile.write_text(json.dumps(metadata))
        snapshot_file = runtime / 'bundle-snapshot.json'
        snapshot = json.loads(snapshot_file.read_text())
        snapshot['build']['sourceRevision'] = source['sourceCommit'] + ':inputs-sha256:' + checksum
        for output in snapshot['outputs'].values():
            output['modules'] = [new_path if name == old_path else name
                                 for name in output['modules']]
        snapshot_file.write_text(json.dumps(snapshot))
        target = self.root / new_path
        target.parent.mkdir(parents=True, exist_ok=True)
        content = (self.root / old_path).read_bytes()
        target.write_bytes(content)
        return new_path, content

    def test_reopen_restores_exact_parser_distribution_inputs(self):
        relative, content = self.capture_parser_distribution_input()
        self.reopen('Requalify with the original exact parser package output.')
        self.assert_passes(self.run_step(RESTORE))
        # The complete input/output graph is valid before the historical replay.
        audit = ADMISSION.FinalAdmissionTests().call(self.root)
        self.assertEqual(audit.returncode, 0, audit.stdout + audit.stderr)
        self.assert_passes(self.run_step(CONTROLLER))
        restored = json.loads((self.evidence / 'reopen-restored-source-inputs.json').read_text())
        self.assertIn({'path': relative, 'sha256': hashlib.sha256(content).hexdigest(),
                       'bytes': len(content)}, restored['inputs'])
        history = json.loads((self.evidence / 'reopen-original-source.json').read_text())
        self.assertEqual((Path(history['auditRoot']) / relative).read_bytes(), content)
        self.assertEqual((self.root / relative).read_bytes(), content)
        self.assertTrue((self.evidence / 'controller-invocation.json').is_file())

    def test_reopen_rejects_changed_or_missing_parser_distribution_inputs(self):
        relative, content = self.capture_parser_distribution_input()
        self.reopen('Keep parser package provenance exact.')
        self.assert_passes(self.run_step(RESTORE))
        target = self.root / relative
        for change in ('modified', 'missing'):
            with self.subTest(change=change):
                receiving = b'// receiving parser build differs from captured bytes\n'
                if change == 'modified':
                    target.write_bytes(receiving)
                else:
                    target.unlink()
                result = self.run_step(CONTROLLER)
                self.assertNotEqual(result.returncode, 0)
                self.assertIn('Exact historical generated/dependency input unavailable: ' + relative,
                              result.stderr)
                self.assertFalse((self.evidence / 'controller-invocation.json').exists())
                if change == 'modified':
                    self.assertEqual(target.read_bytes(), receiving)
                else:
                    self.assertFalse(target.exists())

    def reopen(self, reason='Repair the required beta documentation.'):
        self.control['reopenQuality'] = reason
        self.save_control()

    def test_existing_control_without_reopen_still_admits_resume_and_new_track(self):
        self.assert_passes(self.run_step(ADMIT))
        self.assertIn('previous_run=42', (self.base / 'output').read_text())
        self.control.pop('track')
        self.control.pop('previousRunId')
        self.save_control()
        self.assert_passes(self.run_step(ADMIT))
        self.assertTrue((self.base / 'output').read_text().endswith('previous_run=\n'))

    def test_bounded_nonblank_quality_reopen_is_admitted(self):
        for reason in ('Repair beta docs.\nPreserve the original evidence.', 'x' * 2000, '🧭' * 2000):
            with self.subTest(reasonLength=len(reason)):
                self.reopen(reason)
                self.assert_passes(self.run_step(ADMIT))
                self.assertEqual(json.loads((self.root / 'conductor/synthesis-control.json')
                                            .read_text())['reopenQuality'], reason)

    def test_explicit_existing_production_mode_is_admitted_and_forwarded(self):
        self.control.pop('track')
        self.control.pop('previousRunId')
        self.control['requalifyExisting'] = True
        self.save_control()
        self.assert_passes(self.run_step(ADMIT))
        self.assert_passes(self.run_step(CONTROLLER))
        invocation = json.loads((self.evidence / 'controller-invocation.json').read_text())
        self.assertIn('--requalify-existing', invocation['argv'])
        self.assertNotIn('--adopt-existing', invocation['argv'])
        self.assertNotIn('--resume', invocation['argv'])

    def test_first_run_false_existing_production_mode_retains_adoption(self):
        self.control.pop('track')
        self.control.pop('previousRunId')
        self.control['requalifyExisting'] = False
        self.save_control()
        self.assert_passes(self.run_step(ADMIT))
        self.assert_passes(self.run_step(CONTROLLER))
        invocation = json.loads((self.evidence / 'controller-invocation.json').read_text())
        self.assertIn('--adopt-existing', invocation['argv'])
        self.assertNotIn('--requalify-existing', invocation['argv'])
        self.assertNotIn('--resume', invocation['argv'])

    def test_existing_production_mode_rejects_non_boolean_values(self):
        for value in (None, 0, 1, 'true', [], {}):
            with self.subTest(value=value):
                self.control['requalifyExisting'] = value
                self.save_control()
                self.assertNotEqual(self.run_step(ADMIT).returncode, 0)

    def test_reopen_requires_bounded_reason_exact_resume_and_no_response(self):
        original = dict(self.control)
        invalid = [
            {'reopenQuality': None}, {'reopenQuality': True}, {'reopenQuality': 2},
            {'reopenQuality': ''}, {'reopenQuality': ' \t\n'}, {'reopenQuality': 'x' * 2001},
            {'reopenQuality': '🧭' * 2001},
            {'reopenQuality': 'Repair', 'response': 'conductor/provider-responses/' + 'a' * 32 + '.json'},
            {'reopenQuality': 'Repair', 'response': None},
            {'reopenQuality': 'Repair', 'track': None, 'previousRunId': None},
            {'reopenQuality': 'Repair', 'track': None},
            {'reopenQuality': 'Repair', 'previousRunId': None},
        ]
        for fields in invalid:
            with self.subTest(fields=fields):
                self.control = {**original, **fields}
                self.save_control()
                self.assertNotEqual(self.run_step(ADMIT).returncode, 0)

    def test_control_still_rejects_non_leaf_and_stale_heads(self):
        self.assertNotEqual(self.run_step(ADMIT, GITHUB_REF='refs/heads/master').returncode, 0)
        self.assertNotEqual(self.run_step(ADMIT, GITHUB_SHA='0' * 40).returncode, 0)

    def test_reopen_only_restores_a_completed_checkpoint(self):
        self.reopen()
        for status in ('in_progress', 'awaiting_provider', 'blocked', None):
            with self.subTest(status=status):
                self.prepare_checkpoint(status)
                self.assertNotEqual(self.run_step(RESTORE).returncode, 0)
                self.assertFalse((self.root / 'conductor/.runtime').exists())
        self.prepare_checkpoint()
        self.assert_passes(self.run_step(RESTORE))
        restored = self.root / f'conductor/.runtime/{self.track}/candidate/bundle-snapshot.json'
        self.assertEqual(restored.read_bytes(),
                         (self.runtime / self.track / 'candidate/bundle-snapshot.json').read_bytes())

    def test_completed_checkpoint_still_rejects_a_provider_response(self):
        self.control['response'] = 'conductor/provider-responses/' + 'a' * 32 + '.json'
        self.save_control()
        self.assertNotEqual(self.run_step(RESTORE).returncode, 0)
        self.assertFalse((self.root / 'conductor/.runtime').exists())

    def test_resume_identity_and_commit_ancestry_remain_required(self):
        self.reopen()
        for changes in ({'runId': 41}, {'specificationSha256': '0' * 64},
                        {'branch': 'refs/heads/master'}, {'headCommit': '0' * 40}):
            with self.subTest(changes=changes):
                self.prepare_checkpoint(**changes)
                self.assertNotEqual(self.run_step(RESTORE).returncode, 0)
                self.assertFalse((self.root / 'conductor/.runtime').exists())

    def test_completed_replay_without_reason_never_invokes_controller(self):
        self.assert_passes(self.run_step(RESTORE))
        self.assert_passes(self.run_step(CONTROLLER))
        replay = json.loads((self.evidence / 'qualification-replay.json').read_text())
        self.assertFalse(replay['controllerInvoked'])
        self.assertFalse(replay['providerInvoked'])
        self.assertFalse((self.evidence / 'controller-invocation.json').exists())
        self.assertEqual(json.loads((self.evidence / 'acceptance.json').read_text())['status'], 'pass')

    def test_reopen_audits_original_archive_before_exact_controller_invocation(self):
        reason = 'Repair beta documentation.\nKeep the original phase history.'
        self.reopen(reason)
        original = (self.root / self.archived / 'metadata.json').read_bytes()
        self.assert_passes(self.run_step(ADMIT))
        self.assert_passes(self.run_step(RESTORE))
        self.assert_passes(self.run_step(CONTROLLER))
        invocation = json.loads((self.evidence / 'controller-invocation.json').read_text())
        argv = invocation['argv']
        self.assertEqual(argv[argv.index('--resume') + 1], self.track)
        self.assertEqual(argv[argv.index('--reopen-quality') + 1], reason)
        self.assertEqual(argv[argv.index('--spec') + 1], self.control['spec'])
        self.assertEqual(invocation['reopen-original-acceptance.json']['status'], 'pass')
        self.assertEqual(invocation['reopen-original-acceptance-exit.json']['exitCode'], 0)
        self.assertTrue((self.evidence / 'reopen-original-acceptance.log').read_text())
        self.assertFalse((self.evidence / 'qualification-replay.json').exists())
        self.assertEqual((self.root / self.archived / 'metadata.json').read_bytes(), original)
        self.assertEqual(json.loads((self.evidence / 'outcome.json').read_text())['status'],
                         'awaiting_provider')

    def test_failed_original_audit_is_retained_and_blocks_controller(self):
        self.reopen()
        (self.restore / f'runtime/{self.track}/candidate/chunks/output.js').write_text(
            'Changed original build bytes')
        self.assert_passes(self.run_step(RESTORE))
        self.assertNotEqual(self.run_step(CONTROLLER).returncode, 0)
        self.assertFalse((self.evidence / 'controller-invocation.json').exists())
        audit = json.loads((self.evidence / 'reopen-original-acceptance.json').read_text())
        self.assertEqual(audit['status'], 'blocked')
        self.assertTrue(any('candidate/chunks/output.js' in item and 'changed' in item.lower()
                            for item in audit['blockers']))
        self.assertEqual(json.loads((self.evidence / 'reopen-original-acceptance-exit.json')
                                   .read_text())['exitCode'], 2)
        self.assertTrue((self.evidence / 'reopen-original-acceptance.log').read_text())

    def test_reopen_audits_checkpoint_in_detached_checkout_without_accepting_receiving_source(self):
        original_sha = self.checkpoint['headCommit']
        source = self.root / 'packages/mermaid/src/diagrams/carepath/carepathDb.ts'
        original = source.read_bytes()
        source.write_text('// Receiving implementation needs fresh quality gates.\n')
        self.git('add', '--', str(source.relative_to(self.root)))
        self.reopen('Requalify received source without rewriting its prior proof.')
        receiving_sha = self.head
        self.assertNotEqual(original_sha, receiving_sha)
        self.assert_passes(self.run_step(RESTORE))
        self.assert_passes(self.run_step(CONTROLLER))
        binding = json.loads((self.evidence / 'reopen-original-source.json').read_text())
        self.assertEqual(binding['auditedSourceCommit'], original_sha)
        self.assertEqual(binding['receivingSourceCommit'], receiving_sha)
        self.assertFalse(binding['receivingSourceAccepted'])
        self.assertEqual(binding['originalRunId'], 42)
        self.assertEqual(binding['track'], self.archived)
        historical = Path(binding['auditRoot'])
        self.assertTrue(historical.is_relative_to(self.base))
        self.assertNotEqual(historical, self.root)
        result = subprocess.run(['git', '-C', str(historical), 'symbolic-ref', '-q', 'HEAD'],
                                capture_output=True, check=False)
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(subprocess.check_output(['git', '-C', str(historical), 'rev-parse', 'HEAD'],
                                                text=True).strip(), original_sha)
        self.assertEqual((historical / source.relative_to(self.root)).read_bytes(), original)
        for file in (self.restore / 'runtime').rglob('*'):
            if file.is_file():
                self.assertEqual((historical / 'conductor/.runtime' /
                                  file.relative_to(self.restore / 'runtime')).read_bytes(),
                                 file.read_bytes())
        self.assertEqual(source.read_text(), '// Receiving implementation needs fresh quality gates.\n')
        self.assertEqual(self.git('rev-parse', 'HEAD'), receiving_sha)
        self.assertFalse((self.evidence / 'acceptance.json').exists())
        self.assertEqual(json.loads((self.evidence / 'outcome.json').read_text())['status'],
                         'awaiting_provider')

    def test_reopen_rejects_changed_original_archive_bytes(self):
        self.reopen()
        file = self.root / self.archived / 'metadata.json'
        file.write_text(file.read_text() + '\n')
        changed = file.read_bytes()
        self.assert_passes(self.run_step(RESTORE))
        result = self.run_step(CONTROLLER)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Original archive or capability bytes changed', result.stderr)
        self.assertFalse((self.evidence / 'controller-invocation.json').exists())
        self.assertEqual(file.read_bytes(), changed)

    def test_reopen_rejects_committed_original_archive_drift(self):
        file = self.root / self.archived / 'plan.md'
        file.write_text('Changed original archive plan.\n')
        self.git('add', '--', str(file.relative_to(self.root)))
        self.reopen()
        self.assert_passes(self.run_step(RESTORE))
        result = self.run_step(CONTROLLER)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Original archive or capability bytes changed', result.stderr)
        self.assertFalse((self.evidence / 'controller-invocation.json').exists())
        self.assertEqual(file.read_text(), 'Changed original archive plan.\n')

    def test_reopen_rejects_changed_capability_bytes(self):
        self.reopen()
        file = self.root / 'conductor/capabilities.json'
        file.write_text(file.read_text() + '\n')
        changed = file.read_bytes()
        self.assert_passes(self.run_step(RESTORE))
        result = self.run_step(CONTROLLER)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Original archive or capability bytes changed', result.stderr)
        self.assertFalse((self.evidence / 'controller-invocation.json').exists())
        self.assertEqual(file.read_bytes(), changed)

    def test_reopen_rejects_untracked_original_archive_additions(self):
        self.reopen()
        file = self.root / self.archived / 'unrecorded.json'
        file.write_text('{}')
        self.assert_passes(self.run_step(RESTORE))
        result = self.run_step(CONTROLLER)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Original archive or capability bytes changed', result.stderr)
        self.assertFalse((self.evidence / 'controller-invocation.json').exists())
        self.assertEqual(file.read_text(), '{}')

    def test_reopen_rejects_proof_byte_drift_hidden_by_git_text_normalization(self):
        file = self.root / 'conductor/capabilities.json'
        file.write_text(json.dumps(json.loads(file.read_text()), indent=2) + '\n')
        self.git('add', '--', 'conductor/capabilities.json')
        self.save_control()
        self.prepare_checkpoint()
        self.reopen()
        (self.root / '.gitattributes').write_text('* text=auto\n')
        file.write_bytes(file.read_bytes().replace(b'\n', b'\r\n'))
        changed = file.read_bytes()
        self.assertEqual(self.git('diff', '--name-only', 'HEAD', '--',
                                  'conductor/capabilities.json'), '')
        self.assert_passes(self.run_step(RESTORE))
        result = self.run_step(CONTROLLER)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Original archive or capability bytes changed', result.stderr)
        self.assertFalse((self.evidence / 'controller-invocation.json').exists())
        self.assertEqual(file.read_bytes(), changed)

    def test_reopen_rechecks_exact_commit_identity_and_ancestry_after_restore(self):
        self.reopen()
        self.assert_passes(self.run_step(RESTORE))
        tree = self.git('rev-parse', 'HEAD^{tree}')
        unrelated = self.git('commit-tree', tree, '-m', 'Unrelated checkpoint fixture')
        blob = self.git('rev-parse', 'HEAD:conductor/capabilities.json')
        for sha in ('HEAD', '0' * 40, blob, unrelated):
            with self.subTest(sha=sha):
                (self.evidence / 'controller-invocation.json').unlink(missing_ok=True)
                self.checkpoint['headCommit'] = sha
                (self.restore / 'checkpoint.json').write_text(json.dumps(self.checkpoint))
                result = self.run_step(CONTROLLER)
                self.assertNotEqual(result.returncode, 0)
                self.assertFalse((self.evidence / 'controller-invocation.json').exists())

    def test_completed_replay_still_audits_receiving_source(self):
        source = self.root / 'packages/mermaid/src/diagrams/carepath/carepathDb.ts'
        source.write_text('// Changed after the original archive.\n')
        self.git('add', '--', str(source.relative_to(self.root)))
        self.save_control()
        self.assert_passes(self.run_step(RESTORE))
        self.assert_passes(self.run_step(CONTROLLER))
        audit = json.loads((self.evidence / 'acceptance.json').read_text())
        self.assertEqual(audit['status'], 'blocked')
        self.assertTrue(any('Production source differs' in item for item in audit['blockers']))
        self.assertFalse((self.evidence / 'reopen-original-source.json').exists())
        self.assertFalse((self.evidence / 'controller-invocation.json').exists())
        (self.evidence / 'task-acceptance.json').write_text(json.dumps({'status': 'pass'}))
        self.assertNotEqual(self.run_step(ENFORCE).returncode, 0)

    def test_completed_outcome_still_requires_independent_task_acceptance(self):
        self.assert_passes(self.run_step(RESTORE))
        self.assert_passes(self.run_step(CONTROLLER))
        (self.evidence / 'task-acceptance.json').write_text(json.dumps(
            {'status': 'fail', 'verifiedCount': 38, 'taskCount': 39}))
        self.assertNotEqual(self.run_step(ENFORCE).returncode, 0)
        (self.evidence / 'task-acceptance.json').write_text(json.dumps(
            {'status': 'pass', 'verifiedCount': 39, 'taskCount': 39}))
        self.assert_passes(self.run_step(ENFORCE))



class RuntimeArtifactWorkflowTests(unittest.TestCase):
    """Exercise the real workflow boundary with a recording auditor process.

    ZIP content validation has its own tests. These cases do not invoke a
    provider, download an artifact, or claim historical production acceptance.
    """

    def setUp(self):
        temporary = tempfile.TemporaryDirectory(prefix='runtime-artifact-workflow-')
        self.addCleanup(temporary.cleanup)
        self.base = Path(temporary.name)
        self.historical = self.base / 'historical-source'
        self.restore = self.base / 'restored-original'
        self.output = self.base / 'byte-audits'
        self.control = {
            'name': 'usecase', 'track': 'diagram_usecase_20270102_78011916',
            'previousRunId': 53329430360, 'reopenQuality': 'Review the actual fifth quality request.',
        }
        self.checkpoint = {
            'schemaVersion': 1, 'runId': 53329430360, 'status': 'completed', 'name': 'usecase',
            'headCommit': '5404c772607982ca48688153594ad3b8f6263e80',
            'branch': 'refs/heads/conductor/production-completion-usecase-20270102',
        }
        self.token = 'workflow-auditor-test-credential'
        self.environment = {
            'GITHUB_REPOSITORY': 'edithatogo/mermaid', 'GITHUB_RUN_ID': '987654',
            'GITHUB_RUN_ATTEMPT': '2', 'GITHUB_SHA': 'b' * 40,
            'GITHUB_REF': self.checkpoint['branch'],
            'SYNTHESIS_EVIDENCE': str(self.base / 'current-evidence'),
            'SYNTHESIS_ARTIFACT_AUDITS': str(self.output),
        }
        self.calls = []

    def historical_function(self):
        source = ast.parse(inline_python(CONTROLLER))
        function = next((node for node in source.body
                         if isinstance(node, ast.FunctionDef)
                         and node.name == 'audit_usecase_original_zip'), None)
        self.assertIsNotNone(function, 'The pre-controller original-ZIP audit boundary is absent')
        namespace = {'json': json, 'os': os, 'subprocess': subprocess, 'Path': Path}
        exec(compile(ast.Module(body=[function], type_ignores=[]),
                     str(WORKFLOW), 'exec'), namespace)
        return namespace['audit_usecase_original_zip']

    def recorder(self, exit_code=0):
        def run(command, **options):
            self.calls.append({'command': list(command),
                               'environment': dict(options.get('env', {})),
                               'options': {key: value for key, value in options.items() if key != 'env'}})
            return subprocess.CompletedProcess(command, exit_code,
                                               'original auditor stdout\n', 'original auditor stderr\n')
        return run

    def invoke(self, function):
        return function(self.control, self.checkpoint, self.historical,
                        self.restore, self.output, self.token)

    def test_historical_zip_uses_exact_origin_and_only_auditor_credential(self):
        function = self.historical_function()
        with mock.patch.dict(os.environ, self.environment, clear=True), \
                mock.patch.object(subprocess, 'run', side_effect=self.recorder()):
            self.invoke(function)
            self.assertEqual(dict(os.environ), self.environment)
        self.assertEqual(len(self.calls), 1)
        call = self.calls[0]
        self.assertEqual(call['environment'], {**self.environment, 'GH_TOKEN': self.token})
        self.assertEqual(call['options'], {'text': True, 'capture_output': True, 'check': False})
        self.assertEqual(call['command'], [
            'python3', str(Path('scripts/audit-conductor-runtime-artifact.py').absolute()),
            '--root', str(self.historical), '--evidence', str(self.restore),
            '--output', str(self.output / 'historical'),
            '--historical-origin', str(self.output / 'historical-origin.json')])
        origin = json.loads((self.output / 'historical-origin.json').read_text())
        self.assertEqual(origin, {
            'schemaVersion': 1, 'mode': 'completed-history', 'repository': 'edithatogo/mermaid',
            'runId': 53329430360, 'runAttempt': 1, 'branch': self.checkpoint['branch'],
            'sourceCommit': '5404c772607982ca48688153594ad3b8f6263e80',
            'headCommit': '5404c772607982ca48688153594ad3b8f6263e80',
            'artifactId': 18480010282, 'artifactBytes': 40515869,
            'artifactSha256': '07fe5bd926e80ddf4c2e4be144f4067bbe5d5989f3c94dadd7079594bef5c50c',
        })
        self.assertEqual(json.loads((self.output / 'historical-audit-exit.json').read_text()),
                         {'exitCode': 0})
        for name, expected in [('stdout', 'original auditor stdout\n'),
                               ('stderr', 'original auditor stderr\n')]:
            raw = (self.output / f'historical-audit.{name}.log').read_text()
            self.assertEqual(raw, expected)
            self.assertNotIn(self.token, raw)

    def test_failed_original_zip_is_retained_and_blocks_following_controller(self):
        function = self.historical_function()
        entered_controller = []
        with mock.patch.dict(os.environ, self.environment, clear=True), \
                mock.patch.object(subprocess, 'run', side_effect=self.recorder(23)):
            with self.assertRaises(subprocess.CalledProcessError) as caught:
                self.invoke(function)
                entered_controller.append(True)
        self.assertEqual(caught.exception.returncode, 23)
        self.assertEqual(entered_controller, [])
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(json.loads((self.output / 'historical-audit-exit.json').read_text()),
                         {'exitCode': 23})
        self.assertEqual((self.output / 'historical-audit.stdout.log').read_text(),
                         'original auditor stdout\n')
        self.assertEqual((self.output / 'historical-audit.stderr.log').read_text(),
                         'original auditor stderr\n')

    def test_historical_zip_rejects_wrong_origin_and_missing_credential(self):
        function = self.historical_function()
        original_control, original_checkpoint = dict(self.control), dict(self.checkpoint)
        cases = [
            ('control', 'previousRunId', 53329430361),
            ('control', 'previousRunId', 53329430360.0),
            ('control', 'track', 'diagram_usecase_other'),
            ('checkpoint', 'status', 'awaiting_provider'),
            ('checkpoint', 'name', 'carepath'),
            ('checkpoint', 'runId', 53329430361),
            ('checkpoint', 'runId', 53329430360.0),
            ('checkpoint', 'headCommit', 'a' * 40),
            ('checkpoint', 'branch', 'refs/heads/conductor/production-completion-other'),
            ('token', None, None), ('token', None, ''),
        ]
        with mock.patch.object(subprocess, 'run') as run:
            for where, key, value in cases:
                with self.subTest(where=where, key=key, value=value):
                    self.control, self.checkpoint = dict(original_control), dict(original_checkpoint)
                    self.token = 'workflow-auditor-test-credential'
                    if where == 'token':
                        self.token = value
                    else:
                        getattr(self, where)[key] = value
                    with self.assertRaises(SystemExit):
                        self.invoke(function)
                    self.assertFalse(self.output.exists())
            run.assert_not_called()

    def test_other_diagrams_keep_the_existing_archive_path_without_usecase_download(self):
        function = self.historical_function()
        self.control = {'name': 'carepath'}
        with mock.patch.object(subprocess, 'run') as run:
            self.invoke(function)
            run.assert_not_called()
        self.assertFalse(self.output.exists())

    def test_controller_removes_audit_token_before_any_child_and_audits_before_reopen(self):
        source = ast.parse(inline_python(CONTROLLER))
        pop = next((node for node in source.body if isinstance(node, ast.Assign)
                    and any(isinstance(target, ast.Name) and target.id == 'audit_token'
                            for target in node.targets)
                    and isinstance(node.value, ast.Call)
                    and isinstance(node.value.func, ast.Attribute)
                    and node.value.func.attr == 'pop'), None)
        self.assertIsNotNone(pop, 'The dedicated audit credential must leave the inherited environment')
        namespace = {'os': os}
        with mock.patch.dict(os.environ, {**self.environment,
                                         'CONDUCTOR_AUDIT_TOKEN': self.token}, clear=True):
            exec(compile(ast.Module(body=[pop], type_ignores=[]), str(WORKFLOW), 'exec'), namespace)
            self.assertEqual(namespace['audit_token'], self.token)
            self.assertNotIn('CONDUCTOR_AUDIT_TOKEN', os.environ)
            self.assertEqual(dict(os.environ), self.environment)
        external_calls = [node for node in ast.walk(source) if isinstance(node, ast.Call)
                          and isinstance(node.func, ast.Attribute)
                          and isinstance(node.func.value, ast.Name)
                          and node.func.value.id == 'subprocess']
        self.assertLess(pop.lineno, min(node.lineno for node in external_calls))
        original_admission = next(node for node in ast.walk(source) if isinstance(node, ast.Raise)
                                  and isinstance(node.exc, ast.Call)
                                  and any(isinstance(arg, ast.Constant) and isinstance(arg.value, str)
                                          and arg.value.startswith('Original archived production acceptance failed')
                                          for arg in node.exc.args))
        boundary = next(node for node in ast.walk(source) if isinstance(node, ast.Call)
                        and isinstance(node.func, ast.Name)
                        and node.func.id == 'audit_usecase_original_zip')
        controller = next(node for node in ast.walk(source) if isinstance(node, ast.Assign)
                          and any(isinstance(target, ast.Name) and target.id == 'command'
                                  for target in node.targets))
        self.assertLess(original_admission.lineno, boundary.lineno)
        self.assertLess(boundary.lineno, controller.lineno)
        controller_section = WORKFLOW.read_text().split(f'      - name: {CONTROLLER}\n', 1)[1]
        controller_section = controller_section.split('\n      - ', 1)[0]
        self.assertIn('CONDUCTOR_AUDIT_TOKEN: ${{ github.token }}', controller_section)
        self.assertNotIn('          GH_TOKEN:', controller_section)

    def test_current_upload_auditor_propagates_failure_and_uses_separate_output(self):
        script = inline_python('Audit the exact uploaded Usecase runtime ZIP')
        with mock.patch.dict(os.environ, self.environment, clear=True), \
                mock.patch.object(subprocess, 'run') as run:
            run.side_effect = subprocess.CalledProcessError(7, ['recording-auditor'])
            with self.assertRaises(subprocess.CalledProcessError):
                exec(compile(script, str(WORKFLOW), 'exec'), {})
        run.assert_called_once_with(
            ['python3', 'scripts/audit-conductor-runtime-artifact.py',
             '--root', str(Path.cwd()), '--evidence', self.environment['SYNTHESIS_EVIDENCE'],
             '--output', str(self.output / 'current')], check=True)
        self.assertTrue(self.output.is_dir())
        self.assertFalse((self.base / 'current-evidence').exists())

    def test_upload_identity_and_failed_audit_retention_are_wired_after_original_upload(self):
        workflow = WORKFLOW.read_text()
        original = workflow.split('      - name: Retain the original runtime and outcomes, including failures\n', 1)[1]
        original = original.split('\n      - ', 1)[0]
        self.assertIn('        id: runtime_artifact\n', original)
        self.assertIn('        if: always()\n', original)
        self.assertIn('          path: ${{ env.SYNTHESIS_EVIDENCE }}/\n', original)
        audit_name = 'Audit the exact uploaded Usecase runtime ZIP'
        audit = workflow.split(f'      - name: {audit_name}\n', 1)[1].split('\n      - ', 1)[0]
        self.assertIn("if: always() && steps.runtime_artifact.outcome == 'success' "
                      "&& steps.control.outputs.diagram_name == 'usecase'", audit)
        self.assertIn('CONDUCTOR_ARTIFACT_ID: ${{ steps.runtime_artifact.outputs.artifact-id }}', audit)
        self.assertIn('CONDUCTOR_ARTIFACT_DIGEST: ${{ steps.runtime_artifact.outputs.artifact-digest }}', audit)
        self.assertIn('GH_TOKEN: ${{ github.token }}', audit)
        retained_name = 'Retain original ZIP byte audits, including failures'
        retained = workflow.split(f'      - name: {retained_name}\n', 1)[1].split('\n      - ', 1)[0]
        self.assertIn("if: always() && steps.control.outputs.diagram_name == 'usecase'", retained)
        self.assertIn('path: ${{ env.SYNTHESIS_ARTIFACT_AUDITS }}/', retained)
        for step in (original, retained):
            self.assertIn('uses: actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02', step)
            self.assertIn('include-hidden-files: true', step)
            self.assertIn('if-no-files-found: error', step)
            self.assertIn('retention-days: 30', step)
        self.assertLess(workflow.index('      - name: Retain the original runtime'),
                        workflow.index(f'      - name: {audit_name}'))
        self.assertLess(workflow.index(f'      - name: {audit_name}'),
                        workflow.index(f'      - name: {retained_name}'))
        self.assertLess(workflow.index(f'      - name: {retained_name}'),
                        workflow.index(f'      - name: {ENFORCE}'))
        self.assertIn('''output.write(f'diagram_name={control["name"]}\\n')''', inline_python(ADMIT))

if __name__ == '__main__':
    unittest.main()
