"""Test installed capture preparation; these fixtures are not production evidence."""
from __future__ import annotations

import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
HARNESS = ROOT / 'skills/mermaid-diagram-synthesizer'
SCRIPT = HARNESS / 'scripts/prepare-captured-manifest.ts'
RUNTIME = 'conductor/.runtime/diagram_sample_20270102_abcd1234'
MANIFEST = 'packages/mermaid/src/diagrams/sample/validation/manifest.json'


class CapturedManifestTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(prefix='captured-manifest-')
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.original = {
            'schemaVersion': 1, 'diagramId': 'sample',
            'grammar': {
                'adapter': 'packages/mermaid/src/diagrams/sample/validation/adapter.ts',
                'cases': 1000, 'maxParseMs': 15, 'timeoutMs': 120000,
            },
            'browser': {
                'module': 'packages/mermaid/dist/mermaid.esm.min.mjs',
                'fixtures': [{'id': name, 'source': name, 'minNodes': 1, 'minLabels': 1}
                             for name in ('ordinary', 'long-label', 'unicode')],
                'securityInputs': ['retained defensive fixture'],
            },
        }
        self.put(MANIFEST, self.original)
        self.put('.prettierrc.json', {'printWidth': 100})
        for stage in ('baseline', 'candidate'):
            entry = f'{RUNTIME}/{stage}/entry.mjs'
            self.put(f'{RUNTIME}/{stage}/bundle-snapshot.json', {'entry': entry})
            (self.root / entry).write_text('export const fixture = true;\n')

    def put(self, relative, value):
        destination = self.root / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        destination.write_text(json.dumps(value, ensure_ascii=False) + '\n')

    def invoke(self):
        return subprocess.run(
            [shutil.which('node'), '--import',
             str(HARNESS / 'node_modules/tsx/dist/loader.mjs'), str(SCRIPT),
             '--root', str(self.root), '--name', 'sample', '--runtime', RUNTIME],
            cwd=ROOT, text=True, capture_output=True, timeout=30, check=False)

    def test_binds_captures_and_preserves_acceptance_inputs(self):
        result = self.invoke()
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        actual = json.loads((self.root / MANIFEST).read_text())
        self.assertEqual(actual['grammar'], self.original['grammar'])
        for field in ('fixtures', 'securityInputs'):
            self.assertEqual(actual['browser'][field], self.original['browser'][field])
        self.assertEqual(actual['browser']['module'], f'{RUNTIME}/candidate/entry.mjs')
        self.assertEqual(actual['bundle'], {
            'baseline': f'{RUNTIME}/baseline/bundle-snapshot.json',
            'candidate': f'{RUNTIME}/candidate/bundle-snapshot.json',
            'diagramModule': 'packages/mermaid/src/diagrams/sample/sampleDiagram.ts',
            'detectorModule': 'packages/mermaid/src/diagrams/sample/sampleDetector.ts',
            'maxAddedBytes': 500,
        })
        first = (self.root / MANIFEST).read_bytes()
        repeated = self.invoke()
        self.assertEqual(repeated.returncode, 0, repeated.stdout + repeated.stderr)
        self.assertEqual((self.root / MANIFEST).read_bytes(), first)

    def test_missing_capture_is_rejected_without_manifest_change(self):
        for stage in ('baseline', 'candidate'):
            with self.subTest(stage=stage):
                capture = self.root / RUNTIME / stage / 'bundle-snapshot.json'
                original = capture.read_bytes()
                capture.unlink()
                before = (self.root / MANIFEST).read_bytes()
                result = self.invoke()
                self.assertNotEqual(result.returncode, 0)
                self.assertIn('bundle-snapshot.json', result.stderr)
                self.assertEqual((self.root / MANIFEST).read_bytes(), before)
                capture.write_bytes(original)

    def test_outside_candidate_entry_is_rejected_without_manifest_change(self):
        self.put(f'{RUNTIME}/candidate/bundle-snapshot.json', {'entry': 'outside.mjs'})
        (self.root / 'outside.mjs').write_text('export {};\n')
        before = (self.root / MANIFEST).read_bytes()
        result = self.invoke()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('candidate capture', result.stderr)
        self.assertEqual((self.root / MANIFEST).read_bytes(), before)

    def test_weakened_grammar_is_rejected_without_manifest_change(self):
        self.original['grammar']['cases'] = 999
        self.put(MANIFEST, self.original)
        before = (self.root / MANIFEST).read_bytes()
        result = self.invoke()
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('thresholds cannot be weakened', result.stderr)
        self.assertEqual((self.root / MANIFEST).read_bytes(), before)


class InstalledBindingWorkflowTests(unittest.TestCase):
    def test_capture_preparation_precedes_context_and_immutable_receipts(self):
        workflow = (ROOT / '.github/workflows/mermaid-conductor-acceptance.yml').read_text()
        candidate = workflow.index('--out "${runtime_path}/candidate"')
        command = ('node --import tsx '
                   'skills/mermaid-diagram-synthesizer/scripts/prepare-captured-manifest.ts')
        prepare = workflow.index(command)
        context = workflow.index('- name: Generate current source context')
        tasks = workflow.index('- name: Verify all 36 provider-independent tasks')
        self.assertLess(candidate, prepare)
        self.assertLess(prepare, context)
        self.assertLess(context, tasks)
        self.assertIn('--root . --name usecase --runtime "$runtime_path"',
                      workflow[prepare:context])
        catalog = json.loads((ROOT / 'conductor/task-catalog.json').read_text())
        task = next(item for item in catalog['tasks'] if item['id'] == 'T03-10')
        for name in ('prepare-captured-manifest.ts', 'orchestrate-diagram.ts'):
            self.assertIn(f'skills/mermaid-diagram-synthesizer/scripts/{name}', task['inputs'])


if __name__ == '__main__':
    unittest.main()
