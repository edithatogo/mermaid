"""Execute hosted workflow control code with local Git and archive fixtures.

These are workflow-boundary tests, not provider or production acceptance receipts.
The independent archive auditor runs unchanged; preflight and the external Node
controller are process fixtures so this suite needs only the Python standard library.
"""
from __future__ import annotations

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

ROOT = Path(__file__).resolve().parents[1]
WORKFLOW = ROOT / '.github/workflows/mermaid-conductor-synthesis.yml'
ADMIT = 'Admit the exact control record and writable leaf branch'
RESTORE = 'Validate the checkpoint and deliver only its matching live response'
CONTROLLER = 'Execute the actual provider/controller sequence and fixed gates'
ENFORCE = 'Enforce the observed controller outcome'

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
        self.git('rm', '-rq', '--cached', '--', 'conductor/.runtime')
        (self.root / '.gitignore').write_text('conductor/.runtime/\n')
        self.git('add', '--', '.gitignore')
        self.git('commit', '-qm', 'Keep native runtime separate from source')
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
        self.assertTrue(any('Changed candidate build artifact' in item for item in audit['blockers']))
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


if __name__ == '__main__':
    unittest.main()
