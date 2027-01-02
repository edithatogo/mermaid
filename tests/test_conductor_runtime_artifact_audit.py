"""Pure byte/receipt boundary tests; these do not execute a browser or provider."""
from __future__ import annotations

import copy
import hashlib
import importlib.util
import io
from pathlib import Path
import stat
import tempfile
import unittest
import warnings
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location(
    'conductor_runtime_artifact_audit', ROOT / 'scripts/audit-conductor-runtime-artifact.py')
assert SPEC and SPEC.loader
AUDIT = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(AUDIT)


class ArtifactBoundaryTests(unittest.TestCase):
    def archive(self, entries):
        buffer = io.BytesIO()
        with warnings.catch_warnings():
            warnings.simplefilter('ignore', UserWarning)
            with zipfile.ZipFile(buffer, 'w', compression=zipfile.ZIP_STORED) as archive:
                for name, raw in entries:
                    archive.writestr(name, raw)
        return buffer.getvalue()

    def open_archive(self, raw, check):
        with tempfile.TemporaryDirectory(prefix='artifact-audit-test-') as directory:
            filename = Path(directory) / 'native.zip'
            filename.write_bytes(raw)
            with AUDIT.Archive(filename) as archive:
                check(archive)

    def test_complete_original_bytes_are_indexed_and_bound(self):
        raw = b'{"source":"native bytes"}\n'
        expected = {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
        def check(archive):
            self.assertEqual(archive.read('runtime/receipt.json'), raw)
            self.assertEqual(archive.bind('runtime/receipt.json', expected), expected)
            self.assertEqual(archive.index, [
                {'path': 'runtime/receipt.json', **expected, 'crc32': zipfile.crc32(raw)}])
        self.open_archive(self.archive([('runtime/receipt.json', raw)]), check)

    def test_alias_and_noncanonical_members_are_rejected(self):
        for name in ('../outside', '/absolute', 'a//b', 'a/./b', 'C:thing', 'a\\b'):
            with self.subTest(name=name), self.assertRaises(AUDIT.AuditError):
                self.open_archive(self.archive([(name, b'x')]), lambda archive: None)

    def test_duplicate_and_link_members_are_rejected(self):
        linked = zipfile.ZipInfo('runtime/link')
        linked.create_system = 3
        linked.external_attr = (stat.S_IFLNK | 0o777) << 16
        for entries in ([('runtime/same', b'a'), ('runtime/same', b'b')],
                        [(linked, b'receipt.json')]):
            with self.subTest(entries=entries), self.assertRaises(AUDIT.AuditError):
                self.open_archive(self.archive(entries), lambda archive: None)

    def test_corrupted_original_member_crc_is_rejected(self):
        raw = bytearray(self.archive([('runtime/receipt.json', b'original payload')]))
        start = raw.index(b'original payload')
        raw[start] ^= 1
        with self.assertRaises((AUDIT.AuditError, zipfile.BadZipFile)):
            self.open_archive(bytes(raw), lambda archive: None)

    def test_record_hash_length_and_missing_member_fail_closed(self):
        raw = b'original'
        expected = {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()}
        def check(archive):
            for changed in ({**expected, 'bytes': len(raw) + 1},
                            {**expected, 'sha256': '0' * 64}):
                with self.subTest(record=changed), self.assertRaises(AUDIT.AuditError):
                    archive.bind('runtime/receipt.json', changed)
            with self.assertRaises(AUDIT.AuditError):
                archive.read('runtime/absent.json')
        self.open_archive(self.archive([('runtime/receipt.json', raw)]), check)

    def test_runtime_mapping_has_one_exact_namespace(self):
        self.assertEqual(AUDIT.runtime_member('conductor/.runtime/a/b.json'), 'runtime/a/b.json')
        for name in ('runtime/a', 'conductor/.runtime/../source', '/conductor/.runtime/a',
                     'conductor/.runtime/a//b', 'conductor/.runtime/a\\b'):
            with self.subTest(name=name), self.assertRaises(AUDIT.AuditError):
                AUDIT.runtime_member(name)

    def test_json_requires_complete_unique_finite_values(self):
        self.assertEqual(AUDIT.parse_json(b'{"value":1}\n'), {'value': 1})
        for raw in (b'{"value":1,"value":2}', b'{"value":NaN}', b'{"value":1',
                    b'{"value":Infinity}', b'{"value":1e400}', b'{"value":-1e400}'):
            with self.subTest(raw=raw), self.assertRaises((AUDIT.AuditError, ValueError)):
                AUDIT.parse_json(raw)

    def test_documentation_sources_are_exact_and_complete(self):
        sources = [f'usecase\nactor A{i}\n' for i in range(24)]
        fence = chr(96) * 3
        markdown = '\n'.join(f'{fence}mermaid-example\n' + source + f'{fence}\n'
                             for source in sources)
        inventory = {'expectedCount': 24,
                     'snippets': [{'index': i, 'sha256': hashlib.sha256(source.rstrip('\n').encode()).hexdigest()}
                                  for i, source in enumerate(sources)]}
        expected = [source.rstrip('\n') for source in sources]
        self.assertEqual(AUDIT.canonical_sources(markdown, inventory), expected)
        for changed in (markdown.replace('actor A0', 'actor Changed', 1),
                        markdown.rsplit(f'{fence}mermaid-example', 1)[0]):
            with self.subTest(changed=changed), self.assertRaises(AUDIT.AuditError):
                AUDIT.canonical_sources(changed, inventory)

    def test_matrix_requires_every_ordered_cell_and_seed(self):
        fixtures = [f'fixture-{index}' for index in range(7)]
        cells = [{'fixture': fixture, 'look': look, 'theme': theme,
                  'handDrawnSeed': 20261118, 'violations': 0}
                 for look in ('classic', 'handDrawn')
                 for theme in ('default', 'dark', 'forest', 'neutral')
                 for fixture in fixtures]
        report = {'measurements': {'cells': cells, 'expectedCells': 56,
                                   'matrixConcurrencyLimit': 2, 'handDrawnSeed': 20261118}}
        self.assertEqual(AUDIT.ordered_cells(report, fixtures), cells)
        mutations = []
        missing = copy.deepcopy(report)
        missing['measurements']['cells'].pop()
        mutations.append(missing)
        reordered = copy.deepcopy(report)
        reordered['measurements']['cells'][0:2] = list(reversed(reordered['measurements']['cells'][0:2]))
        mutations.append(reordered)
        duplicate = copy.deepcopy(report)
        duplicate['measurements']['cells'][1] = duplicate['measurements']['cells'][0]
        mutations.append(duplicate)
        wrong_seed = copy.deepcopy(report)
        wrong_seed['measurements']['cells'][0]['handDrawnSeed'] = 1
        mutations.append(wrong_seed)
        failed = copy.deepcopy(report)
        failed['measurements']['cells'][0]['failed'] = True
        mutations.append(failed)
        excessive = copy.deepcopy(report)
        excessive['measurements']['matrixConcurrencyLimit'] = 3
        mutations.append(excessive)
        for changed in mutations:
            with self.subTest(changed=changed), self.assertRaises(AUDIT.AuditError):
                AUDIT.ordered_cells(changed, fixtures)

    def test_static_closure_keeps_dynamic_diagram_out_of_eager_size(self):
        snapshot = {'entry': 'entry', 'outputs': {
            'entry': {'imports': [{'path': 'shared', 'kind': 'static'},
                                  {'path': 'diagram', 'kind': 'dynamic'}]},
            'shared': {'imports': [{'path': 'entry', 'kind': 'static'}]},
            'diagram': {'imports': [{'path': 'external-package', 'kind': 'static', 'external': True}]}}}
        self.assertEqual(AUDIT.closure(snapshot, eager=True), {'entry', 'shared'})
        self.assertEqual(AUDIT.closure(snapshot, eager=False), {'entry', 'shared', 'diagram'})
        del snapshot['outputs']['shared']
        with self.assertRaises(AUDIT.AuditError):
            AUDIT.closure(snapshot, eager=True)


    def test_download_never_forwards_api_credentials_to_storage(self):
        from unittest.mock import patch
        payload = self.archive([('runtime/receipt.json', b'{}')])
        digest = hashlib.sha256(payload).hexdigest()
        head = '1' * 40
        metadata = {'id': 123, 'name': 'mermaid-conductor-synthesis-runtime-456',
                    'expired': False, 'size_in_bytes': len(payload), 'digest': 'sha256:' + digest,
                    'workflow_run': {'id': 456, 'head_sha': head}}
        run = {'id': 456, 'head_sha': head, 'run_started_at': '2027-01-02T00:00:00Z'}
        requests = []
        class Response:
            def __init__(self, status, body=b'', location=None):
                self.status, self.body, self.location = status, io.BytesIO(body), location
            def read(self, amount):
                return self.body.read(amount)
            def getheader(self, name):
                return self.location if name.lower() == 'location' else None
        import json
        responses = [
            Response(200, json.dumps(metadata).encode()),
            Response(200, json.dumps(run).encode()),
            Response(302, location='https://artifact.blob.core.windows.net/native.zip?signature=fixture'),
            Response(200, payload),
        ]
        class Connection:
            def __init__(self, host, **_options):
                self.host = host
            def request(self, method, path, headers):
                requests.append((self.host, method, path, headers))
            def getresponse(self):
                return responses.pop(0)
            def close(self):
                pass
        with tempfile.TemporaryDirectory(prefix='artifact-download-test-') as directory:
            with patch.object(AUDIT.http.client, 'HTTPSConnection', Connection):
                result, observed_run, filename = AUDIT.acquire_original(
                    Path(directory), 123, 456, head, 'fixture-token', digest)
            self.assertEqual(result, metadata)
            self.assertEqual(observed_run, run)
            self.assertEqual(filename.read_bytes(), payload)
            self.assertEqual(len(requests), 4)
            self.assertTrue(all(item[0] == 'api.github.com' and
                                item[3].get('Authorization') == 'Bearer fixture-token'
                                for item in requests[:3]))
            self.assertEqual(requests[3][0], 'artifact.blob.core.windows.net')
            self.assertNotIn('Authorization', requests[3][3])
            self.assertFalse(any(b'signature=fixture' in file.read_bytes()
                                 for file in Path(directory).iterdir()))


    def test_directories_are_indexed_and_parent_file_collisions_rejected(self):
        def check(archive):
            self.assertEqual(len(archive.index), 2)
            self.assertEqual(archive.index[0], {
                'path': 'runtime/', 'directory': True, 'bytes': 0,
                'sha256': hashlib.sha256(b'').hexdigest(), 'crc32': 0})
            self.assertEqual(archive.member_count, 2)
        self.open_archive(self.archive([('runtime/', b''), ('runtime/a.json', b'{}')]), check)
        for entries in ([('a', b'x'), ('a/empty/', b'')],
                        [('runtime//', b'')]):
            with self.subTest(entries=entries), self.assertRaises(AUDIT.AuditError):
                self.open_archive(self.archive(entries), lambda archive: None)

    def test_current_upload_identity_cannot_be_substituted(self):
        import json
        from unittest.mock import patch
        metadata = {'id': 123, 'name': 'mermaid-conductor-synthesis-runtime-456',
                    'expired': False, 'size_in_bytes': 10, 'digest': 'sha256:' + 'a' * 64,
                    'workflow_run': {'id': 456, 'head_sha': '1' * 40}}
        changed = [
            {**metadata, 'id': 124},
            {**metadata, 'name': 'other-artifact'},
            {**metadata, 'expired': True},
            {**metadata, 'size_in_bytes': True},
            {**metadata, 'digest': 'sha256:' + 'b' * 64},
            {**metadata, 'workflow_run': {'id': 457, 'head_sha': '1' * 40}},
            {**metadata, 'workflow_run': {'id': 456, 'head_sha': '2' * 40}},
        ]
        with tempfile.TemporaryDirectory(prefix='artifact-identity-test-') as directory:
            for record in changed:
                with self.subTest(record=record):
                    with patch.object(AUDIT, 'api_request', return_value=json.dumps(record).encode()) as api:
                        with self.assertRaises(AUDIT.AuditError):
                            AUDIT.acquire_original(Path(directory), 123, 456, '1' * 40,
                                                   'fixture-token', 'a' * 64)
                        self.assertEqual(api.call_count, 1)
                    self.assertEqual(list(Path(directory).iterdir()), [])


    def test_advanced_native_head_requires_its_original_git_bundle(self):
        checkout, head = '1' * 40, '2' * 40
        raw = b'# v2 git bundle\n' + head.encode() + b' HEAD\n\nPACKfixture'
        def check(archive):
            self.assertIsNone(AUDIT.checkpoint_bundle(archive, checkout, checkout))
            observed = AUDIT.checkpoint_bundle(archive, checkout, head)
            self.assertEqual(observed['sha256'], hashlib.sha256(raw).hexdigest())
            with self.assertRaises(AUDIT.AuditError):
                AUDIT.checkpoint_bundle(archive, checkout, '3' * 40)
        self.open_archive(self.archive([('source-checkpoint.bundle', raw)]), check)
        def missing(archive):
            with self.assertRaises(AUDIT.AuditError):
                AUDIT.checkpoint_bundle(archive, checkout, head)
        self.open_archive(self.archive([('outcome.json', b'{}')]), missing)

    def test_complete_audit_output_is_reconstructible_without_original_stream_collision(self):
        import base64
        import json
        from unittest.mock import patch
        value = {'labels': ['Zo\u00eb \u2014 \u6771\u4eac'] * 6000}
        with tempfile.TemporaryDirectory(prefix='artifact-log-test-') as directory:
            with patch('builtins.print') as printed:
                AUDIT.write_result(Path(directory), 'audit.json', value, kind='runtime-audit')
            lines = [call.args[0] for call in printed.call_args_list]
            prefix = 'CONDUCTOR_ARTIFACT_AUDIT '
            self.assertTrue(all(line.startswith(prefix) and len(line) < 33000 for line in lines))
            records = [json.loads(line.removeprefix(prefix)) for line in lines]
            self.assertEqual(records[0]['kind'], 'file-start')
            self.assertEqual(records[-1]['kind'], 'file-end')
            chunks = records[1:-1]
            self.assertEqual([item['index'] for item in chunks], list(range(len(chunks))))
            self.assertEqual(records[0]['chunks'], len(chunks))
            content = b''
            for item in chunks:
                part = base64.b64decode(item['base64'], validate=True)
                self.assertEqual(item['bytes'], len(part))
                self.assertEqual(item['sha256'], hashlib.sha256(part).hexdigest())
                content += part
            self.assertEqual(content, (Path(directory) / 'audit.json').read_bytes())
            self.assertEqual(records[0]['sha256'], hashlib.sha256(content).hexdigest())
            self.assertEqual(records[-1]['sha256'], records[0]['sha256'])
            self.assertEqual(json.loads(content), value)


    def historical_origin(self):
        return {'schemaVersion': 1, 'mode': 'completed-history',
                'repository': 'edithatogo/mermaid', 'runId': 456, 'runAttempt': 1,
                'branch': 'refs/heads/conductor/production-completion-example',
                'sourceCommit': '1' * 40, 'headCommit': '2' * 40,
                'artifactId': 123, 'artifactBytes': 10, 'artifactSha256': 'a' * 64}

    def test_origin_context_is_explicit_complete_and_strict(self):
        origin = self.historical_origin()
        self.assertEqual(AUDIT.validate_origin(origin), origin)
        current = {**origin, 'mode': 'current-upload'}
        del current['artifactBytes']
        self.assertEqual(AUDIT.validate_origin(current), current)
        invalid = [
            {**origin, 'mode': 'unknown'},
            {**origin, 'repository': 'another/repository'},
            {**origin, 'runId': True},
            {**origin, 'runAttempt': 0},
            {**origin, 'artifactId': '123'},
            {**origin, 'artifactBytes': False},
            {**origin, 'artifactSha256': 'wrong'},
            {**origin, 'sourceCommit': 'A' * 40},
            {**origin, 'branch': 'refs/heads/master'},
            {**origin, 'unexpected': 'value'},
            {key: value for key, value in origin.items() if key != 'headCommit'},
        ]
        for changed in invalid:
            with self.subTest(changed=changed), self.assertRaises(AUDIT.AuditError):
                AUDIT.validate_origin(changed)

    def test_pending_checkpoint_cannot_satisfy_historical_preflight(self):
        origin = self.historical_origin()
        checkpoint = {key: origin[key] for key in
                      ('schemaVersion', 'runId', 'runAttempt', 'branch', 'sourceCommit', 'headCommit')}
        checkpoint['status'] = 'completed'
        self.assertEqual(AUDIT.admit_checkpoint(
            checkpoint, {'status': 'completed'}, origin['headCommit'], origin), 'completed')
        for status in ('awaiting_provider', 'blocked'):
            pending = {**checkpoint, 'status': status}
            with self.subTest(status=status), self.assertRaises(AUDIT.AuditError):
                AUDIT.admit_checkpoint(pending, {'status': status}, origin['headCommit'], origin)
            current = {**origin, 'mode': 'current-upload'}
            del current['artifactBytes']
            self.assertEqual(AUDIT.admit_checkpoint(
                pending, {'status': status}, origin['headCommit'], current), status)

    def test_checkpoint_origin_cannot_be_rebound_to_another_source_or_run(self):
        origin = self.historical_origin()
        checkpoint = {key: origin[key] for key in
                      ('schemaVersion', 'runId', 'runAttempt', 'branch', 'sourceCommit', 'headCommit')}
        checkpoint['status'] = 'completed'
        for field, changed in (('schemaVersion', 2), ('runId', 457), ('runAttempt', 2),
                               ('sourceCommit', '3' * 40), ('headCommit', '4' * 40),
                               ('branch', 'refs/heads/conductor/production-completion-other'),
                               ('runId', 456.0), ('runAttempt', True), ('runAttempt', 1.0)):
            with self.subTest(field=field), self.assertRaises(AUDIT.AuditError):
                AUDIT.admit_checkpoint({**checkpoint, field: changed},
                                       {'status': 'completed'}, origin['headCommit'], origin)
        with self.assertRaises(AUDIT.AuditError):
            AUDIT.admit_checkpoint(checkpoint, {'status': 'completed'}, '5' * 40, origin)
        with self.assertRaises(AUDIT.AuditError):
            AUDIT.admit_checkpoint(checkpoint, {'status': 'awaiting_provider'}, origin['headCommit'], origin)


if __name__ == '__main__':
    unittest.main()
