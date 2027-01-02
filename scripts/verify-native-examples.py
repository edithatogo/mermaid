#!/usr/bin/env python3
"""Bind browser fixtures to the three native Usecase qualification examples.

This is an independent static source comparison, not a Mermaid parser or a
rendering receipt. Diagram statement order and label text remain exact; only
outer indentation, blank lines, ordinary full-line %% comments and appended
one-line accessibility annotations may differ. Leading YAML is retained exactly
after newline/uniform-indent normalization. No YAML semantic equivalence is
claimed or approximated with a partial parser.
"""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import sys


NATIVE_EXAMPLES = tuple(f'e2e/diagrams/usecase/nightly-check/{name}.mmd' for name in (
    '01-basic-use-cases', '02-system-boundaries', '06-uml-relationships'))
DIRECTIVE = re.compile(r'%%\s*\{')
ANNOTATION = re.compile(r'(accTitle|accDescr)[\t ]*:[\t ]*(.+)')


def digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def source_bytes(root: Path, relative: str) -> bytes:
    path = PurePosixPath(relative)
    if (not relative or str(path) != relative or path.is_absolute() or '\\' in relative
            or any(part in ('.', '..') for part in path.parts)):
        raise ValueError(f'Expected a normalized repository-relative input: {relative}')
    file = root / relative
    if (not file.resolve().is_relative_to(root) or not file.is_file()
            or any(parent.is_symlink() for parent in (file, *file.parents)
                   if parent.is_relative_to(root))):
        raise ValueError(f'Missing or unsafe native binding input: {relative}')
    return file.read_bytes()


def normalized_source(source: str) -> tuple[str | None, tuple[str, ...]]:
    lines = source.replace('\r\n', '\n').replace('\r', '\n').split('\n')
    frontmatter = None
    opening = re.fullmatch(r'([\t ]*)---[\t ]*', lines[0])
    if opening:
        indent = opening.group(1)
        closing = next((index for index in range(1, len(lines))
                        if re.fullmatch(re.escape(indent) + r'---[\t ]*', lines[index])), None)
        if closing is None or closing == len(lines) - 1:
            raise ValueError('Leading YAML frontmatter lacks a closing fence and diagram body')
        # Match the native frontmatter dedent without stripping meaningful YAML
        # indentation, scalar content, comments, blank lines or configuration.
        frontmatter = '\n'.join(line[len(indent):] if line.startswith(indent) else line
                                for line in lines[1:closing])
        lines = lines[closing + 1:]
    statements = []
    for line in lines:
        statement = line.strip(' \t')
        if not statement:
            continue
        # Mermaid configuration directives are executable configuration, even
        # when placed inside an otherwise ordinary-looking comment line.
        if statement.startswith('%%') and not DIRECTIVE.search(statement):
            continue
        statements.append(statement)
    return frontmatter, tuple(statements)


def matching_annotations(native: tuple[str | None, tuple[str, ...]],
                         fixture: tuple[str | None, tuple[str, ...]]) -> list[str] | None:
    frontmatter, statements = native
    actual_frontmatter, actual_statements = fixture
    if (frontmatter != actual_frontmatter
            or actual_statements[:len(statements)] != statements):
        return None
    annotations = []
    for statement in actual_statements[len(statements):]:
        match = ANNOTATION.fullmatch(statement)
        if (match is None or not match.group(2).strip() or DIRECTIVE.search(statement)
                or match.group(1) in annotations):
            return None
        annotations.append(match.group(1))
    return annotations


def inspect(root: Path, manifest: str, examples: list[str]) -> dict:
    root = root.resolve()
    blockers: list[str] = []
    bindings: list[dict] = []
    example_records: list[dict] = []
    fixture_records: list[dict] = []
    manifest_hash = None
    if len(examples) != len(NATIVE_EXAMPLES) or set(examples) != set(NATIVE_EXAMPLES):
        blockers.append('Request each of the three canonical native Usecase examples exactly once')
    native_sources = {}
    for filename in NATIVE_EXAMPLES:
        try:
            raw = source_bytes(root, filename)
            normalized = normalized_source(raw.decode('utf8'))
            if not normalized[1] or normalized[1][0] != 'usecase-beta':
                raise ValueError('Native example does not begin with the production usecase-beta header')
            native_sources[filename] = normalized
            example_records.append({'path': filename, 'sha256': digest(raw)})
        except (OSError, ValueError) as error:
            blockers.append(f'{filename}: {error}')
    fixture_sources = []
    try:
        raw = source_bytes(root, manifest)
        manifest_hash = digest(raw)
        document = json.loads(raw)
        if (not isinstance(document, dict) or document.get('schemaVersion') != 1
                or document.get('diagramId') != 'usecase'):
            raise ValueError('A schemaVersion 1 production usecase manifest is required')
        browser = document.get('browser')
        fixtures = browser.get('fixtures') if isinstance(browser, dict) else None
        if not isinstance(fixtures, list) or not fixtures:
            raise ValueError('browser.fixtures must contain the native qualification sources')
        identities: set[str] = set()
        for index, fixture in enumerate(fixtures):
            if (not isinstance(fixture, dict) or not isinstance(fixture.get('id'), str)
                    or not fixture['id'].strip() or not isinstance(fixture.get('source'), str)
                    or not fixture['source'].strip()):
                blockers.append(f'Invalid browser fixture identity/source at index {index}')
                continue
            identity = fixture['id']
            if identity in identities:
                blockers.append(f'Duplicate browser fixture id: {identity}')
            identities.add(identity)
            try:
                checksum = digest(fixture['source'].encode('utf8'))
                normalized = normalized_source(fixture['source'])
            except ValueError as error:
                blockers.append(f'Invalid browser fixture {identity}: {error}')
                continue
            fixture_sources.append((index, identity, checksum, normalized))
            fixture_records.append({'id': identity, 'sourceSha256': checksum})
    except (OSError, ValueError) as error:
        blockers.append(f'{manifest}: {error}')
    used: set[int] = set()
    hashes = {record['path']: record['sha256'] for record in example_records}
    for filename, native in native_sources.items():
        matches = []
        for index, identity, checksum, normalized in fixture_sources:
            annotations = matching_annotations(native, normalized)
            if annotations is not None:
                matches.append((index, identity, checksum, annotations))
        if len(matches) != 1:
            blockers.append(f'Expected exactly one browser fixture preserving native statements '
                            f'and frontmatter for {filename}; found {len(matches)}')
            continue
        index, identity, checksum, annotations = matches[0]
        if index in used:
            blockers.append(f'Browser fixture {identity} cannot bind multiple native examples')
            continue
        used.add(index)
        bindings.append({'example': filename, 'exampleSha256': hashes[filename],
                         'fixtureId': identity, 'fixtureSourceSha256': checksum,
                         'statementSha256': digest('\n'.join(native[1]).encode('utf8')),
                         'frontmatterSha256': (digest(native[0].encode('utf8'))
                                               if native[0] is not None else None),
                         'annotations': annotations})
    return {'schemaVersion': 1, 'gate': 'native-examples',
            'status': 'blocked' if blockers else 'pass', 'runtimeExecuted': False,
            'manifest': manifest, 'manifestSha256': manifest_hash,
            'examples': example_records, 'fixtures': fixture_records,
            'bindings': bindings, 'blockers': blockers,
            'scope': 'Static native source preservation only; no parser, provider, browser or visual execution.'}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path.cwd())
    parser.add_argument('--manifest', required=True)
    parser.add_argument('--examples', nargs='+', required=True)
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    root = args.root.resolve()
    result = inspect(root, args.manifest, args.examples)
    output = json.dumps(result, indent=2, ensure_ascii=False) + '\n'
    if args.report:
        report = root / args.report
        report.parent.mkdir(parents=True, exist_ok=True)
        report.write_text(output, encoding='utf8')
    print(output, end='')
    return 2 if result['status'] == 'blocked' else 0


if __name__ == '__main__':
    sys.exit(main())
