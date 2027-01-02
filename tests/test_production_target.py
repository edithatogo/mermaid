"""Active acceptance must qualify an existing production diagram, not Carepath.

These are catalog wiring regressions, not production execution receipts.
"""
import importlib.util
import json
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]
PRODUCTION_TASKS = {
    'T02-09', 'T02-10', 'T02-11', 'T02-12', 'T03-09', 'T03-10',
    'T04-07', 'T04-08', 'T04-09',
}


class ProductionTargetTests(unittest.TestCase):
    def test_nine_active_tasks_bind_the_existing_production_target(self):
        tasks = json.loads((ROOT / 'conductor/task-catalog.json').read_text())['tasks']
        selected = [task for task in tasks if task['id'] in PRODUCTION_TASKS]
        self.assertEqual({task['id'] for task in selected}, PRODUCTION_TASKS)
        for task in selected:
            with self.subTest(task=task['id']):
                contract = json.dumps(task)
                self.assertIn('usecase', contract)
                self.assertNotIn('carepath', contract.lower())

    def test_browser_acceptance_binds_all_owning_diagram_source(self):
        tasks = json.loads((ROOT / 'conductor/task-catalog.json').read_text())['tasks']
        task = next(task for task in tasks if task['id'] == 'T03-10')
        self.assertIn('packages/mermaid/src/diagrams/usecase', task['inputs'])
        self.assertEqual(task['bundleManifest'],
                         'packages/mermaid/src/diagrams/usecase/validation/manifest.json')

    def test_renderer_contract_runs_native_factory_integration(self):
        tasks = json.loads((ROOT / 'conductor/task-catalog.json').read_text())['tasks']
        task = next(task for task in tasks if task['id'] == 'T03-09')
        factory_suite = 'packages/mermaid/src/diagrams/usecase/usecaseFactory.spec.ts'
        # This existing suite calls the real definition factory and Diagram.fromText.
        # Bind its source and require actual execution in the task's first gate.
        self.assertIn(factory_suite, task['writes'])
        self.assertIn(factory_suite, task['testFirst'])
        self.assertIn(task['testFirst'], task['requireTestsRunFor'])

    def test_existing_independent_production_examples_are_receipt_inputs(self):
        tasks = json.loads((ROOT / 'conductor/task-catalog.json').read_text())['tasks']
        task = next(task for task in tasks if task['id'] == 'T03-10')
        for name in ('01-basic-use-cases', '02-system-boundaries', '06-uml-relationships'):
            self.assertIn(f'e2e/diagrams/usecase/nightly-check/{name}.mmd', task['inputs'])

    def test_browser_acceptance_checks_native_source_before_rendering(self):
        tasks = json.loads((ROOT / 'conductor/task-catalog.json').read_text())['tasks']
        task = next(task for task in tasks if task['id'] == 'T03-10')
        verifier = 'scripts/verify-native-examples.py'
        self.assertIn(verifier, task['inputs'])
        self.assertEqual(task['verify'][0][:2], ['python3', verifier])
        self.assertIn('--examples', task['verify'][0])
        for name in ('01-basic-use-cases', '02-system-boundaries', '06-uml-relationships'):
            self.assertIn(f'e2e/diagrams/usecase/nightly-check/{name}.mmd', task['verify'][0])

    def test_task_runner_admits_only_the_named_native_source_gate(self):
        spec = importlib.util.spec_from_file_location('native_gate_task_runner',
                                                      ROOT / 'scripts/conductor-task.py')
        runner = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(runner)
        self.assertTrue(runner.safe_argv(['python3', 'scripts/verify-native-examples.py',
                                         '--root', '.']))
        self.assertFalse(runner.safe_argv(['python3', 'scripts/unlisted-helper.py',
                                          '--root', '.']))
        self.assertFalse(runner.safe_argv(['python3', 'scripts/verify-native-examples.py',
                                          '-c', 'print(1)']))


if __name__ == '__main__':
    unittest.main()
