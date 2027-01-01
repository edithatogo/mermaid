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
            for name in ('reopen-original-acceptance.json', 'reopen-original-acceptance-exit.json'):
                file = evidence / name
                observed[name] = json.loads(file.read_text()) if file.is_file() else None
            (evidence / 'controller-invocation.json').write_text(json.dumps(observed))
            control = json.loads(Path('conductor/synthesis-control.json').read_text())
            print(json.dumps({'status': 'awaiting_provider',
                              'track': 'conductor/tracks/' + control['track']}))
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
        self.assert_passes(self.run_step(RESTORE))
        (self.root / 'dist/candidate.js').write_text('Changed original build bytes')
        self.assertNotEqual(self.run_step(CONTROLLER).returncode, 0)
        self.assertFalse((self.evidence / 'controller-invocation.json').exists())
        audit = json.loads((self.evidence / 'reopen-original-acceptance.json').read_text())
        self.assertEqual(audit['status'], 'blocked')
        self.assertTrue(any('Changed candidate build artifact' in item for item in audit['blockers']))
        self.assertEqual(json.loads((self.evidence / 'reopen-original-acceptance-exit.json')
                                   .read_text())['exitCode'], 2)
        self.assertTrue((self.evidence / 'reopen-original-acceptance.log').read_text())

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
