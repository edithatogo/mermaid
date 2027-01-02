#!/usr/bin/env python3
"""Read-only audit of an already uploaded Conductor runtime artifact.

This is a new auditor based on retained native audit records, not recovered
historical auditor code. It never runs a provider, scanner, renderer or gate.
Originating workflow gates and the independent receiving audit retain authority.
"""
from __future__ import annotations

import argparse
import base64
from collections import Counter
from datetime import datetime
import hashlib
import http.client
import importlib.util
import json
import math
import os
from pathlib import Path, PurePosixPath
import re
import stat
import subprocess
import sys
import time
from urllib.parse import urlsplit
import zipfile

MAX_ARCHIVE = 512 * 1024 * 1024
MAX_MEMBER = 128 * 1024 * 1024
MAX_TOTAL = 1024 * 1024 * 1024
MAX_MEMBERS = 20000
LOOKS = ('classic', 'handDrawn')
THEMES = ('default', 'dark', 'forest', 'neutral')
SEED = 20261118
MANIFEST = 'packages/mermaid/src/diagrams/usecase/validation/manifest.json'
DOCUMENTS = 'packages/mermaid/src/docs/syntax/usecase.md'
DOCUMENT_INVENTORY = 'packages/mermaid/src/diagrams/usecase/validation/documentation-examples.json'
ARCHIVED_TRACK = 'conductor/tracks/archive/diagram_usecase_20270102_78011916'
EXPECTED_TASKS = [f'T{track:02d}-{number:02d}' for track, count in
                  ((1, 8), (2, 12), (3, 10), (4, 9)) for number in range(1, count + 1)]
GATES = ('lint-diagram-ast', 'verify-grammar', 'fuzz-grammar',
         'verify-db-isolation', 'verify-svg-geometry', 'verify-quality-matrix')
REPORTED = ('diagram-ast', 'grammar', 'fuzz', 'isolation', 'svg-geometry', 'quality-matrix')


class AuditError(ValueError):
    pass


def require(condition, message):
    if not condition:
        raise AuditError(message)


def sha256(raw):
    return hashlib.sha256(raw).hexdigest()


def identity(raw):
    return {'bytes': len(raw), 'sha256': sha256(raw)}


def unique_object(pairs):
    value = {}
    for name, item in pairs:
        require(name not in value, 'Duplicate JSON key')
        value[name] = item
    return value


def reject_constant(_value):
    raise AuditError('Non-finite JSON value')


def finite_float(value):
    number = float(value)
    require(math.isfinite(number), 'Non-finite JSON numeric value')
    return number


def parse_json(raw):
    return json.loads(raw.decode('utf8') if isinstance(raw, bytes) else raw,
                      object_pairs_hook=unique_object, parse_constant=reject_constant,
                      parse_float=finite_float)


def safe_member(name):
    require(isinstance(name, str) and name and len(name) <= 4096,
            'Missing or excessive artifact path')
    path = PurePosixPath(name)
    require(not path.is_absolute() and str(path) == name and name != '.'
            and '..' not in path.parts and '\\' not in name and ':' not in name
            and all(ord(char) >= 32 and ord(char) != 127 for char in name),
            'Noncanonical artifact path')
    return name


def runtime_member(name):
    safe_member(name)
    prefix = 'conductor/.runtime/'
    require(name.startswith(prefix), 'Capture escaped the exact runtime namespace')
    return 'runtime/' + safe_member(name[len(prefix):])


class Archive:
    """Read and hash every original member; never extract archive contents."""
    def __init__(self, filename):
        require(filename.is_file() and not filename.is_symlink()
                and 0 < filename.stat().st_size <= MAX_ARCHIVE, 'Invalid archive file')
        self.archive = zipfile.ZipFile(filename)
        self.members = {}
        self.index = []
        try:
            infos = self.archive.infolist()
            require(0 < len(infos) <= MAX_MEMBERS, 'Invalid archive member count')
            self.member_count = len(infos)
            require(sum(info.file_size for info in infos) <= MAX_TOTAL,
                    'Archive exceeds the declared audit byte bound')
            names = set()
            for info in infos:
                name = info.filename[:-1] if info.is_dir() else info.filename
                safe_member(name)
                require(info.orig_filename == info.filename and name not in names,
                        'Duplicate or truncated archive path')
                names.add(name)
                mode = stat.S_IFMT(info.external_attr >> 16)
                require(not info.flag_bits & 1, 'Encrypted evidence is not admitted')
                if info.is_dir():
                    require(mode in (0, stat.S_IFDIR) and info.file_size == 0,
                            'Nonregular archive directory')
                    raw = self.archive.read(info)
                    require(raw == b'', 'Nonempty archive directory')
                    self.index.append({'path': name + '/', 'directory': True,
                                       **identity(raw), 'crc32': info.CRC})
                    continue
                require(mode in (0, stat.S_IFREG) and 0 <= info.file_size <= MAX_MEMBER,
                        'Nonregular or excessive archive member')
                self.members[name] = info
                raw = self.archive.read(info)
                require(len(raw) == info.file_size, 'Archive member size mismatch')
                self.index.append({'path': name, **identity(raw), 'crc32': info.CRC})
            self.index.sort(key=lambda item: item['path'])
            files = set(self.members)
            require(all(not any(str(parent) in files for parent in PurePosixPath(name).parents)
                        for name in names), 'Artifact file/directory collision')
        except BaseException:
            self.archive.close()
            raise

    def __enter__(self):
        return self

    def __exit__(self, *_arguments):
        self.archive.close()

    def read(self, name):
        safe_member(name)
        require(name in self.members, 'Missing artifact member: ' + name)
        return self.archive.read(self.members[name])

    def json(self, name):
        return parse_json(self.read(name))

    def bind(self, name, record):
        require(isinstance(record, dict) and type(record.get('bytes')) is int
                and record['bytes'] >= 0 and isinstance(record.get('sha256'), str)
                and re.fullmatch(r'[0-9a-f]{64}', record['sha256']) is not None,
                'Invalid captured file record')
        actual = identity(self.read(name))
        require(actual == {'bytes': record['bytes'], 'sha256': record['sha256']},
                'Captured bytes differ: ' + name)
        return actual


def regular_bytes(filename):
    require(filename.resolve(strict=True) == filename and filename.is_file(),
            'Local evidence must be a physical regular file')
    require(filename.stat().st_size <= MAX_MEMBER, 'Local evidence exceeds audit byte bound')
    return filename.read_bytes()


def git(root, *arguments):
    return subprocess.run(['git', '--no-pager', '--no-replace-objects', *arguments],
                          cwd=root, check=True, capture_output=True, timeout=30).stdout


def tracked_bytes(root, name):
    safe_member(name)
    raw = regular_bytes(root / name)
    require(raw == git(root, 'cat-file', 'blob', 'HEAD:' + name),
            'Tracked source differs from current commit: ' + name)
    return raw


def timestamp(value):
    require(isinstance(value, str), 'Missing native timestamp')
    parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
    require(parsed.tzinfo is not None, 'Unqualified timestamp timezone')
    return parsed


def passed_gate(report, name):
    require(isinstance(report, dict) and type(report.get('schemaVersion')) is int
            and report['schemaVersion'] == 1 and report.get('gate') == name
            and report.get('status') == 'pass' and report.get('diagnostics') == []
            and isinstance(report.get('measurements'), dict), 'Incomplete gate: ' + name)
    require(timestamp(report['startedAt']) <= timestamp(report['finishedAt']),
            'Reversed native gate timestamps')
    return report['measurements']


def ordered_cells(report, fixtures):
    measurements = report['measurements']
    cells = measurements.get('cells')
    expected = [(fixture, look, theme) for look in LOOKS for theme in THEMES for fixture in fixtures]
    require(len(fixtures) == 7 and len(set(fixtures)) == 7 and isinstance(cells, list)
            and len(cells) == 56 and measurements.get('expectedCells') == 56
            and measurements.get('matrixConcurrencyLimit') == 2
            and measurements.get('handDrawnSeed') == SEED, 'Incomplete matrix coverage')
    actual = [(cell.get('fixture'), cell.get('look'), cell.get('theme')) for cell in cells]
    require(actual == expected, 'Matrix cells differ from original specification order')
    require(all(cell.get('handDrawnSeed') == SEED and cell.get('violations') == 0
                and not cell.get('failed', False) for cell in cells),
            'A matrix cell failed or used a different seed')
    return cells


def canonical_sources(markdown, inventory):
    fence = chr(96) * 3
    pattern = r'^' + fence + r'mermaid-example[^\n]*\r?\n([\s\S]*?)\r?\n' + fence + r'$'
    sources = re.findall(pattern, markdown, re.M)
    snippets = inventory.get('snippets')
    require(len(sources) == inventory.get('expectedCount') == 24
            and isinstance(snippets, list) and len(snippets) == 24,
            'Canonical documentation coverage is incomplete')
    require(all(item.get('index') == index and item.get('sha256') == sha256(source.encode())
                for index, (source, item) in enumerate(zip(sources, snippets))),
            'Canonical documentation source changed')
    return sources


def closure(snapshot, *, eager):
    seen, pending = set(), [snapshot['entry']]
    while pending:
        name = pending.pop()
        if name in seen:
            continue
        require(name in snapshot['outputs'], 'Missing captured bundle graph node')
        seen.add(name)
        for dependency in snapshot['outputs'][name]['imports']:
            require(dependency.get('kind') in ('static', 'dynamic')
                    and isinstance(dependency.get('path'), str)
                    and type(dependency.get('external', False)) is bool,
                    'Invalid captured bundle import')
            if not dependency.get('external', False) and (not eager or dependency['kind'] == 'static'):
                pending.append(dependency['path'])
    return seen


def sample_counts(sample, fixture):
    require(isinstance(sample, dict) and sample.get('unsupported') == []
            and all(isinstance(sample.get(key), list) for key in ('nodes', 'labels', 'edges')),
            'Missing or unsupported native geometry sample')
    labels = [item['text'] for item in sample['labels']]
    require(all(isinstance(text, str) for text in labels), 'Invalid sampled label')
    for key, minimum in (('nodes', 'minNodes'), ('labels', 'minLabels'), ('edges', 'minEdges')):
        require(len(sample[key]) >= fixture.get(minimum, 0 if key == 'edges' else 1),
                'Sample does not meet its original fixture minimum')
    require(Counter(labels) == Counter(fixture['expectedLabels']),
            'Sample changed exact expected label values or duplicate counts')
    return {'nodes': len(sample['nodes']), 'labels': len(labels),
            'edges': len(sample['edges']), 'labelTexts': labels}


def svg_framing(raw):
    require(bool(re.match(rb'\s*<svg(?:\s|>)', raw))
            and raw.rstrip().endswith(b'</svg>'), 'Missing native SVG framing')


def capture_check(archive, capture, fixture, look, theme, prefix, seen):
    require(isinstance(capture, dict) and capture.get('manifestPath') == prefix + '.capture.json'
            and capture.get('input') == {'fixture': fixture['id'], 'source': fixture['source'],
                                        'look': look, 'theme': theme, 'handDrawnSeed': SEED},
            'Current browser capture input or location differs')
    name = runtime_member(capture['manifestPath'])
    require(name not in seen, 'A current capture was reused by another cell')
    seen.add(name)
    require(archive.json(name) == capture, 'Capture manifest differs from report binding')
    require(capture.get('svg', {}).get('path') == prefix + '.svg'
            and capture.get('sample', {}).get('path') == prefix + '.sample.json',
            'Capture files escaped their unique cell prefix')
    svg = archive.bind(runtime_member(capture['svg']['path']), capture['svg'])
    sample_record = archive.bind(runtime_member(capture['sample']['path']), capture['sample'])
    svg_framing(archive.read(runtime_member(capture['svg']['path'])))
    sample = archive.json(runtime_member(capture['sample']['path']))
    counts = sample_counts(sample, fixture)
    return sample, counts, {'manifest': capture['manifestPath'], 'fixture': fixture['id'],
                           'look': look, 'theme': theme, 'seed': SEED,
                           'svg': {'path': capture['svg']['path'], **svg},
                           'sample': {'path': capture['sample']['path'], **sample_record}}


def browser_report(archive, report, gate_name, fixtures, seen, directories, captures):
    measurements = passed_gate(report, gate_name)
    kind = 'quality' if gate_name in ('quality-matrix', 'verify-quality-matrix') else 'geometry'
    directory = measurements.get('browserEvidenceDirectory')
    require(isinstance(directory, str) and re.fullmatch(
        r'conductor/\.runtime/browser-evidence/' + kind
        + r'-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}', directory) is not None,
        'Invalid browser invocation directory')
    require(directory not in directories, 'A browser invocation was reused')
    directories.add(directory)
    require(measurements.get('handDrawnSeed') == SEED
            and isinstance(measurements.get('browserVersion'), str)
            and measurements['browserVersion'], 'Missing native browser/seed identity')
    if kind == 'geometry':
        rows = measurements.get('fixtures')
        require(isinstance(rows, list) and [row.get('fixture') for row in rows]
                == [fixture['id'] for fixture in fixtures], 'Incomplete geometry fixture order')
        specifications = [(row, fixture, 'classic', 'default', str(index))
                          for index, (row, fixture) in enumerate(zip(rows, fixtures))]
    else:
        rows = ordered_cells(report, [fixture['id'] for fixture in fixtures])
        by_id = {fixture['id']: (index, fixture) for index, fixture in enumerate(fixtures)}
        specifications = []
        for row in rows:
            index, fixture = by_id[row['fixture']]
            specifications.append((row, fixture, row['look'], row['theme'],
                                   f"{row['look']}-{row['theme']}-{index}"))
    for row, fixture, look, theme, suffix in specifications:
        require(row.get('handDrawnSeed') == SEED, 'Geometry fixture seed differs')
        sample, counts, checked = capture_check(
            archive, row.get('capture'), fixture, look, theme, directory + '/' + suffix, seen)
        require(row.get('nodes') == counts['nodes']
                and row.get('labelTexts') == counts['labelTexts'],
                'Recorded node/label observations differ from captured sample')
        if kind == 'geometry':
            require(row.get('labels') == counts['labels'] and row.get('edges') == counts['edges'],
                    'Recorded geometry counts differ from captured sample')
        else:
            require(row.get('labels') == sum(bool(text.strip()) for text in counts['labelTexts'])
                    and row.get('labelContainers') == len(sample.get('labelContainers', []))
                    and isinstance(row.get('axeIncomplete'), list)
                    and set(row['axeIncomplete']).issubset({'color-contrast'})
                    and type(row.get('minimumContrast')) in (int, float)
                    and math.isfinite(row['minimumContrast']) and row['minimumContrast'] > 0,
                    'Incomplete contrast/accessibility observations')
        captures.append(checked)
    return measurements


def bundle_checks(root, archive, manifest, report):
    tracked_bytes(root, 'scripts/conductor-task.py')
    specification = importlib.util.spec_from_file_location(
        'artifact_source_binding', root / 'scripts/conductor-task.py')
    require(specification is not None and specification.loader is not None,
            'Existing bundle/source verifier is unavailable')
    contracts = importlib.util.module_from_spec(specification)
    specification.loader.exec_module(contracts)
    stages, outputs_checked = {}, []
    for stage in ('baseline', 'candidate'):
        filename = manifest['bundle'][stage]
        snapshot_bytes = archive.read(runtime_member(filename))
        snapshot = parse_json(snapshot_bytes)
        build, outputs, entry = snapshot.get('build'), snapshot.get('outputs'), snapshot.get('entry')
        require(snapshot.get('schemaVersion') == 1 and isinstance(build, dict)
                and build.get('tool') == 'esbuild' and isinstance(build.get('version'), str)
                and build['version'] and contracts.sha256_string(build.get('optionsHash'))
                and isinstance(build.get('sourceRevision'), str)
                and isinstance(outputs, dict) and outputs and entry in outputs,
                'Incomplete captured bundle snapshot')
        folder = str(PurePosixPath(filename).parent)
        metadata = archive.json(runtime_member(folder + '/metafile.json'))
        source_bytes = archive.read(runtime_member(folder + '/source-inputs.json'))
        source = parse_json(source_bytes)
        require(isinstance(metadata.get('inputs'), dict)
                and isinstance(metadata.get('outputs'), dict)
                and set(metadata['outputs']) == set(outputs), 'Incomplete captured metafile')
        for name, output in outputs.items():
            record = archive.bind(runtime_member(name), output)
            require(isinstance(output.get('modules'), list)
                    and all(contracts.relpath(module) for module in output['modules'])
                    and len(set(output['modules'])) == len(output['modules'])
                    and isinstance(output.get('imports'), list), 'Invalid bundle output graph')
            for dependency in output['imports']:
                require(isinstance(dependency, dict) and dependency.get('kind') in ('static', 'dynamic')
                        and isinstance(dependency.get('path'), str) and dependency['path']
                        and type(dependency.get('external', False)) is bool
                        and (dependency.get('external', False) or dependency['path'] in outputs),
                        'Unbound captured bundle dependency')
            meta = metadata['outputs'][name]
            require(isinstance(meta.get('inputs'), dict) and isinstance(meta.get('imports'), list)
                    and meta.get('bytes') == output['bytes']
                    and sorted(meta['inputs']) == sorted(output['modules'])
                    and set(meta['inputs']).issubset(metadata['inputs']),
                    'Captured metafile output differs')
            imports = [{'path': item['path'],
                        'kind': 'dynamic' if item['kind'] == 'dynamic-import' else 'static',
                        **({'external': True} if item.get('external') else {})}
                       for item in meta['imports']]
            require(imports == output['imports'], 'Captured metafile import graph differs')
            outputs_checked.append({'stage': stage, 'path': name, **record})
        sources = contracts.bind_source_inputs(
            root, folder + '/source-inputs.json', source, snapshot, metadata,
            current=stage == 'candidate')
        require(all(contracts.bundle_bytes(root, name) is not None for name in sources),
                'A current captured source input is unavailable')
        physical = set()
        virtual = 0
        for name, record in source['inputs'].items():
            if record.get('virtual') is True:
                virtual += 1
            elif name.startswith('build-helper:'):
                physical.add(name.removeprefix('build-helper:'))
            else:
                physical.add(contracts.source_path(name.split('?', 1)[0]))
        stages[stage] = {'snapshot': snapshot, 'sha256': sha256(snapshot_bytes),
                         'filename': filename, 'sourceInputs': source,
                         'sourceInputFile': {'path': folder + '/source-inputs.json', **identity(source_bytes)},
                         'sourceInputCounts': {'totalRecords': len(source['inputs']), 'virtualRecords': virtual,
                                               'uniquePhysicalRecords': len(physical),
                                               'currentBoundPhysicalRecords': len(sources)}}
    baseline, candidate = (stages[stage]['snapshot'] for stage in ('baseline', 'candidate'))
    require(all(baseline['build'][key] == candidate['build'][key]
                for key in ('tool', 'version', 'optionsHash')), 'Bundle builds are incomparable')
    before, after = closure(baseline, eager=True), closure(candidate, eager=True)
    reachable = closure(candidate, eager=False)
    previous = sum(baseline['outputs'][name]['bytes'] for name in before)
    current = sum(candidate['outputs'][name]['bytes'] for name in after)
    config = manifest['bundle']
    require(config.get('maxAddedBytes') == 500 and current - previous < 500,
            'Original strict eager bundle budget failed')
    diagrams = [name for name, item in candidate['outputs'].items()
                if config['diagramModule'] in item['modules']]
    detectors = [name for name, item in candidate['outputs'].items()
                 if config['detectorModule'] in item['modules']]
    require(diagrams and not set(diagrams) & after and set(diagrams).issubset(reachable)
            and set(detectors) & after, 'Lazy diagram/eager detector graph differs')
    require(not any(dependency.get('external', False) and dependency['kind'] == 'static'
                    for name in after for dependency in candidate['outputs'][name]['imports']),
            'Eager external dependency escaped measurement')
    measurement = {'baseline': baseline['build'], 'candidate': candidate['build'],
                   'previousBytes': previous, 'currentBytes': current,
                   'addedBytes': current - previous, 'strictBudgetBytes': 500,
                   'diagramChunks': diagrams, 'detectorChunks': detectors,
                   'method': 'Raw minified artifact bytes across transitive static entry closure; SHA-256 validated.'}
    report['bundleOutputs'] = outputs_checked
    report['bundleSnapshots'] = [
        {'stage': stage, 'snapshot': item['filename'], 'snapshotSha256': item['sha256'],
         'outputsVerified': len(item['snapshot']['outputs']), 'build': item['snapshot']['build'],
         'sourceManifestSha256': item['sourceInputs']['sourceManifestSha256'],
         'sourceInputFile': item['sourceInputFile'], 'sourceInputCounts': item['sourceInputCounts']}
        for stage, item in stages.items()]
    report['bundleMeasurement'] = measurement
    return stages, measurement


def caption_checks(root, archive, manifest, stages, report, lower, upper):
    document_bytes = tracked_bytes(root, DOCUMENTS)
    inventory = parse_json(tracked_bytes(root, DOCUMENT_INVENTORY))
    sources = canonical_sources(document_bytes.decode('utf8'), inventory)
    candidate = stages['candidate']
    snapshot = candidate['snapshot']
    require(manifest['browser']['module'] == snapshot['entry'],
            'Caption module differs from candidate entry')
    entry_bytes = archive.read(runtime_member(snapshot['entry']))
    binding = {'module': snapshot['entry'], 'moduleSha256': sha256(entry_bytes),
               'candidateSnapshot': candidate['filename'],
               'candidateSnapshotSha256': candidate['sha256'],
               'sourceRevision': snapshot['build']['sourceRevision']}
    fixtures = manifest['browser']['fixtures']
    basic = next(item for item in fixtures if item['id'] == '01-basic-use-cases')
    fixture = {**basic, 'id': basic['id'] + '-TB',
               'source': basic['source'].replace('direction LR', 'direction TB', 1)}
    summaries, documentation = [], []
    manifest_sha = sha256(tracked_bytes(root, MANIFEST))
    for look in LOOKS:
        for theme in THEMES:
            folder = f'runtime/usecase-caption-clearance/{look}-{theme}'
            filename = folder + '/summary.json'
            raw = archive.read(filename)
            data = parse_json(raw)
            require(data.get('schemaVersion') == 1
                    and data.get('gate') == 'usecase-actor-caption-clearance'
                    and data.get('look') == look and data.get('theme') == theme
                    and data.get('fixture') == fixture['id'] and data.get('passed') is True
                    and data.get('manifest') == MANIFEST and data.get('manifestSha256') == manifest_sha
                    and data.get('sourceSha256') == sha256(fixture['source'].encode())
                    and data.get('binding') == binding,
                    'Caption source/module/report binding differs')
            require(all(data.get(key) == [] for key in
                        ('geometry', 'externalLabelCrossings', 'errors', 'dialogs',
                         'blockedRequests', 'cleanupErrors'))
                    and data.get('contrast', {}).get('diagnostics') == []
                    and 'error' not in data and 'summaryWriteError' not in data,
                    'Caption report contains a failure or incomplete cleanup')
            require(isinstance(data.get('browserVersion'), str) and data['browserVersion'],
                    'Missing caption native browser identity')
            require(lower <= timestamp(data['completedAt']) < upper,
                    'Caption report is outside the current task interval')
            require(data.get('sampling', {}).get('maximumStepCssPx') == 0.25
                    and data.get('sampling', {}).get('minimumClearanceCssPx') == 2,
                    'Caption clearance thresholds changed')
            sample_counts(data['sample'], fixture)
            doc = data.get('documentation', {})
            require(doc.get('filename') == DOCUMENTS and doc.get('sha256') == sha256(document_bytes)
                    and doc.get('expected') == doc.get('rendered') == 24
                    and isinstance(doc.get('cases'), list) and len(doc['cases']) == 24,
                    'Incomplete canonical documentation render set')
            for index, (source, case) in enumerate(zip(sources, doc['cases'])):
                name = f'usecase-doc-example-{index}'
                require(case.get('id') == name and case.get('passed') is True
                        and case.get('sourceSha256') == sha256(source.encode())
                        and all(case.get(key) == [] for key in ('errors', 'dialogs', 'blockedRequests'))
                        and 'error' not in case, 'Documentation render failed or changed order')
                source_file, svg_file = (folder + '/documentation/' + name + suffix
                                         for suffix in ('.mmd', '.svg'))
                require(archive.read(source_file) == source.encode(),
                        'Retained documentation source bytes differ')
                markup = archive.read(svg_file)
                svg_framing(markup)
                require(sha256(markup) == case.get('svgSha256'),
                        'Retained documentation SVG hash differs')
                documentation.append({'look': look, 'theme': theme, 'id': name,
                                      'source': {'path': source_file, **identity(source.encode())},
                                      'svg': {'path': svg_file, **identity(markup)}})
            dedicated = {}
            for suffix in ('svg', 'png'):
                name = folder + '/' + fixture['id'] + '.' + suffix
                content = archive.read(name)
                if suffix == 'svg':
                    svg_framing(content)
                else:
                    require(content.startswith(b'\x89PNG\r\n\x1a\n')
                            and content.endswith(b'\x00\x00\x00\x00IEND\xaeB\x60\x82'),
                            'Missing dedicated PNG framing')
                dedicated[suffix] = {'path': name, **identity(content)}
            summaries.append({'look': look, 'theme': theme, 'path': filename, **identity(raw),
                              'completedAt': data['completedAt'], 'documentationRenders': len(sources),
                              'dedicatedGeometryFixtures': 1, 'dedicatedArtifacts': dedicated,
                              'dedicatedArtifactScope': 'Retained bytes/framing only; no expected pixel/hash comparison exists in the summary.',
                              'binding': binding})
    expected_cells = len(LOOKS) * len(THEMES)
    require(len(documentation) == len(sources) * expected_cells
            and len(summaries) == expected_cells, 'Incomplete caption/docs audit')
    report['captionEvidence'] = summaries
    report['documentationEvidence'] = documentation
    report['documentationRendersVerified'] = len(documentation)
    report['dedicatedCaptionGeometryFixtures'] = len(summaries)


def task_records(root, archive, report):
    tracked_bytes(root, 'scripts/conductor-task.py')
    specification = importlib.util.spec_from_file_location(
        'artifact_task_contracts', root / 'scripts/conductor-task.py')
    require(specification is not None and specification.loader is not None, 'Task verifier unavailable')
    contracts = importlib.util.module_from_spec(specification)
    specification.loader.exec_module(contracts)
    catalogue = parse_json(tracked_bytes(root, 'conductor/task-catalog.json'))
    tasks = {task['id']: task for task in contracts.validate(catalogue)}
    receipts, bindings, guarded, filtered = {}, [], [], []
    for task_id in EXPECTED_TASKS:
        name = f'runtime/task-receipts/{task_id}.json'
        raw = archive.read(name)
        data = parse_json(raw)
        task = tasks[task_id]
        require(data.get('taskId') == task_id and data.get('status') == 'pass'
                and data.get('taskDigest') == contracts.task_digest(task)
                and data.get('diagnostics') == [], 'Task receipt is not a current passing contract')
        first = data.get('testFirstRun')
        commands = data.get('commands')
        require(isinstance(first, dict) and first.get('argv') == task['testFirst']
                and first.get('exitCode') == 0 and isinstance(commands, list)
                and len(commands) == len(task['verify']), 'Incomplete task command receipt')
        for is_first, command, argv in [(True, first, task['testFirst'])] + [
                (False, command, argv) for command, argv in zip(commands, task['verify'])]:
            require(command.get('argv') == argv and command.get('exitCode') == 0,
                    'Task command or exit differs from the declared contract')
            if contracts.requires_tests(task, argv, first=is_first):
                require(contracts.complete_test_run(command), 'Required test run is incomplete')
                guarded.append({'taskId': task_id, 'first': is_first, 'argv': argv})
            else:
                output = re.sub(r'\x1b\[[0-9;:]*m', '',
                                command.get('stdout', '') + '\n' + command.get('stderr', ''))
                skips = [int(value) for value in re.findall(r'\b([1-9][0-9]*)\s+skipped\b', output)]
                if skips:
                    filtered.append({'taskId': task_id, 'first': is_first, 'argv': argv,
                                     'reportedSkippedCounts': skips})
        receipts[task_id] = data
        bindings.append({'path': name, **identity(raw)})
    times = [timestamp(receipts[name]['at']) for name in EXPECTED_TASKS]
    require(times == sorted(times), 'Current task receipt timestamps are out of order')
    report['taskReceiptBindings'] = bindings
    report['guardedTestCommandsVerified'] = len(guarded)
    report['guardedTestCommands'] = guarded
    report['commandsWithPermittedFilteredSkips'] = filtered
    report['taskAuditScope'] = 'Contract/command/test-count binding only; the independent receiving review retains full source/dependency admission.'
    return receipts


def grammar_measurements(report, gate_name, seed=None):
    measurements = passed_gate(report, gate_name)
    if gate_name in ('fuzz', 'fuzz-grammar'):
        mutations = measurements.get('mutations', {})
        require(measurements.get('requiredCasesPerFamily') == 1000
                and measurements.get('validCases') == 1000
                and type(mutations.get('accepted')) is int
                and type(mutations.get('rejected')) is int
                and mutations['accepted'] >= 0 and mutations['rejected'] >= 0
                and mutations['accepted'] + mutations['rejected'] == 1000
                and measurements.get('maxParseMsExclusive') == 15
                and type(measurements.get('latencyMs', {}).get('maximum')) in (int, float)
                and 0 <= measurements['latencyMs']['maximum'] < 15
                and measurements.get('seed') == seed, 'Original fuzz/parse constraints failed')
    return measurements


def checkpoint_bundle(archive, checkout, head):
    if checkout == head:
        return None
    raw = archive.read('source-checkpoint.bundle')
    header, separator, payload = raw.partition(b'\n\n')
    require(raw.startswith((b'# v2 git bundle\n', b'# v3 git bundle\n'))
            and separator and payload.startswith(b'PACK')
            and len(header) <= 65536
            and re.search(rb'^' + head.encode('ascii') + rb' HEAD$', header, re.M) is not None,
            'Advanced native source lacks its original checkpoint bundle')
    return {'path': 'source-checkpoint.bundle', **identity(raw),
            'scope': 'Original bundle bytes and HEAD header; no pack objects are extracted or executed.'}


def validate_origin(value):
    require(isinstance(value, dict), 'Audit origin must be an explicit object')
    mode = value.get('mode')
    require(mode in ('current-upload', 'completed-history'), 'Unknown audit origin mode')
    required = {'schemaVersion', 'mode', 'repository', 'runId', 'runAttempt', 'branch',
                'sourceCommit', 'headCommit', 'artifactId', 'artifactSha256'}
    if mode == 'completed-history':
        required.add('artifactBytes')
    require(set(value) == required and type(value.get('schemaVersion')) is int
            and value['schemaVersion'] == 1 and value.get('repository') == 'edithatogo/mermaid',
            'Incomplete or excessive audit origin fields')
    require(all(type(value[key]) is int and value[key] > 0
                for key in ('runId', 'runAttempt', 'artifactId')), 'Invalid origin run/artifact identity')
    require(all(isinstance(value[key], str) and re.fullmatch(r'[0-9a-f]{40}', value[key])
                for key in ('sourceCommit', 'headCommit')), 'Invalid origin source commit')
    require(isinstance(value['artifactSha256'], str)
            and re.fullmatch(r'[0-9a-f]{64}', value['artifactSha256']) is not None,
            'Invalid origin artifact digest')
    require(isinstance(value['branch'], str) and re.fullmatch(
        r'refs/heads/conductor/production-completion-[a-zA-Z0-9_-]+', value['branch']) is not None,
        'Unexpected origin synthesis branch')
    if mode == 'completed-history':
        require(type(value['artifactBytes']) is int and 0 < value['artifactBytes'] <= MAX_ARCHIVE,
                'Invalid historical original byte count')
    return dict(value)


def admit_checkpoint(checkpoint, outcome, head, origin):
    origin = validate_origin(origin)
    require(isinstance(checkpoint, dict) and isinstance(outcome, dict)
            and type(checkpoint.get('schemaVersion')) is int and checkpoint['schemaVersion'] == 1
            and all(type(checkpoint.get(key)) is int for key in ('runId', 'runAttempt'))
            and all(checkpoint.get(key) == origin[key] for key in
                    ('runId', 'runAttempt', 'branch', 'sourceCommit', 'headCommit'))
            and checkpoint.get('headCommit') == head
            and checkpoint.get('status') == outcome.get('status'),
            'Checkpoint differs from its explicit origin/source')
    status = outcome.get('status')
    require(status in ('completed', 'awaiting_provider', 'blocked'), 'Unknown controller outcome')
    if origin['mode'] == 'completed-history':
        require(status == 'completed', 'Historical preflight requires completed original acceptance')
    return status


def complete_audit(root, archive, report, run, origin):
    checkpoint = archive.json('checkpoint.json')
    outcome = archive.json('outcome.json')
    head = git(root, 'rev-parse', 'HEAD').decode().strip()
    status = admit_checkpoint(checkpoint, outcome, head, origin)
    report['sourceCommit'] = head
    report['checkoutCommit'] = origin['sourceCommit']
    git(root, 'merge-base', '--is-ancestor', origin['sourceCommit'], head)
    bundle = checkpoint_bundle(archive, origin['sourceCommit'], head)
    if bundle is not None:
        report['sourceCheckpointBundle'] = bundle
    if status != 'completed':
        report['status'] = 'checkpoint_not_completed'
        report['controllerStatus'] = outcome.get('status')
        report['productionAcceptanceClaimed'] = False
        return
    require(outcome.get('track') == ARCHIVED_TRACK, 'Unexpected archived production track')
    acceptance = archive.json('task-acceptance.json')
    require(acceptance.get('status') == 'pass' and acceptance.get('sourceCommit') == head
            and acceptance.get('taskCount') == acceptance.get('verifiedCount') == 39
            and acceptance.get('tasksVerified') == EXPECTED_TASKS
            and acceptance.get('unverifiedTasks') == [], 'Fresh all39 task acceptance is incomplete')
    require(archive.json('acceptance.json').get('status') == 'pass'
            and archive.json('acceptance-exit.json').get('exitCode') == 0,
            'Original production admission failed')
    current = archive.json('task-status.json')
    statuses = {task['id']: task for task in current['tasks']}
    require(all(statuses[task_id].get('verified') is True for task_id in EXPECTED_TASKS),
            'Current task status does not verify all39')
    receipts = task_records(root, archive, report)
    require(timestamp(receipts[EXPECTED_TASKS[0]]['at']) >= timestamp(run['run_started_at']),
            'Restored receipts were not freshly executed in this run')
    names = ['checkpoint.json', 'outcome.json', 'task-acceptance.json', 'task-status.json',
             'acceptance.json', 'acceptance-exit.json']
    replay_names = ['qualification-replay.json', 'qualification-build-exit.json']
    replay_present = [name in archive.members for name in replay_names]
    require(all(replay_present) or not any(replay_present), 'Incomplete qualification replay records')
    if all(replay_present):
        replay = archive.json(replay_names[0])
        build = archive.json(replay_names[1])
        require(replay.get('controllerInvoked') is False and replay.get('providerInvoked') is False
                and replay.get('track') == ARCHIVED_TRACK and build.get('exitCode') == 0
                and build.get('argv') == ['pnpm', 'build'], 'Incomplete completed-checkpoint replay')
        names.extend(replay_names)
    originals = [{'path': name, **identity(archive.read(name)), 'binding': 'original-native-zip'}
                 for name in names]
    originals.extend({**item, 'binding': 'original-native-zip'} for item in report['taskReceiptBindings'])
    archive_name = ARCHIVED_TRACK + '/metadata.json'
    originals.append({'path': archive_name, **identity(tracked_bytes(root, archive_name)),
                      'binding': 'current-immutable-git-source'})
    report['originalJsonBindings'] = originals
    report['originalJsonCount'] = len(originals)
    manifest = parse_json(tracked_bytes(root, MANIFEST))
    require(manifest.get('diagramId') == 'usecase' and manifest.get('schemaVersion') == 1
            and len(manifest['browser']['fixtures']) == 7, 'Current production manifest differs')
    fixtures = manifest['browser']['fixtures']
    report['manifest'] = {'path': MANIFEST, **identity(tracked_bytes(root, MANIFEST))}
    lower = timestamp(receipts['T03-10']['at'])
    upper = timestamp(receipts['T04-01']['at'])
    initial = parse_json(receipts['T03-10']['testFirstRun']['stdout'])
    standalone_geometry = archive.json('source-evidence/conductor/usecase-geometry.json')
    standalone_matrix = archive.json('source-evidence/conductor/usecase-quality.json')
    aggregate = archive.json('source-evidence/conductor/usecase-all-gates.json')
    require(aggregate.get('schemaVersion') == 1 and aggregate.get('status') == 'pass'
            and isinstance(aggregate.get('reports'), list)
            and [gate.get('gate') for gate in aggregate['reports']] == list(GATES),
            'Sequential all-gates report is incomplete')
    sequence = aggregate['reports']
    for index, (gate, name, reported) in enumerate(zip(sequence, GATES, REPORTED)):
        measurements = passed_gate(gate, name)
        require(measurements.get('reportedGate') == reported, 'Aggregate wrapper gate identity differs')
        if index:
            require(timestamp(sequence[index - 1]['finishedAt']) <= timestamp(gate['startedAt']),
                    'Original aggregate gates overlapped or changed order')
    span = (timestamp(sequence[-1]['finishedAt']) - timestamp(sequence[0]['startedAt'])).total_seconds()
    require(0 <= span < 240 and timestamp(sequence[0]['startedAt']) >= timestamp(receipts['T04-08']['at'])
            and timestamp(sequence[-1]['finishedAt']) < timestamp(receipts['T04-09']['at']),
            'Aggregate gates exceeded the current original command window')
    report['aggregateGateOrder'] = list(GATES)
    report['aggregateReportedSpanSeconds'] = span
    report['commandTimeoutSeconds'] = 240
    report['aggregateTimingScope'] = 'Recorded sequential six-gate span; original successful command also enforced its240-second process limit.'
    captures, seen, directories = [], set(), set()
    for data, name in ((initial, 'svg-geometry'), (standalone_geometry, 'svg-geometry'),
                       (standalone_matrix, 'quality-matrix')):
        require(lower <= timestamp(data['startedAt']) <= timestamp(data['finishedAt']) < upper,
                'Standalone browser report is outside its current task interval')
        browser_report(archive, data, name, fixtures, seen, directories, captures)
    browser_report(archive, sequence[4], 'verify-svg-geometry', fixtures, seen, directories, captures)
    browser_report(archive, sequence[5], 'verify-quality-matrix', fixtures, seen, directories, captures)
    expected_captures = len(fixtures) * (3 + 2 * len(LOOKS) * len(THEMES))
    require(len(captures) == len(seen) == expected_captures and len(directories) == 5,
            'Current capture coverage is incomplete')
    report['expectedCurrentCapturePairs'] = expected_captures
    report['currentCapturePairsVerified'] = len(captures)
    report['captureChecks'] = captures
    stages, measurement = bundle_checks(root, archive, manifest, report)
    matrices = []
    for task_id, data in (('T03-10', standalone_matrix), ('T04-08', sequence[5])):
        values = data['measurements']
        require(values.get('bundle') == measurement, 'Native matrix bundle measurement differs')
        security = values.get('security', {})
        require(security.get('categories') == {'html': True, 'javascriptUrl': True, 'prototype': True},
                'Native defensive-security categories are incomplete')
        outcomes = security.get('outcomes')
        require(isinstance(outcomes, list) and len(outcomes) == 2 * (len(manifest['browser']['securityInputs']) + 1),
                'Native defensive-security observations are incomplete')
        for level in ('strict', 'loose'):
            rows = [row for row in outcomes if row.get('securityLevel') == level and 'index' in row]
            require([row.get('index') for row in rows] == list(range(len(manifest['browser']['securityInputs'])))
                    and any(row.get('outcome') == 'rendered' for row in rows),
                    'No actual native renderer coverage for a security mode')
            configured = [row.get('configurationInjection') for row in outcomes
                          if row.get('securityLevel') == level and 'configurationInjection' in row]
            require(len(configured) == 1 and configured[0].get('polluted') is False
                    and configured[0].get('before') == configured[0].get('after'),
                    'Native configuration-isolation observation failed')
        cells = values['cells']
        matrices.append({'taskId': task_id, 'gate': data['gate'],
                         'startedAt': data['startedAt'], 'finishedAt': data['finishedAt'],
                         'elapsedSeconds': (timestamp(data['finishedAt']) - timestamp(data['startedAt'])).total_seconds(),
                         'cellCount': len(cells), 'expectedCells': values['expectedCells'],
                         'concurrencyLimit': values['matrixConcurrencyLimit'], 'seed': values['handDrawnSeed'],
                         'zeroViolations': all(cell['violations'] == 0 for cell in cells),
                         'minimumContrast': min(cell['minimumContrast'] for cell in cells),
                         'axeIncomplete': sorted({item for cell in cells for item in cell['axeIncomplete']}),
                         'browserVersion': values['browserVersion'], 'security': security})
    report['matrices'] = matrices
    adapter = manifest['grammar']['adapter']
    adapter_hash = sha256(tracked_bytes(root, adapter))
    for filename, gate_name in (('grammar-report', 'grammar'), ('fuzz-report', 'fuzz'),
                                ('isolation-report', 'isolation')):
        data = archive.json('source-evidence/conductor/usecase-' + filename + '.json')
        values = grammar_measurements(data, gate_name, 20270101 if gate_name == 'fuzz' else None)
        require(values.get('adapterPath') == adapter and values.get('adapterSha256') == adapter_hash,
                'Grammar report adapter binding differs')
        report[gate_name] = data
    grammar_measurements(sequence[2], 'fuzz-grammar', SEED)
    native = archive.json('source-evidence/conductor/usecase-native-examples.json')
    require(native.get('status') == 'pass' and native.get('runtimeExecuted') is False
            and native.get('manifest') == MANIFEST
            and native.get('manifestSha256') == report['manifest']['sha256'],
            'Native-example preservation report differs')
    report['nativeExamplePreservation'] = native
    caption_checks(root, archive, manifest, stages, report, lower, upper)
    required_reports = ['source-evidence/conductor/usecase-' + name + '.json'
                        for name in ('geometry', 'quality', 'all-gates', 'grammar-report',
                                     'fuzz-report', 'isolation-report', 'native-examples')]
    report['nativeReportBindings'] = [{'path': name, **identity(archive.read(name))}
                                     for name in required_reports]
    report['status'] = 'pass'
    report['limitations'] = [
        'This audits the bound uploaded runtime bytes and recorded observations, not the eventual workflow conclusion or receiving merge.',
        'Provider/controller phase gate records are separate from this fresh six-gate audit; no phase count or acceptance is inferred.',
        'Axe color-contrast may remain incomplete; the separate computed contrast observations are retained.',
        'Dedicated caption PNG/SVG hashes describe retained bytes; the source summaries have no expected pixel/hash reference.',
        'Finite declared fixtures and captured sources do not establish universal geometry, security or aesthetic correctness.',
        'The independent receiving audit retains full current-source, dependency and protected-receiving checks.',
    ]


def api_request(path, token, *, redirect=False):
    connection = http.client.HTTPSConnection('api.github.com', timeout=30)
    try:
        connection.request('GET', path, headers={
            'Authorization': 'Bearer ' + token,
            'Accept': 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'mermaid-conductor-runtime-audit',
        })
        response = connection.getresponse()
        if redirect:
            require(response.status == 302, 'Artifact API did not return its storage redirect')
            location = response.getheader('Location')
            require(isinstance(location, str), 'Artifact API storage location is missing')
            return location
        require(response.status == 200, 'Artifact/run API request failed')
        raw = response.read(1024 * 1024 + 1)
        require(0 < len(raw) <= 1024 * 1024, 'Artifact/run API metadata exceeded its bound')
        return raw
    except (OSError, http.client.HTTPException):
        raise AuditError('Artifact/run API transport failed') from None
    finally:
        connection.close()


def acquire_original(output, artifact_id, run_id, head, token, expected_digest):
    require(type(artifact_id) is int and artifact_id > 0 and type(run_id) is int and run_id > 0
            and re.fullmatch(r'[0-9a-f]{40}', head) is not None
            and re.fullmatch(r'[0-9a-f]{64}', expected_digest) is not None,
            'Invalid current upload identity')
    api = '/repos/edithatogo/mermaid/actions/artifacts/' + str(artifact_id)
    metadata_bytes = api_request(api, token)
    metadata = parse_json(metadata_bytes)
    origin = metadata.get('workflow_run', {})
    require(metadata.get('id') == artifact_id
            and metadata.get('name') == f'mermaid-conductor-synthesis-runtime-{run_id}'
            and metadata.get('expired') is False
            and type(metadata.get('size_in_bytes')) is int
            and 0 < metadata['size_in_bytes'] <= MAX_ARCHIVE
            and metadata.get('digest') == 'sha256:' + expected_digest
            and origin.get('id') == run_id and origin.get('head_sha') == head,
            'Uploaded artifact API identity differs')
    (output / 'artifact-api.original.json').write_bytes(metadata_bytes)
    run_bytes = api_request('/repos/edithatogo/mermaid/actions/runs/' + str(run_id), token)
    run = parse_json(run_bytes)
    require(run.get('id') == run_id and run.get('head_sha') == head,
            'Current workflow run identity differs')
    (output / 'workflow-run-api.original.json').write_bytes(run_bytes)
    location = api_request(api + '/zip', token, redirect=True)
    storage = urlsplit(location)
    require(storage.scheme == 'https' and storage.hostname and storage.port in (None, 443)
            and storage.username is None and storage.password is None and not storage.fragment,
            'Invalid HTTPS artifact storage location')
    # A new TLS connection and a new header dictionary carry no API credential.
    connection = http.client.HTTPSConnection(storage.hostname, timeout=30)
    filename = output / 'native-runtime.original.zip'
    count, checksum = 0, hashlib.sha256()
    deadline = time.monotonic() + 180
    try:
        path = storage.path + ('?' + storage.query if storage.query else '')
        connection.request('GET', path, headers={'Accept': 'application/zip'})
        response = connection.getresponse()
        require(response.status == 200, 'Artifact storage did not return original bytes')
        with filename.open('xb') as destination:
            while True:
                require(time.monotonic() < deadline, 'Artifact download deadline exceeded')
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                count += len(chunk)
                require(count <= metadata['size_in_bytes'], 'Artifact exceeded its API byte count')
                checksum.update(chunk)
                destination.write(chunk)
    except (OSError, http.client.HTTPException):
        raise AuditError('Artifact storage transport failed') from None
    finally:
        connection.close()
    require(count == metadata['size_in_bytes'] and checksum.hexdigest() == expected_digest,
            'Downloaded original differs from API size/digest')
    return metadata, run, filename


def write_result(output, filename, value, *, kind):
    raw = (json.dumps(value, sort_keys=True, indent=2, ensure_ascii=False,
                      allow_nan=False) + '\n').encode()
    with (output / filename).open('xb') as destination:
        destination.write(raw)
    parts = [raw[offset:offset + 24000] for offset in range(0, len(raw), 24000)]
    metadata = {'schemaVersion': 1, 'documentKind': kind, 'path': filename,
                **identity(raw), 'chunks': len(parts)}

    def emit(record):
        print('CONDUCTOR_ARTIFACT_AUDIT ' + json.dumps(
            record, separators=(',', ':')), flush=True)

    emit({**metadata, 'kind': 'file-start'})
    for index, part in enumerate(parts):
        emit({'schemaVersion': 1, 'kind': 'file-chunk', 'documentKind': kind,
              'path': filename, 'index': index, **identity(part),
              'base64': base64.b64encode(part).decode('ascii')})
    emit({**metadata, 'kind': 'file-end'})


def compare_uploaded_tree(archive, evidence):
    files = {}
    for filename in evidence.rglob('*'):
        require(not filename.is_symlink() and (filename.is_file() or filename.is_dir()),
                'Linked or nonregular original native evidence')
        if filename.is_file():
            relative = filename.relative_to(evidence).as_posix()
            files[relative] = filename
    require(set(files) == set(archive.members), 'Uploaded artifact omitted or added native evidence')
    for name, filename in files.items():
        require(archive.read(name) == regular_bytes(filename),
                'Uploaded original differs from retained runner bytes: ' + name)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, required=True)
    parser.add_argument('--evidence', type=Path, required=True)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--historical-origin', type=Path)
    arguments = parser.parse_args()
    root, evidence, output = (path.absolute() for path in
                              (arguments.root, arguments.evidence, arguments.output))
    auditor_root = Path(__file__).absolute().parents[1]
    require(root.resolve(strict=True) == root and root.is_dir()
            and auditor_root.resolve(strict=True) == auditor_root and auditor_root.is_dir()
            and evidence.resolve(strict=True) == evidence and evidence.is_dir()
            and output.parent.resolve(strict=True) == output.parent,
            'Audit requires physical source/evidence/output directories')
    require(all(not output.is_relative_to(source) and not source.is_relative_to(output)
                for source in (root, auditor_root, evidence)),
            'Audit output must be separate from original evidence and source')
    output.mkdir(mode=0o700, exist_ok=False)
    report = {'schemaVersion': 1, 'status': 'fail',
              'scope': 'Bound uploaded runtime byte/receipt audit; no acceptance gate is executed.',
              'auditorOperations': {'providerInvoked': False, 'scannerInvoked': False,
                                    'browserInvoked': False}}
    stage = 'admit_explicit_origin'
    try:
        require(os.environ.get('GITHUB_REPOSITORY') == 'edithatogo/mermaid',
                'Unexpected native repository')
        execution = {'runId': int(os.environ['GITHUB_RUN_ID']),
                     'runAttempt': int(os.environ['GITHUB_RUN_ATTEMPT']),
                     'checkoutCommit': os.environ['GITHUB_SHA'],
                     'branch': os.environ['GITHUB_REF'],
                     'observedHead': git(auditor_root, 'rev-parse', 'HEAD').decode().strip()}
        require(execution['runId'] > 0 and execution['runAttempt'] > 0
                and re.fullmatch(r'[0-9a-f]{40}', execution['checkoutCommit']) is not None,
                'Invalid current audit execution identity')
        git(auditor_root, 'merge-base', '--is-ancestor',
            execution['checkoutCommit'], execution['observedHead'])
        report['auditExecution'] = execution
        report['auditorSource'] = {
            'path': 'scripts/audit-conductor-runtime-artifact.py',
            'commit': execution['observedHead'],
            **identity(tracked_bytes(auditor_root, 'scripts/audit-conductor-runtime-artifact.py'))}
        observed_source = git(root, 'rev-parse', 'HEAD').decode().strip()
        if arguments.historical_origin is not None:
            origin = validate_origin(parse_json(regular_bytes(arguments.historical_origin.absolute())))
            require(origin['mode'] == 'completed-history' and root != auditor_root,
                    'Historical source must remain separate from the current auditor checkout')
            report['currentReceivingSourceAccepted'] = False
            report['scope'] = (
                'Historical original runtime byte/receipt audit. '
                'This current audit execution does not qualify receiving source or consume a provider attempt.')
        else:
            require(root == auditor_root, 'Current upload must use the current auditor/source checkout')
            origin = validate_origin({
                'schemaVersion': 1, 'mode': 'current-upload', 'repository': 'edithatogo/mermaid',
                'runId': execution['runId'], 'runAttempt': execution['runAttempt'],
                'branch': execution['branch'], 'sourceCommit': execution['checkoutCommit'],
                'headCommit': observed_source,
                'artifactId': int(os.environ['CONDUCTOR_ARTIFACT_ID']),
                'artifactSha256': os.environ['CONDUCTOR_ARTIFACT_DIGEST'],
            })
        require(observed_source == origin['headCommit'], 'Source root differs from its exact origin head')
        report.update({'origin': origin, 'runId': origin['runId'], 'runAttempt': origin['runAttempt'],
                       'checkoutCommit': origin['sourceCommit'], 'artifactId': origin['artifactId']})
        token = os.environ.get('GH_TOKEN')
        require(isinstance(token, str) and bool(token), 'Native actions credential is unavailable')
        stage = 'download_bound_original'
        metadata, run, filename = acquire_original(
            output, origin['artifactId'], origin['runId'], origin['sourceCommit'],
            token, origin['artifactSha256'])
        require(run.get('run_attempt') == origin['runAttempt']
                and 'refs/heads/' + str(run.get('head_branch')) == origin['branch'],
                'Workflow run attempt/branch differs from its origin')
        if origin['mode'] == 'completed-history':
            require(run.get('status') == 'completed' and run.get('conclusion') == 'success'
                    and metadata['size_in_bytes'] == origin['artifactBytes'],
                    'Historical native run/size is not the exact completed original')
        report['artifact'] = metadata
        report['workflowRunStatusObserved'] = run.get('status')
        report['originalZip'] = {'path': filename.name, **identity(filename.read_bytes())}
        stage = 'original_zip_members'
        with Archive(filename) as archive:
            compare_uploaded_tree(archive, evidence)
            report['archive'] = {'crc': 'pass', 'allMembers': archive.member_count,
                                 'regularFiles': len(archive.members),
                                 'uncompressedBytes': sum(item['bytes'] for item in archive.index)}
            index = {'schemaVersion': 1, 'artifactId': origin['artifactId'], 'runId': origin['runId'],
                     'auditExecution': execution, 'originMode': origin['mode'],
                     'originalZip': report['originalZip'], 'members': archive.index}
            write_result(output, 'original-member-index.json', index, kind='member-index')
            stage = 'bound_recorded_runtime'
            complete_audit(root, archive, report, run, origin)
        if origin['mode'] == 'completed-history':
            require(report['status'] == 'pass', 'Historical preflight did not complete every byte/receipt check')
            report['historicalOriginalVerified'] = True
        report['sourceVerifier'] = {
            'path': 'scripts/conductor-task.py', 'commit': observed_source,
            **identity(tracked_bytes(root, 'scripts/conductor-task.py'))}
    except Exception as error:
        report.update({'status': 'fail', 'failedStage': stage, 'errorType': type(error).__name__,
                       'error': str(error) if isinstance(error, AuditError)
                       else 'Audit failed; original evidence is retained without a positive result.'})
    write_result(output, 'runtime-artifact-audit.json', report, kind='runtime-audit')
    return 0 if report['status'] in ('pass', 'checkpoint_not_completed') else 1


if __name__ == '__main__':
    sys.exit(main())
