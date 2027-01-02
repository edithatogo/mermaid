"""Active acceptance must qualify an existing production diagram, not Carepath.

These are catalog wiring regressions, not production execution receipts.
"""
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

    def test_existing_independent_production_examples_are_receipt_inputs(self):
        tasks = json.loads((ROOT / 'conductor/task-catalog.json').read_text())['tasks']
        task = next(task for task in tasks if task['id'] == 'T03-10')
        for name in ('01-basic-use-cases', '02-system-boundaries', '06-uml-relationships'):
            self.assertIn(f'e2e/diagrams/usecase/nightly-check/{name}.mmd', task['inputs'])


if __name__ == '__main__':
    unittest.main()
