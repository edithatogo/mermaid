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
GEOMETRY_REGRESSION_COMMAND = [
    'npm', '--prefix', 'skills/mermaid-diagram-synthesizer', 'test', '--',
    'tests/composite-geometry.test.ts', 'tests/winding-geometry.test.ts',
    'tests/browser-seed.test.ts', 'tests/quality-core.test.ts',
    'tests/marker-geometry.test.ts',
    'tests/quality-scheduling.test.ts',
]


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

    def test_renderer_receipts_bind_and_exercise_structural_svg_test_support(self):
        tasks = json.loads((ROOT / 'conductor/task-catalog.json').read_text())['tasks']
        task = next(task for task in tasks if task['id'] == 'T03-09')
        support = 'packages/mermaid/src/tests/structuralSvg.ts'
        support_test = 'packages/mermaid/src/tests/structuralSvg.spec.ts'
        examples = 'packages/examples/src/example.spec.ts'
        unique_ids = 'packages/mermaid/src/rendering-util/multi-diagram-id-uniqueness.spec.ts'
        for source in (support, support_test, examples, unique_ids):
            with self.subTest(source=source):
                self.assertIn(source, task['inputs'])
                self.assertIn(source, task['writes'])
        integration = next(command for command in task['verify'] if examples in command)
        for source in (support_test, examples, unique_ids):
            self.assertIn(source, integration)
        self.assertIn(integration, task['requireTestsRunFor'])
        self.assertIn('--maxWorkers=1', integration)

    def test_existing_independent_production_examples_are_receipt_inputs(self):
        tasks = json.loads((ROOT / 'conductor/task-catalog.json').read_text())['tasks']
        task = next(task for task in tasks if task['id'] == 'T03-10')
        for name in ('01-basic-use-cases', '02-system-boundaries', '06-uml-relationships'):
            self.assertIn(f'e2e/diagrams/usecase/nightly-check/{name}.mmd', task['inputs'])

    def test_renderer_receipts_bind_examples_type_checking_and_declarations(self):
        tasks = json.loads((ROOT / 'conductor/task-catalog.json').read_text())['tasks']
        task = next(task for task in tasks if task['id'] == 'T03-09')
        for source in ('.build/types.ts', 'packages/examples/tsconfig.json',
                       'packages/examples/tsconfig.build.json'):
            with self.subTest(source=source):
                self.assertIn(source, task['inputs'])
                self.assertIn(source, task['writes'])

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

    def test_browser_acceptance_requires_all_caption_and_documentation_cells(self):
        tasks = json.loads((ROOT / 'conductor/task-catalog.json').read_text())['tasks']
        task = next(task for task in tasks if task['id'] == 'T03-10')
        manifest = 'packages/mermaid/src/diagrams/usecase/validation/manifest.json'
        harness = 'skills/mermaid-diagram-synthesizer/scripts/'
        original_commands = [
            ['python3', 'scripts/verify-native-examples.py', '--root', '.',
             '--manifest', manifest, '--examples',
             'e2e/diagrams/usecase/nightly-check/01-basic-use-cases.mmd',
             'e2e/diagrams/usecase/nightly-check/02-system-boundaries.mmd',
             'e2e/diagrams/usecase/nightly-check/06-uml-relationships.mmd',
             '--report', 'conductor/usecase-native-examples.json'],
            ['node', '--import', 'tsx', harness + 'verify-svg-geometry.ts',
             '--root', '.', '--manifest', manifest, '--report', 'conductor/usecase-geometry.json'],
            ['node', '--import', 'tsx', harness + 'verify-quality-matrix.ts',
             '--root', '.', '--manifest', manifest, '--report', 'conductor/usecase-quality.json'],
        ]
        script = 'packages/mermaid/src/diagrams/usecase/validation/verify-actor-caption-clearance.ts'
        cells = [(look, theme) for look in ('classic', 'handDrawn')
                 for theme in ('default', 'dark', 'forest', 'neutral')]
        caption_commands = [
            ['node', '--import', 'tsx', script,
             f'conductor/.runtime/usecase-caption-clearance/{look}-{theme}',
             manifest, look, theme]
            for look, theme in cells
        ]
        self.assertEqual(task['testFirst'], original_commands[1])
        self.assertEqual(task['verify'],
                         original_commands + caption_commands + [GEOMETRY_REGRESSION_COMMAND])

    def test_browser_acceptance_requires_executed_geometry_regressions_without_skips(self):
        tasks = json.loads((ROOT / 'conductor/task-catalog.json').read_text())['tasks']
        task = next(task for task in tasks if task['id'] == 'T03-10')
        self.assertIn(GEOMETRY_REGRESSION_COMMAND, task['verify'])
        self.assertEqual(task.get('environment'), {'RUN_BROWSER_TESTS': '1'})
        self.assertIn(GEOMETRY_REGRESSION_COMMAND, task.get('requireTestsRunFor', []))
        spec = importlib.util.spec_from_file_location('geometry_gate_task_runner',
                                                      ROOT / 'scripts/conductor-task.py')
        runner = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(runner)
        self.assertTrue(runner.safe_argv(GEOMETRY_REGRESSION_COMMAND))
        self.assertTrue(runner.requires_tests(task, GEOMETRY_REGRESSION_COMMAND))

    def test_geometry_receipts_bind_the_sampler_and_its_regression_sources(self):
        tasks = json.loads((ROOT / 'conductor/task-catalog.json').read_text())['tasks']
        task = next(task for task in tasks if task['id'] == 'T03-10')
        guide = 'conductor/code_styleguides/d3-rough-renderer.md'
        self.assertIn(guide, task['inputs'])
        self.assertIn(guide, task['writes'])
        harness = 'skills/mermaid-diagram-synthesizer/'
        for source in ('scripts/lib/browser-sampling.ts',
                       'tests/composite-geometry.test.ts', 'tests/winding-geometry.test.ts',
                       'tests/marker-geometry.test.ts'):
            with self.subTest(source=source):
                self.assertIn(harness + source, task['inputs'])
                self.assertIn(harness + source, task['writes'])
        for source in ('scripts/lib/browser-core.ts', 'scripts/lib/browser-contracts.ts',
                       'scripts/lib/geometry-core.ts', 'scripts/lib/quality-core.ts',
                       'package.json', 'package-lock.json', 'vitest.config.ts'):
            with self.subTest(source=source):
                self.assertIn(harness + source, task['inputs'])

    def test_browser_seed_repairs_and_regressions_are_owned_and_bound(self):
        tasks = json.loads((ROOT / 'conductor/task-catalog.json').read_text())['tasks']
        task = next(task for task in tasks if task['id'] == 'T03-10')
        harness = 'skills/mermaid-diagram-synthesizer/'
        for source in ('scripts/lib/browser-core.ts', 'scripts/lib/browser-evidence.ts',
                       'scripts/verify-svg-geometry.ts', 'scripts/verify-quality-matrix.ts',
                       'tests/browser-seed.test.ts', 'tests/quality-core.test.ts',
                       'tests/quality-scheduling.test.ts'):
            with self.subTest(source=source):
                self.assertIn(harness + source, task['inputs'])
                self.assertIn(harness + source, task['writes'])

    def test_caption_receipts_bind_the_verifier_and_canonical_documentation(self):
        tasks = json.loads((ROOT / 'conductor/task-catalog.json').read_text())['tasks']
        task = next(task for task in tasks if task['id'] == 'T03-10')
        for path in (
            'packages/mermaid/src/diagrams/usecase/validation/verify-actor-caption-clearance.ts',
            'packages/mermaid/src/diagrams/usecase/validation/documentation-examples.json',
            'packages/mermaid/src/docs/syntax/usecase.md',
        ):
            with self.subTest(path=path):
                self.assertIn(path, task['inputs'])

    def test_task_runner_admits_only_the_exact_caption_documentation_invocations(self):
        spec = importlib.util.spec_from_file_location('caption_gate_task_runner',
                                                      ROOT / 'scripts/conductor-task.py')
        runner = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(runner)
        prefix = ['node', '--import', 'tsx',
                  'packages/mermaid/src/diagrams/usecase/validation/verify-actor-caption-clearance.ts']
        manifest = 'packages/mermaid/src/diagrams/usecase/validation/manifest.json'
        for look in ('classic', 'handDrawn'):
            for theme in ('default', 'dark', 'forest', 'neutral'):
                with self.subTest(look=look, theme=theme):
                    self.assertTrue(runner.safe_argv(prefix + [
                        f'conductor/.runtime/usecase-caption-clearance/{look}-{theme}',
                        manifest, look, theme]))
        command = prefix + ['conductor/.runtime/usecase-caption-clearance/classic-default',
                            manifest, 'classic', 'default']
        invalid = [command[:-1], command + ['extra']]
        for index, value in (
            (3, 'packages/mermaid/src/diagrams/usecase/validation/unlisted-helper.ts'),
            (4, 'conductor/.runtime/usecase-caption-clearance/handDrawn-dark'),
            (4, 'conductor/unbound-caption-output'),
            (4, '../caption-output'),
            (5, 'packages/mermaid/src/diagrams/carepath/validation/manifest.json'),
            (6, 'neo'),
            (7, 'base'),
        ):
            changed = command.copy()
            changed[index] = value
            invalid.append(changed)
        for argv in invalid:
            with self.subTest(argv=argv):
                self.assertFalse(runner.safe_argv(argv))


if __name__ == '__main__':
    unittest.main()
