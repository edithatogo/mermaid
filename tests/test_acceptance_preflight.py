"""End-to-end acceptance prerequisites must never be reported as a fake pass."""
from __future__ import annotations
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts/acceptance-preflight.py'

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

if __name__=='__main__':unittest.main()
