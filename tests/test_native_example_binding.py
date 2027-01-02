"""Static native-source binding contracts; no parser or browser execution."""
import copy
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
TOOL = ROOT / 'scripts/verify-native-examples.py'
EXAMPLES = [f'e2e/diagrams/usecase/nightly-check/{name}.mmd' for name in (
    '01-basic-use-cases', '02-system-boundaries', '06-uml-relationships')]
MANIFEST = 'packages/mermaid/src/diagrams/usecase/validation/manifest.json'


class NativeExampleBindingTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(prefix='native-example-binding-')
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        fixtures = []
        for example in EXAMPLES:
            source = (ROOT / example).read_text(encoding='utf8')
            path = self.root / example
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(source, encoding='utf8')
            fixtures.append({'id': path.stem, 'source': source})
        self.manifest = {'schemaVersion': 1, 'diagramId': 'usecase',
                         'browser': {'fixtures': fixtures}}

    def call(self, examples=None):
        file = self.root / MANIFEST
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(json.dumps(self.manifest, ensure_ascii=False), encoding='utf8')
        result = subprocess.run(
            [sys.executable, str(TOOL), '--root', str(self.root), '--manifest', MANIFEST,
             '--examples', *(EXAMPLES if examples is None else examples),
             '--report', 'native-example-binding.json'],
            capture_output=True, text=True,
        )
        self.assertTrue(result.stdout.strip(), result.stderr)
        receipt = json.loads(result.stdout)
        self.assertEqual(json.loads((self.root / 'native-example-binding.json').read_text()), receipt)
        self.assertIs(receipt['runtimeExecuted'], False)
        return result, receipt

    def assert_blocked(self, examples=None):
        result, receipt = self.call(examples)
        self.assertEqual(result.returncode, 2, result.stdout)
        self.assertEqual(receipt['status'], 'blocked')
        self.assertTrue(receipt['blockers'])
        return receipt

    def test_exact_native_examples_have_unique_hashed_bindings(self):
        result, receipt = self.call()
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertEqual(receipt['status'], 'pass')
        self.assertEqual(len(receipt['bindings']), 3)
        self.assertEqual(len({item['fixtureId'] for item in receipt['bindings']}), 3)
        for binding in receipt['bindings']:
            expected = (self.root / binding['example']).read_bytes()
            source = next(item['source'] for item in self.manifest['browser']['fixtures']
                          if item['id'] == binding['fixtureId'])
            self.assertEqual(binding['exampleSha256'], hashlib.sha256(expected).hexdigest())
            self.assertEqual(binding['fixtureSourceSha256'], hashlib.sha256(source.encode()).hexdigest())
        self.assertEqual(receipt['manifestSha256'],
                         hashlib.sha256((self.root / MANIFEST).read_bytes()).hexdigest())

    def test_accessibility_suffix_comments_blank_lines_and_uniform_indent_are_allowed(self):
        for fixture in self.manifest['browser']['fixtures']:
            source = '\n'.join('  ' + line for line in fixture['source'].splitlines())
            source = source.replace('  usecase-beta\n',
                                    '  usecase-beta\n\n  %% An ordinary diagram comment\n')
            fixture['source'] = (source + '\n\n  %% Annotation context\n'
                                 '  accTitle: Native example\n'
                                 '  accDescr: Native actors, cases and relationships.\n').replace('\n', '\r\n')
        result, receipt = self.call()
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertTrue(all(item['annotations'] == ['accTitle', 'accDescr']
                            for item in receipt['bindings']))

    def test_omitted_actors_edges_and_changed_labels_or_relationships_are_rejected(self):
        original = copy.deepcopy(self.manifest)
        changes = (
            ('actor', '    actor Admin("Administrator")\n', ''),
            ('edge', '    Customer --> Checkout\n', ''),
            ('label', 'Browse catalog', 'Browse products instead'),
            ('label whitespace', 'Browse catalog', 'Browse  catalog'),
            ('edge target', 'Admin --> Manage', 'Admin --> Browse'),
            ('direction', 'direction LR', 'direction TB'),
        )
        for name, old, new in changes:
            with self.subTest(change=name):
                self.manifest = copy.deepcopy(original)
                fixture = self.manifest['browser']['fixtures'][0]
                self.assertIn(old, fixture['source'])
                fixture['source'] = fixture['source'].replace(old, new, 1)
                self.assert_blocked()

    def test_uml_relationship_and_system_boundary_statements_cannot_be_dropped(self):
        original = copy.deepcopy(self.manifest)
        for index, statement in ((1, '  systemBoundary Storefront\n'),
                                 (2, '    Checkout ..> : include Payment\n')):
            with self.subTest(statement=statement):
                self.manifest = copy.deepcopy(original)
                fixture = self.manifest['browser']['fixtures'][index]
                self.assertIn(statement, fixture['source'])
                fixture['source'] = fixture['source'].replace(statement, '', 1)
                self.assert_blocked()

    def test_added_statements_and_inserted_or_duplicate_annotations_are_rejected(self):
        original = copy.deepcopy(self.manifest)
        source = original['browser']['fixtures'][0]['source']
        for changed in (source + '\nactor Added\n',
                        source.replace('usecase-beta\n', 'usecase-beta\naccTitle: Inserted\n'),
                        source + '\naccTitle: First\naccTitle: Second\n',
                        source + '\naccDescr {\nA multiline annotation\n}\n'):
            with self.subTest(source=changed):
                self.manifest = copy.deepcopy(original)
                self.manifest['browser']['fixtures'][0]['source'] = changed
                self.assert_blocked()

    def test_duplicate_fixture_ids_and_duplicate_source_bindings_are_rejected(self):
        original = copy.deepcopy(self.manifest)
        for duplicate_id in (True, False):
            with self.subTest(duplicate_id=duplicate_id):
                self.manifest = copy.deepcopy(original)
                extra = copy.deepcopy(self.manifest['browser']['fixtures'][0])
                if not duplicate_id:
                    extra['id'] = 'another-fixture-with-the-same-native-source'
                self.manifest['browser']['fixtures'].append(extra)
                self.assert_blocked()

    def test_missing_required_fixture_or_requested_example_is_rejected(self):
        original = copy.deepcopy(self.manifest)
        self.manifest['browser']['fixtures'].pop()
        self.assert_blocked()
        self.manifest = original
        self.assert_blocked(EXAMPLES[:2])
        self.assert_blocked(EXAMPLES + [EXAMPLES[0]])

    def test_filename_and_hash_claims_cannot_substitute_for_native_source(self):
        fixture = self.manifest['browser']['fixtures'][0]
        fixture.update(nativeExample=EXAMPLES[0],
                       nativeExampleSha256=hashlib.sha256((self.root / EXAMPLES[0]).read_bytes()).hexdigest(),
                       source='usecase-beta\nA("Simplified substitute")\n')
        self.assert_blocked()

    def test_frontmatter_cannot_be_removed_changed_or_hidden_by_a_leading_blank(self):
        original = copy.deepcopy(self.manifest)
        source = original['browser']['fixtures'][0]['source']
        close = source.index('\n---\n', 3)
        for changed in (source[close + len('\n---\n'):], '\n' + source,
                        source.replace('\n---\nusecase-beta', '\nconfig:\n  theme: dark\n---\nusecase-beta'),
                        source.replace('Two actors', 'A changed description')):
            with self.subTest(source=changed):
                self.manifest = copy.deepcopy(original)
                self.manifest['browser']['fixtures'][0]['source'] = changed
                self.assert_blocked()

    def test_existing_frontmatter_configuration_preserves_values_and_relative_indentation(self):
        example = self.root / EXAMPLES[0]
        source = example.read_text().replace('\n---\nusecase-beta',
                                             '\nconfig:\n  theme: dark\n---\nusecase-beta')
        example.write_text(source)
        self.manifest['browser']['fixtures'][0]['source'] = source
        result, _ = self.call()
        self.assertEqual(result.returncode, 0, result.stdout)
        for changed in (source.replace('theme: dark', 'theme: forest'),
                        source.replace('  theme: dark', 'theme: dark')):
            self.manifest['browser']['fixtures'][0]['source'] = changed
            self.assert_blocked()

    def test_configuration_directives_are_not_ignored_as_comments_or_annotations(self):
        original = copy.deepcopy(self.manifest)
        for suffix in ('%%{init: {"theme": "dark"}}%%',
                       '%% ordinary comment %%{init: {"theme": "dark"}}%%',
                       'accTitle: %%{init: {"theme": "dark"}}%%'):
            with self.subTest(suffix=suffix):
                self.manifest = copy.deepcopy(original)
                self.manifest['browser']['fixtures'][0]['source'] += '\n' + suffix + '\n'
                self.assert_blocked()

    def test_missing_native_file_is_a_blocked_receipt(self):
        (self.root / EXAMPLES[1]).unlink()
        self.assert_blocked()


if __name__ == '__main__':
    unittest.main()
