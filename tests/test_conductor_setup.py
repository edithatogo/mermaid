"""Offline regression tests for Conductor setup and native skill discovery."""
import importlib.util
import os
import shutil
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
DOCTOR = ROOT / 'scripts/conductor-doctor.py'
BRIDGE = ROOT / 'scripts/build-gemini-bridge.py'
sys.path.insert(0, str(ROOT / 'scripts'))


class ConductorSetupTests(unittest.TestCase):
    def doctor(self, root=ROOT, mode='overlay'):
        return subprocess.run([sys.executable, str(DOCTOR), '--root', str(root), '--mode', mode],
                              capture_output=True, text=True)

    def test_overlay_can_be_checked_without_a_conductor_installation(self):
        run = self.doctor()
        self.assertEqual(run.returncode, 0, run.stderr + run.stdout)
        result = json.loads(run.stdout)
        self.assertEqual(result['status'], 'prepared')
        self.assertEqual(result['mode'], 'overlay')
        self.assertEqual(result['diagnostics'], [])

    def test_registry_uses_native_conductor_track_syntax(self):
        sys.path.insert(0, str(ROOT / 'scripts'))
        import importlib.machinery
        spec = importlib.util.spec_from_file_location('conductor_doctor', DOCTOR)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        registry = (ROOT / 'conductor/tracks.md').read_text()
        entries = module.parse_registry(registry)
        required = {
            'track_01_context_engine_ast', 'track_02_formal_grammar_harness',
            'track_03_geometry_visual_quality', 'track_04_autonomous_mermaid_skill'
        }
        self.assertTrue(required.issubset(entries), required - set(entries))
        tracks = ROOT / 'conductor/tracks'
        metadata_files = [*tracks.glob('track_*/metadata.json'),
                          *tracks.glob('diagram_*/metadata.json'),
                          *(tracks / 'archive').glob('diagram_*/metadata.json')]
        names = [file.parent.name for file in metadata_files]
        self.assertEqual(len(names), len(set(names)), 'A track cannot be active and archived')
        self.assertEqual(set(entries), set(names))
        metadata_by_name = {file.parent.name: file for file in metadata_files}
        for track, status in entries.items():
            file = metadata_by_name[track]
            metadata = json.loads(file.read_text())
            self.assertEqual(metadata['track_id'], track)
            index = file.with_name('index.md')
            self.assertTrue(index.is_file())
            self.assertIn(f'](./{index.relative_to(ROOT / "conductor").as_posix()})', registry)
            # Native Conductor exposes blocked and awaiting-provider tracks as
            # pending; metadata retains the exact state and diagnostics.
            expected = ('pending' if metadata['status'] in ('blocked', 'awaiting_provider')
                        else metadata['status'])
            self.assertEqual(status, expected)

    def test_registry_parser_preserves_dynamic_track_statuses(self):
        spec = importlib.util.spec_from_file_location('conductor_doctor', DOCTOR)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        entries = module.parse_registry(
            '- [ ] **Track: diagram_pending_20270101_12345678** — Pending\n'
            '- [~] **Track: diagram_active_20270101_12345678** — Active\n'
            '- [x] **Track: diagram_archived_20270101_12345678** — '
            '[Track](./tracks/archive/diagram_archived_20270101_12345678/index.md)\n')
        self.assertEqual(entries, {
            'diagram_pending_20270101_12345678': 'pending',
            'diagram_active_20270101_12345678': 'in_progress',
            'diagram_archived_20270101_12345678': 'completed',
        })

    def test_registry_parser_rejects_duplicate_dynamic_tracks(self):
        spec = importlib.util.spec_from_file_location('conductor_doctor', DOCTOR)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        with self.assertRaisesRegex(ValueError, 'Duplicate canonical registry entry'):
            module.parse_registry(
                '- [~] **Track: diagram_example_20270101_12345678** — Active\n'
                '- [x] **Track: diagram_example_20270101_12345678** — Archived\n')

    def test_blocked_atomic_task_prevents_track_completion(self):
        spec = importlib.util.spec_from_file_location('conductor_doctor', DOCTOR)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            track = root / 'conductor/tracks/track_01_context_engine_ast'
            track.mkdir(parents=True)
            (root / 'conductor/task-catalog.json').write_text(json.dumps({'tasks': [
                {'id': 'T01-01', 'track': 'track_01_context_engine_ast'},
                {'id': 'T01-02', 'track': 'track_01_context_engine_ast'}]}))
            (track / 'plan.md').write_text(
                '<!-- conductor:atomic-tasks:start -->\n'
                '- [x] [T01-01 — Accepted task](../../tasks/T01-01.md)\n'
                '- [!] [T01-02 — Blocked task](../../tasks/T01-02.md)\n'
                '<!-- conductor:atomic-tasks:end -->\n')
            self.assertFalse(module.atomic_plan_complete(root, 'track_01_context_engine_ast'))

    def test_completed_plan_requires_every_catalogued_task_exactly_once(self):
        spec = importlib.util.spec_from_file_location('conductor_doctor', DOCTOR)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            name = 'track_01_context_engine_ast'
            track = root / 'conductor/tracks' / name
            track.mkdir(parents=True)
            (root / 'conductor/task-catalog.json').write_text(json.dumps({'tasks': [
                {'id': 'T01-01', 'track': name}, {'id': 'T01-02', 'track': name}]}))
            start = '<!-- conductor:atomic-tasks:start -->\n'
            end = '<!-- conductor:atomic-tasks:end -->\n'
            first = '- [x] [T01-01 — Accepted task](../../tasks/T01-01.md)\n'
            second = '- [x] [T01-02 — Accepted task](../../tasks/T01-02.md)\n'
            plan = track / 'plan.md'
            plan.write_text(start + first + end)
            self.assertFalse(module.atomic_plan_complete(root, name))
            plan.write_text(start + first + second + end)
            self.assertTrue(module.atomic_plan_complete(root, name))
            plan.write_text(start + first + first + second + end)
            self.assertFalse(module.atomic_plan_complete(root, name))

    def test_incomplete_upstream_skills_cannot_partially_write_bridge(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            plugin = root / '.agents/plugins/conductor'
            plugin.mkdir(parents=True)
            (plugin / 'plugin.json').write_text('{"name":"conductor"}')
            (root / 'AGENTS.md').write_text('Keep existing instructions.\n')
            run = subprocess.run([sys.executable, str(BRIDGE), '--root', str(root)],
                                 capture_output=True, text=True)
            self.assertNotEqual(run.returncode, 0)
            self.assertFalse((root / '.agents/conductor-gemini-bridge').exists())
            self.assertFalse((root / '.gemini').exists())
            self.assertEqual((root / 'AGENTS.md').read_text(), 'Keep existing instructions.\n')

    def test_installed_mode_fails_closed_when_submodule_is_missing(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'conductor').mkdir()
            (root / 'conductor/tracks.md').write_text((ROOT / 'conductor/tracks.md').read_text())
            run = self.doctor(root, 'installed')
            self.assertEqual(run.returncode, 2)
            result = json.loads(run.stdout)
            self.assertEqual(result['status'], 'blocked')
            self.assertTrue(any('conductor' in issue['path'] for issue in result['diagnostics']))

    def test_installed_submodule_requires_real_gitlink_not_ordinary_directory(self):
        """A copied plugin must not be accepted as an installed pinned submodule."""
        spec = importlib.util.spec_from_file_location('conductor_doctor', DOCTOR)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(['git', 'init', '-q', str(root)], check=True)
            plugin = root / '.agents/plugins/conductor'
            plugin.mkdir(parents=True)
            (plugin / 'plugin.json').write_text('{"name":"conductor"}\n')
            self.assertFalse(module.registered_gitlink(root))
            # A real gitlink is a mode 160000 index entry. Its recorded SHA
            # is independently checked by installed-mode submodule HEAD.
            subprocess.run(['git', '-C', str(root), 'update-index', '--add',
                            '--cacheinfo',
                            '160000,6e8f9a860bcdd6a2c423473c12e745200688c633,.agents/plugins/conductor'],
                           check=True)
            self.assertTrue(module.registered_gitlink(root))

    def test_installed_submodule_requires_unique_pinned_modules_url(self):
        spec = importlib.util.spec_from_file_location('conductor_doctor', DOCTOR)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(['git', 'init', '-q', str(root)], check=True)
            modules = root / '.gitmodules'
            modules.write_text('[submodule "conductor"]\n  path = .agents/plugins/conductor\n  url = https://untrusted.invalid/conductor\n')
            self.assertFalse(module.pinned_submodule_registration(root))
            modules.write_text('[submodule "conductor"]\n  path = .agents/plugins/conductor\n  url = https://github.com/gemini-cli-extensions/conductor.git\n')
            self.assertTrue(module.pinned_submodule_registration(root))
            modules.write_text(modules.read_text() + '[submodule "duplicate"]\n  path = .agents/plugins/conductor\n  url = https://github.com/gemini-cli-extensions/conductor.git\n')
            self.assertFalse(module.pinned_submodule_registration(root))

    def test_bootstrap_rejects_unversioned_mermaid_lookalike_without_git_init(self):
        """A failed bootstrap must not turn an arbitrary directory into a repository."""
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / 'package.json').write_text('{"name":"mermaid-monorepo"}\n')
            source = root / 'packages/mermaid/src/diagram-api'
            source.mkdir(parents=True)
            (source / 'types.ts').write_text('export type DiagramDefinition = {};\n')
            (root / 'scripts').mkdir()
            (root / 'scripts/mermaid_source.py').write_bytes((ROOT / 'scripts/mermaid_source.py').read_bytes())
            run = subprocess.run(['bash', str(ROOT / 'scripts/bootstrap-conductor.sh'),
                                  '--root', str(root)], capture_output=True, text=True, timeout=15)
            self.assertEqual(run.returncode, 2, run.stdout + run.stderr)
            self.assertFalse((root / '.git').exists(), 'Bootstrap unexpectedly initialised Git')
            self.assertFalse((root / '.agents').exists(), 'Bootstrap wrote agent files on failure')

    def test_bootstrap_invokes_installed_doctor_before_success(self):
        """Standalone bootstrap must not report ready based on a partial bridge."""
        contents=(ROOT/'scripts/bootstrap-conductor.sh').read_text()
        doctor='python3 "$root/scripts/conductor-doctor.py" --root "$root" --mode installed'
        self.assertIn(doctor,contents)
        self.assertLess(contents.index('python3 "$root/scripts/build-gemini-bridge.py"'),
                        contents.index(doctor))
        self.assertLess(contents.index(doctor), contents.index('gemini extensions link'))

    def test_mermaid_source_preflight_requires_pin_and_real_git_ancestry(self):
        sys.path.insert(0, str(ROOT / 'scripts'))
        from mermaid_source import verify_mermaid_checkout
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            subprocess.run(['git', 'init', '-q', str(root)], check=True)
            (root / 'package.json').write_text('{"name":"mermaid-monorepo"}\n')
            source = root / 'packages/mermaid/src/diagram-api'
            source.mkdir(parents=True)
            (root / 'packages/mermaid/package.json').write_text('{"name":"mermaid"}\n')
            (source / 'types.ts').write_text('export type DiagramDefinition = {};\n')
            (root / 'pnpm-lock.yaml').write_text('lockfileVersion: 9.0\n')
            (source / 'diagram-orchestration.ts').write_text('export const diagrams = {};\n')
            common = root / 'packages/mermaid/src/diagrams/common/parser'
            common.mkdir(parents=True)
            (common / 'runChevrotainParse.ts').write_text('export function runChevrotainParse() {}\n')
            subprocess.run(['git', '-C', str(root), 'add', '.'], check=True)
            subprocess.run(['git', '-C', str(root), '-c', 'user.name=Test',
                            '-c', 'user.email=test@invalid.example', 'commit', '-qm', 'fixture'], check=True)
            pin = subprocess.check_output(['git', '-C', str(root), 'rev-parse', 'HEAD'], text=True).strip()
            self.assertEqual(verify_mermaid_checkout(root, expected_pin=pin), [])
            self.assertTrue(verify_mermaid_checkout(root))
            subprocess.run(['git', '-C', str(root), 'checkout', '-q', '--orphan', 'unrelated'], check=True)
            subprocess.run(['git', '-C', str(root), '-c', 'user.name=Test',
                            '-c', 'user.email=test@invalid.example', 'commit', '--allow-empty', '-qm', 'unrelated'], check=True)
            self.assertTrue(verify_mermaid_checkout(root, expected_pin=pin))

    def test_source_and_submodule_pins_match_track_metadata(self):
        from mermaid_source import MERMAID_REVISION
        metadata=json.loads((ROOT/'conductor/tracks/track_01_context_engine_ast/metadata.json').read_text())
        self.assertEqual(MERMAID_REVISION,metadata['source_revision'])
        self.assertEqual('6e8f9a860bcdd6a2c423473c12e745200688c633',
                         metadata['conductor_revision'])

    def test_installed_doctor_requires_clean_submodule(self):
        sys.path.insert(0, str(ROOT / 'scripts'))
        from mermaid_source import submodule_is_clean
        with tempfile.TemporaryDirectory() as tmp:
            plugin = Path(tmp)
            subprocess.run(['git', 'init', '-q', str(plugin)], check=True)
            (plugin / 'plugin.json').write_text('{"name":"conductor"}\n')
            subprocess.run(['git', '-C', str(plugin), 'add', '.'], check=True)
            subprocess.run(['git', '-C', str(plugin), '-c', 'user.name=Test',
                            '-c', 'user.email=test@invalid.example', 'commit', '-qm', 'clean'], check=True)
            self.assertTrue(submodule_is_clean(plugin))
            (plugin / 'plugin.json').write_text('{"name":"modified"}\n')
            self.assertFalse(submodule_is_clean(plugin))
    def test_bootstrap_accepts_pinned_conductor_from_local_git_mirror(self):
        """The registered URL must remain the trusted upstream, despite a local transport mirror."""
        from mermaid_source import SOURCE_PATHS, MERMAID_REVISION
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp)
            local_upstream = base / 'conductor-origin'
            local_upstream.mkdir()
            subprocess.run(['git', '-C', str(local_upstream), 'init', '-q'], check=True)
            (local_upstream / 'plugin.json').write_text('{"name":"conductor"}\n')
            for skill in ('conductor-status', 'conductor-implement', 'conductor-review',
                          'conductor-revert', 'conductor-new-track', 'conductor-setup'):
                file = local_upstream / 'skills' / skill / 'SKILL.md'
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_text(f'# {skill}\n')
            subprocess.run(['git', '-C', str(local_upstream), 'add', '.'], check=True)
            subprocess.run(['git', '-C', str(local_upstream), '-c', 'user.name=Test',
                            '-c', 'user.email=test@invalid.example', 'commit', '-qm',
                            'upstream fixture'], check=True)
            upstream_pin = subprocess.check_output(['git', '-C', str(local_upstream),
                                                    'rev-parse', 'HEAD'], text=True).strip()

            root = base / 'mermaid'
            root.mkdir()
            subprocess.run(['git', '-C', str(root), 'init', '-q'], check=True)
            source_files = {'package.json': '{"name":"mermaid-monorepo"}\n',
                            'packages/mermaid/package.json': '{"name":"mermaid"}\n'}
            for relative in SOURCE_PATHS:
                if relative not in source_files:
                    source_files[relative] = f'// authentic fixture source: {relative}\n'
            for relative, content in source_files.items():
                file = root / relative
                file.parent.mkdir(parents=True, exist_ok=True)
                file.write_text(content)
            for name in ('AGENTS.md', 'GEMINI.md'):
                (root / name).write_text('Preserve the original instructions.\n')
            subprocess.run(['git', '-C', str(root), 'add', '.'], check=True)
            subprocess.run(['git', '-C', str(root), '-c', 'user.name=Test',
                            '-c', 'user.email=test@invalid.example', 'commit', '-qm',
                            'Mermaid fixture'], check=True)
            source_pin = subprocess.check_output(['git', '-C', str(root), 'rev-parse', 'HEAD'],
                                                 text=True).strip()
            shutil.copytree(ROOT / 'scripts', root / 'scripts',
                            ignore=shutil.ignore_patterns('__pycache__'))
            shutil.copytree(ROOT / 'conductor', root / 'conductor',
                            ignore=shutil.ignore_patterns('.runtime'))
            shutil.copytree(ROOT / 'skills/mermaid-diagram-synthesizer',
                            root / 'skills/mermaid-diagram-synthesizer',
                            ignore=shutil.ignore_patterns('node_modules', 'coverage'))
            for file, old, new in (
                    ('scripts/mermaid_source.py', MERMAID_REVISION, source_pin),
                    ('scripts/bootstrap-conductor.sh',
                     '6e8f9a860bcdd6a2c423473c12e745200688c633', upstream_pin),
                    ('scripts/conductor-doctor.py',
                     '6e8f9a860bcdd6a2c423473c12e745200688c633', upstream_pin)):
                path = root / file
                data = path.read_text()
                self.assertIn(old, data)
                path.write_text(data.replace(old, new))
            env = os.environ.copy()
            env.update({'GIT_CONFIG_COUNT': '2',
                        'GIT_CONFIG_KEY_0': 'protocol.file.allow',
                        'GIT_CONFIG_VALUE_0': 'always',
                        'GIT_CONFIG_KEY_1': f'url.file://{local_upstream}.insteadOf',
                        'GIT_CONFIG_VALUE_1': 'https://github.com/gemini-cli-extensions/conductor.git'})
            bootstrap = ['bash', str(root / 'scripts/bootstrap-conductor.sh'),
                         '--root', str(root)]
            first = subprocess.run(bootstrap, capture_output=True, text=True, env=env,
                                   timeout=35)
            self.assertEqual(first.returncode, 0, first.stderr + first.stdout)
            self.assertIn('Conductor submodule pinned', first.stdout)
            second = subprocess.run(bootstrap, capture_output=True, text=True, env=env,
                                    timeout=35)
            self.assertEqual(second.returncode, 0, second.stderr + second.stdout)
            doctor = subprocess.run([sys.executable, str(root/'scripts/conductor-doctor.py'),
                                     '--root', str(root), '--mode', 'installed'],
                                    capture_output=True, text=True, env=env, timeout=20)
            self.assertEqual(doctor.returncode, 0, doctor.stderr + doctor.stdout)
            self.assertEqual(json.loads(doctor.stdout)['status'], 'installed')
            # A rewrite may map an untrusted configured origin to the expected
            # public URL. The doctor must inspect the raw local remote config,
            # rather than the expanded transport URL, and reject that case.
            plugin = root / '.agents/plugins/conductor'
            subprocess.run(['git', '-C', str(plugin), 'config', '--local',
                            'remote.origin.url', 'https://untrusted.invalid/conductor.git'],
                           check=True)
            spoofed = env.copy()
            spoofed.update({'GIT_CONFIG_COUNT': '3',
                            'GIT_CONFIG_KEY_2': 'url.https://github.com/gemini-cli-extensions/conductor.git.insteadOf',
                            'GIT_CONFIG_VALUE_2': 'https://untrusted.invalid/conductor.git'})
            rejected = subprocess.run([sys.executable, str(root/'scripts/conductor-doctor.py'),
                                       '--root', str(root), '--mode', 'installed'],
                                      capture_output=True, text=True, env=spoofed, timeout=20)
            self.assertEqual(rejected.returncode, 2)
            self.assertTrue(any('origin differs' in problem['reason'] for problem in
                                json.loads(rejected.stdout)['diagnostics']))
            subprocess.run(['git', '-C', str(plugin), 'config', '--local',
                            'remote.origin.url',
                            'https://github.com/gemini-cli-extensions/conductor.git'],
                           check=True)
            for name in ('AGENTS.md', 'GEMINI.md'):
                value=(root/name).read_text()
                self.assertIn('Preserve the original instructions.',value)
                self.assertEqual(value.count('<!-- mermaid-conductor:managed-context -->'), 1)
            self.assertTrue((root/'.agents/plugins/conductor/.git').exists())
            self.assertEqual(subprocess.check_output(['git','-C',str(root),'ls-files',
                                    '--stage','--','.agents/plugins/conductor'],text=True).split()[0],
                             '160000')

    def test_atomic_plan_cannot_be_marked_complete_with_open_tasks(self):
        spec = importlib.util.spec_from_file_location('conductor_doctor', DOCTOR)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            name = 'track_01_context_engine_ast'
            track = root / 'conductor/tracks' / name
            track.mkdir(parents=True)
            (root / 'conductor/task-catalog.json').write_text(json.dumps({'tasks': [
                {'id': 'T01-01', 'track': name}]}))
            plan = track / 'plan.md'
            pending = ('<!-- conductor:atomic-tasks:start -->\n'
                       '- [ ] [T01-01 — Pending task](../../tasks/T01-01.md)\n'
                       '<!-- conductor:atomic-tasks:end -->\n')
            plan.write_text(pending)
            self.assertFalse(module.atomic_plan_complete(root, name))
            plan.write_text(pending.replace('- [ ]', '- [x]'))
            self.assertTrue(module.atomic_plan_complete(root, name))


if __name__ == '__main__':
    unittest.main()
