"""Per-task instructions stay exactly bound to the machine task contracts."""
import importlib.util
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts/generate-task-pages.py'


class TaskPagesTests(unittest.TestCase):
    def test_bundle_manifest_roles_are_visible_in_task_instructions(self):
        spec = importlib.util.spec_from_file_location('task_pages', SCRIPT)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        task = {
            'id': 'T03-10', 'track': 'track_03_geometry_visual_quality',
            'title': 'Verify real bundle snapshots', 'description': 'Bind the real artifacts.',
            'dependsOn': [], 'reads': [], 'writes': ['validation/manifest.json'],
            'inputs': ['validation/manifest.json'], 'bundleManifest': 'validation/manifest.json',
            'testFirst': ['python3', '-m', 'unittest', 'discover'],
            'verify': [['python3', '-m', 'unittest', 'discover']],
            'success': 'Current snapshot bytes passed.', 'blockedAction': 'Keep the task open.',
        }
        rendered = module.page(task)
        self.assertIn('## Manifest-bound bundle artifacts', rendered)
        self.assertIn('`validation/manifest.json`', rendered)
        self.assertIn('`bundle.baseline` is a required receipt input', rendered)
        self.assertIn('`bundle.candidate` is a required receipt output', rendered)
        self.assertIn('Changing either path or its file content invalidates the receipt', rendered)
        del task['bundleManifest']
        self.assertNotIn('## Manifest-bound bundle artifacts', module.page(task))

    def test_preserves_progress_only_while_contracts_are_unchanged(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            track = root / 'conductor/tracks/track_01_context_engine_ast'
            track.mkdir(parents=True)
            plan = track / 'plan.md'
            plan.write_text('# Task progress\n')
            tasks = []
            for number in range(1, 4):
                tasks.append({'id': f'T01-{number:02d}',
                    'track': 'track_01_context_engine_ast',
                    'title': f'Check {number}', 'description': 'Verify a bounded task.',
                    'dependsOn': [], 'reads': ['conductor/tracks.md'],
                    'writes': ['conductor/tracks.md'], 'inputs': ['conductor/tracks.md'],
                    'testFirst': ['python3', '-m', 'unittest', 'discover'],
                    'verify': [['python3', '-m', 'unittest', 'discover']],
                    'success': 'No errors.', 'blockedAction': 'Retain source.'})
            catalog = root / 'conductor/task-catalog.json'
            catalog.write_text(json.dumps({'schemaVersion': 1, 'tasks': tasks[:2]}))

            def run(flag):
                return subprocess.run([sys.executable, str(SCRIPT), '--root', str(root), flag],
                                      text=True, capture_output=True)

            self.assertEqual(run('--write').returncode, 0)
            progress = plan.read_text().replace('- [ ] [T01-01', '- [x] [T01-01')
            progress = progress.replace('- [ ] [T01-02', '- [~] [T01-02')
            plan.write_text(progress)
            self.assertEqual(run('--check').returncode, 0)
            # Presentation-only blank lines must not erase accepted task state.
            accepted_page = root / 'conductor/tasks/T01-01.md'
            accepted_page.write_text(accepted_page.read_text().replace(
                '\n## Single bounded change', '\n\n## Single bounded change'))
            self.assertEqual(run('--write').returncode, 0)
            self.assertIn('- [x] [T01-01', plan.read_text())
            catalog.write_text(json.dumps({'schemaVersion': 1, 'tasks': tasks}))
            self.assertEqual(run('--write').returncode, 0)
            self.assertIn('- [x] [T01-01', plan.read_text())
            self.assertIn('- [~] [T01-02', plan.read_text())
            self.assertIn('- [ ] [T01-03', plan.read_text())
            self.assertEqual(run('--check').returncode, 0)
            tasks[0]['verify'] = [['python3', 'scripts/conductor-doctor.py', '--mode', 'overlay']]
            catalog.write_text(json.dumps({'schemaVersion': 1, 'tasks': tasks}))
            self.assertEqual(run('--write').returncode, 0)
            self.assertIn('- [ ] [T01-01', plan.read_text())
            self.assertIn('- [~] [T01-02', plan.read_text())
            self.assertEqual(run('--check').returncode, 0)

    def test_writes_idempotent_docs_and_detects_stale_pages(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            track = root / 'conductor/tracks/track_01_context_engine_ast'
            track.mkdir(parents=True)
            (track / 'plan.md').write_text('# Original plan\n\n- [x] Verified historical work.\n')
            (root / 'conductor/task-catalog.json').write_text(json.dumps({'schemaVersion': 1,
                'tasks': [{'id': 'T01-01', 'track': 'track_01_context_engine_ast',
                    'title': 'Verify status', 'description': 'Require canonical status.',
                    'dependsOn': [], 'reads': ['conductor/tracks.md'],
                    'writes': ['conductor/tracks.md'], 'inputs': ['conductor/tracks.md'],
                    'testFirst': ['python3', '-m', 'unittest', 'discover'],
                    'verify': [['python3', '-m', 'unittest', 'discover']],
                    'success': 'No errors.', 'blockedAction': 'Retain source.'}]}))
            def run(flag):
                return subprocess.run([sys.executable, str(SCRIPT), '--root', str(root),flag],
                                      text=True,capture_output=True)
            self.assertEqual(run('--check').returncode, 2)
            self.assertEqual(run('--write').returncode, 0)
            page = root / 'conductor/tasks/T01-01.md'
            self.assertIn('python3 -m unittest discover', page.read_text())
            self.assertEqual(run('--check').returncode, 0)
            plan = track / 'plan.md'
            plan.write_text(plan.read_text() + '\n## Follow-up\n\nRetain this authored note.\n')
            self.assertEqual(run('--check').returncode, 0)
            text_before = (track / 'plan.md').read_text()
            self.assertEqual(run('--write').returncode, 0)
            self.assertEqual(text_before, (track / 'plan.md').read_text())
            page.write_text('tampered')
            self.assertEqual(run('--check').returncode, 2)
            self.assertIn('Original plan', text_before)


if __name__ == '__main__': unittest.main()
