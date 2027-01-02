"""Mailbox contract regressions; fixtures are not provider acceptance evidence."""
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
import threading
import time
import unittest

SPEC = importlib.util.spec_from_file_location(
    "agent_worker", Path(__file__).resolve().parents[1] / "scripts/conductor-agent-worker.py"
)
assert SPEC and SPEC.loader
worker = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(worker)

REQUEST = json.dumps({
    "schemaVersion": 1, "diagramId": "carepath", "stage": "grammar",
    "specification": "Synthetic public grammar", "context": {},
    "instructions": "Return complete files", "contracts": {},
    "currentFiles": [], "diagnostics": [],
}).encode()
PROPOSAL = {"summary": "Protocol fixture only", "files": [{
    "path": "packages/mermaid/src/diagrams/carepath/carepathDb.ts",
    "content": "export const fixture = true;\n", "previousSha256": None,
}]}


class AgentWorkerTests(unittest.TestCase):
    def deferred_reply(self, root, pending):
        directory = (root / pending['requestPath']).parent
        metadata = json.loads((directory / 'request-metadata.json').read_text())
        envelope = {
            'schemaVersion': 1, 'requestId': metadata['requestId'],
            'requestSha256': metadata['requestSha256'], 'completedAt': worker.now(),
            'provider': {
                'kind': 'chatgpt-collaboration-agent', 'taskName': '/root/unit_test_fixture',
                'model': 'test fixture; no provider called', 'modelRevision': None,
            },
            'response': PROPOSAL,
        }
        (directory / 'response.json').write_text(json.dumps(envelope))
        return directory

    def test_deferred_submission_reuses_pending_then_accepts_bound_response(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            pending = worker.run_request(REQUEST, root, mode='deferred')
            self.assertEqual(pending['status'], 'awaiting_provider')
            directory = (root / pending['requestPath']).parent
            before = (directory / 'request-metadata.json').read_bytes()
            self.assertTrue((directory / 'pending.json').is_file())
            self.assertFalse((directory / 'receipt.json').exists())
            self.assertEqual(worker.run_request(REQUEST, root, mode='deferred'), pending)
            self.assertEqual((directory / 'request-metadata.json').read_bytes(), before)
            self.deferred_reply(root, pending)
            self.assertEqual(worker.run_request(REQUEST, root, mode='deferred'), PROPOSAL)
            receipt = json.loads((directory / 'receipt.json').read_text())
            self.assertEqual(receipt['status'], 'response_received')

    def test_deferred_duplicate_pending_identity_is_rejected(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            pending = worker.run_request(REQUEST, root, mode='deferred')
            directory = (root / pending['requestPath']).parent
            duplicate = directory.parent / ('f' * 32)
            shutil.copytree(directory, duplicate)
            metadata_path = duplicate / 'request-metadata.json'
            metadata = json.loads(metadata_path.read_text())
            metadata['requestId'] = duplicate.name
            metadata_path.write_text(json.dumps(metadata))
            with self.assertRaisesRegex(ValueError, 'Multiple pending'):
                worker.run_request(REQUEST, root, mode='deferred')

    def test_deferred_completed_directory_is_not_reused_or_overwritten(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            pending = worker.run_request(REQUEST, root, mode='deferred')
            directory = self.deferred_reply(root, pending)
            worker.run_request(REQUEST, root, mode='deferred')
            receipt = (directory / 'receipt.json').read_bytes()
            next_pending = worker.run_request(REQUEST, root, mode='deferred')
            self.assertNotEqual(next_pending['requestPath'], pending['requestPath'])
            self.assertEqual((directory / 'receipt.json').read_bytes(), receipt)

    def test_deferred_changed_source_never_consumes_stale_response(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            pending = worker.run_request(REQUEST, root, mode='deferred')
            stale_directory = self.deferred_reply(root, pending)
            changed = json.loads(REQUEST)
            changed['currentFiles'] = [{'path': 'source.ts', 'content': 'changed',
                                        'sha256': hashlib.sha256(b'changed').hexdigest()}]
            next_pending = worker.run_request(json.dumps(changed).encode(), root, mode='deferred')
            self.assertEqual(next_pending['status'], 'awaiting_provider')
            self.assertNotEqual(next_pending['requestSha256'], pending['requestSha256'])
            self.assertNotEqual(next_pending['requestPath'], pending['requestPath'])
            self.assertFalse((stale_directory / 'receipt.json').exists())

    def test_deferred_cli_returns_exit_75_and_pending_json(self):
        with tempfile.TemporaryDirectory() as temporary:
            result = subprocess.run(
                [sys.executable, str(Path(worker.__file__)), '--root', temporary],
                input=REQUEST, capture_output=True,
                env={**os.environ, 'CONDUCTOR_AGENT_WORKER_MODE': 'deferred'}, timeout=5,
            )
            self.assertEqual(result.returncode, 75, result.stderr)
            self.assertEqual(json.loads(result.stdout)['status'], 'awaiting_provider')

    def exchange(self, mutate=None):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        root = Path(temporary.name)
        errors = []

        def respond():
            try:
                deadline = time.monotonic() + 2
                while time.monotonic() < deadline:
                    matches = list(root.glob("conductor/.runtime/provider-requests/*/request-metadata.json"))
                    if matches:
                        metadata_path = matches[0]
                        metadata = json.loads(metadata_path.read_text())
                        break
                    time.sleep(0.005)
                else:
                    raise AssertionError("Worker did not publish a request")
                self.assertEqual((metadata_path.parent / "request.json").read_bytes(), REQUEST)
                envelope = {
                    "schemaVersion": 1,
                    "requestId": metadata["requestId"],
                    "requestSha256": hashlib.sha256(REQUEST).hexdigest(),
                    "completedAt": worker.now(),
                    "provider": {
                        "kind": "chatgpt-collaboration-agent",
                        "taskName": "/root/unit_test_fixture",
                        "model": "test fixture; no provider called",
                        "modelRevision": None,
                    },
                    "response": PROPOSAL,
                }
                if mutate:
                    mutate(envelope, metadata_path.parent)
                if not (metadata_path.parent / "response.json").exists():
                    partial = metadata_path.parent / "response.tmp"
                    partial.write_text(json.dumps(envelope))
                    partial.rename(metadata_path.parent / "response.json")
            except BaseException as error:
                errors.append(error)

        thread = threading.Thread(target=respond)
        thread.start()
        try:
            result = worker.run_request(REQUEST, root, timeout=2, poll_seconds=0.005)
        finally:
            thread.join(timeout=3)
            if errors:
                raise errors[0]
        return result, root

    def test_exact_exchange_retains_bound_request_response_and_identity(self):
        result, root = self.exchange()
        self.assertEqual(result, PROPOSAL)
        receipt = json.loads(next(root.glob("conductor/.runtime/provider-requests/*/receipt.json")).read_text())
        self.assertEqual(receipt["status"], "response_received")
        self.assertEqual(receipt["requestSha256"], hashlib.sha256(REQUEST).hexdigest())
        self.assertEqual(receipt["provider"]["taskName"], "/root/unit_test_fixture")
        self.assertEqual(receipt["provider"]["modelRevision"], None)
        self.assertFalse(receipt["diagramAccepted"])

    def test_replayed_id_or_hash_is_rejected(self):
        for key in ("requestId", "requestSha256"):
            with self.subTest(key=key):
                with self.assertRaisesRegex(ValueError, "identity"):
                    self.exchange(lambda envelope, _, k=key: envelope.__setitem__(k, "0" * 64))

    def test_pre_request_completion_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "completion time"):
            self.exchange(lambda envelope, _: envelope.__setitem__("completedAt", "2000-01-01T00:00:00Z"))

    def test_rejected_response_bytes_are_retained_with_hash(self):
        directories = []
        def wrong_identity(envelope, directory):
            directories.append(directory)
            envelope["requestId"] = "wrong"
        with self.assertRaisesRegex(ValueError, "identity"):
            self.exchange(wrong_identity)
        directory = directories[0]
        receipt = json.loads((directory / "receipt.json").read_text())
        received = (directory / "received-response.json").read_bytes()
        self.assertEqual(receipt["status"], "failed")
        self.assertEqual(receipt["responseSha256"], hashlib.sha256(received).hexdigest())
        self.assertFalse((directory / "accepted-response.json").exists())

    def test_incomplete_proposal_or_provider_is_rejected(self):
        for key, value in (("response", {"summary": "empty", "files": []}), ("provider", {})):
            with self.subTest(key=key):
                with self.assertRaises(ValueError):
                    self.exchange(lambda envelope, _, k=key, v=value: envelope.__setitem__(k, v))

    def test_path_traversal_in_task_name_or_proposed_path_is_rejected(self):
        for bad_task in ("/root/../etc", "/root/a//b", "/root/a/./b", "/root/"):
            with self.subTest(taskName=bad_task):
                with self.assertRaisesRegex(ValueError, "provenance"):
                    self.exchange(
                        lambda envelope, _, t=bad_task: envelope["provider"].__setitem__("taskName", t)
                    )
        for bad_path in (
            "../../.github/workflows/test.yml",
            "/etc/passwd",
            "packages/../escape.ts",
            "./packages/file.ts",
            "packages\\file.ts",
        ):
            with self.subTest(path=bad_path):
                with self.assertRaisesRegex(ValueError, "proposal"):
                    self.exchange(
                        lambda envelope, _, p=bad_path: envelope["response"]["files"][0].__setitem__("path", p)
                    )

    def test_symlink_response_is_rejected(self):
        def link(envelope, directory):
            external = directory.parent / "outside.json"
            external.write_text(json.dumps(envelope))
            (directory / "response.json").symlink_to(external)
        with self.assertRaisesRegex(ValueError, "regular file"):
            self.exchange(link)

    def test_timeout_keeps_failure_and_new_attempt_has_new_identity(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            for _ in range(2):
                with self.assertRaisesRegex(TimeoutError, "provider response"):
                    worker.run_request(REQUEST, root, timeout=0.02, poll_seconds=0.005)
            receipts = [json.loads(p.read_text()) for p in root.glob("conductor/.runtime/provider-requests/*/receipt.json")]
            self.assertEqual(len(receipts), 2)
            self.assertEqual(len({r["requestId"] for r in receipts}), 2)
            self.assertTrue(all(r["status"] == "failed" for r in receipts))

    def test_invalid_request_is_rejected_without_dispatch(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            with self.assertRaisesRegex(ValueError, "request"):
                worker.run_request(b'{"schemaVersion":1}', root, timeout=0.02)
            self.assertFalse(list(root.glob("conductor/.runtime/provider-requests/*/request-metadata.json")))


if __name__ == "__main__":
    unittest.main()
