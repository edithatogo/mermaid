"""End-to-end acceptance prerequisites must never be reported as a fake pass."""
from __future__ import annotations
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts/acceptance-preflight.py'
SPEC = importlib.util.spec_from_file_location('acceptance_preflight', SCRIPT)
assert SPEC and SPEC.loader
PREFLIGHT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(PREFLIGHT)

class AcceptancePreflightTests(unittest.TestCase):
    def test_missing_checkout_provider_and_dependencies_block(self):
        with tempfile.TemporaryDirectory() as td:
            r = subprocess.run([sys.executable, str(SCRIPT), '--root', td, '--diagram', 'carepath'],
                               capture_output=True, text=True,
                               env={**os.environ, 'GEMINI_API_KEY': '', 'CONDUCTOR_MODEL': '',
                                    'CONDUCTOR_WORKER_COMMAND': ''})
            self.assertEqual(r.returncode, 2, r.stdout+r.stderr)
            report=json.loads(r.stdout)
            self.assertEqual(report['status'],'blocked')
            self.assertFalse(report['providerConfigured'])
            self.assertTrue(any('Mermaid checkout' in x for x in report['blockers']))
            self.assertEqual(report['browser'], 'not_executed')

    def test_provider_secret_never_appears_in_diagnostics(self):
        with tempfile.TemporaryDirectory() as td:
            fake='private-secret-should-never-be-emitted'
            r = subprocess.run([sys.executable, str(SCRIPT), '--root', td, '--diagram','carepath'],
                               capture_output=True,text=True,
                               env={**os.environ,'GEMINI_API_KEY':fake,'CONDUCTOR_MODEL':'licensed-model',
                                    'CONDUCTOR_WORKER_COMMAND':''})
            self.assertEqual(r.returncode, 2)
            self.assertNotIn(fake,r.stdout+r.stderr)
            self.assertTrue(json.loads(r.stdout)['providerConfigured'])

    def test_worker_requires_json_argv_not_shell_words(self):
        with tempfile.TemporaryDirectory() as td:
            r = subprocess.run([sys.executable, str(SCRIPT), '--root', td, '--diagram', 'carepath'],
                               capture_output=True, text=True,
                               env={**os.environ, 'CONDUCTOR_WORKER_COMMAND': 'python3 -m fakeworker',
                                    'GEMINI_API_KEY': '', 'CONDUCTOR_MODEL': ''})
            self.assertEqual(r.returncode, 2)
            self.assertFalse(json.loads(r.stdout)['providerConfigured'])
            self.assertIn('JSON argv', r.stdout)

    def test_malformed_model_id_cannot_be_ready(self):
        with tempfile.TemporaryDirectory() as td:
            r = subprocess.run([sys.executable, str(SCRIPT), '--root', td, '--diagram', 'carepath'],
                               capture_output=True, text=True,
                               env={**os.environ, 'CONDUCTOR_WORKER_COMMAND': '',
                                    'GEMINI_API_KEY': 'redacted', 'CONDUCTOR_MODEL': '../invalid'})
            self.assertEqual(r.returncode, 2)
            self.assertFalse(json.loads(r.stdout)['providerConfigured'])

    def test_rejects_pathlike_diagram_id(self):
        with tempfile.TemporaryDirectory() as td:
            r = subprocess.run([sys.executable,str(SCRIPT),'--root',td,'--diagram','../escape'],
                               capture_output=True,text=True)
            self.assertEqual(r.returncode,2)
            self.assertEqual(json.loads(r.stdout)['status'],'blocked')


class BrowserDiscoveryTests(unittest.TestCase):
    """Launch-boundary fixtures are not evidence of production readiness."""

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        for name in (
            'conductor/index.md',
            '.agents/plugins/conductor/plugin.json',
            '.agents/conductor-gemini-bridge/gemini-extension.json',
            'skills/mermaid-diagram-synthesizer/node_modules/.package-lock.json',
            'node_modules/.modules.yaml',
        ):
            target = self.root / name
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text('{}', encoding='utf8')
        package = self.root / 'packages/mermaid/package.json'
        package.parent.mkdir(parents=True)
        package.write_text('{"name":"mermaid"}', encoding='utf8')
        environment = patch.dict(os.environ, {
            'CONDUCTOR_WORKER_COMMAND': '["fixture-worker"]',
            'PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH': '',
            'CHROMIUM_EXECUTABLE_PATH': '',
        })
        environment.start()
        self.addCleanup(environment.stop)
        executables = patch.object(PREFLIGHT.shutil, 'which', side_effect=lambda name:
                                   '/fixture/' + name if name in ('node', 'pnpm', 'fixture-worker') else None)
        executables.start()
        self.addCleanup(executables.stop)

    def test_canonical_override_and_managed_browser_use_shared_playwright_probe(self):
        for executable in ('/fixture/canonical-chromium', ''):
            with self.subTest(executable=executable), patch.dict(os.environ, {
                    'PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH': executable}), patch.object(
                        PREFLIGHT.subprocess, 'run', return_value=subprocess.CompletedProcess(
                            [], 0, stdout='browser-ok\n', stderr='')) as run:
                report = PREFLIGHT.inspect(self.root, 'carepath')
                self.assertEqual(report['status'], 'ready', report)
                self.assertEqual(report['browser'], 'smoke_pass')
                run.assert_called_once()
                command = run.call_args.args[0]
                self.assertEqual(command[:5], [
                    'node', '--import', 'tsx', '--input-type=module', '--eval'])
                self.assertIn('launchBrowser', command[5])
                self.assertEqual(command[6], str(self.root.resolve()))
                self.assertEqual(run.call_args.kwargs['cwd'],
                                 self.root / 'skills/mermaid-diagram-synthesizer')
                self.assertEqual(run.call_args.kwargs['timeout'], 8)
                self.assertNotIn('shell', run.call_args.kwargs)

    def test_process_failure_or_incomplete_marker_cannot_pass(self):
        for code, output in ((1, 'browser-ok\n'), (0, ''), (0, 'not-browser-ok\n')):
            with self.subTest(code=code, output=output), patch.object(
                    PREFLIGHT.subprocess, 'run', return_value=subprocess.CompletedProcess(
                        [], code, stdout=output, stderr='private-diagnostic')) as run:
                report = PREFLIGHT.inspect(self.root, 'carepath')
                self.assertEqual(report['status'], 'blocked')
                self.assertEqual(report['browser'], 'smoke_fail')
                self.assertNotIn('private-diagnostic', json.dumps(report))
                run.assert_called_once()

    def test_outer_timeout_is_blocked_without_retry(self):
        with patch.object(PREFLIGHT.subprocess, 'run', side_effect=subprocess.TimeoutExpired('node', 8)) as run:
            report = PREFLIGHT.inspect(self.root, 'carepath')
            self.assertEqual(report['status'], 'blocked')
            self.assertEqual(report['browser'], 'smoke_blocked')
            run.assert_called_once()
            self.assertEqual(run.call_args.kwargs['timeout'], 8)

    def test_launch_oserror_is_sanitized_and_blocked_without_retry(self):
        with patch.object(PREFLIGHT.subprocess, 'run', side_effect=OSError('private-diagnostic')) as run:
            report = PREFLIGHT.inspect(self.root, 'carepath')
            self.assertEqual(report['status'], 'blocked')
            self.assertEqual(report['browser'], 'smoke_blocked')
            self.assertNotIn('private-diagnostic', json.dumps(report))
            run.assert_called_once()

    def test_missing_provider_prevents_browser_launch(self):
        with patch.dict(os.environ, {
                'CONDUCTOR_WORKER_COMMAND': '', 'GEMINI_API_KEY': '', 'CONDUCTOR_MODEL': ''}), patch.object(
                    PREFLIGHT.subprocess, 'run') as run:
            report = PREFLIGHT.inspect(self.root, 'carepath')
            self.assertEqual(report['status'], 'blocked')
            self.assertEqual(report['browser'], 'not_executed')
            run.assert_not_called()

if __name__=='__main__':unittest.main()
